import type { BlockedReaderAsset } from "../reader-asset-notice.ts";
import type { ReaderAssets } from "../reader-assets.ts";
import { privateReaderHtml } from "./article.ts";
import { recordBlockedAsset } from "./blocked-reader-assets.ts";
import { filterDirectReader } from "./direct-assets.ts";
import { publisherDomainPolicy } from "./publisher-domains.ts";
import { renderReaderImages } from "./reader-images.ts";

interface DocumentOptions {
  account: string | undefined;
  id: string;
  version: number | null;
  source: string;
  mode: ReaderAssets;
  filterTrackers: boolean;
}

// Bound retained HTML even when someone opens an unusually large capture.
const cacheLimit = 2 * 1024 * 1024; // UTF-16 code units, at most 4 MiB of HTML.
const documents = new Map<string, {
  original: string;
  result: { html: string; blocked: BlockedReaderAsset[] };
  size: number;
}>();
let cachedSize = 0;

export function renderSavedReader(
  html: string,
  { account, id, version, source, mode, filterTrackers }: DocumentOptions,
  policy = publisherDomainPolicy(filterTrackers),
) {
  if (mode !== "private" && !/<img\b/i.test(html)) return { html, blocked: [] };

  const key = JSON.stringify([account, id, version, source, mode, policy.key]);
  const cached = account ? documents.get(key) : undefined;
  if (cached?.original === html) return cached.result;
  if (cached) {
    cachedSize -= cached.size;
    documents.delete(key);
  }

  const result = mode === "private"
    ? { html: privateReaderHtml(html), blocked: [] }
    : mode === "proxied"
    ? renderProxiedReader(
      html,
      (index) => `/read/${id}/image/${index}?version=${version}`,
      source,
      policy,
    )
    : filterDirectReader(html, source, policy);
  const size = html.length + result.html.length;
  if (account && size <= cacheLimit) {
    for (const [oldest, entry] of documents) {
      if (documents.size < 8 && cachedSize + size <= cacheLimit) break;
      documents.delete(oldest);
      cachedSize -= entry.size;
    }
    documents.set(key, { original: html, result, size });
    cachedSize += size;
  }
  return result;
}

export function renderProxiedReader(
  html: string,
  localUrl: (index: number) => string,
  source: string,
  policy: ReturnType<typeof publisherDomainPolicy>,
) {
  const blocked: BlockedReaderAsset[] = [];
  const result = renderReaderImages(
    html,
    localUrl,
    (image) => {
      const url = URL.parse(image, source);
      if (!url) return true;
      const reason = policy.block(url.hostname, true);
      if (!reason) return true;
      recordBlockedAsset(blocked, url.hostname, reason);
      return false;
    },
  );
  return { html: result, blocked };
}
