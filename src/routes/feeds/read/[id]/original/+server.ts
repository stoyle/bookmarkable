import { randomBytes } from "node:crypto";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { extractOriginalArticle } from "#lib/server/article.ts";
import { filterDirectSnapshot } from "#lib/server/direct-assets.ts";
import { findFeedItem } from "#lib/server/feeds.ts";
import { proxyOriginalSnapshot } from "#lib/server/proxied-snapshot.ts";
import { fetchPublicPage } from "#lib/server/public-url.ts";
import { publisherDomainPolicy } from "#lib/server/publisher-domains.ts";
import {
  feedReaderAssets,
  preferredTrackerFiltering,
  snapshotAssetPolicy,
} from "#lib/server/reader-assets.ts";
import { attachReaderFrameEscape } from "#lib/server/reader-frame.ts";
import { requestSlots } from "#lib/server/request-slots.ts";
import type { RequestHandler } from "./$types";

const slot = requestSlots(2);

function unavailable(status: number) {
  return new Response(
    '<!doctype html><meta charset="utf-8"><p>Original layout is unavailable. Try Reader view or open the article on the publisher’s site.</p>',
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "sandbox; default-src 'none'; frame-ancestors 'self'",
        "Cache-Control": "private, no-store",
      },
    },
  );
}

export const GET: RequestHandler = async (
  { locals, url, cookies, params, request },
) => {
  const mode = feedReaderAssets(url, cookies);
  const id = bookmarkId.safeParse(params.id);
  const site = request.headers.get("sec-fetch-site");
  if (
    !locals.account || !id.success || mode === "private" ||
    (site && site !== "same-origin" && site !== "none")
  ) return unavailable(404);
  const release = slot(locals.account.id);
  if (!release) return unavailable(429);
  try {
    const item = await findFeedItem(id.data);
    if (!item) return unavailable(404);
    const policy = publisherDomainPolicy(preferredTrackerFiltering(cookies));
    const document = await fetchPublicPage(item.url, request.signal);
    const original = extractOriginalArticle(document);
    if (!original) return unavailable(422);
    const direct = mode === "direct"
      ? filterDirectSnapshot(original, document.url, policy)
      : undefined;
    const html = direct?.html ?? (await proxyOriginalSnapshot(
      original,
      document.url,
      AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
      undefined,
      policy,
    )).html;
    const nonce = randomBytes(18).toString("base64");
    return new Response(attachReaderFrameEscape(html, url.origin, nonce), {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": snapshotAssetPolicy(
          mode,
          nonce,
          direct?.sources,
        ),
      },
    });
  } catch {
    return unavailable(422);
  } finally {
    release();
  }
};
