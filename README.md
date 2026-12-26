# KeyCourier

Appen **SSH til server** lægger din offentlige SSH-nøgle fra din password-app på en server, så du kan logge ind uden adgangskode. Den private nøgle bliver i password-appen.

- **Mac:** macOS 13 eller nyere, Apple-chip og Intel
- **Windows:** 64-bit Windows 10 eller 11
- **Password-apps:** 1Password, Bitwarden, KeePassXC, Proton Pass, Keeper og Strongbox (kun Mac)
- **Servere:** Linux og andre Unix-systemer

## Mapper

- `src/` appen (Electron)
- `test/` test
- `byg/` installere til Mac og Windows
- `docs/` vejledninger til brugere og [sådan bygger du](docs/BYG.md)

## Kendte begrænsninger

- Installerne er ikke godkendt af Apple eller Microsoft, så begge systemer advarer.
- Windows-udgaven kan ikke bruge ProxyJump.
