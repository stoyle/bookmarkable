import {
  collectionId,
  collectionInput,
  nestedCollectionCounts,
} from "#lib/collections.ts";
import {
  collectionCounts,
  listCollections,
  listCollectionOrder,
  reorderCollections,
  moveBookmarks,
  saveCollection,
  removeCollection,
} from "#lib/server/collections.ts";
import { listSpan } from "#lib/list-window.ts";
import {
  bookmarkCapMessage,
  isBookmarkCapError,
} from "#lib/server/bookmark-cap.ts";
import { fail, redirect } from "@sveltejs/kit";
import { starBookmark } from "#lib/server/bookmark-star.ts";
import {
  preferredReaderAssets,
  preferredTrackerFiltering,
  saveReaderPreferences,
} from "#lib/server/reader-assets.ts";
import {
  bookmarkId,
  bookmarkIds,
  bookmarkTags,
  bookmarkTagsTextLimit,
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
  bookmarkDevice,
  bulkUpdateBookmarks,
  changeBookmarkLifecycle,
  emptyTrash,
  listBookmarks,
  CollectionUnavailable,
  listPinOrder,
  reorderPins,
  listHosts,
  listTags,
  saveBookmark,
  setRead,
  setPinned,
  updateBookmarkTags,
} from "#lib/server/bookmarks.ts";
import { findReadingProgress } from "#lib/server/reading-progress.ts";
import { withLibraryRead } from "#lib/server/library-db.ts";
import { hasImportCaptureWork } from "#lib/server/capture-queue.ts";
import { savedSearchName, savedSearchPath } from "#lib/saved-search.ts";
import {
  addSavedSearch,
  listSavedSearches,
} from "#lib/server/saved-searches.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({
  url,
  depends,
  cookies,
  locals,
}) => {
  if (
    locals.account?.onboardingPending &&
    !locals.account.development &&
    url.pathname === "/" &&
    !url.search
  ) {
    redirect(303, "/onboarding");
  }
  if (url.pathname === "/") redirect(303, libraryUrl({ view: "queue" }));
  const filters = readLibraryFilters(url);
  if (
    filters.view === "library" &&
    !url.searchParams.has("layout") &&
    cookies.get("library-layout") === "bookmarks"
  )
    filters.layout = "bookmarks";
  const span = listSpan(url.searchParams);
  depends("app:library");
  const { library, ...libraryDetails } = await withLibraryRead(async () => {
    const collections = await listCollections();
    const counts: Record<string, number> =
      filters.view === "library" ? await collectionCounts() : {};
    const nested = nestedCollectionCounts(collections, counts);
    if (
      filters.collection &&
      filters.tree === undefined &&
      !counts[filters.collection] &&
      nested[filters.collection]
    ) {
      filters.tree = true;
    }
    return {
      library: await listBookmarks(filters, span),
      tags: await listTags(),
      collections,
      collectionCounts: counts,
      nested,
      hosts: await listHosts(filters.view),
      resume: filters.view === "queue" ? await findReadingProgress() : null,
      captureQueued: await hasImportCaptureWork(),
      savedSearches: await listSavedSearches(6),
    };
  });
  return {
    ...library,
    ...libraryDetails,
    span,
    filters,
    compactPins: cookies.get("pin-layout") !== "full",
    assetMode: preferredReaderAssets(cookies),
    trackerFiltering: preferredTrackerFiltering(cookies),
  };
};

