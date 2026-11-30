#!/bin/sh
set -eu

container_name=bookmarkable-dev-db
fresh=bookmarkable_test_fresh_$$
legacy=bookmarkable_test_legacy_$$

./scripts/db up-existing
container exec "$container_name" createdb -U bookmarkable "$fresh"
cleanup() {
  container exec "$container_name" dropdb -U bookmarkable --if-exists "$fresh"
  if [ "${legacy_created:-}" = yes ]; then
    container exec "$container_name" dropdb -U bookmarkable "$legacy"
  fi
}
trap cleanup EXIT
container exec "$container_name" createdb -U bookmarkable "$legacy"
legacy_created=yes

psql_in_container() {
  container exec -i "$container_name" psql -X -v ON_ERROR_STOP=1 -At -U bookmarkable "$@"
}

migrate_database() {
  DATABASE_URL="postgres://bookmarkable:bookmarkable-dev@127.0.0.1:55432/$1?sslmode=disable" deno task migrate
}

migrate_database "$fresh"
test "$(psql_in_container -d "$fresh" -c "SELECT to_regclass('bookmark_versions')")" = bookmark_versions
DATABASE_URL="postgres://bookmarkable:bookmarkable-dev@127.0.0.1:55432/$fresh?sslmode=disable" \
  deno run --cached-only --frozen-lockfile --deny-import --no-prompt --allow-env --allow-net=127.0.0.1:55432 --allow-read=node_modules tests/starred_bookmark_database.ts
DATABASE_URL="postgres://bookmarkable:bookmarkable-dev@127.0.0.1:55432/$fresh?sslmode=disable" \
  deno run --cached-only --frozen-lockfile --deny-import --no-prompt --allow-env --allow-net=127.0.0.1:55432 --allow-read=node_modules,src tests/run_bookmark_database.ts
DATABASE_URL="postgres://bookmarkable:bookmarkable-dev@127.0.0.1:55432/$fresh?sslmode=disable" \
  deno run --cached-only --frozen-lockfile --deny-import --no-prompt --allow-env --allow-net=127.0.0.1:55432 --allow-read=node_modules tests/accounts_database.ts
DATABASE_URL="postgres://bookmarkable:bookmarkable-dev@127.0.0.1:55432/$fresh?sslmode=disable" \
  deno run --cached-only --frozen-lockfile --deny-import --no-prompt --allow-env --allow-net=127.0.0.1:55432 --allow-read=node_modules tests/beta_accounts_database.ts
DATABASE_URL="postgres://bookmarkable:bookmarkable-dev@127.0.0.1:55432/$fresh?sslmode=disable" \
  deno run --cached-only --frozen-lockfile --deny-import --no-prompt --allow-env --allow-net=127.0.0.1:55432 --allow-read=node_modules tests/feeds_database.ts
DATABASE_URL="postgres://bookmarkable:bookmarkable-dev@127.0.0.1:55432/$fresh?sslmode=disable" \
  deno run --cached-only --frozen-lockfile --deny-import --no-prompt --allow-env --allow-net=127.0.0.1:55432 --allow-read=node_modules tests/contact_messages_database.ts

psql_in_container -d "$legacy" -c "CREATE TABLE schema_migrations (name text PRIMARY KEY)"
for file in migrations/00[1-4]_*.sql; do
  sed '/^-- migrate:down/,$d' "$file" | psql_in_container -d "$legacy"
  psql_in_container -d "$legacy" -c "INSERT INTO schema_migrations VALUES ('$(basename "$file")')"
done
psql_in_container -d "$legacy" -c "INSERT INTO bookmarks (url, url_digest, domain, title) VALUES ('https://example.org', decode('01', 'hex'), 'example.org', 'Existing bookmark')"
psql_in_container -d "$legacy" <<'SQL'
UPDATE bookmarks SET latest_version = 1, article_html = '<p>Current reader</p>',
  original_html = '<p>Current layout</p>', article_text = 'Current reader',
  capture_state = 'ready', archived_at = '2026-01-15T12:00:00Z';
INSERT INTO bookmark_versions (bookmark_id, version, title, article_html, original_html)
SELECT id, 1, title, '<p>Earlier reader</p>', '<p>Earlier layout</p>' FROM bookmarks;
SQL
psql_in_container -d "$legacy" < scripts/adopt-dbmate.sql
migrate_database "$legacy"
test "$(psql_in_container -d "$legacy" -c "SELECT title FROM bookmarks")" = "Existing bookmark"
test "$(psql_in_container -d "$legacy" -c "SELECT added_via IS NULL AND added_device IS NULL AND imported_at IS NULL FROM bookmarks")" = t
test "$(psql_in_container -d "$legacy" -c "SELECT starred FROM bookmarks")" = f
test "$(psql_in_container -d "$legacy" -c "SELECT latest_version FROM bookmarks")" = 2
test "$(psql_in_container -d "$legacy" -c "SELECT article_html || original_html FROM bookmark_versions WHERE version = 1")" = "<p>Earlier reader</p><p>Earlier layout</p>"
test "$(psql_in_container -d "$legacy" -c "SELECT article_html || original_html FROM bookmark_versions WHERE version = 2")" = "<p>Current reader</p><p>Current layout</p>"
test "$(psql_in_container -d "$legacy" -c "SELECT count(*) FROM schema_migrations WHERE version IN ('001', '002', '003', '004')")" = 4

test "$(psql_in_container -d "$legacy" -c "SELECT read_at = '2026-01-15T12:00:00Z' AND archived_at IS NULL FROM bookmarks")" = t
test "$(psql_in_container -d "$legacy" -c "SELECT indisvalid FROM pg_index WHERE indexrelid = 'bookmarks_owner_read_later_idx'::regclass")" = t
# An older instance can still send the Archive update during a rolling deploy.
psql_in_container -d "$legacy" -c "UPDATE bookmarks SET read_at = NULL, archived_at = '2026-02-01T10:00:00Z'"
test "$(psql_in_container -d "$legacy" -c "SELECT read_at = '2026-02-01T10:00:00Z' AND archived_at IS NULL FROM bookmarks")" = t
psql_in_container -d "$legacy" -c "UPDATE bookmarks SET archived_at = '2026-03-01T10:00:00Z'"
test "$(psql_in_container -d "$legacy" -c "SELECT read_at = '2026-02-01T10:00:00Z' AND archived_at IS NULL FROM bookmarks")" = t
