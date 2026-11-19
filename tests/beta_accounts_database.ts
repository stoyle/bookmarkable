import { strict as assert } from "node:assert";
import { deleteMemberAccount } from "../src/lib/server/account-deletion.ts";
import { accountUsage } from "../src/lib/server/account-usage.ts";
import {
  isBookmarkCapError,
  remainingBookmarkCapacity,
} from "../src/lib/server/bookmark-cap.ts";
import { saveBookmark } from "../src/lib/server/bookmarks.ts";
import { database } from "../src/lib/server/db.ts";
import { importBookmarks } from "../src/lib/server/library-import.ts";
import { ownerId, withLibrary } from "../src/lib/server/library-db.ts";

const db = database();
try {
  const { rows: [{ id: memberId }] } = await db.query<{ id: string }>(
    "INSERT INTO app_users (name) VALUES ('Beta test member') RETURNING id",
  );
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
     SET archived_at = CASE WHEN url = 'https://cap.example/1' THEN now() END,
         trashed_at = CASE WHEN url = 'https://cap.example/2' THEN now() END
     WHERE owner_id = $1 AND url IN ('https://cap.example/1', 'https://cap.example/2')`,
    [memberId],
  );
  assert.equal(await withLibrary(memberId, remainingBookmarkCapacity), 1);
  const saves = await Promise.allSettled(
    [1, 2].map((n) =>
      withLibrary(
        memberId,
        () => saveBookmark({ url: `https://cap.example/new-${n}` }),
      )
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
  assert.equal(
    (await withLibrary(
      memberId,
      () => saveBookmark({ url: "https://cap.example/1" }),
    )).created,
    false,
  );
  assert.equal(
    (await withLibrary(
      ownerId,
      () => saveBookmark({ url: "https://cap.example/admin-first" }),
    )).created,
    true,
  );
  assert.equal(
    (await withLibrary(
      ownerId,
      () => saveBookmark({ url: "https://cap.example/admin-over-cap" }),
    )).created,
    true,
  );
  await assert.rejects(
    () =>
      withLibrary(
        memberId,
        () =>
          importBookmarks([{
            url: "https://cap.example/import",
            title: "Over the cap",
            tags: [],
            notes: "",
            savedAt: null,
            unread: true,
          }]),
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

  await db.query(
    "INSERT INTO app_sessions (token_hash, user_id, expires_at) VALUES ('test', $1, now() + interval '1 day')",
    [memberId],
  );
  assert.equal(await deleteMemberAccount(ownerId), false);
  assert.equal(await deleteMemberAccount(memberId), true);
  assert.equal(await deleteMemberAccount(memberId), false);
  const { rows: [after] } = await db.query(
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
  console.log(
    "Beta account usage, concurrent cap, and member deletion passed.",
  );
} finally {
  await db.end();
}
