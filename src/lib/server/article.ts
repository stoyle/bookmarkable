import { Readability } from "@mozilla/readability";
import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";
import { marked } from "marked";
import { articleThumbnail } from "./thumbnail.ts";
import { articleMetadata } from "./article-metadata.ts";
import { originalArticle } from "./original-article.ts";
import { readerImageSources } from "./reader-images.ts";
import { archiveBlockCode } from "../publisher-capture-notice.ts";
import { githubItemTitle } from "../github-title.ts";
import { archiveDirectiveInMeta } from "./archive-directives.ts";
import { publicPageTitle, requireReadableDocument } from "./article-archive.ts";
import { PublicDownloadError, textArticleFormat } from "./public-url.ts";

const maxArticleText = 180_000;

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
    return privateReaderBody(dom, html).innerHTML;
  } finally {
    dom.window.close();
  }
}

function privateReaderBody(dom: JSDOM, html: string, sourceUrl?: string) {
  const fragment = createDOMPurify(dom.window).sanitize(html, {
    ALLOWED_TAGS: readerTags,
    ALLOWED_ATTR: readerAttributes,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  });
  const body = dom.window.document.createElement("div");
  if (!fragment) return body;

  for (const link of fragment.querySelectorAll("a[href]")) {
    if (sourceUrl) {
      const href = absoluteUrl(link.getAttribute("href"), sourceUrl);
      if (!href) {
        link.removeAttribute("href");
        continue;
      }
      link.setAttribute("href", href);
    }
    link.setAttribute("rel", "noreferrer noopener");
    link.setAttribute("target", "_blank");
  }
  body.append(fragment);
  return body;
}

interface ArticleSource {
  source: Uint8Array;
  url: string;
  contentType: string;
}

export class TextArticleError extends PublicDownloadError {}

function extractTextArticle(
  { source, url, contentType }: ArticleSource,
  format: "plain" | "markdown",
) {
  const charset = /(?:^|;)\s*charset\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(
    contentType,
  );
  let input: string;
  try {
    input = new TextDecoder(charset?.[1] ?? charset?.[2] ?? "utf-8", {
      fatal: true,
    }).decode(source);
  } catch {
    throw new TextArticleError(
      "extraction_failed",
      "Bookmarkable couldn’t decode the document’s text.",
    );
  }
  input = input.replaceAll("\0", "").replace(/\r\n?/g, "\n");
  if (input.length > maxArticleText) {
    throw new TextArticleError(
      "content_too_large",
      "The document exceeds the 180,000-character reading limit.",
    );
  }
  const dom = new JSDOM();
  try {
    const body =
      format === "markdown"
        ? privateReaderBody(dom, marked.parse(input, { async: false }), url)
        : dom.window.document.createElement("pre");
    if (format === "plain") body.textContent = input;

    const firstHeading = body.firstElementChild;
    const heading = firstHeading?.matches("h1")
      ? compactText(firstHeading.textContent ?? "")
      : "";
    if (heading && compactText(body.textContent ?? "") !== heading) {
      firstHeading?.remove();
    }
    const html = format === "plain" ? body.outerHTML : body.innerHTML;
    const text = searchableText(body);
    if (!text) {
      throw new TextArticleError(
        "extraction_failed",
        "No readable text was found.",
      );
    }
    const sourceUrl = new URL(url);
    let name =
      sourceUrl.pathname.split("/").filter(Boolean).at(-1) ??
      sourceUrl.hostname;
    try {
      name = decodeURIComponent(name);
    } catch {
      // Keep the URL-encoded filename if it cannot be decoded.
    }
    return {
      pageTitle: undefined,
      title: compactText(heading || name.replaceAll("\0", ""))
        .slice(0, 500)
        .toWellFormed(),
      byline: null,
      excerpt: text.slice(0, 300).toWellFormed(),
      html,
      archiveRestriction: undefined,
      readerImages: [],
      originalHtml: null,
      thumbnailUrl: null,
      text,
      metadata: articleMetadata(undefined, url, {}),
    };
  } finally {
    dom.window.close();
  }
}

