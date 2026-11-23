#!/bin/sh
set -eu

test_dir=$(mktemp -d)
trap 'rm -rf "$test_dir"' EXIT
export PATH="$test_dir:$PATH"
export STARTUP_LOG="$test_dir/startup.log"
export DATABASE_URL=postgres://example.invalid/bookmarkable
export ORIGIN=https://bookmarkable.example
export HOST=0.0.0.0 PORT=8080 TMPDIR="$test_dir"
unset BOOKMARKABLE_DEV_USER BOOKMARKABLE_DEPLOYED_AT MIGRATION_STATUS
export TEST_DEPLOY_TIMESTAMP=2026-11-23T10:30:00Z

cat > "$test_dir/dbmate" <<'SH'
#!/bin/sh
printf '%s\n' "dbmate $*" >> "$STARTUP_LOG"
exit "${MIGRATION_STATUS:-0}"
SH
cat > "$test_dir/deno" <<'SH'
#!/bin/sh
printf '%s\n' "server $HOST $PORT $ORIGIN $BOOKMARKABLE_DEPLOYED_AT" >> "$STARTUP_LOG"
SH
cat > "$test_dir/date" <<'SH'
#!/bin/sh
printf '%s\n' "$TEST_DEPLOY_TIMESTAMP"
SH
chmod +x "$test_dir/dbmate" "$test_dir/deno" "$test_dir/date"

if BOOKMARKABLE_DEV_USER=owner sh scripts/start-container 2>/dev/null; then
  echo "Container accepted a development user" >&2
  exit 1
fi
test ! -e "$STARTUP_LOG"

if MIGRATION_STATUS=1 sh scripts/start-container; then
  echo "Container started after a migration failure" >&2
  exit 1
fi
test "$(cat "$STARTUP_LOG")" = \
  'dbmate --wait --migration-lock --migrations-dir migrations --no-dump-schema migrate'

: > "$STARTUP_LOG"
sh scripts/start-container
cat > "$test_dir/expected" <<'EOF'
dbmate --wait --migration-lock --migrations-dir migrations --no-dump-schema migrate
server 0.0.0.0 8080 https://bookmarkable.example 2026-11-23T10:30:00Z
EOF
diff -u "$test_dir/expected" "$STARTUP_LOG"

: > "$STARTUP_LOG"
TEST_DEPLOY_TIMESTAMP=2026-11-23T11:30:00Z sh scripts/start-container
diff -u "$test_dir/expected" "$STARTUP_LOG"

: > "$STARTUP_LOG"
BOOKMARKABLE_DEPLOYED_AT=2026-11-23T12:30:00Z sh scripts/start-container
test "$(tail -n 1 "$STARTUP_LOG")" = \
  'server 0.0.0.0 8080 https://bookmarkable.example 2026-11-23T12:30:00Z'
