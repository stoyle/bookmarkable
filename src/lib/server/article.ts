import { Readability } from "@mozilla/readability";
import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";
import { articleThumbnail } from "./thumbnail.ts";
import { articleMetadata } from "./article-metadata.ts";
import { originalArticle } from "./original-article.ts";
import { readerImageSources } from "./reader-images.ts";
import { archiveBlockCode } from "../publisher-capture-notice.ts";
import { archiveDirectiveInMeta } from "./archive-directives.ts";
import { requireArchivableDocument } from "./article-archive.ts";

const readerTags = [
  "a",
  "p",
  "div",
  "span",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "dl",
  "dt",
  "dd",
  "blockquote",
  "pre",
  "code",
  "kbd",
  "em",
  "strong",
  "b",
  "i",
  "del",
  "s",
  "sub",
  "sup",
  "hr",
  "br",
  "figure",
  "figcaption",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "details",
  "summary",
];
const readerAttributes = [
  "href",
  "colspan",
  "rowspan",
  "scope",
  "start",
  "lang",
];

export function privateReaderHtml(html: string) {
  const dom = new JSDOM();
  try {
    const fragment = createDOMPurify(dom.window).sanitize(html, {
      ALLOWED_TAGS: readerTags,
      ALLOWED_ATTR: readerAttributes,
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
      RETURN_DOM_FRAGMENT: true,
    });
    for (const link of fragment.querySelectorAll("a[href]")) {
      link.setAttribute("rel", "noreferrer noopener");
      link.setAttribute("target", "_blank");
    }
    const body = dom.window.document.createElement("div");
    body.append(fragment);
    return body.innerHTML;
  } finally {
    dom.window.close();
  }
}

interface ArticleSource {
  source: Uint8Array;
  url: string;
  contentType: string;
}

export function extractOriginalArticle(
  source: ArticleSource,
) {
  return extractOriginal(source, false).html;
}

export function extractLiveOriginalArticle(source: ArticleSource) {
  return extractOriginal(source, true);
}

function extractOriginal(
  { source, url, contentType }: ArticleSource,
  live: boolean,
) {
  const dom = new JSDOM(source, { url, contentType });
  try {
    if (!live) requireArchivableDocument(dom.window.document, url);
    const directive = live && archiveDirectiveInMeta(dom.window.document);
    const html = originalArticle(
      dom.window.document,
      createDOMPurify(dom.window),
      url,
    );
    return {
      html,
      archiveRestriction: directive
        ? archiveBlockCode("meta", directive)
        : undefined,
    };
  } finally {
    dom.window.close();
  }
}

type ArticleExtractionOptions = {
  temporary?: boolean;
  includeImages?: boolean;
};

export function extractArticle(
  source: ArticleSource,
  options?: ArticleExtractionOptions,
) {
  return extract(source, options);
}

export function extractLiveArticle(
  source: ArticleSource,
  includeImages = false,
) {
  const { title, byline, html, archiveRestriction, readerImages, metadata } =
    extract(
      source,
      {
        temporary: true,
        includeImages,
      },
      true,
    );
  return {
    title,
    byline,
    html,
    archiveRestriction,
    readerImages,
    language: metadata.language,
  };
}

function extract(
  { source, url, contentType }: ArticleSource,
  { temporary = false, includeImages = !temporary }: ArticleExtractionOptions =
    {},
  live = false,
) {
  const dom = new JSDOM(source, { url, contentType });
  try {
    if (!live) requireArchivableDocument(dom.window.document, url);
    const directive = live && archiveDirectiveInMeta(dom.window.document);
    const purifier = createDOMPurify(dom.window);
    const originalHtml = temporary
      ? ""
      : originalArticle(dom.window.document, purifier, url);
    const metadata =
      (temporary ? undefined : dom.window.document.head?.cloneNode(true)) as
        | HTMLElement
        | undefined;
    const article = new Readability<Element>(dom.window.document, {
      maxElemsToParse: 35_000,
      serializer: (node) => node as Element,
    }).parse();
    if (!article?.content) throw new Error("No article text was found.");

    const thumbnailUrl = temporary
      ? null
      : articleThumbnail(article.content, url, metadata);

    const showImages = includeImages;
    const fragment = purifier.sanitize(article.content.innerHTML, {
      ALLOWED_TAGS: showImages ? [...readerTags, "img"] : readerTags,
      ALLOWED_ATTR: showImages
        ? [...readerAttributes, "src", "alt"]
        : readerAttributes,
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
      RETURN_DOM_FRAGMENT: true,
    });

    for (const link of fragment.querySelectorAll("a[href]")) {
      const href = absoluteUrl(link.getAttribute("href"), url);
      if (href) {
        link.setAttribute("href", href);
        link.setAttribute("rel", "noreferrer noopener");
        link.setAttribute("target", "_blank");
      } else {
        link.removeAttribute("href");
      }
    }
    for (const image of fragment.querySelectorAll("img")) {
      const src = absoluteUrl(image.getAttribute("src"), url);
      if (!src) {
        image.remove();
        continue;
      }
      image.setAttribute("src", src);
      image.setAttribute("loading", "lazy");
      image.setAttribute("decoding", "async");
      image.setAttribute("referrerpolicy", "no-referrer");
    }

    const body = dom.window.document.createElement("div");
    body.append(fragment);
    const title = compactText(article.title || "").slice(0, 500);
    let first = body.firstElementChild;
    while (
      first?.matches("div, span") && first.firstElementChild &&
      (first.firstChild === first.firstElementChild ||
        first.firstChild?.textContent?.trim() === "")
    ) {
      first = first.firstElementChild;
    }
    if (
      first?.matches("p, h1, h2") &&
      compactText(first.textContent || "") === title
    ) {
      first.remove();
    }
    for (const details of body.querySelectorAll("details")) {
      const summary = details.firstElementChild;
      if (
        summary?.tagName === "SUMMARY" && details.childElementCount === 1 &&
        compactText(details.textContent || "") ===
          compactText(summary.textContent || "")
      ) {
        details.remove();
      }
    }
    const html = body.innerHTML;
    body.querySelectorAll(
      "p, div, br, li, tr, pre, blockquote, figcaption, h1, h2, h3, h4, h5, h6",
    ).forEach((node) => node.after("\n"));
    const text = compactText(body.textContent || "").slice(0, 180_000);
    if (!text) throw new Error("No article text was found.");
    const excerpt = compactText(article.excerpt || "");

    return {
      title,
      byline: article.byline?.trim().slice(0, 300) || null,
      excerpt: (excerpt && excerpt !== title ? excerpt : text).slice(0, 300),
      html,
      archiveRestriction: directive
        ? archiveBlockCode("meta", directive)
        : undefined,
      readerImages: readerImageSources(body),
      originalHtml,
      thumbnailUrl,
      text,
      metadata: articleMetadata(metadata, url, article),
    };
  } finally {
    dom.window.close();
  }
}

function compactText(input: string) {
  return input.replace(/\s+/g, " ").trim();
}

function absoluteUrl(input: string | null, base: string) {
  if (!input) return "";
  try {
    const url = new URL(input, base);
    return ["http:", "https:"].includes(url.protocol) && !url.username &&
        !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}
