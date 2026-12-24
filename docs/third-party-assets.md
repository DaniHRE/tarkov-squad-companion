# Third-party assets

## Tarkov map artwork

The static top-down SVG map previews in `ui-wails/frontend/public/map-previews/`
come from [the-hideout/tarkov-dev-svg-maps](https://github.com/the-hideout/tarkov-dev-svg-maps),
created by Shebuka and contributors. They are licensed under
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
The complete license text is included beside the SVG files as `LICENSE.md`.

The artwork is bundled for the Dashboard's map preview. It is not the satellite
tile imagery used by the interactive tarkov.dev map. The source project also
prohibits use of its artwork in software designed to facilitate cheating or an
unfair advantage, including in-game radar or ESP overlays. Tarkov Squad
Companion uses screenshot filenames and local game logs; it does not read game
memory or inject into the game process.

Changes: filenames were normalized to the map IDs used by this application.
The SVG artwork itself is unchanged.
