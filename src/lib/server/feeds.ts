import {
  activeFeedHideRules,
  feedItemHidden,
  matchingFeedHideRules,
} from "./feed-hide-rules.ts";
import { listFeedFolders } from "./feed-folders.ts";
import type { FeedStatus } from "../feed-view.ts";
import {
  type ReadingBatch,
  readingExcerpt,
  readingPreviewLimit,
} from "../feed-reading.ts";
import type { FeedDateRange } from "./feed-day.ts";
import {
  type BookmarkDevice,
  bookmarkDigest,
  saveBookmark,
} from "./bookmarks.ts";
import { requestSlots } from "./request-slots.ts";
import type { NewFeedSubscription } from "./feed-subscriptions.ts";
import {
  libraryQuery,
  libraryTransaction,
  withLibrary,
  withLibraryRead,
  withLibraryWrite,
} from "./library-db.ts";
import { fetchPublicFeed, PublicDownloadError } from "./public-url.ts";
import { InvalidFeedDocument, readFeedRefresh } from "./feed-refresh-cache.ts";
import { database } from "./db.ts";
import { logServer, logServerError } from "./server-log.ts";

interface Subscription {
  id: string;
  title: string;
  url: string;
  folder_id: string | null;
  description: string | null;
  website_url: string | null;
  icon_key: string | null;
  refreshed_at: Date | null;
  last_checked_at: Date | null;
  refresh_error: string | null;
  unread: number;
  items: number;
}

interface Item {
  id: string;
  feed_id: string;
  url: string;
  discussion_url: string | null;
  discussion_count: number | null;
  byline: string | null;
  title: string;
  summary: string;
  displayed_at: Date;
  has_publication_date: boolean;
  read_at: Date | null;
  bookmark_id: string | null;
  bookmark_read_at: Date | null;
  bookmark_trashed_at: Date | null;
  keep_visible?: boolean;
  hidden_by?: string[];
}

const pageSize = 30;
const refreshBatch = 4;
export const feedRefreshSlot = requestSlots(2);

const feedItemScope = `($1::uuid IS NULL OR i.feed_id = $1)
  AND ($2::timestamptz IS NULL OR coalesce(i.published_at, i.discovered_at) >= $2)
  AND ($3::timestamptz IS NULL OR coalesce(i.published_at, i.discovered_at) < $3)
  AND ($4::text IS NULL OR coalesce(f.folder_id::text, 'unfiled') = $4)
  AND ($5::text IS NULL OR $5 = ANY(i.topics))`;

function feedItemScopeParams(
  feed: string | null,
  day: FeedDateRange | undefined,
  folder: string | null,
  topic: string | null,
) {
  return [
    feed,
    day?.start ?? null,
    day?.end ?? null,
    folder,
    feed ? topic : null,
  ];
}

const subscriptionFields = `f.id, f.title, f.url, f.folder_id, f.description, f.website_url,
  md5(f.icon_url) AS icon_key, f.refreshed_at, f.last_checked_at, f.refresh_error`;

type SubscriptionCounts = Subscription & {
  topic_items: number;
  topic_unread: number;
};

async function hasActiveHideRules() {
  const { rowCount } = await libraryQuery(
    `WITH ${activeFeedHideRules} SELECT 1 FROM active_hide_rules LIMIT 1`,
  );
  return Boolean(rowCount);
}

export function listFeedSubscriptions({
  day,
  hidden = false,
  feed = null,
  topic = null,
}: {
  day?: FeedDateRange;
  hidden?: boolean;
  feed?: string | null;
  topic?: string | null;
} = {}) {
  return withLibraryRead(async () => {
    // The unfiltered inbox can count from the feed and unread indexes. The
    // rule check and counts must use the same snapshot.
    if (!day && !topic && !hidden && !(await hasActiveHideRules())) {
      return (
        await libraryQuery<SubscriptionCounts>(
          `SELECT ${subscriptionFields},
            (SELECT count(*)::int FROM feed_items WHERE feed_id = f.id) AS items,
            (SELECT count(*)::int FROM feed_items WHERE feed_id = f.id AND read_at IS NULL) AS unread,
            0 AS topic_items, 0 AS topic_unread
           FROM feed_subscriptions f ORDER BY lower(f.title), f.id`,
        )
      ).rows;
    }
    const { rows } = await libraryQuery<SubscriptionCounts>(
      `WITH ${activeFeedHideRules}
       SELECT ${subscriptionFields},
         count(i.id)::int AS items,
         count(i.id) FILTER (WHERE i.read_at IS NULL)::int AS unread,
         count(i.id) FILTER (WHERE f.id = $4 AND $5 = ANY(i.topics))::int AS topic_items,
         count(i.id) FILTER (WHERE f.id = $4 AND $5 = ANY(i.topics) AND i.read_at IS NULL)::int AS topic_unread
       FROM feed_subscriptions f LEFT JOIN feed_items i ON i.feed_id = f.id AND ${feedItemHidden(
         "i",
         "f",
       )} = $3::boolean
         AND ($1::timestamptz IS NULL OR coalesce(i.published_at, i.discovered_at) >= $1)
         AND ($2::timestamptz IS NULL OR coalesce(i.published_at, i.discovered_at) < $2)
       GROUP BY f.id ORDER BY lower(f.title), f.id`,
      [day?.start ?? null, day?.end ?? null, hidden, feed, topic],
    );
    return rows;
  });
}

