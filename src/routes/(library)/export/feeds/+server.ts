import { exportFeedOpml } from "#lib/server/feed-opml-export.ts";
import type { RequestHandler } from "./$types";

const download: RequestHandler = async ({ request, locals }) => {
  if (!locals.account) return new Response(null, { status: 401 });
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return new Response(null, { status: 403 });
  }
  const day = new Date().toISOString().slice(0, 10);
  return new Response(
    request.method === "HEAD" ? null : await exportFeedOpml(),
    {
      headers: {
        "Content-Type": "text/x-opml; charset=utf-8",
        "Content-Disposition":
          `attachment; filename="bookmarkable-feeds-${day}.opml"`,
        "Cache-Control": "private, no-store",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    },
  );
};

export const GET = download;
export const HEAD = download;
