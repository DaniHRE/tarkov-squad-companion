# Third-party assets

## Tarkov interactive map artwork

The static top-down SVG map previews in `ui-wails/frontend/public/map-previews/`
are bundled from the public `https://assets.tarkov.dev/maps/svg/` endpoints.
The [tarkov.dev maps catalog](https://github.com/the-hideout/tarkov-dev/blob/main/src/data/maps.json)
identifies the interactive SVG paths and attributes these drawings to Shebuka.
The upstream [map project](https://github.com/the-hideout/tarkov-dev-svg-maps)
licenses its drawings under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
The complete license text is included beside the SVG files as `LICENSE.md`.

The artwork is bundled for the Dashboard's map preview. It is not the satellite
tile imagery used by the interactive tarkov.dev map. The source project also
prohibits use of its artwork in software designed to facilitate cheating or an
unfair advantage, including in-game radar or ESP overlays. Tarkov Squad
Companion uses screenshot filenames and local game logs; it does not read game
memory or inject into the game process.

The current catalog provides SVGs for Streets, Ground Zero, Customs, Factory,
Interchange, Lighthouse, Reserve, Shoreline, Terminal and Woods. The `/Labs.svg`
endpoint is also included for the Labs preview; the current catalog's Labs
interactive map uses tiles and does not list an `svgPath`.

Changes: downloaded provider SVGs are stored with the map IDs used by this
application. The SVG artwork itself is unchanged after download.
