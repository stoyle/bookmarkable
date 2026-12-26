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
import {
  fillMissingBookmarkTitle,
  findBookmark,
  findOriginalSnapshot,
} from "#lib/server/bookmarks.ts";
import { feedDocumentCache } from "#lib/server/feed-document-cache.ts";
import { requestSlots } from "#lib/server/request-slots.ts";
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
const liveSlots = requestSlots(2);

function readBundle(
  html: string,
  source: string,
  policy: PublisherDomainPolicy,
) {
  const key = createHash("sha256")
    .update(policy.key)
    .update("\0")
    .update(source)
    .update("\0")
    .update(html)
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
    })
    .finally(() => pending.delete(key));
  pending.set(key, work);
  return work;
}

export const GET: RequestHandler = async ({
  params,
  url,
  cookies,
  request,
  locals,
}) => {
  const id = bookmarkId.safeParse(params.id);
  const mode = temporaryOriginalToken(
    cookies,
    url.searchParams.get(originalDirectParam),
  )
    ? "direct"
    : preferredReaderAssets(cookies);
  if (!id.success || mode === "private") {
    error(404, "Original layout unavailable");
  }
  const requested = url.searchParams.get("version");
  const version = versionNumber(requested);
  if (requested !== null && version === null) error(404, "Version not found");
  const saved = await findOriginalSnapshot(id.data, version);
  const bookmark =
    !saved && requested === null && locals.account
      ? await findBookmark(id.data)
      : null;
  const live =
    bookmark && !bookmark.trashed_at && bookmark.latest_version === null
      ? bookmark
      : null;
  if (!saved && (!live || !locals.account)) {
    error(404, "Original layout unavailable");
  }

  let snapshot: Snapshot;
  let archiveRestriction: string | undefined;
  let directSources: DirectSources | undefined;
  const filtering = preferredTrackerFiltering(cookies);
  const policy = publisherDomainPolicy(filtering);
  const release = live && locals.account ? liveSlots(locals.account.id) : null;
  try {
    const liveDocument =
      release && live && locals.account
        ? await feedDocumentCache.get(
            locals.account.id,
            live.url,
            "original",
            request.signal,
          )
        : null;
    const original = saved ?? liveDocument;
    if (!original) throw new Error("The live reader is busy");
    archiveRestriction = liveDocument?.archiveRestriction;
    if (live && liveDocument?.pageTitle)
      await fillMissingBookmarkTitle(live, liveDocument.pageTitle);
    if (mode === "direct") {
      const filtered =
        filtering || live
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
      snapshot = live
        ? await proxyOriginalSnapshot(
            original.html,
            original.url,
            AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
            undefined,
            policy,
          )
        : await readBundle(original.html, original.url, policy);
    }
  } catch (failure) {
    if (!live) throw failure;
    const nonce = randomBytes(18).toString("base64");
    return new Response(
      attachReaderFrameTracking(
        "<!doctype html><html><head><meta charset=utf-8></head><body><p>Original layout is unavailable. Try Private mode or open the publisher’s site.</p></body></html>",
        url.origin,
        nonce,
      ),
      {
        status: release ? 422 : 429,
        headers: {
          "Cache-Control": "private, no-store",
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": snapshotAssetPolicy("proxied", nonce),
        },
      },
    );
  } finally {
    release?.();
  }
  let headers = new Headers({ "Cache-Control": "private, no-store" });
  if (!live && !snapshot.noStore) {
    const bridge = attachReaderFrameTracking(
      "</body></html>",
      url.origin,
      "",
      snapshot.missingAssets,
      true,
    );
    const etag = createHash("sha256")
      .update(snapshot.html)
      .update(bridge)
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
      archiveRestriction,
    ),
    { headers },
  );
};
