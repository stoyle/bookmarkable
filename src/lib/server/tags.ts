import { libraryQuery } from "./library-db.ts";

export async function tagCounts() {
  const { rows } = await libraryQuery<{ tag: string; count: number }>(
    `SELECT tag, count(DISTINCT bookmarks.id)::int AS count
     FROM bookmarks CROSS JOIN LATERAL unnest(tags) AS tag
     WHERE trashed_at IS NULL GROUP BY tag ORDER BY tag`,
  );
  return rows;
}

export async function removeTag(tag: string) {
  const result = await libraryQuery(
    "UPDATE bookmarks SET tags = array_remove(tags, $1) WHERE tags @> ARRAY[$1::text]",
    [tag],
  );
  return result.rowCount ?? 0;
}
