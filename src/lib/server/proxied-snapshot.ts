import { Buffer } from "node:buffer";
import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";
import type { BlockedReaderAsset } from "../reader-asset-notice.ts";
import {
  prependSnapshotAssetNotice,
  recordBlockedAsset,
} from "./blocked-reader-assets.ts";
import { styleOriginalSnapshot } from "./original-article.ts";
import { type CssAssets, proxyCss } from "./proxied-css.ts";
import {
  cachedPublicFont,
  cachedPublicRaster,
  cachedPublicStylesheet,
  matchesRasterType,
  PublicDownloadError,
} from "./public-url.ts";
import { publisherDomainPolicy } from "./publisher-domains.ts";
import { type PublisherCache, publisherExpiry } from "./publisher-cache.ts";

const defaultLoaders = {
  image: cachedPublicRaster,
  font: cachedPublicFont,
  stylesheet: cachedPublicStylesheet,
};
const imageLimit = 1024 * 1024;
const bundleLimit = 4 * 1024 * 1024;
const stylesheetReserve = 512 * 1024;
const supportingAssetLimit = 2 * 1024 * 1024;
const downloadConcurrency = 8;
const downloadLimit = 32;
const supportingDownloadLimit = 24;
const placeholderWidth = 64;
type Priority = "stylesheet" | "photo" | "supporting";

