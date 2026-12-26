import { parseArticle } from "./parse-article.ts";
import { addAbortListener } from "node:events";
import { byteCache } from "./byte-cache.ts";
import type { parseFeed } from "./feed-format.ts";
import { publisherDomainPolicy } from "./publisher-domains.ts";
import {
  cacheControlDirectives,
  publisherCache,
  publisherExpiry,
} from "./publisher-cache.ts";
import { type fetchPublicFeed, PublicDownloadError } from "./public-url.ts";

type Download = typeof fetchPublicFeed;
type Result = {
  response: Pick<
    Awaited<ReturnType<Download>>,
    "url" | "headers" | "notModified"
  >;
  parsed?: ReturnType<typeof parseFeed>;
};

const snapshots = byteCache<Result>({
  maximumEntries: 64,
  capacity: 12 * 1024 * 1024,
});

// Count parsed strings, including expanded relative URLs and duplicate text
// fields. Compressed response length is a poor estimate of retained memory.
function snapshotBytes(parsed: NonNullable<Result["parsed"]>) {
  let units =
    parsed.title.length +
    (parsed.description?.length ?? 0) +
    (parsed.websiteUrl?.length ?? 0) +
    (parsed.iconUrl?.length ?? 0);
  for (const item of parsed.entries) {
    units +=
      item.title.length +
      item.key.length +
      item.url.length +
      item.summary.length +
      item.readerText.length +
      (item.byline?.length ?? 0) +
      (item.discussionUrl?.length ?? 0) +
      (item.thumbnailUrl?.length ?? 0) +
      (item.publishedAt?.length ?? 0);
    for (const topic of item.topics) units += topic.length;
  }
  return units * 2;
}

const pending = new Map<string, Promise<Result>>();

export async function readFeedRefresh(
  url: string,
  validators: Parameters<Download>[1],
  signal: AbortSignal,
  download: Download,
  manual: boolean,
): Promise<Result> {
  signal.throwIfAborted();
  const address = new URL(url);
  const policy = publisherDomainPolicy();
  // Query parameters are commonly used for personalized subscription URLs.
  const share =
    !manual &&
    !address.search &&
    !address.username &&
    !address.password &&
    policy.fetchAllowed &&
    !policy.block(address.hostname, false);
  const fetchAndParse = async (): Promise<Result> => {
    const {
      source,
      url: fetchedUrl,
      headers,
      notModified,
      contentType,
    } = await download(url, validators, signal);
    const response = { url: fetchedUrl, headers, notModified };
    signal.throwIfAborted();
    if (response.notModified) return { response };
    try {
      const parsed = await parseArticle(
        {
          kind: "feed",
          page: { source, url: fetchedUrl, contentType },
        },
        signal,
        true,
      );
      return { response, parsed };
    } catch (cause) {
      signal.throwIfAborted();
      if (
        cause instanceof PublicDownloadError ||
        (cause instanceof Error && cause.name === "TimeoutError")
      )
        throw cause;
      throw new InvalidFeedDocument(
        "The source did not return a readable RSS or Atom feed.",
        { cause },
      );
    }
  };
  if (!share) return await fetchAndParse();

  // A concurrent request may only reuse the response after the publisher's
  // caching headers have been checked. Failures remain local to each request.
  const active = pending.get(url);
  if (active) {
    const aborted = Promise.withResolvers<never>();
    const listener = addAbortListener(signal, () =>
      aborted.reject(signal.reason),
    );
    try {
      await Promise.race([active.catch(() => undefined), aborted.promise]);
    } finally {
      listener[Symbol.dispose]();
    }
    signal.throwIfAborted();
  }
  const cached = snapshots.get(url);
  if (cached) return cached;
  if (active) return await fetchAndParse();

  const work = fetchAndParse();
  pending.set(url, work);
  try {
    const result = await work;
    const { response } = result;
    const { headers } = response;
    const directives = cacheControlDirectives(headers);
    if (
      result.parsed &&
      response.url === url &&
      !headers["set-cookie"] &&
      (!headers.vary ||
        headers.vary
          .split(",")
          .every((value) =>
            ["accept", "accept-encoding"].includes(value.trim().toLowerCase()),
          )) &&
      (directives.has("public") || directives.has("s-maxage"))
    ) {
      const expires = publisherExpiry(
        publisherCache(headers),
        Date.now() + 15 * 60_000,
      );
      if (expires > Date.now()) {
        snapshots.set(url, result, snapshotBytes(result.parsed), expires);
      }
    }
    return result;
  } finally {
    pending.delete(url);
  }
}

export class InvalidFeedDocument extends Error {}
