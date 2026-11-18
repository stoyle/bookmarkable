import type createDOMPurify from "dompurify";

export const publisherChrome = [
  'header:not(:is(main, article, [role="main"], [role="article"]) *)',
  'nav:not(:is(main, article, [role="main"], [role="article"]) *)',
  'footer:not(:is(article, [role="article"]) *)',
  '[role="banner"]:not(:is(main, article, [role="main"], [role="article"]) *)',
  '[role="navigation"]:not(:is(main, article, [role="main"], [role="article"]) *)',
  '[role="contentinfo"]',
].join(", ");

// NRK's scroll modules use scripts to switch panels and composite image layers.
const nrkIntro =
  '.article-feature__cover:has(> [data-show-background][class*="dhis__card--"])';
const nrkIllustration =
  'figure[class*="dhans__animasjonsscroll-figure--"]:has(> picture > img[data-layer-animation])';

const snapshotStyles = `
${publisherChrome} { display: none !important; }

${nrkIntro} > [class*="dhis__logo-wrapper--"] {
  position: static !important;
  margin: 0 !important;
  height: auto !important;
  padding: 1rem !important;
}
${nrkIntro} > [data-background-id] {
  contain: none !important;
  position: static !important;
  height: auto !important;
  margin: 0 !important;
  opacity: 1 !important;
}
${nrkIntro} > [data-background-id] > picture {
  display: block;
}
${nrkIntro} > [data-background-id] img {
  display: block !important;
  position: static !important;
  width: 100% !important;
  height: auto !important;
  max-height: min(58vh, 38rem) !important;
  object-fit: contain !important;
}
${nrkIntro} > [data-show-background],
${nrkIntro} > [data-show-background] [class*="dhis__title-layout--"] {
  display: block !important;
  height: auto !important;
  min-height: 0 !important;
  margin: 0 !important;
  padding: 1rem !important;
}
${nrkIntro} > [data-show-background][class*="dhis__title-card--"] {
  background-color: #141617 !important;
}
${nrkIntro} > [data-show-background] [class*="dhis__byline--"] {
  margin-block: 1rem 0 !important;
  padding: 0 !important;
}
${nrkIntro} > [data-show-background],
${nrkIntro} > [data-show-background] :is([class*="dhis__text-container--"], [class*="dhis__byline--"]) {
  opacity: 1 !important;
  animation: none !important;
  transition: none !important;
}
/* Keep the stills in normal flow when reduced motion is preferred. */
@media (prefers-reduced-motion: no-preference) {
  ${nrkIntro} {
    isolation: isolate;
  }
  ${nrkIntro} > [data-background-id] {
    position: sticky !important;
    top: 0 !important;
    height: 100vh !important;
    z-index: 0 !important;
  }
  ${nrkIntro} > [data-background-id] > picture,
  ${nrkIntro} > [data-background-id] img {
    height: 100% !important;
    max-height: none !important;
  }
  ${nrkIntro} > [data-show-background] {
    position: relative !important;
    display: grid !important;
    place-items: center;
    min-height: 65vh !important;
    margin-top: -45vh !important;
    z-index: 0 !important;
  }
  ${nrkIntro} > [data-show-background][class*="dhis__title-card--"] {
    background: none !important;
  }
  ${nrkIntro} > [data-show-background] [class*="dhis__title-layout--"] {
    background: rgb(20 22 23 / 86%);
  }
}
${nrkIllustration} {
  display: grid !important;
  height: auto !important;
}
${nrkIllustration} > picture {
  grid-area: 1 / 1;
  min-width: 0;
}
${nrkIllustration} > picture > img[data-layer-animation] {
  display: block;
  width: 100%;
  height: auto;
}
`;

export function styleOriginalSnapshot(html: string) {
  return html.replace(
    /<\/head>/i,
    () => `<style>${snapshotStyles}</style></head>`,
  );
}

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
