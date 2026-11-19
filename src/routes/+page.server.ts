import {
  bookmarkCapMessage,
  isBookmarkCapError,
} from "#lib/server/bookmark-cap.ts";
import { fail, redirect } from "@sveltejs/kit";
import { privateReaderCookie } from "#lib/reader-style.ts";
import {
  bookmarkId,
  bulkInput,
  lifecycleAction,
  saveInput,
} from "#lib/bookmark-input.ts";
import {
  libraryReturn,
  libraryUrl,
  readLibraryFilters,
} from "#lib/library-url.ts";
import {
  bulkUpdateBookmarks,
  changeBookmarkLifecycle,
  emptyTrash,
  listBookmarks,
  listHosts,
  listTags,
  saveBookmark,
  setRead,
  unreadCount,
} from "#lib/server/bookmarks.ts";
import { findReadingProgress } from "#lib/server/reading-progress.ts";
import { captureNext } from "#lib/server/capture.ts";
import { hasImportCaptureWork } from "#lib/server/capture-queue.ts";
import { savedSearchName, savedSearchPath } from "#lib/saved-search.ts";
import {
  addSavedSearch,
  listSavedSearches,
} from "#lib/server/saved-searches.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url, depends, cookies }) => {
  depends("app:library");
  const filters = readLibraryFilters(url.searchParams);
  const [library, tags, hosts, resume, captureQueued, savedSearches, unread] =
    await Promise.all([
      listBookmarks(filters),
      listTags(),
      listHosts(filters.view),
      findReadingProgress(),
      hasImportCaptureWork(),
      listSavedSearches(6),
      unreadCount(),
    ]);
  return {
    ...library,
    tags,
    hosts,
    filters,
    resume,
    captureQueued,
    savedSearches,
    unread,
    privateReader: cookies.get(privateReaderCookie) === "on",
    origin: url.origin,
  };
};

export const actions: Actions = {
  privateReader: async ({ request, url, cookies }) => {
    const enabled = (await request.formData()).get("enabled");
    if (enabled !== "on" && enabled !== "off") {
      return fail(400, { error: "Choose whether to enable Private Reader." });
    }
    if (enabled === "on") {
      cookies.set(privateReaderCookie, enabled, {
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
        sameSite: "lax",
      });
    } else {
      cookies.delete(privateReaderCookie, { path: "/" });
    }
    redirect(303, libraryUrl(readLibraryFilters(url.searchParams)));
  },

  saveSearch: async ({ request }) => {
    const form = await request.formData();
    const name = savedSearchName.safeParse(form.get("name"));
    const path = savedSearchPath(form.get("path"));
    if (!name.success) {
      return fail(400, { error: name.error.issues[0].message });
    }
    if (!path) {
      return fail(400, { error: "Choose a search or filter to save." });
    }
    if (!await addSavedSearch(name.data, path)) {
      return fail(409, { error: "A saved search already uses that name." });
    }
    return { message: "Search saved." };
  },
  bulk: async ({ request }) => {
    const form = await request.formData();
    const parsed = bulkInput.safeParse({
      ids: form.getAll("ids"),
      action: form.get("action"),
      tags: form.get("tags") ?? "",
    });
    if (!parsed.success) {
      return fail(400, { error: parsed.error.issues[0].message });
    }
    const { action, ids, tags } = parsed.data;
    if ((action === "add-tags" || action === "remove-tags") && !tags.length) {
      return fail(400, { error: "Enter at least one tag." });
    }
    const count = await bulkUpdateBookmarks(ids, action, tags);
    const skipped = count < ids.length;
    return {
      message:
        (count === 1 ? "1 bookmark updated." : `${count} bookmarks updated.`) +
        (skipped
          ? " Unchanged bookmarks and items over the 20-tag limit were skipped."
          : ""),
    };
  },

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
        tags: String(form.get("tags") || "").slice(0, 800),
      });
    }

    try {
      const bookmark = await saveBookmark(result.data);
      if (bookmark.created) void captureNext();
      return { message: bookmark.message, savedId: bookmark.id };
    } catch (error) {
      if (!isBookmarkCapError(error)) throw error;
      return fail(409, {
        error: bookmarkCapMessage,
        input: result.data.url,
        tags: String(form.get("tags") ?? "").slice(0, 800),
      });
    }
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
