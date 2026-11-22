import { createHash } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";

export interface PublisherCache {
  noStore: boolean;
  shared: boolean;
  freshUntil: number | null;
  etag?: string;
  modified?: string;
}

export function cacheControlDirectives(headers: IncomingHttpHeaders) {
  return new Map(
    (headers["cache-control"] ?? "").split(",").map((directive) => {
      const [name, value] = directive.trim().toLowerCase().split("=", 2);
      return [name, value?.replace(/^"|"$/g, "")];
    }),
  );
}

export function publisherCache(
  headers: IncomingHttpHeaders,
  now = Date.now(),
  scope: "shared" | "private" = "shared",
): PublisherCache {
  const directives = cacheControlDirectives(headers);
  const noStore = directives.has("no-store") || headers.vary?.trim() === "*";
  const age = Number(headers.age ?? 0);
  const maxAge = Number(
    (scope === "shared" ? directives.get("s-maxage") : undefined) ??
      directives.get("max-age"),
  );
  const date = Date.parse(headers.date ?? "");
  const expires = Date.parse(headers.expires ?? "");
  let freshUntil = null;
  if (directives.has("no-cache")) freshUntil = now;
  else if (maxAge >= 0 || Number.isFinite(expires)) {
    const lifetime = maxAge >= 0
      ? maxAge * 1000
      : expires - (Number.isFinite(date) ? date : now);
    const elapsed = Math.max(
      0,
      (age || 0) * 1000,
      Number.isFinite(date) ? now - date : 0,
    );
    freshUntil = now + Math.max(0, lifetime - elapsed);
  } else if (directives.has("must-revalidate")) freshUntil = now;
  const modified = Date.parse(headers["last-modified"] ?? "");
  return {
    noStore,
    shared: !noStore && !directives.has("private"),
    freshUntil,
    etag: /^(?:W\/)?"[\x21\x23-\x7e]*"$/.test(headers.etag ?? "")
      ? headers.etag
      : undefined,
    modified: Number.isFinite(modified)
      ? new Date(modified).toUTCString()
      : undefined,
  };
}

export function publisherExpiry(
  cache: PublisherCache | undefined,
  fallback: number,
) {
  return cache?.shared === false
    ? 0
    : Math.min(cache?.freshUntil ?? fallback, fallback);
}

export function cachePublisherAsset<T extends { cache?: PublisherCache }>(
  capacity: number,
) {
  const entries = new Map<string, { asset: T; expires: number }>();
  return async (key: string, download: () => Promise<T>) => {
    const cached = entries.get(key);
    if (cached && cached.expires > Date.now()) return cached.asset;
    entries.delete(key);
    const asset = await download();
    const expires = publisherExpiry(asset.cache, Date.now() + 5 * 60_000);
    if (expires > Date.now()) {
      if (entries.size >= capacity) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
      entries.set(key, { asset, expires });
    }
    return asset;
  };
}

export function revalidatePrivate(
  request: Request,
  etag: string,
  modified?: string,
) {
  const headers = new Headers({
    "Cache-Control": "private, no-cache",
    ETag: etag,
    Vary: "Cookie",
  });
  if (modified) headers.set("Last-Modified", modified);
  const list = request.headers.get("if-none-match");
  const unmodified = list !== null
    ? list.trim() === "*" || (list.match(/(?:W\/)?"[^"]*"/g) ?? []).some(
      (tag) => tag.replace(/^W\//, "") === etag.replace(/^W\//, ""),
    )
    : Boolean(
      modified &&
        Date.parse(request.headers.get("if-modified-since") ?? "") >=
          Date.parse(modified),
    );
  return { headers, unmodified };
}

export function publisherRasterResponse(
  request: Request,
  asset: { source: Uint8Array; type: string; cache?: PublisherCache },
) {
  let headers = new Headers({ "Cache-Control": "private, no-store" });
  if (!asset.cache?.noStore) {
    const etag = asset.cache?.etag ??
      `"${createHash("sha256").update(asset.source).digest("hex")}"`;
    const result = revalidatePrivate(request, etag, asset.cache?.modified);
    headers = result.headers;
    headers.set("Cross-Origin-Resource-Policy", "same-origin");
    if (result.unmodified) return new Response(null, { status: 304, headers });
  }
  headers.set("Content-Type", asset.type);
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  return new Response(new Uint8Array(asset.source), { headers });
}
