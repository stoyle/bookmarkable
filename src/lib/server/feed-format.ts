import type { Buffer } from "node:buffer";
import { JSDOM, VirtualConsole } from "jsdom";
import { maxFeedTopicLength } from "../feed-view.ts";
import {
  type NewFeedSubscription,
  subscriptionUrl,
} from "./feed-subscriptions.ts";

import { articleThumbnail, thumbnailImageUrl } from "./thumbnail.ts";

const xmlNamespace = "http://www.w3.org/XML/1998/namespace";
const rssContentNamespace = "http://purl.org/rss/1.0/modules/content/";
const mediaNamespace = "http://search.yahoo.com/mrss/";
const threadingNamespace = "http://purl.org/syndication/thread/1.0";
const creatorNamespace = "http://purl.org/dc/elements/1.1/";
const slashNamespace = "http://purl.org/rss/1.0/modules/slash/";

export interface FeedEntry {
  key: string;
  url: string;
  discussionUrl: string | null;
  discussionCount: number | null;
  byline: string | null;
  topics: string[];
  title: string;
  summary: string;
  readerText: string;
  thumbnailUrl: string | null;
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
  return url &&
    (url.protocol === "http:" || url.protocol === "https:") &&
    !url.username &&
    !url.password &&
    url.href.length <= 4096
    ? url.href
    : null;
}

