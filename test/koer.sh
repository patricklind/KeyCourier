#!/bin/bash
# Kører logiktestene på Linux med ægte ssh og ssh-agent. Ingen rigtige nøgler eller servere bruges.
set -e; cd "$(dirname "$0")/.."; RH="$HOME"
# ssh finder altid ~/.ssh i den rigtige hjemmemappe. Alt, testen lægger dér, fjernes igen
mkdir -p "$RH/.ssh"; FOER=$(mktemp -d /tmp/fXXXX); [ ! -e "$RH/.ssh/known_hosts" ] || cp -p "$RH/.ssh/known_hosts" "$FOER/"; ls "$RH/.ssh" > "$FOER/liste"
ryd() {
  kill $PIDS 2>/dev/null
  if [ -e "$FOER/known_hosts" ]; then cp -p "$FOER/known_hosts" "$RH/.ssh/known_hosts"; else rm -f "$RH/.ssh/known_hosts"; fi
  for f in "$RH"/.ssh/ssh-til-server_*.pub; do [ ! -e "$f" ] || grep -qxF "${f##*/}" "$FOER/liste" || rm -f "$f"; done
  rm -rf "$FOER"
}
PIDS=""; trap ryd EXIT
. test/env.sh
node test/config.test.js
env HOME="$H" SRV="$H/srv" KH="$RH/.ssh/known_hosts" node test/mac.test.js
R="$PWD"; W=$(mktemp -d /tmp/wXXXX); mkdir -p "$W/cwd" "$W/ad"; cd "$W/cwd"
env -u SSH_AUTH_SOCK TEMP=/tmp HOME="$W" APPDATA="$W/ad" APPSRC="$R/src" node "$R/test/windows.test.js"
