import { randomBytes } from "node:crypto";
import { error } from "@sveltejs/kit";
import { versionNumber } from "#lib/article-version.ts";
import { styleOriginalSnapshot } from "#lib/server/original-article.ts";
import { attachReaderFrameTracking } from "#lib/server/reader-frame.ts";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { privateReaderCookie } from "#lib/reader-style.ts";
import { findOriginalArticle } from "#lib/server/bookmarks.ts";
import type { RequestHandler } from "./$types";

const snapshotPolicy = [
  "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox",
  "default-src 'none'",
  "style-src 'unsafe-inline' https: http:",
  "img-src https: http: data:",
  "font-src https: http: data:",
  "base-uri https: http:",
  "frame-ancestors 'self'",
].join("; ");

export const GET: RequestHandler = async ({ params, url, cookies }) => {
  const id = bookmarkId.safeParse(params.id);
  if (!id.success || cookies.get(privateReaderCookie) === "on") {
    error(404, "Original layout unavailable");
  }
  const requested = url.searchParams.get("version");
  const version = versionNumber(requested);
  if (requested !== null && version === null) error(404, "Version not found");
  const html = await findOriginalArticle(id.data, version);
  if (!html) error(404, "Original layout unavailable");

  // Apply the fallbacks at serve time so existing captures benefit as well.
  const nonce = randomBytes(18).toString("base64");
  return new Response(
    attachReaderFrameTracking(styleOriginalSnapshot(html), url.origin, nonce),
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          `${snapshotPolicy}; script-src 'nonce-${nonce}'`,
      },
    },
  );
};
