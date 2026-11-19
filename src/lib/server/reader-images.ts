import { JSDOM } from "jsdom";
import { cachedPublicRaster } from "./public-url.ts";

const imageLimit = 128;
const pendingRasters = new Map<string, ReturnType<typeof cachedPublicRaster>>();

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
  const pending = pendingRasters.get(url);
  if (pending) return pending;
  if (pendingRasters.size >= 8) {
    return Promise.reject(new Error("Image downloads are busy."));
  }
  const image = cachedPublicRaster(url, 1024 * 1024).finally(() =>
    pendingRasters.delete(url)
  );
  pendingRasters.set(url, image);
  return image;
}
