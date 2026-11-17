import { error } from "@sveltejs/kit";
import { versionNumber } from "#lib/article-version.ts";
import { publisherChrome } from "#lib/server/original-article.ts";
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

export const GET: RequestHandler = async ({ params, url }) => {
  const id = bookmarkId.safeParse(params.id);
  if (!id.success) error(404, "Original layout unavailable");
  const requested = url.searchParams.get("version");
  const version = versionNumber(requested);
  if (requested !== null && version === null) error(404, "Version not found");
  const html = await findOriginalArticle(id.data, version);
  if (!html) error(404, "Original layout unavailable");

  // Apply the same rules to snapshots captured before chrome was removed.
  const styled = html.replace(
    /<\/head>/i,
    `<style>${publisherChrome}{display:none!important}</style></head>`,
  );
  return new Response(styled, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": snapshotPolicy,
    },
  });
};
