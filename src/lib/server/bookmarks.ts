import { isCurrentOrder, orderRevision } from "./order.ts";
import { automaticCopiesForWrite } from "./capture-queue.ts";
import { createHash } from "node:crypto";
import { liveProgressVersion } from "../reading-progress.ts";
import type {
  BulkAction,
  CaptureEdit,
  LifecycleAction,
} from "../bookmark-input.ts";
import { goneCaptureCodes, timeoutCaptureCodes } from "../library-health.ts";
import { youtubeVideoId } from "../youtube.ts";
import { githubItemTitle } from "../github-title.ts";
import {
  type LibraryFilters,
  snippetEnd,
  snippetStart,
} from "../library-url.ts";
import { canPrefixSearch } from "./search-query.ts";
import type { ArticleMetadata } from "./article-metadata.ts";
import { libraryQuery, withLibraryWrite } from "./library-db.ts";
import { database } from "./db.ts";
import { logServerError } from "./server-log.ts";

type CaptureState = "live" | "pending" | "fetching" | "ready" | "unavailable";

interface BookmarkSummary {
  id: string;
  url: string;
  domain: string;
  title: string;
  excerpt: string | null;
  publisher: string | null;
  thumbnail_key: string | null;
  snippet: string | null;
  reading_minutes: number | null;
  tags: string[];
  saved_at: Date;
  read_at: Date | null;
  starred: boolean;
  collection_id: string | null;
  pinned: boolean;
  capture_state: CaptureState;
  has_reader: boolean;
  passage_count: number;
  import_capture: boolean;
  trashed_at: Date | null;
}

interface Bookmark
  extends Omit<
    BookmarkSummary,
    "snippet" | "reading_minutes" | "has_reader" | "passage_count"
  > {
  title_override: string | null;
  byline: string | null;
  notes: string;
  added_via: BookmarkOrigin["kind"] | "import" | null;
  added_device: BookmarkDevice | null;
  added_feed_title: string | null;
  imported_at: Date | null;
  latest_version: number | null;
  auto_copy_on_open: boolean;
  copy_blocked: boolean;
  last_checked_at: Date | null;
  last_check_changed: boolean | null;
}

const pageSize = 24;
const queued = "trashed_at IS NULL AND read_at IS NULL";

export async function unreadCount() {
  const {
    rows: [result],
  } = await libraryQuery<{ count: number }>(
    `SELECT count(*)::int AS count FROM bookmarks WHERE ${queued}`,
  );
  return result.count;
}

export function bookmarkDigest(url: string) {
  return createHash("sha256").update(url).digest();
}

type BookmarkOrigin =
  | { kind: "link" | "bookmarklet" | "iphone" }
  | { kind: "feed"; title: string; itemId: string };

export type BookmarkDevice = "desktop" | "mobile";

export function bookmarkDevice(headers: Headers): BookmarkDevice | null {
  const agent = headers.get("user-agent") ?? "";
  if (
    headers.get("sec-ch-ua-mobile") === "?1" ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(agent)
  )
    return "mobile";
  return /Macintosh|Windows|X11|CrOS/i.test(agent) ? "desktop" : null;
}

export class CollectionUnavailable extends Error {}

export async function saveBookmark({
  url,
  title,
  tags = [],
  readLater = true,
  collection,
  origin = { kind: "link" },
  device,
}: {
  url: string;
  title?: string;
  tags?: string[];
  readLater?: boolean;
  collection?: string;
  origin?: BookmarkOrigin;
  device?: BookmarkDevice | null;
}) {
  const domain = new URL(url).hostname;
  const digest = bookmarkDigest(url);
  const githubTitle = title && githubItemTitle(url, title);
  const savedTitle = githubTitle
    ? githubTitle === githubItemTitle(url, "")
      ? url
      : githubTitle
    : title || url;
  return withLibraryWrite(async (client) => {
    await client.query(
      "DELETE FROM bookmarks WHERE url_digest = $1 AND trashed_at <= now() - interval '24 hours'",
      [digest],
    );
    const {
      rows: [bookmark],
    } = await client.query<{
      id: string;
      created: boolean;
      trashed: boolean;
      collection_id: string | null;
    }>(
      `INSERT INTO bookmarks (url, url_digest, domain, title, tags, read_at, added_via, added_feed_title, added_device, capture_state, collection_id)
       VALUES ($1, $2, $3, $4, $5, CASE WHEN $6::boolean THEN NULL ELSE now() END, $7, $8, $9,
         CASE WHEN $10 AND ${automaticCopiesForWrite} THEN 'pending' ELSE 'live' END, (SELECT id FROM collections WHERE id=$11 FOR KEY SHARE))
       ON CONFLICT (owner_id, url_digest) DO SELECT
       RETURNING id, OLD.id IS NULL AS created, trashed_at IS NOT NULL AS trashed, collection_id`,
      [
        url,
        digest,
        domain,
        savedTitle,
        tags,
        readLater,
        origin.kind,
        origin.kind === "feed" ? origin.title : null,
        device ?? null,
        !youtubeVideoId(url),
        collection || null,
      ],
    );
    if (bookmark.created && collection && !bookmark.collection_id)
      throw new CollectionUnavailable("Collection not found.");
    if (bookmark.created && origin.kind === "feed") {
      await client.query(
        `UPDATE bookmarks AS b SET feed_snapshot = jsonb_build_object(
           'feed_url', f.url, 'effective_url', f.effective_url,
           'title', i.title, 'byline', i.byline, 'published_at', i.published_at,
           'summary', i.summary, 'text', i.reader_text, 'topics', i.topics,
           'discussion_url', i.discussion_url, 'discussion_count', i.discussion_count
         )
         FROM feed_items i JOIN feed_subscriptions f ON f.id = i.feed_id
         WHERE b.id = $1 AND i.id = $2 AND i.url = b.url
           AND (i.reader_text <> '' OR i.summary <> '')`,
        [bookmark.id, origin.itemId],
      );
    }
    const message = bookmark.created
      ? readLater
        ? "Saved to Read later."
        : "Added to your library."
      : bookmark.trashed
        ? "Already in Trash."
        : "Already in your library.";
    return {
      id: bookmark.id,
      created: bookmark.created,
      trashed: bookmark.trashed,
      message,
    };
  });
}

