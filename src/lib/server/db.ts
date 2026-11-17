import { env } from "node:process";
import pg from "pg";

let pool: pg.Pool | undefined;

export function database() {
  if (!pool) {
    if (!env.DATABASE_URL) {
      throw new Error("Set DATABASE_URL before starting Bookmarkable.");
    }
    pool = new pg.Pool({
      connectionString: env.DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 5000,
    });
    pool.on(
      "error",
      (error) =>
        console.error("Idle Postgres connection failed:", error.message),
    );
  }

  return pool;
}
