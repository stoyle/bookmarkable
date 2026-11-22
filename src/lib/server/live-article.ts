import { json, type RequestEvent } from "@sveltejs/kit";
import { bookmarkId } from "../bookmark-input.ts";
import { extractLiveArticle } from "./article.ts";
import { feedArticleFailure } from "./feed-article.ts";
import { fetchLivePublicPage } from "./public-url.ts";
import { requestSlots } from "./request-slots.ts";

const slot = requestSlots(2);
const headers = { "cache-control": "private, no-store" };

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
      const page = await fetchLivePublicPage(source, request.signal);
      request.signal.throwIfAborted();
      return json(extractLiveArticle(page), { headers });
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
