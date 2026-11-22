export type FeedView = "all" | "unread" | "today";

export function feedView(value: string | null): FeedView {
  return value === "all" || value === "today" ? value : "unread";
}

export function setFeedView(params: URLSearchParams, view: FeedView) {
  if (view === "unread") params.delete("view");
  else params.set("view", view);
}
