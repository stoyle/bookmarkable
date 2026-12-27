import { saveTranscript } from "../src/lib/server/youtube-transcript.ts";
import { rememberLiveArticleSource } from "../src/lib/server/live-article-source.ts";
import { publisherDomainPolicy } from "../src/lib/server/publisher-domains.ts";
import { removeTag, tagCounts } from "../src/lib/server/tags.ts";
import {
  addSavedSearch,
  listSavedSearches,
  removeSavedSearch,
  renameSavedSearch,
} from "../src/lib/server/saved-searches.ts";
import { savedSearchPath } from "../src/lib/saved-search.ts";
import { libraryHealth } from "../src/lib/server/library-health.ts";
import { Buffer } from "node:buffer";
import {
  runArticleCapture,
  runBookmarkMetadata,
} from "../src/lib/server/capture.ts";
import {
  readBookmarkMetadata,
  readYouTubeMetadata,
} from "../src/lib/server/link-preview.ts";
import { PublicDownloadError } from "../src/lib/server/public-url.ts";
import {
  claimCapture,
  hasImportCaptureWork,
  importCaptureStatus,
  prioritizeCapture,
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
  setHighlightNote,
} from "../src/lib/server/highlights.ts";
import assert from "node:assert/strict";
import { isRedirect } from "@sveltejs/kit";
import { readerUrl, readLibraryFilters } from "../src/lib/library-url.ts";
import {
  libraryExport,
  libraryExportSize,
} from "../src/lib/server/library-export.ts";
import {
  ownerId,
  withLibrary,
  withLibraryRead,
} from "../src/lib/server/library-db.ts";
import { database } from "../src/lib/server/db.ts";
import {
  bookmarkNeighbors,
  bulkUpdateBookmarks,
  changeBookmarkLifecycle,
  deletePrivateCopy,
  findBookmark,
  findOriginalSnapshot,
  findReaderImage,
  findThumbnailUrl,
  findVersion,
  listBookmarks,
  queueCapture,
  retryTimedOutCaptures,
  saveBookmark,
  setRead,
  trashGoneBookmarks,
  updateBookmarkTags,
  updateCapture,
  updateDetails,
} from "../src/lib/server/bookmarks.ts";
import { actions as readerActions } from "../src/routes/read/[id]/+page.server.ts";
import { actions as libraryActions } from "../src/routes/(library)/[[section=library]]/+page.server.ts";
import { liveProgressVersion } from "../src/lib/reading-progress.ts";
import {
  findReadingProgress,
  readingPositions,
  saveReadingProgress,
} from "../src/lib/server/reading-progress.ts";

function filters(params: string, path = "/library") {
  return readLibraryFilters(new URL(`${path}?${params}`, "http://localhost"));
}

