import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { saveFeedEntry, subscribeToFeed } from "../src/lib/server/feeds.ts";
import { database } from "../src/lib/server/db.ts";
import { ownerId, withLibrary } from "../src/lib/server/library-db.ts";
import {
  changeBookmarkLifecycle,
  findBookmark,
  queueCapture,
  saveBookmark,
  savedFeedItem,
} from "../src/lib/server/bookmarks.ts";
import {
  claimCapture,
  queueOpenedArticle,
  setAutomaticCopies,
} from "../src/lib/server/capture-queue.ts";
import { runArticleCapture } from "../src/lib/server/capture.ts";
import { importBookmarks } from "../src/lib/server/library-import.ts";
import { parseImportFile } from "../src/lib/server/import-file.ts";
import { listHighlights } from "../src/lib/server/highlights.ts";
import {
  readingPositions,
  saveReadingProgress,
} from "../src/lib/server/reading-progress.ts";
import type { Account } from "../src/lib/server/accounts.ts";
import {
  clearLibraryCopies,
  clearPublisherCopies,
  copyTarget,
  deleteSavedArticles,
  libraryCleanupSummary,
  listCopyBlocks,
  previewPublisherCopies,
  removeCopyBlock,
} from "../src/lib/server/library-cleanup.ts";

const db = database();
const admin: Account = {
  id: ownerId,
  name: "Owner",
  role: "admin",
  recent: true,
  onboardingPending: false,
};
const {
  rows: [alice, bob],
} = await db.query<{ id: string }>(
  "INSERT INTO app_users (name) VALUES ('Alice'), ('Bob') RETURNING id",
);
const story = "https://news.example/story";
const sibling = "https://edition.news.example/story";
const unrelated = "https://othernews.example/story";
const download = (url: string) =>
  Promise.resolve({
    source: Buffer.from(
      `<html><title>Test</title><body><main><p>${"Article text. ".repeat(
        90,
      )}</p></main></body></html>`,
    ),
    url,
    contentType: "text/html",
  });
