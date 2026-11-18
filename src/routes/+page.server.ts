import { fail, redirect } from "@sveltejs/kit";
import { bookmarkId, lifecycleAction, saveInput } from "#lib/bookmark-input.ts";
import {
  libraryQuery,
  libraryReturn,
  libraryUrl,
  libraryView,
} from "#lib/library-url.ts";
import {
  changeBookmarkLifecycle,
  emptyTrash,
  listBookmarks,
  listTags,
  saveBookmark,
  setRead,
} from "#lib/server/bookmarks.ts";
import { captureNext } from "#lib/server/capture.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url, depends }) => {
  depends("app:library");
  const query = libraryQuery(url.searchParams.get("q") || "");
  const tag = (url.searchParams.get("tag") || "").replaceAll("\0", "").trim()
    .toLowerCase().slice(0, 40);
  const view = libraryView(url.searchParams.get("view"));
  const requested = Number(url.searchParams.get("page"));
  const page =
    Number.isSafeInteger(requested) && requested > 0 && requested <= 10_000
      ? requested
      : 1;
  const filters = { view, query, tag, page };
  const [library, tags] = await Promise.all([
    listBookmarks(filters),
    listTags(),
  ]);
  return { ...library, tags, filters, origin: url.origin };
};

export const actions: Actions = {
  lifecycle: async ({ request }) => {
    const form = await request.formData();
    const id = bookmarkId.safeParse(form.get("id"));
    const action = lifecycleAction.safeParse(form.get("action"));
    if (!id.success || !action.success) {
      return fail(400, { error: "Choose a valid bookmark action." });
    }
    if (!await changeBookmarkLifecycle(id.data, action.data)) {
      return fail(409, { error: "This bookmark has already changed." });
    }
    redirect(303, libraryReturn(form.get("from")));
  },

  emptyTrash: async () => {
    await emptyTrash();
    redirect(303, libraryUrl({ view: "trash" }));
  },

  save: async ({ request }) => {
    const form = await request.formData();
    const result = saveInput.safeParse({
      url: form.get("url"),
      title: form.get("title") ?? undefined,
      tags: form.get("tags") ?? undefined,
    });
    if (!result.success) {
      return fail(400, {
        error: result.error.issues[0].message,
        input: String(form.get("url") || "").slice(0, 4096),
      });
    }

    const bookmark = await saveBookmark(result.data);
    if (bookmark.created) void captureNext();
    return {
      message: bookmark.message,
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
