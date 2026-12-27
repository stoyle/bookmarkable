import { collectionId } from "./collections.ts";
import { z } from "zod";

export const bookmarkUrl = z
  .string()
  .trim()
  .min(1, "Enter a link to save.")
  .max(4096)
  .transform((input, context) => {
    let url: URL;
    try {
      url = new URL(input);
    } catch {
      context.addIssue({ code: "custom", message: "Enter a complete URL." });
      return z.NEVER;
    }
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password
    ) {
      context.addIssue({
        code: "custom",
        message: "Use an HTTP or HTTPS URL without credentials.",
      });
      return z.NEVER;
    }
    return url.href;
  });

const withoutNull = (input: string) => input.replaceAll("\0", "");

const title = z
  .string()
  .transform((input) => withoutNull(input).trim())
  .pipe(z.string().max(500, "Use up to 500 characters for a title."));

const maxTags = 20;
const maxTagLength = 40;
export const bookmarkTagsTextLimit = maxTags * maxTagLength + (maxTags - 1) * 2;

export const bookmarkTags = z
  .string()
  .max(bookmarkTagsTextLimit)
  .transform(withoutNull)
  .transform((input) => [
    ...new Set(
      input
        .split(",")
        .map((tag) => tag.trim().toLowerCase())
        .filter(Boolean),
    ),
  ])
  .pipe(
    z
      .array(
        z.string().max(maxTagLength, "Each tag can have up to 40 characters."),
      )
      .max(maxTags, "Use up to 20 tags."),
  );

export const saveInput = z.object({
  url: bookmarkUrl,
  title: title.optional(),
  tags: bookmarkTags.optional(),
});

export const detailsInput = z.object({
  collection: collectionId.optional(),
  title: title.optional(),
  tags: bookmarkTags,
  notes: z
    .string()
    .trim()
    .max(8000, "Notes can have up to 8,000 characters.")
    .transform(withoutNull),
});

export const bookmarkId = z.uuid();

export const captureEditInput = z
  .object({
    id: bookmarkId,
    title: title.optional(),
    tags: bookmarkTags.optional(),
    collection: collectionId.optional(),
    readLater: z.boolean().optional(),
  })
  .refine(
    ({ title, tags, readLater, collection }) =>
      collection !== undefined ||
      title !== undefined ||
      tags !== undefined ||
      readLater !== undefined,
    "Choose a change to save.",
  );

export type CaptureEdit = z.output<typeof captureEditInput>;

export const lifecycleAction = z.enum(["trash", "restore"]);
export type LifecycleAction = z.infer<typeof lifecycleAction>;

export const bulkAction = z.enum([
  "read",
  "unread",
  "add-tags",
  "remove-tags",
  "trash",
]);
export type BulkAction = z.infer<typeof bulkAction>;
export const bookmarkIds = z
  .array(bookmarkId)
  .min(1, "Select at least one bookmark.")
  .max(100)
  .transform((ids) => [...new Set(ids)]);
export const bulkInput = z.object({
  ids: bookmarkIds,
  action: bulkAction,
  tags: bookmarkTags,
});

const passageText = z
  .string()
  .max(2000, "Select up to 2,000 characters.")
  .refine((text) => text.trim() && !text.includes("\0"), "Select a passage.");

export const captureInput = saveInput.extend({
  quote: passageText.optional(),
  via: z.enum(["bookmarklet", "iphone"]).optional(),
});

const passageAnchor = z.object({
  start: z.number().int().min(0).max(2_147_483_647),
  end: z.number().int().min(1).max(2_147_483_647),
  quote: passageText,
});
const matchesSelection = ({
  start,
  end,
  quote,
}: z.infer<typeof passageAnchor>) => end - start === quote.length;
const selectionChanged = "The selection no longer matches this passage.";
export const readerHighlightInput = passageAnchor
  .extend({
    version: z.number().int().min(1).max(2_147_483_647),
  })
  .refine(matchesSelection, selectionChanged);
export const liveHighlightInput = passageAnchor
  .extend({
    revision: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .refine(matchesSelection, selectionChanged);
export type ReaderHighlight = z.infer<typeof readerHighlightInput>;
export type LiveHighlight = z.infer<typeof liveHighlightInput>;

export const passageNoteInput = z.object({
  note: z
    .string()
    .max(2000, "Use up to 2,000 characters for a note.")
    .refine(
      (note) => !note.includes("\0"),
      "The note contains an invalid character.",
    )
    .transform((note) => note.trim()),
});
