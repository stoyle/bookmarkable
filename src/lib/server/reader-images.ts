import { JSDOM } from "jsdom";
import { cachedPublicRaster } from "./public-url.ts";
import { publisherDomainPolicy } from "./publisher-domains.ts";

export const readerImageLimit = 128;
const legacyImageLists = new Map<string, (string | null)[]>();
const pendingRasters = new Map<string, ReturnType<typeof cachedPublicRaster>>();

export function renderReaderImages(
  html: string,
  localUrl: (index: number) => string,
  allowed: (source: string) => boolean = () => true,
) {
  if (!/<img\b/i.test(html)) return html;
  const fragment = JSDOM.fragment(html);
  fragment.querySelectorAll("img").forEach((image, index) => {
    const source = image.getAttribute("src");
    if (index < readerImageLimit && source && allowed(source)) {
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
  if (!Number.isInteger(index) || index < 0 || index >= readerImageLimit) {
    return null;
  }
  let images = legacyImageLists.get(html);
  if (!images) {
    images = readerImageSources(JSDOM.fragment(html));
    if (legacyImageLists.size >= 4) {
      const oldest = legacyImageLists.keys().next().value;
      if (oldest !== undefined) legacyImageLists.delete(oldest);
    }
    if (html.length <= 128 * 1024) legacyImageLists.set(html, images);
  }
  return images[index] ?? null;
}

export function readerImageSources(root: ParentNode) {
  const images = root.querySelectorAll("img");
  return Array.from(
    { length: Math.min(images.length, readerImageLimit) },
    (_, index) => images[index].getAttribute("src"),
  );
}

export function readCachedRaster(
  url: string,
  policy = publisherDomainPolicy(),
) {
  const key = `${policy.key}:${url}`;
  const pending = pendingRasters.get(key);
  if (pending) return pending;
  if (pendingRasters.size >= 8) {
    return Promise.reject(new Error("Image downloads are busy."));
  }
  const image = cachedPublicRaster(url, 1024 * 1024, undefined, policy).finally(
    () => pendingRasters.delete(key),
  );
  pendingRasters.set(key, image);
  return image;
}
