#!/bin/sh
set -eu

container_name=bookmarkable-dev-db
fresh=bookmarkable_test_fresh_$$
legacy=bookmarkable_test_legacy_$$

./scripts/db up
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
  deno run --allow-env --allow-net=127.0.0.1:55432 --allow-read=node_modules --no-prompt tests/bookmark_database.ts

psql_in_container -d "$legacy" -c "CREATE TABLE schema_migrations (name text PRIMARY KEY)"
for file in migrations/00[1-4]_*.sql; do
  sed '/^-- migrate:down/,$d' "$file" | psql_in_container -d "$legacy"
  psql_in_container -d "$legacy" -c "INSERT INTO schema_migrations VALUES ('$(basename "$file")')"
done
psql_in_container -d "$legacy" -c "INSERT INTO bookmarks (url, url_digest, domain, title) VALUES ('https://example.org', decode('01', 'hex'), 'example.org', 'Existing bookmark')"
psql_in_container -d "$legacy" < scripts/adopt-dbmate.sql
migrate_database "$legacy"
test "$(psql_in_container -d "$legacy" -c "SELECT title FROM bookmarks")" = "Existing bookmark"
test "$(psql_in_container -d "$legacy" -c "SELECT count(*) FROM schema_migrations WHERE version IN ('001', '002', '003', '004')")" = 4
