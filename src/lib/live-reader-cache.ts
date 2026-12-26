import type { BlockedReaderAsset } from "./reader-asset-notice.ts";

export const liveArticleCacheMs = 5 * 60_000;

export interface LiveArticle {
  html?: string;
  title?: string;
  byline?: string | null;
  language?: string;
  pdf?: boolean;
  hasOriginalLayout?: boolean;
  blocked?: BlockedReaderAsset[];
  restriction?: string;
  publisherRestriction?: string;
  revision?: string;
  cacheUntil?: number;
  error?: string;
}

export function liveReaderCache() {
  const entries = new Map<
    string,
    {
      article: LiveArticle;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  const pending = new Map<
    string,
    {
      controller: AbortController;
      result: Promise<LiveArticle>;
      speculative: boolean;
    }
  >();

  function remove(url: string) {
    const item = entries.get(url);
    if (!item) return;
    clearTimeout(item.timer);
    entries.delete(url);
  }

  function load(url: string, speculative: boolean): Promise<LiveArticle> {
    const item = entries.get(url);
    if (item && (item.article.cacheUntil ?? 0) > Date.now()) {
      return Promise.resolve(item.article);
    }
    const request = pending.get(url);
    if (request) {
      if (speculative || !request.speculative) return request.result;
      return request.result.catch((error) => {
        if (request.controller.signal.aborted) throw error;
        return load(url, false);
      });
    }

    const controller = new AbortController();
    const result = fetchLiveArticle(url, controller.signal, speculative)
      .then((article) => {
        const lifetime = Math.min(
          liveArticleCacheMs,
          (article.cacheUntil ?? 0) - Date.now(),
        );
        if (
          !controller.signal.aborted &&
          article.html &&
          article.html.length <= 512 * 1024 &&
          lifetime > 0
        ) {
          remove(url);
          entries.set(url, {
            article,
            timer: setTimeout(() => remove(url), lifetime),
          });
        }
        return article;
      })
      .finally(() => {
        if (pending.get(url)?.controller === controller) pending.delete(url);
      });
    pending.set(url, { controller, result, speculative });
    return result;
  }

  return {
    load: (url: string) => load(url, false),
    warm: (url: string) => load(url, true),
    retain(urls: (string | null)[]) {
      for (const url of entries.keys()) {
        if (!urls.includes(url)) remove(url);
      }
      for (const [url, { controller }] of pending) {
        if (urls.includes(url)) continue;
        pending.delete(url);
        controller.abort();
      }
    },
  };
}

async function fetchLiveArticle(
  url: string,
  signal: AbortSignal,
  speculative: boolean,
): Promise<LiveArticle> {
  const response = await fetch(url, {
    method: "POST",
    signal,
    headers: speculative ? { "x-bookmarkable-prefetch": "1" } : undefined,
  });
  if (speculative && (response.status === 429 || response.status >= 500)) {
    throw new Error("Live prefetch unavailable.");
  }
  return await response.json();
}
