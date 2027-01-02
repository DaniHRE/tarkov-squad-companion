# Changelog

All notable public changes to Tarkov Companion are documented here.

## [Unreleased]

## [1.0.10] - 2027-01-01

### Added

- Added global map layer preferences and an optional map preferences button controlled from Settings.
- Replaced the rotating startup radar with a field map that draws the startup route as checks complete and respects reduced motion.

### Changed

- Renamed the repository to `DaniHRE/tarkov-companion` and updated update checks and links while preserving cached release notes from existing installs.
- Renamed the application, Windows executable, primary release archive, map window, and current documentation to **Tarkov Companion**. A checksum-verified legacy archive alias lets older updaters install the new executable; the updater renames it after applying the update. Saved settings, logs, map state, and cached release notes remain in their existing locations.

## [1.0.8] - 2026-12-28

### Added

- Added an M-key shortcut that expands the open minimap into a centered map view while Tarkov is active, then restores its compact layout.
- Added a staged Motion startup screen that checks the saved configuration, screenshot and log folders, session status, and updater status before opening the workspace.

## [1.0.7] - 2026-12-28

### Added

- Added a Dashboard notice when the End of The Line map is unavailable.

### Changed

- Activated the remote notices feed during app startup.
- Added maintainer attribution and a clear Tarkov Nexus inspiration credit to the license.

### Removed

- Removed the obsolete `.release-source.json` provenance file from the source tree.

## [1.0.6] - 2026-12-28

### Added

- Added persistent map preferences for layer filters, search, and map view, with global and per-map settings and reset controls.

### Changed

- Automatically restore and save the most recently used map configuration, including filter changes, without requiring a manual default action.

## [1.0.5] - 2026-12-25

### Added

- Added current dashboard, setup, settings, logs, and map screenshots to the README, plus a repository social preview image.

### Changed

- Defaulted Tarkov mode to PvE when no saved preference exists, while preserving an explicit choice.
- Updated map refresh to use the latest local session state and report recovery diagnostics.
- Reduced recurring status refresh work by reacting to integration lifecycle events.
- Improved startup and shutdown coordination for tracking, screenshot monitoring, updater operations, and the Wails app facade.

### Fixed

- Preserved manual map selection across reconnects and kept it editable when automatic detection is unavailable.
- Prevented partial integration startup from leaving tracking services in an inconsistent state.
- Restricted local overlay requests to approved origins.
- Hardened screenshot watcher restart and updater operation handling.

## [1.0.4] - 2026-12-24

### Added

- Bundled interactive map previews so the dashboard can show map imagery without fetching preview assets at runtime.

### Changed

- Map sessions are now solo. Party, friends, and their Supabase integrations have been removed.

### Fixed

- Wait for a confirmed game scene before replacing the selected map, preventing false `Sandbox` detections.
- Restart updated Windows installations safely when their paths contain accents, spaces, or shell characters.

## [1.0.3] - 2026-12-23

### Added

- Added a refresh control to the map overlay so the embedded map can be reloaded without restarting the overlay.

## [1.0.1] - 2026-12-22

### Fixed

- Standard EFT screenshot filenames are parsed consistently regardless of letter casing.

## [1.0.0] - 2026-12-22

### Changed

- First Stable release of Tarkov Companion.
- Stable update checks now follow the latest published stable release, separately from Beta builds.

## [0.0.1-beta.5] - 2026-12-21

### Changed

- Development builds now publish through the Beta update channel after the Windows build and checks pass.

### Fixed

- Stable update checks now use the latest stable release independently of the Beta release list.