function decodeFeedEntities(text: string) {
  return text.replace(
    /&(?:amp;)*(#(?:\d+|x[\da-f]+)|[a-z][\da-z]*);/giu,
    (original, entity: string) => {
      const encoded = `&${entity};`;
      // Attribute parsing leaves unknown names intact rather than decoding a prefix.
      const decoded = JSDOM.fragment(
        `<span title="${encoded}"></span>`,
      ).firstElementChild?.getAttribute("title");
      return decoded && decoded !== encoded ? decoded : original;
    },
  );
}

function feedContent(
  element: Element | undefined,
  atom: boolean,
  article: string,
  discussion?: { links: Set<string>; source: string },
) {
  if (!element) return { text: "", thumbnailUrl: null };
  const type = element.getAttribute("type")?.toLowerCase() || "text";
  if (
    atom &&
    (element.hasAttribute("src") ||
      ![
        "text",
        "text/plain",
        "html",
        "text/html",
        "xhtml",
        "application/xhtml+xml",
      ].includes(type))
  )
    return { text: "", thumbnailUrl: null };
  const text = element.textContent ?? "";
  const plain = atom && (type === "text" || type === "text/plain");
  const markup = element.childElementCount
    ? (element.cloneNode(true) as Element)
    : (!atom || type === "html" || type === "text/html") && text.includes("<")
      ? JSDOM.fragment(text.slice(0, 32_000))
      : undefined;
  let thumbnailUrl = null;
  if (markup) {
    for (const node of markup.querySelectorAll(
      "script, style, template, iframe",
    ))
      node.remove();
    if (discussion) {
      for (const link of markup.querySelectorAll("a[href]")) {
        if (!isDiscussionLink(link)) continue;
        const url = entryUrl(
          link.getAttribute("href"),
          element,
          discussion.source,
        );
        if (url && url !== article) discussion.links.add(url);
      }
    }
    thumbnailUrl = articleThumbnail(markup, article);
    const walker = markup.ownerDocument.createTreeWalker(markup, 4);
    while (walker.nextNode()) {
      walker.currentNode.textContent =
        walker.currentNode.textContent?.replace(/\s+/gu, " ") ?? "";
    }
    for (const node of markup.querySelectorAll(
      "p, div, li, ul, ol, blockquote, h1, h2, h3, br",
    )) {
      node.before("\n\n");
      node.after("\n\n");
    }
  }
  const extracted = markup?.textContent ?? text;
  const cleaned = (plain ? extracted : decodeFeedEntities(extracted))
    .trim()
    .replace(/[^\S\r\n]+/gu, " ")
    .replace(/\s*[\r\n]+\s*/gu, "\n\n")
    .slice(0, 8000)
    .trimEnd()
    .toWellFormed();
  return { text: cleaned, thumbnailUrl };
}

function isDiscussionLink(link: Element) {
  if (
    link.getAttribute("rel")?.toLowerCase().split(/\s+/).includes("replies")
  ) {
    return true;
  }
  const label = link.textContent?.trim() ?? "";
  if (/^(?:comments|discussion)$/i.test(label)) return true;
  // Some feeds put an explicitly labeled URL in the item HTML.
  const paragraph = link.parentElement;
  const text = paragraph?.textContent?.trim() ?? "";
  return (
    paragraph?.localName === "p" &&
    paragraph.children.length === 1 &&
    !!label &&
    text.endsWith(label) &&
    /^(?:comments|discussion)(?: url)?:$/i.test(
      text.slice(0, -label.length).trim(),
    )
  );
}

function imageEnclosure(node: Element) {
  return node.getAttribute("type")?.trim().toLowerCase().startsWith("image/");
}

function namespacedValue(node: Element, name: string, namespace: string) {
  return children(node, name)
    .find((child) => child.namespaceURI === namespace)
    ?.textContent?.trim();
}

function webLink(item: Element, atom: boolean, source: string) {
  for (const link of children(item, "link")) {
    if (atom && (link.getAttribute("rel") ?? "alternate") !== "alternate") {
      continue;
    }
    const url = entryUrl(
      atom ? link.getAttribute("href") : link.textContent,
      link,
      source,
    );
    if (url) return url;
  }
  return null;
}

function discussionCount(raw: string | null | undefined) {
  if (!raw || !/^\d+$/.test(raw.trim())) return null;
  const count = Number(raw);
  return count <= 2_147_483_647 ? count : null;
}

function feedByline(item: Element, channel: Element, atom: boolean) {
  if (atom) {
    for (const source of [item, field(item, "source"), channel]) {
      if (!source) continue;
      const names = children(source, "author")
        .map((author) => compact(value(author, "name"), 100))
        .filter(Boolean);
      if (names.length) return compact([...new Set(names)].join(", "), 300);
    }
    return null;
  }
  const author = value(item, "author");
  const name =
    namespacedValue(item, "creator", creatorNamespace) ||
    (/\(([^()]+)\)$/.exec(author)?.[1] ?? (author.includes("@") ? "" : author));
  return compact(name, 300) || null;
}

function feedTopics(item: Element, atom: boolean) {
  const topics = children(item, "category").map((category) =>
    compact(
      (atom
        ? category.getAttribute("label")?.trim() ||
          category.getAttribute("term")
        : category.textContent) ?? "",
      maxFeedTopicLength,
    ).trimEnd(),
  );
  return [...new Set(topics.filter(Boolean))].slice(0, 12);
}

function feedDiscussion(
  item: Element,
  atom: boolean,
  source: string,
  article: string,
) {
  if (atom) {
    for (const link of children(item, "link")) {
      const type = link
        .getAttribute("type")
        ?.split(";")[0]
        .trim()
        .toLowerCase();
      if (
        link.getAttribute("rel") !== "replies" ||
        (type && type !== "text/html" && type !== "application/xhtml+xml")
      )
        continue;
      const url = entryUrl(link.getAttribute("href"), link, source);
      if (url && url !== article) {
        return {
          discussionUrl: url,
          discussionCount:
            discussionCount(link.getAttributeNS(threadingNamespace, "count")) ??
            discussionCount(namespacedValue(item, "total", threadingNamespace)),
        };
      }
    }
    return { discussionUrl: null, discussionCount: null };
  }
  const comments = children(item, "comments").find(
    (node) => node.namespaceURI === item.namespaceURI,
  );
  const url = comments && entryUrl(comments.textContent, comments, source);
  return url && url !== article
    ? {
        discussionUrl: url,
        discussionCount: discussionCount(
          namespacedValue(item, "comments", slashNamespace),
        ),
      }
    : { discussionUrl: null, discussionCount: null };
}

function feedMedia(item: Element, atom: boolean, source: string) {
  const thumbnails = item.getElementsByTagNameNS(mediaNamespace, "thumbnail");
  const images = [
    ...item.getElementsByTagNameNS(mediaNamespace, "content"),
  ].filter(
    (node) => node.getAttribute("medium") === "image" || imageEnclosure(node),
  );
  const enclosures = children(item, atom ? "link" : "enclosure").filter(
    (node) =>
      imageEnclosure(node) &&
      (!atom || node.getAttribute("rel") === "enclosure"),
  );
  for (const node of [...thumbnails, ...images, ...enclosures]) {
    const url = entryUrl(
      node.getAttribute("url") ?? node.getAttribute("href"),
      node,
      source,
    );
    const thumbnail = thumbnailImageUrl(url, source);
    if (thumbnail) return thumbnail;
  }
  return null;
}

function feedText(
  item: Element,
  atom: boolean,
  article: string,
  source: string,
  discussionLinks?: Set<string>,
) {
  const discussion = discussionLinks
    ? { links: discussionLinks, source }
    : undefined;
  const description = feedContent(
    field(item, atom ? "summary" : "description"),
    atom,
    article,
    discussion,
  );
  const content = feedContent(
    atom
      ? field(item, "content")
      : children(item, "encoded").find(
          (node) => node.namespaceURI === rssContentNamespace,
        ),
    atom,
    article,
    discussion,
  );
  const summary = compact(description.text || content.text, 320);
  const reader = content.text || description.text;
  return {
    summary,
    readerText: reader === summary ? "" : reader,
    thumbnailUrl:
      feedMedia(item, atom, source) ??
      content.thumbnailUrl ??
      description.thumbnailUrl,
  };
}

function openFeedXml(source: Buffer) {
  // Feeds and subscription lists never need a DTD.
  if (/<!doctype/i.test(source.toString("latin1").replaceAll("\0", ""))) {
    throw new Error("Feed document types are unsupported.");
  }
  return new JSDOM(source, { contentType: "application/xml" });
}

export function parseOpml(source: Buffer) {
  const dom = openFeedXml(source);
  try {
    const root = dom.window.document.documentElement;
    const body =
      root.localName.toLowerCase() === "opml" ? field(root, "body") : undefined;
    if (!body) throw new Error("Expected an OPML subscription list.");
    const feeds = new Map<string, NewFeedSubscription>();
    let invalid = 0;
    let repeated = 0;
    const folders = new Map<Element, string>();
    for (const outline of body.querySelectorAll("outline")) {
      const parent = outline.parentElement
        ? (folders.get(outline.parentElement) ?? "")
        : "";
      const title =
        outline.getAttribute("title") || outline.getAttribute("text") || "";
      if (!outline.hasAttribute("xmlUrl") && !outline.hasAttribute("xmlurl")) {
        const name = compact(title.replaceAll("\0", ""), 160);
        folders.set(
          outline,
          compact([parent, name].filter(Boolean).join(" / "), 160).trimEnd(),
        );
        continue;
      }
      const url = subscriptionUrl(
        outline.getAttribute("xmlUrl") ?? outline.getAttribute("xmlurl"),
      );
      if (!url) invalid++;
      else if (feeds.has(url)) repeated++;
      else {
        feeds.set(url, {
          url,
          title: compact(title, 300),
          ...(parent ? { folder: parent } : {}),
        });
      }
    }
    return { feeds: [...feeds.values()], invalid, repeated };
  } finally {
    dom.window.close();
  }
}

export function parseFeed(source: Buffer, url: string) {
  const dom = openFeedXml(source);
  try {
    const root = dom.window.document.documentElement;
    const atom = root.localName === "feed";
    const rdf = root.localName === "RDF";
    const channel = atom
      ? root
      : root.localName === "rss" || rdf
        ? field(root, "channel")
        : undefined;
    if (!channel) throw new Error("Expected an RSS or Atom feed.");

    const entries: FeedEntry[] = [];
    const seen = new Set<string>();
    for (const child of children(
      rdf ? root : channel,
      atom ? "entry" : "item",
    ).slice(0, 200)) {
      const guid = value(child, atom ? "id" : "guid");
      const target =
        webLink(child, atom, url) ??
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
          ? value(child, "published")
          : value(child, "pubDate") || value(child, "date"),
      );
      const discussion = feedDiscussion(child, atom, url, target);
      const discussionLinks = new Set<string>();
      const text = feedText(
        child,
        atom,
        target,
        url,
        discussion.discussionUrl ? undefined : discussionLinks,
      );
      entries.push({
        key,
        url: target,
        ...discussion,
        discussionUrl:
          discussion.discussionUrl ??
          (discussionLinks.size === 1 ? [...discussionLinks][0] : null),
        byline: feedByline(child, channel, atom),
        topics: feedTopics(child, atom),
        title: compact(value(child, "title") || target, 500),
        ...text,
        publishedAt: Number.isFinite(date)
          ? new Date(date).toISOString()
          : null,
      });
    }
    const websiteUrl = webLink(channel, atom, url);
    const icon = atom
      ? (field(channel, "icon") ?? field(channel, "logo"))
      : field(field(channel, "image") ?? channel, "url");
    return {
      title: compact(value(channel, "title"), 300),
      description:
        compact(
          feedContent(
            field(channel, atom ? "subtitle" : "description"),
            atom,
            websiteUrl ?? url,
          ).text,
          360,
        ) || null,
      websiteUrl,
      iconUrl: icon ? entryUrl(icon.textContent, icon, url) : null,
      entries,
    };
  } finally {
    dom.window.close();
  }
}

