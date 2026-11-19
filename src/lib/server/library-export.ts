import { libraryTransaction, withLibrary } from "./library-db.ts";

const sections = {
  savedSearches:
    "SELECT id, name, path, created_at FROM saved_searches ORDER BY created_at, id",
  bookmarks: `SELECT id, url, domain, title, title_override, byline, excerpt,
      notes, tags, saved_at, read_at, archived_at, trashed_at, capture_state,
      latest_version, last_checked_at, last_check_changed, thumbnail_url
    FROM bookmarks
    WHERE trashed_at IS NULL OR trashed_at > now() - interval '24 hours'
    ORDER BY saved_at, id`,
  versions: `SELECT v.bookmark_id, v.version, v.captured_at, v.title,
      v.byline, v.article_html, v.article_text, v.original_html, v.metadata
    FROM bookmark_versions AS v JOIN bookmarks AS b ON b.id = v.bookmark_id
    WHERE b.trashed_at IS NULL OR b.trashed_at > now() - interval '24 hours'
    ORDER BY v.bookmark_id, v.version`,
  highlights:
    `SELECT h.id, h.bookmark_id, h.version, h.start_offset, h.end_offset, h.quote, h.note, h.created_at
    FROM bookmark_highlights AS h JOIN bookmarks AS b ON b.id = h.bookmark_id
    WHERE b.trashed_at IS NULL OR b.trashed_at > now() - interval '24 hours'
    ORDER BY h.bookmark_id, h.created_at, h.id`,
  readingProgress:
    `SELECT p.bookmark_id, p.version, p.offset_px, p.extent_px, p.layout, p.updated_at
    FROM reading_progress AS p JOIN bookmarks AS b ON b.id = p.bookmark_id
    WHERE b.trashed_at IS NULL OR b.trashed_at > now() - interval '24 hours'`,
};

export async function* libraryExport() {
  const client = await libraryTransaction(true);
  let finished = false;
  try {
    await client.query("SET LOCAL statement_timeout = '15s'");
    yield `{"format":"bookmarkable","schemaVersion":1,"exportedAt":"${
      new Date().toISOString()
    }"`;
    for (const [section, query] of Object.entries(sections)) {
      await client.query(`DECLARE export_rows NO SCROLL CURSOR FOR ${query}`);
      yield `,\n"${section}":[`;
      let separator = "";
      for (;;) {
        const { rows } = await client.query("FETCH FORWARD 8 FROM export_rows");
        for (const row of rows) {
          yield separator + JSON.stringify(row);
          separator = ",\n";
        }
        if (rows.length < 8) break;
      }
      await client.query("CLOSE export_rows");
      yield "]";
    }
    await client.query("COMMIT");
    finished = true;
  } finally {
    try {
      if (!finished) await client.query("ROLLBACK");
      client.release();
    } catch {
      client.release(true);
    }
  }
  yield "}\n";
}

export function libraryExportBody(
  accountId: string,
  signal: AbortSignal,
  release: () => void,
  chunks = libraryExport(),
) {
  const encoder = new TextEncoder();
  let stopping: Promise<void> | undefined;
  let abort: () => void;

  function stop() {
    signal.removeEventListener("abort", abort);
    return stopping ??= chunks.return().then(release, release);
  }

  return new ReadableStream<Uint8Array>({
    start(controller) {
      abort = () => {
        controller.error(signal.reason);
        void stop();
      };
      if (signal.aborted) abort();
      else signal.addEventListener("abort", abort, { once: true });
    },
    async pull(controller) {
      try {
        const chunk = await withLibrary(accountId, () => chunks.next());
        if (stopping) return;
        if (chunk.done) {
          controller.close();
          await stop();
        } else controller.enqueue(encoder.encode(chunk.value));
      } catch (error) {
        if (stopping) return;
        controller.error(error);
        await stop();
      }
    },
    cancel: stop,
  });
}