export const actions: Actions = {
  star: starBookmark,
  layout: async ({ request, cookies, url }) => {
    const layout = (await request.formData()).get("layout");
    if (layout !== "list" && layout !== "bookmarks")
      return fail(400, { error: "Choose a library layout." });
    cookies.set("library-layout", layout, {
      path: "/",
      maxAge: 31536000,
      sameSite: "lax",
      secure: url.protocol === "https:",
    });
    redirect(
      303,
      libraryUrl({
        ...readLibraryFilters(url),
        page: 1,
        layout: layout === "bookmarks" ? layout : undefined,
      }),
    );
  },
  pinOrder: async () => ({ order: await listPinOrder() }),
  collectionOrder: async ({ request }) => {
    const parent = collectionId.safeParse(
      (await request.formData()).get("parent"),
    );
    if (!parent.success) return fail(400, { error: "Invalid parent." });
    return { order: await listCollectionOrder(parent.data) };
  },
  reorder: async ({ request }) => {
    const form = await request.formData();
    const ids = form.get("ids");
    const revision = form.get("revision");
    const order = bookmarkId
      .array()
      .min(2)
      .safeParse(typeof ids === "string" ? ids.split(",") : []);
    const kind = form.get("kind");
    const parent = collectionId.safeParse(form.get("parent"));
    if (
      !order.success ||
      typeof revision !== "string" ||
      !parent.success ||
      (kind !== "pins" && kind !== "collections")
    )
      return fail(400, { error: "Invalid order." });
    const saved =
      kind === "pins"
        ? await reorderPins(order.data, revision)
        : await reorderCollections({
            parent: parent.data,
            ids: order.data,
            revision,
          });
    if (!saved)
      return fail(409, {
        error: `Your ${kind} have changed. Close and reopen to refresh the order.`,
      });
    return {
      message: kind === "pins" ? "Pin order saved." : "Collection order saved.",
    };
  },
  pin: async ({ request }) => {
    const form = await request.formData();
    const id = bookmarkId.safeParse(form.get("id"));
    const pinned = form.get("pinned");
    if (!id.success || (pinned !== "true" && pinned !== "false"))
      return fail(400, { error: "Choose a valid bookmark." });
    if (!(await setPinned(id.data, pinned === "true")))
      return fail(404, { error: "Bookmark not found." });
    return {
      message:
        pinned === "true" ? "Pinned to Bookmarks." : "Bookmark unpinned.",
    };
  },
  collection: async ({ request, url }) => {
    const input = collectionInput.safeParse(
      Object.fromEntries(await request.formData()),
    );
    if (!input.success)
      return fail(400, { error: input.error.issues[0].message });
    const saved = await saveCollection(input.data);
    if ("error" in saved) return fail(409, { error: saved.error });
    if (input.data.id) return { message: "Collection updated." };
    redirect(
      303,
      libraryUrl({
        ...readLibraryFilters(url),
        collection: saved.id,
        tree: undefined,
        page: 1,
      }),
    );
  },
  removeCollection: async ({ request, url }) => {
    const form = await request.formData();
    const id = bookmarkId.safeParse(form.get("id"));
    if (!id.success || form.get("confirm") !== "yes")
      return fail(400, { error: "Confirm collection removal." });
    if (!(await removeCollection(id.data)))
      return fail(409, { error: "Move or remove nested collections first." });
    const filters = readLibraryFilters(url);
    if (filters.collection !== id.data)
      return { message: "Collection removed." };
    redirect(303, libraryUrl({ ...filters, collection: "", page: 1 }));
  },
  move: async ({ request }) => {
    const form = await request.formData();
    const ids = bookmarkIds.safeParse(form.getAll("ids"));
    const destination = collectionId.safeParse(form.get("collection"));
    if (!ids.success || !destination.success)
      return fail(400, {
        error: "Choose a collection and up to 100 bookmarks.",
      });
    const moved = await moveBookmarks(ids.data, destination.data);
    if (!moved)
      return fail(409, {
        error: "Bookmark or collection no longer available.",
      });
    return {
      message: moved === 1 ? "Bookmark moved." : `${moved} bookmarks moved.`,
    };
  },
  readerAssets: async ({ request, url, cookies }) => {
    if (!saveReaderPreferences(cookies, await request.formData())) {
      return fail(400, { error: "Choose a reader privacy setting." });
    }
    redirect(303, libraryUrl(readLibraryFilters(url)));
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
    if (!(await addSavedSearch(name.data, path))) {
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
    if (action === "trash") {
      return {
        message:
          count === 0
            ? "No bookmarks moved to Trash."
            : (count === 1
                ? "1 bookmark moved to Trash."
                : `${count} bookmarks moved to Trash.`) +
              (skipped
                ? " Unavailable or already trashed bookmarks were skipped."
                : ""),
      };
    }
    return {
      message:
        (count === 1 ? "1 bookmark updated." : `${count} bookmarks updated.`) +
        (skipped
          ? " Unchanged bookmarks and items over the 20-tag limit were skipped."
          : ""),
    };
  },

  tags: async ({ request }) => {
    const form = await request.formData();
    const id = bookmarkId.safeParse(form.get("id"));
    const tags = bookmarkTags.safeParse(form.get("tags"));
    if (!id.success) return fail(400, { error: "Choose a valid bookmark." });
    if (!tags.success) {
      return fail(400, { error: tags.error.issues[0].message });
    }
    if (!(await updateBookmarkTags(id.data, tags.data))) {
      return fail(404, { error: "Bookmark not found." });
    }
    return { message: "Tags updated." };
  },

  lifecycle: async ({ request }) => {
    const form = await request.formData();
    const id = bookmarkId.safeParse(form.get("id"));
    const action = lifecycleAction.safeParse(form.get("action"));
    if (!id.success || !action.success) {
      return fail(400, { error: "Choose a valid bookmark action." });
    }
    if (!(await changeBookmarkLifecycle(id.data, action.data))) {
      return fail(409, { error: "This bookmark has already changed." });
    }
    if (request.headers.get("x-sveltekit-action") === "true") {
      return {
        message:
          action.data === "trash" ? "Moved to Trash." : "Restored from Trash.",
      };
    }
    redirect(303, libraryReturn(form.get("from")));
  },

  emptyTrash: async ({ request }) => {
    if ((await request.formData()).get("confirm") !== "yes") {
      return fail(400, { error: "Confirm before emptying Trash." });
    }
    await emptyTrash();
    redirect(303, libraryUrl({ view: "trash" }));
  },

  save: async ({ request }) => {
    const form = await request.formData();
    // The unchecked checkbox leaves only the hidden fallback. Older forms omit both.
    const readLater = form.get("readLater") !== "no";
    const destination = collectionId.safeParse(form.get("collection") ?? "");
    if (!destination.success)
      return fail(400, { error: "Choose a valid collection." });
    const result = saveInput.safeParse({
      url: form.get("url"),
      title: form.get("title") ?? undefined,
      tags: form.get("tags") ?? undefined,
    });
    if (!result.success) {
      return fail(400, {
        error: result.error.issues[0].message,
        readLater,
        input: String(form.get("url") || "").slice(0, 4096),
        tags: String(form.get("tags") || "").slice(0, bookmarkTagsTextLimit),
      });
    }

    try {
      const bookmark = await saveBookmark({
        ...result.data,
        collection: destination.data,
        readLater,
        device: bookmarkDevice(request.headers),
      });
      return { message: bookmark.message, savedId: bookmark.id };
    } catch (error) {
      if (error instanceof CollectionUnavailable)
        return fail(409, {
          error: "Collection not found.",
          readLater,
          input: result.data.url,
          tags: String(form.get("tags") ?? "").slice(0, bookmarkTagsTextLimit),
        });
      if (!isBookmarkCapError(error)) throw error;
      return fail(409, {
        error: bookmarkCapMessage,
        readLater,
        input: result.data.url,
        tags: String(form.get("tags") ?? "").slice(0, bookmarkTagsTextLimit),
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
    if (!(await setRead(id.data, state === "read"))) {
      return fail(404, { error: "Bookmark not found." });
    }
    if (request.headers.get("x-sveltekit-action") === "true") {
      return { message: state === "read" ? "Marked read." : "Marked unread." };
    }
    redirect(303, libraryReturn(form.get("from")));
  },
};
