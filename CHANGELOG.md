# Changelog

All notable public changes to Tarkov Squad Companion are documented here.

## [Unreleased]

### Changed

- Removed party, friends, account login, and Supabase requests; map position is now solo.
- Settings are stored on the local device and the map window no longer opens a separate party-position channel.

## [1.0.3] - 2026-12-23

### Added

- Added a refresh control to the map overlay so the embedded map can be reloaded without restarting the overlay.

## [1.0.2] - 2026-12-22

### Added

- Party members can save a squad nickname to their account and reuse it when creating or joining parties.

### Fixed

- Squad position updates continue across app pages and are replayed after the remote connection reconnects.
- Private Realtime subscriptions recover more reliably and no longer report a friend offline before presence has synced.
- Repeated party refreshes reuse the current authenticated user ID instead of repeatedly querying the Auth user endpoint.
- Reopening party views no longer recreates unchanged friend presence watchers or repeats the initial online notification.

## [1.0.1] - 2026-12-22

### Fixed

- Party and dashboard views no longer fail when their shared Supabase Realtime subscriptions are initialized.
- Standard EFT screenshot filenames are parsed consistently regardless of letter casing.

## [1.0.0] - 2026-12-22

### Changed

- First Stable release of Tarkov Squad Companion.
- Stable update checks now follow the latest published stable release, separately from Beta builds.

## [0.0.1-beta.5] - 2026-12-21

### Changed

- Development builds now publish through the Beta update channel after the Windows build and checks pass.

### Fixed

- Stable update checks now use the latest stable release independently of the Beta release list.
