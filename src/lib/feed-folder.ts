import { bookmarkId } from "./bookmark-input.ts";

export function feedFolder(value: string | null) {
  return value === "unfiled"
    ? value
    : (bookmarkId.safeParse(value).data ?? null);
}

export function feedFolderName(value: FormDataEntryValue | null) {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/gu, " ");
  return name.length > 0 && name.length <= 160 && !name.includes("\0")
    ? name
    : null;
}

export function matchesFeedSubscription(
  feed: { title: string; url: string },
  folder: string,
  query: string,
) {
  const searchable = `${feed.title} ${feed.url} ${folder}`.toLowerCase();
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/u)
    .every((term) => searchable.includes(term));
}