function showSections(filters: LibraryFilters) {
  return (
    filters.view === "library" &&
    filters.layout === "bookmarks" &&
    !filters.query &&
    !filters.host &&
    !filters.status &&
    !filters.tags.length
  );
}

// Apply the cutoff before the collection filter so old folders stay old.
const recentIds = `SELECT id FROM bookmarks WHERE NOT pinned AND trashed_at IS NULL
  ORDER BY saved_at DESC, id LIMIT 6`;
const pinOrder = "pin_position NULLS FIRST, saved_at DESC, id";

// Reader uses descending rank. New pins precede manually ordered pins,
// followed by older collection items and finally the matching recent saves.
const boardRank = `CASE WHEN b.pinned THEN 1.0::float8 / (1.0 + coalesce(b.pin_position, 0))
  WHEN $9 <> '' AND b.id NOT IN (${recentIds}) THEN 0
  ELSE -1 END`;

function collectionMatch(parameter: "$1" | "$9", tree = false) {
  const id = `nullif(nullif(${parameter}::text,'unfiled'),'')::uuid`;
  const selected = tree
    ? `b.collection_id IN (
    WITH RECURSIVE branch(id) AS (
      SELECT id FROM collections WHERE id=${id}
      UNION ALL
      SELECT c.id FROM collections c JOIN branch p ON c.parent_id=p.id
    ) SELECT id FROM branch
  )`
    : `b.collection_id = ${id}`;
  return `${parameter}::text = '' OR (${parameter} = 'unfiled' AND b.collection_id IS NULL) OR ${selected}`;
}

function bookmarkMatches(
  scope: "list" | "older" | "board" = "list",
  tree = false,
) {
  return `WITH search AS (
       SELECT CASE WHEN $4
         THEN (NULLIF(plainto_tsquery('simple', $2)::text, '') || ':*')::tsquery
         ELSE websearch_to_tsquery('simple', $2)
       END AS terms
     ), matches AS NOT MATERIALIZED (
       SELECT b.*,
         CASE WHEN $2 <> '' AND NOT $7 THEN ts_rank(search_vector, search.terms) ELSE ${scope === "board" ? boardRank : "0"} END AS rank,
         CASE WHEN $1 = 'trash' THEN trashed_at ELSE saved_at END AS sort_date
       FROM bookmarks AS b CROSS JOIN search
       WHERE CASE $1
         WHEN 'queue' THEN trashed_at IS NULL AND (read_at IS NULL OR b.id = $8)
         WHEN 'starred' THEN trashed_at IS NULL AND (starred OR b.id = $8)
         WHEN 'trash' THEN trashed_at > now() - interval '24 hours'
         ELSE trashed_at IS NULL
       END
         AND ($2 = '' OR search_vector @@ search.terms)
         AND tags @> $3::text[]
         AND ($5 = '' OR domain = $5)
         ${scope === "older" ? `AND NOT b.pinned AND b.id NOT IN (${recentIds})` : ""}
         AND (${scope === "board" ? "b.pinned OR " : ""}${collectionMatch("$9", tree)})
         AND ($6 = '' OR (read_at IS NOT NULL) = ($6 = 'read') OR b.id = $8)
     )`;
}

function bookmarkMatchParams(filters: LibraryFilters, anchorId: string | null) {
  const { view, query, tags, host, status, sort } = filters;
  return [
    view,
    query,
    tags,
    canPrefixSearch(query),
    host,
    status,
    sort === "oldest",
    anchorId,
    filters.collection ?? "",
  ];
}