export async function listFeedEntries(
  feed: string | null,
  status: FeedStatus,
  page: number,
  day: FeedDateRange | undefined,
  cursor?: { at: string; id: string },
  query = "",
) {
  const { rows } = await libraryQuery<
    Pick<
      Item,
      | "id"
      | "feed_id"
      | "title"
      | "url"
      | "summary"
      | "displayed_at"
      | "read_at"
    > & {
      source: string;
      topics: string[];
      position: { at: string; id: string };
    }
  >(
    `WITH ${activeFeedHideRules}
    SELECT i.id,i.feed_id,f.title AS source,i.title,i.url,i.topics,left(i.summary,800) AS summary,
      coalesce(i.published_at,i.discovered_at) AS displayed_at,i.read_at,
      json_build_object('at',coalesce(i.published_at,i.discovered_at),'id',i.id) AS position
    FROM feed_items i JOIN feed_subscriptions f ON f.id=i.feed_id
    WHERE ${feedItemScope} AND NOT ${feedItemHidden("i", "f")}
      AND ($6::text='all' OR (i.read_at IS NULL)=($6='unread'))
      AND ($7::timestamptz IS NULL OR (coalesce(i.published_at,i.discovered_at),i.id)<($7,$8::uuid))
      AND ($11::text='' OR i.hide_text @@ plainto_tsquery('simple',feed_hide_words($11))
        OR (cardinality(i.topics)>0 AND to_tsvector('simple',feed_hide_words(array_to_string(i.topics,' ')))
          @@ plainto_tsquery('simple',feed_hide_words($11))))
    ORDER BY displayed_at DESC,i.id DESC LIMIT $9 OFFSET $10`,
    [
      ...feedItemScopeParams(feed, day, null, null),
      status,
      cursor?.at ?? null,
      cursor?.id ?? null,
      pageSize + 1,
      cursor ? 0 : (page - 1) * pageSize,
      query,
    ],
  );
  const hasNext = rows.length > pageSize;
  return {
    day,
    hasNext,
    nextCursor: hasNext ? rows[pageSize - 1].position : null,
    items: rows
      .slice(0, pageSize)
      .map(({ position: _position, ...item }) => item),
  };
}

export function feedInbox(
  feed: string | null,
  status: FeedStatus,
  page: number,
  day?: FeedDateRange,
  folder: string | null = null,
  topic: string | null = null,
  hidden = false,
  span = 1,
) {
  const limit = pageSize * span;
  return withLibraryRead(async () => {
    // Rule predicates can push even a small, indexed inbox past PostgreSQL's
    // JIT threshold. Compilation then costs more than the page query itself.
    await libraryQuery("SET LOCAL jit = off");
    const subscriptions = await listFeedSubscriptions({
      day,
      hidden,
      feed,
      topic,
    });
    const scope = feedItemScopeParams(feed, day, folder, topic);
    const { rows } = await libraryQuery<
      Item & {
        thumbnail_key: string | null;
        bookmark_tags: string[];
        collection: { id: string; name: string; icon: string } | null;
      }
    >(
      `WITH ${activeFeedHideRules}, page AS MATERIALIZED (
         SELECT i.id, coalesce(i.published_at, i.discovered_at) AS displayed_at
         FROM feed_items i JOIN feed_subscriptions f ON f.id = i.feed_id
         WHERE ${feedItemScope} AND ${feedItemHidden("i", "f")} = $9::boolean
           AND ($6::text = 'all' OR (i.read_at IS NULL) = ($6 = 'unread'))
         ORDER BY displayed_at DESC, i.id DESC LIMIT $7 OFFSET $8
       )
       SELECT i.id, i.feed_id, i.title, i.url, i.discussion_url, i.discussion_count, i.byline,
         i.summary, i.read_at, md5(i.thumbnail_url) AS thumbnail_key, i.keep_visible,
         CASE WHEN $9::boolean THEN ARRAY(SELECT DISTINCT name FROM (${matchingFeedHideRules(
           "i",
           "f",
         )}) matches ORDER BY name)
           ELSE ARRAY[]::text[] END AS hidden_by,
         p.displayed_at, i.published_at IS NOT NULL AS has_publication_date,
         b.id AS bookmark_id, b.read_at AS bookmark_read_at,
         b.trashed_at AS bookmark_trashed_at,
         CASE WHEN b.trashed_at IS NULL THEN coalesce(b.tags, ARRAY[]::text[]) ELSE ARRAY[]::text[] END AS bookmark_tags,
         CASE WHEN c.id IS NOT NULL THEN json_build_object('id',c.id,'name',c.name,'icon',c.icon) END AS collection
       FROM page p JOIN feed_items i ON i.id = p.id JOIN feed_subscriptions f ON f.id = i.feed_id
       LEFT JOIN bookmarks b ON b.owner_id = f.owner_id AND b.url_digest = i.url_digest
         AND (b.trashed_at IS NULL OR b.trashed_at > now() - interval '24 hours')
       LEFT JOIN collections c ON c.id = b.collection_id AND b.trashed_at IS NULL
       ORDER BY p.displayed_at DESC, p.id DESC`,
      [...scope, status, limit + 1, (page - 1) * pageSize, hidden],
    );
    const countForStatus = (all: number, unread: number) =>
      ({ all, unread, read: all - unread })[status];
    const folders = new Map<string, number>();
    let allFeedsCount = 0;
    let matchingCount = 0;
    let matchingUnread = 0;
    const feeds = subscriptions.map(({ topic_items, topic_unread, ...sub }) => {
      const folderId = sub.folder_id ?? "unfiled";
      const unfiltered = countForStatus(sub.items, sub.unread);
      allFeedsCount += unfiltered;
      folders.set(folderId, (folders.get(folderId) ?? 0) + unfiltered);

      const inTopic = Boolean(topic && feed === sub.id);
      const items = inTopic ? topic_items : sub.items;
      const unread = inTopic ? topic_unread : sub.unread;
      const count = countForStatus(items, unread);
      if ((!feed || feed === sub.id) && (!folder || folder === folderId)) {
        matchingCount += count;
        matchingUnread += unread;
      }
      return { ...sub, items, unread, matchingCount: count };
    });
    return {
      subscriptions: feeds,
      allFeedsCount,
      folderCounts: Object.fromEntries(folders),
      matchingCount,
      matchingUnread: hidden || status === "read" ? 0 : matchingUnread,
      topics: feed
        ? await listFeedTopics(feed, status, day, folder, topic, hidden)
        : [],
      folders: await listFeedFolders(),
      items: rows.slice(0, limit),
      hasNext: rows.length > limit,
    };
  });
}

