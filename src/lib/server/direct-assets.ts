import { JSDOM } from "jsdom";
import { styleOriginalSnapshot } from "./original-article.ts";
import { type DirectAsset, filterDirectCss } from "./proxied-css.ts";
import type { PublisherDomainPolicy } from "./publisher-domains.ts";

export type DirectSources = Record<DirectAsset, Set<string>>;

function* imageCandidates(value: string) {
  const token = /[,\t\n\f\r ]*([^,\t\n\f\r ][^\t\n\f\r ]*)/y;
  while (token.lastIndex < value.length) {
    const match = token.exec(value);
    if (!match) break;
    const rawUrl = match[1];
    let endOfUrl = rawUrl.length;
    while (rawUrl[endOfUrl - 1] === ",") endOfUrl--;
    const url = rawUrl.slice(0, endOfUrl);
    let descriptor = "";
    // Commas inside a URL are literal. Only trailing commas end a candidate
    // before its optional descriptor.
    if (endOfUrl === rawUrl.length) {
      const comma = value.indexOf(",", token.lastIndex);
      const end = comma === -1 ? value.length : comma;
      descriptor = value.slice(token.lastIndex, end).trim();
      token.lastIndex = end;
    }
    if (
      !descriptor ||
      /^(?:[0-9]+w|(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)x)$/.test(descriptor)
    ) {
      yield { url, descriptor };
    }
  }
}

function filterImages(
  root: ParentNode,
  filter: (url: string, kind: "image") => string | null,
) {
  for (const element of root.querySelectorAll("img[src], [background]")) {
    for (const attr of ["src", "background"]) {
      const value = element.getAttribute(attr);
      if (value === null) continue;
      const allowed = filter(value, "image");
      if (allowed) element.setAttribute(attr, allowed);
      else element.removeAttribute(attr);
    }
  }
  for (const element of root.querySelectorAll("img[srcset], source[srcset]")) {
    const candidates = imageCandidates(element.getAttribute("srcset") ?? "");
    const allowed: string[] = [];
    for (const { url: value, descriptor } of candidates) {
      if (/^data:/i.test(value)) continue;
      const url = filter(value, "image");
      if (url) allowed.push(descriptor ? `${url} ${descriptor}` : url);
    }
    if (allowed.length) element.setAttribute("srcset", allowed.join(", "));
    else element.removeAttribute("srcset");
  }
}

function assetFilter(
  base: string,
  policy: PublisherDomainPolicy,
  sources?: DirectSources,
) {
  const blocked = new Set<string>();
  let headerBytes = 0;
  function filter(value: string, kind: DirectAsset) {
    if (!value.trim()) return null;
    if (
      /^data:(?:image\/(?:png|jpeg|gif|webp|avif)|font\/woff2?);base64,/i.test(
        value,
      )
    ) return value;
    try {
      const url = new URL(value, base);
      if (
        !["http:", "https:"].includes(url.protocol) || url.username ||
        url.password || url.port
      ) return null;
      if (policy.block(url.hostname, true)) {
        if (blocked.size < 8) blocked.add(url.hostname);
        return null;
      }
      if (sources && !sources[kind].has(url.origin)) {
        if (headerBytes + url.origin.length + 1 > 2800) return null;
        headerBytes += url.origin.length + 1;
        sources[kind].add(url.origin);
      }
      return url.href;
    } catch {
      return null;
    }
  }
  return { filter, blocked };
}

export function publisherDomainNotice(blocked: ReadonlySet<string>) {
  return blocked.size
    ? `Blocked publisher domains: ${[...blocked].join(", ")}.`
    : "";
}

export function filterDirectReader(
  html: string,
  base: string,
  policy: PublisherDomainPolicy,
) {
  if (!/<img\b/i.test(html)) return { html, notice: "" };
  const fragment = JSDOM.fragment(html);
  const { filter, blocked } = assetFilter(base, policy);
  filterImages(fragment, filter);
  const body = fragment.ownerDocument.createElement("div");
  body.append(fragment);
  return { html: body.innerHTML, notice: publisherDomainNotice(blocked) };
}

export function filterDirectSnapshot(
  html: string,
  source: string,
  policy: PublisherDomainPolicy,
) {
  const dom = new JSDOM(html, { url: source });
  try {
    const { document } = dom.window;
    const sources: DirectSources = {
      image: new Set(),
      style: new Set(),
      font: new Set(),
    };
    const { filter, blocked } = assetFilter(document.baseURI, policy, sources);
    filterImages(document, filter);
    for (const link of document.querySelectorAll("link")) {
      const allowed = link.rel.toLowerCase() === "stylesheet" &&
        filter(link.getAttribute("href") ?? "", "style");
      if (allowed) link.setAttribute("href", allowed);
      else link.remove();
    }
    for (const style of document.querySelectorAll("style")) {
      style.textContent = filterDirectCss(style.textContent ?? "", filter);
    }
    for (const element of document.querySelectorAll("[style]")) {
      element.setAttribute(
        "style",
        filterDirectCss(element.getAttribute("style") ?? "", filter, true),
      );
    }
    if (blocked.size) {
      const notice = document.createElement("p");
      notice.textContent = publisherDomainNotice(blocked);
      document.body.prepend(notice);
    }
    return { html: styleOriginalSnapshot(dom.serialize()), sources };
  } finally {
    dom.window.close();
  }
}