function bookmarkOrder(sort: LibraryFilters["sort"], reverse = false) {
  const descending = reverse ? "ASC" : "DESC";
  const ascending = reverse ? "DESC" : "ASC";
  return `m.rank ${descending}, m.sort_date ${
    sort === "oldest" ? ascending : descending
  }, m.id ${ascending}`;
}

const bookmarkDisplayTitle =
  "coalesce(title_override, nullif(title, url), nullif(link_metadata->>'title', ''), url)";
const bookmarkExcerpt =
  "coalesce(excerpt, nullif(link_metadata->>'description', ''))";
const bookmarkThumbnail =
  "coalesce(thumbnail_url, link_metadata->>'thumbnailUrl')";
const bookmarkReadingMinutes = `coalesce(
  CASE WHEN article_text <> '' THEN
    (regexp_count(article_text, '[[:space:]]+') / 230) + 1
  END, (link_metadata->>'readingMinutes')::int
)`;

// Keep the full timestamp precision in the cursor, even for rows saved together.
export async function searchBookmarkPage(
  filters: Omit<LibraryFilters, "status" | "sort">,
  cursor?: { rank: number; at: string; id: string },
  includeCount = false,
) {
  const params = bookmarkMatchParams(
    { ...filters, status: "", sort: "" },
    null,
  );
  const { rows } = await libraryQuery<
    Pick<
      BookmarkSummary,
      | "id"
      | "url"
      | "title"
      | "tags"
      | "collection_id"
      | "starred"
      | "saved_at"
      | "read_at"
      | "has_reader"
      | "passage_count"
    > & { position: { rank: number; at: string; id: string } }
  >(
    `${bookmarkMatches("list", filters.tree)}
    SELECT m.id,url,${bookmarkDisplayTitle} AS title,tags,collection_id,starred,saved_at,read_at,
      EXISTS(SELECT FROM bookmark_versions v WHERE v.bookmark_id=m.id AND v.version=m.latest_version AND v.article_html IS NOT NULL) AS has_reader,
      (SELECT count(*)::int FROM bookmark_highlights h WHERE h.bookmark_id=m.id) AS passage_count,
      json_build_object('rank',m.rank,'at',m.sort_date,'id',m.id) AS position
    FROM matches m
    WHERE $10::real IS NULL OR m.rank<$10 OR (m.rank=$10 AND
      (m.sort_date<$11::timestamptz OR (m.sort_date=$11 AND m.id>$12::uuid)))
    ORDER BY ${bookmarkOrder("")} LIMIT $13 OFFSET $14`,
    [
      ...params,
      cursor?.rank ?? null,
      cursor?.at ?? null,
      cursor?.id ?? null,
      pageSize + 1,
      cursor ? 0 : (filters.page - 1) * pageSize,
    ],
  );
  const hasNext = rows.length > pageSize;
  const matchingCount = includeCount
    ? (
        await libraryQuery<{ count: number }>(
          `${bookmarkMatches("list", filters.tree)} SELECT count(*)::int AS count FROM matches`,
          params,
        )
      ).rows[0].count
    : undefined;
  return {
    matchingCount,
    hasNext,
    nextCursor: hasNext ? rows[pageSize - 1].position : null,
    items: rows
      .slice(0, pageSize)
      .map(({ position: _position, ...item }) => item),
  };
}

type BoardBookmark = Pick<
  BookmarkSummary,
  | "id"
  | "title"
  | "url"
  | "domain"
  | "tags"
  | "starred"
  | "pinned"
  | "collection_id"
  | "has_reader"
  | "trashed_at"
>;

const boardColumns = `b.id, url, domain, ${bookmarkDisplayTitle} AS title, tags, starred, pinned, collection_id, trashed_at,
  EXISTS (SELECT FROM bookmark_versions v WHERE v.bookmark_id=b.id AND v.version=b.latest_version AND v.article_html IS NOT NULL) AS has_reader`;

async function listRecent(filters: LibraryFilters) {
  const { rows } = await libraryQuery<BoardBookmark>(
    `SELECT ${boardColumns} FROM bookmarks b WHERE id IN (${recentIds})
       AND (${collectionMatch("$1", filters.tree)})
     ORDER BY saved_at DESC, id`,
    [filters.collection ?? ""],
  );
  return rows;
}

async function listPins(
  page = 1,
): Promise<{ page: number; items: BoardBookmark[]; hasNext: boolean }> {
  const size = 6;
  const { rows } = await libraryQuery<BoardBookmark>(
    `SELECT ${boardColumns} FROM bookmarks b
     WHERE pinned AND trashed_at IS NULL
     ORDER BY ${pinOrder} LIMIT $1 OFFSET $2`,
    [size + 1, (page - 1) * size],
  );
  if (page > 1 && !rows.length) return listPins(1);
  return { page, items: rows.slice(0, size), hasNext: rows.length > size };
}

