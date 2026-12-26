import { Buffer } from "node:buffer";
import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";
import { styleOriginalSnapshot } from "./original-article.ts";
import { decorateOfflineReader } from "./offline-reader.ts";
import { publisherDomainPolicy } from "./publisher-domains.ts";
import {
  fetchPublicRaster,
  fetchPublicStylesheet,
  matchesRasterType,
} from "./public-url.ts";

export const offlinePolicy =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
const assetLimit = 32;
const imageLimit = 1024 * 1024;
const embeddedLimit = 6 * 1024 * 1024;
interface OfflineInput {
  title: string;
  url: string;
  original: string | null;
  reader: string | null;
  byline?: string | null;
  capturedAt?: Date | null;
}

export async function makeOfflineCopy(
  { title, url, original, reader, byline, capturedAt }: OfflineInput,
  signal: AbortSignal,
  loaders = { image: fetchPublicRaster, stylesheet: fetchPublicStylesheet },
  domainPolicy = publisherDomainPolicy(),
) {
  const dom = new JSDOM("", { url });
  try {
    const purifier = createDOMPurify(dom.window);
    const assetBase =
      remoteUrl(
        original
          ? (JSDOM.fragment(original)
              .querySelector("base[href]")
              ?.getAttribute("href") ?? "")
          : "",
        url,
      ) ?? url;
    const root = purifier.sanitize(
      original
        ? styleOriginalSnapshot(original)
        : `<html><body><main><article>${
            reader ?? ""
          }</article></main></body></html>`,
      {
        WHOLE_DOCUMENT: true,
        RETURN_DOM: true,
        USE_PROFILES: { html: true },
        ADD_TAGS: ["style", "link"],
        FORBID_TAGS: [
          "base",
          "meta",
          "script",
          "iframe",
          "frame",
          "object",
          "embed",
          "form",
          "input",
          "textarea",
          "select",
          "button",
          "video",
          "audio",
          "source",
          "template",
          ...(!original ? ["style", "link"] : []),
        ],
        FORBID_ATTR: [
          "srcset",
          "sizes",
          "ping",
          "background",
          "autofocus",
          "contenteditable",
          ...(!original ? ["style"] : []),
        ],
      },
    ) as HTMLElement;
    const document = root.ownerDocument;
    const head = root.querySelector("head");
    const body = root.querySelector("body");
    if (!head || !body) {
      throw new Error("The article HTML could not be exported.");
    }

    const authorStyles = new Map<Element, string>();
    const imageCache = new Map<string, string | null>();
    let attempts = 0;
    let embedded = 0;
    let omitted = 0;
    const canFetch = () => !signal.aborted && attempts < assetLimit;

    const imageUrl = async (value: string, base: string) => {
      if (embedded + value.length > embeddedLimit) return null;
      let result: string | null = null;
      const data =
        /^data:(image\/(?:jpeg|png|gif|webp|avif));base64,([A-Za-z\d+/=]+)$/i.exec(
          value,
        );
      if (data && data[2].length <= Math.ceil(imageLimit / 3) * 4) {
        const bytes = Buffer.from(data[2], "base64");
        const mime = data[1].toLowerCase();
        if (bytes.length <= imageLimit && matchesRasterType(bytes, mime)) {
          result = `data:${mime};base64,${bytes.toString("base64")}`;
        }
      } else {
        const address = remoteUrl(value, base);
        if (!address) return null;
        if (!imageCache.has(address)) {
          if (!canFetch()) return null;
          attempts++;
          try {
            const { source, type } = await loaders.image(
              address,
              imageLimit,
              signal,
              domainPolicy,
            );
            imageCache.set(
              address,
              `data:${type};base64,${source.toString("base64")}`,
            );
          } catch {
            imageCache.set(address, null);
          }
        }
        result = imageCache.get(address) ?? null;
      }

      if (!result || embedded + result.length > embeddedLimit) return null;
      embedded += result.length;
      return result;
    };

    for (const image of root.querySelectorAll("img")) {
      const value = image.getAttribute("src") ?? "";
      image.removeAttribute("src");
      const offline = value ? await imageUrl(value, assetBase) : null;
      if (offline) image.setAttribute("src", offline);
      else if (value || !original) {
        omitted++;
        if (!original) {
          const placeholder = document.createElement("span");
          placeholder.className = "offline-image";
          const alt = image.getAttribute("alt")?.trim();
          placeholder.textContent = alt
            ? `Image unavailable — ${alt}`
            : "Image unavailable";
          image.replaceWith(placeholder);
        }
      }
    }

    for (const link of root.querySelectorAll("link")) {
      const href = remoteUrl(link.getAttribute("href") ?? "", assetBase);
      if (link.getAttribute("rel")?.toLowerCase() !== "stylesheet" || !href) {
        link.remove();
        continue;
      }
      if (!canFetch()) {
        omitted++;
        link.remove();
        continue;
      }
      attempts++;
      try {
        const result = await loaders.stylesheet(href, signal, domainPolicy);
        const style = document.createElement("style");
        const media = link.getAttribute("media");
        if (media) style.setAttribute("media", media);
        style.textContent = result.css;
        link.replaceWith(style);
        authorStyles.set(style, result.url);
      } catch {
        omitted++;
        link.remove();
      }
    }

    const rewriteImages = async (css: string, base: string) => {
      let output = "";
      let previous = 0;
      // CSSOM serializes ordinary URL tokens as quoted strings. Anything
      // unsupported here is also confined by the offline document's policy.
      for (const match of css.matchAll(/url\(\s*"([^"]*)"\s*\)/gi)) {
        const value = match[1];
        if (value.startsWith("#")) continue;
        const offline = await imageUrl(value, base);
        if (!offline) omitted++;
        output += css.slice(previous, match.index) + `url("${offline ?? ""}")`;
        previous = match.index + match[0].length;
      }
      return output + css.slice(previous);
    };

    for (const style of root.querySelectorAll("style")) {
      try {
        const sheet = new dom.window.CSSStyleSheet();
        sheet.replaceSync(style.textContent ?? "");
        const css = Array.from(sheet.cssRules, (rule) => rule.cssText).join(
          "\n",
        );
        style.textContent = (
          await rewriteImages(css, authorStyles.get(style) ?? assetBase)
        ).replaceAll("<", "\\3c ");
      } catch {
        omitted++;
        style.remove();
      }
    }
    for (const element of root.querySelectorAll("[style]")) {
      const sample = dom.window.document.createElement("div");
      sample.setAttribute("style", element.getAttribute("style") ?? "");
      element.setAttribute(
        "style",
        await rewriteImages(sample.style.cssText, assetBase),
      );
    }

    for (const link of root.querySelectorAll("a[href]")) {
      const href = link.getAttribute("href") ?? "";
      const address = href.startsWith("#") ? href : remoteUrl(href, assetBase);
      if (address) link.setAttribute("href", address);
      else link.removeAttribute("href");
      link.setAttribute("rel", "noreferrer noopener");
    }

    const charset = document.createElement("meta");
    charset.setAttribute("charset", "utf-8");
    const policy = document.createElement("meta");
    policy.httpEquiv = "Content-Security-Policy";
    policy.content = offlinePolicy;
    const viewport = document.createElement("meta");
    viewport.name = "viewport";
    viewport.content = "width=device-width, initial-scale=1";
    const titleElement = document.createElement("title");
    titleElement.textContent = title;
    head.querySelectorAll("title").forEach((element) => {
      element.remove();
    });
    head.prepend(charset, policy, viewport, titleElement);
    if (original) {
      const note = document.createElement("p");
      note.style.cssText =
        "position:relative;z-index:1;padding:8px 12px;background:#edf3ea;color:#254130;font:14px/1.4 system-ui";
      const originalLink = document.createElement("a");
      originalLink.href = url;
      originalLink.rel = "noreferrer noopener";
      originalLink.textContent = "Open original";
      note.append(
        "Bookmarkable offline copy · ",
        ...(omitted ? ["Some publisher assets were unavailable · "] : []),
        originalLink,
      );
      body.prepend(note);
    } else {
      const main = body.querySelector("main");
      if (!main) throw new Error("The article HTML could not be exported.");
      decorateOfflineReader(head, main, {
        title,
        url,
        byline,
        capturedAt,
        missingImages: omitted > 0,
      });
    }
    return "<!doctype html>\n" + root.outerHTML;
  } finally {
    dom.window.close();
  }
}

function remoteUrl(value: string, base: string) {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    return (url.protocol === "https:" || url.protocol === "http:") &&
      !url.username &&
      !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