async function listFeedTopics(
  feed: string,
  status: FeedStatus,
  day: FeedDateRange | undefined,
  folder: string | null,
  selected: string | null,
  hidden: boolean,
) {
  const { rows } = await libraryQuery<{ topic: string; count: number }>(
    `WITH ${activeFeedHideRules}, topic_counts AS (
       SELECT topic, count(*) FILTER (
         WHERE ($2::text = 'all' OR (i.read_at IS NULL) = ($2 = 'unread'))
           AND ($3::timestamptz IS NULL OR coalesce(i.published_at, i.discovered_at) >= $3)
           AND ($4::timestamptz IS NULL OR coalesce(i.published_at, i.discovered_at) < $4)
           AND ($5::text IS NULL OR coalesce(f.folder_id::text, 'unfiled') = $5)
       )::int AS count
       FROM feed_items i JOIN feed_subscriptions f ON f.id = i.feed_id
       CROSS JOIN unnest(i.topics) AS topic
       WHERE i.feed_id = $1 AND ${feedItemHidden(
         "i",
         "f",
       )} = $7::boolean GROUP BY topic
     )
     SELECT topic, count FROM topic_counts WHERE count > 0 OR topic = $6
     ORDER BY (topic = $6) DESC NULLS LAST, count DESC, topic LIMIT 100`,
    [
      feed,
      status,
      day?.start ?? null,
      day?.end ?? null,
      folder,
      selected,
      hidden,
    ],
  );
  return rows.sort((a, b) => a.topic.localeCompare(b.topic));
}

export const feedSubscriptionLimit = 50;

export async function subscribeToFeeds(feeds: readonly NewFeedSubscription[]) {
  const client = await libraryTransaction();
  let discard = false;
  try {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended(library_user_id()::text, 32001))",
    );
    const { rows: existing } = await client.query<{ url: string }>(
      "SELECT url FROM feed_subscriptions",
    );
    const known = new Set(existing.map(({ url }) => url));
    const unique = [...new Map(feeds.map((feed) => [feed.url, feed])).values()];
    const fresh = unique.filter(({ url }) => !known.has(url));
    const selected = fresh.slice(
      0,
      Math.max(0, feedSubscriptionLimit - known.size),
    );
    const { rows: inserted } = selected.length
      ? await client.query<{ id: string }>(
          `WITH input AS (
             SELECT value->>'url' AS url, value->>'title' AS title,
                    nullif(value->>'folder', '') AS folder, ordinality
             FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY
           ), folders AS (
             INSERT INTO feed_folders (name)
             SELECT DISTINCT ON (lower(folder)) folder FROM input
             WHERE folder IS NOT NULL ORDER BY lower(folder), ordinality
             ON CONFLICT (owner_id, lower(name)) DO SELECT FOR SHARE
             RETURNING id, name
           )
           INSERT INTO feed_subscriptions (url, title, folder_id)
           SELECT input.url, coalesce(input.title, ''), f.id
           FROM input LEFT JOIN folders f ON lower(f.name) = lower(input.folder)
           ORDER BY input.ordinality
           ON CONFLICT (owner_id, url) DO NOTHING RETURNING id`,
          [JSON.stringify(selected)],
        )
      : { rows: [] };
    await client.query("COMMIT");
    return {
      inserted,
      existing: unique.length - fresh.length,
      overLimit: fresh.length - selected.length,
    };
  } catch (error) {
    discard = !(await client.query("ROLLBACK").then(
      () => true,
      () => false,
    ));
    throw error;
  } finally {
    client.release(discard);
  }
}

export async function followedFeedUrls() {
  const { rows } = await libraryQuery<{ url: string }>(
    "SELECT url FROM feed_subscriptions",
  );
  return new Set(rows.map(({ url }) => url));
}

export async function subscribeToFeed(url: string) {
  return (await subscribeToFeeds([{ url }])).inserted[0]?.id;
}

export async function unsubscribeFromFeed(id: string) {
  return (
    (await libraryQuery("DELETE FROM feed_subscriptions WHERE id = $1", [id]))
      .rowCount === 1
  );
}

export async function findFeedItem(id: string) {
  return (
    await libraryQuery<
      Pick<Item, "url" | "title"> & { feed_title: string; feed_url: string }
    >(
      `SELECT i.url, i.title, f.title AS feed_title, f.url AS feed_url
     FROM feed_items AS i JOIN feed_subscriptions AS f ON f.id = i.feed_id
     WHERE i.id = $1`,
      [id],
    )
  ).rows[0];
}

export async function saveFeedEntry(
  id: string,
  readLater: boolean,
  device?: BookmarkDevice | null,
) {
  const item = await findFeedItem(id);
  if (!item) return;
  return saveBookmark({
    url: item.url,
    title: item.title,
    readLater,
    device,
    origin: {
      kind: "feed",
      itemId: id,
      title: item.feed_title || new URL(item.feed_url).hostname,
    },
  });
}

