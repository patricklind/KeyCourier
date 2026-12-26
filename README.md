# KeyCourier

**KeyCourier** puts your public SSH key from your password manager on a server, so you can log in without a password. The private key stays in the password manager.

**[Download the latest version](https://github.com/patricklind/KeyCourier/releases/latest)**

- **Mac:** macOS 13 or later, Apple silicon and Intel
- **Windows:** 64-bit Windows 10 or 11
- **Password managers:** 1Password, Bitwarden, KeePassXC, Proton Pass, Keeper and Strongbox (Mac only)
- **Servers:** Linux and other Unix systems

## Updates

From version 3.8.0, the app looks for new versions on this page. From version 3.10.0, it gets the new version by itself and installs it when you close the app. Versions 3.8.0 and 3.9.0 open the installer one last time. It only accepts files signed with the project’s own key.

## Folders

- `src/` the app (Electron)
- `test/` tests
- `build/` scripts that build the installers. The finished files end up in `out/`, which is not in Git
- `docs/` user guides and [how to build](docs/BUILD.md)

## Earlier name

The app used to be called SSH til server. KeyCourier copies your saved servers and settings the first time it opens. The Windows installer removes the old app. On a Mac, delete **SSH til server** from Applications yourself.

## Known limitations

- The installers are not approved by Apple or Microsoft, so both systems show a warning.
- The Windows version does not support ProxyJump or host certificates.
- On Windows, two ports on the same server cannot use two different SSH agents in Terminal. The last one you set up is used for both.