export async function listBookmarks(filters: LibraryFilters, span = 1) {
  const pins = showSections(filters) ? await listPins(filters.pinPage) : null;
  const recent = pins ? await listRecent(filters) : [];
  const matches = bookmarkMatches(pins ? "older" : "list", filters.tree);
  const limit = pageSize * span;
  const offset = (filters.page - 1) * pageSize;
  const params = bookmarkMatchParams(filters, null);
  if (
    pins &&
    !filters.collection &&
    filters.older === false &&
    filters.page === 1
  ) {
    const count = await libraryQuery<{ count: number }>(
      `${matches} SELECT count(*)::int AS count FROM matches`,
      params,
    );
    return {
      bookmarks: [],
      hasNext: false,
      matchingCount: count.rows[0].count,
      pins,
      recent,
    };
  }
  // Paginate before computing excerpts, reading time and passage counts.
  // Otherwise PostgreSQL evaluates those expressions for skipped rows too.
  const results = await libraryQuery<BookmarkSummary>(
    `${matches}
     SELECT m.id, url, domain, ${bookmarkDisplayTitle} AS title, ${bookmarkExcerpt} AS excerpt,
       link_metadata->>'publisher' AS publisher, md5(${bookmarkThumbnail}) AS thumbnail_key, tags,
       saved_at, read_at, starred, collection_id, pinned, capture_state, m.import_capture, trashed_at,
       EXISTS (
         SELECT FROM bookmark_versions AS v
         WHERE v.bookmark_id = m.id AND v.version = m.latest_version AND v.article_html IS NOT NULL
       ) AS has_reader,
       (SELECT count(*)::int FROM bookmark_highlights AS h WHERE h.bookmark_id = m.id) AS passage_count,
       CASE WHEN $1 <> 'trash' THEN ${bookmarkReadingMinutes} END AS reading_minutes,
       CASE
         WHEN $2 = '' THEN NULL
         WHEN to_tsvector('simple', notes) @@ search.terms
           THEN ts_headline('simple', notes, search.terms, $10)
         WHEN to_tsvector('simple', coalesce(article_text, '')) @@ search.terms
           THEN ts_headline('simple', article_text, search.terms, $10)
       END AS snippet
     FROM (
       SELECT * FROM matches AS m
       ORDER BY ${bookmarkOrder(filters.sort)}
       LIMIT $11 OFFSET $12
     ) AS m CROSS JOIN search
     ORDER BY ${bookmarkOrder(filters.sort)}`,
    [
      ...params,
      `StartSel=${snippetStart}, StopSel=${snippetEnd}, MaxFragments=1, MinWords=12, MaxWords=28`,
      limit + 1,
      offset,
    ],
  );
  const bookmarks = results.rows.slice(0, limit);
  const hasNext = results.rows.length > limit;
  const matchingCount =
    hasNext || (offset > 0 && !bookmarks.length)
      ? (
          await libraryQuery<{ count: number }>(
            `${matches} SELECT count(*)::int AS count FROM matches`,
            params,
          )
        ).rows[0].count
      : offset + bookmarks.length;
  return { bookmarks, hasNext, matchingCount, pins, recent };
}

export async function bookmarkNeighbors(filters: LibraryFilters, id: string) {
  // Keep the open bookmark as the anchor when marking it read or unread
  // removes it from the originating view.
  const ranked =
    (Boolean(filters.query) || showSections(filters)) &&
    filters.sort !== "oldest";
  const neighbor = (previous: boolean) => {
    const dateOperator = (filters.sort === "oldest") !== previous ? ">" : "<";
    const idOperator = previous ? "<" : ">";
    const withinRank = `(m.sort_date ${dateOperator} a.sort_date OR
      (m.sort_date = a.sort_date AND m.id ${idOperator} a.id))`;
    const bounds = ranked
      ? `m.rank ${
          previous ? ">" : "<"
        } a.rank OR (m.rank = a.rank AND ${withinRank})`
      : `m.sort_date ${dateOperator}= a.sort_date AND ${withinRank}`;
    return `(SELECT m.id FROM matches AS m WHERE ${bounds}
      ORDER BY ${bookmarkOrder(filters.sort, previous)} LIMIT 1)`;
  };
  const { rows } = await libraryQuery<{
    previous: string | null;
    next: string | null;
  }>(
    `${bookmarkMatches(showSections(filters) ? "board" : "list", filters.tree)}, anchor AS (
       SELECT id, rank, sort_date FROM matches WHERE id = $8
     )
     SELECT ${neighbor(true)} AS previous, ${neighbor(
       false,
     )} AS next FROM anchor AS a`,
    bookmarkMatchParams(filters, id),
  );
  return rows[0] ?? { previous: null, next: null };
}

