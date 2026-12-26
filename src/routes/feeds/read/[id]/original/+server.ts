import { randomBytes } from "node:crypto";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { feedDocumentCache } from "#lib/server/feed-document-cache.ts";
import { filterDirectSnapshot } from "#lib/server/direct-assets.ts";
import { feedArticleFailure } from "#lib/server/feed-article.ts";
import { findFeedItem } from "#lib/server/feeds.ts";
import { proxyOriginalSnapshot } from "#lib/server/proxied-snapshot.ts";
import { publisherDomainPolicy } from "#lib/server/publisher-domains.ts";
import {
  feedReaderAssets,
  preferredTrackerFiltering,
  snapshotAssetPolicy,
} from "#lib/server/reader-assets.ts";
import { attachFeedFrameShortcuts } from "#lib/server/reader-frame.ts";
import { requestSlots } from "#lib/server/request-slots.ts";
import type { RequestHandler } from "./$types";

const slot = requestSlots(2);

const unavailableMessage =
  "Original layout is unavailable. Try Private mode or open the article on the publisher’s site.";

function unavailable(
  status: number,
  failure: ReturnType<typeof feedArticleFailure> = {
    error: unavailableMessage,
  },
  frame?: { origin: string; itemId: string },
) {
  const nonce = frame ? randomBytes(18).toString("base64") : "";
  const message = failure.error
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;");
  const html = `<!doctype html><html><head><meta charset="utf-8"></head><body><p>${message}</p></body></html>`;
  return new Response(
    frame
      ? attachFeedFrameShortcuts(html, frame.origin, nonce, {
          failure: { ...failure, itemId: frame.itemId },
        })
      : html,
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": frame
          ? snapshotAssetPolicy("proxied", nonce)
          : "sandbox; default-src 'none'; frame-ancestors 'self'",
        "Cache-Control": "private, no-store",
      },
    },
  );
}

export const GET: RequestHandler = async ({
  locals,
  url,
  cookies,
  params,
  request,
}) => {
  const mode = feedReaderAssets(url, cookies);
  const id = bookmarkId.safeParse(params.id);
  const site = request.headers.get("sec-fetch-site");
  if (
    !locals.account ||
    !id.success ||
    mode === "private" ||
    (site && site !== "same-origin" && site !== "none")
  )
    return unavailable(404);
  const frame = { origin: url.origin, itemId: id.data };
  const release = slot(locals.account.id);
  if (!release) return unavailable(429, undefined, frame);
  try {
    const item = await findFeedItem(id.data);
    if (!item) return unavailable(404);
    const policy = publisherDomainPolicy(preferredTrackerFiltering(cookies));
    const document = await feedDocumentCache.get(
      locals.account.id,
      item.url,
      "original",
      request.signal,
    );
    const direct =
      mode === "direct"
        ? filterDirectSnapshot(document.html, document.url, policy)
        : undefined;
    const html =
      direct?.html ??
      (
        await proxyOriginalSnapshot(
          document.html,
          document.url,
          AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
          undefined,
          policy,
        )
      ).html;
    const nonce = randomBytes(18).toString("base64");
    return new Response(
      attachFeedFrameShortcuts(html, url.origin, nonce, {
        archiveRestriction: document.archiveRestriction,
      }),
      {
        headers: {
          "Cache-Control": "private, no-store",
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": snapshotAssetPolicy(
            mode,
            nonce,
            direct?.sources,
          ),
        },
      },
    );
  } catch (error) {
    return unavailable(
      422,
      feedArticleFailure(error, unavailableMessage),
      frame,
    );
  } finally {
    release();
  }
};