export async function findFeedThumbnailUrl(id: string) {
  const { rows } = await libraryQuery<{ thumbnail_url: string | null }>(
    "SELECT thumbnail_url FROM feed_items WHERE id = $1",
    [id],
  );
  return rows[0]?.thumbnail_url ?? null;
}

export async function findFeedReadingText(
  id: string,
  offset = 0,
  length?: number,
) {
  const { rows } = await libraryQuery<{ text: string }>(
    `SELECT CASE WHEN $3::int IS NULL THEN coalesce(nullif(reader_text, ''), summary)
      ELSE substring(coalesce(nullif(reader_text, ''), summary) FROM $2::int FOR $3) END AS text
      FROM feed_items WHERE id = $1`,
    [id, offset + 1, length ?? null],
  );
  return rows[0]?.text;
}

export async function findFeedIconUrl(id: string) {
  const { rows } = await libraryQuery<{ icon_url: string | null }>(
    "SELECT icon_url FROM feed_subscriptions WHERE id = $1",
    [id],
  );
  return rows[0]?.icon_url ?? null;
}

export async function markFeedItem(id: string, read: boolean) {
  return (await markFeedItems([id], read))[0];
}

export async function markFeedItems(ids: string[], read: boolean) {
  return (
    await libraryQuery<Pick<Item, "id" | "url">>(
      `UPDATE feed_items SET read_at = CASE WHEN $2::boolean THEN coalesce(read_at, now()) ELSE NULL END
     WHERE id = ANY($1::uuid[]) RETURNING id, url`,
      [ids, read],
    )
  ).rows;
}

export function feedUnreadBadge({
  feed,
  folder,
  day,
}: {
  feed: string | null;
  folder: string | null;
  day?: FeedDateRange;
}) {
  return withLibraryRead(async () => {
    const count = await feedUnreadCount(feed, day, folder);
    if (count) return { count, elsewhere: false };
    if (!feed && !folder && !day) return null;
    const elsewhere = await feedUnreadCount();
    return elsewhere ? { count: elsewhere, elsewhere: true } : null;
  });
}

export function feedUnreadCount(
  feed: string | null = null,
  day?: FeedDateRange,
  folder: string | null = null,
  topic: string | null = null,
) {
  return withLibraryRead(async () => {
    if (!feed && !day && !folder && !topic && !(await hasActiveHideRules())) {
      const { rows } = await libraryQuery<{ count: number }>(
        `SELECT count(*)::int AS count FROM feed_subscriptions f
         JOIN feed_items i ON i.feed_id = f.id WHERE i.read_at IS NULL`,
      );
      return rows[0].count;
    }
    const { rows } = await libraryQuery<{ count: number }>(
      `WITH ${activeFeedHideRules}
     SELECT count(*)::int AS count FROM feed_items i JOIN feed_subscriptions f ON i.feed_id = f.id
     WHERE i.read_at IS NULL AND ${feedItemScope} AND NOT ${feedItemHidden(
       "i",
       "f",
     )}`,
      feedItemScopeParams(feed, day, folder, topic),
    );
    return rows[0].count;
  });
}

export async function markAllFeedItemsRead(
  feed: string | null,
  day?: FeedDateRange,
  folder: string | null = null,
  topic: string | null = null,
) {
  const { rowCount } = await libraryQuery(
    `WITH ${activeFeedHideRules}
     UPDATE feed_items i SET read_at = now()
     FROM feed_subscriptions f
     WHERE i.feed_id = f.id AND i.read_at IS NULL AND ${feedItemScope} AND NOT ${feedItemHidden(
       "i",
       "f",
     )}`,
    feedItemScopeParams(feed, day, folder, topic),
  );
  return rowCount ?? 0;
}

interface FeedRefresh {
  id: string;
  url: string;
  effective_url: string | null;
  etag: string | null;
  last_modified: string | null;
  lease: string;
  previous_refresh_at: string;
  previous_attempted_at: string | null;
}

type RefreshScope = { feed?: string | null; folder?: string | null };
const overdueFeed =
  "(refreshed_at IS NULL OR refreshed_at <= now() - interval '24 hours')";

async function claimDueFeed(
  { feed = null, folder = null }: RefreshScope,
  background = false,
  manual = false,
) {
  // Expire items and remember their keys before fetching, even for an unchanged feed.
  const { rows } = await libraryQuery<FeedRefresh>(
    `WITH due AS (
       SELECT id, next_refresh_at, last_attempted_at FROM feed_subscriptions
       WHERE ($1::uuid IS NULL OR id = $1)
         AND ($2::text IS NULL OR coalesce(folder_id::text, 'unfiled') = $2)
         AND (NOT $3::boolean OR ${overdueFeed})
         AND (next_refresh_at <= now() OR (
           NOT $3::boolean AND ($4::boolean OR $1::uuid IS NOT NULL) AND
           (last_attempted_at IS NULL OR last_attempted_at <= now() - interval '2 minutes')
         ))
       ORDER BY next_refresh_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
     ), expired AS (
       DELETE FROM feed_items i USING due
       WHERE i.feed_id = due.id AND i.read_at <= now() - interval '30 days'
       RETURNING i.item_key
     )
     UPDATE feed_subscriptions f
     SET next_refresh_at = now() + interval '15 minutes', last_attempted_at = now(),
       expired_item_keys = f.expired_item_keys || ARRAY(SELECT item_key FROM expired)
     FROM due WHERE f.id = due.id
     RETURNING f.id, url, effective_url, etag, last_modified, f.next_refresh_at::text AS lease,
       due.next_refresh_at::text AS previous_refresh_at,
       due.last_attempted_at::text AS previous_attempted_at`,
    [feed, folder, background, manual],
  );
  return rows[0];
}

