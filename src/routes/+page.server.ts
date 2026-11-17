import { fail, redirect } from "@sveltejs/kit";
import { bookmarkId, saveInput } from "#lib/bookmark-input.ts";
import { libraryReturn } from "#lib/library-url.ts";
import {
  listBookmarks,
  listTags,
  saveBookmark,
  setRead,
} from "#lib/server/bookmarks.ts";
import { captureNext } from "#lib/server/capture.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url, depends }) => {
  depends("app:library");
  const query = (url.searchParams.get("q") || "").replaceAll("\0", "").trim()
    .slice(0, 300);
  const tag = (url.searchParams.get("tag") || "").replaceAll("\0", "").trim()
    .toLowerCase().slice(0, 40);
  const queue = url.searchParams.get("view") === "queue";
  const requested = Number(url.searchParams.get("page"));
  const page =
    Number.isSafeInteger(requested) && requested > 0 && requested <= 10_000
      ? requested
      : 1;
  const filters = { queue, query, tag, page };
  const [library, tags] = await Promise.all([
    listBookmarks(filters),
    listTags(),
  ]);
  return { ...library, tags, filters, origin: url.origin };
};

export const actions: Actions = {
  save: async ({ request }) => {
    const form = await request.formData();
    const result = saveInput.safeParse({ url: form.get("url") });
    if (!result.success) {
      return fail(400, {
        error: result.error.issues[0].message,
        input: String(form.get("url") || "").slice(0, 4096),
      });
    }

    const bookmark = await saveBookmark(result.data);
    if (bookmark.created) void captureNext();
    return {
      message: bookmark.created
        ? "Saved to Read later."
        : "Already in your library.",
      savedId: bookmark.id,
    };
  },

  state: async ({ request }) => {
    const form = await request.formData();
    const id = bookmarkId.safeParse(form.get("id"));
    const state = form.get("state");
    if (!id.success || (state !== "read" && state !== "unread")) {
      return fail(400, { error: "Choose a valid reading state." });
    }
    if (!await setRead(id.data, state === "read")) {
      return fail(404, { error: "Bookmark not found." });
    }
    redirect(303, libraryReturn(form.get("from")));
  },
};
