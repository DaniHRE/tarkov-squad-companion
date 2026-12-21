# Dashboard

- **Mode:** Operate.
- **Audience and task:** Tarkov players in a squad scan the active map and live integration state, open the shared map, and keep squad and quest context close during preparation and play.
- **Selected structure:** Owner selected “Map control”. The current map identity and shared-map access lead the page. Integration is a compact session control; party and quest summaries sit beside the map when their existing data is available.
- **World:** Inherit the approved field-atlas world and the shared shell tokens. Use restrained coordinate notation only when it communicates actual state; do not fabricate map imagery, positions, players, quests, or progress.
- **Preserve:** Existing Wails integration and map actions, map provider browser action, manual map selection and clear override, connection and screenshot metrics, notices and dismissal, Supabase party snapshot and manage action, TarkovTracker player/quest data and refresh, and configuration warning. Preserve loading, disconnected, empty, error, and optional states.
- **Boundaries:** Keep the map in its separate Wails window and preserve the existing tarkov.dev provider. Keep Supabase as the account/party boundary and TarkovTracker independent. No provider proxy or backend contract change.
- **Viewport:** Inspect at 800×600 and 1280×800. At minimum width, map action and session controls remain visible and operable, with supporting details available by vertical scroll. No horizontal overflow.
- **Interaction:** Primary action opens the existing map window. Integration controls retain loading/disabled behavior. Manual selection remains available only under the existing integration/no-detected-map condition. All controls retain visible keyboard focus.
- **Motion:** Keep state feedback brief and purposeful; honor the app-wide reduced-motion setting.
- **Acceptance:** A player can identify the current map and open it immediately, see integration state and start/stop tracking, and find available squad and quest context without losing any existing Dashboard actions or states.
- **Decision:** Impeccable seed `seed:ec81694463cf5f30`; the owner selected Map control in the Dashboard layout round on 2026-12-21. Code-first.