async function take(id: string) {
  const job = await claimCapture();
  assert.ok(job);
  assert.equal(job.id, id);
  return job;
}
async function saveCopy(url: string, final = url) {
  const { id } = await saveBookmark({ url, tags: ["example"] });
  assert.ok(await queueCapture(id));
  await runArticleCapture(await take(id), () => download(final));
  assert.equal((await findBookmark(id)).latest_version, 1);
  return id;
}
try {
  assert.equal(copyTarget.parse("NEWS.Example."), "news.example");
  assert.equal(
    copyTarget.parse("https://NEWS.example.:443/story#history"),
    story,
  );
  for (const invalid of [
    "example",
    "*.example.org",
    "bad.test/path",
    "https://user:pass@test.org",
    "file:///home",
    "",
    "example.com?query",
  ]) {
    assert.equal(copyTarget.safeParse(invalid).success, false);
  }
  const member = { ...admin, id: alice.id };
  assert.equal(await previewPublisherCopies(member, story), null);
  assert.equal(
    await clearPublisherCopies({ ...admin, role: "member" }, story, "0", true),
    null,
  );
  assert.equal(
    await clearPublisherCopies({ ...admin, recent: false }, story, "0", true),
    null,
  );

  const bobStory = await withLibrary(bob.id, () => saveCopy(story + "#part"));
  await withLibrary(alice.id, async () => {
    const first = await saveCopy(story);
    const other = await saveCopy(unrelated);
    await db.query(
      `INSERT INTO bookmark_versions(bookmark_id,version,title,article_text) VALUES ($1,2,'Second','body')`,
      [first],
    );
    await db.query(
      "UPDATE bookmarks SET latest_version = 2,notes='keep',starred=true WHERE id=$1",
      [first],
    );
    await db.query(
      `INSERT INTO bookmark_highlights(bookmark_id,version,start_offset,end_offset,quote,note)
      VALUES ($1,1,0,4,'body','old'),($1,2,0,4,'body','new')`,
      [first],
    );
    await saveReadingProgress(first, 2, 320);
    const before = await libraryCleanupSummary();
    await setAutomaticCopies(true);
    const { id: pending } = await saveBookmark({
      url: "https://pending.example/",
    });
    const job = await take(pending);
    assert.equal(await clearLibraryCopies(before.copy_stamp), null);
    assert.equal((await findBookmark(first)).latest_version, 2);
    await changeBookmarkLifecycle(other, "trash");
    const summary = await libraryCleanupSummary();
    assert.equal(await clearLibraryCopies(summary.copy_stamp), 3);
    await runArticleCapture(job, download);
    assert.equal((await libraryCleanupSummary()).copies, 0);
    assert.equal((await libraryCleanupSummary()).count, 3);
    assert.equal(await queueOpenedArticle(first), false);
    assert.equal(await queueOpenedArticle(pending), false);
    assert.deepEqual(await readingPositions(first, 2), []);
    const record = await findBookmark(first);
    assert.equal(record.notes, "keep");
    assert.equal(record.starred, true);
    assert.deepEqual(record.tags, ["example"]);
    assert.ok((await findBookmark(other)).trashed_at);
    const passages = await listHighlights(first);
    assert.deepEqual(passages.map((p) => p.note).sort(), ["new", "old"]);
    assert.ok(passages.every((p) => p.version === null && p.quote === "body"));
    assert.equal(
      (
        await db.query(
          "SELECT bytes::int FROM capture_storage WHERE owner_id=$1",
          [alice.id],
        )
      ).rows[0].bytes,
      0,
    );
    assert.equal(
      (await withLibrary(bob.id, () => findBookmark(bobStory))).latest_version,
      1,
    );

    assert.ok(await queueCapture(first));
    await runArticleCapture(await take(first), download);
    assert.equal((await findBookmark(first)).latest_version, 3);
    await setAutomaticCopies(false);
    const query = await saveCopy(story + "?lang=en");
    const sub = await saveCopy(sibling);
    const lookalike = await saveCopy("https://mynews.example/story");
    const redirect = await saveCopy("https://short.example/x", story);
    const review = await previewPublisherCopies(admin, story);
    assert.equal(review?.count, 3);
    assert.equal(await clearPublisherCopies(admin, story, "0", true), null);
    assert.deepEqual(await listCopyBlocks(admin), []);
    assert.equal(
      await clearPublisherCopies(admin, story, review.stamp, true),
      3,
    );
    assert.equal(
      (await withLibrary(bob.id, () => findBookmark(bobStory))).latest_version,
      null,
    );
    assert.equal((await findBookmark(redirect)).latest_version, null);
    assert.equal((await findBookmark(query)).latest_version, 1);
    assert.equal((await findBookmark(first)).copy_blocked, true);
    assert.equal(await queueCapture(first), false);
    assert.ok(await queueCapture(redirect));
    await runArticleCapture(await take(redirect), () => download(story));
    assert.equal((await findBookmark(redirect)).latest_version, null);
    const domain = await previewPublisherCopies(admin, "news.example");
    assert.equal(domain?.count, 2);
    assert.equal(
      await clearPublisherCopies(admin, "news.example", domain.stamp, true),
      2,
    );
    assert.equal((await findBookmark(lookalike)).latest_version, 1);
    assert.equal((await findBookmark(sub)).latest_version, null);
    assert.equal(await queueCapture(sub), false);
    await setAutomaticCopies(true);
    const blocked = await saveBookmark({
      url: "https://edition.news.example./another",
    });
    assert.equal((await findBookmark(blocked.id)).capture_state, "live");
    assert.equal(await queueOpenedArticle(blocked.id), false);
    await importBookmarks(
      parseImportFile("https://news.example/imported", true).bookmarks,
    );
    assert.equal(await claimCapture(), undefined);
    const rules = await listCopyBlocks(admin);
    assert.equal(rules.length, 2);
    for (const rule of rules) {
      assert.equal(await removeCopyBlock(member, rule.id), null);
      assert.equal(await removeCopyBlock(admin, rule.id), true);
    }
    assert.equal((await findBookmark(first)).latest_version, null);
    assert.ok(await queueCapture(first));
    await runArticleCapture(await take(first), download);
    assert.equal(
      await clearPublisherCopies(admin, "empty.example", "0", true),
      0,
    );
    const [empty] = await listCopyBlocks(admin);
    assert.ok(await removeCopyBlock(admin, empty.id));
    assert.equal(await deleteSavedArticles(summary.stamp), 0);
    const all = await libraryCleanupSummary();
    assert.equal(await deleteSavedArticles(all.stamp), all.count);
    assert.equal((await libraryCleanupSummary()).count, 0);
    assert.equal(
      (await withLibrary(bob.id, () => findBookmark(bobStory))).url,
      story + "#part",
    );
    assert.deepEqual(await listHighlights(first), []);
  });
  await withLibrary(alice.id, async () => {
    await setAutomaticCopies(false);
    const feed = await subscribeToFeed("https://feeds.example/channel");
    const saveItem = async (url: string) => {
      const {
        rows: [item],
      } = await db.query<{ id: string }>(
        `INSERT INTO feed_items(feed_id, item_key, url, url_digest, title, summary, reader_text, byline, topics)
         VALUES ($1, sha256($2::text::bytea), $2, sha256($2::text::bytea), 'Headline', 'Summary', 'Whole item', 'Writer', ARRAY['News'])
         RETURNING id`,
        [feed, url],
      );
      const result = await saveFeedEntry(item.id, true);
      assert.ok(result?.created);
      return result.id;
    };
    const bytes = async () =>
      (
        await db.query<{ bytes: number }>(
          "SELECT bytes::int FROM capture_storage WHERE owner_id=$1",
          [alice.id],
        )
      ).rows[0].bytes;
    const first = await saveItem("https://reports.example/first");
    const firstItem = await savedFeedItem(first);
    assert.equal(firstItem?.item.text, "Whole item");
    assert.equal(firstItem?.item.byline, "Writer");
    assert.deepEqual(firstItem?.item.topics, ["News"]);
    assert.ok((await bytes()) > 0);
    assert.equal(
      await withLibrary(bob.id, () => savedFeedItem(first)),
      undefined,
    );
    const selection = await libraryCleanupSummary();
    assert.equal(selection.copies, 1);
    assert.equal(await clearLibraryCopies(selection.copy_stamp), 1);
    assert.equal(await savedFeedItem(first), undefined);
    assert.equal((await findBookmark(first)).title, "Headline");
    assert.equal(await bytes(), 0);

    const second = await saveItem("https://reports.example/second");
    const preview = await previewPublisherCopies(admin, "reports.example");
    assert.equal(preview?.count, 1);
    assert.equal(
      await clearPublisherCopies(admin, "reports.example", preview.stamp, true),
      1,
    );
    assert.equal(await savedFeedItem(second), undefined);
    assert.equal(
      await savedFeedItem(await saveItem("https://reports.example/third")),
      undefined,
    );
    const standalone = await saveItem("https://another.example/article");
    assert.ok(await queueCapture(standalone));
    await runArticleCapture(await take(standalone), download);
    const source = await previewPublisherCopies(
      admin,
      "https://feeds.example/channel",
    );
    assert.equal(source?.count, 1);
    assert.equal(
      await clearPublisherCopies(
        admin,
        "https://feeds.example/channel",
        source.stamp,
        true,
      ),
      1,
    );
    assert.equal(await savedFeedItem(standalone), undefined);
    assert.equal((await findBookmark(standalone)).latest_version, 1);
    assert.equal(
      await savedFeedItem(await saveItem("https://another.example/blocked")),
      undefined,
    );
    for (const rule of await listCopyBlocks(admin))
      await removeCopyBlock(admin, rule.id);
    await deleteSavedArticles((await libraryCleanupSummary()).stamp);
    assert.equal(await bytes(), 0);

    await saveItem("https://another.example/delete");
    await deleteSavedArticles((await libraryCleanupSummary()).stamp);
    assert.equal(await bytes(), 0);
    await db.query(
      "UPDATE capture_storage SET bytes = 268435456 WHERE owner_id=$1",
      [alice.id],
    );
    const full = await saveItem("https://another.example/full");
    assert.equal(await savedFeedItem(full), undefined);
    assert.equal((await findBookmark(full)).title, "Headline");
    assert.equal(await bytes(), 268435456);
  });
  console.log("Library and publisher cleanup checks passed.");
} finally {
  await db.query("DELETE FROM app_users WHERE id=ANY($1::uuid[])", [
    [alice.id, bob.id],
  ]);
  await db.end();
}
