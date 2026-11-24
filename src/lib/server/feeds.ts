import { listFeedFolders } from "./feed-folders.ts";
import type { FeedStatus } from "../feed-view.ts";
import type { FeedDateRange } from "./feed-day.ts";
import { bookmarkDigest } from "./bookmarks.ts";
import { requestSlots } from "./request-slots.ts";
import { parseFeed } from "./feed-format.ts";
import type { NewFeedSubscription } from "./feed-subscriptions.ts";
import {
  libraryQuery,
  libraryTransaction,
  withLibraryRead,
  withLibraryWrite,
} from "./library-db.ts";
import { fetchPublicFeed, PublicDownloadError } from "./public-url.ts";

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

function itemHidden(id: string) {
  return `EXISTS (SELECT FROM feed_item_hides WHERE item_id = ${id})`;
}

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

export async function listFeedSubscriptions() {
  const { rows } = await libraryQuery<Subscription>(
    `SELECT f.id, f.title, f.url, f.folder_id, f.description, f.website_url, md5(f.icon_url) AS icon_key,
         f.refreshed_at, f.last_checked_at, f.refresh_error,
         count(i.id)::int AS items,
         count(i.id) FILTER (WHERE i.read_at IS NULL)::int AS unread
       FROM feed_subscriptions f LEFT JOIN feed_items i ON i.feed_id = f.id AND NOT ${
      itemHidden("i.id")
    }
       GROUP BY f.id ORDER BY lower(f.title), f.id`,
  );
  return rows;
}

