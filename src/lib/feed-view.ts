export const feedStatuses = ["unread", "read", "all"] as const;
export const feedDates = ["any", "today", "earlier"] as const;
export type FeedStatus = typeof feedStatuses[number];
export type FeedDate = typeof feedDates[number];

export const maxFeedTopicLength = 120;
export const compactDiscussionCount = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function discussionLabel(count: number | null) {
  return count === null
    ? "Open discussion"
    : `Open discussion (${count} ${count === 1 ? "reply" : "replies"})`;
}

export function readFeedTopic(value: string | null) {
  return value && value.length <= maxFeedTopicLength &&
      value === value.trim() &&
      !value.includes("\0")
    ? value
    : null;
}

export function readFeedFilters(query: Pick<URLSearchParams, "get">) {
  const view = query.get("view");
  const date = query.get("date");
  return {
    status: view === "today"
      ? "all" as const
      : feedStatuses.find((status) => status === view) ?? "unread",
    date: feedDates.find((option) => option === date) ??
      (view === "today" ? "today" : "any"),
  };
}

export function setFeedFilters(
  query: URLSearchParams,
  status: FeedStatus,
  date: FeedDate,
) {
  if (status === "unread") query.delete("view");
  else query.set("view", status);
  if (date === "any") query.delete("date");
  else query.set("date", date);
}

export function nextFeedFilter<T extends string>(
  options: readonly T[],
  value: T,
) {
  return options[(options.indexOf(value) + 1) % options.length];
}

export const feedFilterCookie = "bookmarkable-feed-filters";

// Only remember the two filter controls. A feed, topic or page belongs to
// the current link and should never narrow a fresh visit to Feeds.
export function feedFilterQuery(
  status: FeedStatus,
  date: FeedDate,
  zone?: string,
) {
  const query = new URLSearchParams();
  setFeedFilters(query, status, date);
  if (date !== "any" && zone && zone !== "UTC") query.set("tz", zone);
  return query.toString();
}

export function savedFeedFilters(saved?: string) {
  const params = new URLSearchParams(saved);
  const { status, date } = readFeedFilters(params);
  return feedFilterQuery(status, date, params.get("tz") ?? undefined);
}

export function unreadDestinations(
  feeds: readonly {
    id: string;
    title: string;
    url: string;
    folder_id: string | null;
    unread: number;
  }[],
  folders: readonly { id: string; name: string }[],
  scope: {
    feed: string | null;
    folder: string | null;
    date: FeedDate;
    zone?: string;
  },
) {
  const current = feeds.find((item) => item.id === scope.feed);
  const groups = new Map<string, number>();
  const links: { label: string; count: number; href: string }[] = [];
  const query = feedFilterQuery("unread", scope.date, scope.zone);
  function add(label: string, count: number, key: string, id: string) {
    const params = new URLSearchParams(query);
    params.set(key, id);
    links.push({ label, count, href: `/feeds?${params}` });
  }
  for (const feed of feeds) {
    const folder = feed.folder_id ?? "unfiled";
    if (!feed.unread || feed.id === scope.feed || folder === scope.folder) {
      continue;
    }
    if (current && feed.folder_id === current.folder_id) {
      add(
        feed.title || new URL(feed.url).hostname,
        feed.unread,
        "feed",
        feed.id,
      );
    } else {
      groups.set(folder, (groups.get(folder) ?? 0) + feed.unread);
    }
  }
  for (const { id, name } of [...folders, { id: "unfiled", name: "Unfiled" }]) {
    const count = groups.get(id);
    if (count) add(name, count, "folder", id);
  }
  return links;
}
