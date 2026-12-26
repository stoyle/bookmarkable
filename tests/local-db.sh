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

check_start "$new" 19
volumes=$old
check_start "$old" 18
volumes="$old $new"
check_start "$new" 19
(BOOKMARKABLE_POSTGRES_MAJOR=18 check_start "$old" 18)

mounted=$new
: > "$commands"
if BOOKMARKABLE_POSTGRES_MAJOR=18 sh scripts/db reset 2>"$fixture/error"; then exit 1; fi
grep -q 'Refusing to reset' "$fixture/error"
if grep -Eq '^(stop|rm|volume rm) ' "$commands"; then exit 1; fi
unset BOOKMARKABLE_POSTGRES_MAJOR
sh scripts/db reset
test "$(grep '^volume rm ' "$commands")" = "volume rm $new"
