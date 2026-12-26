import { libraryReturn } from "../library-url.ts";
import { libraryQuery } from "./library-db.ts";

export async function listSavedSearches(limit?: number) {
  const { rows } = await libraryQuery<{
    id: string;
    name: string;
    path: string;
  }>(
    "SELECT id, name, path FROM saved_searches ORDER BY lower(name), id LIMIT $1",
    [limit ?? null],
  );
  return rows.map((search) => ({
    ...search,
    path: libraryReturn(search.path),
  }));
}

export async function addSavedSearch(name: string, path: string) {
  const result = await libraryQuery(
    "INSERT INTO saved_searches (name, path) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    [name, path],
  );
  return result.rowCount === 1;
}

export async function renameSavedSearch(id: string, name: string) {
  return (
    (
      await libraryQuery("UPDATE saved_searches SET name = $2 WHERE id = $1", [
        id,
        name,
      ])
    ).rowCount === 1
  );
}

export async function removeSavedSearch(id: string) {
  return (
    (await libraryQuery("DELETE FROM saved_searches WHERE id = $1", [id]))
      .rowCount === 1
  );
}
