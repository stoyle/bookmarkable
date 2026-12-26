export interface ArticleMetadata {
  publisher?: string;
  publishedOn?: string;
  updatedOn?: string;
  language?: string;
  section?: string;
  description?: string;
  canonicalUrl?: string;
  capturedUrl?: string;
}

function text(value: unknown, limit: number) {
  if (typeof value !== "string") return;
  return (
    value.replaceAll("\0", " ").replace(/\s+/g, " ").trim().slice(0, limit) ||
    undefined
  );
}

function publicationDay(value: unknown) {
  const raw = text(value, 80);
  const day = raw?.match(/^(\d{4}-\d{2}-\d{2})(?:$|[T ])/u)?.[1];
  if (!raw || !day || !Number.isFinite(Date.parse(raw))) return;
  const midnight = new Date(`${day}T00:00:00Z`);
  if (
    Number.isFinite(midnight.valueOf()) &&
    midnight.toISOString().startsWith(day)
  ) {
    return day;
  }
}

function sourceUrl(value: string | null | undefined, base: string) {
  if (!value || value.length > 4000) return;
  try {
    const url = new URL(value, base);
    if (
      (url.protocol === "https:" || url.protocol === "http:") &&
      !url.username &&
      !url.password &&
      url.href.length <= 4000
    )
      return url.href;
  } catch {
    // A malformed publisher URL is optional metadata.
  }
}

type StructuredArticle = Record<string, unknown>;

function structuredArticle(head: HTMLElement | undefined) {
  for (const script of head?.querySelectorAll(
    'script[type="application/ld+json"]',
  ) ?? []) {
    try {
      const data = JSON.parse(script.textContent || "");
      const nodes: StructuredArticle[] = Array.isArray(data)
        ? data
        : Array.isArray(data?.["@graph"])
          ? data["@graph"]
          : [data];
      const article = nodes.find((node) =>
        [node?.["@type"]]
          .flat()
          .some(
            (type) =>
              typeof type === "string" && /(?:Article|BlogPosting)$/.test(type),
          ),
      );
      if (article) return article;
    } catch {
      // Publishers sometimes provide malformed JSON-LD.
    }
  }
}

export function articleMetadata(
  head: HTMLElement | undefined,
  url: string,
  article: {
    siteName?: string | null;
    publishedTime?: string | null;
    lang?: string | null;
  },
): ArticleMetadata {
  const meta = (name: string) =>
    head
      ?.querySelector(
        `meta[property="${name}"], meta[name="${name}"], meta[itemprop="${name}"]`,
      )
      ?.getAttribute("content");
  const structured = structuredArticle(head);
  return {
    publisher: text(article.siteName || meta("og:site_name"), 200),
    publishedOn:
      publicationDay(article.publishedTime) ??
      publicationDay(structured?.datePublished) ??
      publicationDay(meta("datePublished")),
    updatedOn:
      publicationDay(meta("article:modified_time")) ??
      publicationDay(structured?.dateModified) ??
      publicationDay(meta("dateModified")) ??
      publicationDay(meta("og:updated_time")),
    language: text(
      article.lang || structured?.inLanguage || meta("og:locale"),
      40,
    )?.replaceAll("_", "-"),
    section: text(meta("article:section") || structured?.articleSection, 160),
    description: text(
      meta("description") || meta("og:description") || structured?.description,
      500,
    ),
    canonicalUrl: sourceUrl(
      head
        ?.querySelector('link[rel~="canonical" i]')
        ?.getAttribute("href")
        ?.trim(),
      url,
    ),
    capturedUrl: sourceUrl(url, url),
  };
}
