import { getDocument } from "unpdf/pdfjs";
import type { ArticleMetadata } from "./article-metadata.ts";
import { issueExplanation } from "../library-health.ts";
import { PublicDownloadError } from "./public-url.ts";

const maxPages = 100;
const maxText = 180_000;

export class PdfArticleError extends PublicDownloadError {
  constructor(code: "pdf_no_text" | "pdf_too_long" | "pdf_unreadable") {
    super(code, issueExplanation(code));
  }
}

export async function extractPdfArticle(
  { source, url }: { source: Uint8Array; url: string },
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const task = getDocument({
    data: Uint8Array.from(source),
    disableFontFace: true,
    stopAtErrors: true,
    useSystemFonts: false,
    useWasm: false,
    useWorkerFetch: false,
    verbosity: 0,
  });
  const abort = () => {
    void task.destroy().catch(() => undefined);
  };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const document = await task.promise;
    if (document.numPages > maxPages) throw new PdfArticleError("pdf_too_long");
    let length = 0;
    const paragraphs: string[] = [];
    for (let index = 1; index <= document.numPages; index++) {
      signal?.throwIfAborted();
      const page = await document.getPage(index);
      const stream = page.streamTextContent().getReader();
      let paragraph = "";
      try {
        while (true) {
          const { value, done } = await stream.read();
          if (done) break;
          for (const item of value.items) {
            if (!("str" in item)) continue;
            length += item.str.length + 1;
            if (length > maxText) throw new PdfArticleError("pdf_too_long");
            paragraph += item.str + (item.hasEOL ? "\n" : "");
          }
        }
      } finally {
        await stream.cancel().catch(() => undefined);
        page.cleanup();
      }
      for (const block of paragraph.split(/\n\s*\n/)) {
        const text = block.replace(/\s+/g, " ").replaceAll("\0", "").trim();
        if (text) paragraphs.push(text);
      }
    }
    if (!paragraphs.length) throw new PdfArticleError("pdf_no_text");

    const details = await document.getMetadata().catch(() => undefined);
    signal?.throwIfAborted();
    const title = pdfMetadata(details?.info, "Title", 500);
    const byline = pdfMetadata(details?.info, "Author", 300) || null;
    const text = paragraphs.join(" ").slice(0, maxText);
    const metadata: ArticleMetadata = { capturedUrl: url };
    return {
      title,
      byline,
      excerpt: text.slice(0, 300),
      html: paragraphs
        .map(
          (paragraph) =>
            `<p>${paragraph
              .replaceAll("&", "&amp;")
              .replaceAll("<", "&lt;")
              .replaceAll(">", "&gt;")}</p>`,
        )
        .join(""),
      originalHtml: null,
      thumbnailUrl: null,
      readerImages: [],
      metadata,
      text,
    };
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof PdfArticleError) throw error;
    throw new PdfArticleError("pdf_unreadable");
  } finally {
    signal?.removeEventListener("abort", abort);
    if (!signal?.aborted) await task.destroy().catch(() => undefined);
  }
}

function pdfMetadata(info: unknown, name: string, limit: number) {
  if (!info || typeof info !== "object") return "";
  const value = Reflect.get(info, name);
  return typeof value === "string"
    ? value
        .replaceAll("\0", " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, limit)
        .toWellFormed()
    : "";
}
