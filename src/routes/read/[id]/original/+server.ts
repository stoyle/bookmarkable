import { createHash, randomBytes } from "node:crypto";
import { error } from "@sveltejs/kit";
import { versionNumber } from "#lib/article-version.ts";
import { styleOriginalSnapshot } from "#lib/server/original-article.ts";
import { attachReaderFrameTracking } from "#lib/server/reader-frame.ts";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { findBookmark, findOriginalArticle } from "#lib/server/bookmarks.ts";
import { proxyOriginalSnapshot } from "#lib/server/proxied-snapshot.ts";
import {
  preferredReaderAssets,
  snapshotAssetPolicy,
} from "#lib/server/reader-assets.ts";
import type { RequestHandler } from "./$types";

let activeBundles = 0;
const bundles = new Map<string, { html: string; expires: number }>();

async function readBundle(
  html: string,
  source: string,
  requestSignal: AbortSignal,
) {
  const key = createHash("sha256").update(source).update("\0").update(html)
    .digest("hex");
  const cached = bundles.get(key);
  if (cached && cached.expires > Date.now()) return cached.html;
  bundles.delete(key);
  if (activeBundles >= 3) {
    return proxyOriginalSnapshot(html, source, AbortSignal.abort());
  }
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(8000)]);
  activeBundles++;
  try {
    const snapshot = await proxyOriginalSnapshot(html, source, signal);
    if (!requestSignal.aborted) {
      if (bundles.size >= 4) {
        const oldest = bundles.keys().next().value;
        if (oldest !== undefined) bundles.delete(oldest);
      }
      bundles.set(key, {
        html: snapshot,
        expires: Date.now() + (signal.aborted ? 30_000 : 120_000),
      });
    }
    return snapshot;
  } finally {
    activeBundles--;
  }
}

export const GET: RequestHandler = async (
  { params, url, cookies, request },
) => {
  const id = bookmarkId.safeParse(params.id);
  const mode = preferredReaderAssets(cookies);
  if (!id.success || mode === "private") {
    error(404, "Original layout unavailable");
  }
  const requested = url.searchParams.get("version");
  const version = versionNumber(requested);
  if (requested !== null && version === null) error(404, "Version not found");
  const html = await findOriginalArticle(id.data, version);
  if (!html) error(404, "Original layout unavailable");

  let snapshot;
  if (mode === "direct") {
    snapshot = styleOriginalSnapshot(html);
  } else {
    const bookmark = await findBookmark(id.data);
    if (!bookmark) error(404, "Original layout unavailable");
    snapshot = await readBundle(html, bookmark.url, request.signal);
  }
  const nonce = randomBytes(18).toString("base64");
  return new Response(
    attachReaderFrameTracking(snapshot, url.origin, nonce),
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": snapshotAssetPolicy(mode, nonce),
      },
    },
  );
};
