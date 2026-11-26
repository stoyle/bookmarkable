import { Readability } from "@mozilla/readability";
import { estimatedReadingMinutes } from "../reading-progress.ts";
import { JSDOM } from "jsdom";
import type { LinkPreview } from "../link-preview.ts";
import { articleThumbnail } from "./thumbnail.ts";
import { requireArchivableDocument } from "./article-archive.ts";
import { extractArticle } from "./article.ts";
import { textArticleFormat } from "./public-url.ts";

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
    requireArchivableDocument(document, url);
    const domain = new URL(url).hostname;
    const meta = (name: string) =>
      document.head?.querySelector(
        `meta[property="${name}"], meta[name="${name}"]`,
      )
        ?.getAttribute("content") || "";
    const compact = (value: string, limit: number) =>
      value.replaceAll("\0", " ").replace(/\s+/g, " ").trim().slice(0, limit)
        .toWellFormed();
    const title = compact(meta("og:title") || document.title, 240);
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
    let article;
    if (estimateLength) {
      try {
        article = new Readability(document, { maxElemsToParse: 35_000 })
          .parse();
      } catch {
        // Head metadata is still useful when the article cannot be extracted.
      }
    }
    return {
      domain,
      title: title ||
        (estimateLength ? compact(article?.title || "", 240) : "") || domain,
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
