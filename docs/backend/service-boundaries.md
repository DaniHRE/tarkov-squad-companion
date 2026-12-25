# Service boundaries

This is the current service map for the Tarkov Squad Companion desktop app.

| Capability | Owner | Data flow |
|---|---|---|
| Setup and preferences | Go/Wails local config | Saved on this device. |
| Screenshots and game logs | Go/Wails local watchers and parsers | Read locally; raw files are not sent to a backend. |
| Player position and active map | Go integration plus tarkov.dev | Parsed coordinates and the configured Remote ID update the player's own map session. |
| Map and minimap windows | Wails windows plus tarkov.dev | Display the selected map and the player's own position. Local window messaging carries map-viewer state. |
| Quest tracking | TarkovTracker provider | Optional provider calls use the player's configured token directly; the token stays in local config. |
| Notices and updates | Notices provider and GitHub Releases | Independent provider behavior remains unchanged. |

Screenshots, raw logs, local paths, window bounds, and machine-specific
preferences remain on the device. Parsed coordinates update the player's own
map session.