export async function proxyOriginalSnapshot(
  html: string,
  originalUrl: string,
  signal: AbortSignal,
  loaders = defaultLoaders,
  policy = publisherDomainPolicy(),
) {
  const dom = new JSDOM();
  try {
    const base =
      publisherUrl(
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
    let stylesheetBytes = 0;
    let supportingBytes = 0;
    let attempts = 0;
    let supportingAttempts = 0;
    let omitted = false;
    let noStore = false;
    let freshUntil = Date.now() + 120_000;
    const blocked: BlockedReaderAsset[] = [];
    const canLoad = (url: string) => {
      const { hostname } = new URL(url);
      const reason = policy.block(hostname, true);
      if (!reason) return true;
      recordBlockedAsset(blocked, hostname, reason);
      return false;
    };
    const trackCache = (cache?: PublisherCache) => {
      noStore ||= Boolean(cache?.noStore);
      freshUntil = publisherExpiry(cache, freshUntil);
    };
    const binaries = new Map<string, Promise<string | null>>();
    const stylesheets = new Map<
      string,
      Promise<Awaited<ReturnType<typeof cachedPublicStylesheet>> | null>
    >();
    const binaryLimit = () =>
      bundleLimit - Math.max(stylesheetReserve, stylesheetBytes);
    const available = (priority: Priority) =>
      !signal.aborted &&
      attempts < downloadLimit &&
      (priority === "stylesheet" || used < binaryLimit()) &&
      (priority !== "supporting" ||
        (supportingAttempts < supportingDownloadLimit &&
          supportingBytes < supportingAssetLimit));
    let active = 0;
    const waiting: Record<Priority, (() => void)[]> = {
      stylesheet: [],
      photo: [],
      supporting: [],
    };
    // Imports can be discovered after the photos and decorative assets are queued.
    const download = async <T>(
      load: () => Promise<T>,
      priority: Priority,
    ): Promise<T | null> => {
      if (!available(priority)) return null;
      if (active >= downloadConcurrency) {
        const queue = waiting[priority];
        if (queue.length >= 128) return null;
        await new Promise<void>((resolve) => queue.push(resolve));
      } else active++;
      try {
        if (!available(priority)) return null;
        attempts++;
        if (priority === "supporting") supportingAttempts++;
        return await load();
      } catch (error) {
        if (error instanceof PublicDownloadError && error.hostname) {
          recordBlockedAsset(blocked, error.hostname, error.code);
        }
        return null;
      } finally {
        const next =
          waiting.stylesheet.shift() ??
          waiting.photo.shift() ??
          waiting.supporting.shift();
        if (next) next();
        else active--;
      }
    };
    const embed = async (
      value: string,
      base: string,
      kind: "image" | "font",
      priority: "photo" | "supporting",
    ) => {
      const url = publisherUrl(value, base);
      let encoded: string | null = null;
      if (url) {
        if (!canLoad(url)) return null;
        const key = `${kind}:${url}`;
        if (!binaries.has(key)) {
          binaries.set(
            key,
            download(async () => {
              const { source, type, cache } =
                kind === "font"
                  ? await loaders.font(url, signal, policy)
                  : await loaders.image(url, imageLimit, signal, policy);
              trackCache(cache);
              return `data:${type};base64,${source.toString("base64")}`;
            }, priority),
          );
        }
        encoded = (await binaries.get(key)) ?? null;
      } else if (kind === "image") {
        const data =
          /^data:(image\/(?:jpeg|png|gif|webp|avif));base64,([A-Za-z\d+/=]+)$/i.exec(
            value,
          );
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
      if (
        encoded &&
        used + encoded.length <= binaryLimit() &&
        (priority !== "supporting" ||
          supportingBytes + encoded.length <= supportingAssetLimit)
      ) {
        used += encoded.length;
        if (priority === "supporting") supportingBytes += encoded.length;
        return encoded;
      }
      omitted = true;
      return null;
    };
    const assets: CssAssets = {
      embed: (value, base, kind) => embed(value, base, kind, "supporting"),
      async stylesheet(value, base) {
        const url = publisherUrl(value, base);
        if (url && !canLoad(url)) return null;
        if (url && !stylesheets.has(url)) {
          stylesheets.set(
            url,
            download(async () => {
              const sheet = await loaders.stylesheet(url, signal, policy);
              trackCache(sheet.cache);
              return sheet;
            }, "stylesheet"),
          );
        }
        const sheet = url ? await stylesheets.get(url) : undefined;
        const size = sheet ? Buffer.byteLength(sheet.css) : 0;
        if (sheet && used + stylesheetBytes + size <= bundleLimit) {
          stylesheetBytes += size;
          return sheet;
        }
        omitted = true;
        return null;
      },
    };

    const styleWork = Array.from(
      root.querySelectorAll("link, style"),
      async (element) => {
        if (element.tagName === "LINK") {
          const sheet =
            element.getAttribute("rel")?.toLowerCase() === "stylesheet"
              ? await assets.stylesheet(
                  element.getAttribute("href") ?? "",
                  base,
                )
              : null;
          if (!sheet) {
            element.remove();
            return;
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
      },
    );
    const embeddedSources = new Set<Element>();
    const images = Array.from(
      root.querySelectorAll("img"),
      async (image, index) => {
        const picture =
          image.parentElement?.tagName === "PICTURE"
            ? image.parentElement
            : null;
        const sources = [
          ...(picture?.querySelectorAll("source[srcset]") ?? []),
        ];
        const imageSet = image.getAttribute("srcset");
        const sets = [
          imageSet,
          ...sources
            .filter((source) => !source.hasAttribute("media"))
            .map((source) => source.getAttribute("srcset")),
        ];
        const responsivePhoto = [
          imageSet,
          ...sources.map((source) => source.getAttribute("srcset")),
        ].some((set) =>
          imageWidths(set).some(({ width }) => width > placeholderWidth),
        );
        const candidates = imageVariants(
          sets,
          image.getAttribute("src"),
          responsivePhoto,
        );
        image.removeAttribute("src");
        const alternates =
          index < 128
            ? sources
                .filter((source) => source.hasAttribute("media"))
                .slice(0, 2)
                .map(async (source) => {
                  const set = source.getAttribute("srcset");
                  for (const candidate of imageVariants(
                    [set],
                    null,
                    responsivePhoto,
                  )) {
                    const embedded = await embed(
                      candidate,
                      base,
                      "image",
                      "photo",
                    );
                    if (!embedded) continue;
                    source.setAttribute("srcset", embedded);
                    source.removeAttribute("src");
                    source.removeAttribute("type");
                    embeddedSources.add(source);
                    return true;
                  }
                  return false;
                })
            : [];
        let fallback = false;
        for (const src of index < 128 ? candidates : []) {
          const embedded = await embed(src, base, "image", "photo");
          if (!embedded) continue;
          image.setAttribute("src", embedded);
          fallback = true;
          break;
        }
        const hasAlternate = (await Promise.all(alternates)).some(Boolean);
        if (!fallback && candidates.length) omitted = true;
        if (
          (fallback || hasAlternate) &&
          (responsivePhoto ||
            image.closest("figure, article, [role=article]")) &&
          !image.closest("[data-background-id]") &&
          !image.hasAttribute("data-layer-animation")
        )
          image.setAttribute("data-bookmarkable-photo", "");
      },
    );
    const inlineStyles = Array.from(
      root.querySelectorAll("[style]"),
      async (element) => {
        element.setAttribute(
          "style",
          await proxyCss(
            element.getAttribute("style") ?? "",
            base,
            assets,
            true,
          ),
        );
      },
    );
    await Promise.all([...styleWork, ...images, ...inlineStyles]);
    for (const element of root.querySelectorAll("[srcset]")) {
      if (!embeddedSources.has(element)) element.removeAttribute("srcset");
    }
    for (const element of root.querySelectorAll("source")) {
      if (!embeddedSources.has(element)) element.remove();
    }
    for (const photo of root.querySelectorAll<HTMLImageElement>(
      "img[data-bookmarkable-photo]",
    )) {
      // Keep publisher photo sizes within the reader frame even if layout CSS is missing.
      photo.setAttribute(
        "style",
        [
          photo.getAttribute("style") ?? "",
          "contain: none !important",
          "height: auto !important",
          "max-width: min(100%, 960px) !important",
          "max-height: 70vh !important",
          "object-fit: scale-down !important",
        ].join("; "),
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
    const body = root.querySelector("body");
    if (body) prependSnapshotAssetNotice(head, body, blocked);
    return {
      html: "<!doctype html>\n" + styleOriginalSnapshot(root.outerHTML),
      missingAssets: omitted,
      noStore,
      freshUntil,
    };
  } finally {
    dom.window.close();
  }
}

function publisherUrl(value: string | null | undefined, base: string) {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value, base);
    return (url.protocol === "http:" || url.protocol === "https:") &&
      !url.username &&
      !url.password &&
      !url.port
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function imageWidths(set: string | null) {
  return [
    ...(set ?? "").matchAll(/(?:^|,)\s*(\S+)\s+(\d+)w(?=\s*(?:,|$))/g),
  ].map(([, url, width]) => ({ url, width: Number(width) }));
}

function imageVariants(
  sets: (string | null)[],
  fallback: string | null,
  responsivePhoto: boolean,
) {
  const widths = sets
    .flatMap(imageWidths)
    .sort(
      (left, right) =>
        Math.abs(left.width - 1200) - Math.abs(right.width - 1200),
    );
  // Tiny variants commonly serve as placeholders for a responsive photo.
  const candidates = responsivePhoto
    ? widths.filter(({ width }) => width > placeholderWidth)
    : widths;
  const placeholders = new Set(
    widths
      .filter(({ width }) => width <= placeholderWidth)
      .map(({ url }) => url),
  );
  const preferred = candidates[0];
  const smaller =
    preferred &&
    candidates.find(
      ({ url, width }) => width < preferred.width && url !== preferred.url,
    );
  return [
    ...new Set(
      [
        preferred?.url,
        smaller?.url,
        fallback,
        ...sets.map(firstCandidate),
      ].filter((source): source is string => {
        if (!source) return false;
        if (!responsivePhoto) return true;
        return (
          !placeholders.has(source) &&
          !(source.length <= 4096 && /^data:/i.test(source))
        );
      }),
    ),
  ].slice(0, 3);
}

function firstCandidate(set: string | null) {
  return set?.trim().split(/\s+/, 1)[0]?.replace(/,+$/, "");
}