const lastFetchFailure = `(SELECT error_code FROM jobs WHERE bookmark_id = b.id
  AND type IN ('bookmark_metadata','article_capture') AND state IN ('failed','succeeded')
  ORDER BY finished_at DESC NULLS LAST, created_at DESC LIMIT 1)`;

export async function liveBookmarkIds(ids: (string | null)[]) {
  const { rows } = await libraryQuery<{ id: string; url: string }>(
    `SELECT id, url FROM bookmarks b WHERE id = ANY($1::uuid[]) AND latest_version IS NULL AND trashed_at IS NULL
       AND (feed_snapshot IS NULL OR ${lastFetchFailure} IS NULL)`,
    [ids.filter(Boolean)],
  );
  return new Set(
    rows.filter(({ url }) => !youtubeVideoId(url)).map(({ id }) => id),
  );
}

export async function listHosts(view: LibraryFilters["view"]) {
  const result = await libraryQuery<{ domain: string }>(
    `SELECT DISTINCT domain FROM bookmarks WHERE
      CASE $1
        WHEN 'trash' THEN trashed_at > now() - interval '24 hours'
        WHEN 'starred' THEN starred AND trashed_at IS NULL
        ELSE trashed_at IS NULL
      END
      ORDER BY domain`,
    [view],
  );
  return result.rows.map(({ domain }) => domain);
}

export async function listTags() {
  const result = await libraryQuery<{ tag: string }>(
    "SELECT DISTINCT unnest(tags) AS tag FROM bookmarks WHERE trashed_at IS NULL ORDER BY tag",
  );
  return result.rows.map(({ tag }) => tag);
}

export async function findThumbnailUrl(id: string) {
  const result = await libraryQuery<{ thumbnail_url: string | null }>(
    `SELECT ${bookmarkThumbnail} AS thumbnail_url FROM bookmarks WHERE id = $1
      AND (trashed_at IS NULL OR trashed_at > now() - interval '24 hours')`,
    [id],
  );
  return result.rows[0]?.thumbnail_url ?? null;
}

interface SavedFeedItem {
  title: string;
  byline: string | null;
  published_at: string | null;
  summary: string;
  text: string;
  topics: string[];
  discussion_url: string | null;
  discussion_count: number | null;
}

export async function savedFeedItem(id: string) {
  const { rows } = await libraryQuery<{
    item: SavedFeedItem;
    failure: string | null;
  }>(
    `SELECT feed_snapshot - 'feed_url' - 'effective_url' AS item,
       ${lastFetchFailure} AS failure
     FROM bookmarks b WHERE b.id = $1 AND b.feed_snapshot IS NOT NULL`,
    [id],
  );
  return rows[0];
}

export async function findBookmark(id: string) {
  const result = await libraryQuery<Bookmark>(
    `SELECT id, url, domain, ${bookmarkDisplayTitle} AS title, title_override,
      coalesce(byline, link_metadata->>'byline') AS byline, ${bookmarkExcerpt} AS excerpt,
      link_metadata->>'publisher' AS publisher, md5(${bookmarkThumbnail}) AS thumbnail_key, notes, tags,
      saved_at, read_at, starred, collection_id, pinned, capture_state, import_capture, trashed_at,
      added_via, added_feed_title, added_device, imported_at,
      latest_version, last_checked_at, last_check_changed,
      copy_blocked(url) AS copy_blocked,
      capture_state = 'live' AND latest_version IS NULL AND last_removed_version IS NULL AND NOT copy_blocked(url)
        AND trashed_at IS NULL AND EXISTS (SELECT FROM import_capture_control WHERE automatic_copies)
        AS auto_copy_on_open
     FROM bookmarks WHERE id = $1
       AND (trashed_at IS NULL OR trashed_at > now() - interval '24 hours')`,
    [id],
  );
  return result.rows[0];
}

export async function fillMissingBookmarkTitle(
  bookmark: Bookmark,
  title: string,
) {
  if (
    bookmark.title_override ||
    (bookmark.title !== bookmark.url && bookmark.title !== bookmark.domain)
  )
    return;
  try {
    await libraryQuery(
      `UPDATE bookmarks SET title = $2
       WHERE id = $1 AND title IN (url, domain) AND title_override IS NULL
         AND latest_version IS NULL AND trashed_at IS NULL`,
      [bookmark.id, title],
    );
  } catch (error) {
    // A failed label update must not interrupt live reading.
    logServerError("bookmark.title_update", error);
  }
}

const lockPinOrder =
  "SELECT pg_advisory_xact_lock(hashtext('pin-order'),hashtext(library_user_id()::text))";

export async function setPinned(id: string, pinned: boolean) {
  return withLibraryWrite(async (client) => {
    await client.query(lockPinOrder);
    const result = await client.query(
      `UPDATE bookmarks SET pinned=$2,
        pin_position=CASE WHEN pinned=$2 THEN pin_position END
       WHERE id=$1 AND trashed_at IS NULL`,
      [id, pinned],
    );
    return result.rowCount === 1;
  });
}

