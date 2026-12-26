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

This runs three steps, which can also be run one at a time in this order:

| Step | What it does |
|---|---|
| `apps` | Builds the apps and the Windows installer in a Linux container |
| `mac` | Signs the Mac apps locally (not approved by Apple), makes the .pkg and checks its contents |
| `dmg` | Puts the .pkg and the guide in a .dmg |

The result is in `out/`: `KeyCourier.dmg`, `KeyCourier-Setup.exe`, `Mac-guide.html`, `Windows-guide.html` and `SHA256SUMS.txt`. Upload all five to the GitHub release. Run `apps` again after every change in `src/`; the other steps stop if the app is outdated.

The version number comes from `src/package.json`. Change it in `package.json` too, so the two match.
