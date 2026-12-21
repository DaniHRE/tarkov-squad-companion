# Rebrand and legacy cleanup plan

## Product identity

- Product name: **Tarkov Squad Companion**.
- GitHub repository: `DaniHRE/tarkov-squad-companion`.
- Visual direction: charcoal surfaces, teal navigation/map cues, and a restrained amber marker.
- New icon: `Branding/tarkov-squad-companion-icon.png`; Windows and frontend icon variants derive from it.
- Existing local settings are intentionally reset during this rebrand. The app now uses a fresh product data directory and does not migrate previous settings. Clearing the previous product's AppData folder on this workstation is pending because the automatic review blocked the requested deletion; no compatibility code was added.
- Keep the existing MIT license and its copyright attribution intact.

## Work sequence

1. **Visual identity** — Complete: replaced the app icon, title bar, setup/dashboard labels, browser title, Wails metadata, and design tokens. Frontend and packaged Windows builds passed.
2. **Repository identity** — Complete locally: updater, release-note links, package manifests, and module path point to `DaniHRE/tarkov-squad-companion`; executable and archive naming agree. No release was published.
3. **Supabase party backend** — Complete locally: party, membership, invites, presence, and current position stay on authenticated Supabase APIs. The unused standalone service, local Go server/client paths, config fields, build commands, CI job, and obsolete service docs were removed. Hosted multi-user verification remains blocked on authorized test identities.
4. **Unused-code audit** — In progress: Go/Wails party paths and bindings were removed after checking current UI callers; preserve external providers and legal notices. Continue checking remaining obsolete assets and source references.
5. **Repository hygiene** — In progress: tracked source no longer contains the old product name or original repo endpoint. Continue auditing filenames, inactive docs, package metadata, and brand assets; rerun affected checks after each remaining slice.
6. **Branch consolidation** — Create a `git bundle` backup outside the checkout, publish the validated current code to the repository default branch without force-pushing, then remove other local and remote branches as requested. Confirm the default branch points to the validated code before deleting remote branches.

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
- `go test ./...`: passed after updating the updater fixture to the new canonical repository path; `go vet ./...`: passed.
- `wails build -platform windows/amd64`: passed and produced `ui-wails/build/bin/TarkovSquadCompanion.exe`.
- Hosted Auth/RLS/Realtime A/B checks were not run because no authorized test identities were available.
- Commits so far: `7c14874 refactor: retire standalone party server`. The visual/repository identity slice is next; branch consolidation remains last.
