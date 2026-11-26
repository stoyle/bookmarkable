import { env } from "node:process";
import pg from "pg";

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
  pool.on(
    "error",
    () => console.error("Idle Postgres connection failed."),
  );
  return pool;
}

export function database() {
  return pool ??= connectPool(5);
}

// Exports hold a cursor across response chunks, including client backpressure.
export function exportDatabase() {
  return exportsPool ??= connectPool(2, { allowExitOnIdle: true });
}

export function sessionDatabase() {
  return sessionsPool ??= connectPool(2, {
    allowExitOnIdle: true,
    statement_timeout: 2000,
  });
}
