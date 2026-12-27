import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ImportFileError,
  parseImportFile,
} from "../src/lib/server/import-file.ts";
import { parseImport } from "../src/lib/server/parse-import.ts";

test("bookmark parser runs in a worker and preserves validation errors", async () => {
  const signal = AbortSignal.timeout(10_000);
  const result = await parseImport("https://example.org", true, signal);
  assert.equal(result.bookmarks[0].url, "https://example.org/");
  assert.equal(result.bookmarks[0].unread, true);
  await assert.rejects(
    () =>
      parseImport(
        '<?xml version="1.0"?><!DOCTYPE posts><posts/>',
        false,
        signal,
      ),
    ImportFileError,
  );
  const reason = new DOMException("Canceled", "AbortError");
  await assert.rejects(
    () => parseImport("", false, AbortSignal.abort(reason)),
    { name: "AbortError" },
  );
});

test("Pinboard JSON keeps original metadata and explicit reading state", () => {
  const result = parseImportFile(
    JSON.stringify([
      {
        href: "https://EXAMPLE.org",
        description: " A useful link ",
        extended: " Line one\nLine two ",
        tags: "Norsk essays norsk",
        time: "2019-08-03T09:10:00Z",
        toread: "no",
        shared: "yes",
      },
      { href: "https://example.org/", description: "Duplicate" },
      { href: "https://example.org/unread", toread: "yes" },
      { href: "javascript:alert(1)" },
      null,
    ]),
    true,
  );

  assert.equal(result.format, "Pinboard JSON");
  assert.equal(result.repeated, 1);
  assert.equal(result.invalid, 2);
  assert.deepEqual(result.bookmarks[0], {
    url: "https://example.org/",
    title: "A useful link",
    notes: "Line one\nLine two",
    tags: ["norsk", "essays"],
    savedAt: "2019-08-03T09:10:00.000Z",
    unread: false,
  });
  assert.equal(result.bookmarks[1].unread, true);
  assert.equal(parseImportFile("[]", false).bookmarks.length, 0);
  assert.throws(() => parseImportFile("{}", false), /Pinboard JSON/);
  assert.throws(() => parseImportFile("[{", false), /could not be read/);
});

test("Pinboard XML uses tag attributes and decodes metadata entities", () => {
  const { format, bookmarks } = parseImportFile(
    `<?xml version="1.0"?>
       <posts><post href="https://example.com/a?x=1&amp;y=2" description="One &amp; two"
         extended="A note" tag="a b" time="2020-01-01T00:00:00Z" toread="yes"/></posts>`,
    false,
  );
  assert.equal(format, "Pinboard XML");
  assert.deepEqual(bookmarks[0], {
    url: "https://example.com/a?x=1&y=2",
    title: "One & two",
    notes: "A note",
    tags: ["a", "b"],
    savedAt: "2020-01-01T00:00:00.000Z",
    unread: true,
  });
});

test("browser HTML extracts bookmarks inside folders and ignores unrelated markup", () => {
  const { format, bookmarks, invalid } = parseImportFile(
    `<!DOCTYPE NETSCAPE-Bookmark-file-1>
    <H1>Bookmarks</H1>
    <DL><p><DT><H3>A folder</H3>
      <DL><p><DT><A HREF="https://example.net/a" TAGS="One, Two" ADD_DATE="1700000000">A &amp; B</A>
      <DD>A description
      <DT><A HREF="file:///tmp/local">A local file</A></DL><p>
    </DL><p><A HREF="https://example.net/ignore">Outside list</A>`,
    false,
  );
  assert.equal(format, "Bookmarks HTML");
  assert.equal(invalid, 1);
  assert.deepEqual(bookmarks, [
    {
      url: "https://example.net/a",
      title: "A & B",
      notes: "A description",
      tags: ["one", "two"],
      folders: ["A folder"],
      savedAt: "2023-11-14T22:13:20.000Z",
      unread: false,
    },
  ]);
});

test("browser collections follow nested lists and stay within each folder", () => {
  const { bookmarks } = parseImportFile(
    `<!DOCTYPE NETSCAPE-Bookmark-file-1>
    <H1>Bookmarks</H1>
    <DL><p>
      <DT><H3>Research &amp; Design</H3></DT>
      <DD>Folder description</DD>
      <DL><p>
        <DT><H3>Typography</H3>
        <DL><p><DT><A HREF="https://example.net/type" TAGS="Typography">Type</A></DL>
        <DT><A HREF="https://example.net/research">Research</A>
      </DL>
      <DT><H3>Recipes</H3>
      <DL><p><DT><A HREF="https://example.net/food">Food</A></DL>
      <DT><A HREF="https://example.net/root">Root</A>
    </DL>`,
    false,
  );
  assert.deepEqual(
    bookmarks.map(({ title, tags, folders }) => [title, tags, folders]),
    [
      ["Type", ["typography"], ["Research & Design", "Typography"]],
      ["Research", [], ["Research & Design"]],
      ["Food", [], ["Recipes"]],
      ["Root", [], undefined],
    ],
  );
});

test("URL lists honor the reading preference and metadata limits are bounded", () => {
  const urls = " https://example.org/alpha\r\n\rhttps://example.org/beta#keep ";
  assert.deepEqual(
    parseImportFile(urls, true).bookmarks.map(({ url, unread }) => [
      url,
      unread,
    ]),
    [
      ["https://example.org/alpha", true],
      ["https://example.org/beta#keep", true],
    ],
  );
  const tags = Array.from({ length: 21 }, (_, index) =>
    String(index).padStart(40, "a"),
  );
  const result = parseImportFile(
    JSON.stringify([
      {
        href: "https://example.org",
        description: "x".repeat(499) + "🍏",
        tags: tags.join(" "),
        extended: "a".repeat(9000),
      },
    ]),
    false,
  );
  assert.equal(result.shortened, 1);
  assert.equal(result.bookmarks[0].title.length, 500);
  assert.equal(result.bookmarks[0].title.isWellFormed(), true);
  assert.equal(result.bookmarks[0].notes.length, 8000);
  assert.deepEqual(result.bookmarks[0].tags, tags.slice(0, 20));
});

test("import pickers accept supported extensions and reject binary file names", async () => {
  const {
    acceptsImportFile,
    bookmarkFileAccept,
    opmlFileAccept,
    opmlFileError,
  } = await import("../src/lib/import-file.ts");
  assert.equal(acceptsImportFile("backup.EXE", bookmarkFileAccept), false);
  assert.equal(acceptsImportFile("bookmarks.HTML", bookmarkFileAccept), true);
  assert.equal(acceptsImportFile("subscriptions.bin", opmlFileAccept), false);
  assert.equal(
    acceptsImportFile("subscriptions.opml.exe", opmlFileAccept),
    false,
  );
  assert.equal(
    opmlFileError({ name: "Subscriptions.OPML", size: 512 * 1024 }),
    undefined,
  );
  assert.equal(
    opmlFileError({ name: "Subscriptions.xml", size: 512 * 1024 + 1 })?.status,
    413,
  );
  assert.equal(
    opmlFileError({ name: "Subscriptions.opml", size: 0 })?.status,
    400,
  );
});
