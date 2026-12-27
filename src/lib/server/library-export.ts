import { exportDatabase } from "./db.ts";
import {
  libraryQuery,
  libraryTransaction,
  withLibrary,
  withLibraryRead,
} from "./library-db.ts";

const inExport =
  "(b.trashed_at IS NULL OR b.trashed_at > now() - interval '24 hours')";
const versionText = ["article_html", "article_text", "original_html"];

function versionRows(textFields: string) {
  return `SELECT v.bookmark_id, v.version, v.captured_at, v.title, v.byline,
      ${textFields}, v.metadata
    FROM bookmark_versions AS v JOIN bookmarks AS b ON b.id = v.bookmark_id
    WHERE ${inExport}`;
}

const sections = {
  collections: {
    rows: "SELECT id, name, icon, parent_id FROM collections",
    order: "ORDER BY id",
  },
  savedSearches: {
    rows: "SELECT id, name, path, created_at FROM saved_searches",
    order: "ORDER BY created_at, id",
  },
  bookmarks: {
    // Keep the retired field nullable in existing version 1 exports.
    rows: `SELECT id, url, domain, title, title_override, byline, excerpt,
      notes, tags, collection_id, pinned, saved_at, read_at, starred, NULL::timestamptz AS archived_at, trashed_at, capture_state,
      latest_version, last_checked_at, last_check_changed, thumbnail_url, link_metadata,
      added_via, added_feed_title, added_device, imported_at,
      feed_snapshot - 'feed_url' - 'effective_url' AS feed_snapshot
    FROM bookmarks AS b WHERE ${inExport}`,
    order: "ORDER BY saved_at, id",
  },
  versions: {
    rows: versionRows(versionText.map((field) => `v.${field}`).join(", ")),
    order: "ORDER BY v.bookmark_id, v.version",
  },
  highlights: {
    rows: `SELECT h.id, h.bookmark_id, h.version, h.live_revision, h.start_offset, h.end_offset, h.quote, h.note, h.created_at
    FROM bookmark_highlights AS h JOIN bookmarks AS b ON b.id = h.bookmark_id
    WHERE ${inExport}`,
    order: "ORDER BY h.bookmark_id, h.created_at, h.id",
  },
  readingProgress: {
    rows: `SELECT p.bookmark_id, p.version, p.offset_px, p.extent_px, p.layout, p.updated_at
    FROM reading_progress AS p JOIN bookmarks AS b ON b.id = p.bookmark_id
    WHERE ${inExport}`,
    order: "",
  },
};

// Count stored article bodies by their logical byte length without serializing them.
const versionSizeRows = versionRows(
  `${versionText
    .map(
      (field) =>
        `CASE WHEN v.${field} IS NULL THEN NULL ELSE '' END AS ${field}`,
    )
    .join(", ")}, (${versionText
    .map((field) => `coalesce(octet_length(v.${field}), 0)::bigint`)
    .join(" + ")}) AS content_bytes`,
);

export function libraryExportSize() {
  return withLibraryRead(async () => {
    await libraryQuery("SET LOCAL statement_timeout = '5s'");
    const totals = Object.entries(sections).map(([name, { rows }]) => {
      const versions = name === "versions";
      return `SELECT coalesce(sum(octet_length(row_to_json(export_row)::text)::bigint
        ${versions ? "+ export_row.content_bytes" : ""} + 2), 0) AS bytes
        FROM (${versions ? versionSizeRows : rows}) AS export_row`;
    });
    const {
      rows: [{ bytes }],
    } = await libraryQuery<{ bytes: number }>(
      `SELECT (sum(bytes) + 160)::float8 AS bytes FROM (${totals.join(
        " UNION ALL ",
      )}) AS totals`,
    );
    return bytes;
  });
}

export async function* libraryExport() {
  const client = await libraryTransaction(true, exportDatabase());
  let finished = false;
  try {
    await client.query("SET LOCAL statement_timeout = '15s'");
    yield `{"format":"bookmarkable","schemaVersion":1,"exportedAt":"${new Date().toISOString()}"`;
    for (const [section, { rows, order }] of Object.entries(sections)) {
      await client.query(
        `DECLARE export_rows NO SCROLL CURSOR FOR ${rows} ${order}`,
      );
      yield `,\n"${section}":[`;
      // A single version may contain several MiB of HTML and text. Avoid
      // pinning a batch of those bodies while a slow client drains a chunk.
      const batchSize = section === "versions" ? 1 : 32;
      let separator = "";
      for (;;) {
        const { rows } = await client.query(
          `FETCH FORWARD ${batchSize} FROM export_rows`,
        );
        for (const row of rows) {
          yield separator + JSON.stringify(row);
          separator = ",\n";
        }
        if (rows.length < batchSize) break;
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
    stopping ??= chunks.return().then(release, release);
    return stopping;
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
