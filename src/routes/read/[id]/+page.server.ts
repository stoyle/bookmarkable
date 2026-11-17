import { error, fail } from "@sveltejs/kit";
import { bookmarkId, detailsInput } from "#lib/bookmark-input.ts";
import { libraryReturn } from "#lib/library-url.ts";
import {
  findBookmark,
  listTags,
  queueOriginalCapture,
  setRead,
  updateDetails,
} from "#lib/server/bookmarks.ts";
import type { Actions, PageServerLoad } from "./$types";

function validId(value: string) {
  const id = bookmarkId.safeParse(value);
  if (!id.success) error(404, "Bookmark not found");
  return id.data;
}

export const load: PageServerLoad = async ({ params, url, depends }) => {
  depends("app:reader");
  const [bookmark, suggestedTags] = await Promise.all([
    findBookmark(validId(params.id)),
    listTags(),
  ]);
  if (!bookmark) error(404, "Bookmark not found");
  return {
    bookmark,
    suggestedTags,
    cleanView: url.searchParams.get("style") === "reader",
    back: libraryReturn(url.searchParams.get("from")),
  };
};

export const actions: Actions = {
  capture: async ({ params }) => {
    await queueOriginalCapture(validId(params.id));
    return { message: "Preparing the original layout." };
  },

  state: async ({ params, request }) => {
    const form = await request.formData();
    const state = form.get("state");
    if (state !== "read" && state !== "unread") {
      return fail(400, { error: "Invalid reading state." });
    }
    if (!await setRead(validId(params.id), state === "read")) {
      error(404, "Bookmark not found");
    }
    return {
      message: state === "read" ? "Marked read." : "Added to Read later.",
    };
  },

  details: async ({ params, request }) => {
    const form = await request.formData();
    const tags = String(form.get("tags") || "");
    const notes = String(form.get("notes") || "");
    const details = detailsInput.safeParse({ tags, notes });
    if (!details.success) {
      return fail(400, { error: details.error.issues[0].message, tags, notes });
    }
    if (!await updateDetails(validId(params.id), details.data)) {
      error(404, "Bookmark not found");
    }
    return { message: "Bookmark updated." };
  },
};
