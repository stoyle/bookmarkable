import { listSpan, listWindowUrl } from "./list-window.ts";
import type { ReaderStyle } from "./reader-style.ts";

const libraryViews = ["library", "queue", "starred", "trash"] as const;
export type LibraryView = (typeof libraryViews)[number];
export type ReadingStatus = "" | "read" | "unread";
export type LibrarySort = "" | "oldest";

export interface LibraryFilters {
  view: LibraryView;
  collection?: string;
  tree?: boolean;
  layout?: "bookmarks";
  pinPage?: number;
  older?: boolean;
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
  return libraryViews.find((view) => libraryPaths[view] === pathname);
}

type LibraryLocation = {
  pathname: string;
  searchParams: Pick<URLSearchParams, "get" | "getAll">;
};

export function libraryDestination({ pathname }: Pick<URL, "pathname">) {
  return (
    libraryViewForPath(pathname) ??
    (pathname === "/feeds" || pathname.startsWith("/feeds/") ? "feeds" : "more")
  );
}

export function libraryQuery(value: string) {
  return value.replaceAll("\0", "").trim().slice(0, 300);
}

export function readLibraryFilters(url: LibraryLocation): LibraryFilters {
  return readFilters(
    url.searchParams,
    libraryViewForPath(url.pathname) ?? "library",
  );
}

function readFilters(
  params: LibraryLocation["searchParams"],
  view: LibraryView,
): LibraryFilters {
  const collection = params.get("collection") ?? "";
  const tree = params.get("tree");
  const status = params.get("status");
  const page = Number(params.get("page"));
  const pinPage = Number(params.get("pins"));
  return {
    view,
    ...(view === "library" &&
    /^(?:unfiled|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i.test(collection)
      ? {
          collection: collection.toLowerCase(),
          ...(collection !== "unfiled" && (tree === "1" || tree === "0")
            ? { tree: tree === "1" }
            : {}),
        }
      : {}),
    ...(view === "library" && params.get("layout") === "bookmarks"
      ? { layout: "bookmarks" }
      : {}),
    ...(view === "library" &&
    params.get("layout") === "bookmarks" &&
    Number.isInteger(pinPage) &&
    pinPage > 1 &&
    pinPage <= 10000
      ? { pinPage }
      : {}),
    ...(view === "library" &&
    params.get("layout") === "bookmarks" &&
    params.get("older") === "0"
      ? { older: false }
      : {}),
    query: libraryQuery(params.get("q") || ""),
    tags: [
      ...new Set(
        params
          .getAll("tag")
          .map((tag) =>
            tag.replaceAll("\0", "").trim().toLowerCase().slice(0, 40),
          )
          .filter(Boolean),
      ),
    ].slice(0, 20),
    host: (params.get("host") || "")
      .replaceAll("\0", "")
      .trim()
      .toLowerCase()
      .slice(0, 253),
    status:
      view !== "queue" && (status === "read" || status === "unread")
        ? status
        : "",
    sort: view === "queue" && params.get("sort") === "oldest" ? "oldest" : "",
    page: Number.isSafeInteger(page) && page > 0 && page <= 10_000 ? page : 1,
  };
}

export function libraryUrl({
  view = "library",
  collection,
  tree,
  layout,
  pinPage = 1,
  older = true,
  query = "",
  tags = [],
  host = "",
  status = "",
  sort = "",
  page = 1,
}: Partial<LibraryFilters> = {}) {
  const params = new URLSearchParams();
  if (layout === "bookmarks" && view === "library")
    params.set("layout", layout);
  if (view === "library" && layout === "bookmarks" && pinPage > 1)
    params.set("pins", String(pinPage));
  if (
    view === "library" &&
    layout === "bookmarks" &&
    !older &&
    !collection &&
    page === 1
  )
    params.set("older", "0");
  if (collection && view === "library") {
    params.set("collection", collection);
    if (collection !== "unfiled" && tree !== undefined)
      params.set("tree", tree ? "1" : "0");
  }
  if (query) params.set("q", query);
  for (const tag of tags) params.append("tag", tag);
  if (host) params.set("host", host);
  if (status && view !== "queue") params.set("status", status);
  if (sort && view === "queue") params.set("sort", sort);
  if (page > 1) params.set("page", String(page));
  return libraryPaths[view] + (params.size ? `?${params}` : "");
}

export function libraryReturnFilters(input: unknown) {
  if (
    typeof input !== "string" ||
    input.length > 8000 ||
    !input.startsWith("/") ||
    input.startsWith("//") ||
    input.startsWith("/\\")
  )
    return;
  const origin = "https://bookmarkable.invalid";
  const url = URL.parse(input, origin);
  if (url?.origin !== origin) return;
  // Saved searches and existing reader links may still contain the old path.
  if (url.pathname === "/") {
    const view = libraryViews.find(
      (view) => view === url.searchParams.get("view"),
    );
    return readFilters(url.searchParams, view ?? "library");
  }
  if (libraryViewForPath(url.pathname)) return readLibraryFilters(url);
}

export function libraryReturn(input: unknown) {
  const filters = libraryReturnFilters(input);
  if (!filters || typeof input !== "string") return libraryUrl();
  const query = new URL(input, "https://bookmarkable.invalid").searchParams;
  return listWindowUrl(libraryUrl(filters), listSpan(query));
}

export function readerReturn(input: string | null) {
  if (input && input.length <= 8000 && input.startsWith("/feeds")) {
    const url = URL.parse(input, "https://bookmarkable.invalid");
    if (
      url &&
      (url.pathname === "/feeds" ||
        url.pathname === "/feeds/reading" ||
        /^\/feeds\/read\/[a-f0-9-]{36}$/i.test(url.pathname))
    ) {
      const query = new URLSearchParams();
      for (const key of [
        "feed",
        "folder",
        "topic",
        "hidden",
        "view",
        "date",
        "tz",
        "page",
        "listAt",
        "listAnchor",
        "reading",
        "assets",
        "article",
        "resume",
      ]) {
        const value = url.searchParams.get(key);
        if (value !== null) query.set(key, value);
      }
      const span = listSpan(url.searchParams);
      if (span > 1) query.set("span", String(span));
      const anchor =
        url.pathname === "/feeds/reading" &&
        /^#item-[a-f0-9-]{36}$/i.test(url.hash)
          ? url.hash
          : "";
      return url.pathname + (query.size ? `?${query}` : "") + anchor;
    }
  }
  return libraryReturn(input);
}

export function readerUrl(id: string, from: string, resume?: ReaderStyle) {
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