function feedRefreshCounts() {
  return {
    checked: 0,
    failed: 0,
    downloads: 0,
    cacheHits: 0,
    errors: 0,
    failureReasons: new Map<string, number>(),
  };
}

async function refreshFeed(
  feed: FeedRefresh,
  signal: AbortSignal,
  download: typeof fetchPublicFeed,
  reparse: boolean,
  counts: ReturnType<typeof feedRefreshCounts>,
  manual = reparse,
) {
  let response: Awaited<ReturnType<typeof readFeedRefresh>>["response"];
  let parsed: Awaited<ReturnType<typeof readFeedRefresh>>["parsed"];
  let downloaded = false;
  try {
    ({ response, parsed } = await readFeedRefresh(
      feed.url,
      feed.effective_url && !reparse
        ? {
            url: feed.effective_url,
            etag: feed.etag,
            lastModified: feed.last_modified,
          }
        : undefined,
      signal,
      (...args) => {
        downloaded = true;
        counts.downloads++;
        return download(...args);
      },
      manual,
    ));
    if (!downloaded) counts.cacheHits++;
    signal.throwIfAborted();
  } catch (error) {
    if (signal.aborted) {
      await libraryQuery(
        `UPDATE feed_subscriptions SET next_refresh_at = $3, last_attempted_at = $4
         WHERE id = $1 AND next_refresh_at = $2::timestamptz`,
        [
          feed.id,
          feed.lease,
          feed.previous_refresh_at,
          feed.previous_attempted_at,
        ],
      );
      return false;
    }
    const message =
      error instanceof InvalidFeedDocument
        ? error.message
        : error instanceof PublicDownloadError &&
            error.code === "nonpublic_address"
          ? "The feed must be hosted at a public address."
          : "The feed could not be reached. Bookmarkable will retry automatically.";
    const reason =
      error instanceof InvalidFeedDocument
        ? "invalid_document"
        : error instanceof PublicDownloadError
          ? error.code
          : "download_failed";
    const { rowCount } = await libraryQuery(
      `UPDATE feed_subscriptions SET refresh_error = $3, last_checked_at = now(),
         next_refresh_at = now() + interval '15 minutes'
       WHERE id = $1 AND next_refresh_at = $2::timestamptz`,
      [feed.id, feed.lease, message],
    );
    if (!rowCount) return false;
    counts.failureReasons.set(
      reason,
      (counts.failureReasons.get(reason) ?? 0) + 1,
    );
    return "failed" as const;
  }

  const entries =
    parsed?.entries.map((entry) => ({
      item_key: bookmarkDigest(entry.key).toString("hex"),
      url_digest: bookmarkDigest(entry.url).toString("hex"),
      url: entry.url,
      discussion_url: entry.discussionUrl,
      discussion_count: entry.discussionCount,
      byline: entry.byline,
      topics: entry.topics,
      title: entry.title,
      summary: entry.summary,
      reader_text: entry.readerText,
      thumbnail_url: entry.thumbnailUrl,
      published_at: entry.publishedAt,
    })) ?? [];
  // Keep the subscription lock through retention. A superseded download
  // must neither prune a newer refresh nor report it as its own success.
  return withLibraryWrite(async (client) => {
    const { rowCount } = await client.query(
      `WITH incoming AS (
       SELECT i.*, decode(i.item_key, 'hex') AS key_digest
       FROM jsonb_to_recordset($7::jsonb) AS i (
         item_key text, url text, url_digest text, discussion_url text, discussion_count integer,
         byline text, topics text[], title text, summary text,
         reader_text text, thumbnail_url text, published_at timestamptz
       )
     ), refreshed AS (
       UPDATE feed_subscriptions AS f SET title = coalesce(nullif($3, ''), title),
         description = CASE WHEN $8 THEN $9 ELSE description END,
         website_url = CASE WHEN $8 THEN $10 ELSE website_url END,
         icon_url = CASE WHEN $8 THEN $11 ELSE icon_url END,
         expired_item_keys = CASE WHEN $8 AND cardinality(f.expired_item_keys) > 0 THEN
           ARRAY(SELECT key_digest FROM incoming WHERE key_digest = ANY(f.expired_item_keys))
           ELSE f.expired_item_keys END,
         effective_url = $4, etag = $5, last_modified = $6, refreshed_at = now(), last_checked_at = now(),
         next_refresh_at = now() + interval '15 minutes', refresh_error = NULL
       WHERE id = $1 AND next_refresh_at = $2::timestamptz RETURNING id, expired_item_keys
     ), upserted AS (
     INSERT INTO feed_items (feed_id, item_key, url, url_digest, discussion_url, discussion_count,
       byline, topics, title, summary, reader_text, thumbnail_url, published_at)
     SELECT f.id, i.key_digest, i.url, decode(i.url_digest, 'hex'),
       i.discussion_url, i.discussion_count, i.byline, i.topics,
       i.title, i.summary, i.reader_text, i.thumbnail_url, i.published_at
     FROM refreshed f CROSS JOIN incoming i
     WHERE NOT (i.key_digest = ANY(f.expired_item_keys))
     ON CONFLICT (feed_id, item_key) DO UPDATE SET url = excluded.url, url_digest = excluded.url_digest,
       discussion_url = excluded.discussion_url, discussion_count = excluded.discussion_count,
       byline = excluded.byline, topics = excluded.topics,
       title = excluded.title, summary = excluded.summary, reader_text = excluded.reader_text,
       thumbnail_url = excluded.thumbnail_url, published_at = excluded.published_at
     WHERE (feed_items.url, feed_items.discussion_url, feed_items.discussion_count,
         feed_items.byline, feed_items.topics, feed_items.title, feed_items.summary,
         feed_items.reader_text, feed_items.thumbnail_url, feed_items.published_at)
       IS DISTINCT FROM (excluded.url, excluded.discussion_url, excluded.discussion_count,
         excluded.byline, excluded.topics, excluded.title, excluded.summary,
         excluded.reader_text, excluded.thumbnail_url, excluded.published_at)
     ) SELECT id FROM refreshed`,
      [
        feed.id,
        feed.lease,
        parsed?.title ?? null,
        response.url,
        response.headers.etag?.slice(0, 1024) ??
          (response.notModified ? feed.etag : null),
        response.headers["last-modified"]?.slice(0, 128) ??
          (response.notModified ? feed.last_modified : null),
        JSON.stringify(entries),
        Boolean(parsed),
        parsed?.description ?? null,
        parsed?.websiteUrl ?? null,
        parsed?.iconUrl ?? null,
      ],
    );
    if (!rowCount) return false;
    if (entries.length) {
      await client.query(
        `DELETE FROM feed_items WHERE id IN (
         SELECT id FROM feed_items WHERE feed_id = $1
         ORDER BY coalesce(published_at, discovered_at) DESC, id DESC OFFSET 500
       )`,
        [feed.id],
      );
    }
    return "checked" as const;
  });
}

