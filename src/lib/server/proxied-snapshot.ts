import { Buffer } from "node:buffer";
import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";
import { styleOriginalSnapshot } from "./original-article.ts";
import { type CssAssets, proxyCss } from "./proxied-css.ts";
import {
  fetchPublicFont,
  fetchPublicRaster,
  fetchPublicStylesheet,
  matchesRasterType,
} from "./public-url.ts";

const defaultLoaders = {
  image: fetchPublicRaster,
  font: fetchPublicFont,
  stylesheet: fetchPublicStylesheet,
};
const imageLimit = 1024 * 1024;
const bundleLimit = 4 * 1024 * 1024;

export async function proxyOriginalSnapshot(
  html: string,
  originalUrl: string,
  signal: AbortSignal,
  loaders = defaultLoaders,
) {
  const dom = new JSDOM();
  try {
    const base = publisherUrl(
      JSDOM.fragment(html).querySelector("base[href]")?.getAttribute("href"),
      originalUrl,
    ) ?? originalUrl;
    const root = createDOMPurify(dom.window).sanitize(html, {
      WHOLE_DOCUMENT: true,
      RETURN_DOM: true,
      USE_PROFILES: { html: true },
      ADD_TAGS: ["style", "link"],
      FORBID_TAGS: [
        "base",
        "meta",
        "script",
        "noscript",
        "iframe",
        "object",
        "embed",
        "form",
        "input",
        "textarea",
        "select",
        "button",
        "audio",
        "video",
      ],
      FORBID_ATTR: [
        "ping",
        "background",
        "download",
        "autofocus",
        "contenteditable",
      ],
    }) as HTMLElement;
    const head = root.querySelector("head");
    if (!head) throw new Error("Original snapshot is unavailable.");
    const document = root.ownerDocument;
    const viewport = document.createElement("meta");
    viewport.name = "viewport";
    viewport.content = "width=device-width, initial-scale=1";
    head.prepend(viewport);

    let used = 0;
    let attempts = 0;
    let omitted = false;
    const binaries = new Map<string, string | null>();
    const stylesheets = new Map<
      string,
      Awaited<ReturnType<typeof fetchPublicStylesheet>> | null
    >();
    const available = () =>
      !signal.aborted && attempts < 32 && used < bundleLimit;
    const assets: CssAssets = {
      async embed(value, base, kind) {
        const url = publisherUrl(value, base);
        let encoded: string | null = null;
        if (url) {
          const key = `${kind}:${url}`;
          if (!binaries.has(key) && available()) {
            attempts++;
            try {
              const { source, type } = kind === "font"
                ? await loaders.font(url, signal)
                : await loaders.image(url, imageLimit, signal);
              binaries.set(
                key,
                `data:${type};base64,${source.toString("base64")}`,
              );
            } catch {
              binaries.set(key, null);
            }
          }
          encoded = binaries.get(key) ?? null;
        } else if (kind === "image") {
          const data =
            /^data:(image\/(?:jpeg|png|gif|webp|avif));base64,([A-Za-z\d+/=]+)$/i
              .exec(value);
          if (data && data[2].length <= Math.ceil(imageLimit / 3) * 4) {
            const bytes = Buffer.from(data[2], "base64");
            if (
              bytes.length <= imageLimit &&
              matchesRasterType(bytes, data[1].toLowerCase())
            ) {
              encoded = value;
            }
          }
        }
        if (encoded && used + encoded.length <= bundleLimit) {
          used += encoded.length;
          return encoded;
        }
        omitted = true;
        return null;
      },
      async stylesheet(value, base) {
        const url = publisherUrl(value, base);
        if (url && !stylesheets.has(url) && available()) {
          attempts++;
          try {
            stylesheets.set(url, await loaders.stylesheet(url, signal));
          } catch {
            stylesheets.set(url, null);
          }
        }
        const sheet = url ? stylesheets.get(url) : undefined;
        if (sheet && used + sheet.css.length <= bundleLimit) {
          used += sheet.css.length;
          return sheet;
        }
        omitted = true;
        return null;
      },
    };

    // Work in document order to keep stylesheet precedence and bound downloads.
    for (const element of root.querySelectorAll("link, style")) {
      if (element.tagName === "LINK") {
        const sheet =
          element.getAttribute("rel")?.toLowerCase() === "stylesheet"
            ? await assets.stylesheet(element.getAttribute("href") ?? "", base)
            : null;
        if (!sheet) {
          element.remove();
          continue;
        }
        const style = document.createElement("style");
        const media = element.getAttribute("media");
        if (media) style.media = media;
        style.textContent = await proxyCss(
          sheet.css,
          sheet.url,
          assets,
          false,
          new Set([sheet.url]),
        );
        element.replaceWith(style);
      } else {
        element.textContent = await proxyCss(
          element.textContent ?? "",
          base,
          assets,
        );
      }
    }
    for (const image of root.querySelectorAll("img")) {
      const src = image.getAttribute("src") ||
        firstCandidate(image.getAttribute("srcset")) ||
        firstCandidate(
          image.parentElement?.querySelector("source[srcset]")?.getAttribute(
            "srcset",
          ),
        );
      image.removeAttribute("src");
      if (src) {
        const embedded = await assets.embed(src, base, "image");
        if (embedded) image.setAttribute("src", embedded);
      }
    }
    for (const element of root.querySelectorAll("[srcset]")) {
      element.removeAttribute("srcset");
    }
    for (const element of root.querySelectorAll("source")) element.remove();
    for (const element of root.querySelectorAll("[style]")) {
      element.setAttribute(
        "style",
        await proxyCss(element.getAttribute("style") ?? "", base, assets, true),
      );
    }
    for (const element of root.querySelectorAll("a[href], area[href]")) {
      const href = element.getAttribute("href") ?? "";
      if (href.startsWith("#")) {
        element.removeAttribute("target");
        continue;
      }
      const address = publisherUrl(href, base);
      if (address) element.setAttribute("href", address);
      else element.removeAttribute("href");
      element.setAttribute("target", "_blank");
      element.setAttribute("rel", "noreferrer noopener");
    }
    if (omitted) {
      const notice = document.createElement("p");
      notice.style.cssText =
        "position:relative;z-index:1;padding:8px 12px;background:#edf3ea;color:#254130;font:14px/1.4 system-ui";
      notice.textContent =
        "Some publisher assets could not be loaded through Bookmarkable.";
      root.querySelector("body")?.prepend(notice);
    }
    return "<!doctype html>\n" + styleOriginalSnapshot(root.outerHTML);
  } finally {
    dom.window.close();
  }
}

function publisherUrl(value: string | null | undefined, base: string) {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value, base);
    return (url.protocol === "http:" || url.protocol === "https:") &&
        !url.username && !url.password && !url.port
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function firstCandidate(srcset?: string | null) {
  return srcset?.trim().split(/\s+/, 1)[0]?.replace(/,+$/, "");
}
