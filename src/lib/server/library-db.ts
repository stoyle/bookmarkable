import { AsyncLocalStorage } from "node:async_hooks";
import type { PoolClient, QueryResultRow } from "pg";
import { database } from "./db.ts";

export const ownerId = "00000000-0000-4000-8000-000000000001";

const libraryUser = new AsyncLocalStorage<string>();

export function withLibrary<T>(userId: string, run: () => T) {
  return libraryUser.run(userId, run);
}

function requireLibrary() {
  const id = libraryUser.getStore();
  if (!id) throw new Error("A library user is required.");
  return id;
}

export async function libraryTransaction(readOnly = false) {
  const id = requireLibrary();
  const client = await database().connect();
  try {
    await client.query(
      readOnly ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN",
    );
    await client.query("SET LOCAL ROLE bookmarkable_library");
    await client.query("SELECT set_config('bookmarkable.user_id', $1, true)", [
      id,
    ]);
    return client;
  } catch (error) {
    client.release(true);
    throw error;
  }
}

export async function libraryQuery<Row extends QueryResultRow = QueryResultRow>(
  sql: string,
  values?: unknown[],
) {
  const client = await libraryTransaction();
  let discard = false;
  try {
    const rows = await client.query<Row>(sql, values);
    await client.query("COMMIT");
    return rows;
  } catch (error) {
    discard = !await rollbackLibrary(client);
    throw error;
  } finally {
    client.release(discard);
  }
}

async function rollbackLibrary(client: PoolClient) {
  try {
    await client.query("ROLLBACK");
    return true;
  } catch {
    return false;
  }
}
