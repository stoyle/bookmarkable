import { env } from "node:process";
import { captureConcurrency, claimCapture } from "./capture-queue.ts";
import { database } from "./db.ts";
import { fetchPublicPage, PublicDownloadError } from "./public-url.ts";
import { extractArticle } from "./article.ts";
import { readLinkPreview } from "./link-preview.ts";
import { publisherDomainPolicy } from "./publisher-domains.ts";

type Capture = NonNullable<Awaited<ReturnType<typeof claimCapture>>>;

let filling = false;
let active = 0;

export function captureWorkerLimit() {
  const configured = Number(env.CAPTURE_WORKERS ?? captureConcurrency);
  return Number.isInteger(configured) && configured >= 0
    ? Math.min(configured, captureConcurrency)
    : captureConcurrency;
}

export async function captureNext() {
  if (!publisherDomainPolicy().fetchAllowed) return false;
  const limit = captureWorkerLimit();
  if (filling || active >= limit) return active > 0 || filling;
  filling = true;
  try {
    while (active < limit) {
      const job = await claimCapture();
      if (!job) break;
      active++;
      void runArticleCapture(job).catch(logQueueError).finally(() => active--);
    }
  } catch (error) {
    logQueueError(error);
  } finally {
    filling = false;
  }
  return active > 0;
}

function logQueueError(error: unknown) {
  console.error(
    "Article capture queue failed:",
    error instanceof Error ? error.message : error,
  );
}

export async function runArticleCapture(
  job: Capture,
  download: (url: string) => Promise<Parameters<typeof extractArticle>[0]> =
    fetchPublicPage,
) {
  const db = database();
  let article;
  let page: Awaited<ReturnType<typeof download>> | undefined;
  try {
    page = await download(job.url);
    article = extractArticle(page);
  } catch (error) {
    const reason = error instanceof Error ? error.cause ?? error : error;
    const code = error instanceof PublicDownloadError
      ? error.code
      : page
      ? "extraction_failed"
      : reason instanceof Error && reason.name === "TimeoutError"
      ? "timeout"
      : "download_failed";
    let preview;
    try {
      if (page) preview = readLinkPreview(page);
    } catch {
      // Keep the usable link even if metadata extraction fails too.
    }
    await failCapture(
      job,
      code,
      preview,
      error instanceof PublicDownloadError ? error.hostname : undefined,
    );
    return;
  }

  try {
    await db.query(
      `WITH current_capture AS (
        SELECT id, latest_version, title, byline, article_text
        FROM bookmarks WHERE id = $1 AND claim_id = $2 FOR UPDATE
      ), new_version AS (
        INSERT INTO bookmark_versions (
          bookmark_id, version, captured_at, title, byline, article_html, article_text, original_html, metadata, reader_images
        )
        SELECT b.id, coalesce(b.latest_version, 0) + 1, now(),
          coalesce(nullif($3, ''), b.title), $4, $6, $7, $8, $11, $12
        FROM current_capture AS b
        LEFT JOIN bookmark_versions AS v ON v.bookmark_id = b.id AND v.version = b.latest_version
        WHERE b.latest_version IS NULL OR
          (b.title, b.byline, v.article_html, b.article_text)
          IS DISTINCT FROM (coalesce(nullif($3, ''), b.title), $4, $6, $7)
        RETURNING version
      ), updated_version AS (
        UPDATE bookmark_versions AS v SET original_html = coalesce(v.original_html, $8), metadata = $11, reader_images = $12
        FROM current_capture AS b
        WHERE v.bookmark_id = b.id AND v.version = b.latest_version
          AND (v.metadata IS DISTINCT FROM $11 OR v.reader_images IS NULL OR (v.original_html IS NULL AND $8 IS NOT NULL))
          AND NOT EXISTS (SELECT 1 FROM new_version)
      ), captured AS (
      UPDATE bookmarks AS b SET capture_state = 'ready', claimed_at = NULL, claim_id = NULL,
        title = coalesce(nullif($3, ''), b.title), byline = $4, excerpt = $5,
        article_text = $7, thumbnail_url = $9,
        latest_version = coalesce((SELECT version FROM new_version), b.latest_version),
        last_checked_at = now(), last_check_changed = EXISTS (SELECT 1 FROM new_version)
      FROM current_capture WHERE b.id = current_capture.id RETURNING b.id
      )
      UPDATE jobs SET state = 'succeeded', claim_id = NULL, finished_at = now()
      WHERE id = $10 AND claim_id = $2 AND EXISTS (SELECT FROM captured)`,
      [
        job.id,
        job.claim_id,
        article.title,
        article.byline,
        article.excerpt,
        article.html,
        article.text,
        article.originalHtml,
        article.thumbnailUrl,
        job.job_id,
        article.metadata,
        article.readerImages,
      ],
    );
  } catch (error) {
    if (
      !(error instanceof Error && "code" in error && error.code === "P1002")
    ) throw error;
    await failCapture(job, "storage_limit");
  }
}

async function failCapture(
  job: Capture,
  code: string,
  preview?: ReturnType<typeof readLinkPreview>,
  blockedHost?: string,
) {
  console.info("Article capture failed", { job: job.job_id, code });
  await database().query(
    `WITH failed AS (
           UPDATE bookmarks SET capture_state = 'unavailable', claimed_at = NULL, claim_id = NULL,
           title = coalesce(CASE WHEN title = url THEN $3::text ELSE title END, title),
           excerpt = coalesce(excerpt, $4), thumbnail_url = coalesce(thumbnail_url, $5),
           last_checked_at = now(), last_check_changed = NULL
           WHERE id = $1 AND claim_id = $2 RETURNING id
         )
         UPDATE jobs SET state = 'failed', claim_id = NULL, finished_at = now(), error_code = $7, blocked_host = $8
         WHERE id = $6 AND claim_id = $2 AND EXISTS (SELECT FROM failed)`,
    [
      job.id,
      job.claim_id,
      preview && preview.title !== preview.domain ? preview.title : null,
      preview?.description || null,
      preview?.thumbnailUrl ?? null,
      job.job_id,
      code,
      blockedHost ?? null,
    ],
  );
}
