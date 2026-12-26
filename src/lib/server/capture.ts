import { ArchiveRestrictionError } from "./article-archive.ts";
import type { ArticleResults } from "./article-worker.ts";
import { liveProgressVersion } from "../reading-progress.ts";
import { env } from "node:process";
import { captureConcurrency, claimCapture } from "./capture-queue.ts";
import { database } from "./db.ts";
import {
  fetchPublicReadingCopy,
  isPdfContentType,
  PublicDownloadError,
  textArticleFormat,
} from "./public-url.ts";
import type { extractArticle } from "./article.ts";
import { cachedLiveArticleSource } from "./live-article-source.ts";
import { parseArticle } from "./parse-article.ts";
import { fetchBookmarkMetadata, type readLinkPreview } from "./link-preview.ts";
import { youtubeVideoId } from "../youtube.ts";
import { publisherDomainPolicy } from "./publisher-domains.ts";
import { logServerError } from "./server-log.ts";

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
      const job = await claimCapture(true);
      if (!job) break;
      active++;
      const work =
        job.type === "bookmark_metadata"
          ? runBookmarkMetadata(job)
          : runArticleCapture(job);
      void work.catch(logQueueError).finally(() => active--);
    }
  } catch (error) {
    logQueueError(error);
  } finally {
    filling = false;
  }
  return active > 0;
}

function logQueueError(error: unknown) {
  logServerError("capture.queue_error", error);
}

export async function runBookmarkMetadata(
  job: Capture,
  fetchMetadata = fetchBookmarkMetadata,
) {
  let metadata: Awaited<ReturnType<typeof fetchMetadata>> | undefined;
  let failure: string | null = null;
  let bookmarkTitle: string | undefined;
  try {
    metadata = await fetchMetadata(job.url);
  } catch (error) {
    if (error instanceof ArchiveRestrictionError)
      bookmarkTitle = error.bookmarkTitle;
    failure =
      error instanceof PublicDownloadError
        ? error.code
        : "metadata_unavailable";
  }
  await database().query(
    `WITH bookmark AS MATERIALIZED (
       SELECT b.id FROM bookmarks AS b JOIN jobs AS j ON j.bookmark_id = b.id
       WHERE j.id = $1 AND j.claim_id = $2 FOR UPDATE OF b
     ), finished AS (
       UPDATE jobs SET state = CASE WHEN $4::text IS NULL THEN 'succeeded' ELSE 'failed' END,
         claim_id = NULL, finished_at = now(), error_code = $4
       FROM bookmark WHERE jobs.id = $1 AND claim_id = $2 AND type = 'bookmark_metadata'
         AND bookmark_id = bookmark.id RETURNING bookmark_id
     )
     UPDATE bookmarks AS b SET link_metadata = coalesce($3::jsonb, b.link_metadata),
       title = CASE WHEN b.title IN (b.url, b.domain) OR ($5 AND lower(btrim(b.title)) IN
         ('youtube', 'youtube video', 'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'))
         THEN coalesce(nullif($3::jsonb->>'title', ''), $6::text, b.title)
         ELSE b.title END
     FROM finished WHERE b.id = finished.bookmark_id AND b.trashed_at IS NULL
       AND ($3::jsonb IS NOT NULL OR ($6::text IS NOT NULL AND b.title IN (b.url, b.domain)))`,
    [
      job.job_id,
      job.claim_id,
      metadata ?? null,
      failure,
      youtubeVideoId(job.url) !== null,
      bookmarkTitle ?? null,
    ],
  );
}

