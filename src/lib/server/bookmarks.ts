import { createHash } from "node:crypto";
import { snippetEnd, snippetStart } from "../library-url.ts";
import { database } from "./db.ts";

type CaptureState = "pending" | "fetching" | "ready" | "unavailable";

interface BookmarkSummary {
  id: string;
  url: string;
  domain: string;
  title: string;
  excerpt: string | null;
  snippet: string | null;
  tags: string[];
  saved_at: Date;
  read_at: Date | null;
  capture_state: CaptureState;
}

interface Bookmark extends Omit<BookmarkSummary, "snippet"> {
  byline: string | null;
  article_html: string | null;
  has_original: boolean;
  notes: string;
}

export interface LibraryFilters {
  queue: boolean;
  query: string;
  tag: string;
  page: number;
}

const pageSize = 24;

export async function saveBookmark(
  { url, title }: { url: string; title?: string },
) {
  const domain = new URL(url).hostname;
  const db = database();
  const digest = createHash("sha256").update(url).digest();
  const saved = await db.query<{ id: string }>(
    `INSERT INTO bookmarks (url, url_digest, domain, title) VALUES ($1, $2, $3, $4)
     ON CONFLICT (url_digest) DO NOTHING RETURNING id`,
    [url, digest, domain, title || url],
  );
  if (saved.rows[0]) return { ...saved.rows[0], created: true };
  const existing = await db.query<{ id: string }>(
    "SELECT id FROM bookmarks WHERE url_digest = $1",
    [digest],
  );
  return { ...existing.rows[0], created: false };
}

export async function listBookmarks(
  { queue, query, tag, page }: LibraryFilters,
) {
  const results = await database().query<BookmarkSummary>(
    `WITH search AS (SELECT websearch_to_tsquery('simple', $2) AS terms)
     SELECT id, url, domain, title, excerpt, tags, saved_at, read_at, capture_state,
       CASE
         WHEN $2 = '' THEN NULL
         WHEN to_tsvector('simple', notes) @@ search.terms
           THEN ts_headline('simple', notes, search.terms, $5)
         WHEN to_tsvector('simple', coalesce(article_text, '')) @@ search.terms
           THEN ts_headline('simple', article_text, search.terms, $5)
       END AS snippet
     FROM bookmarks CROSS JOIN search
     WHERE (NOT $1::boolean OR read_at IS NULL)
       AND ($2 = '' OR search_vector @@ search.terms)
       AND ($3 = '' OR tags @> ARRAY[$3])
     ORDER BY CASE WHEN $2 <> '' THEN ts_rank(search_vector, search.terms) END DESC,
       saved_at DESC, id
     LIMIT ${pageSize + 1} OFFSET $4`,
    [
      queue,
      query,
      tag,
      (page - 1) * pageSize,
      `StartSel=${snippetStart}, StopSel=${snippetEnd}, MaxFragments=1, MinWords=12, MaxWords=28`,
    ],
  );
  return {
    bookmarks: results.rows.slice(0, pageSize),
    hasNext: results.rows.length > pageSize,
  };
}

export async function listTags() {
  const result = await database().query<{ tag: string }>(
    "SELECT DISTINCT unnest(tags) AS tag FROM bookmarks ORDER BY tag",
  );
  return result.rows.map(({ tag }) => tag);
}

export async function findBookmark(id: string) {
  const result = await database().query<Bookmark>(
    `SELECT id, url, domain, title, byline, excerpt, article_html, notes, tags,
      saved_at, read_at, capture_state, original_html IS NOT NULL AS has_original
     FROM bookmarks WHERE id = $1`,
    [id],
  );
  return result.rows[0];
}

export async function setRead(id: string, read: boolean) {
  const result = await database().query(
    `UPDATE bookmarks SET read_at = CASE
      WHEN $2::boolean THEN coalesce(read_at, now()) ELSE NULL END WHERE id = $1`,
    [id, read],
  );
  return result.rowCount === 1;
}

export async function updateDetails(
  id: string,
  { tags, notes }: { tags: string[]; notes: string },
) {
  const result = await database().query(
    "UPDATE bookmarks SET tags = $2, notes = $3 WHERE id = $1",
    [id, tags, notes],
  );
  return result.rowCount === 1;
}

export async function findOriginalArticle(id: string) {
  const result = await database().query<{ original_html: string | null }>(
    "SELECT original_html FROM bookmarks WHERE id = $1",
    [id],
  );
  return result.rows[0]?.original_html;
}

export async function queueOriginalCapture(id: string) {
  await database().query(
    `UPDATE bookmarks SET capture_state = 'pending'
     WHERE id = $1 AND original_html IS NULL
       AND capture_state IN ('ready', 'unavailable')`,
    [id],
  );
}
