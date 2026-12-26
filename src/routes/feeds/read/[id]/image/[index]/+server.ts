import { feedReaderImage } from "#lib/server/feed-reader-images.ts";
import { publisherRasterResponse } from "#lib/server/publisher-cache.ts";
import { publisherDomainPolicy } from "#lib/server/publisher-domains.ts";
import { preferredTrackerFiltering } from "#lib/server/reader-assets.ts";
import { readCachedRaster } from "#lib/server/reader-images.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({
  url,
  params,
  locals,
  request,
  cookies,
}) => {
  const missing = () => new Response(null, { status: 404 });
  const site = request.headers.get("sec-fetch-site");
  const token = url.searchParams.get("token");
  if (
    !locals.account ||
    !token ||
    !/^\d{1,3}$/.test(params.index) ||
    (site && site !== "same-origin" && site !== "none")
  )
    return missing();
  const source = feedReaderImage(
    locals.account.id,
    params.id,
    token,
    Number(params.index),
  );
  if (!source) return missing();
  try {
    const policy = publisherDomainPolicy(preferredTrackerFiltering(cookies));
    return publisherRasterResponse(
      request,
      await readCachedRaster(source, policy),
    );
  } catch {
    return missing();
  }
};
