import { AsyncLocalStorage } from "node:async_hooks";
import type { PoolClient, QueryResultRow } from "pg";
import { database } from "./db.ts";

export const ownerId = "00000000-0000-4000-8000-000000000001";

const library = new AsyncLocalStorage<
  { userId: string; reader?: PoolClient }
>();

export function withLibrary<T>(userId: string, run: () => T) {
  return library.run({ userId }, run);
}

function requireLibrary() {
  const context = library.getStore();
  if (!context) throw new Error("A library user is required.");
  return context;
}

export async function libraryTransaction(readOnly = false, pool = database()) {
  const { userId } = requireLibrary();
  const client = await pool.connect();
  try {
    await client.query(
      readOnly
        ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL ROLE bookmarkable_library"
        : "BEGIN; SET LOCAL ROLE bookmarkable_library",
    );
    await client.query("SELECT set_config('bookmarkable.user_id', $1, true)", [
      userId,
    ]);
    return client;
  } catch (error) {
    client.release(true);
    throw error;
  }
}

async function runLibraryTransaction<T>(
  readOnly: boolean,
  run: (client: PoolClient) => Promise<T>,
) {
  const client = await libraryTransaction(readOnly);
  let discard = false;
  try {
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    discard = !await rollbackLibrary(client);
    throw error;
  } finally {
    client.release(discard);
  }
}

export function withLibraryWrite<T>(run: (client: PoolClient) => Promise<T>) {
  return runLibraryTransaction(false, run);
}

export function withLibraryRead<T>(run: () => Promise<T>) {
  const context = requireLibrary();
  if (context.reader) return run();
  return runLibraryTransaction(
    true,
    (reader) => library.run({ ...context, reader }, run),
  );
}

export function libraryQuery<Row extends QueryResultRow = QueryResultRow>(
  sql: string,
  values?: unknown[],
) {
  const reader = library.getStore()?.reader;
  return reader
    ? reader.query<Row>(sql, values)
    : runLibraryTransaction(false, (client) => client.query<Row>(sql, values));
}

async function rollbackLibrary(client: PoolClient) {
  try {
    await client.query("ROLLBACK");
    return true;
  } catch {
    return false;
  }
}
