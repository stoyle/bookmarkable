function deploymentTimestamp(path: string): string {
  const configured = Deno.env.get("BOOKMARKABLE_DEPLOYED_AT");
  if (configured) return configured;

  try {
    const existing = Deno.readTextFileSync(path).trim();
    if (existing) return existing;
  } catch {
    // The first start has no timestamp file.
  }
  const timestamp = new Date().toISOString();
  try {
    Deno.writeTextFileSync(path, `${timestamp}\n`);
  } catch {
    // The timestamp is optional on hosts with a read-only filesystem.
  }
  return timestamp;
}

for (const name of ["DATABASE_URL", "ORIGIN"]) {
  if (!Deno.env.get(name)) {
    console.error(`Set ${name} before starting Bookmarkable.`);
    Deno.exit(1);
  }
}
const devUser = Deno.env.get("BOOKMARKABLE_DEV_USER") || "off";
if (devUser !== "off") {
  console.error("Development users are unavailable in production.");
  Deno.exit(1);
}

const { code } = await new Deno.Command("dbmate", {
  args: [
    "--wait",
    "--migration-lock",
    "--migrations-dir",
    "migrations",
    "--no-dump-schema",
    "migrate",
  ],
}).spawn().status;
if (code !== 0) Deno.exit(code);

const stampPath = `${
  Deno.env.get("TMPDIR") || "/tmp"
}/bookmarkable-deployed-at`;
Deno.env.set("HOST", Deno.env.get("HOST") || "0.0.0.0");
Deno.env.set("PORT", Deno.env.get("PORT") || "3000");
Deno.env.set("BODY_SIZE_LIMIT", Deno.env.get("BODY_SIZE_LIMIT") || "5M");
Deno.env.set("BOOKMARKABLE_DEPLOYED_AT", deploymentTimestamp(stampPath));

// Restore the same filesystem and subprocess permissions as the standalone server.
Deno.permissions.revokeSync({ name: "run" });
Deno.permissions.revokeSync({ name: "write" });
Deno.permissions.revokeSync({
  name: "read",
  path: "/tmp/bookmarkable-deployed-at",
});
Deno.permissions.revokeSync({ name: "read", path: stampPath });
await import(new URL("../build/index.js", import.meta.url).href);
