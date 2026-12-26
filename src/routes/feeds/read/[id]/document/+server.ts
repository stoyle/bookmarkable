import { json } from "@sveltejs/kit";
import type { BlockedReaderAsset } from "#lib/reader-asset-notice.ts";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { filterDirectReader } from "#lib/server/direct-assets.ts";
import { feedArticleFailure } from "#lib/server/feed-article.ts";
import { registerFeedImages } from "#lib/server/feed-reader-images.ts";
import { feedDocumentCache } from "#lib/server/feed-document-cache.ts";
import { findFeedItem, markFeedItem } from "#lib/server/feeds.ts";
import { publisherDomainPolicy } from "#lib/server/publisher-domains.ts";
import {
  feedReaderAssets,
  preferredTrackerFiltering,
} from "#lib/server/reader-assets.ts";
import { renderProxiedReader } from "#lib/server/reader-document.ts";
import { requestSlots } from "#lib/server/request-slots.ts";
import type { RequestHandler } from "./$types";

const readingSlot = requestSlots(2);
const headers = { "cache-control": "private, no-store" };

export const POST: RequestHandler = async ({
  locals,
  params,
  request,
  url,
  cookies,
}) => {
  if (!locals.account) return new Response(null, { status: 401 });
  if (request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const id = bookmarkId.safeParse(params.id);
  if (!id.success) return new Response(null, { status: 404 });
  // Older open tabs may still send speculative requests.
  if (url.searchParams.has("warm")) {
    return new Response(null, { status: 204, headers });
  }
  const mark = url.searchParams.get("open") !== "0";
  const layout = url.searchParams.get("layout");
  if (layout === "feed" || layout === "original") {
    const item = mark
      ? await markFeedItem(id.data, true)
      : await findFeedItem(id.data);
    if (!item) return new Response(null, { status: 404, headers });
    return json({ read: mark }, { headers });
  }

  const account = locals.account.id;
  const mode = feedReaderAssets(url, cookies);
  const kind = mode === "private" ? "private" : "reader";
  const release = readingSlot(account);
  if (!release) {
    return json(
      { error: "Reader is busy. Try again shortly." },
      {
        status: 429,
        headers,
      },
    );
  }
  try {
    const item = mark
      ? await markFeedItem(id.data, true)
      : await findFeedItem(id.data);
    if (!item) return new Response(null, { status: 404, headers });
    try {
      const {
        html,
        title,
        byline,
        language,
        readerImages,
        archiveRestriction,
        url: source,
      } = await feedDocumentCache.get(account, item.url, kind, request.signal);
      const policy = publisherDomainPolicy(preferredTrackerFiltering(cookies));
      let rendered: { html: string; blocked: BlockedReaderAsset[] } = {
        html,
        blocked: [],
      };
      if (mode === "direct") {
        rendered = filterDirectReader(html, source, policy);
      } else if (mode === "proxied" && readerImages?.length) {
        const token = registerFeedImages(account, id.data, readerImages);
        rendered = renderProxiedReader(
          html,
          (index) => `/feeds/read/${id.data}/image/${index}?token=${token}`,
          source,
          policy,
        );
      }
      return json(
        {
          ...rendered,
          title,
          byline,
          language,
          archiveRestriction,
          read: mark,
        },
        { headers },
      );
    } catch (error) {
      return json(
        {
          ...feedArticleFailure(
            error,
            "Reader couldn’t load this article. You can still open it on the publisher’s site.",
          ),
          read: mark,
        },
        { status: 422, headers },
      );
    }
  } finally {
    release();
  }
};
