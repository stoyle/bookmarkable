import { Buffer } from "node:buffer";
import { discoverFeedLinks, parseFeed } from "./feed-format.ts";
import { parentPort } from "node:worker_threads";
import {
  extractArticle,
  extractLiveArticle,
  extractLiveOriginalArticle,
  TextArticleError,
} from "./article.ts";
import { ArchiveRestrictionError } from "./article-archive.ts";
import { readBookmarkMetadata, readLinkPreview } from "./link-preview.ts";
import { extractPdfArticle, PdfArticleError } from "./pdf-article.ts";
import { isPdfContentType, PublicDownloadError } from "./public-url.ts";

export const articleWorkerUrl = import.meta.url;

type Source = Parameters<typeof extractArticle>[0];
type Pdf = Awaited<ReturnType<typeof extractPdfArticle>>;
export type ArticleWork =
  | { kind: "feed"; page: Source }
  | { kind: "discover"; page: Source }
  | { kind: "original"; page: Source }
  | { kind: "live"; page: Source; includeImages: boolean }
  | { kind: "capture"; page: Source }
  | { kind: "preview"; page: Source }
  | { kind: "metadata"; page: Source };
export type ArticleResults = {
  feed: ReturnType<typeof parseFeed>;
  discover: ReturnType<typeof discoverFeedLinks>;
  original: ReturnType<typeof extractLiveOriginalArticle>;
  live: ReturnType<typeof extractLiveArticle> | Pdf;
  capture: ReturnType<typeof extractArticle> | Pdf;
  preview: ReturnType<typeof readLinkPreview>;
  metadata: ReturnType<typeof readBookmarkMetadata>;
};

export type ArticleReply =
  | { article: ArticleResults[keyof ArticleResults] }
  | {
      failure: "text" | "publisher" | "pdf" | "extraction";
      code?: string;
      message?: string;
      hostname?: string;
      bookmarkTitle?: string;
    };

parentPort?.on("message", async (request: ArticleWork) => {
  const { page } = request;
  try {
    if (request.kind === "feed" || request.kind === "discover") {
      // Worker messages turn a Buffer into a Uint8Array. Keep its exact bounds.
      const source = Buffer.from(
        page.source.buffer,
        page.source.byteOffset,
        page.source.byteLength,
      );
      const article =
        request.kind === "feed"
          ? parseFeed(source, page.url)
          : discoverFeedLinks(source, page.url, page.contentType);
      parentPort?.postMessage({ article } satisfies ArticleReply);
      return;
    }
    const article =
      request.kind === "original"
        ? extractLiveOriginalArticle(page)
        : request.kind === "preview"
          ? readLinkPreview(page)
          : request.kind === "metadata"
            ? readBookmarkMetadata(page)
            : isPdfContentType(page.contentType)
              ? await extractPdfArticle(page)
              : request.kind === "live"
                ? extractLiveArticle(page, request.includeImages)
                : extractArticle(page);
    parentPort?.postMessage({ article } satisfies ArticleReply);
  } catch (error) {
    const reply: ArticleReply =
      error instanceof PublicDownloadError
        ? {
            failure:
              error instanceof TextArticleError
                ? "text"
                : error instanceof PdfArticleError
                  ? "pdf"
                  : "publisher",
            code: error.code,
            message: error.message,
            hostname: error.hostname,
            bookmarkTitle:
              error instanceof ArchiveRestrictionError
                ? error.bookmarkTitle
                : undefined,
          }
        : { failure: "extraction" };
    parentPort?.postMessage(reply);
  }
});
