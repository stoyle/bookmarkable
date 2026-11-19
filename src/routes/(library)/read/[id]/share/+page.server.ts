import { error, fail, redirect } from "@sveltejs/kit";
import { versionNumber } from "#lib/article-version.ts";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { libraryReturn } from "#lib/library-url.ts";
import { readerStyle } from "#lib/reader-style.ts";
import {
  listShares,
  previewShare,
  publishShare,
  revokeShare,
} from "#lib/server/bookmark-shares.ts";
import { findBookmark } from "#lib/server/bookmarks.ts";
import { listHighlights } from "#lib/server/highlights.ts";
import type { Actions, PageServerLoad } from "./$types";

function validId(value: string) {
  const id = bookmarkId.safeParse(value);
  if (!id.success) error(404, "Bookmark unavailable.");
  return id.data;
}

export const load: PageServerLoad = async ({ params, url, depends }) => {
  depends("app:reader");
  const id = validId(params.id);
  const [bookmark, highlights, shares] = await Promise.all([
    findBookmark(id),
    listHighlights(id),
    listShares(id),
  ]);
  if (!bookmark || bookmark.trashed_at) error(404, "Bookmark unavailable.");
  const back = new URLSearchParams({
    from: libraryReturn(url.searchParams.get("from")),
  });
  const version = versionNumber(url.searchParams.get("version"));
  const style = readerStyle(url.searchParams.get("style"));
  if (version) back.set("version", String(version));
  if (style) back.set("style", style);
  return {
    title: bookmark.title,
    highlights,
    shares,
    origin: url.origin,
    back: `/read/${id}?${back}`,
    query: back.toString(),
  };
};

export const actions: Actions = {
  preview: async ({ params, request }) => {
    const id = validId(params.id);
    const form = await request.formData();
    const choices: Record<string, "quote" | "quote-note"> = {};
    for (const [key, value] of form) {
      if (!key.startsWith("passage-") || value === "private") continue;
      const passage = bookmarkId.safeParse(key.slice("passage-".length));
      if (!passage.success || (value !== "quote" && value !== "quote-note")) {
        return fail(400, { error: "Choose valid passages to share." });
      }
      choices[passage.data] = value;
    }
    const selected = Object.keys(choices);
    if (selected.length > 100) {
      return fail(400, { error: "Choose up to 100 passages.", choices });
    }
    const notes = selected.filter((id) => choices[id] === "quote-note");
    const draft = await previewShare(id, selected, notes);
    if (!draft) {
      return fail(409, {
        error:
          "The bookmark or selected passages changed. Review your selection.",
        choices,
      });
    }
    return { draft, choices };
  },
  publish: async ({ params, request, url }) => {
    const id = validId(params.id);
    const draft = bookmarkId.safeParse((await request.formData()).get("draft"));
    if (!draft.success || !await publishShare(id, draft.data)) {
      return fail(409, {
        error: "Preview your selection again to create a link.",
      });
    }
    const query = new URLSearchParams(url.searchParams);
    query.delete("/publish");
    redirect(303, `${url.pathname}?${query}`);
  },
  revoke: async ({ params, request }) => {
    const id = validId(params.id);
    const share = bookmarkId.safeParse((await request.formData()).get("share"));
    if (!share.success || !await revokeShare(id, share.data)) {
      return fail(404, { error: "This share link is unavailable." });
    }
    return { message: "Share link revoked." };
  },
};
