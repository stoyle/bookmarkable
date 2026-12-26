export function selectedPassage(
  root: HTMLElement,
  selection: Selection | null,
) {
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (
    !root.contains(range.startContainer) ||
    !root.contains(range.endContainer)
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
  const rects = Array.from(range.getClientRects()).filter(
    (rect) => rect.width > 0 && rect.height > 0,
  );
  return atStart ? rects[0] : rects.at(-1);
}

// A range spanning elements also reports their border boxes. Use only text
// fragments so clicking empty space beside a highlighted paragraph does nothing.
export function* passageTextRanges(range: Range) {
  const { startContainer, endContainer, startOffset, endOffset } = range;
  const document = startContainer.ownerDocument;
  if (!document) return;
  const walker = document.createTreeWalker(range.commonAncestorContainer, 4);
  walker.currentNode = startContainer;
  for (let node: Node | null = startContainer; node; node = walker.nextNode()) {
    const fragment = document.createRange();
    fragment.setStart(node, node === startContainer ? startOffset : 0);
    fragment.setEnd(
      node,
      node === endContainer ? endOffset : (node.textContent?.length ?? 0),
    );
    if (!fragment.collapsed) yield fragment;
    if (node === endContainer) break;
  }
}

export function passageRangeContainsPoint(range: Range, x: number, y: number) {
  if (!passageContainsPoint(range.getClientRects(), x, y)) return false;
  if (range.startContainer === range.endContainer) return true;
  for (const fragment of passageTextRanges(range)) {
    if (passageContainsPoint(fragment.getClientRects(), x, y)) return true;
  }
  return false;
}

export function passageContainsPoint(
  rects: Iterable<Pick<DOMRectReadOnly, "left" | "right" | "top" | "bottom">>,
  x: number,
  y: number,
) {
  for (const { left, right, top, bottom } of rects) {
    if (x >= left && x < right && y >= top && y < bottom) return true;
  }
  return false;
}

export function passagePopoverPosition(
  point: { x: number; y: number },
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
) {
  const gap = 8;
  const x = Math.min(point.x + gap, viewportWidth - width - gap);
  const below = point.y + gap;
  const y =
    below + height <= viewportHeight - gap
      ? below
      : Math.min(point.y - gap - height, viewportHeight - height - gap);
  return { x: Math.max(gap, x), y: Math.max(gap, y) };
}
