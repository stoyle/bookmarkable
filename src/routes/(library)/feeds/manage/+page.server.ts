import { fail } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { feedFolderName } from "#lib/feed-folder.ts";
import {
  createFeedFolder,
  listFeedFolders,
  moveFeedSubscriptions,
  removeFeedFolder,
  renameFeedFolder,
} from "#lib/server/feed-folders.ts";
import {
  feedSubscriptionLimit,
  listFeedSubscriptions,
  unsubscribeFromFeed,
} from "#lib/server/feeds.ts";
import { withLibraryRead } from "#lib/server/library-db.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ depends }) => {
  depends("app:feeds");
  return withLibraryRead(async () => ({
    folders: await listFeedFolders(),
    subscriptions: await listFeedSubscriptions(),
  }));
};

const invalidName = "Enter a folder name of up to 160 characters.";
const duplicateName = "A folder already has that name.";

export const actions: Actions = {
  create: async ({ request }) => {
    const name = feedFolderName((await request.formData()).get("name"));
    if (!name) return fail(400, { error: invalidName });
    if (!(await createFeedFolder(name))) {
      return fail(409, { error: duplicateName });
    }
    return { message: "Folder created." };
  },
  rename: async ({ request }) => {
    const form = await request.formData();
    const id = bookmarkId.safeParse(form.get("folder"));
    const name = feedFolderName(form.get("name"));
    if (!id.success || !name) return fail(400, { error: invalidName });
    try {
      if (!(await renameFeedFolder(id.data, name))) {
        return fail(404, { error: "Folder not found." });
      }
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "23505"
      ) {
        return fail(409, { error: duplicateName });
      }
      throw error;
    }
    return { message: "Folder renamed." };
  },
  remove: async ({ request }) => {
    const id = bookmarkId.safeParse((await request.formData()).get("folder"));
    if (!id.success || !(await removeFeedFolder(id.data))) {
      return fail(404, { error: "Folder not found." });
    }
    return { message: "Folder removed. Its feeds are now Unfiled." };
  },
  unsubscribe: async ({ request }) => {
    const id = bookmarkId.safeParse((await request.formData()).get("feed"));
    if (!id.success || !(await unsubscribeFromFeed(id.data))) {
      return fail(404, { error: "Feed not found." });
    }
    return { message: "Feed removed." };
  },
  move: async ({ request }) => {
    const form = await request.formData();
    const selected = [...new Set(form.getAll("feed"))];
    const feeds = selected.map((value) => bookmarkId.safeParse(value).data);
    const destination = form.get("folder");
    const folder =
      destination === "unfiled" ? null : bookmarkId.safeParse(destination).data;
    if (
      !feeds.length ||
      feeds.length > feedSubscriptionLimit ||
      folder === undefined ||
      !feeds.every((id): id is string => id !== undefined)
    ) {
      return fail(400, { error: "Choose feeds and a destination folder." });
    }
    const moved = await moveFeedSubscriptions(feeds, folder);
    if (!moved) {
      return fail(404, {
        error: "The selected feeds or folder could not be found.",
      });
    }
    return { message: `Moved ${moved} ${moved === 1 ? "feed" : "feeds"}.` };
  },
};
