export type FeedView = "all" | "unread" | "today";

export function feedView(value: string | null): FeedView {
  return value === "unread" || value === "today" ? value : "all";
}
