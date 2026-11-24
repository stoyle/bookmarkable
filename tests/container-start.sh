#!/bin/sh
set -eu

test_dir=$(mktemp -d)
trap 'rm -rf "$test_dir"' EXIT
export PATH="$test_dir:$PATH"
export DATABASE_URL=postgres://example.invalid/bookmarkable
export ORIGIN=https://bookmarkable.example
export HOST=0.0.0.0 PORT=8080 TMPDIR="$test_dir"
unset BOOKMARKABLE_DEV_USER BOOKMARKABLE_DEPLOYED_AT MIGRATION_STATUS SHUTDOWN_TEST

mkdir "$test_dir/scripts" "$test_dir/build"
cp scripts/start-container.ts "$test_dir/scripts/"
cd "$test_dir"
start_container() {
  exec deno run --no-config --node-modules-dir=manual --no-prompt --deny-import --allow-env --allow-net \
    --allow-run="$test_dir/dbmate" --allow-read="build,node_modules,$test_dir/bookmarkable-deployed-at" \
    --allow-write="$test_dir/bookmarkable-deployed-at" scripts/start-container.ts >> startup.log
}

cat > dbmate <<'SH'
#!/bin/sh
printf '%s\n' "dbmate $*"
exit "${MIGRATION_STATUS:-0}"
SH
cat > build/index.js <<'JS'
import process from "node:process";

for (const permission of ["run", "write", "read"]) {
  const descriptor = permission === "run"
    ? { name: permission, command: Deno.env.get("TMPDIR") + "/dbmate" }
    : { name: permission, path: Deno.env.get("TMPDIR") + "/bookmarkable-deployed-at" };
  if (Deno.permissions.requestSync(descriptor).state !== "denied") {
    throw new Error("Server retained startup permission " + permission);
  }
}
const { HOST, PORT, ORIGIN, BOOKMARKABLE_DEPLOYED_AT, SHUTDOWN_TEST } = process.env;
if (SHUTDOWN_TEST === "1") {
  process.on("SIGTERM", () => {
    console.log("server received SIGTERM");
    process.exit(23);
  });
  setInterval(() => {}, 1000);
}
console.log("server", HOST, PORT, ORIGIN, BOOKMARKABLE_DEPLOYED_AT);
JS
chmod +x dbmate

if (BOOKMARKABLE_DEV_USER=owner; export BOOKMARKABLE_DEV_USER; start_container) 2>/dev/null; then
  echo "Container accepted a development user" >&2
  exit 1
fi
test ! -s startup.log

if (MIGRATION_STATUS=1; export MIGRATION_STATUS; start_container); then
  echo "Container started after a migration failure" >&2
  exit 1
fi
test "$(cat startup.log)" = \
  'dbmate --wait --migration-lock --migrations-dir migrations --no-dump-schema migrate'

: > startup.log
(start_container)
timestamp=$(cat bookmarkable-deployed-at)
test -n "$timestamp"
cat > expected <<EOF_EXPECTED
dbmate --wait --migration-lock --migrations-dir migrations --no-dump-schema migrate
server 0.0.0.0 8080 https://bookmarkable.example $timestamp
EOF_EXPECTED
diff -u expected startup.log

: > startup.log
sleep 0.1
(start_container)
diff -u expected startup.log

: > startup.log
(BOOKMARKABLE_DEPLOYED_AT=2026-11-23T12:30:00Z; export BOOKMARKABLE_DEPLOYED_AT; start_container)
test "$(tail -n 1 startup.log)" = \
  'server 0.0.0.0 8080 https://bookmarkable.example 2026-11-23T12:30:00Z'

: > startup.log
(SHUTDOWN_TEST=1; export SHUTDOWN_TEST; start_container) &
launcher_pid=$!
trap 'kill "$launcher_pid" 2>/dev/null || :; rm -rf "$test_dir"' EXIT
for attempt in 1 2 3 4 5 6 7 8 9 10; do
  if cmp -s startup.log expected; then break; fi
  sleep 0.1
done
diff -u expected startup.log
kill -TERM "$launcher_pid"
status=0
wait "$launcher_pid" || status=$?
trap 'rm -rf "$test_dir"' EXIT
test "$status" = 23
test "$(tail -n 1 startup.log)" = 'server received SIGTERM'
