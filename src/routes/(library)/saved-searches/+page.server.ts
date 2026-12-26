import { fail } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { savedSearchName } from "#lib/saved-search.ts";
import {
  listSavedSearches,
  removeSavedSearch,
  renameSavedSearch,
} from "#lib/server/saved-searches.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async () => ({
  searches: await listSavedSearches(),
});

export const actions: Actions = {
  rename: async ({ request }) => {
    const form = await request.formData();
    const id = bookmarkId.safeParse(form.get("id"));
    const name = savedSearchName.safeParse(form.get("name"));
    if (!id.success || !name.success) {
      return fail(400, {
        error: "Choose a search and enter a name up to 80 characters.",
      });
    }
    try {
      if (!(await renameSavedSearch(id.data, name.data))) {
        return fail(404, { error: "Search not found." });
      }
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "23505"
      ) {
        return fail(409, { error: "A saved search already uses that name." });
      }
      throw error;
    }
    return { message: "Search renamed." };
  },
  remove: async ({ request }) => {
    const form = await request.formData();
    const id = bookmarkId.safeParse(form.get("id"));
    if (!id.success) return fail(400, { error: "Choose a saved search." });
    await removeSavedSearch(id.data);
    return { message: "Saved search removed." };
  },
};
