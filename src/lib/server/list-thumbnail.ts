import { bookmarkId } from "#lib/bookmark-input.ts";
import {
  preferredReaderAssets,
  preferredTrackerFiltering,
} from "#lib/server/reader-assets.ts";
import { publisherDomainPolicy } from "#lib/server/publisher-domains.ts";
import { readCachedRaster } from "#lib/server/reader-images.ts";
import { publisherRasterResponse } from "#lib/server/publisher-cache.ts";
import type { RequestEvent } from "@sveltejs/kit";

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
          await readCachedRaster(
            url,
            publisherDomainPolicy(preferredTrackerFiltering(cookies)),
          ),
        );
      } catch {
        // A failed source uses the list thumbnail placeholder.
      }
    }
    return new Response(null, { status: 404 });
  };
}
