import { database } from "./db.ts";
import { fetchPublicPage } from "./public-url.ts";
import { extractArticle } from "./article.ts";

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
        WHERE capture_state = 'pending'
          OR (capture_state = 'fetching' AND claimed_at < now() - interval '2 minutes')
        ORDER BY saved_at LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      UPDATE bookmarks AS b
      SET capture_state = 'fetching', claimed_at = now(), claim_id = gen_random_uuid()
      FROM next WHERE b.id = next.id RETURNING b.id, b.url, b.claim_id`,
    );
    const job = result.rows[0];
    if (!job) return;

    let article;
    try {
      article = extractArticle(await fetchPublicPage(job.url));
    } catch (error) {
      console.info(
        "Article extraction failed for",
        job.id,
        error instanceof Error ? error.message : "",
      );
      await db.query(
        `UPDATE bookmarks SET capture_state = 'unavailable', claimed_at = NULL, claim_id = NULL
         WHERE id = $1 AND claim_id = $2`,
        [job.id, job.claim_id],
      );
      return;
    }

    await db.query(
      `UPDATE bookmarks SET capture_state = 'ready', claimed_at = NULL, claim_id = NULL,
        title = coalesce(nullif($3, ''), title), byline = $4, excerpt = $5,
        article_html = $6, article_text = $7, original_html = $8
       WHERE id = $1 AND claim_id = $2`,
      [
        job.id,
        job.claim_id,
        article.title,
        article.byline,
        article.excerpt,
        article.html,
        article.text,
        article.originalHtml,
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
