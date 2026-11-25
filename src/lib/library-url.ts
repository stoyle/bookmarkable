import type { ReaderStyle } from "./reader-style.ts";

export type LibraryView = "library" | "queue" | "starred" | "trash";
export type ReadingStatus = "" | "read" | "unread";
export type LibrarySort = "" | "oldest";

export interface LibraryFilters {
  view: LibraryView;
  query: string;
  tags: string[];
  host: string;
  status: ReadingStatus;
  sort: LibrarySort;
  page: number;
}

const libraryPaths = {
  library: "/library",
  queue: "/read-later",
  starred: "/starred",
  trash: "/trash",
} as const satisfies Record<LibraryView, string>;

export function libraryViewForPath(pathname: string) {
  return (Object.keys(libraryPaths) as LibraryView[]).find((view) =>
    libraryPaths[view] === pathname
  );
}

type LibraryLocation = {
  pathname: string;
  searchParams: Pick<URLSearchParams, "get" | "getAll" | "has">;
};

function libraryView({ pathname, searchParams }: LibraryLocation) {
  if (pathname !== "/") return libraryViewForPath(pathname);
  const legacy = searchParams.get("view");
  return legacy === "queue" || legacy === "starred" || legacy === "trash"
    ? legacy
    : "library";
}

export function libraryDestination(url: LibraryLocation) {
  return libraryView(url) ??
    (url.pathname === "/feeds" || url.pathname.startsWith("/feeds/")
      ? "feeds"
      : "more");
}

export function libraryQuery(value: string) {
  return value.replaceAll("\0", "").trim().slice(0, 300);
}

export function readLibraryFilters(url: LibraryLocation): LibraryFilters {
  const view = libraryView(url) ?? "library";
  const params = url.searchParams;
  const status = params.get("status");
  const page = Number(params.get("page"));
  return {
    view,
    query: libraryQuery(params.get("q") || ""),
    tags: [
      ...new Set(
        params.getAll("tag").map((tag) =>
          tag.replaceAll("\0", "").trim().toLowerCase().slice(0, 40)
        ).filter(Boolean),
      ),
    ].slice(0, 20),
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
  tags = [],
  host = "",
  status = "",
  sort = "",
  page = 1,
}: Partial<LibraryFilters> = {}) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  for (const tag of tags) params.append("tag", tag);
  if (host) params.set("host", host);
  if (status && view !== "queue") params.set("status", status);
  if (sort && view === "queue") params.set("sort", sort);
  if (page > 1) params.set("page", String(page));
  return libraryPaths[view] + (params.size ? `?${params}` : "");
}

export function legacyLibraryRedirect(
  url: LibraryLocation & { search: string },
) {
  if (url.pathname === "/" && !url.search) return libraryUrl({ view: "queue" });
  if (url.pathname === "/" || url.searchParams.has("view")) {
    return libraryUrl(readLibraryFilters(url));
  }
}

export function libraryReturnFilters(input: unknown) {
  if (
    typeof input !== "string" || input.length > 8000 ||
    !input.startsWith("/") ||
    input.startsWith("//") || input.startsWith("/\\")
  ) return;
  const origin = "https://bookmarkable.invalid";
  const url = URL.parse(input, origin);
  if (url?.origin === origin && libraryView(url)) {
    return readLibraryFilters(url);
  }
}

export function libraryReturn(input: unknown) {
  return libraryUrl(libraryReturnFilters(input));
}

export function readerUrl(
  id: string,
  from: string,
  resume?: ReaderStyle,
) {
  const params = new URLSearchParams();
  if (from !== "/" && from !== libraryPaths.library) params.set("from", from);
  if (resume) {
    if (resume === "reader") params.set("assets", "private");
    params.set("resume", "1");
  }
  return `/read/${id}${params.size ? `?${params}` : ""}`;
}

export const snippetStart = "\uE000";
export const snippetEnd = "\uE001";