export async function runArticleCapture(
  job: Capture,
  download?: (url: string) => Promise<Parameters<typeof extractArticle>[0]>,
) {
  if (youtubeVideoId(job.url)) {
    await failCapture(job, "unsupported_content");
    return;
  }
  const db = database();
  let article: ArticleResults["capture"];
  let page: Parameters<typeof extractArticle>[0] | undefined;
  try {
    const policy = publisherDomainPolicy();
    const cached =
      !download && policy.fetchAllowed && job.latest_version === null
        ? cachedLiveArticleSource(job.owner_id, job.url, policy.key)
        : undefined;
    page =
      cached ??
      (await (download
        ? download(job.url)
        : fetchPublicReadingCopy(job.url, "capture")));
    article = await parseArticle(
      {
        kind: "capture",
        page: {
          source: page.source,
          url: page.url,
          contentType: page.contentType,
        },
      },
      isPdfContentType(page.contentType)
        ? AbortSignal.timeout(8000)
        : undefined,
      job.source !== "refresh",
    );
  } catch (error) {
    const reason = error instanceof Error ? (error.cause ?? error) : error;
    const code =
      error instanceof PublicDownloadError
        ? error.code
        : reason instanceof Error && reason.name === "TimeoutError"
          ? "timeout"
          : page
            ? "extraction_failed"
            : "download_failed";
    let preview: ArticleResults["preview"] | undefined;
    try {
      if (
        code === "extraction_failed" &&
        page &&
        !isPdfContentType(page.contentType) &&
        !textArticleFormat(page.contentType)
      ) {
        preview = await parseArticle(
          { kind: "preview", page },
          undefined,
          true,
        );
      }
    } catch {
      // Keep the usable link even if metadata extraction fails too.
    }
    await failCapture(
      job,
      code,
      preview,
      error instanceof PublicDownloadError ? error.hostname : undefined,
      error instanceof ArchiveRestrictionError
        ? error.bookmarkTitle
        : undefined,
    );
    return;
  }

  // Check both ends of a redirect, including cached live pages. Keep the
  // shared lock until commit so a concurrent cleanup sees the saved version
  // or the worker sees the new block.
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("LOCK TABLE copy_blocks IN SHARE MODE");
    const blocked = await client.query(
      "SELECT FROM copy_blocks WHERE copy_matches($1, target) OR copy_matches($2, target) LIMIT 1",
      [job.url, page.url],
    );
    if (blocked.rowCount) {
      await client.query("ROLLBACK");
      return failCapture(job, "copy_blocked");
    }
    await client.query(
      `WITH current_capture AS (
        SELECT id, latest_version, last_removed_version, title, byline, article_text
        FROM bookmarks WHERE id = $1 AND claim_id = $2 FOR UPDATE
      ), new_version AS (
        INSERT INTO bookmark_versions (
          bookmark_id, version, captured_at, title, byline, article_html, article_text, original_html, metadata, reader_images
        )
        SELECT b.id, greatest(b.latest_version, b.last_removed_version, 0) + 1, now(),
          coalesce(nullif($3, ''), b.title), $4, $6, $7, $8, $11, $12
        FROM current_capture AS b
        LEFT JOIN bookmark_versions AS v ON v.bookmark_id = b.id AND v.version = b.latest_version
        WHERE b.latest_version IS NULL OR
          (b.title, b.byline, v.article_html, b.article_text)
          IS DISTINCT FROM (coalesce(nullif($3, ''), b.title), $4, $6, $7)
        RETURNING version
      ), resumed AS (
        INSERT INTO reading_progress (bookmark_id, version, layout, offset_px, extent_px, updated_at, observed_at)
        SELECT p.bookmark_id, v.version, p.layout, p.offset_px, p.extent_px, p.updated_at, p.observed_at
        FROM reading_progress AS p CROSS JOIN new_version AS v
        WHERE $13 AND v.version = 1 AND p.bookmark_id = $1 AND p.version = $14
        ON CONFLICT DO NOTHING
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
        job.source === "save" || job.source === "import",
        liveProgressVersion,
      ],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    if (!(error instanceof Error && "code" in error && error.code === "P1002"))
      throw error;
    return failCapture(job, "storage_limit");
  } finally {
    client.release();
  }
}

async function failCapture(
  job: Capture,
  code: string,
  preview?: ReturnType<typeof readLinkPreview>,
  blockedHost?: string,
  bookmarkTitle?: string,
) {
  console.info("Article capture failed", { code });
  await database().query(
    `WITH failed AS (
           UPDATE bookmarks SET capture_state = 'unavailable', claimed_at = NULL, claim_id = NULL,
           title = coalesce(CASE WHEN title IN (url, domain) THEN $3::text ELSE title END, title),
           excerpt = coalesce(excerpt, $4), thumbnail_url = coalesce(thumbnail_url, $5),
           last_checked_at = now(), last_check_changed = NULL
           WHERE id = $1 AND claim_id = $2 RETURNING id
         )
         UPDATE jobs SET state = 'failed', claim_id = NULL, finished_at = now(), error_code = $7, blocked_host = $8
         WHERE id = $6 AND claim_id = $2 AND EXISTS (SELECT FROM failed)`,
    [
      job.id,
      job.claim_id,
      preview && preview.title !== preview.domain
        ? preview.title
        : (bookmarkTitle ?? null),
      preview?.description || null,
      preview?.thumbnailUrl ?? null,
      job.job_id,
      code,
      blockedHost ?? null,
    ],
  );
}
