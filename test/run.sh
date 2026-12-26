#!/bin/bash
# Runs the logic tests on Linux with real ssh and ssh-agent. No real keys or servers are used.
set -e; cd "$(dirname "$0")/.."; RH="$HOME"
# ssh always finds ~/.ssh in the real home folder. Everything the tests put there is removed again
mkdir -p "$RH/.ssh"; BEFORE=$(mktemp -d /tmp/fXXXX); [ ! -e "$RH/.ssh/known_hosts" ] || cp -p "$RH/.ssh/known_hosts" "$BEFORE/"; ls "$RH/.ssh" > "$BEFORE/list"
cleanup() {
  set +e; kill $PIDS 2>/dev/null
  if [ -e "$BEFORE/known_hosts" ]; then cp -p "$BEFORE/known_hosts" "$RH/.ssh/known_hosts"; else rm -f "$RH/.ssh/known_hosts"; fi
  for f in "$RH"/.ssh/keycourier_*.pub; do [ ! -e "$f" ] || grep -qxF "${f##*/}" "$BEFORE/list" || rm -f "$f"; done
  rm -rf "$BEFORE"
}
PIDS=""; trap cleanup EXIT
. test/env.sh
node test/config.test.js
node test/data.test.js
node test/update.test.js
env HOME="$H" SRV="$H/srv" KH="$RH/.ssh/known_hosts" node test/mac.test.js
R="$PWD"; W=$(mktemp -d /tmp/wXXXX); mkdir -p "$W/cwd" "$W/ad"; cd "$W/cwd"
env -u SSH_AUTH_SOCK TEMP=/tmp HOME="$W" APPDATA="$W/ad" APPSRC="$R/src" node "$R/test/windows.test.js"
