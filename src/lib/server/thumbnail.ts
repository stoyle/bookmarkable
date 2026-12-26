import { isIP } from "node:net";
import { isPublicAddress } from "./public-url.ts";

export function thumbnailImageUrl(
  value: string | null | undefined,
  base: string,
): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value, base);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return null;
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (
      isIP(host)
        ? !isPublicAddress(host)
        : !host.includes(".") || host.endsWith(".local")
    )
      return null;
    if (
      /(?:^|[/_.-])(?:logo|favicon|avatar|icon|tracking|pixel|placeholder)(?:[/_.-]|$)|\.svgz?$/i.test(
        url.pathname,
      )
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}

function area(
  width: string | null | undefined,
  height: string | null | undefined,
) {
  const w = Number(width);
  const h = Number(height);
  if ((w && w < 160) || (h && h < 100)) return -1;
  return w > 0 && h > 0 ? w * h : 0;
}

export function articleThumbnail(
  body: ParentNode,
  base: string,
  metadata?: ParentNode,
): string | null {
  const meta = (name: string) =>
    metadata
      ?.querySelector(`meta[property="${name}"], meta[name="${name}"]`)
      ?.getAttribute("content");
  const declared = thumbnailImageUrl(meta("og:image"), base);
  if (declared && area(meta("og:image:width"), meta("og:image:height")) >= 0) {
    return declared;
  }
  const twitter = thumbnailImageUrl(meta("twitter:image"), base);
  if (twitter && twitter !== declared) return twitter;

  const candidates = [];
  const seen = new Set<string>();
  for (const image of body.querySelectorAll("img")) {
    const url = thumbnailImageUrl(image.getAttribute("src"), base);
    const size = area(
      image.getAttribute("width"),
      image.getAttribute("height"),
    );
    if (!url || size < 0 || seen.has(url)) continue;
    seen.add(url);
    candidates.push({ url, size, figure: Boolean(image.closest("figure")) });
  }

  if (candidates.length === 1) return candidates[0].url;
  return (
    candidates.sort((a, b) => b.size - a.size).find((image) => image.size > 0)
      ?.url ??
    candidates.find((image) => image.figure)?.url ??
    null
  );
}
