# Product

<!-- impeccable:product-schema 1 -->

## Users

Escape from Tarkov players who play in squads and need to coordinate during session preparation and play.

## Product Purpose

Tarkov Squad Companion helps a squad coordinate around a shared map and follow squad state in real time. It also brings supporting capabilities such as quests, logs, screenshots, and player integrations into the desktop companion. Success means squad members can understand and coordinate the current session while keeping useful supporting information close at hand.

## Positioning

The product combines a shared squad map and live squad state with local desktop companion features for Tarkov sessions.

## Operating Context

Players use the Windows desktop app alongside Escape from Tarkov during preparation and squad play. The app supports map and minimap windows, setup, dashboard, party and social workflows, quests and providers, local logs and screenshots, notices, and an updater.

## Capabilities and Constraints

- The application uses Go 1.25, Wails v2, React 18, TypeScript, Vite, and Tailwind.
- Supabase provides managed account, party, and social services. RLS and grants remain the authorization boundary; privileged keys must never ship in the client.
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

- Keep squad coordination and shared map state easy to scan during play.
- Keep quests and other supporting tools available without obscuring squad tasks.
- Preserve existing desktop capabilities and local-versus-managed service boundaries.
- Prefer clear, accessible interaction across mouse, keyboard, focus, and supported window sizes.
- Default Tarkov mode to PvE unless the player has explicitly saved another preference.
