import { type Cookies, fail, redirect, type RequestEvent } from "@sveltejs/kit";
import { randomBytes } from "node:crypto";
import type { DirectSources } from "./direct-assets.ts";
import {
  legacyPrivateReaderCookie,
  type ReaderAssets,
  readerAssets,
  readerAssetsCookie,
} from "../reader-assets.ts";

const feedDirectCookie = "bookmarkable-feed-reader-direct";

export function feedReaderAssets(url: URL, cookies: Pick<Cookies, "get">) {
  const mode = readerAssets(url.searchParams.get("assets"));
  if (mode === "direct" && cookies.get(feedDirectCookie) !== "on") {
    return "private";
  }
  return mode ?? "private";
}

export function allowDirectFeedAssets(cookies: Pick<Cookies, "set">) {
  cookies.set(feedDirectCookie, "on", {
    path: "/feeds/read",
    sameSite: "strict",
    maxAge: 24 * 60 * 60,
  });
}

export async function changeFeedReaderAssets({
  request,
  cookies,
  url,
}: Pick<RequestEvent, "request" | "url"> & {
  cookies: Pick<Cookies, "set" | "delete">;
}) {
  const fields = await request.formData();
  const mode = readerAssets(fields.get("mode"));
  const filter = fields.get("filter");
  if (mode === "direct") allowDirectFeedAssets(cookies);
  if (mode) {
    url.searchParams.set("assets", mode);
    url.searchParams.set("article", "1");
  } else if (filter === "on" || filter === "off") {
    saveReaderPreferences(cookies, fields);
  } else return fail(400, { error: "Choose a reader mode." });
  url.searchParams.delete("/readerAssets");
  url.searchParams.delete("style");
  redirect(303, url.pathname + url.search);
}

const originalDirectCookie = "bookmarkable-original-direct";
const trackerFilterCookie = "bookmarkable-filter-trackers";

export function preferredTrackerFiltering(cookies: Pick<Cookies, "get">) {
  return cookies.get(trackerFilterCookie) !== "off";
}

export function saveReaderPreferences(
  cookies: Pick<Cookies, "set" | "delete">,
  form: FormData,
) {
  const filtering = form.get("filter");
  if (filtering === "on" || filtering === "off") {
    cookies.set(trackerFilterCookie, filtering, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
    return true;
  }
  const mode = readerAssets(form.get("mode"));
  if (!mode) return false;
  saveReaderAssets(cookies, mode);
  return true;
}

export function preferredReaderAssets(cookies: Pick<Cookies, "get">) {
  return (
    readerAssets(cookies.get(readerAssetsCookie)) ??
    (cookies.get(legacyPrivateReaderCookie) === "on" ? "private" : "proxied")
  );
}

export function saveReaderAssets(
  cookies: Pick<Cookies, "set" | "delete">,
  value: ReaderAssets,
) {
  cookies.set(readerAssetsCookie, value, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  cookies.delete(legacyPrivateReaderCookie, { path: "/" });
}

export function temporaryOriginalToken(
  cookies: Pick<Cookies, "get">,
  token: string | null,
) {
  return token &&
    /^[a-f0-9]{48}$/.test(token) &&
    token === cookies.get(originalDirectCookie) &&
    preferredReaderAssets(cookies) === "proxied"
    ? token
    : null;
}

export function allowOriginalAssets(cookies: Pick<Cookies, "set">, id: string) {
  const token = randomBytes(24).toString("hex");
  cookies.set(originalDirectCookie, token, {
    path: `/read/${id}`,
    maxAge: 15 * 60,
    httpOnly: true,
    sameSite: "strict",
  });
  return token;
}

export function restoreOriginalProxy(
  cookies: Pick<Cookies, "delete">,
  id: string,
) {
  cookies.delete(originalDirectCookie, { path: `/read/${id}` });
}

export function appAssetPolicy(mode: ReaderAssets) {
  if (mode === "direct") return undefined;
  return mode === "private"
    ? "img-src 'self' data:; frame-src 'none'"
    : "img-src 'self' data:";
}

export function snapshotAssetPolicy(
  mode: "direct" | "proxied",
  nonce: string,
  directSources?: DirectSources,
) {
  const external = (kind: keyof DirectSources) => {
    if (mode === "proxied") return "";
    return directSources
      ? [...directSources[kind]].map((origin) => ` ${origin}`).join("")
      : " https: http:";
  };
  return [
    "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox",
    "default-src 'none'",
    `style-src 'unsafe-inline'${external("style")}`,
    `img-src data:${external("image")}`,
    `font-src data:${external("font")}`,
    mode === "direct" ? "base-uri https: http:" : "base-uri 'none'",
    "frame-ancestors 'self'",
    `script-src 'nonce-${nonce}'`,
  ].join("; ");
}
