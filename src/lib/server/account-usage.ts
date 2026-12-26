import { database } from "./db.ts";
import { libraryQuery } from "./library-db.ts";

export interface StorageUsage {
  bookmarks: number;
  feeds: number;
  feed_bytes: number;
  bytes: number;
}

// Construct feed rows explicitly so their size does not depend on the query plan.
const storageTotals = `WITH live_bookmarks AS (
       SELECT * FROM bookmarks
       WHERE trashed_at IS NULL OR trashed_at > now() - interval '24 hours'
     ), bookmark_usage AS (
       SELECT owner_id, count(*) AS bookmarks,
         sum(pg_column_size(url) + pg_column_size(title) +
             coalesce(pg_column_size(title_override), 0) +
             pg_column_size(tags) + pg_column_size(notes) +
             coalesce(pg_column_size(feed_snapshot), 0) +
             coalesce(pg_column_size(article_text), 0)) AS bytes
       FROM live_bookmarks GROUP BY owner_id
     ), version_usage AS (
       SELECT b.owner_id,
         sum(coalesce(pg_column_size(v.article_html), 0) +
             coalesce(pg_column_size(v.original_html), 0) +
             coalesce(pg_column_size(v.article_text), 0)) AS bytes
       FROM bookmark_versions AS v JOIN live_bookmarks AS b ON b.id = v.bookmark_id
       GROUP BY b.owner_id
     ), passage_usage AS (
       SELECT b.owner_id, sum(pg_column_size(h.quote) + pg_column_size(h.note)) AS bytes
       FROM bookmark_highlights AS h JOIN live_bookmarks AS b ON b.id = h.bookmark_id
       GROUP BY b.owner_id
     ), feed_usage AS (
       SELECT owner_id, count(*) AS feeds, sum(pg_column_size(ROW(f.*))) AS bytes
       FROM feed_subscriptions AS f GROUP BY owner_id
     ), feed_item_usage AS (
       SELECT f.owner_id, sum(pg_column_size(ROW(i.*))) AS bytes
       FROM feed_items AS i JOIN feed_subscriptions AS f ON f.id = i.feed_id
       GROUP BY f.owner_id
     )`;

const storageColumns = `
       coalesce(b.bookmarks, 0)::int AS bookmarks,
       coalesce(f.feeds, 0)::int AS feeds,
       (coalesce(f.bytes, 0) + coalesce(i.bytes, 0))::float8 AS feed_bytes,
       (coalesce(b.bytes, 0) + coalesce(v.bytes, 0) + coalesce(p.bytes, 0))::float8 AS bytes`;

const storageJoins = `
     LEFT JOIN bookmark_usage AS b ON b.owner_id = u.id
     LEFT JOIN version_usage AS v ON v.owner_id = u.id
     LEFT JOIN passage_usage AS p ON p.owner_id = u.id
     LEFT JOIN feed_usage AS f ON f.owner_id = u.id
     LEFT JOIN feed_item_usage AS i ON i.owner_id = u.id`;

export async function accountUsage() {
  const { rows } = await database().query<
    StorageUsage & {
      id: string;
      name: string;
      role: "admin" | "member";
      disabled_at: Date | null;
      deletion_scheduled_at: Date | null;
    }
  >(
    `${storageTotals}
     SELECT u.id, u.name, u.role, u.disabled_at, u.deletion_scheduled_at, ${storageColumns}
     FROM app_users AS u ${storageJoins}
     ORDER BY u.role, u.name, u.id`,
  );
  return rows;
}

export async function ownStorageUsage() {
  const {
    rows: [usage],
  } = await libraryQuery<StorageUsage>(
    `${storageTotals}
     SELECT ${storageColumns}
     FROM (SELECT library_user_id() AS id) AS u ${storageJoins}`,
  );
  return usage;
}
