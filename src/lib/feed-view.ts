export const feedStatuses = ["unread", "read", "all"] as const;
export const feedDates = ["any", "today", "earlier"] as const;
export type FeedStatus = typeof feedStatuses[number];
export type FeedDate = typeof feedDates[number];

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
