import { commandPaletteEvent } from "../navigation-commands.ts";
import {
  assetModes,
  feedFrameFailureEvent,
  originalFrameReadyEvent,
} from "../reader-assets.ts";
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
) {
  const source = JSON.stringify(origin).replaceAll("<", "\\u003c");
  const script = `<script nonce="${nonce}">(() => {
    const origin = ${source};
    ${forwardShortcuts([...modeKeys, ...savedReaderFrameKeys], "origin")}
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
        ...(kind === "initial" ? { missingAssets: ${missingAssets} } : {})
      }, origin);
    }
    addEventListener("message", event => {
      if (event.source !== parent || event.origin !== origin) return;
      if (event.data?.type === "bookmarkable-measure") measure("initial");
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
  return attachOriginalReady(
    html.replace(/<\/body>\s*(?=<\/html>\s*$)/i, () => script + "</body>"),
    source,
    nonce,
  );
}

export function attachFeedFrameShortcuts(
  html: string,
  origin: string,
  nonce: string,
  failure?: { itemId: string; error: string; publisherRestriction?: string },
) {
  const target = JSON.stringify(origin).replaceAll("<", "\\u003c");
  const keys = [
    ...modeKeys,
    ...readerNeighborKeys,
    "n",
    "p",
    "m",
    "o",
    "l",
    ...Object.values(feedBookmarkKeys),
    "Escape",
    "?",
  ];
  const message = failure
    ? JSON.stringify({ ...failure, type: feedFrameFailureEvent }).replaceAll(
      "<",
      "\\u003c",
    )
    : undefined;
  const script = `<script nonce="${nonce}">${forwardShortcuts(keys, target)}${
    message
      ? `parent.postMessage(${message}, ${target});`
      : `addEventListener("scroll", () => {
          if (!matchMedia("(max-width: 700px)").matches) return;
          const root = document.scrollingElement;
          if (!root) return;
          parent.postMessage({
            type: "bookmarkable-position", kind: "scroll",
            offset: Math.max(0, Math.round(root.scrollTop)),
            extent: Math.max(0, root.scrollHeight - root.clientHeight)
          }, ${target});
        }, { passive: true });`
  }</script>`;
  const document = html.replace(
    /<\/body>\s*(?=<\/html>\s*$)/i,
    () => script + "</body>",
  );
  return failure ? document : attachOriginalReady(document, target, nonce);
}

function attachOriginalReady(html: string, target: string, nonce: string) {
  // A stylesheet or image can delay the frame's load event and body scripts.
  // Observe the article arriving from a script ahead of publisher resources.
  const script = `<script nonce="${nonce}">(() => {
    const observer = new MutationObserver(() => {
      if (!document.body?.firstElementChild) return;
      observer.disconnect();
      parent.postMessage({ type: ${
    JSON.stringify(originalFrameReadyEvent)
  } }, ${target});
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  })();</script>`;
  return html.replace(/<head>/i, (head) => head + script);
}

function forwardShortcuts(keys: readonly string[], target: string) {
  return `addEventListener("keydown", event => {
    if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey) return;
    if (event.key.toLowerCase() === "k" && !event.shiftKey && event.metaKey !== event.ctrlKey) {
      event.preventDefault();
      parent.postMessage({ type: ${
    JSON.stringify(commandPaletteEvent)
  } }, ${target});
      return;
    }
    if (!${JSON.stringify(keys)}.includes(event.key) ||
      event.ctrlKey || event.metaKey || (event.shiftKey && event.key !== "?")) return;
    if (event.key.startsWith("Arrow") && getSelection()?.isCollapsed === false) return;
    event.preventDefault();
    parent.postMessage({ type: "bookmarkable-reader-shortcut", key: event.key }, ${target});
  });`;
}
