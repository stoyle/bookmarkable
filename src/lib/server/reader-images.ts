import { JSDOM } from "jsdom";
import { fetchPublicRaster } from "./public-url.ts";

const imageLimit = 128;
const rasterCache = new Map<
  string,
  { expires: number; image: ReturnType<typeof fetchPublicRaster> }
>();
let downloads = 0;

export function renderReaderImages(
  html: string,
  localUrl: (index: number) => string,
) {
  const fragment = JSDOM.fragment(html);
  fragment.querySelectorAll("img").forEach((image, index) => {
    if (index < imageLimit && image.getAttribute("src")) {
      image.setAttribute("src", localUrl(index));
    } else {
      image.removeAttribute("src");
    }
    image.removeAttribute("srcset");
  });
  const body = fragment.ownerDocument.createElement("div");
  body.append(fragment);
  return body.innerHTML;
}

export function savedReaderImage(html: string, index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= imageLimit) return null;
  return JSDOM.fragment(html).querySelectorAll("img").item(index)?.getAttribute(
    "src",
  ) ?? null;
}

export function readCachedRaster(url: string) {
  const now = Date.now();
  const cached = rasterCache.get(url);
  if (cached && cached.expires > now) return cached.image;
  if (downloads >= 8) {
    return Promise.reject(new Error("Image downloads are busy."));
  }
  rasterCache.delete(url);
  if (rasterCache.size >= 32) {
    const first = rasterCache.keys().next().value;
    if (first !== undefined) rasterCache.delete(first);
  }
  downloads++;
  const image = fetchPublicRaster(url, 1024 * 1024).finally(() => downloads--);
  const entry = { image, expires: now + 5 * 60_000 };
  rasterCache.set(url, entry);
  void image.catch(() => entry.expires = Date.now() + 30_000);
  return image;
}