export function extractOriginalArticle(source: ArticleSource) {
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
    requireReadableDocument(dom.window.document, url, live);
    const directive = live && archiveDirectiveInMeta(dom.window.document);
    const pageTitle = live ? publicPageTitle(dom.window.document) : undefined;
    const html = originalArticle(
      dom.window.document,
      createDOMPurify(dom.window),
      url,
    );
    return {
      html,
      pageTitle,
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
  const article = extract(source, options);
  if (options?.temporary || textArticleFormat(source.contentType, source.url)) {
    return article;
  }
  // Close the Reader DOM before building the publisher snapshot.
  return { ...article, originalHtml: extractOriginalArticle(source) };
}

export function extractLiveArticle(
  source: ArticleSource,
  includeImages = false,
) {
  const {
    title,
    pageTitle,
    byline,
    html,
    archiveRestriction,
    readerImages,
    metadata,
  } = extract(
    source,
    {
      temporary: true,
      includeImages,
    },
    true,
  );
  return {
    title,
    pageTitle,
    byline,
    html,
    archiveRestriction,
    readerImages,
    language: metadata.language,
  };
}

function extract(
  { source, url, contentType }: ArticleSource,
  {
    temporary = false,
    includeImages = !temporary,
  }: ArticleExtractionOptions = {},
  live = false,
) {
  const format = textArticleFormat(contentType, url);
  if (format) return extractTextArticle({ source, url, contentType }, format);
  const dom = new JSDOM(source, { url, contentType });
  try {
    requireReadableDocument(dom.window.document, url, live);
    const pageTitle = live ? publicPageTitle(dom.window.document) : undefined;
    const githubTitle = githubItemTitle(
      url,
      dom.window.document.head
        ?.querySelector('meta[property="og:title"]')
        ?.getAttribute("content") || dom.window.document.title,
    );
    const directive = live && archiveDirectiveInMeta(dom.window.document);
    const purifier = createDOMPurify(dom.window);
    const metadata = (
      temporary ? undefined : dom.window.document.head?.cloneNode(true)
    ) as HTMLElement | undefined;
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

    if (!fragment) throw new Error("No article text was found.");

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
      first?.matches("div, span") &&
      first.firstElementChild &&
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
        summary?.tagName === "SUMMARY" &&
        details.childElementCount === 1 &&
        compactText(details.textContent || "") ===
          compactText(summary.textContent || "")
      ) {
        details.remove();
      }
    }
    const html = body.innerHTML;
    const text = searchableText(body);
    if (!text) throw new Error("No article text was found.");
    const excerpt = compactText(article.excerpt || "");

    return {
      title:
        githubTitle === null ? title : githubTitle.slice(0, 240).toWellFormed(),
      byline: article.byline?.trim().slice(0, 300) || null,
      excerpt: (excerpt && excerpt !== title ? excerpt : text).slice(0, 300),
      html,
      pageTitle,
      archiveRestriction: directive
        ? archiveBlockCode("meta", directive)
        : undefined,
      readerImages: readerImageSources(body),
      originalHtml: "",
      thumbnailUrl,
      text,
      metadata: articleMetadata(metadata, url, article),
    };
  } finally {
    dom.window.close();
  }
}

function searchableText(body: HTMLElement) {
  body
    .querySelectorAll(
      "p, div, br, li, tr, pre, blockquote, figcaption, h1, h2, h3, h4, h5, h6",
    )
    .forEach((node) => {
      node.after("\n");
    });
  return compactText(body.textContent || "").slice(0, maxArticleText);
}

function compactText(input: string) {
  return input.replace(/\s+/g, " ").trim();
}

function absoluteUrl(input: string | null, base: string) {
  if (!input) return "";
  try {
    const url = new URL(input, base);
    return ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}
