import type { Cookies } from "@sveltejs/kit";
import {
  legacyPrivateReaderCookie,
  type ReaderAssets,
  readerAssets,
  readerAssetsCookie,
} from "../reader-assets.ts";

export function preferredReaderAssets(cookies: Pick<Cookies, "get">) {
  return readerAssets(cookies.get(readerAssetsCookie)) ??
    (cookies.get(legacyPrivateReaderCookie) === "on" ? "private" : "proxied");
}

export function saveReaderAssets(cookies: Cookies, value: ReaderAssets) {
  cookies.set(readerAssetsCookie, value, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  cookies.delete(legacyPrivateReaderCookie, { path: "/" });
}

export function appAssetPolicy(mode: ReaderAssets) {
  if (mode === "direct") return undefined;
  return mode === "private"
    ? "img-src 'self' data:; frame-src 'none'"
    : "img-src 'self' data:";
}

export function snapshotAssetPolicy(mode: "direct" | "proxied", nonce: string) {
  return [
    "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox",
    "default-src 'none'",
    mode === "direct"
      ? "style-src 'unsafe-inline' https: http:"
      : "style-src 'unsafe-inline'",
    mode === "direct" ? "img-src https: http: data:" : "img-src data:",
    mode === "direct" ? "font-src https: http: data:" : "font-src data:",
    mode === "direct" ? "base-uri https: http:" : "base-uri 'none'",
    "frame-ancestors 'self'",
    `script-src 'nonce-${nonce}'`,
  ].join("; ");
}
