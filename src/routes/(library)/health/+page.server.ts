import { fail } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { healthViews } from "#lib/library-health.ts";
import {
  changeBookmarkLifecycle,
  queueCapture,
  retryTimedOutCaptures,
  trashGoneBookmarks,
} from "#lib/server/bookmarks.ts";
import { captureNext } from "#lib/server/capture.ts";
import { libraryHealth } from "#lib/server/library-health.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url, depends }) => {
  depends("app:health");
  const report = await libraryHealth();
  const view =
    healthViews.find(({ id }) => id === url.searchParams.get("view"))?.id ??
    "gone";
  const counts = Object.fromEntries(
    healthViews.map(({ id }) => [id, report[id].length]),
  );
  const pages = Math.ceil(counts[view] / 25);
  const requested = Number(url.searchParams.get("page"));
  const page =
    Number.isSafeInteger(requested) && requested > 0
      ? Math.min(requested, pages || 1)
      : 1;
  const start = (page - 1) * 25;
  return {
    view,
    counts,
    page,
    pages,
    issues: view === "duplicates" ? [] : report[view].slice(start, start + 25),
    duplicates:
      view === "duplicates" ? report.duplicates.slice(start, start + 25) : [],
  };
};

export const actions: Actions = {
  retry: async ({ request }) => {
    const id = bookmarkId.safeParse((await request.formData()).get("id"));
    if (!id.success) return fail(400, { error: "Choose a bookmark to retry." });
    if (!(await queueCapture(id.data))) {
      return fail(409, {
        error: "This bookmark is already queued or unavailable.",
      });
    }
    void captureNext();
    return { message: "Capture queued." };
  },
  trash: async ({ request }) => {
    const id = bookmarkId.safeParse((await request.formData()).get("id"));
    if (!id.success) {
      return fail(400, { error: "Choose a bookmark to move to Trash." });
    }
    if (!(await changeBookmarkLifecycle(id.data, "trash"))) {
      return fail(409, {
        error: "This bookmark is no longer in your library.",
      });
    }
    return { message: "Bookmark moved to Trash." };
  },
  retryTimeouts: async () => {
    const count = await retryTimedOutCaptures();
    if (count > 0) void captureNext();
    return {
      message:
        count === 0
          ? "No timed-out captures to retry."
          : count === 1
            ? "One capture queued."
            : `${count} captures queued.`,
    };
  },
  trashGone: async () => {
    const count = await trashGoneBookmarks();
    return {
      message:
        count === 0
          ? "No gone bookmarks to move to Trash."
          : count === 1
            ? "One bookmark moved to Trash."
            : `${count} bookmarks moved to Trash.`,
    };
  },
};
