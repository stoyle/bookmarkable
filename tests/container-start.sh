#!/bin/sh
set -eu

test_dir=$(mktemp -d)
trap 'rm -rf "$test_dir"' EXIT
export PATH="$test_dir:$PATH"
export STARTUP_LOG="$test_dir/startup.log"
export DATABASE_URL=postgres://example.invalid/bookmarkable
export ORIGIN=https://bookmarkable.example
export HOST=0.0.0.0 PORT=8080
unset BOOKMARKABLE_DEV_USER MIGRATION_STATUS

cat > "$test_dir/dbmate" <<'SH'
#!/bin/sh
printf '%s\n' "dbmate $*" >> "$STARTUP_LOG"
exit "${MIGRATION_STATUS:-0}"
SH
cat > "$test_dir/deno" <<'SH'
#!/bin/sh
printf '%s\n' "server $HOST $PORT $ORIGIN" >> "$STARTUP_LOG"
SH
chmod +x "$test_dir/dbmate" "$test_dir/deno"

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
server 0.0.0.0 8080 https://bookmarkable.example
EOF
diff -u "$test_dir/expected" "$STARTUP_LOG"
