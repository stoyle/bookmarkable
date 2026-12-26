import { strict as assert } from "node:assert";
import {
  deleteDueMemberAccounts,
  deleteMemberAccount,
  updateDeletionSchedule,
} from "../src/lib/server/account-deletion.ts";
import {
  accountUsage,
  ownStorageUsage,
} from "../src/lib/server/account-usage.ts";
import {
  isBookmarkCapError,
  remainingBookmarkCapacity,
} from "../src/lib/server/bookmark-cap.ts";
import {
  deleteOlderVersion,
  saveBookmark,
  unreadCount,
} from "../src/lib/server/bookmarks.ts";
import { database } from "../src/lib/server/db.ts";
import { importBookmarks } from "../src/lib/server/library-import.ts";
import { ownerId, withLibrary } from "../src/lib/server/library-db.ts";

const db = database();
try {
  const {
    rows: [{ id: memberId }],
  } = await db.query<{ id: string }>(
    "INSERT INTO app_users (name) VALUES ('Beta test member') RETURNING id",
  );
  assert.deepEqual(await withLibrary(memberId, ownStorageUsage), {
    bookmarks: 0,
    feeds: 0,
    feed_bytes: 0,
    bytes: 0,
  });
  // Seed under the migration login so setup exercises the database trigger too.
  for (const account of [memberId, ownerId]) {
    await db.query(
      `INSERT INTO bookmarks (owner_id, url, url_digest, title, domain)
       SELECT $1, url, sha256(convert_to(url, 'UTF8')), url, 'cap.example'
       FROM (SELECT 'https://cap.example/' || generate_series(1, 9999) AS url) AS seed`,
      [account],
    );
  }

  await db.query(
    `UPDATE bookmarks
     SET read_at = CASE WHEN url = 'https://cap.example/1' THEN now() END,
         trashed_at = CASE WHEN url = 'https://cap.example/2' THEN now() END
     WHERE owner_id = $1 AND url IN ('https://cap.example/1', 'https://cap.example/2')`,
    [memberId],
  );
  assert.equal(await withLibrary(memberId, remainingBookmarkCapacity), 1);
  const saves = await Promise.allSettled(
    [1, 2].map((n) =>
      withLibrary(memberId, () =>
        saveBookmark({ url: `https://cap.example/new-${n}` }),
      ),
    ),
  );
  assert.equal(
    saves.filter((result) => result.status === "fulfilled").length,
    1,
  );
  for (const save of saves) {
    if (save.status === "rejected") assert.ok(isBookmarkCapError(save.reason));
  }
  assert.equal(await withLibrary(memberId, remainingBookmarkCapacity), 0);
  assert.equal(await withLibrary(memberId, unreadCount), 9_998);
  assert.equal(
    (
      await withLibrary(memberId, () =>
        saveBookmark({ url: "https://cap.example/1" }),
      )
    ).created,
    false,
  );
  assert.equal(
    (
      await withLibrary(ownerId, () =>
        saveBookmark({ url: "https://cap.example/admin-first" }),
      )
    ).created,
    true,
  );
  assert.equal(
    (
      await withLibrary(ownerId, () =>
        saveBookmark({ url: "https://cap.example/admin-over-cap" }),
      )
    ).created,
    true,
  );
  await assert.rejects(
    () =>
      withLibrary(memberId, () =>
        importBookmarks([
          {
            url: "https://cap.example/import",
            title: "Over the cap",
            tags: [],
            notes: "",
            savedAt: null,
            unread: true,
          },
        ]),
      ),
    isBookmarkCapError,
  );

  const accounts = await accountUsage();
  const member = accounts.find(({ id }) => id === memberId);
  assert.equal(member?.bookmarks, 10_000);
  assert.ok(member && member.bytes > 0);
  assert.ok(
    (accounts.find(({ id }) => id === ownerId)?.bookmarks ?? 0) > 10_000,
  );

  const {
    rows: [{ id: versionBookmark }],
  } = await db.query<{ id: string }>(
    "SELECT id FROM bookmarks WHERE owner_id = $1 AND url = 'https://cap.example/3'",
    [memberId],
  );
  await db.query(
    `INSERT INTO bookmark_versions (bookmark_id, version, title, article_html)
     VALUES ($1, 1, 'a', '<p>first</p>'), ($1, 2, 'b', '<p>latest</p>')`,
    [versionBookmark],
  );
  await db.query("UPDATE bookmarks SET latest_version = 2 WHERE id = $1", [
    versionBookmark,
  ]);
  const {
    rows: [{ id: feedId }],
  } = await db.query<{ id: string }>(
    "INSERT INTO feed_subscriptions (owner_id, url) VALUES ($1, 'https://cap.example/feed') RETURNING id",
    [memberId],
  );
  await db.query(
    `INSERT INTO feed_items (feed_id, item_key, url, url_digest, title, summary)
     VALUES ($1, decode('01', 'hex'), 'https://cap.example/story', decode('02', 'hex'), 'Story', 'Excerpt')`,
    [feedId],
  );
  const allUsage = await accountUsage();
  for (const id of [memberId, ownerId]) {
    const expected = allUsage.find((account) => account.id === id);
    assert.ok(expected);
    assert.deepEqual(await withLibrary(id, ownStorageUsage), {
      bookmarks: expected.bookmarks,
      feeds: expected.feeds,
      feed_bytes: expected.feed_bytes,
      bytes: expected.bytes,
    });
  }
  assert.equal((await withLibrary(memberId, ownStorageUsage)).feeds, 1);
  assert.equal((await withLibrary(ownerId, ownStorageUsage)).feeds, 0);
  const savedBytes = async () =>
    (
      await db.query<{ bytes: number }>(
        "SELECT bytes::int AS bytes FROM capture_storage WHERE owner_id = $1",
        [memberId],
      )
    ).rows[0].bytes;
  const originalBytes = await savedBytes();
  assert.ok(originalBytes > 0);
  await db.query(
    "UPDATE capture_storage SET bytes = 268435456 WHERE owner_id = $1",
    [memberId],
  );
  await assert.rejects(
    db.query(
      "INSERT INTO bookmark_versions (bookmark_id, version, title) VALUES ($1, 3, 'over limit')",
      [versionBookmark],
    ),
    { code: "P1002" },
  );
  assert.equal(await savedBytes(), 268435456);
  assert.equal(
    await withLibrary(memberId, () => deleteOlderVersion(versionBookmark, 2)),
    false,
  );
  assert.equal(
    await withLibrary(ownerId, () => deleteOlderVersion(versionBookmark, 1)),
    false,
  );
  assert.equal(
    await withLibrary(memberId, () => deleteOlderVersion(versionBookmark, 1)),
    true,
  );
  assert.equal(await savedBytes(), 268435456 - "a<p>first</p>".length);

  await db.query(
    "INSERT INTO app_sessions (token_hash, user_id, expires_at) VALUES ('test', $1, now() + interval '1 day')",
    [memberId],
  );
  assert.equal(await deleteMemberAccount(ownerId), false);
  assert.equal(await deleteMemberAccount(memberId), true);
  assert.equal(await deleteMemberAccount(memberId), false);
  const {
    rows: [after],
  } = await db.query(
    `SELECT
       EXISTS(SELECT FROM account_deletions WHERE user_id = $1) AS recorded,
       EXISTS(SELECT FROM app_users WHERE id = $1) AS account,
       EXISTS(SELECT FROM app_sessions WHERE user_id = $1) AS session,
       EXISTS(SELECT FROM bookmarks WHERE owner_id = $1) AS bookmarks,
       EXISTS(SELECT FROM jobs WHERE owner_id = $1) AS jobs,
       EXISTS(SELECT FROM bookmarks WHERE owner_id = $2) AS owner_bookmarks`,
    [memberId, ownerId],
  );
  assert.deepEqual(after, {
    recorded: true,
    account: false,
    session: false,
    bookmarks: false,
    jobs: false,
    owner_bookmarks: true,
  });
  const {
    rows: [{ id: suspendedId }],
  } = await db.query<{ id: string }>(
    "INSERT INTO app_users (name) VALUES ('Scheduled deletion test') RETURNING id",
  );
  const future = new Date(Date.now() + 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  assert.equal(await updateDeletionSchedule(suspendedId, future), false);
  assert.equal(await updateDeletionSchedule(ownerId, future), false);
  await db.query("UPDATE app_users SET disabled_at = now() WHERE id = $1", [
    suspendedId,
  ]);
  assert.equal(await updateDeletionSchedule(suspendedId, "2000-01-01"), false);
  assert.equal(await updateDeletionSchedule(suspendedId, future), true);
  assert.equal(await deleteDueMemberAccounts(), 0);
  assert.equal(await updateDeletionSchedule(suspendedId, null), true);
  assert.equal(await deleteDueMemberAccounts(), 0);
  await withLibrary(suspendedId, () =>
    saveBookmark({
      url: "https://example.org/scheduled",
    }),
  );
  await db.query(
    "UPDATE app_users SET deletion_scheduled_at = now() - interval '1 second' WHERE id = $1",
    [suspendedId],
  );
  assert.equal(await deleteMemberAccount(suspendedId), false);
  assert.equal(await deleteDueMemberAccounts(), 1);
  assert.equal(await deleteDueMemberAccounts(), 0);
  const {
    rows: [scheduled],
  } = await db.query(
    `SELECT
       EXISTS(SELECT FROM account_deletions WHERE user_id = $1) AS recorded,
       EXISTS(SELECT FROM app_users WHERE id = $1) AS account,
       EXISTS(SELECT FROM bookmarks WHERE owner_id = $1) AS bookmarks,
       EXISTS(SELECT FROM jobs WHERE owner_id = $1) AS jobs`,
    [suspendedId],
  );
  assert.deepEqual(scheduled, {
    recorded: true,
    account: false,
    bookmarks: false,
    jobs: false,
  });
  console.log(
    "Beta account usage, concurrent cap, unread count, and member deletion passed.",
  );
} finally {
  await db.end();
}
