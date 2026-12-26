import { byteCache } from "./byte-cache.ts";
import { publisherCache, publisherExpiry } from "./publisher-cache.ts";
import type { fetchPublicReadingCopy } from "./public-url.ts";

type Source = Awaited<ReturnType<typeof fetchPublicReadingCopy>>;
const lifetime = 5 * 60_000;
const sources = byteCache<Source>({
  capacity: 8 * 1024 * 1024,
  maximumEntries: 16,
});

export function rememberLiveArticleSource(
  account: string,
  url: string,
  policyKey: string,
  page: Source,
  archiveRestriction?: string,
  sameAccept = false,
) {
  const key = JSON.stringify([account, url, policyKey]);
  sources.remove(key);
  // Live and capture send the same publisher headers, except that feed and
  // Original downloads can advertise a narrower set of formats in Accept.
  const vary = page.headers.vary
    ?.toLowerCase()
    .split(",")
    .map((name) => name.trim());
  if (
    archiveRestriction ||
    page.archiveRestriction ||
    page.headers["set-cookie"] ||
    vary?.includes("*") ||
    (!sameAccept && vary?.includes("accept"))
  )
    return;
  const now = Date.now();
  const expires = publisherExpiry(
    publisherCache(page.headers, now),
    now + lifetime,
  );
  sources.set(key, page, page.source.byteLength, expires);
}

export function cachedLiveArticleSource(
  account: string,
  url: string,
  policyKey: string,
) {
  const key = JSON.stringify([account, url, policyKey]);
  return sources.get(key);
}