export function feedInbox(
  feed: string | null,
  status: FeedStatus,
  page: number,
  day?: FeedDateRange,
  folder: string | null = null,
  topic: string | null = null,
  hidden = false,
) {
  return withLibraryRead(async () => {
    const subscriptions = await listFeedSubscriptions();
    const scope = feedItemScopeParams(feed, day, folder, topic);
    const { rows } = await libraryQuery<
      Item & { thumbnail_key: string | null }
    >(
      `SELECT i.id, i.feed_id, i.title, i.url, i.discussion_url, i.discussion_count, i.byline,
         i.summary, i.read_at, md5(i.thumbnail_url) AS thumbnail_key, i.keep_visible,
         CASE WHEN $9::boolean THEN ARRAY(SELECT DISTINCT name FROM feed_item_hides WHERE item_id = i.id ORDER BY name)
           ELSE ARRAY[]::text[] END AS hidden_by,
         coalesce(i.published_at, i.discovered_at) AS displayed_at,
         b.id AS bookmark_id, b.read_at AS bookmark_read_at,
         b.trashed_at AS bookmark_trashed_at
       FROM feed_items i JOIN feed_subscriptions f ON f.id = i.feed_id
       LEFT JOIN bookmarks b ON b.owner_id = f.owner_id AND b.url_digest = i.url_digest
         AND (b.trashed_at IS NULL OR b.trashed_at > now() - interval '24 hours')
       WHERE ${feedItemScope} AND ${itemHidden("i.id")} = $9::boolean
         AND ($6::text = 'all' OR (i.read_at IS NULL) = ($6 = 'unread'))
       ORDER BY displayed_at DESC, i.id DESC LIMIT $7 OFFSET $8`,
      [...scope, status, pageSize + 1, (page - 1) * pageSize, hidden],
    );
    const counts = hidden || day || (feed && topic)
      ? (await libraryQuery<{ all: number; unread: number }>(
        `SELECT count(*)::int AS "all", count(*) FILTER (WHERE i.read_at IS NULL)::int AS unread
         FROM feed_items i JOIN feed_subscriptions f ON i.feed_id = f.id
         WHERE ${feedItemScope} AND ${itemHidden("i.id")} = $6::boolean`,
        [...scope, hidden],
      )).rows[0]
      : subscriptions.reduce((totals, subscription) => {
        if (
          (!feed || subscription.id === feed) &&
          (!folder || (subscription.folder_id ?? "unfiled") === folder)
        ) {
          totals.all += subscription.items;
          totals.unread += subscription.unread;
        }
        return totals;
      }, { all: 0, unread: 0 });
    const statusCounts = { ...counts, read: counts.all - counts.unread };
    return {
      subscriptions,
      matchingCount: statusCounts[status],
      matchingUnread: hidden || status === "read" ? 0 : counts.unread,
      topics: feed
        ? await listFeedTopics(feed, status, day, folder, topic, hidden)
        : [],
      folders: await listFeedFolders(),
      items: rows.slice(0, pageSize),
      hasNext: rows.length > pageSize,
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
    `WITH topic_counts AS (
       SELECT topic, count(*) FILTER (
         WHERE ($2::text = 'all' OR (i.read_at IS NULL) = ($2 = 'unread'))
           AND ($3::timestamptz IS NULL OR coalesce(i.published_at, i.discovered_at) >= $3)
           AND ($4::timestamptz IS NULL OR coalesce(i.published_at, i.discovered_at) < $4)
           AND ($5::text IS NULL OR coalesce(f.folder_id::text, 'unfiled') = $5)
       )::int AS count
       FROM feed_items i JOIN feed_subscriptions f ON f.id = i.feed_id
       CROSS JOIN unnest(i.topics) AS topic
       WHERE i.feed_id = $1 AND ${
      itemHidden("i.id")
    } = $7::boolean GROUP BY topic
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
    const folders = selected.flatMap(({ folder }) => folder ? [folder] : []);
    if (folders.length) {
      await client.query(
        `INSERT INTO feed_folders (name)
         SELECT DISTINCT ON (lower(name)) name FROM unnest($1::text[]) WITH ORDINALITY AS input(name, position)
         ORDER BY lower(name), position
         ON CONFLICT (owner_id, lower(name)) DO UPDATE SET name = feed_folders.name`,
        [folders],
      );
    }
    const { rows: inserted } = selected.length
      ? await client.query<{ id: string }>(
        `INSERT INTO feed_subscriptions (url, title, folder_id)
         SELECT input.url, coalesce(input.title, ''), f.id
         FROM jsonb_to_recordset($1::jsonb) AS input(url text, title text, folder text)
         LEFT JOIN feed_folders f ON f.owner_id = library_user_id() AND lower(f.name) = lower(input.folder)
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
    discard = !await client.query("ROLLBACK").then(() => true, () => false);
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
  return (await libraryQuery("DELETE FROM feed_subscriptions WHERE id = $1", [
    id,
  ])).rowCount === 1;
}

export async function findFeedItem(id: string) {
  return (await libraryQuery<Pick<Item, "url" | "title">>(
    "SELECT url, title FROM feed_items WHERE id = $1",
    [id],
  )).rows[0];
}

export async function findFeedThumbnailUrl(id: string) {
  const { rows } = await libraryQuery<{ thumbnail_url: string | null }>(
    "SELECT thumbnail_url FROM feed_items WHERE id = $1",
    [id],
  );
  return rows[0]?.thumbnail_url ?? null;
}

export async function findFeedIconUrl(id: string) {
  const { rows } = await libraryQuery<{ icon_url: string | null }>(
    "SELECT icon_url FROM feed_subscriptions WHERE id = $1",
    [id],
  );
  return rows[0]?.icon_url ?? null;
}

export async function markFeedItem(id: string, read: boolean) {
  return (await libraryQuery<Pick<Item, "url">>(
    `UPDATE feed_items SET read_at = CASE WHEN $2::boolean THEN coalesce(read_at, now()) ELSE NULL END
     WHERE id = $1 RETURNING url`,
    [id, read],
  )).rows[0];
}

export async function feedUnreadCount(
  feed: string | null = null,
  day?: FeedDateRange,
  folder: string | null = null,
  topic: string | null = null,
) {
  const { rows } = await libraryQuery<{ count: number }>(
    `SELECT count(*)::int AS count FROM feed_items i JOIN feed_subscriptions f ON i.feed_id = f.id
     WHERE i.read_at IS NULL AND ${feedItemScope} AND NOT ${
      itemHidden("i.id")
    }`,
    feedItemScopeParams(feed, day, folder, topic),
  );
  return rows[0].count;
}

export async function markAllFeedItemsRead(
  feed: string | null,
  day?: FeedDateRange,
  folder: string | null = null,
  topic: string | null = null,
) {
  const { rowCount } = await libraryQuery(
    `UPDATE feed_items i SET read_at = now()
     FROM feed_subscriptions f
     WHERE i.feed_id = f.id AND i.read_at IS NULL AND ${feedItemScope} AND NOT ${
      itemHidden("i.id")
    }`,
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

async function claimDueFeed({ feed = null, folder = null }: RefreshScope) {
  const { rows } = await libraryQuery<FeedRefresh>(
    `WITH due AS (
       SELECT id, next_refresh_at, last_attempted_at FROM feed_subscriptions
       WHERE ($1::uuid IS NULL OR id = $1)
         AND ($2::text IS NULL OR coalesce(folder_id::text, 'unfiled') = $2)
         AND (next_refresh_at <= now() OR (
           $1::uuid IS NOT NULL AND
           (last_attempted_at IS NULL OR last_attempted_at <= now() - interval '2 minutes')
         ))
       ORDER BY next_refresh_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
     )
     UPDATE feed_subscriptions f
     SET next_refresh_at = now() + interval '15 minutes', last_attempted_at = now()
     FROM due WHERE f.id = due.id
     RETURNING f.id, url, effective_url, etag, last_modified, f.next_refresh_at::text AS lease,
       due.next_refresh_at::text AS previous_refresh_at,
       due.last_attempted_at::text AS previous_attempted_at`,
    [feed, folder],
  );
  return rows[0];
}

async function refreshFeed(
  feed: FeedRefresh,
  signal: AbortSignal,
  download: typeof fetchPublicFeed,
  reparse: boolean,
) {
  let response;
  let parsed;
  try {
    response = await download(
      feed.url,
      feed.effective_url && !reparse
        ? {
          url: feed.effective_url,
          etag: feed.etag,
          lastModified: feed.last_modified,
        }
        : undefined,
      signal,
    );
    signal.throwIfAborted();
    if (!response.notModified) {
      parsed = parseFeed(response.source, response.url);
    }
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
    const message = response
      ? "The source did not return a readable RSS or Atom feed."
      : error instanceof PublicDownloadError &&
          error.code === "nonpublic_address"
      ? "The feed must be hosted at a public address."
      : "The feed could not be reached. Bookmarkable will retry when a signed-in tab is visible.";
    await libraryQuery(
      `UPDATE feed_subscriptions SET refresh_error = $3, last_checked_at = now(),
         next_refresh_at = now() + interval '15 minutes'
       WHERE id = $1 AND next_refresh_at = $2::timestamptz`,
      [feed.id, feed.lease, message],
    );
    return "failed" as const;
  }

  const entries = parsed?.entries.map((entry) => ({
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
  await libraryQuery(
    `WITH refreshed AS (
       UPDATE feed_subscriptions SET title = coalesce(nullif($3, ''), title),
         description = CASE WHEN $8 THEN $9 ELSE description END,
         website_url = CASE WHEN $8 THEN $10 ELSE website_url END,
         icon_url = CASE WHEN $8 THEN $11 ELSE icon_url END,
         effective_url = $4, etag = $5, last_modified = $6, refreshed_at = now(), last_checked_at = now(),
         next_refresh_at = now() + interval '15 minutes', refresh_error = NULL
       WHERE id = $1 AND next_refresh_at = $2::timestamptz RETURNING id
     )
     INSERT INTO feed_items (feed_id, item_key, url, url_digest, discussion_url, discussion_count,
       byline, topics, title, summary, reader_text, thumbnail_url, published_at)
     SELECT f.id, decode(i.item_key, 'hex'), i.url, decode(i.url_digest, 'hex'),
       i.discussion_url, i.discussion_count, i.byline, i.topics,
       i.title, i.summary, i.reader_text, i.thumbnail_url, i.published_at
     FROM refreshed f CROSS JOIN jsonb_to_recordset($7::jsonb) AS i (
       item_key text, url text, url_digest text, discussion_url text, discussion_count integer,
       byline text, topics text[], title text, summary text,
       reader_text text, thumbnail_url text, published_at timestamptz
     )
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
         excluded.reader_text, excluded.thumbnail_url, excluded.published_at)`,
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
  if (entries.length) {
    await libraryQuery(
      `DELETE FROM feed_items WHERE id IN (
         SELECT id FROM feed_items WHERE feed_id = $1
         ORDER BY coalesce(published_at, discovered_at) DESC, id DESC OFFSET 500
       )`,
      [feed.id],
    );
  }
  return "checked" as const;
}

export async function refreshDueFeeds(
  signal: AbortSignal,
  download = fetchPublicFeed,
  scope: RefreshScope = {},
) {
  let checked = 0;
  let failed = 0;
  const limit = scope.feed ? 1 : refreshBatch;
  while (checked < limit && !signal.aborted) {
    const feed = await claimDueFeed(scope);
    if (!feed) break;
    // A manual single-feed refresh reparses the current document even if the publisher's copy is unchanged.
    const result = await refreshFeed(
      feed,
      signal,
      download,
      Boolean(scope.feed),
    );
    if (!result) break;
    checked++;
    if (result === "failed") failed++;
  }
  const subscribed = checked > 0 || (!signal.aborted &&
    (await libraryQuery<{ subscribed: boolean }>(
      "SELECT EXISTS (SELECT FROM feed_subscriptions) AS subscribed",
    )).rows[0].subscribed);
  return { checked, failed, more: checked === refreshBatch, subscribed };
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
    // Bound retained snapshots per account, including across devices and processes.
    await client.query(
      `DELETE FROM feed_reading_sessions WHERE owner_id = library_user_id()
       AND scope IN (SELECT scope FROM feed_reading_sessions
         WHERE owner_id = library_user_id() ORDER BY created_at DESC OFFSET 7)`,
    );
    await client.query(
      `INSERT INTO feed_reading_sessions (scope, items)
       SELECT $1, ARRAY(
         SELECT j.id FROM feed_items j JOIN feed_subscriptions s ON j.feed_id = s.id
         WHERE j.discovered_at <= $8 AND ${itemHidden("j.id")} = $10::boolean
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
  const filters = [
    feed,
    day?.start ?? null,
    day?.end ?? null,
    folder,
    status,
    feed ? topic : null,
  ];
  const scope = listedAt
    ? bookmarkDigest(JSON.stringify([...filters, listedAt, listAnchor, hidden]))
    : null;
  // The fast path needs just the item and its two adjacent IDs. If pruning or
  // unsubscribing removed a neighbor, look farther in the same snapshot.
  const snapshotNeighbor = (step: -1 | 1) =>
    `coalesce(
    (SELECT id FROM feed_items j WHERE id = items[position + ${step}]
      AND ${itemHidden("j.id")} = $9::boolean),
    (SELECT items[n] FROM generate_series(position + ${step}, ${
      step < 0 ? "1" : "cardinality(items)"
    }, ${step}) AS n
      WHERE EXISTS (SELECT 1 FROM feed_items j WHERE id = items[n] AND ${
      itemHidden("j.id")
    } = $9::boolean)
      ORDER BY n ${step < 0 ? "DESC" : "ASC"} LIMIT 1)
  )`;
  const loadItem = () =>
    libraryQuery<ReadingItem>(
      `WITH snapshot AS (
       SELECT items, array_position(items, $1::uuid) AS position ${readingSessionsForOwner} AND scope = $8
     )
     SELECT i.id, i.feed_id, i.title, i.url, i.discussion_url, i.discussion_count,
       i.byline, i.summary, i.reader_text, i.read_at,
       coalesce(i.published_at, i.discovered_at) AS displayed_at,
       f.title AS feed_title, f.url AS feed_url,
       b.id AS bookmark_id, b.read_at AS bookmark_read_at,
       b.trashed_at AS bookmark_trashed_at,
       snapshot.position AS list_position, cardinality(snapshot.items) AS list_total,
       CASE WHEN snapshot.position > 1 THEN ${snapshotNeighbor(-1)}
       WHEN snapshot.position IS NOT NULL OR ($8 IS NOT NULL AND snapshot.items IS NULL) THEN NULL ELSE
       (SELECT j.id FROM feed_subscriptions s JOIN feed_items j ON j.feed_id = s.id
         WHERE s.owner_id = f.owner_id AND ($2::uuid IS NULL OR j.feed_id = i.feed_id)
           AND ${itemHidden("j.id")} = $9::boolean
           AND ($6::text <> 'read' OR j.read_at IS NOT NULL)
           AND ($5::text IS NULL OR coalesce(s.folder_id::text, 'unfiled') = $5)
           AND ($7::text IS NULL OR $7 = ANY(j.topics))
           AND ($3::timestamptz IS NULL OR coalesce(j.published_at, j.discovered_at) >= $3)
           AND ($4::timestamptz IS NULL OR coalesce(j.published_at, j.discovered_at) < $4)
           AND (coalesce(j.published_at, j.discovered_at), j.id)
             > (coalesce(i.published_at, i.discovered_at), i.id)
         ORDER BY coalesce(j.published_at, j.discovered_at), j.id
         LIMIT 1) END AS previous_id,
       CASE WHEN snapshot.position < cardinality(snapshot.items) THEN ${
        snapshotNeighbor(1)
      }
       WHEN snapshot.position IS NOT NULL OR ($8 IS NOT NULL AND snapshot.items IS NULL) THEN NULL ELSE
       (SELECT j.id FROM feed_subscriptions s JOIN feed_items j ON j.feed_id = s.id
         WHERE s.owner_id = f.owner_id AND ($2::uuid IS NULL OR j.feed_id = i.feed_id)
           AND ${itemHidden("j.id")} = $9::boolean
           AND ($6::text = 'all' OR (j.read_at IS NULL) = ($6 = 'unread'))
           AND ($5::text IS NULL OR coalesce(s.folder_id::text, 'unfiled') = $5)
           AND ($7::text IS NULL OR $7 = ANY(j.topics))
           AND ($3::timestamptz IS NULL OR coalesce(j.published_at, j.discovered_at) >= $3)
           AND ($4::timestamptz IS NULL OR coalesce(j.published_at, j.discovered_at) < $4)
           AND (coalesce(j.published_at, j.discovered_at), j.id)
             < (coalesce(i.published_at, i.discovered_at), i.id)
         ORDER BY coalesce(j.published_at, j.discovered_at) DESC, j.id DESC
         LIMIT 1) END AS next_id
     FROM feed_items i JOIN feed_subscriptions f ON f.id = i.feed_id
     LEFT JOIN snapshot ON true
     LEFT JOIN bookmarks b ON b.owner_id = f.owner_id AND b.url_digest = i.url_digest
       AND (b.trashed_at IS NULL OR b.trashed_at > now() - interval '24 hours')
     WHERE i.id = $1 AND ($2::uuid IS NULL OR i.feed_id = $2)`,
      [id, ...filters, scope, hidden],
    );
  const { rows: [item] } = await loadItem();
  if (!item || !scope || !listedAt || item.list_total !== null) return item;
  await ensureFeedReadingSession(scope, filters, listedAt, listAnchor, hidden);
  return (await loadItem()).rows[0];
}
