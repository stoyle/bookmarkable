import { error } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { readSharedBookmark } from "#lib/server/bookmark-shares.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params }) => {
  const token = bookmarkId.safeParse(params.token);
  if (!token.success) error(404, "This share link is unavailable.");
  const share = await readSharedBookmark(token.data);
  if (!share) error(404, "This share link is unavailable.");
  return { share };
};