export function discoverFeedLinks(
  source: Buffer,
  url: string,
  contentType: string,
) {
  // Parse advertised XHTML as HTML so discovery never processes XML declarations.
  const dom = new JSDOM(source, {
    url,
    virtualConsole: new VirtualConsole(),
    contentType: contentType.replace(/^application\/xhtml\+xml/i, "text/html"),
  });
  try {
    const { document } = dom.window;
    const links = new Map<string, string>();
    const candidates = [
      ...document.querySelectorAll('link[rel~="alternate"][href]'),
      ...document.querySelectorAll("a[href]"),
    ];
    for (const link of candidates) {
      const target = subscriptionUrl(
        URL.parse(link.getAttribute("href") ?? "", document.baseURI)?.href,
      );
      if (!target || target === url || links.has(target)) continue;
      const path = new URL(target).pathname;
      const type = link.getAttribute("type")?.split(";")[0].trim();
      const typed = /^(?:application\/(?:rss|atom|rdf)\+xml)$/i.test(
        type ?? "",
      );
      if (
        !typed &&
        (link.localName !== "a" ||
          !/(?:\.(?:rss|atom|xml)$|(?:^|[/_-])(?:rss|atom|feeds?)(?:[/_.-]|$))/i.test(
            path,
          ))
      )
        continue;
      links.set(
        target,
        compact(link.getAttribute("title") || link.textContent || "", 300),
      );
      if (links.size === 12) break;
    }
    return [...links]
      .map(([url, title]) => ({ url, title }))
      .filter(({ url }) => !/^\/(?:tag|tags)\//i.test(new URL(url).pathname))
      .slice(0, 6);
  } finally {
    dom.window.close();
  }
}