export async function refreshDueFeeds(
  signal: AbortSignal,
  download = fetchPublicFeed,
  scope: RefreshScope = {},
  trigger: "browser" | "manual" = "browser",
) {
  const counts = feedRefreshCounts();
  const started = performance.now();
  const manual = trigger === "manual";
  let remaining = scope.feed
    ? 1
    : manual
      ? feedSubscriptionLimit
      : refreshBatch;
  try {
    const run = async () => {
      while (!signal.aborted && remaining-- > 0) {
        const feed = await claimDueFeed(scope, false, manual);
        if (!feed) break;
        // A manual single-feed refresh reparses the current document even if the publisher's copy is unchanged.
        const result = await refreshFeed(
          feed,
          signal,
          download,
          Boolean(scope.feed),
          counts,
          manual || Boolean(scope.feed),
        );
        if (!result) continue;
        counts.checked++;
        if (result === "failed") counts.failed++;
      }
    };
    const results = await Promise.allSettled(
      Array.from({ length: manual && !scope.feed ? refreshBatch : 1 }, run),
    );
    const error = results.find((result) => result.status === "rejected");
    if (error) throw error.reason;
    const { checked, failed } = counts;
    const subscribed =
      checked > 0 ||
      (!signal.aborted &&
        (
          await libraryQuery<{ subscribed: boolean }>(
            "SELECT EXISTS (SELECT FROM feed_subscriptions) AS subscribed",
          )
        ).rows[0].subscribed);
    return { checked, failed, more: checked === refreshBatch, subscribed };
  } catch (error) {
    counts.errors++;
    throw error;
  } finally {
    if (trigger === "manual" || counts.failed) {
      logServer(
        counts.failed || counts.errors || signal.aborted ? "warn" : "info",
        "feeds.refresh",
        {
          trigger,
          scope: scope.feed ? "feed" : scope.folder ? "folder" : "all",
          ...counts,
          failureReasons: Object.fromEntries(counts.failureReasons),
          aborted: signal.aborted,
          durationMs: Math.round(performance.now() - started),
        },
      );
    }
  }
}

export async function refreshOverdueFeeds(
  signal: AbortSignal,
  download = fetchPublicFeed,
) {
  const counts = feedRefreshCounts();
  const started = performance.now();
  try {
    const { rows } = await database().query<{
      id: string;
      owner_id: string;
      url: string;
    }>(
      `SELECT f.id, f.owner_id, f.url FROM feed_subscriptions f
       JOIN app_users u ON u.id = f.owner_id AND u.disabled_at IS NULL
       WHERE next_refresh_at <= now() AND ${overdueFeed}
       ORDER BY next_refresh_at, f.id LIMIT 256`,
    );
    const due = rows.sort((a, b) => a.url.localeCompare(b.url)).values();
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        for (const { id, owner_id } of due) {
          if (signal.aborted) return;
          try {
            await withLibrary(owner_id, async () => {
              const feed = await claimDueFeed({ feed: id }, true);
              if (!feed) return;
              const result = await refreshFeed(
                feed,
                signal,
                download,
                false,
                counts,
              );
              if (result) counts.checked++;
              if (result === "failed") counts.failed++;
            });
          } catch (error) {
            counts.errors++;
            logServerError("feeds.sweep_refresh_error", error);
          }
        }
      }),
    );
  } catch (error) {
    counts.errors++;
    throw error;
  } finally {
    logServer(counts.failed || counts.errors ? "warn" : "info", "feeds.sweep", {
      ...counts,
      failureReasons: Object.fromEntries(counts.failureReasons),
      aborted: signal.aborted,
      durationMs: Math.round(performance.now() - started),
    });
  }
}

interface ReadingItem extends Item {
  reader_text: string;
  feed_title: string;
  feed_url: string;
  previous_id: string | null;
  next_id: string | null;
  list_position: number | null;
  list_total: number | null;
}

const readingSessionsForOwner =
  "FROM feed_reading_sessions WHERE owner_id = library_user_id()";

function feedReadingFilters(
  feed: string | null,
  day: FeedDateRange | undefined,
  folder: string | null,
  status: FeedStatus,
  topic: string | null,
) {
  return [
    feed,
    day?.start ?? null,
    day?.end ?? null,
    folder,
    status,
    feed ? topic : null,
  ];
}

