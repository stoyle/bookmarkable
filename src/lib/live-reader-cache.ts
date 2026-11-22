export interface LiveArticle {
  html?: string;
  title?: string;
  byline?: string | null;
  restriction?: string;
  publisherRestriction?: string;
  revision?: string;
  cacheUntil?: number;
  error?: string;
}

export function liveReaderCache() {
  const entries = new Map<string, {
    article: LiveArticle;
    timer: ReturnType<typeof setTimeout>;
  }>();
  const remove = (url: string) => {
    const item = entries.get(url);
    if (!item) return;
    clearTimeout(item.timer);
    entries.delete(url);
  };
  const pending = new Map<string, {
    controller: AbortController;
    result: Promise<LiveArticle>;
  }>();
  return {
    load(url: string) {
      const item = entries.get(url);
      if (item && (item.article.cacheUntil ?? 0) > Date.now()) {
        return Promise.resolve(item.article);
      }
      const request = pending.get(url);
      if (request) return request.result;

      const controller = new AbortController();
      const result = fetchLiveArticle(url, controller.signal).then(
        (article) => {
          if (!controller.signal.aborted) {
            const lifetime = Math.min(
              60_000,
              (article.cacheUntil ?? 0) - Date.now(),
            );
            if (
              article.html && article.html.length <= 512 * 1024 && lifetime > 0
            ) {
              remove(url);
              entries.set(url, {
                article,
                timer: setTimeout(() => remove(url), lifetime),
              });
            }
          }
          return article;
        },
      ).finally(() => {
        if (pending.get(url)?.controller === controller) pending.delete(url);
      });
      pending.set(url, { controller, result });
      return result;
    },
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

export function bookmarkLiveEndpoint(href: string | null) {
  return href ? `${href.split("?", 1)[0]}/live` : null;
}

async function fetchLiveArticle(
  url: string,
  signal: AbortSignal,
): Promise<LiveArticle> {
  const response = await fetch(url, { method: "POST", signal });
  return await response.json();
}
