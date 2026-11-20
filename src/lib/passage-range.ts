export function selectedPassage(
  root: HTMLElement,
  selection: Selection | null,
) {
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (
    !root.contains(range.startContainer) || !root.contains(range.endContainer)
  ) {
    return null;
  }

  const quote = range.toString();
  if (!quote.trim()) return null;
  const prefix = root.ownerDocument.createRange();
  prefix.selectNodeContents(root);
  prefix.setEnd(range.startContainer, range.startOffset);
  const start = prefix.toString().length;
  return { quote, start, end: start + quote.length };
}

export function passageRange(
  root: HTMLElement,
  start: number,
  end: number,
  quote: string,
) {
  if (root.textContent?.slice(start, end) !== quote) return null;
  const document = root.ownerDocument;
  const nodes = document.createTreeWalker(
    root,
    document.defaultView?.NodeFilter.SHOW_TEXT ?? 4,
  );
  const range = document.createRange();
  let position = 0;
  let hasStart = false;

  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    const next = position + (node.nodeValue?.length ?? 0);
    if (!hasStart && start < next) {
      range.setStart(node, start - position);
      hasStart = true;
    }
    if (hasStart && end <= next) {
      range.setEnd(node, end - position);
      return range;
    }
    position = next;
  }
  return null;
}

export function passageEdge(range: Range, atStart = false) {
  const rects = Array.from(range.getClientRects()).filter((rect) =>
    rect.width > 0 && rect.height > 0
  );
  return atStart ? rects[0] : rects.at(-1);
}
