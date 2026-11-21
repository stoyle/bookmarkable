import { json } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { extractArticle } from "#lib/server/article.ts";
import { filterDirectReader } from "#lib/server/direct-assets.ts";
import { feedArticleFailure } from "#lib/server/feed-article.ts";
import { registerFeedImages } from "#lib/server/feed-reader-images.ts";
import { findFeedItem, markFeedItem } from "#lib/server/feeds.ts";
import { fetchPublicPage } from "#lib/server/public-url.ts";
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

export const POST: RequestHandler = async (
  { locals, params, request, url, cookies },
) => {
  if (!locals.account) return new Response(null, { status: 401 });
  if (request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const id = bookmarkId.safeParse(params.id);
  if (!id.success) return new Response(null, { status: 404 });
  const release = readingSlot(locals.account.id);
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
    if (url.searchParams.get("layout") === "original") {
      return json({ read: mark }, { headers });
    }
    try {
      const source = await fetchPublicPage(item.url, request.signal);
      const mode = feedReaderAssets(url, cookies);
      const { html, title, byline, readerImages } = extractArticle(source, {
        temporary: true,
        includeImages: mode !== "private",
      });
      const policy = publisherDomainPolicy(preferredTrackerFiltering(cookies));
      let rendered = { html, notice: "" };
      if (mode === "direct") {
        rendered = filterDirectReader(html, source.url, policy);
      } else if (mode === "proxied" && readerImages.length) {
        const token = registerFeedImages(
          locals.account.id,
          id.data,
          readerImages,
        );
        rendered = renderProxiedReader(
          html,
          (index) => `/feeds/read/${id.data}/image/${index}?token=${token}`,
          source.url,
          policy,
        );
      }
      return json({ ...rendered, title, byline, read: mark }, { headers });
    } catch (error) {
      return json({
        error: feedArticleFailure(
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
