#!/bin/bash
# Builds KeyCourier for Mac and Windows. Run on a Mac with Docker: build/build.sh all. See docs/BUILD.md.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; OUT="${OUT:-$ROOT/out}"; N=KeyCourier; ID=local.patrick.keycourier
mkdir -p "$OUT"; cd "$OUT"
V="$(sed -n 's/.*"version":"\([0-9.]*\)".*/\1/p' "$ROOT/src/package.json")"
EL="$(sed -n 's/.*"electron": "\([0-9.]*\)".*/\1/p' "$ROOT/package.json")"
sources() { (cd "$ROOT" && find src package-lock.json build/icon.* build/extend.plist build/installer.nsi build/msi.js build/pkg -type f ! -name .DS_Store | LC_ALL=C sort | xargs shasum -a 256 | shasum -a 256 | cut -c1-64); }
# Never package an app that was built from other sources
fresh() { [ "$(cat app/sources 2>/dev/null)" = "$(sources)" ] || { echo "The app in $OUT/app is missing or outdated. Run: build.sh apps" >&2; exit 1; }; }

package() { # platform arch source extra...
  local p=$1 a=$2 k=$3; shift 3
  (cd "$ROOT" && run_logged npx electron-packager "$k" "$N" --platform="$p" --arch="$a" --electron-version="$EL" --asar --overwrite --out="$OUT/app" "$@")
}
run_logged() { "$@" > "$OUT/build.log" 2>&1 || { cat "$OUT/build.log" >&2; exit 1; }; }
fuses() { (cd "$ROOT" && run_logged npx electron-fuses write --app "$1" RunAsNode=off EnableNodeOptionsEnvironmentVariable=off EnableNodeCliInspectArguments=off OnlyLoadAppFromAsar=on); }

