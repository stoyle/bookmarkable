import { z } from "zod";

const bookmarkUrl = z.string().trim().min(1, "Enter a link to save.").max(4096)
  .transform((input, context) => {
    let url: URL;
    try {
      url = new URL(input);
    } catch {
      context.addIssue({ code: "custom", message: "Enter a complete URL." });
      return z.NEVER;
    }
    if (
      !["http:", "https:"].includes(url.protocol) || url.username ||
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

export const saveInput = z.object({
  url: bookmarkUrl,
  title: z.string().trim().max(500).transform(withoutNull).optional(),
});

export const detailsInput = z.object({
  tags: z.string().max(800).transform(withoutNull).transform((
    input,
  ) => [
    ...new Set(
      input.split(",").map((tag) => tag.trim().toLowerCase()).filter(Boolean),
    ),
  ]).pipe(
    z.array(z.string().max(40, "Each tag can have up to 40 characters.")).max(
      20,
      "Use up to 20 tags.",
    ),
  ),
  notes: z.string().trim().max(8000, "Notes can have up to 8,000 characters.")
    .transform(withoutNull),
});

export const bookmarkId = z.uuid();

export const lifecycleAction = z.enum([
  "archive",
  "unarchive",
  "trash",
  "restore",
]);
export type LifecycleAction = z.infer<typeof lifecycleAction>;
