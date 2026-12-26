import { Readability } from "@mozilla/readability";
import { estimatedReadingMinutes } from "../reading-progress.ts";
import { JSDOM } from "jsdom";
import type { LinkPreview } from "../link-preview.ts";
import { articleThumbnail } from "./thumbnail.ts";
import { requireReadableDocument } from "./article-archive.ts";
import { extractArticle } from "./article.ts";
import { youtubeVideoId } from "../youtube.ts";
import { githubItemTitle } from "../github-title.ts";
import {
  fetchPublicPage,
  fetchYouTubeOEmbed,
  textArticleFormat,
} from "./public-url.ts";

interface PageSource {
  source: Uint8Array;
  url: string;
  contentType: string;
}

export interface BookmarkMetadata extends Omit<LinkPreview, "domain"> {
  publisher: string | null;
  byline: string | null;
  readingMinutes: number | null;
}

export async function fetchLinkPreview(
  url: string,
  signal?: AbortSignal,
): Promise<LinkPreview> {
  const id = youtubeVideoId(url);
  if (!id) {
    const page = await fetchPublicPage(url, signal);
    const { parseArticle } = await import("./parse-article.ts");
    return await parseArticle({ kind: "preview", page }, signal);
  }

  const domain = new URL(url).hostname;
  const metadata = await fetchYouTubeMetadata(id, domain, signal);
  return {
    domain,
    title: metadata.title,
    description: metadata.byline ?? "",
    thumbnailUrl: metadata.thumbnailUrl,
  };
}

export async function fetchBookmarkMetadata(
  url: string,
): Promise<BookmarkMetadata> {
  const id = youtubeVideoId(url);
  if (id) return await fetchYouTubeMetadata(id, new URL(url).hostname);
  const page = await fetchPublicPage(url);
  const { parseArticle } = await import("./parse-article.ts");
  return await parseArticle({ kind: "metadata", page }, undefined, true);
}

async function fetchYouTubeMetadata(
  id: string,
  domain: string,
  signal?: AbortSignal,
) {
  const { source } = await fetchYouTubeOEmbed(id, domain, signal);
  return readYouTubeMetadata(JSON.parse(source.toString("utf8")));
}

export function readYouTubeMetadata(data: unknown): BookmarkMetadata {
  if (
    typeof data !== "object" ||
    data === null ||
    !("type" in data) ||
    data.type !== "video" ||
    !("title" in data) ||
    typeof data.title !== "string"
  )
    throw new Error("YouTube metadata is unavailable.");

  const title = compact(data.title, 240);
  if (!title) throw new Error("YouTube metadata has no title.");
  const byline =
    "author_name" in data && typeof data.author_name === "string"
      ? compact(data.author_name, 160) || null
      : null;
  const image =
    "thumbnail_url" in data &&
    typeof data.thumbnail_url === "string" &&
    data.thumbnail_url.length <= 4096
      ? URL.parse(data.thumbnail_url)
      : null;
  return {
    title,
    byline,
    description: "",
    thumbnailUrl:
      image?.protocol === "https:" &&
      image.hostname === "i.ytimg.com" &&
      !image.port &&
      !image.username &&
      !image.password
        ? image.href
        : null,
    publisher: "YouTube",
    readingMinutes: null,
  };
}

function compact(value: string, limit: number) {
  return value
    .replaceAll("\0", " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit)
    .toWellFormed();
}

export function readLinkPreview(page: PageSource): LinkPreview {
  const { domain, title, description, thumbnailUrl } = readMetadata(
    page,
    false,
  );
  return { domain, title, description, thumbnailUrl };
}

export function readBookmarkMetadata(page: PageSource): BookmarkMetadata {
  const { domain, ...metadata } = readMetadata(page, true);
  return {
    ...metadata,
    title: metadata.title === domain ? "" : metadata.title,
  };
}

function readMetadata(
  { source, url, contentType }: PageSource,
  estimateLength: boolean,
) {
  if (textArticleFormat(contentType)) {
    const article = extractArticle({ source, url, contentType });
    return {
      domain: new URL(url).hostname,
      title: article.title.slice(0, 240).toWellFormed(),
      description: article.excerpt,
      thumbnailUrl: null,
      publisher: null,
      byline: null,
      readingMinutes: estimateLength
        ? estimatedReadingMinutes(article.text)
        : null,
    };
  }
  const dom = new JSDOM(source, { url, contentType });
  try {
    const { document } = dom.window;
    requireReadableDocument(document, url);
    const domain = new URL(url).hostname;
    const meta = (name: string) =>
      document.head
        ?.querySelector(`meta[property="${name}"], meta[name="${name}"]`)
        ?.getAttribute("content") || "";
    const pageTitle = meta("og:title") || document.title;
    const title = compact(githubItemTitle(url, pageTitle) ?? pageTitle, 240);
    const description = compact(
      meta("og:description") || meta("description"),
      360,
    );
    const thumbnail = articleThumbnail(
      document.querySelector("article, main") ?? document,
      url,
      document.head,
    );
    const publisher = compact(meta("og:site_name"), 160) || null;
    const author = compact(meta("author"), 160);
    let article: ReturnType<Readability["parse"]> | undefined;
    if (estimateLength) {
      try {
        article = new Readability(document, {
          maxElemsToParse: 35_000,
        }).parse();
      } catch {
        // Head metadata is still useful when the article cannot be extracted.
      }
    }
    return {
      domain,
      title:
        title ||
        (estimateLength ? compact(article?.title || "", 240) : "") ||
        domain,
      description,
      thumbnailUrl: thumbnail && thumbnail.length <= 4096 ? thumbnail : null,
      publisher,
      byline: author || compact(article?.byline || "", 160) || null,
      readingMinutes: estimatedReadingMinutes(article?.textContent),
    };
  } finally {
    dom.window.close();
  }
}
