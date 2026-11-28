import { addAbortListener } from "node:events";
import { parseFeed } from "./feed-format.ts";
import { publisherDomainPolicy } from "./publisher-domains.ts";
import {
  cacheControlDirectives,
  publisherCache,
  publisherExpiry,
} from "./publisher-cache.ts";
import { fetchPublicFeed } from "./public-url.ts";

type Download = typeof fetchPublicFeed;
type Result = {
  response: Pick<
    Awaited<ReturnType<Download>>,
    "url" | "headers" | "notModified"
  >;
  parsed?: ReturnType<typeof parseFeed>;
};

const snapshots = new Map<string, { result: Result; expires: number }>();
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
  const share = !manual && !address.search && !address.username &&
    !address.password && policy.fetchAllowed &&
    !policy.block(address.hostname, false);
  const fetchAndParse = async (): Promise<Result> => {
    const { source, url: fetchedUrl, headers, notModified } = await download(
      url,
      validators,
      signal,
    );
    const response = { url: fetchedUrl, headers, notModified };
    signal.throwIfAborted();
    if (response.notModified) return { response };
    try {
      return { response, parsed: parseFeed(source, fetchedUrl) };
    } catch (cause) {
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
    const listener = addAbortListener(
      signal,
      () => aborted.reject(signal.reason),
    );
    try {
      await Promise.race([active.catch(() => undefined), aborted.promise]);
    } finally {
      listener[Symbol.dispose]();
    }
    signal.throwIfAborted();
  }
  const cached = snapshots.get(url);
  if (cached && cached.expires > Date.now()) return cached.result;
  snapshots.delete(url);
  if (active) return await fetchAndParse();

  const work = fetchAndParse();
  pending.set(url, work);
  try {
    const result = await work;
    const { response } = result;
    const { headers } = response;
    const directives = cacheControlDirectives(headers);
    if (
      result.parsed && response.url === url && !headers["set-cookie"] &&
      (!headers.vary ||
        headers.vary.split(",").every((value) =>
          ["accept", "accept-encoding"].includes(value.trim().toLowerCase())
        )) &&
      (directives.has("public") || directives.has("s-maxage"))
    ) {
      const expires = publisherExpiry(
        publisherCache(headers),
        Date.now() + 15 * 60_000,
      );
      if (expires > Date.now()) {
        if (snapshots.size >= 64) {
          const oldest = snapshots.keys().next().value;
          if (oldest !== undefined) snapshots.delete(oldest);
        }
        snapshots.set(url, { result, expires });
      }
    }
    return result;
  } finally {
    pending.delete(url);
  }
}

export class InvalidFeedDocument extends Error {}
