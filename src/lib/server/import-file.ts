import { collectionDepth } from "../collections.ts";
import { JSDOM } from "jsdom";
import { saveInput } from "../bookmark-input.ts";
import { importMaxEntries } from "../import-file.ts";

export class ImportFileError extends Error {}

interface SourceBookmark {
  url: unknown;
  folders?: string[];
  title?: unknown;
  notes?: unknown;
  tags?: string[];
  savedAt?: unknown;
  unread?: unknown;
}

export interface ImportedBookmark {
  url: string;
  folders?: string[];
  title: string;
  notes: string;
  tags: string[];
  savedAt: string | null;
  unread: boolean;
}

function text(value: unknown) {
  return typeof value === "string" ? value.replaceAll("\0", "").trim() : "";
}

function pinboardTags(value: unknown) {
  return text(value).split(/\s+/);
}

function savedDate(value: unknown) {
  const input = text(value);
  const timestamp = /^\d{1,12}$/.test(input)
    ? Number(input) * 1000
    : /^\d{4}-\d{2}-\d{2}T/.test(input)
      ? Date.parse(input)
      : NaN;
  return Number.isFinite(timestamp) &&
    timestamp >= 0 &&
    timestamp <= 253402300799999
    ? new Date(timestamp).toISOString()
    : null;
}

function pinboardJson(source: string): SourceBookmark[] {
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch {
    throw new ImportFileError("The JSON file could not be read.");
  }
  if (
    !Array.isArray(data) ||
    (data.length &&
      !data.some(
        (item) =>
          item && typeof item === "object" && Object.hasOwn(item, "href"),
      ))
  ) {
    throw new ImportFileError("Choose a Pinboard JSON bookmark export.");
  }
  checkCount(data.length);
  return data.map((item) => ({
    url: item?.href,
    title: item?.description,
    notes: item?.extended,
    tags: pinboardTags(item?.tags),
    savedAt: item?.time,
    unread: item?.toread,
  }));
}

function pinboardXml(source: string): SourceBookmark[] {
  if (/<!doctype/i.test(source)) {
    throw new ImportFileError("XML document types are unsupported.");
  }
  let dom: JSDOM;
  try {
    dom = new JSDOM(source, { contentType: "text/xml" });
  } catch {
    throw new ImportFileError("The XML file could not be read.");
  }
  try {
    const root = dom.window.document.documentElement;
    if (root.localName !== "posts") {
      throw new ImportFileError("Choose a Pinboard XML bookmark export.");
    }
    const posts = root.querySelectorAll(":scope > post");
    checkCount(posts.length);
    return Array.from(posts, (post) => ({
      url: post.getAttribute("href"),
      title: post.getAttribute("description"),
      notes: post.getAttribute("extended"),
      tags: pinboardTags(post.getAttribute("tag") ?? post.getAttribute("tags")),
      savedAt: post.getAttribute("time"),
      unread: post.getAttribute("toread"),
    }));
  } finally {
    dom.window.close();
  }
}

function bookmarkFolders(link: Element) {
  const tags: string[] = [];
  for (
    let list = link.closest("dl");
    list;
    list = list.parentElement?.closest("dl") ?? null
  ) {
    let heading = list.previousElementSibling;
    while (heading?.matches("p, dd")) heading = heading.previousElementSibling;
    // Exports can put the folder list inside its DT or immediately after it.
    const folder = list.parentElement?.matches("dt")
      ? list.parentElement
      : heading;
    const name = folder?.matches("dt")
      ? folder.querySelector(":scope > h3")?.textContent
      : undefined;
    const label = text(name)
      .replace(/\p{Cc}/gu, " ")
      .trim()
      .toWellFormed();
    if (label) tags.push(label);
    if (tags.length > collectionDepth || label.length > 160)
      throw new ImportFileError(
        "Use up to 24 levels and 160 characters per folder name.",
      );
  }
  return tags.reverse();
}

function bookmarkHtml(source: string): SourceBookmark[] {
  const document = JSDOM.fragment(source);
  if (
    !/^<!doctype\s+netscape-bookmark-file-1\b/i.test(source) &&
    !document.querySelector("dl dt > a[href]")
  ) {
    throw new ImportFileError("Choose a browser bookmarks HTML export.");
  }
  const links = document.querySelectorAll("dt > a[href]");
  checkCount(links.length);
  return Array.from(links, (link) => {
    const description = link.parentElement?.nextElementSibling;
    return {
      url: link.getAttribute("href"),
      title: link.textContent,
      notes:
        description?.localName === "dd" ? description.textContent : undefined,
      folders: bookmarkFolders(link),
      tags: text(link.getAttribute("tags")).split(","),
      savedAt: link.getAttribute("add_date"),
      unread: link.getAttribute("toread"),
    };
  });
}

function checkCount(count: number) {
  if (count > importMaxEntries) {
    throw new ImportFileError("Import up to 25,000 bookmarks per file.");
  }
}

export function parseImportFile(source: string, defaultUnread: boolean) {
  source = source.trim();
  let format = "URL list";
  let entries: SourceBookmark[];
  if (!source) {
    entries = [];
  } else if (/^[[{]/.test(source)) {
    format = "Pinboard JSON";
    entries = pinboardJson(source);
  } else if (/^(<\?xml\b|<posts[\s>])/i.test(source)) {
    format = "Pinboard XML";
    entries = pinboardXml(source);
  } else if (source.startsWith("<")) {
    format = "Bookmarks HTML";
    entries = bookmarkHtml(source);
  } else {
    const lines = source
      .split(/\r\n|\r|\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    checkCount(lines.length);
    entries = lines.map((url) => ({ url }));
  }

  const bookmarks: ImportedBookmark[] = [];
  const urls = new Set<string>();
  let invalid = 0;
  let repeated = 0;
  let shortened = 0;
  for (const entry of entries) {
    const link = saveInput.safeParse({ url: entry.url });
    if (!link.success) {
      invalid++;
      continue;
    }
    const { url } = link.data;
    if (urls.has(url)) {
      repeated++;
      continue;
    }
    urls.add(url);
    const title = text(entry.title);
    const notes = text(entry.notes);
    const tags = [
      ...new Set(
        (entry.tags ?? [])
          .map((tag) => text(tag).toLowerCase().toWellFormed())
          .filter(Boolean),
      ),
    ];
    const usableTags = tags
      .filter((tag) => tag.length <= 40 && !tag.includes(","))
      .slice(0, 20);
    if (
      title.length > 500 ||
      notes.length > 8000 ||
      usableTags.length !== tags.length
    ) {
      shortened++;
    }
    const status = text(entry.unread).toLowerCase();
    bookmarks.push({
      url,
      title: title.slice(0, 500).trimEnd().toWellFormed() || url,
      notes: notes.slice(0, 8000).trimEnd().toWellFormed(),
      tags: usableTags,
      ...(entry.folders?.length ? { folders: entry.folders } : {}),
      savedAt: savedDate(entry.savedAt),
      unread: ["yes", "true", "1"].includes(status)
        ? true
        : ["no", "false", "0"].includes(status)
          ? false
          : defaultUnread,
    });
  }
  return { format, bookmarks, invalid, repeated, shortened };
}
