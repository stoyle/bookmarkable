import { error } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { findOriginalArticle } from "#lib/server/bookmarks.ts";
import type { RequestHandler } from "./$types";

const snapshotPolicy = [
  "sandbox allow-popups allow-popups-to-escape-sandbox",
  "default-src 'none'",
  "style-src 'unsafe-inline' https: http:",
  "img-src https: http: data:",
  "font-src https: http: data:",
  "base-uri https: http:",
  "frame-ancestors 'self'",
].join("; ");

export const GET: RequestHandler = async ({ params }) => {
  const id = bookmarkId.safeParse(params.id);
  if (!id.success) error(404, "Original layout unavailable");
  const html = await findOriginalArticle(id.data);
  if (!html) error(404, "Original layout unavailable");

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": snapshotPolicy,
    },
  });
};
