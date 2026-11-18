export type LibraryView = "library" | "queue" | "archive" | "trash";

export function libraryView(value: string | null): LibraryView {
  return value === "queue" || value === "archive" || value === "trash"
    ? value
    : "library";
}

export function libraryQuery(value: string) {
  return value.replaceAll("\0", "").trim().slice(0, 300);
}

export function libraryUrl({
  view = "library",
  query = "",
  tag = "",
  page = 1,
}: {
  view?: LibraryView;
  query?: string;
  tag?: string;
  page?: number;
} = {}) {
  const params = new URLSearchParams();
  if (view !== "library") params.set("view", view);
  if (query) params.set("q", query);
  if (tag) params.set("tag", tag);
  if (page > 1) params.set("page", String(page));
  return params.size ? `/?${params}` : "/";
}

export function libraryReturn(input: unknown) {
  if (
    typeof input !== "string" || input.length > 1200 || !input.startsWith("/?")
  ) return "/";
  const params = new URLSearchParams(input.slice(2));
  return libraryUrl({
    view: libraryView(params.get("view")),
    query: (params.get("q") || "").slice(0, 300),
    tag: (params.get("tag") || "").slice(0, 40),
    page: Number(params.get("page")) || 1,
  });
}

export const snippetStart = "\uE000";
export const snippetEnd = "\uE001";
