import { createHash } from "node:crypto";
import { json, type RequestEvent } from "@sveltejs/kit";
import { bookmarkId } from "../bookmark-input.ts";
import { extractLiveArticle } from "./article.ts";
import { feedArticleFailure } from "./feed-article.ts";
import { fetchLivePublicPage } from "./public-url.ts";
import { publisherCache } from "./publisher-cache.ts";
import { requestSlots } from "./request-slots.ts";

const slot = requestSlots(8, 2);
const headers = { "cache-control": "private, no-store" };

export async function readLiveArticle(source: string, signal: AbortSignal) {
  const page = await fetchLivePublicPage(source, signal);
  signal.throwIfAborted();
  const article = extractLiveArticle(page);
  const restriction = page.archiveRestriction ?? article.archiveRestriction;
  const cache = publisherCache(page.headers);
  const cacheUntil = restriction || cache.noStore
    ? 0
    : Math.min(cache.freshUntil ?? Infinity, Date.now() + 60_000);

  return {
    title: article.title,
    byline: article.byline,
    html: article.html,
    restriction,
    cacheUntil,
    revision: restriction
      ? undefined
      : createHash("sha256").update(article.html).digest("hex"),
  };
}

export function liveArticleHandler(
  findUrl: (id: string) => Promise<string | undefined>,
) {
  return async ({ params, locals, request, url }: RequestEvent) => {
    const account = locals.account;
    if (!account) return new Response(null, { status: 401, headers });
    if (request.headers.get("origin") !== url.origin) {
      return new Response(null, { status: 403, headers });
    }
    const id = bookmarkId.safeParse(params.id);
    if (!id.success) return new Response(null, { status: 404, headers });
    const release = slot(account.id);
    if (!release) {
      return json({ error: "The live reader is busy. Try again shortly." }, {
        status: 429,
        headers,
      });
    }
    try {
      const source = await findUrl(id.data);
      if (!source) return new Response(null, { status: 404, headers });
      return json(await readLiveArticle(source, request.signal), { headers });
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
