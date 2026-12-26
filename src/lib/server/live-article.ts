import { createHash } from "node:crypto";
import { json, type RequestEvent } from "@sveltejs/kit";
import { bookmarkId } from "../bookmark-input.ts";
import { privateReaderHtml, TextArticleError } from "./article.ts";
import { PdfArticleError } from "./pdf-article.ts";
import { rememberLiveArticleSource } from "./live-article-source.ts";
import { parseArticle } from "./parse-article.ts";
import type { ReaderAssets } from "../reader-assets.ts";
import type { BlockedReaderAsset } from "../reader-asset-notice.ts";
import { filterDirectReader } from "./direct-assets.ts";
import { registerFeedImages } from "./feed-reader-images.ts";
import { publisherDomainPolicy } from "./publisher-domains.ts";
import { renderProxiedReader } from "./reader-document.ts";
import { preferredTrackerFiltering } from "./reader-assets.ts";
import { feedArticleFailure } from "./feed-article.ts";
import {
  fetchPublicReadingCopy,
  isPdfContentType,
  textArticleFormat,
} from "./public-url.ts";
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
  prefetch = false,
  account?: string,
) {
  const policyKey = publisherDomainPolicy().key;
  const page = await fetchPublicReadingCopy(source, "live", signal);
  signal.throwIfAborted();
  const isPdf = isPdfContentType(page.contentType);
  const article = await parseArticle(
    {
      kind: "live",
      page: {
        source: page.source,
        url: page.url,
        contentType: page.contentType,
      },
      includeImages,
    },
    isPdf ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : signal,
    prefetch,
  );
  const restriction =
    page.archiveRestriction ??
    ("archiveRestriction" in article ? article.archiveRestriction : undefined);
  signal.throwIfAborted();
  if (account) {
    rememberLiveArticleSource(
      account,
      source,
      policyKey,
      page,
      restriction,
      true,
    );
  }
  const now = Date.now();
  const cache = publisherCache(page.headers, now, "private");
  const cacheUntil =
    restriction || cache.noStore
      ? 0
      : Math.min(cache.freshUntil ?? Infinity, now + liveArticleCacheMs);

  return {
    title: article.title,
    pageTitle: "pageTitle" in article ? article.pageTitle : undefined,
    byline: article.byline,
    language: "language" in article ? article.language : undefined,
    pdf: isPdf || undefined,
    hasOriginalLayout: textArticleFormat(page.contentType) ? false : undefined,
    html: article.html,
    restriction,
    cacheUntil,
    readerImages: article.readerImages,
    source: page.url,
    revision: restriction
      ? undefined
      : createHash("sha256")
          .update(
            article.readerImages.length
              ? privateReaderHtml(article.html)
              : article.html,
          )
          .digest("hex"),
  };
}

type LiveArticleRequest = Pick<RequestEvent, "params" | "request" | "url"> & {
  locals: { account?: { id: string } };
  cookies: Pick<RequestEvent["cookies"], "get">;
};

export function liveArticleHandler(
  findLink: (
    id: string,
  ) => Promise<
    { url: string; saveTitle?: (title: string) => Promise<void> } | undefined
  >,
  assets?: (cookies: LiveArticleRequest["cookies"]) => ReaderAssets,
) {
  return async ({
    params,
    locals,
    request,
    url,
    cookies,
  }: LiveArticleRequest) => {
    const account = locals.account;
    if (!account) return new Response(null, { status: 401, headers });
    if (request.headers.get("origin") !== url.origin) {
      return new Response(null, { status: 403, headers });
    }
    const id = bookmarkId.safeParse(params.id);
    if (!id.success) return new Response(null, { status: 404, headers });
    const prefetch = request.headers.get("x-bookmarkable-prefetch") === "1";
    const acquire = prefetch ? prefetchSlot : slot;
    const release = acquire(account.id);
    if (!release) {
      return json(
        { error: "The live reader is busy. Try again shortly." },
        {
          status: 429,
          headers,
        },
      );
    }
    try {
      const link = await findLink(id.data);
      if (!link) return new Response(null, { status: 404, headers });
      const mode = assets?.(cookies) ?? "private";
      const {
        readerImages,
        pageTitle,
        source: publisherUrl,
        ...article
      } = await readLiveArticle(
        link.url,
        request.signal,
        mode !== "private",
        prefetch,
        account.id,
      );
      if (!prefetch && pageTitle) await link.saveTitle?.(pageTitle);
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
      if (error instanceof TextArticleError) {
        return json(
          { error: error.message, hasOriginalLayout: false },
          {
            status: 422,
            headers,
          },
        );
      }
      if (error instanceof PdfArticleError) {
        return json(
          { error: error.message, pdf: true },
          {
            status: 422,
            headers,
          },
        );
      }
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
