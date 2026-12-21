# Package Manager Manifests (Local Review)

These manifests are prepared for **Tarkov Squad Companion v3.4.1** (`TarkovSquadCompanion_windows_amd64.zip`).

## 1. Winget (`microsoft/winget-pkgs`)

Validate locally on Windows:

```powershell
winget validate --manifest .\packaging\winget\manifests\o\DaniHRE\TarkovSquadCompanion\3.4.1
```

When ready to submit to `microsoft/winget-pkgs`:

1. Fork `microsoft/winget-pkgs` and create a branch (for example `DaniHRE.TarkovSquadCompanion-3.4.1`).
2. Copy `manifests/o/DaniHRE/TarkovSquadCompanion/3.4.1/` into the fork's matching directory.
3. Open a pull request against `microsoft/winget-pkgs` (or activate the included `.github/workflows/winget-release.yml` workflow by adding a `WINGET_TOKEN` GitHub PAT with `public_repo` scope under **Settings → Secrets and variables → Actions** once the initial package PR merges).

## 2. Scoop (`DaniHRE/scoop-bucket`)

Note that Scoop's official `Extras` bucket typically requires repositories to have at least 30 GitHub stars. Until then, a lightweight `DaniHRE/scoop-bucket` repository can contain `bucket/tarkov-squad-companion.json` so players can install directly via:

```powershell
scoop bucket add danihre https://github.com/DaniHRE/scoop-bucket
scoop install danihre/tarkov-squad-companion
```
