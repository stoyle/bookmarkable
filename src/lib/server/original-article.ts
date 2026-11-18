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
const nrkFourSceneIntro = nrkIntro +
  ':has(> [data-show-background="3"][class*="dhis__title-card--"])' +
  ':not(:has(> [data-background-id]:not([data-background-id="0"], [data-background-id="1"], [data-background-id="2"], [data-background-id="3"])))';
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
/* In browsers with view timelines, overlap the scenes and fade each image
   in as its caption approaches the center of the viewport. */
@supports (animation-timeline: view()) and (timeline-scope: --bookmarkable-nrk-1) {
  @media (prefers-reduced-motion: no-preference) {
    ${nrkFourSceneIntro} {
      timeline-scope: --bookmarkable-nrk-1, --bookmarkable-nrk-2, --bookmarkable-nrk-3;
    }
    ${nrkFourSceneIntro} > [class*="dhis__logo-wrapper--"] {
      position: sticky !important;
      top: 0;
      z-index: 1;
      box-sizing: border-box;
      height: 52px !important;
      margin-bottom: -52px !important;
    }
    ${nrkFourSceneIntro} > [data-background-id] ~ [data-background-id] {
      margin-top: -100vh !important;
      background: transparent !important;
    }
    ${nrkFourSceneIntro} > [data-background-id] img {
      object-fit: cover !important;
    }
    ${nrkFourSceneIntro} > [data-background-id][class*="dhis__horizontal-contain--"] img {
      object-fit: contain !important;
    }
    ${nrkFourSceneIntro} > [data-background-id] ~ [data-background-id] > picture {
      background: #141617;
      opacity: 0;
      animation: bookmarkable-nrk-scene auto linear both;
      animation-timeline: var(--bookmarkable-nrk-timeline, none);
      animation-range: var(--bookmarkable-nrk-range, cover 33% cover 46%);
    }
    ${nrkFourSceneIntro} > [data-show-background] {
      display: block !important;
      min-height: calc(50vh + 3rem) !important;
      margin-top: 0 !important;
      padding: 0 1rem !important;
    }
    ${nrkFourSceneIntro} > [data-show-background="0"] {
      margin-top: -50vh !important;
    }
    ${nrkFourSceneIntro} > [data-show-background] p {
      transform: translateY(-50%);
    }
    ${nrkFourSceneIntro} > [data-show-background] p > span {
      animation: bookmarkable-nrk-caption auto linear both;
      animation-timeline: view();
      animation-range: cover 28% cover 72%;
    }
    ${nrkFourSceneIntro} > [data-show-background] [class*="dhis__title-layout--"] {
      background: transparent;
      text-shadow: 0 2px 10px #000;
    }
    ${nrkFourSceneIntro} > [data-background-id="1"] {
      --bookmarkable-nrk-timeline: --bookmarkable-nrk-1;
    }
    ${nrkFourSceneIntro} > [data-background-id="2"] {
      --bookmarkable-nrk-timeline: --bookmarkable-nrk-2;
    }
    ${nrkFourSceneIntro} > [data-background-id="3"] {
      --bookmarkable-nrk-timeline: --bookmarkable-nrk-3;
      --bookmarkable-nrk-range: cover 17% cover 25%;
    }
    ${nrkFourSceneIntro} > [data-background-id="3"] img {
      filter: brightness(.45);
    }
    ${nrkFourSceneIntro} > [data-show-background="3"] [class*="dhis__byline--"]:not(:empty) {
      margin-top: clamp(1rem, 15vh, 8rem) !important;
    }
    ${nrkFourSceneIntro} > [data-show-background="1"] p {
      view-timeline-name: --bookmarkable-nrk-1;
    }
    ${nrkFourSceneIntro} > [data-show-background="2"] p {
      view-timeline-name: --bookmarkable-nrk-2;
    }
    ${nrkFourSceneIntro} > [data-show-background="3"] {
      view-timeline-name: --bookmarkable-nrk-3;
    }
  }
}
@keyframes bookmarkable-nrk-scene {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes bookmarkable-nrk-caption {
  0%, 100% { opacity: .1; }
  36%, 64% { opacity: 1; }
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
