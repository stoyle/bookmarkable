import { bookmarkId } from "#lib/bookmark-input.ts";
import {
  preferredReaderAssets,
  preferredTrackerFiltering,
} from "#lib/server/reader-assets.ts";
import {
  type PublisherDomainPolicy,
  publisherDomainPolicy,
} from "#lib/server/publisher-domains.ts";
import { cachedPublicRaster } from "#lib/server/public-url.ts";
import { publisherRasterResponse } from "#lib/server/publisher-cache.ts";
import type { RequestEvent } from "@sveltejs/kit";

export function listThumbnailLoader(download = cachedPublicRaster) {
  const queue: (() => void)[] = [];
  let active = 0;

  function startNext() {
    while (active < 4 && queue.length) queue.shift()?.();
  }

  return (url: string, policy: PublisherDomainPolicy, signal: AbortSignal) => {
    signal.throwIfAborted();
    if (queue.length >= 60) {
      return Promise.reject(new Error("Thumbnail downloads are busy."));
    }
    return new Promise<Awaited<ReturnType<typeof download>>>(
      (resolve, reject) => {
        function cancel() {
          const index = queue.indexOf(start);
          if (index !== -1) queue.splice(index, 1);
          reject(signal.reason);
        }

        function start() {
          signal.removeEventListener("abort", cancel);
          active++;
          void download(url, 1024 * 1024, signal, policy)
            .then(resolve, reject)
            .finally(() => {
              active--;
              startNext();
            });
        }

        signal.addEventListener("abort", cancel, { once: true });
        queue.push(start);
        startNext();
      },
    );
  };
}

const loadThumbnail = listThumbnailLoader();

export function listThumbnail(findUrl: (id: string) => Promise<string | null>) {
  return async ({ params, request, cookies }: RequestEvent) => {
    const site = request.headers.get("sec-fetch-site");
    if (
      preferredReaderAssets(cookies) === "private" ||
      (site && site !== "same-origin" && site !== "none")
    ) {
      return new Response(null, { status: 404 });
    }
    const id = bookmarkId.safeParse(params.id);
    if (!id.success) return new Response(null, { status: 404 });
    const url = await findUrl(id.data);
    if (url) {
      try {
        return publisherRasterResponse(
          request,
          await loadThumbnail(
            url,
            publisherDomainPolicy(preferredTrackerFiltering(cookies)),
            request.signal,
          ),
        );
      } catch {
        // A known item with an unavailable image uses the local placeholder.
        return new Response(null, { status: 204 });
      }
    }
    return new Response(null, { status: 404 });
  };
}
