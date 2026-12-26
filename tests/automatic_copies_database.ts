import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readLibraryFilters } from "../src/lib/library-url.ts";
import { withLibrary } from "../src/lib/server/library-db.ts";
import { liveProgressVersion } from "../src/lib/reading-progress.ts";
import {
  findReadingProgress,
  saveReadingProgress,
} from "../src/lib/server/reading-progress.ts";
import { database } from "../src/lib/server/db.ts";
import {
  changeBookmarkLifecycle,
  deletePrivateCopy,
  findBookmark,
  fillMissingBookmarkTitle,
  listBookmarks,
  queueCapture,
  saveBookmark,
} from "../src/lib/server/bookmarks.ts";
import {
  automaticCopiesEnabled,
  claimCapture,
  queueOpenedArticle,
  setAutomaticCopies,
  setImportCapturePaused,
} from "../src/lib/server/capture-queue.ts";
import { runArticleCapture } from "../src/lib/server/capture.ts";
import { importBookmarks } from "../src/lib/server/library-import.ts";
import { parseImportFile } from "../src/lib/server/import-file.ts";
import { PublicDownloadError } from "../src/lib/server/public-url.ts";

const db = database();
const {
  rows: [owner, other],
} = await db.query<{ id: string }>(
  "INSERT INTO app_users (name) VALUES ('Copy owner'), ('Live reader') RETURNING id",
);
const article = (url: string, meta = "") =>
  Promise.resolve({
    source: Buffer.from(
      `<html><head><title>Test article</title>${meta}</head><body><main><p>${"Some article text. ".repeat(
        80,
      )}</p></main></body></html>`,
    ),
    url,
    contentType: "text/html; charset=utf-8",
  });
const save = (name: string) =>
  saveBookmark({ url: `https://${name}.example/article` });
