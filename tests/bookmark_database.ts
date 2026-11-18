import assert from "node:assert/strict";
import { readLibraryFilters } from "../src/lib/library-url.ts";
import { database } from "../src/lib/server/db.ts";
import {
  findBookmark,
  listBookmarks,
  saveBookmark,
  setRead,
  updateDetails,
} from "../src/lib/server/bookmarks.ts";
import {
  findReadingProgress,
  saveReadingProgress,
} from "../src/lib/server/reading-progress.ts";

function filters(params: string) {
  return readLibraryFilters(new URLSearchParams(params));
}

const db = database();
try {
  const oldest = await saveBookmark({
    url: "https://example.org/first",
    title: "Blåbær i skogen",
    tags: ["norsk"],
  });
  const newer = await saveBookmark({
    url: "https://example.com/second",
    title: "Summer reading",
    tags: ["books"],
  });
  const latest = await saveBookmark({
    url: "https://example.org/third",
    title: "Ferie og friluftsliv",
    tags: ["norsk"],
  });
  await db.query(
    `UPDATE bookmarks SET saved_at = CASE id
       WHEN $1 THEN '2026-01-01'::timestamptz WHEN $2 THEN '2026-01-02'::timestamptz
       ELSE '2026-01-03'::timestamptz END`,
    [oldest.id, newer.id],
  );
  await db.query(
    `UPDATE bookmarks SET latest_version = 1, article_html = '<p>Article</p>',
       article_text = repeat('sommer ', 230) || 'ferie', capture_state = 'ready'
     WHERE id = $1`,
    [oldest.id],
  );

  const queue = filters("view=queue&sort=oldest");
  assert.deepEqual((await listBookmarks(queue)).bookmarks.map(({ id }) => id), [
    oldest.id,
    newer.id,
    latest.id,
  ]);
  assert.equal((await listBookmarks(queue)).bookmarks[0].reading_minutes, 2);
  assert.equal(
    (await listBookmarks(queue, oldest.id)).bookmarks[0].id,
    newer.id,
  );
  assert.equal(
    (await listBookmarks(filters("view=queue&host=example.org"), latest.id))
      .bookmarks[0].id,
    oldest.id,
  );
  assert.equal((await listBookmarks(queue, latest.id)).bookmarks.length, 0);

  await updateDetails(oldest.id, {
    title: "Norske skogsbær",
    tags: ["norsk"],
    notes: "Nedenfor finner du blåbær og multer.",
  });
  assert.equal((await findBookmark(oldest.id))?.title, "Norske skogsbær");
  const norwegian = (await listBookmarks(filters("q=blåb&tag=norsk")))
    .bookmarks;
  assert.deepEqual(norwegian.map(({ id }) => id), [oldest.id]);
  assert.match(norwegian[0].snippet ?? "", /\uE000blåbær\uE001/);
  const english = (await listBookmarks(filters("q=summer&host=example.com")))
    .bookmarks;
  assert.deepEqual(english.map(({ id }) => id), [newer.id]);
  assert.equal(
    (await listBookmarks(filters("q=skogsb"))).bookmarks[0].id,
    oldest.id,
  );

  await saveReadingProgress(oldest.id, 1, 450);
  assert.equal((await findReadingProgress())?.offset_px, 450);
  await saveReadingProgress(oldest.id, 2, 600);
  assert.equal((await findReadingProgress(oldest.id))?.offset_px, 450);
  assert.equal(await setRead(oldest.id, true, 2), false);
  assert.equal(await setRead(newer.id, true, 1), false);
  assert.equal((await findBookmark(oldest.id))?.read_at, null);
  assert.equal(await setRead(oldest.id, true, 1), true);
  assert.equal(await setRead(oldest.id, true, 1), false);
  assert.equal(await findReadingProgress(), null);
  assert.deepEqual(
    (await listBookmarks(filters("host=example.org&status=read"))).bookmarks
      .map(({ id }) => id),
    [oldest.id],
  );
} finally {
  await db.end();
}
