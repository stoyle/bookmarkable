import { env } from "node:process";
import pg from "pg";
import { logServerError } from "./server-log.ts";

let pool: pg.Pool | undefined;
let exportsPool: pg.Pool | undefined;
let sessionsPool: pg.Pool | undefined;

function connectPool(
  max: number,
  options: Pick<pg.PoolConfig, "allowExitOnIdle" | "statement_timeout"> = {},
) {
  if (!env.DATABASE_URL) {
    throw new Error("Set DATABASE_URL before starting Bookmarkable.");
  }
  const pool = new pg.Pool({
    connectionString: env.DATABASE_URL,
    max,
    connectionTimeoutMillis: 5000,
    ...options,
  });
  pool.on("error", (error) =>
    logServerError("database.idle_connection_error", error),
  );
  return pool;
}

export function database() {
  pool ??= connectPool(5);
  return pool;
}

export async function requirePostgres19() {
  const {
    rows: [server],
  } = await database().query<{ version: number }>(
    "SELECT current_setting('server_version_num')::int AS version",
  );
  if (server.version < 190000) {
    throw new Error(
      "Bookmarkable requires PostgreSQL 19 or later. Upgrade the database before starting the app.",
    );
  }
}

// Exports hold a cursor across response chunks, including client backpressure.
export function exportDatabase() {
  exportsPool ??= connectPool(2, { allowExitOnIdle: true });
  return exportsPool;
}

export function sessionDatabase() {
  sessionsPool ??= connectPool(2, {
    allowExitOnIdle: true,
    statement_timeout: 2000,
  });
  return sessionsPool;
}
