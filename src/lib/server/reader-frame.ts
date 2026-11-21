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
  return html.replace(/<\/body>\s*(?=<\/html>\s*$)/i, () => script + "</body>");
}

export function attachFeedFrameShortcuts(
  html: string,
  origin: string,
  nonce: string,
) {
  const target = JSON.stringify(origin).replaceAll("<", "\\u003c");
  const script =
    `<script nonce="${nonce}">addEventListener("keydown", event => {
    if (!["n", "p", "m", "o", "Escape", "?"].includes(event.key) ||
      event.defaultPrevented || event.isComposing || event.repeat || event.altKey ||
      event.ctrlKey || event.metaKey || (event.shiftKey && event.key !== "?")) return;
    event.preventDefault();
    parent.postMessage({ type: "bookmarkable-feed-shortcut", key: event.key }, ${target});
  });</script>`;
  return html.replace(/<\/body>\s*(?=<\/html>\s*$)/i, () => script + "</body>");
}
