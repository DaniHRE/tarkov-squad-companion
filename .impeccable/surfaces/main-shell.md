# Main desktop shell

- **Job and audience:** Windows desktop companion for Tarkov players coordinating a squad. The shell helps them scan shared positions and live squad state while keeping quests and supporting tools close.
- **Outcome and proof:** At first glance, a player can identify the active map, connected squad members and their positions, then reach quests and map layers. The approved sketch uses Customs, three labeled players and two active quests as realistic interface content.
- **Selected direction:** Owner selected the Impeccable direction card “Cartografia de campo” (`field-atlas`). Its approved code-first composition is [.impeccable/mocks/decision/field-atlas.html](../../.impeccable/mocks/decision/field-atlas.html). The shared map leads; restrained coordinate and contour notation gives markers and paths hierarchy. The sketch's arrangement, palette, typography character and density are the first-viewport reference. Treat its demo positions and quest values as illustrative, not product claims.
- **Scope and boundaries:** First implementation slice covers the main Wails shell and integrated top bar on both the setup flow and the primary app routes. Keep the app icon in the navigation rail brand area, outside the top menu bar. Preserve existing routes, map and party behavior, updater and Go/Wails window APIs. Do not include the separate TarkovTracker PvE fallback fix.
- **States and ranges:** Validate connected and disconnected status, active and empty quest areas, loading/error where the shell presents them, and window sizes 800×600 and 1280×800. Preserve useful content at long and narrow sizes.
- **Interaction and layout:** Top bar has app menus at the left, an unobstructed draggable region, and minimize/maximize/restore/close controls at the right. The sidebar owns the app mark and navigation; content remains independently scrollable. Menus need mouse and keyboard operation, visible focus, Escape, outside-click dismissal and correct drag exclusion.
- **Constraints and open decisions:** Go 1.25, Wails v2, React 18, TypeScript, Vite and Tailwind remain. Use standard desktop controls and Wails runtime APIs. Menu commands must map to existing behavior found during the implementation audit; do not invent new product capabilities. Runtime visual inspection remains required after implementation.

## Impeccable direction record

- Seed reference: `seed:8a0a608a97ba2525`.
- Direction source: field cartography / field-orientation maps and atlases.
- Approved raise from `notation-diagram-systems-star-atlas`: coordinates and point scale may carry data hierarchy; paths connect positions and objectives without fabricating map content.
- The owner selected the field-atlas HTML sketch in the decision page on 2026-12-21. Build path: code-first. The sketch is the composition reference, not an approval of literal sample player positions or quest data.
- The owner explicitly required the integrated top bar on the Setup screen as well as the primary application shell.
- Implementation keeps the map menu action wired to the existing Setup save-before-open handler; the primary shell invokes the existing Wails `OpenMapWindow` binding directly with an error log on failure.
