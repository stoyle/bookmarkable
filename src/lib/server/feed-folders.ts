import { libraryQuery } from "./library-db.ts";

export function listFeedFolders() {
  return libraryQuery<{ id: string; name: string }>(
    "SELECT id, name FROM feed_folders ORDER BY lower(name), id",
  ).then(({ rows }) => rows);
}

export async function createFeedFolder(name: string) {
  const { rowCount } = await libraryQuery(
    "INSERT INTO feed_folders (name) VALUES ($1) ON CONFLICT DO NOTHING",
    [name],
  );
  return rowCount === 1;
}

export async function renameFeedFolder(id: string, name: string) {
  const { rowCount } = await libraryQuery(
    "UPDATE feed_folders SET name = $2 WHERE id = $1",
    [id, name],
  );
  return rowCount === 1;
}

export async function removeFeedFolder(id: string) {
  const { rowCount } = await libraryQuery(
    "DELETE FROM feed_folders WHERE id = $1",
    [id],
  );
  return rowCount === 1;
}

export async function moveFeedSubscriptions(
  ids: string[],
  folder: string | null,
) {
  const { rowCount } = await libraryQuery(
    `WITH destination AS MATERIALIZED (
       SELECT id FROM feed_folders WHERE id = $2 AND owner_id = library_user_id() FOR KEY SHARE
     )
     UPDATE feed_subscriptions SET folder_id = $2
     WHERE id = ANY($1::uuid[]) AND ($2::uuid IS NULL OR EXISTS (SELECT FROM destination))`,
    [ids, folder],
  );
  return rowCount ?? 0;
}
