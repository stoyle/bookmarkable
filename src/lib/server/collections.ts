import { isCurrentOrder, orderRevision } from "./order.ts";
import type { PoolClient } from "pg";
import {
  collectionDepth,
  type Collection,
  type CollectionInput,
} from "../collections.ts";
import { libraryQuery, withLibraryWrite } from "./library-db.ts";

const tree = `WITH RECURSIVE tree AS (
  SELECT id,name,icon,parent_id,sort_position,ARRAY[]::uuid[] AS ancestors, ARRAY[name] AS path
  FROM collections WHERE parent_id IS NULL
  UNION ALL
  SELECT c.id,c.name,c.icon,c.parent_id,c.sort_position,t.ancestors || t.id,t.path || c.name
  FROM collections c JOIN tree t ON c.parent_id = t.id
) SEARCH DEPTH FIRST BY sort_position, name, id SET sort_path
SELECT id,name,icon,parent_id,ancestors,path FROM tree ORDER BY sort_path`;

export async function listCollections() {
  return (await libraryQuery<Collection>(tree)).rows;
}

export async function collectionCounts() {
  const { rows } = await libraryQuery<{ id: string; count: number }>(
    `SELECT coalesce(collection_id::text,'unfiled') AS id, count(*)::int AS count
     FROM bookmarks WHERE trashed_at IS NULL GROUP BY collection_id`,
  );
  const counts = Object.fromEntries(rows.map((row) => [row.id, row.count]));
  counts[""] = rows.reduce((sum, row) => sum + row.count, 0);
  return counts;
}

export async function collectionPage(page: number) {
  const size = 100;
  const { rows } = await libraryQuery<Collection>(
    `${tree} LIMIT $1 OFFSET $2`,
    [size + 1, (page - 1) * size],
  );
  return { collections: rows.slice(0, size), hasNext: rows.length > size };
}

const siblings = `FROM collections WHERE parent_id IS NOT DISTINCT FROM $1::uuid
  ORDER BY sort_position, name, id`;

export async function listCollectionOrder(parent: string) {
  const { rows } = await libraryQuery<{ id: string; title: string }>(
    `SELECT id, concat_ws(' ',nullif(icon,''),name) AS title ${siblings}`,
    [parent || null],
  );
  return { items: rows, revision: orderRevision(rows) };
}

// Serialize hierarchy changes per library, including imports, so two moves
// cannot simultaneously make each collection the other's parent.
export async function lockCollections(client: PoolClient) {
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtext('collections'),hashtext(library_user_id()::text))",
  );
}

export function reorderCollections(
  change:
    | { parent: string; ids: string[]; revision: string }
    | { id: string; before: string | null },
) {
  return withLibraryWrite(async (client) => {
    await lockCollections(client);
    let parent: string | null;
    if ("parent" in change) parent = change.parent || null;
    else {
      const { rows } = await client.query<{ parent_id: string | null }>(
        "SELECT parent_id FROM collections WHERE id=$1",
        [change.id],
      );
      if (!rows.length) return false;
      parent = rows[0].parent_id;
    }
    const { rows } = await client.query<{ id: string }>(
      `SELECT id ${siblings}`,
      [parent],
    );
    let ids: string[];
    if ("ids" in change) {
      if (!isCurrentOrder(rows, change.ids, change.revision)) return false;
      ids = change.ids;
    } else {
      ids = rows.map((row) => row.id).filter((id) => id !== change.id);
      const index =
        change.before === null ? ids.length : ids.indexOf(change.before);
      if (index < 0 || ids.length === rows.length) return false;
      ids.splice(index, 0, change.id);
    }
    await client.query(
      `UPDATE collections AS c SET sort_position=p.pos::int
       FROM unnest($1::uuid[]) WITH ORDINALITY AS p(id,pos)
       WHERE c.id=p.id AND c.sort_position IS DISTINCT FROM p.pos`,
      [ids],
    );
    return true;
  });
}

export async function saveCollection(
  input: Partial<CollectionInput> & { id: string },
) {
  const { id } = input;
  return withLibraryWrite(async (client) => {
    await lockCollections(client);
    const { rows } = await client.query<Collection>(tree);
    const current = rows.find((item) => item.id === id);
    const parent = input.parent ?? current?.parent_id ?? "";
    const name = input.name ?? current?.name;
    const icon = input.icon ?? current?.icon ?? "";
    const destination = rows.find((item) => item.id === parent);
    if (!name || (id && !current) || (parent && !destination))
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
        ? "UPDATE collections SET name=$1, icon=$2, sort_position=CASE WHEN parent_id IS NOT DISTINCT FROM $3 THEN sort_position END, parent_id=$3 WHERE id=$4 RETURNING id"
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

export function removeCollection(id: string, emptyOnly = false) {
  return withLibraryWrite(async (client) => {
    await lockCollections(client);
    if (emptyOnly) {
      await client.query("SELECT id FROM collections WHERE id=$1 FOR UPDATE", [
        id,
      ]);
      const assigned = await client.query(
        "SELECT 1 FROM bookmarks WHERE collection_id=$1 LIMIT 1",
        [id],
      );
      if (assigned.rowCount) return false;
    }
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
