#!/bin/sh
set -eu

# Exercise startup and destructive reset paths with a fake Podman only.
fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT
export PATH="$fixture:$PATH"
export commands="$fixture/commands"
cat > "$fixture/podman" <<'SH'
#!/bin/sh
echo "$*" >> "$commands"
case "$1" in
  container) test -n "$mounted" ;;
  inspect) echo "$mounted" ;;
  volume)
    if [ "$2" = exists ]; then
      case " $volumes " in
        *" $3 "*) exit 0 ;;
        *) exit 1 ;;
      esac
    fi ;;
esac
SH
chmod +x "$fixture/podman"
test "$(command -v podman)" = "$fixture/podman"
unset BOOKMARKABLE_POSTGRES_MAJOR
old=bookmarkable-dev-pgdata
new=$old-19
export mounted="" volumes=""

check_start() {
  : > "$commands"
  sh scripts/db up
  grep -q "^run .*--volume $1:/var/lib/postgresql .*postgres:$2$" "$commands"
}

check_refusal() {
  : > "$commands"
  if sh scripts/db "$1" 2>"$fixture/error"; then exit 1; fi
  grep -q 'PostgreSQL 19' "$fixture/error"
  if grep -Eq '^(start|run|stop|rm|volume rm) ' "$commands"; then exit 1; fi
}

check_start "$new" 19
volumes=$old
check_refusal up
check_refusal reset
volumes="$old $new"
check_start "$new" 19
mounted=$old
check_refusal up-existing
check_refusal up
check_refusal reset
mounted=$new
(BOOKMARKABLE_POSTGRES_MAJOR=18 check_refusal reset)
: > "$commands"
sh scripts/db up-existing
grep -q '^start bookmarkable-dev-db$' "$commands"
sh scripts/db reset
test "$(grep '^volume rm ' "$commands")" = "volume rm $new"
