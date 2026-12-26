# Build and test

## Test

Needs Linux with Node 22.12 or later and `openssh-client`.

```
npm ci
npm test
```

The tests use temporary keys and a local test server. `ssh` always looks in `~/.ssh` in your real home folder, so the tests briefly put files there and clean up afterwards. It is best to run them in a container:

```
docker run --rm -v "$PWD":/repo:ro node:22-bookworm bash -c 'cp -r /repo /w && cd /w && npm ci --ignore-scripts && npm test'
```

`test/ui.test.js` drives the real window and is not part of `npm test`.

## Build

Needs a Mac with Docker and Apple’s command line tools (`xcode-select --install`). The first run downloads Electron.

```
bash build/build.sh all
```

This runs these steps, which can also be run one at a time in this order:

| Step | What it does |
|---|---|
| `apps` | Builds the apps, the Windows installer and the .msi in a Linux container |
| `mac` | Signs the Mac apps locally (not approved by Apple), makes the .pkg and the two `.tar.gz` files that installed apps update themselves with, and checks their contents |
| `dmg` | Puts the .pkg and the guide in a .dmg |
| `sums` | Writes the checksums and copies the guides |
| `sign` | Signs `update.json`, which tells installed apps about the new version |

The result is in `out/`: `KeyCourier.dmg`, `KeyCourier.pkg`, `KeyCourier-Mac-arm64.tar.gz`, `KeyCourier-Mac-x64.tar.gz`, `update.json`, `KeyCourier-Setup.exe`, `KeyCourier.msi`, `Mac-guide.html`, `Windows-guide.html` and `SHA256SUMS.txt`. Upload all ten to a GitHub release with the tag `v` and the version number, and mark it as the latest. Installed apps look for `update.json` there. Versions 3.8.0 and 3.9.0 open the .pkg, so it must stay in every release. Run `apps` again after every change in `src/`, `build/installer.nsi`, `build/msi.js` or `build/pkg/`; the other steps stop if the app is outdated.

## The key for updates

Installed apps only accept updates signed with the private key in `~/Library/Application Support/KeyCourier Signing/update-key.pem` (or the file in `SIGN_KEY`). The matching public key is in `src/update.js`. Never put the private key in Git, and keep a copy in a safe place. If it is lost, everyone must install the next version by hand.

## Version number

The version number comes from `src/package.json`. Change it in `package.json` too, so the two match.
