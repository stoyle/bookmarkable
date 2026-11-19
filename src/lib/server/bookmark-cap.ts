import { libraryQuery } from "./library-db.ts";

export const memberBookmarkCap = 10_000;
export const bookmarkCapMessage =
  "The 10,000-bookmark limit was reached. Permanently delete some bookmarks or import fewer links.";

export function isBookmarkCapError(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "P1001";
}

export async function remainingBookmarkCapacity() {
  const { rows } = await libraryQuery<{ count: number }>(
    `SELECT count(*)::int AS count FROM bookmarks
     WHERE trashed_at IS NULL OR trashed_at > now() - interval '24 hours'`,
  );
  return Math.max(0, memberBookmarkCap - rows[0].count);
}