export async function listPinOrder() {
  const { rows } = await libraryQuery<{
    id: string;
    title: string;
    domain: string;
  }>(
    `SELECT id, left(${bookmarkDisplayTitle}, 180) AS title, domain FROM bookmarks
     WHERE pinned AND trashed_at IS NULL ORDER BY ${pinOrder}`,
  );
  return { items: rows, revision: orderRevision(rows) };
}

export function reorderPins(ids: string[], revision: string) {
  return withLibraryWrite(async (client) => {
    await client.query(lockPinOrder);
    const { rows } = await client.query<{ id: string }>(
      `SELECT id FROM bookmarks WHERE pinned AND trashed_at IS NULL ORDER BY ${pinOrder} FOR UPDATE`,
    );
    if (!isCurrentOrder(rows, ids, revision)) return false;
    await client.query(
      `UPDATE bookmarks AS b SET pin_position=p.pos::int
       FROM unnest($1::uuid[]) WITH ORDINALITY AS p(id,pos)
       WHERE b.id=p.id AND b.pinned AND b.trashed_at IS NULL
         AND b.pin_position IS DISTINCT FROM p.pos`,
      [ids],
    );
    return true;
  });
}

export async function bookmarkFavicon(id: string) {
  const {
    rows: [row],
  } = await libraryQuery<{ url: string }>(
    "SELECT url FROM bookmarks WHERE id=$1 AND trashed_at IS NULL",
    [id],
  );
  return row ? new URL("/favicon.ico", row.url).href : null;
}

export async function setStarred(id: string, starred: boolean) {
  const result = await libraryQuery(
    "UPDATE bookmarks SET starred = $2 WHERE id = $1 AND trashed_at IS NULL",
    [id, starred],
  );
  return result.rowCount === 1;
}

export async function setRead(id: string, read: boolean, version?: number) {
  const result = await libraryQuery(
    `UPDATE bookmarks AS b SET read_at = CASE
      WHEN $2::boolean THEN coalesce(read_at, now()) ELSE NULL END
     WHERE id = $1 AND trashed_at IS NULL AND (
       $3::int IS NULL OR (
         latest_version = $3 AND EXISTS (
           SELECT FROM bookmark_versions AS v
           WHERE v.bookmark_id = b.id AND v.version = $3 AND v.article_html IS NOT NULL
         )
         AND read_at IS NULL
       )
     )`,
    [id, read, version ?? null],
  );
  return result.rowCount === 1;
}

export async function bulkUpdateBookmarks(
  ids: string[],
  action: BulkAction,
  tags: string[],
) {
  if (action === "trash") return trashBookmarks(ids, []);
  const statements = {
    read: "SET read_at = now() WHERE id = ANY($1::uuid[]) AND trashed_at IS NULL AND read_at IS NULL",
    unread:
      "SET read_at = NULL WHERE id = ANY($1::uuid[]) AND trashed_at IS NULL AND read_at IS NOT NULL",
  };
  if (action !== "add-tags" && action !== "remove-tags") {
    return (
      (await libraryQuery(`UPDATE bookmarks ${statements[action]}`, [ids]))
        .rowCount ?? 0
    );
  }
  const nextTags =
    action === "add-tags"
      ? "ARRAY(SELECT DISTINCT tag FROM unnest(b.tags || $2::text[]) tag ORDER BY tag)"
      : "ARRAY(SELECT tag FROM unnest(b.tags) tag WHERE NOT (tag = ANY($2::text[])))";
  return (
    (
      await libraryQuery(
        `UPDATE bookmarks AS b SET tags = ${nextTags}
     WHERE id = ANY($1::uuid[]) AND trashed_at IS NULL
       AND tags IS DISTINCT FROM ${nextTags}
       AND cardinality(${nextTags}) <= 20`,
        [ids, tags],
      )
    ).rowCount ?? 0
  );
}

export async function updateBookmarkTags(id: string, tags: string[]) {
  const result = await libraryQuery(
    "UPDATE bookmarks SET tags = $2 WHERE id = $1 AND trashed_at IS NULL",
    [id, tags],
  );
  return result.rowCount === 1;
}

export async function updateCapture({
  id,
  title,
  tags,
  readLater,
  collection,
}: CaptureEdit) {
  const result = await libraryQuery(
    `WITH destination AS MATERIALIZED (SELECT id FROM collections WHERE id=$5 FOR KEY SHARE)
    UPDATE bookmarks SET
       collection_id=CASE WHEN $6::boolean THEN $5 ELSE collection_id END,
       title_override = CASE WHEN $2::text IS NULL THEN title_override ELSE nullif($2, '') END,
       tags = coalesce($3::text[], tags),
       read_at = CASE $4::boolean WHEN true THEN NULL WHEN false THEN coalesce(read_at, now()) ELSE read_at END
     WHERE id = $1 AND trashed_at IS NULL AND ($5::uuid IS NULL OR EXISTS(SELECT FROM destination))`,
    [
      id,
      title ?? null,
      tags ?? null,
      readLater ?? null,
      collection || null,
      collection !== undefined,
    ],
  );
  return result.rowCount === 1;
}

