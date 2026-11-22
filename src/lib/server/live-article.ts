import { createHash } from "node:crypto";
import { json, type RequestEvent } from "@sveltejs/kit";
import { bookmarkId } from "../bookmark-input.ts";
import { extractLiveArticle, privateReaderHtml } from "./article.ts";
import type { ReaderAssets } from "../reader-assets.ts";
import type { BlockedReaderAsset } from "../reader-asset-notice.ts";
import { filterDirectReader } from "./direct-assets.ts";
import { registerFeedImages } from "./feed-reader-images.ts";
import { publisherDomainPolicy } from "./publisher-domains.ts";
import { renderProxiedReader } from "./reader-document.ts";
import { preferredTrackerFiltering } from "./reader-assets.ts";
import { feedArticleFailure } from "./feed-article.ts";
import { fetchLivePublicPage } from "./public-url.ts";
import { publisherCache } from "./publisher-cache.ts";
import { liveArticleCacheMs } from "../live-reader-cache.ts";
import { requestSlots } from "./request-slots.ts";

const slot = requestSlots(8, 2);
const prefetchSlot = requestSlots(6, 2);
const headers = { "cache-control": "private, no-store" };

export async function readLiveArticle(
  source: string,
  signal: AbortSignal,
  includeImages = false,
) {
  const page = await fetchLivePublicPage(source, signal);
  signal.throwIfAborted();
  const article = extractLiveArticle(
    page,
    includeImages && !page.archiveRestriction,
  );
  const restriction = page.archiveRestriction ?? article.archiveRestriction;
  const now = Date.now();
  const cache = publisherCache(page.headers, now, "private");
  const cacheUntil = restriction || cache.noStore
    ? 0
    : Math.min(cache.freshUntil ?? Infinity, now + liveArticleCacheMs);

  return {
    title: article.title,
    byline: article.byline,
    html: article.html,
    restriction,
    cacheUntil,
    readerImages: article.readerImages,
    source: page.url,
    revision: restriction ? undefined : createHash("sha256").update(
      article.readerImages.length
        ? privateReaderHtml(article.html)
        : article.html,
    ).digest("hex"),
  };
}

type LiveArticleRequest = Pick<RequestEvent, "params" | "request" | "url"> & {
  locals: { account?: { id: string } };
  cookies: Pick<RequestEvent["cookies"], "get">;
};

export function liveArticleHandler(
  findUrl: (id: string) => Promise<string | undefined>,
  assets?: (cookies: LiveArticleRequest["cookies"]) => ReaderAssets,
) {
  return async (
    { params, locals, request, url, cookies }: LiveArticleRequest,
  ) => {
    const account = locals.account;
    if (!account) return new Response(null, { status: 401, headers });
    if (request.headers.get("origin") !== url.origin) {
      return new Response(null, { status: 403, headers });
    }
    const id = bookmarkId.safeParse(params.id);
    if (!id.success) return new Response(null, { status: 404, headers });
    const acquire = request.headers.get("x-bookmarkable-prefetch") === "1"
      ? prefetchSlot
      : slot;
    const release = acquire(account.id);
    if (!release) {
      return json({ error: "The live reader is busy. Try again shortly." }, {
        status: 429,
        headers,
      });
    }
    try {
      const source = await findUrl(id.data);
      if (!source) return new Response(null, { status: 404, headers });
      const mode = assets?.(cookies) ?? "private";
      const { readerImages, source: publisherUrl, ...article } =
        await readLiveArticle(
          source,
          request.signal,
          mode !== "private",
        );
      let rendered: { html: string; blocked: BlockedReaderAsset[] } = {
        html: article.html,
        blocked: [],
      };
      if (readerImages.length) {
        const policy = publisherDomainPolicy(
          preferredTrackerFiltering(cookies),
        );
        if (mode === "direct") {
          rendered = filterDirectReader(article.html, publisherUrl, policy);
        } else if (mode === "proxied") {
          const token = registerFeedImages(
            account.id,
            `bookmark:${id.data}`,
            readerImages,
          );
          rendered = renderProxiedReader(
            article.html,
            (index) => `/read/${id.data}/image/${index}?token=${token}`,
            publisherUrl,
            policy,
          );
        }
      }
      return json({ ...article, ...rendered }, { headers });
    } catch (error) {
      return json(
        feedArticleFailure(error, "The live article couldn’t be loaded."),
        {
          status: 422,
          headers,
        },
      );
    } finally {
      release();
    }
  };
}
