import { fail } from "@sveltejs/kit";
import { z } from "zod";
import { removeTag, tagCounts } from "#lib/server/tags.ts";
import type { Actions, PageServerLoad } from "./$types";

const tagName = z
  .string()
  .min(1)
  .max(40)
  .refine((value) => !value.includes("\0"));

export const load: PageServerLoad = async ({ depends }) => {
  depends("app:tags");
  return { tags: await tagCounts() };
};

export const actions: Actions = {
  remove: async ({ request }) => {
    const form = await request.formData();
    const tag = tagName.safeParse(form.get("tag"));
    if (!tag.success) return fail(400, { error: "Choose a tag to remove." });
    const count = await removeTag(tag.data);
    return {
      message: count
        ? `Removed “${tag.data}” from ${count} ${
            count === 1 ? "bookmark" : "bookmarks"
          }.`
        : "That tag is already gone.",
    };
  },
};