export async function updateDetails(
  id: string,
  {
    title,
    tags,
    notes,
    collection,
  }: { title?: string; tags: string[]; notes: string; collection?: string },
) {
  const result = await libraryQuery(
    `WITH destination AS MATERIALIZED (SELECT id FROM collections WHERE id=$5 FOR KEY SHARE)
    UPDATE bookmarks SET tags = $2, notes = $3,
        title_override = CASE WHEN $4::text IS NULL THEN title_override ELSE nullif($4, '') END,
        collection_id=CASE WHEN $6::boolean THEN $5 ELSE collection_id END
      WHERE id = $1 AND (NOT $6::boolean OR trashed_at IS NULL)
         AND ($5::uuid IS NULL OR EXISTS (SELECT FROM destination))`,
    [
      id,
      tags,
      notes,
      title ?? null,
      collection || null,
      collection !== undefined,
    ],
  );
  return result.rowCount === 1;
}

interface ArticleVersion {
  version: number;
  captured_at: Date | null;
  title: string;
  byline: string | null;
  article_html: string | null;
  article_text: string | null;
  has_reader: boolean;
  has_original: boolean;
  metadata: ArticleMetadata | null;
}

export async function listVersions(id: string, latest: number) {
  const result = await libraryQuery<
    Pick<ArticleVersion, "version" | "captured_at">
  >(
    `SELECT version, captured_at FROM bookmark_versions
     WHERE bookmark_id = $1 AND version <= $2 ORDER BY version DESC`,
    [id, latest],
  );
  return result.rows;
}

export async function findVersion(
  id: string,
  version: number,
  html: "reader" | "unless-original" | "omit" = "reader",
) {
  const result = await libraryQuery<ArticleVersion>(
    `SELECT version, captured_at, title, byline, article_text, metadata,
       CASE WHEN $3 = 'reader' OR ($3 = 'unless-original' AND original_html IS NULL)
         THEN article_html END AS article_html,
       article_html IS NOT NULL AS has_reader,
       original_html IS NOT NULL AS has_original
     FROM bookmark_versions WHERE bookmark_id = $1 AND version = $2`,
    [id, version, html],
  );
  return result.rows[0];
}

export async function findReaderImage(
  id: string,
  version: number,
  index: number,
) {
  const { rows } = await libraryQuery<{
    source: string | null;
    legacy_html: string | null;
  }>(
    `SELECT v.reader_images[$3::int + 1] AS source,
       CASE WHEN v.reader_images IS NULL THEN v.article_html END AS legacy_html
     FROM bookmark_versions AS v JOIN bookmarks AS b ON b.id = v.bookmark_id
     WHERE v.bookmark_id = $1 AND v.version = $2
       AND (b.trashed_at IS NULL OR b.trashed_at > now() - interval '24 hours')`,
    [id, version, index],
  );
  return rows[0];
}

export async function findOriginalSnapshot(id: string, version: number | null) {
  const result = await libraryQuery<{ html: string; url: string }>(
    `SELECT v.original_html AS html, b.url FROM bookmarks AS b
     JOIN bookmark_versions AS v ON v.bookmark_id = b.id AND v.version = coalesce($2::int, b.latest_version)
     WHERE b.id = $1 AND v.original_html IS NOT NULL
       AND (b.trashed_at IS NULL OR b.trashed_at > now() - interval '24 hours')`,
    [id, version],
  );
  return result.rows[0];
}

export async function deleteOlderVersion(id: string, version: number) {
  const result = await libraryQuery(
    `WITH removed AS (
       DELETE FROM bookmark_versions AS v USING bookmarks AS b
       WHERE v.bookmark_id = $1 AND v.version = $2 AND b.id = v.bookmark_id
         AND b.trashed_at IS NULL AND b.latest_version > v.version
       RETURNING v.bookmark_id, v.version
     ), cleared_positions AS (
       DELETE FROM reading_progress AS p USING removed AS v
       WHERE p.bookmark_id = v.bookmark_id AND p.version = v.version
     )
     SELECT bookmark_id FROM removed`,
    [id, version],
  );
  return result.rowCount === 1;
}

