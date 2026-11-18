import { diffWordsWithSpace } from "diff";
import { versionNumber } from "#lib/article-version.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import {
  bookmarkId,
  detailsInput,
  lifecycleAction,
} from "#lib/bookmark-input.ts";
import { libraryReturn, libraryUrl } from "#lib/library-url.ts";
import {
  changeBookmarkLifecycle,
  findBookmark,
  findVersion,
  listTags,
  listVersions,
  queueCapture,
  setRead,
  updateDetails,
} from "#lib/server/bookmarks.ts";
import { captureNext } from "#lib/server/capture.ts";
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
  const requested = url.searchParams.get("version") || null;
  const selected = requested === null
    ? bookmark.latest_version
    : versionNumber(requested);
  if (
    requested !== null &&
    (!selected || selected > (bookmark.latest_version ?? 0))
  ) {
    error(404, "Version not found");
  }
  const compared = versionNumber(url.searchParams.get("compare"));
  const [versions, article, previous] = await Promise.all([
    bookmark.latest_version
      ? listVersions(bookmark.id, bookmark.latest_version)
      : [],
    selected ? findVersion(bookmark.id, selected) : null,
    selected && compared && compared < selected
      ? findVersion(bookmark.id, compared)
      : null,
  ]);
  if (selected && !article) error(404, "Version not found");

  let comparison = null;
  if (previous && article) {
    const text = (version: typeof article) =>
      [version.title, version.byline, version.article_text].filter(Boolean)
        .join("\n\n");
    const before = text(previous);
    const after = text(article);
    const changes = diffWordsWithSpace(before, after, {
      timeout: 100,
      maxEditLength: 4000,
    });
    comparison = {
      previous: previous.version,
      matches: before === after,
      changes: changes?.map((change, index) => {
        if (change.added || change.removed || change.value.length <= 320) {
          return change;
        }
        const start = index === 0 ? "" : change.value.slice(0, 140).trimEnd();
        const end = index === changes.length - 1
          ? ""
          : change.value.slice(-140).trimStart();
        return {
          ...change,
          value: [start, "…", end].filter(Boolean).join("\n\n"),
        };
      }) ?? null,
    };
  }

  return {
    bookmark,
    article: article ?? bookmark,
    versions,
    selected,
    historical: requested !== null && selected !== bookmark.latest_version,
    comparison,
    suggestedTags,
    cleanView: url.searchParams.get("style") === "reader",
    back: libraryReturn(url.searchParams.get("from")),
  };
};

export const actions: Actions = {
  lifecycle: async ({ params, request }) => {
    const form = await request.formData();
    const action = lifecycleAction.safeParse(form.get("action"));
    if (!action.success) {
      return fail(400, { error: "Choose a valid bookmark action." });
    }
    if (!await changeBookmarkLifecycle(validId(params.id), action.data)) {
      return fail(409, { error: "This bookmark has already changed." });
    }
    if (action.data === "trash") redirect(303, libraryUrl({ view: "trash" }));
    return { message: action.data === "archive" ? "Archived." : "Restored." };
  },

  capture: async ({ params }) => {
    if (await queueCapture(validId(params.id))) void captureNext();
    return {};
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
    const title = form.get("title") ?? undefined;
    const tags = String(form.get("tags") || "");
    const notes = String(form.get("notes") || "");
    const details = detailsInput.safeParse({ title, tags, notes });
    if (!details.success) {
      return fail(400, {
        error: details.error.issues[0].message,
        tags,
        notes,
        title: typeof title === "string" ? title : "",
      });
    }
    if (!await updateDetails(validId(params.id), details.data)) {
      error(404, "Bookmark not found");
    }
    return { message: "Bookmark updated." };
  },
};
