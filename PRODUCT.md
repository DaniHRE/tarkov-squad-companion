# Product

<!-- impeccable:product-schema 1 -->

## Users

Escape from Tarkov players who want their own position and map visible during session preparation and play.

## Product Purpose

Tarkov Squad Companion shows the player's own position on Tarkov maps and keeps supporting capabilities such as quests, logs, screenshots, and integrations close at hand. Success means a player can understand their current map and position while keeping useful session information accessible.

## Positioning

The product combines solo position tracking with local desktop companion features for Tarkov sessions.

## Operating Context

Players use the Windows desktop app alongside Escape from Tarkov during preparation and play. The app supports map and minimap windows, setup, dashboard, quests and providers, local logs and screenshots, notices, and an updater.

## Capabilities and Constraints

- The application uses Go 1.25, Wails v2, React 18, TypeScript, Vite, and Tailwind.
- The desktop app has no Supabase account, party, or social integration. The solo position connection uses tarkov.dev.
- Filesystem access, local watchers, screenshot and log processing, window control, local storage, and updater behavior remain in Go/Wails.
- Tarkov.dev, TarkovTracker, GitHub Releases, and notices remain independent external providers; do not add custom proxies for them.
- When no explicit Tarkov mode preference is saved, PvE is the default. An explicit saved user preference is preserved.
- Preserve existing app capabilities and the Windows desktop experience. Do not recreate the removed Astro website or migrate to Electron.
- Do not read or modify game memory, inject into the game process, intercept traffic, or expand game integrations beyond those the app already uses.

## Brand Commitments

- Product name: Tarkov Squad Companion.
- The owner approved a minimal, functional experience focused on Tarkov Squad Companion.
- The application icon is not part of the top menu bar; it belongs elsewhere in the application interface.

## Evidence on Hand

- Existing application source, routes, and assets are in `ui-wails/`.
- The repository includes the Tarkov Squad Companion icon at `ui-wails/frontend/src/assets/images/tarkov-squad-companion-icon.png`.
- No committed visual-regression goldens were found during the initial audit. The current Wails runtime was inspected at 800×600 and 1280×800 for Setup and at 800×600 for the primary shell; screenshots were inspected live and not retained as repository artifacts.

## Product Principles

- Keep solo position and map state easy to scan during play.
- Keep quests and other supporting tools available without obscuring map tasks.
- Preserve existing desktop capabilities and the boundary between local processing and external providers.
- Prefer clear, accessible interaction across mouse, keyboard, focus, and supported window sizes.
- Default Tarkov mode to PvE unless the player has explicitly saved another preference.
