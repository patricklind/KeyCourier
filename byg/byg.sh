#!/bin/bash
# Bygger SSH til server (KeyCourier) på Linux. Se docs/BYG.md. Brug: byg.sh app|mac|win|dmg
set -euo pipefail
ROD="$(cd "$(dirname "$0")/.." && pwd)"; UD="${UD:-$ROD/ud}"; EL=45.8.2; N="SSH til server"
V="$(node -p "require('$ROD/src/package.json').version")"
: "${RCODESIGN:=rcodesign}" "${MKBOM:=mkbom}" "${MAKENSIS:=makensis}" "${MKFS_HFS:=mkfs.hfsplus}" "${HFSPLUS:=hfsplus}" "${DMG:=dmg}"
mkdir -p "$UD"; cd "$UD"
pak() { # platform arkitektur kildemappe ekstra...
  local p=$1 a=$2 k=$3; shift 3
  rm -rf "app/$N-$p-$a"
  (cd "$ROD" && npx electron-packager "$k" "$N" --platform=$p --arch=$a --electron-version=$EL ${ELECTRON_ZIP:+--electron-zip-dir="$ELECTRON_ZIP"} --asar --out="$UD/app" "$@") 2>&1 | tail -1
}
fuses() { (cd "$ROD" && npx electron-fuses write --app "$1" RunAsNode=off EnableNodeOptionsEnvironmentVariable=off EnableNodeCliInspectArguments=off OnlyLoadAppFromAsar=on) | tail -1; }
app() {
  rm -rf kilde; mkdir -p kilde licens; cp -r "$ROD/src" kilde/mac; cp -r "$ROD/src" kilde/win; mkdir kilde/win/node_modules
  # Mac bruger ikke ssh2, og pakkeværktøjet skal derfor ikke lede efter det
  node -e 'const fs=require("fs"),f="kilde/mac/package.json",p=JSON.parse(fs.readFileSync(f));delete p.dependencies;fs.writeFileSync(f,JSON.stringify(p))'
  # ssh2 bruges kun i Windows-udgaven; de valgfrie C-moduler følger ikke med
  for m in ssh2 asn1 bcrypt-pbkdf safer-buffer tweetnacl; do cp -r "$ROD/node_modules/$m" kilde/win/node_modules/; done
  rm -rf kilde/win/node_modules/ssh2/{lib/protocol/crypto/build,test,examples,util,install.js}
  for a in arm64 x64; do
    pak darwin $a "$UD/kilde/mac" --icon="$ROD/byg/icon.icns" --app-bundle-id=local.patrick.ssh-til-server --extend-info="$ROD/byg/extend.plist" --darwin-dark-mode-support
    A="app/$N-darwin-$a/$N.app"; cp "app/$N-darwin-$a"/LICENSE* "$A/Contents/Resources/"
    fuses "$UD/$A"; "$RCODESIGN" sign "$A" 2>&1 | tail -1   # fuses før signering
  done
  pak win32 x64 "$UD/kilde/win" --icon="$ROD/byg/icon.ico" --no-prune --win32metadata.CompanyName=Patrick --win32metadata.FileDescription="$N" --win32metadata.ProductName="$N"
  [ "${UDEN_FUSES:-}" ] || fuses "$UD/app/$N-win32-x64/$N.exe"
}
mac() { MKBOM="$MKBOM" VERSION="$V" python3 -W ignore "$ROD/byg/mkpkg.py"; python3 "$ROD/byg/kontrol-bom.py"; python3 "$ROD/byg/kontrol-pkg.py"; }
win() { rm -f "$N Setup.exe"; "$MAKENSIS" -V2 -DV="$V" -DAPP="$UD/app/$N-win32-x64" -DIKON="$ROD/byg/icon.ico" "-XOutFile \"$UD/$N Setup.exe\"" "$ROD/byg/inst.nsi"; ls -l "$N Setup.exe"; }
dmg() {
  rm -f disk.img "$N.dmg"; truncate -s $(( $(stat -c %s "$N.pkg") / 1048576 + 20 ))M disk.img; "$MKFS_HFS" -v "$N" disk.img | tail -1
  "$HFSPLUS" disk.img add "$N.pkg" "/$N.pkg"; "$HFSPLUS" disk.img add "$ROD/docs/Read me first Mac.html" "/Read me first.html"
  "$HFSPLUS" disk.img chmod 100644 "/$N.pkg"; "$HFSPLUS" disk.img chmod 100644 "/Read me first.html"
  "$DMG" build disk.img "$N.dmg" | tail -1; rm disk.img; ls -l "$N.dmg"
}
"$1"
