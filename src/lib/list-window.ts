// Keep enough overlap to preserve the visible rows in either direction.
// Three batches also keep bulk selection below the server's 100-item limit.
const maxSpan = 3;

export function listSpan(query: Pick<URLSearchParams, "get">) {
  const value = Number(query.get("span"));
  return Number.isInteger(value) && value > 0 && value <= maxSpan ? value : 1;
}

export function listWindowUrl(path: string, span: number) {
  if (span <= 1) return path;
  return path + (path.includes("?") ? "&" : "?") + "span=" + span;
}

export function shiftListWindow(page: number, span: number, direction: -1 | 1) {
  const first = direction < 0 ? page - 1 : span === maxSpan ? page + 1 : page;
  return { page: Math.max(1, first), span: Math.min(maxSpan, span + 1) };
}
