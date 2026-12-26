import { commandPaletteEvent } from "../navigation-commands.ts";
import {
  assetModes,
  feedFrameFailureEvent,
  feedFrameReadyEvent,
} from "../reader-assets.ts";
import { readerFrameSwipeEvent, readerSwipe } from "../reader-swipe.ts";
import {
  feedBookmarkKeys,
  readerNeighborKeys,
  savedReaderFrameKeys,
} from "../shortcuts.ts";

const modeKeys = assetModes.map(({ shortcut }) => shortcut);

export function attachReaderFrameTracking(
  html: string,
  origin: string,
  nonce: string,
  missingAssets = false,
  fitProxiedPhotos = false,
  archiveRestriction?: string,
) {
  const source = JSON.stringify(origin).replaceAll("<", "\\u003c");
  const initial = JSON.stringify({
    missingAssets,
    archiveRestriction,
  }).replaceAll("<", "\\u003c");
  const script = `<script nonce="${nonce}">(() => {
    const origin = ${source};
    ${forwardShortcuts([...modeKeys, ...savedReaderFrameKeys], "origin")}
    ${forwardSwipes("origin")}
    if (${fitProxiedPhotos}) {
      for (const photo of document.querySelectorAll("img[data-bookmarkable-photo]")) {
        const fit = () => {
          if (photo.naturalWidth && photo.naturalHeight) {
            photo.style.setProperty("aspect-ratio", photo.naturalWidth + " / " + photo.naturalHeight, "important");
          }
        };
        photo.addEventListener("load", fit);
        fit();
      }
    }
    let previousExtent = -1;
    function measure(kind) {
      const root = document.scrollingElement;
      if (!root) return;
      const extent = Math.max(0, root.scrollHeight - root.clientHeight);
      if (kind === "layout" && extent === previousExtent) return;
      previousExtent = extent;
      parent.postMessage({
        type: "bookmarkable-position", kind,
        offset: Math.max(0, Math.round(root.scrollTop)), extent,
        ...(kind === "initial" ? ${initial} : {})
      }, origin);
    }
    addEventListener("message", event => {
      if (event.source !== parent || event.origin !== origin) return;
      if (event.data?.type === "bookmarkable-measure") measure("initial");
      if (event.data?.type === "bookmarkable-scroll-top") {
        scrollTo({ top: 0, behavior: "instant" });
        measure("scroll");
      }
      if (event.data?.type === "bookmarkable-restore" && Number.isSafeInteger(event.data.offset)) {
        scrollTo({ top: event.data.offset, behavior: "instant" });
        measure("restored");
      }
    });
    addEventListener("scroll", () => measure("scroll"), { passive: true });
    addEventListener("resize", () => measure("layout"));
    const resize = new ResizeObserver(() => measure("layout"));
    resize.observe(document.body);
    measure("initial");
  })();</script>`;
  return html.replace(/<\/body>\s*(?=<\/html>\s*$)/i, () => script + "</body>");
}

export function attachFeedFrameShortcuts(
  html: string,
  origin: string,
  nonce: string,
  {
    failure,
    archiveRestriction,
  }: {
    failure?: { itemId: string; error: string; publisherRestriction?: string };
    archiveRestriction?: string;
  } = {},
) {
  const target = JSON.stringify(origin).replaceAll("<", "\\u003c");
  const keys = [
    ...modeKeys,
    ...readerNeighborKeys,
    "n",
    "p",
    "m",
    "o",
    ...Object.values(feedBookmarkKeys),
    "Escape",
    "?",
  ];
  const message = JSON.stringify(
    failure
      ? { ...failure, type: feedFrameFailureEvent }
      : { type: feedFrameReadyEvent, archiveRestriction },
  ).replaceAll("<", "\\u003c");
  const script = `<script nonce="${nonce}">${forwardShortcuts(keys, target)}
    ${forwardSwipes(target)}
    parent.postMessage(${message}, ${target});${
      failure
        ? ""
        : `addEventListener("message", event => {
          if (event.source !== parent || event.origin !== ${target}) return;
          if (event.data?.type === "bookmarkable-scroll-top") {
            scrollTo({ top: 0, behavior: "instant" });
          }
        });
        addEventListener("scroll", () => {
          const root = document.scrollingElement;
          if (!root) return;
          parent.postMessage({
            type: "bookmarkable-position", kind: "scroll",
            offset: Math.max(0, Math.round(root.scrollTop)),
            extent: Math.max(0, root.scrollHeight - root.clientHeight)
          }, ${target});
        }, { passive: true });`
    }</script>`;
  return html.replace(/<\/body>\s*(?=<\/html>\s*$)/i, () => script + "</body>");
}

function forwardSwipes(target: string) {
  return `(${readerSwipe.toString()})(document.documentElement, direction => {
    parent.postMessage({ type: ${JSON.stringify(
      readerFrameSwipeEvent,
    )}, direction }, ${target});
    return true;
  });`;
}

function forwardShortcuts(keys: readonly string[], target: string) {
  return `addEventListener("keydown", event => {
    if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey) return;
    if (event.key.toLowerCase() === "k" && !event.shiftKey && event.metaKey !== event.ctrlKey) {
      event.preventDefault();
      parent.postMessage({ type: ${JSON.stringify(
        commandPaletteEvent,
      )} }, ${target});
      return;
    }
    if (!${JSON.stringify(keys)}.includes(event.key) ||
      event.ctrlKey || event.metaKey || (event.shiftKey && event.key !== "?")) return;
    if (event.key.startsWith("Arrow") && getSelection()?.isCollapsed === false) return;
    event.preventDefault();
    parent.postMessage({ type: "bookmarkable-reader-shortcut", key: event.key }, ${target});
  });`;
}
