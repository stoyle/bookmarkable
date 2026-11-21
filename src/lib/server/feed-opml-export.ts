import { libraryQuery } from "./library-db.ts";

interface FeedExportSubscription {
  url: string;
  title: string;
  folder: string | null;
}

// XML 1.0 permits tabs, line feeds, and carriage returns among C0 controls.
const invalidXmlCharacter =
  // deno-lint-ignore no-control-regex
  /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu;

function attribute(value: string) {
  return value.toWellFormed().replace(invalidXmlCharacter, "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;")
    .replaceAll(">", "&gt;");
}

export function renderFeedOpml(feeds: readonly FeedExportSubscription[]) {
  const outlines: string[] = [];
  const folders = new Map<string, string[]>();
  for (const { url, title, folder } of feeds) {
    const label = attribute(title) || attribute(url);
    const outline =
      `<outline type="rss" text="${label}" title="${label}" xmlUrl="${
        attribute(url)
      }" />`;
    if (folder === null) {
      outlines.push(`    ${outline}`);
    } else {
      let entries = folders.get(folder);
      if (!entries) {
        entries = [];
        folders.set(folder, entries);
      }
      entries.push(`      ${outline}`);
    }
  }
  for (const [name, entries] of folders) {
    outlines.push(
      `    <outline text="${attribute(name)}">`,
      ...entries,
      "    </outline>",
    );
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    "  <head><title>Bookmarkable feeds</title></head>",
    "  <body>",
    ...outlines,
    "  </body>",
    "</opml>",
    "",
  ].join("\n");
}

export async function exportFeedOpml() {
  const { rows } = await libraryQuery<FeedExportSubscription>(
    `SELECT s.url, s.title, f.name AS folder
     FROM feed_subscriptions s
     LEFT JOIN feed_folders f ON f.owner_id = s.owner_id AND f.id = s.folder_id
     ORDER BY lower(f.name) NULLS FIRST, f.id, lower(s.title), s.url`,
  );
  return renderFeedOpml(rows);
}