# Inside the Linux container: the apps and the Windows installer
linux() {
  rm -f "$N.pkg" "$N"-Mac-*.tar.gz "$N.dmg" "$N-Setup.exe" "$N.msi" SHA256SUMS.txt update.json
  rm -rf app source || { sleep 1; rm -rf app source; } # Finder may add a .DS_Store while the folder is being deleted
  mkdir -p app source; cp -r "$ROOT/src" source/mac; cp -r "$ROOT/src" source/win
  # Only the Windows version uses ssh2, so the Mac packager must not look for it
  node -e 'const fs=require("fs"),f="source/mac/package.json",p=JSON.parse(fs.readFileSync(f));delete p.dependencies;fs.writeFileSync(f,JSON.stringify(p))'
  mkdir source/win/node_modules; for m in ssh2 asn1 bcrypt-pbkdf safer-buffer tweetnacl; do cp -r "$ROOT/node_modules/$m" source/win/node_modules/; done
  rm -rf source/win/node_modules/ssh2/{lib/protocol/crypto/build,test,examples,util,install.js} # the optional C modules are left out
  node -e 'require("./source/win/node_modules/ssh2")'
  for a in arm64 x64; do
    package darwin $a "$OUT/source/mac" --icon="$ROOT/build/icon.icns" --app-bundle-id=$ID --extend-info="$ROOT/build/extend.plist" --darwin-dark-mode-support
    cp "app/$N-darwin-$a"/LICENSE* "app/$N-darwin-$a/$N.app/Contents/Resources/"; fuses "$OUT/app/$N-darwin-$a/$N.app"
  done
  package win32 x64 "$OUT/source/win" --icon="$ROOT/build/icon.ico" --no-prune --win32metadata.CompanyName=Patrick --win32metadata.FileDescription="$N" --win32metadata.ProductName="$N"
  fuses "$OUT/app/$N-win32-x64/$N.exe"
  makensis -V2 -DV="$V" -DAPP="$OUT/app/$N-win32-x64" -DICON="$ROOT/build/icon.ico" "-XOutFile \"$OUT/$N-Setup.exe\"" "$ROOT/build/installer.nsi"
  msi
  sources > app/sources
}
# The .msi for work PCs, made from the same app as the installer
msi() {
  local w; w="$(mktemp -d)"; cp -r "app/$N-win32-x64" "$w/app"; cp "$ROOT/build/icon.ico" "$w/"; echo "Your organization installs new versions" > "$w/managed"
  (cd "$w"; node "$ROOT/build/msi.js" "$V" app managed icon.ico > app.wxs; run_logged wixl -a x64 -o app.msi app.wxs
    # Remove the old version inside the transaction, so it comes back if the new one cannot be installed. wixl has no setting for this
    msibuild app.msi -q "UPDATE InstallExecuteSequence SET Sequence = 1501 WHERE Action = 'RemoveExistingProducts'"
    [ "$(msiinfo export app.msi InstallExecuteSequence | tr -d '\r' | awk '$1 == "RemoveExistingProducts" { print $NF }')" = 1501 ]
    [ "$(msiinfo export app.msi File | tail -n +4 | wc -l)" = "$(($(find app -type f ! -name .DS_Store | wc -l) + 1))" ])
  mv "$w/app.msi" "$N.msi"; rm -rf "$w"
}
apps() {
  docker build -q -t keycourier-build - <<< $'FROM node:22-bookworm\nRUN apt-get update && apt-get install -y --no-install-recommends nsis wixl msitools && rm -rf /var/lib/apt/lists/*' >/dev/null
  docker run --rm -v "$ROOT":/repo:ro -v "$OUT":/out -v keycourier-electron:/root/.cache/electron -e OUT=/out keycourier-build bash -ec '
    mkdir /w; cd /repo; tar --exclude=./.git --exclude=./node_modules --exclude=./out -cf - . | tar -xf - -C /w; cd /w
    npm ci --ignore-scripts --no-audit --no-fund --loglevel=error; bash build/build.sh linux'
}
hash_of() { codesign -dvvv "$1" 2>&1 | grep ^CDHash=; }
mac() {
  fresh; rm -rf "$N.pkg" "$N"-Mac-*.tar.gz
  # Work outside Documents: macOS tags files there, and codesign refuses the tags
  local pkg; pkg="$(mktemp -d)"; mkdir "$pkg/parts" "$pkg/scripts"; install -m 755 "$ROOT/build/pkg/postinstall" "$pkg/scripts/"
  for a in arm64 x64; do
    local root="$pkg/$a" app="$pkg/$a/$N.app"; mkdir "$root"; ditto "app/$N-darwin-$a/$N.app" "$app"; xattr -cr "$app"
    codesign --force --deep --sign - "$app" 2>/dev/null; codesign --verify --deep --strict "$app"
    [ "$(defaults read "$app/Contents/Info" CFBundleShortVersionString)" = "$V" ]
    COPYFILE_DISABLE=1 tar --no-xattrs --uid 0 --gid 0 -czf "$pkg/$a.tar.gz" -C "$root" "$N.app" # what installed apps fetch when they update themselves
    mkdir "$pkg/try"; tar -xzf "$pkg/$a.tar.gz" -C "$pkg/try"; codesign --verify --deep --strict "$pkg/try/$N.app"; [ "$(hash_of "$pkg/try/$N.app")" = "$(hash_of "$app")" ]; rm -rf "$pkg/try"
    pkgbuild --analyze --root "$root" "$pkg/$a.plist" >/dev/null; plutil -replace 0.BundleIsRelocatable -bool NO "$pkg/$a.plist"
    pkgbuild --root "$root" --component-plist "$pkg/$a.plist" --identifier "$ID.$a" --version "$V" --install-location /Applications --ownership recommended --scripts "$pkg/scripts" "$pkg/parts/$a.pkg" >/dev/null
  done
  sed -e "s/@V@/$V/g" -e "s/@ID@/$ID/g" -e "s/@N@/$N/g" "$ROOT/build/pkg/distribution.xml" > "$pkg/distribution.xml"
  productbuild --distribution "$pkg/distribution.xml" --resources "$ROOT/build/pkg" --package-path "$pkg/parts" "$pkg/done.pkg" >/dev/null
  # The package must hold exactly the two signed apps
  pkgutil --expand-full "$pkg/done.pkg" "$pkg/check"
  for a in arm64 x64; do
    codesign --verify --deep --strict "$pkg/check/$a.pkg/Payload/$N.app" # the signature covers every file in the app
    [ "$(hash_of "$pkg/check/$a.pkg/Payload/$N.app")" = "$(hash_of "$pkg/$a/$N.app")" ]
  done
  for a in arm64 x64; do mv "$pkg/$a.tar.gz" "$N-Mac-$a.tar.gz"; done; mv "$pkg/done.pkg" "$N.pkg"; rm -rf "$pkg"
}
dmg() {
  fresh; [ -f "$N.pkg" ] || { echo "Run build.sh mac first" >&2; exit 1; }
  rm -rf disk "$N.dmg"; mkdir disk; cp "$N.pkg" disk/; cp "$ROOT/docs/Read me first Mac.html" "disk/Read me first.html"
  hdiutil create -quiet -volname "$N" -srcfolder disk -fs HFS+ -format UDZO "$N.dmg"; hdiutil verify -quiet "$N.dmg"; rm -rf disk
}
sums() {
  fresh
  cp "$ROOT/docs/Read me first Mac.html" Mac-guide.html; cp "$ROOT/docs/Read me first Windows.html" Windows-guide.html
  shasum -a 256 "$N.dmg" "$N-Setup.exe" "$N.msi" "$N.pkg" "$N"-Mac-*.tar.gz > SHA256SUMS.txt; ls -lh "$N.dmg" "$N-Setup.exe" "$N.msi" SHA256SUMS.txt ./*-guide.html
}
# The app only accepts updates signed with this key. Keep a copy of it: without it, installed apps can no longer be updated
sign() {
  fresh # never sign installers that were built from other sources
  local key="${SIGN_KEY:-$HOME/Library/Application Support/KeyCourier Signing/update-key.pem}"
  [ -f "$key" ] || { echo "Missing the key for signing updates: $key" >&2; exit 1; }
  docker run --rm --network none -v "$ROOT":/repo:ro -v "$OUT":/out -v "$key":/key.pem:ro node:22-bookworm node /repo/build/sign.js "$V"
}
all() { apps; mac; dmg; sums; sign; }
"${1:-all}"
