import { createHash, randomBytes } from "node:crypto";
import { error } from "@sveltejs/kit";
import { versionNumber } from "#lib/article-version.ts";
import { styleOriginalSnapshot } from "#lib/server/original-article.ts";
import {
  type DirectSources,
  filterDirectSnapshot,
} from "#lib/server/direct-assets.ts";
import {
  type PublisherDomainPolicy,
  publisherDomainPolicy,
} from "#lib/server/publisher-domains.ts";
import { attachReaderFrameTracking } from "#lib/server/reader-frame.ts";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { originalDirectParam } from "#lib/reader-assets.ts";
import { findOriginalSnapshot } from "#lib/server/bookmarks.ts";
import { proxyOriginalSnapshot } from "#lib/server/proxied-snapshot.ts";
import { revalidatePrivate } from "#lib/server/publisher-cache.ts";
import {
  preferredReaderAssets,
  preferredTrackerFiltering,
  snapshotAssetPolicy,
  temporaryOriginalToken,
} from "#lib/server/reader-assets.ts";
import type { RequestHandler } from "./$types";

type Snapshot = Awaited<ReturnType<typeof proxyOriginalSnapshot>>;
const bundles = new Map<string, { snapshot: Snapshot; expires: number }>();
const pending = new Map<string, Promise<Snapshot>>();

function readBundle(
  html: string,
  source: string,
  policy: PublisherDomainPolicy,
) {
  const key = createHash("sha256").update(policy.key).update("\0").update(
    source,
  ).update("\0").update(html)
    .digest("hex");
  const cached = bundles.get(key);
  if (cached && cached.expires > Date.now()) return cached.snapshot;
  bundles.delete(key);
  const inProgress = pending.get(key);
  if (inProgress) return inProgress;
  if (pending.size >= 3) {
    return proxyOriginalSnapshot(
      html,
      source,
      AbortSignal.abort(),
      undefined,
      policy,
    );
  }
  const signal = AbortSignal.timeout(8000);
  const work = proxyOriginalSnapshot(html, source, signal, undefined, policy)
    .then((snapshot) => {
      const expires = Math.min(
        snapshot.freshUntil,
        Date.now() + (signal.aborted ? 30_000 : 120_000),
      );
      if (!snapshot.noStore && expires > Date.now()) {
        if (bundles.size >= 4) {
          const oldest = bundles.keys().next().value;
          if (oldest !== undefined) bundles.delete(oldest);
        }
        bundles.set(key, {
          snapshot,
          expires,
        });
      }
      return snapshot;
    }).finally(() => pending.delete(key));
  pending.set(key, work);
  return work;
}

export const GET: RequestHandler = async (
  { params, url, cookies, request },
) => {
  const id = bookmarkId.safeParse(params.id);
  const mode =
    temporaryOriginalToken(cookies, url.searchParams.get(originalDirectParam))
      ? "direct"
      : preferredReaderAssets(cookies);
  if (!id.success || mode === "private") {
    error(404, "Original layout unavailable");
  }
  const requested = url.searchParams.get("version");
  const version = versionNumber(requested);
  if (requested !== null && version === null) error(404, "Version not found");
  const original = await findOriginalSnapshot(id.data, version);
  if (!original) error(404, "Original layout unavailable");

  let snapshot: Snapshot;
  let directSources: DirectSources | undefined;
  const filtering = preferredTrackerFiltering(cookies);
  const policy = publisherDomainPolicy(filtering);
  if (mode === "direct") {
    const filtered = filtering
      ? filterDirectSnapshot(original.html, original.url, policy)
      : undefined;
    directSources = filtered?.sources;
    snapshot = {
      html: filtered?.html ?? styleOriginalSnapshot(original.html),
      missingAssets: false,
      noStore: true,
      freshUntil: 0,
    };
  } else {
    snapshot = await readBundle(original.html, original.url, policy);
  }
  let headers = new Headers({ "Cache-Control": "private, no-store" });
  if (!snapshot.noStore) {
    const bridge = attachReaderFrameTracking(
      "<html><head></head><body></body></html>",
      url.origin,
      "",
      snapshot.missingAssets,
      true,
    );
    const etag = createHash("sha256").update(snapshot.html).update(bridge)
      .digest("hex");
    const result = revalidatePrivate(request, `W/"${etag}"`);
    headers = result.headers;
    // The cached body must keep the CSP nonce it was rendered with.
    if (result.unmodified) return new Response(null, { status: 304, headers });
  }
  const nonce = randomBytes(18).toString("base64");
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set(
    "Content-Security-Policy",
    snapshotAssetPolicy(mode, nonce, directSources),
  );
  return new Response(
    attachReaderFrameTracking(
      snapshot.html,
      url.origin,
      nonce,
      snapshot.missingAssets,
      mode === "proxied",
    ),
    { headers },
  );
};
