#!/bin/sh
set -eu

fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT
cp pnpm-workspace.yaml "$fixture/"
cd "$fixture"
echo 'throw new Error("pnpmfile hook executed")' > .pnpmfile.cjs
mkdir package
cat > package/package.json <<'JSON'
{
  "name": "hook-probe",
  "version": "1.0.0",
  "scripts": {
    "preinstall": "exit 1",
    "install": "exit 1",
    "postinstall": "exit 1"
  }
}
JSON
tar -czf dependency.tgz package
cat > package.json <<'JSON'
{
  "private": true,
  "dependencies": { "hook-probe": "file:dependency.tgz" },
  "scripts": {
    "preinstall": "exit 1",
    "install": "exit 1",
    "postinstall": "exit 1",
    "prepare": "exit 1",
    "prebuild": "exit 1",
    "build": "echo invoked > result",
    "postbuild": "exit 1"
  }
}
JSON
pnpm install --offline --no-frozen-lockfile
pnpm run build
test "$(cat result)" = invoked
