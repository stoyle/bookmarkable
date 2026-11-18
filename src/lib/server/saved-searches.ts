import { database } from "./db.ts";

export async function listSavedSearches(limit?: number) {
  const { rows } = await database().query<
    { id: string; name: string; path: string }
  >(
    "SELECT id, name, path FROM saved_searches ORDER BY lower(name), id LIMIT $1",
    [limit ?? null],
  );
  return rows;
}

export async function addSavedSearch(name: string, path: string) {
  const result = await database().query(
    "INSERT INTO saved_searches (name, path) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    [name, path],
  );
  return result.rowCount === 1;
}

export async function renameSavedSearch(id: string, name: string) {
  return (await database().query(
    "UPDATE saved_searches SET name = $2 WHERE id = $1",
    [id, name],
  )).rowCount === 1;
}

export async function removeSavedSearch(id: string) {
  return (await database().query("DELETE FROM saved_searches WHERE id = $1", [
    id,
  ])).rowCount === 1;
}
