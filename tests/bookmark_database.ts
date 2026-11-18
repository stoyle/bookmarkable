import {
  claimCapture,
  hasImportCaptureWork,
  importCaptureStatus,
  setImportCapturePaused,
} from "../src/lib/server/capture-queue.ts";
import { parseImportFile } from "../src/lib/server/import-file.ts";
import {
  findImportDuplicates,
  importBookmarks,
} from "../src/lib/server/library-import.ts";
import {
  listHighlights,
  removeHighlight,
  saveHighlight,
} from "../src/lib/server/highlights.ts";
import assert from "node:assert/strict";
import { readLibraryFilters } from "../src/lib/library-url.ts";
import { libraryExport } from "../src/lib/server/library-export.ts";
import { database } from "../src/lib/server/db.ts";
import {
  bulkUpdateBookmarks,
  changeBookmarkLifecycle,
  findBookmark,
  listBookmarks,
  queueCapture,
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

  await db.query(
    `INSERT INTO bookmark_versions (bookmark_id, version, title, article_html)
       VALUES ($1, 1, 'Blåbær i skogen', '<p>Saved HTML</p>')`,
    [oldest.id],
  );
  const anchor = { version: 1, start: 6, end: 10, quote: "HTML" };
  assert.equal(await saveHighlight(oldest.id, "wrong text", anchor), false);
  assert.equal(
    await saveHighlight(oldest.id, anchor.quote, { ...anchor, version: 2 }),
    false,
  );
  assert.equal(await saveHighlight(oldest.id, anchor.quote, anchor), true);
  assert.equal(await saveHighlight(oldest.id, anchor.quote, anchor), true);
  assert.equal(await saveHighlight(oldest.id, "Original selection"), true);
  assert.equal(await saveHighlight(oldest.id, "Original selection"), true);
  const passages = await listHighlights(oldest.id);
  assert.equal(passages.length, 2);
  assert.deepEqual(passages.map(({ version }) => version), [1, null]);
  let exported = "";
  for await (const chunk of libraryExport()) exported += chunk;
  const backup = JSON.parse(exported);
  assert.equal(backup.schemaVersion, 1);
  assert.deepEqual(
    backup.bookmarks.find(({ id }: { id: string }) => id === oldest.id).tags,
    ["norsk"],
  );
  assert.equal(backup.versions[0].article_html, "<p>Saved HTML</p>");
  assert.deepEqual(
    backup.highlights.map(({ quote }: { quote: string }) => quote),
    ["HTML", "Original selection"],
  );
  assert.equal(await removeHighlight(newer.id, passages[0].id), false);
  assert.equal(await removeHighlight(oldest.id, passages[0].id), true);
  assert.equal((await listHighlights(oldest.id)).length, 1);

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
  assert.equal(
    await bulkUpdateBookmarks([oldest.id, latest.id], "add-tags", ["essays"]),
    2,
  );
  assert.deepEqual(
    (await listBookmarks(filters("tag=norsk&tag=essays"))).bookmarks.map((
      { id },
    ) => id),
    [latest.id, oldest.id],
  );
  assert.equal(
    await bulkUpdateBookmarks([oldest.id], "remove-tags", ["essays"]),
    1,
  );
  assert.equal(await bulkUpdateBookmarks([latest.id], "read", []), 1);
  assert.equal(await bulkUpdateBookmarks([latest.id], "read", []), 0);
  assert.equal(await bulkUpdateBookmarks([latest.id], "unread", []), 1);
  assert.equal(await bulkUpdateBookmarks([latest.id], "archive", []), 1);
  assert.deepEqual(
    (await listBookmarks(filters("view=archive"))).bookmarks.map(({ id }) =>
      id
    ),
    [latest.id],
  );
  assert.equal(await hasImportCaptureWork(), false);
  const imported = parseImportFile(
    JSON.stringify([
      {
        href: "https://example.org/first",
        description: "Do not overwrite",
        toread: "yes",
      },
      {
        href: "https://example.org/imported",
        description: "Imported article",
        extended: "Important notes",
        time: "2012-04-01T20:10:00Z",
        toread: "yes",
        tags: "research norsk",
      },
      { href: "https://example.com/already-read", toread: "no" },
    ]),
    true,
  ).bookmarks;
  assert.deepEqual(
    await findImportDuplicates(imported),
    new Set(["https://example.org/first"]),
  );
  const counts = await Promise.all([
    importBookmarks(imported),
    importBookmarks(imported),
  ]);
  assert.equal(counts[0] + counts[1], 2);
  assert.equal((await findImportDuplicates(imported)).size, 3);
  assert.equal((await findBookmark(oldest.id))?.title, "Norske skogsbær");
  const results = await listBookmarks(
    filters("view=queue&q=important&tag=research"),
  );
  assert.equal(results.bookmarks.length, 1);
  assert.equal(
    results.bookmarks[0].saved_at.toISOString(),
    "2012-04-01T20:10:00.000Z",
  );
  assert.equal(results.bookmarks[0].capture_state, "pending");
  assert.equal(results.bookmarks[0].import_capture, true);
  assert.equal(
    (await listBookmarks(filters("status=read&host=example.com"))).bookmarks
      .length,
    1,
  );
  // Simulate the queue without contacting any publishers.
  const firstImport = results.bookmarks[0].id;
  const sameHost =
    parseImportFile("https://example.org/same-host", true).bookmarks;
  await importBookmarks(sameHost);
  await db.query(
    "UPDATE bookmarks SET capture_state = 'unavailable' WHERE NOT import_capture",
  );
  assert.deepEqual(await importCaptureStatus(), {
    paused: false,
    pending: 3,
    fetching: 0,
    ready: 0,
    unavailable: 0,
  });
  await setImportCapturePaused(true);
  await setImportCapturePaused(true);
  assert.equal(await claimCapture(), undefined);
  assert.equal((await importCaptureStatus()).pending, 3);
  assert.equal(await hasImportCaptureWork(), true);
  await setImportCapturePaused(false);
  const claims = await Promise.all([claimCapture(), claimCapture()]);
  assert.equal(claims.filter(Boolean).length, 1);
  assert.equal(claims.find(Boolean)?.id, firstImport);
  await setImportCapturePaused(true);
  assert.equal((await importCaptureStatus()).fetching, 1);
  assert.equal((await findBookmark(firstImport))?.capture_state, "fetching");
  assert.equal(await claimCapture(), undefined);
  await db.query(
    `UPDATE bookmarks SET capture_state = 'unavailable', claimed_at = NULL, claim_id = NULL,
       import_attempted_at = now() - interval '15 seconds' WHERE id = $1`,
    [firstImport],
  );
  assert.equal(await claimCapture(), undefined);
  assert.equal((await importCaptureStatus()).unavailable, 1);
  await setImportCapturePaused(false);
  const differentHost = await claimCapture();
  assert.equal(differentHost?.url, "https://example.com/already-read");
  assert.equal(await changeBookmarkLifecycle(differentHost!.id, "trash"), true);
  assert.equal(
    await changeBookmarkLifecycle(differentHost!.id, "restore"),
    true,
  );
  assert.equal(
    (await findBookmark(differentHost!.id))?.capture_state,
    "unavailable",
  );
  assert.equal(await claimCapture(), undefined);

  await db.query(
    "UPDATE bookmarks SET import_attempted_at = now() - interval '2 minutes' WHERE import_attempted_at IS NOT NULL",
  );
  await assert.rejects(
    db.query(
      "UPDATE bookmarks SET capture_state = 'fetching', claimed_at = now() WHERE url = 'https://example.org/same-host'",
    ),
    /bookmarks_import_capture_claim/,
  );
  const lastImport = await claimCapture();
  assert.equal(lastImport?.url, "https://example.org/same-host");
  assert.equal(await hasImportCaptureWork(), true);
  await db.query(
    `UPDATE bookmarks SET claimed_at = now() - interval '3 minutes',
       import_attempted_at = now() - interval '3 minutes' WHERE id = $1`,
    [lastImport!.id],
  );
  assert.equal(await claimCapture(), undefined);
  const abandoned = await findBookmark(lastImport!.id);
  assert.equal(abandoned?.capture_state, "unavailable");
  assert.ok(abandoned?.last_checked_at);
  assert.equal(await hasImportCaptureWork(), false);
  await setImportCapturePaused(true);
  assert.equal(await queueCapture(firstImport), true);
  assert.equal((await claimCapture())?.id, firstImport);
  assert.equal((await findBookmark(firstImport))?.import_capture, false);
} finally {
  await db.end();
}
