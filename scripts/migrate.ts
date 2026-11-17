import pg from "pg";

const connectionString = Deno.env.get("DATABASE_URL");
if (!connectionString) {
  throw new Error("Set DATABASE_URL before running migrations.");
}

const directory = new URL("../migrations/", import.meta.url);
const files = [];
for await (const entry of Deno.readDir(directory)) {
  if (entry.isFile && /^\d+_.*\.sql$/.test(entry.name)) files.push(entry.name);
}

const db = new pg.Client({ connectionString });
await db.connect();
try {
  await db.query("BEGIN");
  await db.query("SELECT pg_advisory_xact_lock(410916729)");
  await db.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)",
  );

  for (const name of files.sort()) {
    const applied = await db.query(
      "SELECT 1 FROM schema_migrations WHERE name = $1",
      [name],
    );
    if (applied.rowCount) continue;
    await db.query(await Deno.readTextFile(new URL(name, directory)));
    await db.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
    console.log(`Applied ${name}`);
  }
  await db.query("COMMIT");
} catch (error) {
  await db.query("ROLLBACK");
  throw error;
} finally {
  await db.end();
}