const db = database();
try {
  const oldestUrl = "https://example.org/first";
  const oldest = await saveBookmark({
    url: oldestUrl,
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
  assert.equal((await findBookmark(newer.id))?.capture_state, "live");
  assert.equal(await claimCapture(), undefined);
  const metadataJob = (await claimCapture(true))!;
  assert.equal(metadataJob.type, "bookmark_metadata");
  const sampleWords = "article text ".repeat(230);
  await runBookmarkMetadata(metadataJob, (url) =>
    Promise.resolve(
      readBookmarkMetadata({
        url,
        contentType: "text/html",
        source: Buffer.from(
          `<head><title>Test preview</title><meta property="og:description" content="Publisher teaser">
      <meta property="og:site_name" content="The Example"><meta property="og:image" content="/photo.jpg"></head>
      <article><p>${sampleWords}</p></article>`,
        ),
      }),
    ),
  );
  assert.equal((await findBookmark(metadataJob.id))?.latest_version, null);
  const metadataBookmark = (await listBookmarks(filters(""))).bookmarks.find(
    ({ id }) => id === metadataJob.id,
  )!;
  assert.equal(metadataBookmark.excerpt, "Publisher teaser");
  assert.equal(metadataBookmark.publisher, "The Example");
  assert.equal(metadataBookmark.reading_minutes, 2);
  assert.equal(
    await findThumbnailUrl(metadataJob.id),
    new URL("/photo.jpg", metadataJob.url).href,
  );
  const stored = await db.query(
    "SELECT article_text FROM bookmarks WHERE id = $1",
    [metadataJob.id],
  );
  assert.equal(stored.rows[0].article_text, null);
  const restricted = await saveBookmark({
    url: "https://restricted.example/story",
  });
  const restrictedJob = (await claimCapture(true))!;
  assert.equal(restrictedJob.id, restricted.id);
  await runBookmarkMetadata(restrictedJob, async (url) =>
    readBookmarkMetadata({
      url,
      contentType: "text/html",
      source: Buffer.from(`<title>Just the title</title>
        <meta name="robots" content="noarchive"><meta name="description" content="Teaser">
        <meta property="og:image" content="/photo.jpg"><article>Body</article>`),
    }),
  );
  const limited = await db.query(
    "SELECT title, link_metadata, excerpt, article_text, thumbnail_url, latest_version FROM bookmarks WHERE id = $1",
    [restricted.id],
  );
  assert.deepEqual(limited.rows, [
    {
      title: "Just the title",
      link_metadata: null,
      excerpt: null,
      article_text: null,
      thumbnail_url: null,
      latest_version: null,
    },
  ]);
  await db.query("DELETE FROM bookmarks WHERE id = $1", [restricted.id]);
  const video = await saveBookmark({
    url: "https://youtu.be/dQw4w9WgXcQ?t=30",
    title: "YouTube",
    tags: [],
  });
  const videoJob = (await claimCapture(true))!;
  assert.equal(videoJob.id, video.id);
  await runBookmarkMetadata(videoJob, () =>
    Promise.resolve(
      readYouTubeMetadata({
        type: "video",
        title: "The video title",
        author_name: "The channel",
      }),
    ),
  );
  const videoBookmark = await findBookmark(video.id);
  assert.equal(videoBookmark?.title, "The video title");
  assert.equal(videoBookmark?.byline, "The channel");
  assert.equal(videoBookmark?.latest_version, null);
  assert.equal(videoBookmark?.url, "https://youtu.be/dQw4w9WgXcQ?t=30");
  assert.equal(await saveTranscript(oldest.id, "Wrong type"), "unavailable");
  assert.equal(await saveTranscript(video.id, "  "), "invalid");
  assert.equal(
    await withLibrary("00000000-0000-4000-8000-000000000099", () =>
      saveTranscript(video.id, "Other account"),
    ),
    "unavailable",
  );
  assert.equal(await saveTranscript(video.id, "Transcript <img>"), "saved");
  assert.equal(await saveTranscript(video.id, "Overwrite"), "unavailable");
  assert.equal((await findBookmark(video.id))?.latest_version, 1);
  const transcriptVersion = await db.query(
    "SELECT article_html, article_text FROM bookmark_versions WHERE bookmark_id = $1",
    [video.id],
  );
  assert.deepEqual(transcriptVersion.rows, [
    {
      article_html: "<p>Transcript &lt;img&gt;</p>",
      article_text: "Transcript <img>",
    },
  ]);
  await db.query("DELETE FROM bookmarks WHERE id = $1", [video.id]);
  await db.query(
    "DELETE FROM jobs WHERE type = 'bookmark_metadata' AND state = 'succeeded'",
  );
  await db.query(
    `UPDATE bookmarks SET saved_at = CASE id
       WHEN $1 THEN '2026-01-01'::timestamptz WHEN $2 THEN '2026-01-02'::timestamptz
       ELSE '2026-01-03'::timestamptz END`,
    [oldest.id, newer.id],
  );
  await db.query(
    `INSERT INTO bookmark_versions (bookmark_id, version, title, article_html)
       VALUES ($1, 1, 'Blåbær i skogen', '<p>Saved HTML</p>')`,
    [oldest.id],
  );
  await db.query(
    `UPDATE bookmarks SET latest_version = 1,
       article_text = repeat('sommer ', 230) || 'ferie', capture_state = 'ready'
     WHERE id = $1`,
    [oldest.id],
  );

  const queue = filters("sort=oldest", "/read-later");
  assert.deepEqual(
    await withLibraryRead(async () => ({
      first: (await listBookmarks(queue)).bookmarks[0]?.id,
      last: (await findBookmark(latest.id))?.id,
    })),
    { first: oldest.id, last: latest.id },
  );
  await assert.rejects(
    withLibraryRead(() => setRead(oldest.id, true)),
    {
      code: "25006",
    },
  );
  assert.equal((await findBookmark(oldest.id))?.read_at, null);
  assert.match(
    (await findReaderImage(oldest.id, 1, 0))?.legacy_html ?? "",
    /Saved HTML/,
  );
  assert.deepEqual(
    (await listBookmarks(queue)).bookmarks.map(({ id }) => id),
    [oldest.id, newer.id, latest.id],
  );
  assert.equal((await listBookmarks(queue)).bookmarks[0].reading_minutes, 2);
  assert.deepEqual(
    (await listBookmarks(queue)).bookmarks.map(({ has_reader }) => has_reader),
    [true, false, false],
  );
  assert.deepEqual(await bookmarkNeighbors(queue, oldest.id), {
    previous: null,
    next: newer.id,
  });
  assert.deepEqual(await bookmarkNeighbors({ ...queue, page: 2 }, newer.id), {
    previous: oldest.id,
    next: latest.id,
  });
  assert.deepEqual(await bookmarkNeighbors(queue, latest.id), {
    previous: newer.id,
    next: null,
  });
  const norwegianQueue = filters("host=example.org&tag=norsk", "/read-later");
  assert.deepEqual(await bookmarkNeighbors(norwegianQueue, latest.id), {
    previous: null,
    next: oldest.id,
  });
  assert.deepEqual(await bookmarkNeighbors(norwegianQueue, newer.id), {
    previous: null,
    next: null,
  });
  assert.equal((await findBookmark(newer.id))?.read_at, null);
  await setRead(newer.id, true);
  assert.deepEqual(await bookmarkNeighbors(queue, newer.id), {
    previous: oldest.id,
    next: latest.id,
  });
  assert.equal((await bookmarkNeighbors(queue, oldest.id)).next, latest.id);
  await setRead(newer.id, false);

  await updateDetails(oldest.id, {
    title: "Norske skogsbær",
    tags: ["norsk"],
    notes: "Nedenfor finner du blåbær og multer.",
  });
  assert.equal((await findBookmark(oldest.id))?.title, "Norske skogsbær");
  assert.equal((await findBookmark(oldest.id))?.added_via, "link");
  const editTags = (id: string, tags: string) =>
    libraryActions.tags({
      request: new Request("http://localhost/read-later?/tags", {
        method: "POST",
        body: new URLSearchParams({ id, tags }),
      }),
    } as Parameters<typeof libraryActions.tags>[0]);
  assert.deepEqual(await editTags(oldest.id, " Test tag, test TAG "), {
    message: "Tags updated.",
  });
  const retagged = await findBookmark(oldest.id);
  assert.deepEqual(retagged?.tags, ["test tag"]);
  assert.equal(retagged?.title, "Norske skogsbær");
  assert.equal(retagged?.notes, "Nedenfor finner du blåbær og multer.");
  assert.equal(retagged?.read_at, null);
  assert.equal((await editTags(oldest.id, "x".repeat(41)))?.status, 400);
  assert.deepEqual(await editTags(oldest.id, ""), { message: "Tags updated." });
  assert.deepEqual((await findBookmark(oldest.id))?.tags, []);
  await editTags(oldest.id, "norsk");
  const norwegian = (await listBookmarks(filters("q=blåb&tag=norsk")))
    .bookmarks;
  assert.deepEqual(
    norwegian.map(({ id }) => id),
    [oldest.id],
  );
  assert.match(norwegian[0].snippet ?? "", /\uE000blåbær\uE001/);
  const english = (await listBookmarks(filters("q=summer&host=example.com")))
    .bookmarks;
  assert.deepEqual(
    english.map(({ id }) => id),
    [newer.id],
  );
  assert.equal(
    (await listBookmarks(filters("q=skogsb"))).bookmarks[0].id,
    oldest.id,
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
  assert.deepEqual(
    passages.map(({ version }) => version),
    [1, null],
  );
  assert.equal(passages[0].note, "");
  assert.equal(
    await setHighlightNote(newer.id, passages[0].id, "Wrong"),
    false,
  );
  assert.equal(
    await setHighlightNote(oldest.id, passages[0].id, "My note"),
    true,
  );
  assert.equal(await saveHighlight(oldest.id, anchor.quote, anchor), true);
  assert.equal((await listHighlights(oldest.id))[0].note, "My note");
  assert.equal(
    await setHighlightNote(oldest.id, passages[1].id, "Quote note"),
    true,
  );
  assert.equal(await setHighlightNote(oldest.id, passages[1].id, ""), true);
  assert.equal((await listBookmarks(queue)).bookmarks[0].passage_count, 2);
  const slowExports = [libraryExport(), libraryExport()];
  try {
    await Promise.all(slowExports.map((stream) => stream.next()));
    assert.equal(db.totalCount - db.idleCount, 0);
    assert.equal((await findBookmark(oldest.id))?.id, oldest.id);
  } finally {
    await Promise.all(slowExports.map((stream) => stream.return()));
  }
  let exported = "";
  for await (const chunk of libraryExport()) exported += chunk;
  const actualBytes = new TextEncoder().encode(exported).byteLength;
  const estimatedBytes = await libraryExportSize();
  assert.ok(Math.abs(estimatedBytes - actualBytes) < actualBytes * 0.15);
  const backup = JSON.parse(exported);
  assert.equal(backup.schemaVersion, 1);
  assert.deepEqual(
    backup.bookmarks.find(({ id }: { id: string }) => id === oldest.id).tags,
    ["norsk"],
  );
  assert.equal(
    backup.bookmarks.find(({ id }: { id: string }) => id === oldest.id)
      .archived_at,
    null,
  );
  assert.equal(backup.versions[0].article_html, "<p>Saved HTML</p>");
  assert.deepEqual(
    backup.highlights.map(({ quote }: { quote: string }) => quote),
    ["HTML", "Original selection"],
  );
  assert.equal(backup.highlights[0].note, "My note");
  assert.equal(await removeHighlight(newer.id, passages[0].id), false);
  assert.equal(await removeHighlight(oldest.id, passages[0].id), true);
  assert.equal((await listHighlights(oldest.id)).length, 1);
  assert.equal((await listBookmarks(queue)).bookmarks[0].passage_count, 1);

  await db.query(
    "UPDATE bookmark_versions SET original_html = '<p>Original</p>' WHERE bookmark_id = $1 AND version = 1",
    [oldest.id],
  );
  assert.deepEqual(await findOriginalSnapshot(oldest.id, null), {
    html: "<p>Original</p>",
    url: oldestUrl,
  });
  assert.equal(
    (await findOriginalSnapshot(oldest.id, 1))?.html,
    "<p>Original</p>",
  );
  assert.equal(await findOriginalSnapshot(newer.id, null), undefined);
  const observedAt = Date.now() * 1000 - 1_000_000;
  await saveReadingProgress(oldest.id, 1, 510, "reader", 700, observedAt);
  await saveReadingProgress(oldest.id, 1, 450, "reader", null, observedAt + 2);
  await saveReadingProgress(oldest.id, 1, 550, "reader", 900, observedAt + 1);
  assert.equal((await findReadingProgress())?.offset_px, 450);
  await saveReadingProgress(oldest.id, 2, 600);
  assert.equal((await findReadingProgress(oldest.id))?.offset_px, 450);
  assert.equal(await setRead(oldest.id, true, 2), false);
  assert.equal(await setRead(newer.id, true, 1), false);
  assert.equal((await findBookmark(oldest.id))?.read_at, null);
  await saveReadingProgress(oldest.id, 1, 250, "original", 600);
  assert.deepEqual(
    (await readingPositions(oldest.id, 1)).sort((a, b) =>
      a.layout.localeCompare(b.layout),
    ),
    [
      { layout: "original", offset: 250, extent: 600 },
      { layout: "reader", offset: 450, extent: null },
    ],
  );
  await saveReadingProgress(oldest.id, 1, 0, "reader", 700);
  assert.deepEqual(
    (await readingPositions(oldest.id, 1)).find(
      ({ layout }) => layout === "reader",
    ),
    {
      layout: "reader",
      offset: 0,
      extent: 700,
    },
  );
  const from = "/read-later?tag=norsk&sort=oldest&page=2";
  const trashUrl = new URL(readerUrl(oldest.id, from), "http://localhost");
  const trashRequest = new Request(trashUrl, {
    method: "POST",
    body: new URLSearchParams({ action: "trash" }),
  });
  await assert.rejects(
    () =>
      readerActions.lifecycle({
        params: { id: oldest.id },
        request: trashRequest,
        url: trashUrl,
      } as Parameters<typeof readerActions.lifecycle>[0]),
    (error) =>
      isRedirect(error) && error.status === 303 && error.location === from,
  );
  assert.equal(await updateBookmarkTags(oldest.id, ["test tag"]), false);
  await saveReadingProgress(oldest.id, 1, 530, "reader", 700);
  assert.equal(await changeBookmarkLifecycle(oldest.id, "restore"), true);
  assert.equal(await setRead(oldest.id, true, 1), true);
  assert.equal(await setRead(oldest.id, true, 1), false);
  assert.equal(await findReadingProgress(), null);
  await saveReadingProgress(oldest.id, 1, 550, "reader", 700);
  assert.equal(
    (await readingPositions(oldest.id, 1)).find(
      ({ layout }) => layout === "reader",
    )?.offset,
    0,
  );
  assert.deepEqual(
    (
      await listBookmarks(filters("host=example.org&status=read"))
    ).bookmarks.map(({ id }) => id),
    [oldest.id],
  );
  assert.equal(
    await bulkUpdateBookmarks([oldest.id, latest.id], "add-tags", ["essays"]),
    2,
  );
  assert.deepEqual(
    (await listBookmarks(filters("tag=norsk&tag=essays"))).bookmarks.map(
      ({ id }) => id,
    ),
    [latest.id, oldest.id],
  );
  assert.equal(
    await bulkUpdateBookmarks([oldest.id], "remove-tags", ["essays"]),
    1,
  );
  assert.equal(await bulkUpdateBookmarks([latest.id], "read", []), 1);
  assert.equal(await bulkUpdateBookmarks([latest.id], "read", []), 0);
  assert.equal(await bulkUpdateBookmarks([latest.id], "unread", []), 1);
  assert.equal(await bulkUpdateBookmarks([latest.id], "read", []), 1);
  assert.equal(
    (await listBookmarks(queue)).bookmarks.some(({ id }) => id === latest.id),
    false,
  );
  assert.equal(
    (await listBookmarks(filters(""))).bookmarks.some(
      ({ id }) => id === latest.id,
    ),
    true,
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
    filters("q=important&tag=research", "/read-later"),
  );
  assert.equal(results.bookmarks.length, 1);
  assert.equal(
    results.bookmarks[0].saved_at.toISOString(),
    "2012-04-01T20:10:00.000Z",
  );
  assert.equal(results.bookmarks[0].capture_state, "live");
  const importedBookmark = await findBookmark(results.bookmarks[0].id);
  assert.equal(importedBookmark?.added_via, "import");
  assert.ok(importedBookmark?.imported_at instanceof Date);
  assert.ok(importedBookmark.imported_at > importedBookmark.saved_at);
  assert.equal(results.bookmarks[0].import_capture, false);
  assert.equal(await hasImportCaptureWork(), false);
  assert.equal(await claimCapture(), undefined);
  assert.equal(
    (await listBookmarks(filters("status=read&host=example.com"))).bookmarks
      .length,
    1,
  );
  // Seed legacy import jobs to exercise queue handling without a publisher.
  const firstImport = results.bookmarks[0].id;
  const more = parseImportFile(
    `https://example.org/same-host
https://example.net/parallel
https://example.co/parallel
https://example.dev/parallel`,
    true,
  ).bookmarks;
  await importBookmarks(more);
  await db.query(
    `WITH targets AS (
       UPDATE bookmarks SET capture_state = 'pending', import_capture = true
       WHERE url = ANY($1::text[]) RETURNING id, owner_id, url, saved_at
     )
     INSERT INTO jobs (type, bookmark_id, owner_id, source, batch_id, created_at)
       SELECT 'article_capture', id, owner_id, 'import',
         CASE WHEN url = ANY($2::text[]) THEN '00000000-0000-4000-8000-000000000001'::uuid
           ELSE '00000000-0000-4000-8000-000000000002'::uuid END, saved_at
       FROM targets`,
    [
      [...imported.filter(({ url }) => url !== oldestUrl), ...more].map(
        ({ url }) => url,
      ),
      more.map(({ url }) => url),
    ],
  );
  assert.deepEqual(await importCaptureStatus(), {
    paused: false,
    pending: 6,
    fetching: 0,
    ready: 0,
    unavailable: 0,
  });
  const batches = await db.query(
    "SELECT count(DISTINCT batch_id)::int AS count FROM jobs",
  );
  assert.equal(batches.rows[0].count, 2);

  await setImportCapturePaused(true);
  assert.equal(await claimCapture(), undefined);
  assert.equal((await importCaptureStatus()).pending, 6);
  assert.equal(await hasImportCaptureWork(), true);
  await setImportCapturePaused(false);

  await assert.rejects(
    db.query(
      "UPDATE bookmarks SET capture_state = 'fetching', claimed_at = now(), import_attempted_at = now(), claim_id = gen_random_uuid() WHERE id = $1",
      [firstImport],
    ),
    /requires a running job claim/,
  );
  const claims = (
    await Promise.all(Array.from({ length: 8 }, () => claimCapture()))
  ).filter((job) => job !== undefined);
  assert.equal(claims.length, 4);
  assert.equal(new Set(claims.map(({ id }) => id)).size, 4);
  assert.equal(new Set(claims.map(({ url }) => new URL(url).hostname)).size, 4);
  assert.ok(claims.some(({ id }) => id === firstImport));
  assert.equal(await claimCapture(), undefined);

  await setImportCapturePaused(true);
  assert.equal((await importCaptureStatus()).fetching, 4);
  await db.query(
    "UPDATE jobs SET started_at = now() - interval '3 minutes' WHERE state = 'running'",
  );
  assert.equal(await claimCapture(), undefined);
  assert.equal((await importCaptureStatus()).unavailable, 4);
  assert.equal((await findBookmark(firstImport))?.capture_state, "unavailable");
  assert.ok((await findBookmark(firstImport))?.last_checked_at);

  await setImportCapturePaused(false);
  await db.query(
    "UPDATE jobs SET started_at = now() - interval '15 seconds' WHERE bookmark_id = $1",
    [firstImport],
  );
  const otherHost = await claimCapture();
  assert.ok(otherHost && new URL(otherHost.url).hostname !== "example.org");
  assert.equal(await claimCapture(), undefined);
  assert.equal(await changeBookmarkLifecycle(otherHost.id, "trash"), true);
  assert.equal(await changeBookmarkLifecycle(otherHost.id, "restore"), true);
  assert.equal(
    (await findBookmark(otherHost.id))?.capture_state,
    "unavailable",
  );

  await db.query(
    "UPDATE jobs SET started_at = now() - interval '2 minutes' WHERE bookmark_id = $1",
    [firstImport],
  );
  const remaining = await claimCapture();
  assert.equal(remaining?.url, "https://example.org/same-host");
  assert.equal(await hasImportCaptureWork(), true);
  await db.query(
    "UPDATE jobs SET started_at = now() - interval '3 minutes' WHERE state = 'running'",
  );
  assert.equal(await claimCapture(), undefined);
  assert.equal(await hasImportCaptureWork(), false);
  await setImportCapturePaused(true);
  await saveReadingProgress(
    firstImport,
    liveProgressVersion,
    325,
    "reader",
    1200,
  );
  await saveReadingProgress(
    firstImport,
    liveProgressVersion,
    650,
    "original",
    1200,
  );
  assert.deepEqual(await readingPositions(firstImport, liveProgressVersion), [
    { layout: "reader", offset: 325, extent: 1200 },
  ]);
  assert.equal((await findReadingProgress(firstImport))?.offset_px, 325);
  const revision = "a".repeat(64);
  const liveSelection = { revision, start: 4, end: 8, quote: "live" };
  assert.equal(
    await saveHighlight(firstImport, liveSelection.quote, liveSelection),
    true,
  );
  assert.equal(
    await saveHighlight(firstImport, liveSelection.quote, liveSelection),
    true,
  );
  const [livePassage] = await listHighlights(firstImport);
  assert.equal(livePassage.live_revision, revision);
  assert.equal(livePassage.start_offset, 4);
  assert.equal(livePassage.end_offset, 8);
  assert.equal(
    await setHighlightNote(firstImport, livePassage.id, "Live note"),
    true,
  );
  assert.equal(await queueCapture(firstImport), true);
  const manual = await claimCapture();
  assert.equal(manual?.id, firstImport);
  assert.notEqual(
    manual?.job_id,
    claims.find(({ id }) => id === firstImport)?.job_id,
  );
  assert.equal((await importCaptureStatus()).unavailable, 6);
  assert.equal((await findBookmark(firstImport))?.import_capture, false);
  const paragraph =
    "This article has a long enough paragraph for the reader. ".repeat(30);
  const downloadArticle = (url: string, body: string, publisher = "Example") =>
    Promise.resolve({
      source: Buffer.from(
        `<html><head><title>Captured article</title><meta property="og:site_name" content="${publisher}"></head><body><main><p>${body}</p></main></body></html>`,
      ),
      url,
      contentType: "text/html; charset=utf-8",
    });
  rememberLiveArticleSource(
    manual!.owner_id,
    manual!.url,
    publisherDomainPolicy().key,
    {
      ...(await downloadArticle(manual!.url, paragraph)),
      headers: { "cache-control": "s-maxage=300" },
      transferredBytes: 0,
      encoding: "identity",
      archiveRestriction: undefined,
      notModified: false,
    },
  );
  await runArticleCapture(manual!);
  assert.equal((await findBookmark(firstImport))?.capture_state, "ready");
  const success = await db.query(
    "SELECT state, finished_at FROM jobs WHERE id = $1",
    [manual!.job_id],
  );
  assert.equal(success.rows[0].state, "succeeded");
  assert.ok(success.rows[0].finished_at);
  const firstVersion = (await findVersion(firstImport, 1))!;
  assert.ok(firstVersion.article_html?.includes(paragraph.trim()));
  assert.equal(firstVersion.metadata?.publisher, "Example");
  const originalLayout = (await findOriginalSnapshot(firstImport, null))?.html;
  assert.ok(originalLayout);
  const originalVersion = await findVersion(firstImport, 1, "unless-original");
  assert.equal(originalVersion?.has_reader, true);
  assert.equal(originalVersion?.article_html, null);
  assert.deepEqual(await findReaderImage(firstImport, 1, 0), {
    source: null,
    legacy_html: null,
  });

  await db.query(
    "UPDATE bookmark_versions SET original_html = NULL WHERE bookmark_id = $1 AND version = 1",
    [firstImport],
  );
  assert.equal(await queueCapture(firstImport), true);
  await runArticleCapture((await claimCapture())!, (url) =>
    downloadArticle(url, paragraph, "Example Weekly"),
  );
  assert.equal((await findBookmark(firstImport))?.latest_version, 1);
  assert.equal((await findBookmark(firstImport))?.last_check_changed, false);
  assert.equal(
    (await findVersion(firstImport, 1))?.metadata?.publisher,
    "Example Weekly",
  );
  assert.equal(
    (await findOriginalSnapshot(firstImport, null))?.html,
    originalLayout,
  );

  assert.equal(await queueCapture(firstImport), true);
  await runArticleCapture((await claimCapture())!, (url) =>
    downloadArticle(url, paragraph + "An additional sentence."),
  );
  assert.equal((await findBookmark(firstImport))?.latest_version, 2);
  assert.equal((await findBookmark(firstImport))?.last_check_changed, true);
  assert.equal(
    (await findVersion(firstImport, 2))?.metadata?.publisher,
    "Example",
  );
  assert.equal(
    (await findVersion(firstImport, 1))?.metadata?.publisher,
    "Example Weekly",
  );
  assert.ok(
    (await findVersion(firstImport, 2))?.article_html?.includes(
      "An additional sentence.",
    ),
  );
  assert.match(
    (await findOriginalSnapshot(firstImport, null))?.html ?? "",
    /An additional sentence/,
  );
  assert.equal(
    (await findOriginalSnapshot(firstImport, 1))?.html,
    originalLayout,
  );

  await queueCapture(firstImport);
  const failedManual = await claimCapture();
  await runArticleCapture(failedManual!, () =>
    Promise.reject(new PublicDownloadError("http_429", "Rate limited")),
  );
  const failure = await db.query(
    "SELECT state, error_code FROM jobs WHERE id = $1",
    [failedManual!.job_id],
  );
  assert.deepEqual(failure.rows[0], {
    state: "failed",
    error_code: "http_429",
  });
  assert.equal((await findBookmark(firstImport))?.latest_version, 2);
  assert.equal(await claimCapture(), undefined);
  const duplicate = await saveBookmark({
    url: "https://example.org/first?utm_source=duplicate",
  });
  const captureAgain = () =>
    saveBookmark({ url: "https://example.org/first?utm_source=duplicate" });
  assert.equal(duplicate.trashed, false);
  assert.deepEqual(await captureAgain(), {
    id: duplicate.id,
    created: false,
    trashed: false,
    message: "Already in your library.",
  });
  const health = await libraryHealth();
  assert.ok(
    health.blocked.some(
      ({ id, error_code }) => id === firstImport && error_code === "http_429",
    ),
  );
  assert.ok(
    health.duplicates.some(({ entries }) =>
      entries.some(({ id }) => id === duplicate.id),
    ),
  );
  await changeBookmarkLifecycle(duplicate.id, "trash");
  assert.deepEqual(await captureAgain(), {
    id: duplicate.id,
    created: false,
    trashed: true,
    message: "Already in Trash.",
  });
  assert.equal(
    (await libraryHealth()).duplicates.some(({ entries }) =>
      entries.some(({ id }) => id === duplicate.id),
    ),
    false,
  );

  assert.equal(
    await saveHighlight(firstImport, "This", {
      version: 2,
      start: 0,
      end: 4,
      quote: "This",
    }),
    true,
  );
  await saveReadingProgress(firstImport, 2, 250);
  const confirmation = { version: 2, highlights: 1, notes: 0 };
  const versionPassage = (await listHighlights(firstImport)).find(
    ({ version }) => version === 2,
  )!;
  assert.equal(
    await setHighlightNote(firstImport, versionPassage.id, "Version note"),
    true,
  );
  assert.equal(await deletePrivateCopy(firstImport, confirmation), false);
  assert.equal(
    await deletePrivateCopy(firstImport, { ...confirmation, notes: 1 }),
    true,
  );
  assert.equal(
    await deletePrivateCopy(firstImport, { ...confirmation, notes: 1 }),
    false,
  );
  assert.equal(await findVersion(firstImport, 1), undefined);
  assert.equal(await findVersion(firstImport, 2), undefined);
  assert.equal((await findBookmark(firstImport))?.capture_state, "live");
  assert.deepEqual(await readingPositions(firstImport, 2), []);
  assert.equal((await findReadingProgress(firstImport))?.offset_px, 325);
  const passagesAfterDelete = await listHighlights(firstImport);
  assert.equal(passagesAfterDelete.length, 1);
  assert.equal(passagesAfterDelete[0].note, "Live note");
  assert.equal(await queueCapture(firstImport), true);
  await runArticleCapture((await claimCapture())!, (url) =>
    downloadArticle(url, paragraph),
  );
  assert.equal((await findBookmark(firstImport))?.latest_version, 3);

  const failedCapture = async (code: string) => {
    const { id } = await saveBookmark({ url: `https://example.net/${code}` });
    assert.equal(await queueCapture(id), true);
    const job = await claimCapture();
    assert.equal(job?.id, id);
    await runArticleCapture(job!, () =>
      Promise.reject(new PublicDownloadError(code, code)),
    );
    return id;
  };
  const missing = await failedCapture("http_404");
  const removed = await failedCapture("http_410");
  const slow = await failedCapture("timeout");
  assert.equal(await setRead(removed, true), true);
  assert.equal(await retryTimedOutCaptures(), 1);
  assert.equal(await retryTimedOutCaptures(), 0);
  assert.equal((await findBookmark(slow))?.capture_state, "pending");
  assert.equal(await trashGoneBookmarks(), 2);
  assert.equal(await trashGoneBookmarks(), 0);
  assert.ok((await findBookmark(missing))?.trashed_at);
  assert.ok((await findBookmark(removed))?.trashed_at);
  assert.equal((await findBookmark(firstImport))?.trashed_at, null);
  assert.equal((await findBookmark(slow))?.trashed_at, null);
  assert.equal(await changeBookmarkLifecycle(removed, "restore"), true);
  assert.ok((await findBookmark(removed))?.read_at);
  const retried = await claimCapture();
  assert.equal(retried?.id, slow);
  await runArticleCapture(retried!, (url) => downloadArticle(url, paragraph));
  assert.equal((await findBookmark(slow))?.capture_state, "ready");

  const {
    rows: [{ id: suspendedOwner }],
  } = await db.query<{ id: string }>(
    "INSERT INTO app_users (name, disabled_at) VALUES ('Suspended test', now()) RETURNING id",
  );
  const suspendedBookmark = await withLibrary(suspendedOwner, () =>
    saveBookmark({ url: "https://example.org/suspended-capture" }),
  );
  assert.equal(
    await updateCapture({ id: suspendedBookmark.id, readLater: false }),
    false,
  );
  assert.equal(
    await updateBookmarkTags(suspendedBookmark.id, ["foreign"]),
    false,
  );
  assert.equal(
    await withLibrary(suspendedOwner, () => queueCapture(suspendedBookmark.id)),
    true,
  );
  assert.equal(await claimCapture(), undefined);
  await db.query("UPDATE app_users SET disabled_at = NULL WHERE id = $1", [
    suspendedOwner,
  ]);
  assert.equal((await claimCapture())?.id, suspendedBookmark.id);
  await db.query("DELETE FROM app_users WHERE id = $1", [suspendedOwner]);

  const path = savedSearchPath(
    "/?view=queue&q=typescript&tag=norsk&tag=books&sort=oldest&page=4",
  );
  assert.equal(
    path,
    "/read-later?q=typescript&tag=norsk&tag=books&sort=oldest",
  );
  assert.equal(savedSearchPath("/?view=trash&q=typescript"), null);
  assert.equal(savedSearchPath("//example.org/?q=x"), null);
  assert.equal(await addSavedSearch("Reading", path!), true);
  assert.equal(await addSavedSearch("READING", path!), false);
  const [saved] = await listSavedSearches();
  assert.equal(saved.path, path);
  assert.equal(await renameSavedSearch(saved.id, "Unread TypeScript"), true);
  assert.equal((await listSavedSearches())[0].name, "Unread TypeScript");
  assert.equal(await removeSavedSearch(saved.id), true);
  assert.equal(
    await addSavedSearch("Legacy saved search", "/?view=starred&tag=norsk"),
    true,
  );
  const [legacySearch] = await listSavedSearches();
  assert.equal(legacySearch.path, "/starred?tag=norsk");
  assert.equal(await removeSavedSearch(legacySearch.id), true);
  assert.equal((await listSavedSearches()).length, 0);
  const tagged = await saveBookmark({
    url: "https://example.org/tag-removal",
    tags: ["remove-me", "keep"],
  });
  await updateDetails(duplicate.id, { tags: ["remove-me"], notes: "" });
  assert.deepEqual(
    (await tagCounts()).find(({ tag }) => tag === "remove-me"),
    {
      tag: "remove-me",
      count: 1,
    },
  );
  assert.equal(await removeTag("remove-me"), 2);
  assert.deepEqual((await findBookmark(tagged.id))?.tags, ["keep"]);
  assert.deepEqual((await findBookmark(duplicate.id))?.tags, []);
  await db.query("DELETE FROM jobs WHERE bookmark_id = $1", [tagged.id]);

  await importBookmarks(
    parseImportFile(
      `https://example.org/priority
https://example.net/still-paused`,
      true,
    ).bookmarks,
  );
  assert.equal(await claimCapture(), undefined);
  const target = (
    await listBookmarks(filters("host=example.org"))
  ).bookmarks.find(({ url }) => url === "https://example.org/priority")!;
  await db.query(
    `WITH targets AS (
       UPDATE bookmarks SET capture_state = 'pending', import_capture = true
       WHERE url IN ('https://example.org/priority', 'https://example.net/still-paused')
       RETURNING id, owner_id
     )
     INSERT INTO jobs (type, bookmark_id, owner_id, source, batch_id)
       SELECT 'article_capture', id, owner_id, 'import', gen_random_uuid() FROM targets`,
  );
  assert.equal(await prioritizeCapture(target.id), true);
  assert.equal(await prioritizeCapture(target.id), false);
  const priority = await claimCapture();
  assert.equal(priority?.id, target.id);
  assert.equal(await claimCapture(), undefined);
  assert.equal((await importCaptureStatus()).paused, true);

  await db.query(
    `INSERT INTO bookmarks (owner_id, url, url_digest, domain, title, tags, capture_state)
     SELECT $1, 'https://list.example.test/' || n, decode(md5(n::text), 'hex'),
       'list.example.test', 'Pagination sample ' || n, ARRAY['count-fixture'], 'live'
     FROM generate_series(1, 26) n`,
    [ownerId],
  );
  const firstPage = await listBookmarks(
    filters("q=pagination&tag=count-fixture"),
  );
  assert.equal(firstPage.bookmarks.length, 24);
  assert.equal(firstPage.hasNext, true);
  assert.equal(firstPage.matchingCount, 26);
  const rankedSecondPage = await listBookmarks(
    filters("q=pagination&tag=count-fixture&page=2"),
  );
  assert.equal(rankedSecondPage.bookmarks.length, 2);
  const rankedIds = [...firstPage.bookmarks, ...rankedSecondPage.bookmarks].map(
    ({ id }) => id,
  );
  assert.equal(new Set(rankedIds).size, 26);
  const expanded = await listBookmarks(
    filters("q=pagination&tag=count-fixture"),
    2,
  );
  assert.deepEqual(
    expanded.bookmarks.map(({ id }) => id),
    rankedIds,
  );
  assert.equal(expanded.hasNext, false);
  assert.equal(expanded.matchingCount, 26);
  const secondPage = await listBookmarks(filters("tag=count-fixture&page=2"));
  assert.equal(secondPage.bookmarks.length, 2);
  assert.equal(secondPage.hasNext, false);
  assert.equal(secondPage.matchingCount, 26);
  const outsidePage = await listBookmarks(filters("tag=count-fixture&page=5"));
  assert.equal(outsidePage.bookmarks.length, 0);
  assert.equal(outsidePage.matchingCount, 26);

  const captureId = secondPage.bookmarks[0].id;
  await updateDetails(captureId, {
    tags: ["count-fixture"],
    notes: "Private notes",
  });
  assert.equal(
    await updateCapture({
      id: captureId,
      title: "Reference",
      readLater: false,
    }),
    true,
  );
  const edited = await findBookmark(captureId);
  assert.equal(edited?.title, "Reference");
  assert.deepEqual(edited?.tags, ["count-fixture"]);
  assert.ok(edited?.read_at);
  await updateCapture({ id: captureId, tags: ["count-fixture", "example"] });
  const taggedCapture = await findBookmark(captureId);
  assert.deepEqual(taggedCapture?.read_at, edited.read_at);
  assert.equal(taggedCapture?.title, "Reference");
  assert.equal(taggedCapture?.notes, "Private notes");
  assert.deepEqual(taggedCapture?.tags, ["count-fixture", "example"]);
  await updateCapture({ id: captureId, readLater: true });
  assert.equal((await findBookmark(captureId))?.read_at, null);

  const ids = secondPage.bookmarks.map(({ id }) => id);
  assert.equal(await bulkUpdateBookmarks(ids, "trash", []), 2);
  assert.equal(await updateCapture({ id: captureId, title: "Trashed" }), false);
  assert.equal(await bulkUpdateBookmarks(ids, "trash", []), 0);
  assert.equal(
    (await listBookmarks(filters("tag=count-fixture"))).matchingCount,
    24,
  );
  assert.deepEqual(
    (await listBookmarks(filters("tag=count-fixture", "/trash"))).bookmarks
      .map(({ id }) => id)
      .sort(),
    ids.toSorted(),
  );
  for (const id of ids) {
    assert.equal(await changeBookmarkLifecycle(id, "restore"), true);
  }
  assert.equal(
    (await listBookmarks(filters("tag=count-fixture"))).matchingCount,
    26,
  );
} finally {
  await db.end();
}
