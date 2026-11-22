import { setTimeout } from "node:timers";
import { extractArticle, extractOriginalArticle } from "./article.ts";
import { fetchPublicPage } from "./public-url.ts";
import { publisherCache, publisherExpiry } from "./publisher-cache.ts";

export type FeedDocumentKind = "original" | "reader" | "private";
const lifetime = 5 * 60_000;
const capacity = 10 * 1024 * 1024;
const maximumEntries = 24;

type FeedDocument = {
  html: string;
  url: string;
  title?: string;
  byline?: string | null;
  readerImages?: (string | null)[];
};

async function prepare(
  url: string,
  kind: FeedDocumentKind,
  signal?: AbortSignal,
): Promise<{ document: FeedDocument; expires: number }> {
  const source = await fetchPublicPage(url, signal);
  const expires = publisherExpiry(
    publisherCache(source.headers),
    Date.now() + lifetime,
  );
  signal?.throwIfAborted();
  if (kind === "original") {
    const html = extractOriginalArticle(source);
    if (!html) throw new Error("No original layout was found.");
    return { document: { html, url: source.url }, expires };
  }
  const { html, title, byline, readerImages } = extractArticle(source, {
    temporary: true,
    includeImages: kind === "reader",
  });
  return {
    document: { html, title, byline, readerImages, url: source.url },
    expires,
  };
}

export function createFeedDocumentCache(
  load = prepare,
  limits = { capacity, maximumEntries },
  now = Date.now,
) {
  type Prepared = Awaited<ReturnType<typeof prepare>>;
  const entries = new Map<
    string,
    Prepared & {
      size: number;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  let bytes = 0;

  function remove(key: string) {
    const entry = entries.get(key);
    if (!entry) return;
    clearTimeout(entry.timer);
    bytes -= entry.size;
    entries.delete(key);
  }

  function cached(key: string) {
    const entry = entries.get(key);
    if (!entry) return;
    if (entry.expires <= now()) {
      remove(key);
      return;
    }
    entries.delete(key);
    entries.set(key, entry);
    return entry.document;
  }

  function store(key: string, result: Prepared) {
    const { document } = result;
    const time = now();
    const expires = Math.min(result.expires, time + lifetime);
    const size = 2 * (
      key.length + document.html.length + document.url.length +
      (document.title?.length ?? 0) + (document.byline?.length ?? 0) +
      (document.readerImages?.reduce(
        (sum, image) => sum + (image?.length ?? 0) + 8,
        0,
      ) ?? 0)
    );
    if (
      expires <= time || size > limits.capacity || limits.maximumEntries <= 0
    ) return;
    remove(key);
    while (
      bytes + size > limits.capacity || entries.size >= limits.maximumEntries
    ) {
      remove(entries.keys().next().value!);
    }
    const timer = setTimeout(() => remove(key), expires - time);
    timer.unref();
    entries.set(key, { ...result, expires, size, timer });
    bytes += size;
  }

  return {
    async get(
      account: string,
      url: string,
      kind: FeedDocumentKind,
      signal: AbortSignal,
    ) {
      signal.throwIfAborted();
      const key = JSON.stringify([account, url, kind]);
      const hit = cached(key);
      if (hit) return hit;
      const result = await load(url, kind, signal);
      signal.throwIfAborted();
      store(key, result);
      return result.document;
    },
  };
}

export const feedDocumentCache = createFeedDocumentCache();
