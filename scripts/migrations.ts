import { readdir, readFile } from "node:fs/promises";
import { env } from "node:process";
import pg from "pg";

export const migrationDirectory = new URL("../migrations/", import.meta.url);
export const migrationFilename = /^\d+_.*\.sql$/;

export async function migrate() {
  const connectionString = env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("Set DATABASE_URL before running migrations.");
  }

  const directory = await readdir(migrationDirectory, { withFileTypes: true });
  const files = directory.filter((entry) =>
    entry.isFile() && migrationFilename.test(entry.name)
  )
    .map((entry) => entry.name).sort();
  const db = new pg.Client({ connectionString });
  await db.connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(410916729)");
    await db.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)",
    );

    const appliedNames = [];
    for (const name of files) {
      const applied = await db.query(
        "SELECT 1 FROM schema_migrations WHERE name = $1",
        [name],
      );
      if (applied.rowCount) continue;
      await db.query(await readFile(new URL(name, migrationDirectory), "utf8"));
      await db.query("INSERT INTO schema_migrations (name) VALUES ($1)", [
        name,
      ]);
      appliedNames.push(name);
    }
    await db.query("COMMIT");
    for (const name of appliedNames) console.log(`Applied ${name}`);
    return appliedNames.length;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    await db.end();
  }
}