const queue = async (id: string) => {
  const job = await claimCapture();
  assert.ok(job);
  assert.equal(job.id, id);
  assert.equal(job.type, "article_capture");
  return job;
};
try {
  await withLibrary(owner.id, async () => {
    assert.equal(await automaticCopiesEnabled(), false);
    const expired = await save("expired");
    await db.query(
      "UPDATE bookmarks SET trashed_at = now() - interval '25 hours' WHERE id = $1",
      [expired.id],
    );
    const replacement = await save("expired");
    assert.ok(replacement.created && !replacement.trashed);
    assert.notEqual(replacement.id, expired.id);
    const existing = await save("existing");
    const item = await findBookmark(existing.id);
    await withLibrary(other.id, () =>
      fillMissingBookmarkTitle(item, "Wrong account"),
    );
    assert.equal((await findBookmark(existing.id))?.title, item.url);
    await fillMissingBookmarkTitle(item, "Published title");
    assert.equal((await findBookmark(existing.id))?.title, "Published title");
    const older = await save("older");
    const neighbor = await save("neighbor");
    assert.equal(await queueOpenedArticle(older.id), false);
    await setAutomaticCopies(true);
    assert.equal(await automaticCopiesEnabled(), true);
    assert.equal(await claimCapture(), undefined);
    assert.equal((await findBookmark(older.id))?.auto_copy_on_open, true);
    await withLibrary(other.id, async () => {
      assert.equal(await automaticCopiesEnabled(), false);
      assert.equal(
        (await findBookmark((await save("other")).id))?.capture_state,
        "live",
      );
      await setAutomaticCopies(true);
      assert.equal(await queueOpenedArticle(older.id), false);
    });

    const saves = await Promise.all(
      Array.from({ length: 5 }, () => save("fresh")),
    );
    const fresh = saves.find(({ created }) => created);
    assert.ok(fresh);
    assert.equal(saves.filter(({ created }) => created).length, 1);
    assert.ok(saves.every(({ id, trashed }) => id === fresh.id && !trashed));
    const jobs = await db.query(
      "SELECT type, source FROM jobs WHERE bookmark_id = $1",
      [fresh.id],
    );
    assert.deepEqual(jobs.rows, [{ type: "article_capture", source: "save" }]);
    const hasCopy = async (id: string, path: string) =>
      (
        await listBookmarks(
          readLibraryFilters(new URL(path, "http://localhost")),
        )
      ).bookmarks.find((item) => item.id === id)?.has_reader;
    assert.equal(await hasCopy(fresh.id, "/read-later"), false);
    await runArticleCapture(await queue(fresh.id), article);
    for (const path of ["/library", "/read-later"]) {
      assert.equal(await hasCopy(fresh.id, path), true);
    }
    assert.equal(await queueOpenedArticle(fresh.id), false);
    assert.equal(
      await deletePrivateCopy(fresh.id, {
        version: 1,
        highlights: 0,
        notes: 0,
      }),
      true,
    );
    assert.equal(await queueOpenedArticle(fresh.id), false);
    assert.equal((await findBookmark(fresh.id))?.auto_copy_on_open, false);
    assert.equal(await hasCopy(fresh.id, "/library"), false);

    assert.deepEqual(
      (
        await Promise.all([
          queueOpenedArticle(older.id),
          queueOpenedArticle(older.id),
        ])
      ).sort(),
      [false, true],
    );
    await saveReadingProgress(
      older.id,
      liveProgressVersion,
      380,
      "reader",
      1200,
    );
    await runArticleCapture(await queue(older.id), article);
    assert.equal((await findReadingProgress(older.id))?.offset_px, 380);
    assert.equal((await findBookmark(neighbor.id))?.capture_state, "live");
    await changeBookmarkLifecycle(neighbor.id, "trash");
    assert.equal(await queueOpenedArticle(neighbor.id), false);
    await changeBookmarkLifecycle(neighbor.id, "restore");

    const video = await saveBookmark({ url: "https://youtu.be/abcdefghijk" });
    assert.equal((await findBookmark(video.id))?.capture_state, "live");
    const blocked = await save("blocked");
    await runArticleCapture(await queue(blocked.id), () =>
      Promise.reject(new PublicDownloadError("robots_disallowed", "Blocked")),
    );
    const restricted = await save("restricted");
    await runArticleCapture(await queue(restricted.id), (url) =>
      article(url, '<meta name="robots" content="noarchive">'),
    );
    assert.equal((await findBookmark(restricted.id))?.title, "Test article");
    assert.equal((await findBookmark(restricted.id))?.excerpt, null);
    const legacy = await save("legacy");
    const missing = await findBookmark(legacy.id);
    await runArticleCapture(await queue(legacy.id), (url) =>
      article(url, '<meta name="robots" content="nocache">'),
    );
    await fillMissingBookmarkTitle(missing, "Late title");
    assert.equal((await findBookmark(legacy.id))?.title, "Test article");
    for (const id of [blocked.id, restricted.id]) {
      assert.equal((await findBookmark(id))?.capture_state, "unavailable");
      assert.equal(await hasCopy(id, "/library"), false);
      assert.equal(await queueOpenedArticle(id), false);
    }

    await setImportCapturePaused(true);
    await importBookmarks(
      parseImportFile("https://import.example/story", true).bookmarks,
    );
    assert.equal(await claimCapture(), undefined);
    await setImportCapturePaused(false);
    const imported = await claimCapture();
    assert.equal(imported?.source, "import");
    const pending = await save("pending");
    assert.equal(await queueCapture(neighbor.id), true);
    await setAutomaticCopies(false);
    assert.equal(await withLibrary(other.id, automaticCopiesEnabled), true);
    assert.equal((await findBookmark(pending.id))?.capture_state, "live");
    assert.equal(await queueOpenedArticle(pending.id), false);
    await runArticleCapture(imported!, article);
    assert.equal((await findBookmark(imported!.id))?.latest_version, null);
    assert.equal((await findBookmark(older.id))?.latest_version, 1);
    assert.equal((await queue(neighbor.id)).source, "refresh");
    assert.equal(await claimCapture(), undefined);
  });
  console.log("Automatic private copy checks passed.");
} finally {
  await db.query("DELETE FROM app_users WHERE id = ANY($1::uuid[])", [
    [owner.id, other.id],
  ]);
  await db.end();
}