export async function deletePrivateCopy(
  id: string,
  confirmation: { version: number; highlights: number; notes: number },
) {
  return await withLibraryWrite(async (client) => {
    // Highlight creation and note edits also lock the bookmark. Read their
    // counts after taking the lock so the confirmation cannot miss a new note.
    const locked = await client.query(
      `SELECT id FROM bookmarks WHERE id = $1 AND latest_version = $2 AND trashed_at IS NULL
         AND capture_state IN ('ready', 'unavailable') FOR UPDATE`,
      [id, confirmation.version],
    );
    if (!locked.rowCount) return false;
    const {
      rows: [loss],
    } = await client.query<{ highlights: number; notes: number }>(
      `SELECT count(*)::int AS highlights, count(*) FILTER (WHERE note <> '')::int AS notes
       FROM bookmark_highlights WHERE bookmark_id = $1 AND version IS NOT NULL`,
      [id],
    );
    if (
      loss.highlights !== confirmation.highlights ||
      loss.notes !== confirmation.notes
    ) {
      return false;
    }
    await client.query(
      `UPDATE bookmarks SET capture_state = 'live', latest_version = NULL,
         last_removed_version = latest_version, article_text = NULL, byline = NULL, feed_snapshot = NULL,
         title = coalesce(nullif(link_metadata->>'title', ''), title),
         excerpt = NULL, thumbnail_url = NULL, last_checked_at = NULL, last_check_changed = NULL
       WHERE id = $1`,
      [id],
    );
    await client.query("DELETE FROM bookmark_versions WHERE bookmark_id = $1", [
      id,
    ]);
    await client.query(
      "DELETE FROM reading_progress WHERE bookmark_id = $1 AND version <> $2",
      [id, liveProgressVersion],
    );
    return true;
  });
}

// The bookmark and its failed job record the same completion time. Match that
// timestamp so a bulk action skips bookmarks rechecked by a concurrent worker.
const captureSelection = `(
  b.id = ANY($1::uuid[]) OR ($1::uuid[] IS NULL AND b.capture_state = 'unavailable' AND EXISTS (
    SELECT FROM jobs AS j WHERE j.owner_id = b.owner_id AND j.bookmark_id = b.id AND j.type = 'article_capture'
      AND j.state = 'failed' AND j.finished_at = b.last_checked_at AND j.error_code = ANY($2::text[])
  ))
)`;

export async function queueCapture(id: string) {
  return (await queueCaptures([id], [])) === 1;
}

export function retryTimedOutCaptures() {
  return queueCaptures(null, timeoutCaptureCodes);
}

async function queueCaptures(ids: string[] | null, failureCodes: string[]) {
  const result = await libraryQuery(
    `WITH queued AS (
       UPDATE bookmarks AS b SET capture_state = 'pending', import_capture = false
       WHERE ${captureSelection} AND trashed_at IS NULL AND capture_state IN ('live', 'ready', 'unavailable')
       RETURNING id
     )
     INSERT INTO jobs (type, bookmark_id, source)
     SELECT 'article_capture', id, 'refresh' FROM queued`,
    [ids, failureCodes],
  );
  return result.rowCount ?? 0;
}

export function trashGoneBookmarks() {
  return trashBookmarks(null, goneCaptureCodes);
}

async function trashBookmarks(ids: string[] | null, failureCodes: string[]) {
  const result = await libraryQuery(
    `WITH changed AS (
       UPDATE bookmarks AS b SET trashed_at = now(), claim_id = NULL, claimed_at = NULL,
         last_checked_at = CASE WHEN import_capture AND capture_state = 'fetching' THEN import_attempted_at ELSE last_checked_at END,
         capture_state = CASE
           WHEN capture_state = 'fetching' AND import_capture THEN 'unavailable'
           WHEN capture_state = 'fetching' THEN 'pending'
           ELSE capture_state END
       WHERE ${captureSelection} AND trashed_at IS NULL RETURNING id
     ), stopped AS (
       UPDATE jobs AS j SET
         state = CASE WHEN j.source = 'import' THEN 'failed' ELSE 'queued' END,
         finished_at = CASE WHEN j.source = 'import' THEN now() END,
         started_at = CASE WHEN j.source = 'import' THEN j.started_at END,
         error_code = CASE WHEN j.source = 'import' THEN 'interrupted' END,
         claim_id = NULL
       FROM changed WHERE j.bookmark_id = changed.id AND j.type = 'article_capture' AND j.state = 'running'
     ) SELECT id FROM changed`,
    [ids, failureCodes],
  );
  return result.rowCount ?? 0;
}

export async function changeBookmarkLifecycle(
  id: string,
  action: LifecycleAction,
) {
  if (action === "trash") return (await trashBookmarks([id], [])) === 1;
  const result = await libraryQuery(
    "UPDATE bookmarks SET trashed_at = NULL WHERE id = $1 AND trashed_at > now() - interval '24 hours'",
    [id],
  );
  return result.rowCount === 1;
}

export async function emptyTrash() {
  await libraryQuery("DELETE FROM bookmarks WHERE trashed_at IS NOT NULL");
}

export async function purgeExpiredTrash() {
  await database().query(
    "DELETE FROM bookmarks WHERE trashed_at <= now() - interval '24 hours'",
  );
}
