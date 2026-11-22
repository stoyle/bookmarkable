import { json } from "@sveltejs/kit";
import type { BlockedReaderAsset } from "#lib/reader-asset-notice.ts";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { filterDirectReader } from "#lib/server/direct-assets.ts";
import { feedArticleFailure } from "#lib/server/feed-article.ts";
import { registerFeedImages } from "#lib/server/feed-reader-images.ts";
import { feedDocumentCache } from "#lib/server/feed-document-cache.ts";
import {
  feedItemSources,
  findFeedItem,
  markFeedItem,
} from "#lib/server/feeds.ts";
import { publisherDomainPolicy } from "#lib/server/publisher-domains.ts";
import {
  feedReaderAssets,
  preferredTrackerFiltering,
} from "#lib/server/reader-assets.ts";
import { renderProxiedReader } from "#lib/server/reader-document.ts";
import { requestSlots } from "#lib/server/request-slots.ts";
import type { RequestHandler } from "./$types";

const readingSlot = requestSlots(2);
const warmingSlot = requestSlots(1);
const headers = { "cache-control": "private, no-store" };

export const POST: RequestHandler = async (
  { locals, params, request, url, cookies },
) => {
  if (!locals.account) return new Response(null, { status: 401 });
  if (request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const id = bookmarkId.safeParse(params.id);
  if (!id.success) return new Response(null, { status: 404 });
  const account = locals.account.id;
  const mode = feedReaderAssets(url, cookies);
  const layout =
    mode !== "private" && url.searchParams.get("layout") === "original"
      ? "original"
      : "reader";
  const kind = mode === "private" ? "private" : layout;
  const warm = [...new Set(url.searchParams.getAll("warm"))];
  if (warm.length) {
    if (
      warm.length > 2 || warm.some((id) => !bookmarkId.safeParse(id).success)
    ) {
      return new Response(null, { status: 400, headers });
    }
    const release = warmingSlot(account);
    if (!release) return new Response(null, { status: 429, headers });
    try {
      const sources = await feedItemSources(warm);
      for (const item of warm) {
        if (request.signal.aborted) break;
        const source = sources.get(item);
        if (source) {
          await feedDocumentCache.warm(account, source, kind).catch(() => {}); // A speculative failure must not prevent a later retry.
        }
      }
      return new Response(null, { status: 204, headers });
    } finally {
      release();
    }
  }

  const release = readingSlot(account);
  if (!release) {
    return json({ error: "Reader is busy. Try again shortly." }, {
      status: 429,
      headers,
    });
  }
  try {
    const mark = url.searchParams.get("open") !== "0";
    const item = mark
      ? await markFeedItem(id.data, true)
      : await findFeedItem(id.data);
    if (!item) return new Response(null, { status: 404, headers });
    if (layout === "original") {
      return json({ read: mark }, { headers });
    }
    try {
      const { html, title, byline, readerImages, url: source } =
        await feedDocumentCache.get(
          account,
          item.url,
          kind,
          request.signal,
        );
      const policy = publisherDomainPolicy(preferredTrackerFiltering(cookies));
      let rendered: { html: string; blocked: BlockedReaderAsset[] } = {
        html,
        blocked: [],
      };
      if (mode === "direct") {
        rendered = filterDirectReader(html, source, policy);
      } else if (mode === "proxied" && readerImages?.length) {
        const token = registerFeedImages(
          account,
          id.data,
          readerImages,
        );
        rendered = renderProxiedReader(
          html,
          (index) => `/feeds/read/${id.data}/image/${index}?token=${token}`,
          source,
          policy,
        );
      }
      return json({ ...rendered, title, byline, read: mark }, { headers });
    } catch (error) {
      return json({
        ...feedArticleFailure(
          error,
          "Reader couldn’t load this article. You can still open it on the publisher’s site.",
        ),
        read: mark,
      }, { status: 422, headers });
    }
  } finally {
    release();
  }
};
