import { discoverFeedLinks, parseFeed } from "./feed-format.ts";
import type { NewFeedSubscription } from "./feed-subscriptions.ts";
import { fetchPublicFeed, PublicDownloadError } from "./public-url.ts";
import { requestSlots } from "./request-slots.ts";

export const feedValidationSlot = requestSlots(2);

const invalidFeed = "The source did not return a readable RSS or Atom feed.";

type FeedValidation =
  | { feeds: NewFeedSubscription[]; error?: never }
  | { feeds?: never; error: string };

export async function verifyFeedForAccount(
  account: string,
  url: string,
  signal: AbortSignal,
  discover: boolean,
): Promise<FeedValidation | { busy: true }> {
  const release = feedValidationSlot(account);
  if (!release) return { busy: true };
  try {
    return await validateFeed(
      url,
      AbortSignal.any([signal, AbortSignal.timeout(16_000)]),
      discover,
    );
  } finally {
    release();
  }
}

export async function validateFeed(
  url: string,
  signal: AbortSignal,
  discover: boolean,
  download = fetchPublicFeed,
): Promise<FeedValidation> {
  const visited = new Set<string>();
  let attempts = 0;
  async function inspect(
    target: string,
    title: string,
    depth: number,
  ): Promise<FeedValidation> {
    if (visited.has(target) || attempts >= 8) return { error: invalidFeed };
    if (signal.aborted) return { error: "Feed verification timed out." };
    visited.add(target);
    attempts++;
    let response;
    try {
      response = await download(target, undefined, signal, discover);
    } catch (error) {
      if (
        signal.aborted ||
        (error instanceof Error && error.name === "TimeoutError")
      ) {
        return { error: "Feed verification timed out." };
      }
      if (error instanceof PublicDownloadError) {
        if (
          error.code === "nonpublic_address" ||
          error.code === "unsupported_address"
        ) {
          return { error: "The feed must use a public HTTP or HTTPS address." };
        }
        if (error.code === "unsupported_content") return { error: invalidFeed };
        if (error.code === "content_too_large") {
          return { error: "The source exceeds the feed download limit." };
        }
        if (error.code === "http_404" || error.code === "http_410") {
          return { error: "The feed URL was not found." };
        }
      }
      return { error: "The feed source could not be reached." };
    }

    const type = response.contentType.split(";")[0].trim().toLowerCase();
    const html = type === "text/html" || type === "application/xhtml+xml";
    if (!html) {
      try {
        const parsed = parseFeed(response.source, response.url);
        return { feeds: [{ url: target, title: title || parsed.title }] };
      } catch {
        return { error: invalidFeed };
      }
    }
    if (!discover || depth === 2) return { error: invalidFeed };

    let candidates;
    try {
      candidates = discoverFeedLinks(
        response.source,
        response.url,
        response.contentType,
      );
    } catch {
      return { error: invalidFeed };
    }
    const feeds = new Map<string, NewFeedSubscription>();
    let error = candidates.length
      ? "The page links to feeds, but none could be verified."
      : "No RSS or Atom feed was found on this page.";
    for (const candidate of candidates) {
      const result = await inspect(candidate.url, candidate.title, depth + 1);
      if (result.feeds) {
        for (const feed of result.feeds) feeds.set(feed.url, feed);
      } else if (candidates.length === 1 || signal.aborted) {
        error = result.error;
      }
      if (signal.aborted) break;
    }
    return feeds.size ? { feeds: [...feeds.values()] } : { error };
  }

  return await inspect(url, "", 0);
}

export async function validateOpmlFeeds(
  feeds: NewFeedSubscription[],
  signal: AbortSignal,
  slots: number,
  check = validateFeed,
) {
  const results: Awaited<ReturnType<typeof check>>[] = [];
  let next = 0;
  let found = 0;
  await Promise.all(
    Array.from({ length: Math.min(feeds.length, slots, 4) }, async () => {
      while (next < feeds.length && found < slots && !signal.aborted) {
        const index = next++;
        results[index] = await check(feeds[index].url, signal, false);
        if (results[index].feeds) found++;
      }
    }),
  );
  const verified: NewFeedSubscription[] = [];
  const issues = [];
  for (const [index, feed] of feeds.entries()) {
    const result = results[index];
    if (result?.feeds) {
      const [source] = result.feeds;
      verified.push({
        ...source,
        title: feed.title || source.title,
        ...(feed.folder ? { folder: feed.folder } : {}),
      });
    } else if (result) {
      issues.push({ ...feed, error: result.error });
    }
  }
  return { verified, issues, unchecked: feeds.length - next };
}
