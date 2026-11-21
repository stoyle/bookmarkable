import { json } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { extractArticle } from "#lib/server/article.ts";
import { markFeedItem } from "#lib/server/feeds.ts";
import { fetchPublicPage } from "#lib/server/public-url.ts";
import { requestSlots } from "#lib/server/request-slots.ts";
import type { RequestHandler } from "./$types";

const readingSlot = requestSlots(2);
const headers = { "cache-control": "private, no-store" };

export const POST: RequestHandler = async (
  { locals, params, request, url },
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
    const item = await markFeedItem(id.data, true);
    if (!item) return new Response(null, { status: 404, headers });
    try {
      const source = await fetchPublicPage(item.url, request.signal);
      const { html, title, byline } = extractArticle(source, {
        temporary: true,
      });
      return json({ html, title, byline, read: true }, { headers });
    } catch {
      return json({
        error:
          "Reader couldn’t load this article. You can still open it on the publisher’s site.",
        read: true,
      }, { status: 422, headers });
    }
  } finally {
    release();
  }
};
