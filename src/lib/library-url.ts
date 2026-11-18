export type LibraryView = "library" | "queue" | "archive" | "trash";
export type ReadingStatus = "" | "read" | "unread";
export type LibrarySort = "" | "oldest";

export interface LibraryFilters {
  view: LibraryView;
  query: string;
  tag: string;
  host: string;
  status: ReadingStatus;
  sort: LibrarySort;
  page: number;
}

export function libraryView(value: string | null): LibraryView {
  return value === "queue" || value === "archive" || value === "trash"
    ? value
    : "library";
}

export function libraryQuery(value: string) {
  return value.replaceAll("\0", "").trim().slice(0, 300);
}

export function readLibraryFilters(params: URLSearchParams): LibraryFilters {
  const view = libraryView(params.get("view"));
  const status = params.get("status");
  const page = Number(params.get("page"));
  return {
    view,
    query: libraryQuery(params.get("q") || ""),
    tag: (params.get("tag") || "").replaceAll("\0", "").trim().toLowerCase()
      .slice(0, 40),
    host: (params.get("host") || "").replaceAll("\0", "").trim().toLowerCase()
      .slice(0, 253),
    status: view !== "queue" && (status === "read" || status === "unread")
      ? status
      : "",
    sort: view === "queue" && params.get("sort") === "oldest" ? "oldest" : "",
    page: Number.isSafeInteger(page) && page > 0 && page <= 10_000 ? page : 1,
  };
}

export function libraryUrl({
  view = "library",
  query = "",
  tag = "",
  host = "",
  status = "",
  sort = "",
  page = 1,
}: Partial<LibraryFilters> = {}) {
  const params = new URLSearchParams();
  if (view !== "library") params.set("view", view);
  if (query) params.set("q", query);
  if (tag) params.set("tag", tag);
  if (host) params.set("host", host);
  if (status && view !== "queue") params.set("status", status);
  if (sort && view === "queue") params.set("sort", sort);
  if (page > 1) params.set("page", String(page));
  return params.size ? `/?${params}` : "/";
}

export function libraryReturn(input: unknown) {
  if (
    typeof input !== "string" || input.length > 8000 || !input.startsWith("/?")
  ) return "/";
  return libraryUrl(readLibraryFilters(new URLSearchParams(input.slice(2))));
}

export function readerUrl(
  id: string,
  from: string,
  resume = false,
) {
  const params = new URLSearchParams();
  if (from !== "/") params.set("from", from);
  if (resume) {
    params.set("style", "reader");
    params.set("resume", "1");
  }
  return `/read/${id}${params.size ? `?${params}` : ""}`;
}

export const snippetStart = "\uE000";
export const snippetEnd = "\uE001";
