import type { PoolClient } from "pg";
import {
  collectionDepth,
  type Collection,
  type CollectionInput,
} from "../collections.ts";
import { libraryQuery, withLibraryWrite } from "./library-db.ts";

const tree = `WITH RECURSIVE tree AS (
  SELECT id,name,icon,parent_id,ARRAY[]::uuid[] AS ancestors, ARRAY[name] AS path
  FROM collections WHERE parent_id IS NULL
  UNION ALL
  SELECT c.id,c.name,c.icon,c.parent_id,t.ancestors || t.id,t.path || c.name
  FROM collections c JOIN tree t ON c.parent_id = t.id
) SELECT * FROM tree ORDER BY path`;

export async function listCollections() {
  return (await libraryQuery<Collection>(tree)).rows;
}

// Serialize hierarchy changes per library, including imports, so two moves
// cannot simultaneously make each collection the other's parent.
export async function lockCollections(client: PoolClient) {
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtext('collections'),hashtext(library_user_id()::text))",
  );
}

export async function saveCollection({
  id,
  parent,
  name,
  icon,
}: CollectionInput) {
  return withLibraryWrite(async (client) => {
    await lockCollections(client);
    const { rows } = await client.query<Collection>(tree);
    const destination = rows.find((item) => item.id === parent);
    if (
      (id && !rows.some((item) => item.id === id)) ||
      (parent && !destination)
    )
      return { error: "Collection not found." };
    if (id && (parent === id || destination?.ancestors.includes(id)))
      return { error: "Choose a parent outside this collection." };
    let depth = 1;
    for (const item of rows) {
      const at = item.ancestors.indexOf(id);
      if (at >= 0) depth = Math.max(depth, item.path.length - at);
    }
    if ((destination?.path.length ?? 0) + depth > collectionDepth)
      return { error: "Choose a parent closer to the top level." };
    const result = await client.query<{ id: string }>(
      id
        ? "UPDATE collections SET name=$1, icon=$2, parent_id=$3 WHERE id=$4 RETURNING id"
        : "INSERT INTO collections (name,icon,parent_id) VALUES ($1,$2,$3) RETURNING id",
      id ? [name, icon, parent || null, id] : [name, icon, parent || null],
    );
    return { id: result.rows[0].id };
  }).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "23505")
      return { error: "This name is already in use here." };
    throw error;
  });
}

export function removeCollection(id: string) {
  return withLibraryWrite(async (client) => {
    await lockCollections(client);
    const result = await client.query(
      "DELETE FROM collections WHERE id=$1 AND NOT EXISTS (SELECT FROM collections WHERE parent_id=$1)",
      [id],
    );
    return result.rowCount === 1;
  });
}

export async function moveBookmarks(ids: string[], collection: string) {
  const result = await libraryQuery(
    `WITH destination AS MATERIALIZED (SELECT id FROM collections WHERE id=$2 FOR KEY SHARE)
    UPDATE bookmarks SET collection_id=$2
    WHERE id=ANY($1::uuid[]) AND trashed_at IS NULL
      AND ($2::uuid IS NULL OR EXISTS (SELECT FROM destination))`,
    [ids, collection || null],
  );
  return result.rowCount ?? 0;
}
