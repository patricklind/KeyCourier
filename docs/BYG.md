# Byg og test

Kræver Linux med Node 22, Python 3, `openssh-client` og `gzip`/`cpio`.

```
npm ci
npm test
```

Testene bruger midlertidige nøgler og en lokal testserver. `ssh` finder altid `~/.ssh` i din rigtige hjemmemappe, så testene lægger kortvarigt filer dér og rydder op bagefter. Kør dem helst i en container.

## Værktøjer til installerne

| Værktøj | Bruges til | Kilde |
|---|---|---|
| rcodesign 0.29.0 | Lokal signering af Mac-appen (ikke Apple-godkendt) | indygreg/apple-platform-rs |
| mkbom | Fillisten i .pkg | hogliux/bomutils c247002, med `byg/bomutils-links-med-mellemrum.patch` |
| mkfs.hfsplus | Disk-image til .dmg | Ubuntu-pakken hfsprogs |
| hfsplus, dmg | .dmg | mozilla/libdmg-hfsplus fa1f156 |
| makensis 3.08 | Windows-installeren | Ubuntu-pakken nsis |

Patchen skal med. Uden den bliver links med mellemrum i navnet afkortet, og Mac-appen går i stykker.

Peg på dem med `RCODESIGN`, `MKBOM`, `MKFS_HFS`, `HFSPLUS`, `DMG` og `MAKENSIS`, hvis de ikke ligger i PATH.

## Byg

```
bash byg/byg.sh app
bash byg/byg.sh mac
bash byg/byg.sh win
bash byg/byg.sh dmg
```

Resultatet ligger i `ud/`. Versionsnummeret står kun i `src/package.json`.
