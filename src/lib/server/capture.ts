import { database } from "./db.ts";
import { fetchPublicPage } from "./public-url.ts";
import { extractArticle } from "./article.ts";
import { readLinkPreview } from "./link-preview.ts";

let running = false;

export async function captureNext() {
  if (running) return;
  running = true;
  try {
    const db = database();
    const result = await db.query<
      { id: string; url: string; claim_id: string }
    >(
      `WITH next AS (
        SELECT id FROM bookmarks
        WHERE trashed_at IS NULL AND (capture_state = 'pending'
          OR (capture_state = 'fetching' AND claimed_at < now() - interval '2 minutes'))
        ORDER BY saved_at LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      UPDATE bookmarks AS b
      SET capture_state = 'fetching', claimed_at = now(), claim_id = gen_random_uuid()
      FROM next WHERE b.id = next.id RETURNING b.id, b.url, b.claim_id`,
    );
    const job = result.rows[0];
    if (!job) return;

    let article;
    let page: Awaited<ReturnType<typeof fetchPublicPage>> | undefined;
    try {
      page = await fetchPublicPage(job.url);
      article = extractArticle(page);
    } catch (error) {
      console.info(
        "Article extraction failed for",
        job.id,
        error instanceof Error ? error.message : "",
      );
      let preview;
      try {
        if (page) preview = readLinkPreview(page);
      } catch {
        // Keep the usable link even if metadata extraction fails too.
      }
      await db.query(
        `UPDATE bookmarks SET capture_state = 'unavailable', claimed_at = NULL, claim_id = NULL,
           title = coalesce(CASE WHEN title = url THEN $3::text ELSE title END, title),
           excerpt = coalesce(excerpt, $4), thumbnail_url = coalesce(thumbnail_url, $5)
         WHERE id = $1 AND claim_id = $2`,
        [
          job.id,
          job.claim_id,
          preview && preview.title !== preview.domain ? preview.title : null,
          preview?.description || null,
          preview?.thumbnailUrl ?? null,
        ],
      );
      return;
    }

    await db.query(
      `WITH current_capture AS (
        SELECT * FROM bookmarks WHERE id = $1 AND claim_id = $2 FOR UPDATE
      ), new_version AS (
        INSERT INTO bookmark_versions (
          bookmark_id, version, captured_at, title, byline, article_html, article_text, original_html
        )
        SELECT id, coalesce(latest_version, 0) + 1, now(),
          coalesce(nullif($3, ''), title), $4, $6, $7, $8
        FROM current_capture
        WHERE latest_version IS NULL OR
          (title, byline, article_html, article_text)
          IS DISTINCT FROM (coalesce(nullif($3, ''), title), $4, $6, $7)
        RETURNING version
      ), filled_layout AS (
        UPDATE bookmark_versions AS v SET original_html = $8
        FROM current_capture AS b
        WHERE v.bookmark_id = b.id AND v.version = b.latest_version
          AND v.original_html IS NULL AND $8 IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM new_version)
        RETURNING v.version
      )
      UPDATE bookmarks AS b SET capture_state = 'ready', claimed_at = NULL, claim_id = NULL,
        title = coalesce(nullif($3, ''), b.title), byline = $4, excerpt = $5,
        article_html = $6, article_text = $7, thumbnail_url = $9,
        original_html = CASE
          WHEN EXISTS (SELECT 1 FROM new_version) OR EXISTS (SELECT 1 FROM filled_layout) THEN $8
          ELSE b.original_html
        END,
        latest_version = coalesce((SELECT version FROM new_version), b.latest_version),
        last_checked_at = now(), last_check_changed = EXISTS (SELECT 1 FROM new_version)
      FROM current_capture WHERE b.id = current_capture.id`,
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
      ],
    );
  } catch (error) {
    console.error(
      "Article capture queue failed:",
      error instanceof Error ? error.message : error,
    );
  } finally {
    running = false;
  }
}
