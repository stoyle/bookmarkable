import { parentPort } from "node:worker_threads";
import {
  extractArticle,
  extractLiveArticle,
  extractLiveOriginalArticle,
  TextArticleError,
} from "./article.ts";
import { readBookmarkMetadata, readLinkPreview } from "./link-preview.ts";
import { extractPdfArticle, PdfArticleError } from "./pdf-article.ts";
import { isPdfContentType, PublicDownloadError } from "./public-url.ts";

export const articleWorkerUrl = import.meta.url;

type Source = Parameters<typeof extractArticle>[0];
type Pdf = Awaited<ReturnType<typeof extractPdfArticle>>;
export type ArticleWork =
  | { kind: "original"; page: Source }
  | { kind: "live"; page: Source; includeImages: boolean }
  | { kind: "capture"; page: Source }
  | { kind: "preview"; page: Source }
  | { kind: "metadata"; page: Source };
export type ArticleResults = {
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
  };

parentPort?.on("message", async (request: ArticleWork) => {
  const { page } = request;
  try {
    const article = request.kind === "original"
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
    const reply: ArticleReply = error instanceof PublicDownloadError
      ? {
        failure: error instanceof TextArticleError
          ? "text"
          : error instanceof PdfArticleError
          ? "pdf"
          : "publisher",
        code: error.code,
        message: error.message,
        hostname: error.hostname,
      }
      : { failure: "extraction" };
    parentPort?.postMessage(reply);
  }
});
