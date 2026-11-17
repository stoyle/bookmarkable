import type createDOMPurify from "dompurify";

export const publisherChrome = [
  'header:not(:is(main, article, [role="main"], [role="article"]) *)',
  'nav:not(:is(main, article, [role="main"], [role="article"]) *)',
  'footer:not(:is(article, [role="article"]) *)',
  '[role="banner"]:not(:is(main, article, [role="main"], [role="article"]) *)',
  '[role="navigation"]:not(:is(main, article, [role="main"], [role="article"]) *)',
  '[role="contentinfo"]',
].join(", ");

export function originalArticle(
  document: Document,
  purifier: ReturnType<typeof createDOMPurify>,
  url: string,
) {
  const copy = document.cloneNode(true) as Document;

  for (const element of copy.querySelectorAll(publisherChrome)) {
    element.remove();
  }

  for (const link of copy.querySelectorAll("link")) {
    if (link.rel.toLowerCase() !== "stylesheet") link.remove();
  }

  const cleaned = purifier.sanitize(copy.documentElement.outerHTML, {
    WHOLE_DOCUMENT: true,
    RETURN_DOM: true,
    USE_PROFILES: { html: true },
    ADD_TAGS: ["link", "style"],
    ADD_ATTR: [
      "rel",
      "media",
      "crossorigin",
      "integrity",
      "srcset",
      "sizes",
      "loading",
      "decoding",
    ],
    FORBID_TAGS: [
      "base",
      "meta",
      "script",
      "noscript",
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
    ],
    FORBID_ATTR: [
      "autofocus",
      "contenteditable",
      "ping",
      "download",
      "referrerpolicy",
    ],
  });

  if (cleaned.nodeName !== "HTML") return null;
  const snapshot = cleaned as HTMLElement;
  const head = snapshot.querySelector("head");
  if (!head) return null;

  const base = snapshot.ownerDocument.createElement("base");
  base.href = url;
  const viewport = snapshot.ownerDocument.createElement("meta");
  viewport.name = "viewport";
  viewport.content = "width=device-width, initial-scale=1";
  head.prepend(base, viewport);

  for (const link of snapshot.querySelectorAll("a[href]")) {
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
  }

  return "<!doctype html>\n" + snapshot.outerHTML;
}
