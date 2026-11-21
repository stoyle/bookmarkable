import { JSDOM } from "jsdom";
import type { LinkPreview } from "../link-preview.ts";
import { articleThumbnail } from "./thumbnail.ts";
import { requireArchivableDocument } from "./article-archive.ts";

export function readLinkPreview(
  { source, url, contentType }: {
    source: Uint8Array;
    url: string;
    contentType: string;
  },
): LinkPreview {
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
      value.replace(/\s+/g, " ").trim().slice(0, limit);
    return {
      domain,
      title: compact(meta("og:title") || document.title, 240) || domain,
      description: compact(meta("og:description") || meta("description"), 360),
      thumbnailUrl: articleThumbnail(
        document.querySelector("article, main") ?? document,
        url,
        document.head,
      ),
    };
  } finally {
    dom.window.close();
  }
}
