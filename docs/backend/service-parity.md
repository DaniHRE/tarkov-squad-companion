# Service boundaries: solo desktop app

This is the current service map for the Tarkov Squad Companion desktop app.
Party, friends, account login, and Supabase requests were removed. Older
backend investigations and migration files remain as historical records; this
change does not modify or delete hosted Supabase data or schema.

| Capability | Owner | Data flow |
|---|---|---|
| Setup and preferences | Go/Wails local config | Saved on this device; no account sync. |
| Screenshots and game logs | Go/Wails local watchers and parsers | Read locally; raw files are not sent to a backend. |
| Player position and active map | Go integration plus tarkov.dev | Parsed coordinates and the configured Remote ID update the player's own tarkov.dev session. No party or Supabase position channel is opened. |
| Map window | Wails map window and local proxy | Loads tarkov.dev, captures the player's session ID, and keeps the map usable after cookie consent. The local map WebSocket carries map-viewer state only. |
| Quest tracking | TarkovTracker provider | Optional provider calls use the player's configured token directly; the token stays in local config. |
| Notices and updates | Notices provider and GitHub Releases | Existing independent provider behavior remains unchanged. |

## Removed desktop services

- The renderer no longer creates a Supabase client or performs Auth, REST,
  RPC, Presence, or Realtime operations.
- The Party and Friends pages, notifications, account preference sync, remote
  party marker bridge, and party marker userscript were removed.
- On startup, the app removes the obsolete local Supabase Auth session file
  left by older versions.
- No hosted Supabase DDL, RLS policy, migration, or data was changed as part
  of this product change.
