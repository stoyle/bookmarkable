import { byteCache } from "./byte-cache.ts";
import { rememberLiveArticleSource } from "./live-article-source.ts";
import { publisherDomainPolicy } from "./publisher-domains.ts";
import { parseArticle } from "./parse-article.ts";
import { fetchLivePublicPage } from "./public-url.ts";
import { publisherCache, publisherExpiry } from "./publisher-cache.ts";

export type FeedDocumentKind = "original" | "reader" | "private";
const lifetime = 5 * 60_000;
const capacity = 10 * 1024 * 1024;
const maximumEntries = 24;

type FeedDocument = {
  html: string;
  url: string;
  title?: string;
  pageTitle?: string;
  byline?: string | null;
  language?: string;
  readerImages?: (string | null)[];
  archiveRestriction?: string;
};

async function prepare(
  url: string,
  kind: FeedDocumentKind,
  signal?: AbortSignal,
  account?: string,
): Promise<{ document: FeedDocument; expires: number }> {
  const policyKey = publisherDomainPolicy().key;
  const source = await fetchLivePublicPage(
    url,
    signal,
    kind === "original" ? "html" : "text",
  );
  const expires = publisherExpiry(
    publisherCache(source.headers),
    Date.now() + lifetime,
  );
  signal?.throwIfAborted();
  const page = {
    source: source.source,
    url: source.url,
    contentType: source.contentType,
  };
  const article =
    kind === "original"
      ? await parseArticle({ kind: "original", page }, signal)
      : await parseArticle(
          {
            kind: "live",
            page,
            includeImages: kind === "reader",
          },
          signal,
        );
  if (!article.html) throw new Error("No original layout was found.");
  const archiveRestriction =
    source.archiveRestriction ??
    ("archiveRestriction" in article ? article.archiveRestriction : undefined);
  signal?.throwIfAborted();
  if (account) {
    rememberLiveArticleSource(
      account,
      url,
      policyKey,
      source,
      archiveRestriction,
    );
  }
  return {
    document: {
      ...article,
      html: article.html,
      url: source.url,
      archiveRestriction,
    },
    expires: archiveRestriction ? 0 : expires,
  };
}

export function createFeedDocumentCache(
  load = prepare,
  limits = { capacity, maximumEntries },
  now = Date.now,
) {
  const entries = byteCache<FeedDocument>(limits, now);

  function store(key: string, result: Awaited<ReturnType<typeof prepare>>) {
    const { document } = result;
    const size =
      2 *
      (document.html.length +
        document.url.length +
        (document.title?.length ?? 0) +
        (document.byline?.length ?? 0) +
        (document.language?.length ?? 0) +
        (document.readerImages?.reduce(
          (sum, image) => sum + (image?.length ?? 0) + 8,
          0,
        ) ?? 0));
    entries.set(
      key,
      document,
      size,
      Math.min(result.expires, now() + lifetime),
    );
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
      const hit = entries.get(key);
      if (hit) return hit;
      const result = await load(url, kind, signal, account);
      signal.throwIfAborted();
      store(key, result);
      return result.document;
    },
  };
}

export const feedDocumentCache = createFeedDocumentCache();
