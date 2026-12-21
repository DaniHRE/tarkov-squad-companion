# Rebrand and legacy cleanup plan

## Product identity

- Product name: **Tarkov Squad Companion**.
- GitHub repository: `DaniHRE/tarkov-squad-companion`.
- Visual direction: charcoal surfaces, teal navigation/map cues, and a restrained amber marker.
- New icon: `Branding/tarkov-squad-companion-icon.png`; Windows and frontend icon variants derive from it.
- Existing local settings are intentionally reset during this rebrand. The app now uses a fresh product data directory and does not migrate previous settings. The owner authorized deleting the previous product's AppData directory, but the automatic review blocked attempts to remove its legacy configuration and session files. Those local files remain pending manual cleanup; no compatibility code was added.
- Keep the existing MIT license and its copyright attribution intact.

## Work sequence

1. **Visual identity** — Complete: replaced the app icon, title bar, setup/dashboard labels, browser title, Wails metadata, and design tokens. Frontend and packaged Windows builds passed.
2. **Repository identity** — Complete locally: updater, release-note links, package manifests, and module path point to `DaniHRE/tarkov-squad-companion`; executable and archive naming agree. No release was published.
3. **Supabase party backend** — Complete locally: party, membership, invites, presence, and current position stay on authenticated Supabase APIs. The unused standalone service, local Go server/client paths, config fields, build commands, CI job, and obsolete service docs were removed. Hosted multi-user verification remains blocked on authorized test identities.
4. **Unused-code audit** — The old Go/Wails party paths, standalone modules, config fields, bindings, Docker assets, and CI targets were removed after checking current UI callers. Unused UI `Panel` and `Textarea` components were removed after confirming there were no consumers. The log watcher and screenshot pipeline now share one map resolver instead of keeping duplicate tables. External providers, the local map overlay, and legal notices remain.
5. **Repository hygiene** — Complete for tracked product identity: searches return no previous brand, original module path, or old repository endpoints. The prior AppData folder is outside Git; its settings and session files remain because the automatic review blocked their deletion.
6. **Branch consolidation** — Complete: a verified bundle was created outside the checkout, current code was pushed to `origin/main` by fast-forward, and all other local/remote branches were deleted. Only `main` remains locally and remotely.

## Commit boundaries

- Keep generated Wails bindings, visual identity, repository/update endpoint changes, backend retirement, and branch administration in separate commits or operational steps.
- Do not publish a release or deploy a site as part of this work.
- Run `git diff --check`, inspect the full staged diff, run the affected checks, and confirm clean status after each implementation commit.

## Validation evidence

- Frontend: `npm test`, `npm run build` from `ui-wails/frontend`.
- Desktop: `go test ./...` from the repository root after the frontend build.
- Hosted party tests: use two authorized identities to verify membership isolation, invite redemption/expiry, position fanout, reconnect, and friend presence. Deterministic local tests do not count as hosted evidence.
- Packaging: validate the renamed Windows executable and package-manifest paths against the actual build output before changing repository releases or package submissions.

## Completed local evidence

- `npm test`: 51 passing; `npm run build`: passed.
- GitHub Actions CI runs frontend `npm ci`, installs Playwright Chromium with Linux dependencies, then runs `npm test` and `npm run build` on Node.js 22 alongside the existing Go checks. The initial hosted run exposed the missing browser install (26 browser-backed tests failed to launch); after the workflow fix, [run 42 passed both frontend and Go jobs](https://github.com/DaniHRE/tarkov-squad-companion/actions/runs/50720599024).
- `go test ./...`: passed after updating the updater fixture to the new canonical repository path; `go vet ./...`: passed.
- `wails build -platform windows/amd64`: passed and produced `ui-wails/build/bin/TarkovSquadCompanion.exe`.
- Final code cleanup revalidation: `npm test` (51 passing), `npm run build`, `go test ./...`, `go vet ./...`, and `wails build -platform windows/amd64` all passed. Wails regenerated a line-ending-only change in the generated bindings; it was discarded after confirming no binding content changed.
- Impeccable review: replaced decorative gradient headings with solid teal text and brightened compact-map helper text. Website findings no longer apply because the Astro site was removed. No findings were suppressed.
- Hosted Auth/RLS/Realtime A/B checks were not run because no authorized test identities were available.
- Commits include `7c14874` (party retirement), `6c85228` (rebrand), `e55d858` (brand text contrast), `e0d5eff` (release quote accent), `179bdfa` (unused Panel removal), and `9a272d7` (shared map resolver). Branch consolidation left only `main`, synchronized with `origin/main`.
- Verified recovery bundle: `%TEMP%/tarkov-squad-companion-pre-consolidation-20261220-235532.bundle` (contains all prior refs, including the parked Electron branch and stash).
