import { setTimeout } from "node:timers";
import { publisherCache } from "./publisher-cache.ts";
import type { fetchPublicReadingCopy } from "./public-url.ts";

type Source = Awaited<ReturnType<typeof fetchPublicReadingCopy>>;
const lifetime = 5 * 60_000;
const byteLimit = 8 * 1024 * 1024;
const entryLimit = 16;

type Entry = {
  page: Source;
  expires: number;
  timer: ReturnType<typeof setTimeout>;
};
const sources = new Map<string, Entry>();
let bytes = 0;

function remove(key: string) {
  const entry = sources.get(key);
  if (!entry) return;
  clearTimeout(entry.timer);
  bytes -= entry.page.source.byteLength;
  sources.delete(key);
}

export function rememberLiveArticleSource(
  account: string,
  url: string,
  policyKey: string,
  page: Source,
  archiveRestriction?: string,
  sameAccept = false,
) {
  const key = JSON.stringify([account, url, policyKey]);
  remove(key);
  // Live and capture send the same publisher headers, except that feed and
  // Original downloads can advertise a narrower set of formats in Accept.
  const vary = page.headers.vary?.toLowerCase().split(",").map((name) =>
    name.trim()
  );
  if (
    archiveRestriction || page.archiveRestriction ||
    page.headers["set-cookie"] ||
    vary?.includes("*") || (!sameAccept && vary?.includes("accept")) ||
    page.source.byteLength > byteLimit
  ) return;
  const now = Date.now();
  const cache = publisherCache(page.headers, now);
  const expires = Math.min(cache.freshUntil ?? Infinity, now + lifetime);
  if (!cache.shared || expires <= now) return;

  for (const oldest of sources.keys()) {
    if (
      sources.size < entryLimit && bytes + page.source.byteLength <= byteLimit
    ) break;
    remove(oldest);
  }
  const timer = setTimeout(() => remove(key), expires - now);
  timer.unref();
  sources.set(key, { page, expires, timer });
  bytes += page.source.byteLength;
}

export function cachedLiveArticleSource(
  account: string,
  url: string,
  policyKey: string,
) {
  const key = JSON.stringify([account, url, policyKey]);
  const entry = sources.get(key);
  if (!entry) return;
  if (entry.expires <= Date.now()) {
    remove(key);
    return;
  }
  return entry.page;
}
