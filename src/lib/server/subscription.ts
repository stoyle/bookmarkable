function pageType(type: unknown): boolean {
  return (
    typeof type === "string" &&
    /(?:Article|BlogPosting|WebPage|WebPageElement|CreativeWork)$/.test(type)
  );
}

function restricted(value: unknown) {
  return (
    value === false ||
    (typeof value === "string" && value.trim().toLowerCase() === "false")
  );
}

// Only follow page content. A paid offer, event or recommendation elsewhere
// on the page says nothing about access to the article itself.
function restrictedPage(root: unknown) {
  const pending: unknown[] = [root];
  while (pending.length) {
    const node = pending.pop();
    if (!node || typeof node !== "object") continue;
    if (Array.isArray(node)) {
      for (const item of node) pending.push(item);
      continue;
    }
    if ("@graph" in node) pending.push(node["@graph"]);
    if ("mainEntity" in node) pending.push(node.mainEntity);
    if ("@type" in node) {
      const type = node["@type"];
      if (!(Array.isArray(type) ? type.some(pageType) : pageType(type))) {
        continue;
      }
    }
    if ("isAccessibleForFree" in node && restricted(node.isAccessibleForFree)) {
      return true;
    }
    if ("hasPart" in node) pending.push(node.hasPart);
  }
  return false;
}

export function hasSubscriptionRestriction(document: Document) {
  for (const meta of document.querySelectorAll(
    'meta[itemprop~="isAccessibleForFree" i],meta[name="isAccessibleForFree" i]',
  )) {
    const scope = meta.closest("[itemscope]")?.getAttribute("itemtype");
    if (
      (!scope || scope.split(/\s+/).some(pageType)) &&
      restricted(meta.getAttribute("content"))
    )
      return true;
  }
  for (const script of document.querySelectorAll(
    'script[type^="application/ld+json" i]',
  )) {
    try {
      if (restrictedPage(JSON.parse(script.textContent ?? ""))) return true;
    } catch {
      // An invalid block should not mask restrictions in later blocks.
    }
  }
  return false;
}
