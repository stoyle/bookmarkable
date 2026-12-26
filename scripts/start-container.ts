import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
function deploymentTimestamp(path: string): string {
  const configured = process.env.BOOKMARKABLE_DEPLOYED_AT;
  if (configured) return configured;

  try {
    const existing = readFileSync(path, "utf8").trim();
    if (existing) return existing;
  } catch {
    // The first start has no timestamp file.
  }
  const timestamp = new Date().toISOString();
  try {
    writeFileSync(path, `${timestamp}\n`);
  } catch {
    // The timestamp is optional on hosts with a read-only filesystem.
  }
  return timestamp;
}

for (const name of ["DATABASE_URL", "ORIGIN"]) {
  if (!process.env[name]) {
    console.error(`Set ${name} before starting Bookmarkable.`);
    process.exit(1);
  }
}
const devUser = process.env.BOOKMARKABLE_DEV_USER || "off";
if (devUser !== "off") {
  console.error("Development users are unavailable in production.");
  process.exit(1);
}

const migration = spawnSync(
  "dbmate",
  [
    "--wait",
    "--migration-lock",
    "--migrations-dir",
    "migrations",
    "--no-dump-schema",
    "migrate",
  ],
  { stdio: "inherit" },
);
if (migration.error) throw migration.error;
if (migration.status !== 0) process.exit(migration.status ?? 1);

const stampPath = `${process.env.TMPDIR || "/tmp"}/bookmarkable-deployed-at`;
process.env.HOST = process.env.HOST || "0.0.0.0";
process.env.PORT = process.env.PORT || "3000";
process.env.BODY_SIZE_LIMIT = process.env.BODY_SIZE_LIMIT || "5M";
process.env.BOOKMARKABLE_DEPLOYED_AT = deploymentTimestamp(stampPath);

process.permission.drop("child");
process.permission.drop("fs.write");
process.permission.drop("fs.read", stampPath);
await import(new URL("../build/start-server.ts", import.meta.url).href);
