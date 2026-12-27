import { z } from "zod";
import type { FeedStatus } from "./feed-view.ts";

export function readingScrollState(status: FeedStatus, down: boolean) {
  if (status === "read" || (status === "all" && !down)) return null;
  return down;
}

const previewLength = 2200;
// One extra character distinguishes an exact fit from a clipped post.
export const readingPreviewLimit = previewLength + 1;

export function readingExcerpt(text: string) {
  if (text.length <= previewLength) return { text, clipped: false };

  const preview = text.slice(0, previewLength);
  const paragraph = preview.lastIndexOf("\n\n");
  const word = preview.search(/\s+\S*$/u);
  const limit =
    paragraph >= previewLength / 2
      ? paragraph
      : word >= previewLength / 2
        ? word
        : previewLength;
  return {
    text: preview.slice(0, limit).trimEnd().toWellFormed(),
    clipped: true,
  };
}

export const inlineFeedContent = z.object({
  text: z.string().optional(),
  html: z.string().optional(),
  language: z.string().optional(),
  archiveRestriction: z.string().optional(),
  error: z.string().optional(),
});

const readingBookmark = z.object({
  id: z.uuid(),
  location: z.enum(["trash", "library", "queue"]),
});

export type ReadingBookmark = z.infer<typeof readingBookmark>;

export const readingBatch = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      url: z.url(),
      discussionUrl: z.url().nullable(),
      discussionCount: z.number().nullable(),
      bookmark: readingBookmark.nullable(),
      source: z.string(),
      byline: z.string().nullable(),
      text: z.string(),
      displayedAt: z.string(),
      hasPublicationDate: z.boolean(),
      read: z.boolean(),
      thumbnail: z.string().nullable(),
      clipped: z.boolean(),
    }),
  ),
  next: z.number().int().positive().nullable(),
  total: z.number().int().nonnegative(),
  alreadyRead: z.number().int().nonnegative().nullable(),
});

export type ReadingBatch = z.infer<typeof readingBatch>;

export function passedReadingItems(
  items: ArrayLike<{ getBoundingClientRect(): { bottom: number } }>,
  line: number,
) {
  let first = 0;
  let last = items.length;
  while (first < last) {
    const middle = Math.floor((first + last) / 2);
    if (items[middle].getBoundingClientRect().bottom <= line) {
      first = middle + 1;
    } else last = middle;
  }
  return first;
}

export function readingScrollRange(
  items: Parameters<typeof passedReadingItems>[0],
  line: number,
  previousScroll: number,
  currentScroll: number,
) {
  const delta = Math.max(0, currentScroll) - Math.max(0, previousScroll);
  if (delta === 0) return null;
  const before = passedReadingItems(items, line - delta);
  const after = passedReadingItems(items, line);
  if (before === after) return null;
  return {
    start: Math.min(before, after),
    end: Math.max(before, after),
    read: delta > 0,
  };
}
