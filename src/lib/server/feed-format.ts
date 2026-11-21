import { Buffer } from "node:buffer";
import { JSDOM } from "jsdom";

const xmlNamespace = "http://www.w3.org/XML/1998/namespace";

export interface FeedEntry {
  key: string;
  url: string;
  title: string;
  summary: string;
  publishedAt: string | null;
}

function children(node: Element, name: string) {
  return [...node.children].filter((child) => child.localName === name);
}

function field(node: Element, name: string) {
  return children(node, name)[0];
}

function value(node: Element, name: string) {
  return field(node, name)?.textContent?.trim() || "";
}

function compact(value: string, limit: number) {
  return value.replace(/\s+/gu, " ").trim().slice(0, limit).toWellFormed();
}

function entryUrl(
  link: string | null | undefined,
  node: Element,
  source: string,
) {
  if (!link?.trim()) return null;
  const bases = [];
  for (
    let ancestor: Element | null = node;
    ancestor;
    ancestor = ancestor.parentElement
  ) {
    const base = ancestor.getAttributeNS(xmlNamespace, "base");
    if (base) bases.push(base);
  }
  let base = source;
  for (const reference of bases.reverse()) {
    base = URL.parse(reference, base)?.href ?? base;
  }
  const url = URL.parse(link, base);
  return url && (url.protocol === "http:" || url.protocol === "https:") &&
      !url.username && !url.password && url.href.length <= 4096
    ? url.href
    : null;
}

function plainSummary(item: Element, atom: boolean) {
  const element = atom
    ? field(item, "summary") ?? field(item, "content")
    : field(item, "description");
  if (!element) return "";
  const text = element.textContent ?? "";
  return compact(
    !element.childElementCount &&
      (!atom || element.getAttribute("type") === "html") && text.includes("<")
      ? JSDOM.fragment(text.slice(0, 4000)).textContent ?? ""
      : text,
    320,
  );
}

export function parseFeed(source: Buffer, url: string) {
  // Feed documents never need a DTD. Reject it before constructing the XML DOM.
  if (/<!doctype/i.test(source.toString("latin1").replaceAll("\0", ""))) {
    throw new Error("Feed document types are unsupported.");
  }
  const dom = new JSDOM(source, { contentType: "application/xml" });
  try {
    const root = dom.window.document.documentElement;
    const atom = root.localName === "feed";
    const rdf = root.localName === "RDF";
    const channel = atom
      ? root
      : (root.localName === "rss" || rdf)
      ? field(root, "channel")
      : undefined;
    if (!channel) throw new Error("Expected an RSS or Atom feed.");

    const entries: FeedEntry[] = [];
    const seen = new Set<string>();
    for (
      const child of children(rdf ? root : channel, atom ? "entry" : "item")
        .slice(0, 200)
    ) {
      const guid = value(child, atom ? "id" : "guid");
      const links = children(child, "link");
      const link = atom
        ? links.find((link) =>
          (!link.hasAttribute("rel") ||
            link.getAttribute("rel") === "alternate") &&
          entryUrl(link.getAttribute("href"), link, url)
        )
        : links[0];
      const target = entryUrl(
        atom ? link?.getAttribute("href") : link?.textContent,
        link ?? child,
        url,
      ) ??
        (!atom &&
            field(child, "guid")?.getAttribute("isPermaLink") !== "false" &&
            URL.canParse(guid)
          ? entryUrl(guid, child, url)
          : null);
      if (!target) continue;
      const key = guid && guid.length <= 4096 ? guid : target;
      if (seen.has(key)) continue;
      seen.add(key);
      const date = Date.parse(
        atom
          ? value(child, "published") || value(child, "updated")
          : value(child, "pubDate") || value(child, "date"),
      );
      entries.push({
        key,
        url: target,
        title: compact(value(child, "title") || target, 500),
        summary: plainSummary(child, atom),
        publishedAt: Number.isFinite(date)
          ? new Date(date).toISOString()
          : null,
      });
    }
    return { title: compact(value(channel, "title"), 300), entries };
  } finally {
    dom.window.close();
  }
}
