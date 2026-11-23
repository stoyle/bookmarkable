import { json } from "@sveltejs/kit";
import { feedRefreshSlot, refreshDueFeeds } from "#lib/server/feeds.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ locals, request, url }) => {
  if (!locals.account) return new Response(null, { status: 401 });
  if (request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const release = feedRefreshSlot(locals.account.id);
  if (!release) return new Response(null, { status: 429 });
  try {
    return json(
      await refreshDueFeeds(AbortSignal.any([
        request.signal,
        AbortSignal.timeout(40_000),
      ])),
    );
  } finally {
    release();
  }
};
