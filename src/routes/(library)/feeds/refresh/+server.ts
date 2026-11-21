import { json } from "@sveltejs/kit";
import { refreshDueFeeds } from "#lib/server/feeds.ts";
import { requestSlots } from "#lib/server/request-slots.ts";
import type { RequestHandler } from "./$types";

const refreshSlot = requestSlots(2);

export const POST: RequestHandler = async ({ locals, request, url }) => {
  if (!locals.account) return new Response(null, { status: 401 });
  if (request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const release = refreshSlot(locals.account.id);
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