function feedReadingSessionKey(
  filters: ReturnType<typeof feedReadingFilters>,
  listedAt: Date,
  anchor: string | null,
  hidden: boolean,
) {
  return bookmarkDigest(JSON.stringify([...filters, listedAt, anchor, hidden]));
}

async function ensureFeedReadingSession(
  scope: Buffer,
  filters: unknown[],
  listedAt: Date,
  listAnchor: string | null,
  hidden: boolean,
) {
  await withLibraryWrite(async (client) => {
    await client.query(
      `SELECT pg_advisory_xact_lock(hashtextextended('feed-reading:' || library_user_id()::text, 0))`,
    );
    const { rowCount } = await client.query(
      `SELECT 1 ${readingSessionsForOwner} AND scope = $1`,
      [scope],
    );
    if (rowCount) return;
    await client.query(
      `DELETE FROM feed_reading_sessions WHERE owner_id = library_user_id()
       AND scope IN (SELECT scope FROM feed_reading_sessions
         WHERE owner_id = library_user_id() ORDER BY created_at DESC OFFSET 7)`,
    );
    await client.query(
      `WITH ${activeFeedHideRules}
       INSERT INTO feed_reading_sessions (scope, items)
       SELECT $1, ARRAY(
         SELECT j.id FROM feed_items j JOIN feed_subscriptions s ON j.feed_id = s.id
         WHERE j.discovered_at <= $8 AND ${feedItemHidden(
           "j",
           "s",
         )} = $10::boolean
           AND ($2::uuid IS NULL OR j.feed_id = $2)
           AND ($6::text = 'all' OR j.id = $9::uuid OR (j.read_at IS NULL OR j.read_at >= $8) = ($6 = 'unread'))
           AND ($5::text IS NULL OR coalesce(s.folder_id::text, 'unfiled') = $5)
           AND ($7::text IS NULL OR $7 = ANY(j.topics))
           AND ($3::timestamptz IS NULL OR coalesce(j.published_at, j.discovered_at) >= $3)
           AND ($4::timestamptz IS NULL OR coalesce(j.published_at, j.discovered_at) < $4)
         ORDER BY coalesce(j.published_at, j.discovered_at) DESC, j.id DESC
       )`,
      [scope, ...filters, listedAt, listAnchor, hidden],
    );
  });
}

export const feedReadingBatchSize = 12;

export async function feedReadingBatch(
  {
    feed,
    day,
    folder,
    topic,
    listedAt,
    status,
  }: {
    feed: string | null;
    day?: FeedDateRange;
    folder: string | null;
    topic: string | null;
    listedAt: Date;
    status: FeedStatus;
  },
  offset: number,
  showImages: boolean,
) {
  const filters = feedReadingFilters(feed, day, folder, status, topic);
  const scope = feedReadingSessionKey(filters, listedAt, null, false);
  const loadBatch = () =>
    libraryQuery<{
      total: number;
      already_read: number | null;
      items: Omit<ReadingBatch["items"][number], "clipped">[];
    }>(
      `WITH ${activeFeedHideRules}, snapshot AS MATERIALIZED (
         SELECT items, items[$2::int + 1:$2::int + $3::int] AS batch, cardinality(items) AS total
         ${readingSessionsForOwner} AND scope = $1
       )
       SELECT total,
         CASE WHEN $2::int = 0 THEN (
           SELECT count(*)::int FROM feed_items
           WHERE id = ANY(snapshot.items) AND read_at IS NOT NULL
         ) END AS already_read,
         coalesce((
         SELECT json_agg(item.data ORDER BY entry.ordinal)
         FROM unnest(snapshot.batch) WITH ORDINALITY AS entry(id, ordinal)
         JOIN feed_items i ON i.id = entry.id
         JOIN feed_subscriptions f ON f.id = i.feed_id
         LEFT JOIN bookmarks b ON b.owner_id = f.owner_id AND b.url_digest = i.url_digest
           AND (b.trashed_at IS NULL OR b.trashed_at > now() - interval '24 hours')
         CROSS JOIN LATERAL (SELECT json_build_object(
           'id', i.id, 'title', i.title, 'url', i.url,
           'discussionUrl', i.discussion_url, 'discussionCount', i.discussion_count,
           'bookmark', CASE WHEN b.id IS NOT NULL THEN json_build_object(
             'id', b.id, 'location', CASE WHEN b.trashed_at IS NOT NULL THEN 'trash'
               WHEN b.read_at IS NOT NULL THEN 'library' ELSE 'queue' END
           ) END,
           'source', coalesce(nullif(f.title, ''), split_part(f.url, '/', 3)),
           'byline', i.byline, 'text', left(coalesce(nullif(i.reader_text, ''), i.summary), $5::int),
           'displayedAt', coalesce(i.published_at, i.discovered_at),
           'hasPublicationDate', i.published_at IS NOT NULL,
           'read', i.read_at IS NOT NULL,
           'thumbnail', CASE WHEN $4::boolean AND i.thumbnail_url IS NOT NULL
             THEN '/feeds/thumbnail/' || i.id || '?v=' || md5(i.thumbnail_url) END
         ) AS data) item
         WHERE NOT ${feedItemHidden("i", "f")}
       ), '[]'::json) AS items
       FROM snapshot`,
      [scope, offset, feedReadingBatchSize, showImages, readingPreviewLimit],
    ).then(({ rows }) => rows[0]);

  let batch = await loadBatch();
  if (!batch) {
    await ensureFeedReadingSession(scope, filters, listedAt, null, false);
    batch = await loadBatch();
  }
  if (!batch) throw new Error("Feed reading session is unavailable.");
  const next = offset + feedReadingBatchSize;
  return {
    items: batch.items.map(({ text, ...item }) => ({
      ...item,
      ...readingExcerpt(text),
    })),
    next: next < batch.total ? next : null,
    total: batch.total,
    alreadyRead: batch.already_read,
  };
}

export async function feedReadingItem(
  id: string,
  feed: string | null,
  day?: FeedDateRange,
  folder: string | null = null,
  status: FeedStatus = "unread",
  topic: string | null = null,
  listedAt: Date | null = null,
  listAnchor: string | null = null,
  hidden = false,
) {
  const filters = feedReadingFilters(feed, day, folder, status, topic);
  const scope = listedAt
    ? feedReadingSessionKey(filters, listedAt, listAnchor, hidden)
    : null;
  // Resolve the adjacent ID before searching feed_items. Evaluating an array
  // subscript inside the item scan can decompress the snapshot for every row.
  const snapshotNeighbor = (step: -1 | 1) =>
    `coalesce(
      (SELECT j.id FROM feed_items j JOIN feed_subscriptions s ON s.id = j.feed_id
       WHERE j.id = (SELECT items[position + ${step}])
         AND ${feedItemHidden("j", "s")} = $4::boolean),
      (SELECT j.id FROM unnest(${
        step < 0 ? "items[1:position - 2]" : "items[position + 2:list_total]"
      }) WITH ORDINALITY AS neighbor(id, ordinal)
       JOIN feed_items j ON j.id = neighbor.id JOIN feed_subscriptions s ON s.id = j.feed_id
       WHERE ${feedItemHidden("j", "s")} = $4::boolean
       ORDER BY neighbor.ordinal ${step < 0 ? "DESC" : "ASC"} LIMIT 1)
    )`;
  const liveNeighbor = (step: -1 | 1) =>
    `(
    SELECT j.id FROM feed_subscriptions s JOIN feed_items j ON j.feed_id = s.id
    WHERE s.owner_id = f.owner_id AND ($2::uuid IS NULL OR j.feed_id = i.feed_id)
      AND ${feedItemHidden("j", "s")} = $8::boolean
      AND ${
        step < 0
          ? "($6::text <> 'read' OR j.read_at IS NOT NULL)"
          : "($6::text = 'all' OR (j.read_at IS NULL) = ($6 = 'unread'))"
      }
      AND ($5::text IS NULL OR coalesce(s.folder_id::text, 'unfiled') = $5)
      AND ($7::text IS NULL OR $7 = ANY(j.topics))
      AND ($3::timestamptz IS NULL OR coalesce(j.published_at, j.discovered_at) >= $3)
      AND ($4::timestamptz IS NULL OR coalesce(j.published_at, j.discovered_at) < $4)
      AND (coalesce(j.published_at, j.discovered_at), j.id)
        ${
          step < 0 ? ">" : "<"
        } (coalesce(i.published_at, i.discovered_at), i.id)
    ORDER BY ${
      step < 0
        ? "coalesce(j.published_at, j.discovered_at), j.id"
        : "coalesce(j.published_at, j.discovered_at) DESC, j.id DESC"
    } LIMIT 1
  )`;
  const loadItem = async (fromSnapshot: boolean) =>
    (
      await libraryQuery<ReadingItem>(
        `WITH ${activeFeedHideRules}${
          fromSnapshot
            ? `, snapshot AS MATERIALIZED (
               SELECT items, array_position(items, $1::uuid) AS position, cardinality(items) AS list_total
               ${readingSessionsForOwner} AND scope = $3
             )`
            : ""
        }
      SELECT i.id, i.feed_id, i.title, i.url, i.discussion_url, i.discussion_count,
        i.byline, i.summary, i.reader_text, i.read_at,
        coalesce(i.published_at, i.discovered_at) AS displayed_at,
        i.published_at IS NOT NULL AS has_publication_date,
        f.title AS feed_title, f.url AS feed_url,
        b.id AS bookmark_id, b.read_at AS bookmark_read_at,
        b.trashed_at AS bookmark_trashed_at,
        ${
          fromSnapshot
            ? `snapshot.position AS list_position, snapshot.list_total,
             CASE WHEN snapshot.position > 1 THEN ${snapshotNeighbor(
               -1,
             )} END AS previous_id,
             CASE WHEN snapshot.position < snapshot.list_total THEN ${snapshotNeighbor(
               1,
             )} END AS next_id`
            : `NULL AS list_position, NULL AS list_total,
             ${liveNeighbor(-1)} AS previous_id, ${liveNeighbor(1)} AS next_id`
        }
      FROM feed_items i JOIN feed_subscriptions f ON f.id = i.feed_id
      ${fromSnapshot ? "LEFT JOIN snapshot ON true" : ""}
      LEFT JOIN bookmarks b ON b.owner_id = f.owner_id AND b.url_digest = i.url_digest
        AND (b.trashed_at IS NULL OR b.trashed_at > now() - interval '24 hours')
      WHERE i.id = $1 AND ($2::uuid IS NULL OR i.feed_id = $2)`,
        fromSnapshot ? [id, feed, scope, hidden] : [id, ...filters, hidden],
      )
    ).rows[0];

  if (!scope || !listedAt) return loadItem(false);
  let item = await loadItem(true);
  if (item?.list_total === null) {
    await ensureFeedReadingSession(
      scope,
      filters,
      listedAt,
      listAnchor,
      hidden,
    );
    item = await loadItem(true);
  }
  if (item?.list_position === null && item.list_total !== null) {
    const live = await loadItem(false);
    if (live) return { ...live, list_total: item.list_total };
  }
  return item;
}
