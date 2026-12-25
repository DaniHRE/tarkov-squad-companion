<div align="center">

<img src="Branding/tarkov-squad-companion-icon.png" alt="Tarkov Squad Companion" width="160" />

# Tarkov Squad Companion

**See your position on [tarkov.dev](https://tarkov.dev) maps in real time.**

[![Downloads](https://img.shields.io/github/downloads/DaniHRE/tarkov-squad-companion/total?style=flat-square)](https://github.com/DaniHRE/tarkov-squad-companion/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-00D4AA?style=flat-square)](LICENSE)
[![Built with Wails](https://img.shields.io/badge/built%20with-Wails-DF0000?style=flat-square)](https://wails.io)

[Download](https://github.com/DaniHRE/tarkov-squad-companion/releases) · [Safety FAQ](#safety-privacy--anti-cheat-faq) · [Compare Tools](#how-tarkov-squad-companion-compares) · [Changelog](CHANGELOG.md) · [Report a Bug](https://github.com/DaniHRE/tarkov-squad-companion/issues)

</div>

---

## About

Tarkov Squad Companion is a lightweight Windows companion app for **Escape from Tarkov**
that monitors your game and automatically syncs your in-raid coordinates to the
interactive maps on [tarkov.dev](https://tarkov.dev). Take a screenshot in-game
and your marker appears on the map — no memory injection and no game
modification.

> **Note:** Tarkov Squad Companion is an independent companion app and is not affiliated with Battlestate Games.

<div align="center">
  <img src="docs/screenshots/dashboard.png" alt="Dashboard showing the selected Tarkov map and solo tracking controls" width="88%" />
</div>

### Screenshots

These captures show the current Windows desktop application. The dashboard uses a demonstration profile; personal identifiers and local paths are hidden in the settings image.

<table>
  <tr>
    <td width="50%"><strong>Setup</strong><br /><img src="docs/screenshots/setup.png" alt="Setup overview with the integrated app title bar" width="100%" /></td>
    <td width="50%"><strong>Dashboard</strong><br /><img src="docs/screenshots/dashboard.png" alt="Dashboard with an Interchange map preview and solo tracking controls" width="100%" /></td>
  </tr>
  <tr>
    <td width="50%"><strong>Settings</strong><br /><img src="docs/screenshots/settings.png" alt="Settings for connection, directories, quests, and updates" width="100%" /></td>
    <td width="50%"><strong>Logs</strong><br /><img src="docs/screenshots/logs.png" alt="Application logs filtered to map view events" width="100%" /></td>
  </tr>
  <tr>
    <td width="50%"><strong>Compact map window</strong><br /><img src="docs/screenshots/overlay-circle.png" alt="Compact circular solo map window" width="100%" /></td>
    <td width="50%"></td>
  </tr>
</table>

This repository contains the desktop application source, product documentation,
packaging metadata, and release documentation for Tarkov Squad Companion.

## Features

- **Real-Time Position** — Your in-game coordinates sync to tarkov.dev as you move through raids
- **Auto Map Detection** — Reads the game log and detects which map you're on
- **Screenshot Monitoring** — Watches the EFT screenshot folder and parses coordinates from filenames
- **Compact Map Window** — Keep a small frameless map pinned above the game
- **Stable/Beta Updates** — Choose the release channel that suits you
- **Privacy First** — Screenshots and game logs stay local
- **Solo by Design** — Position data goes to your own tarkov.dev map session
- **Quest Tracking** — Optional [TarkovTracker](https://tarkovtracker.org) integration

## How Tarkov Squad Companion Compares

| Feature | Tarkov Squad Companion | Tarkov Pilot | Tarkov Market Live | Tarkov Questie | TarkovMonitor |
|---|---|---|---|---|---|
| **Price** | Free | Free client (Market features gated) | Paid subscription | Paid / freemium | Free |
| **Open Source** | MIT | Closed | Closed | Closed | GPL-3.0 |
| **Map Provider** | `tarkov.dev` | `tarkov-market.com` | `tarkov-market.com` | Custom web map | `tarkov.dev` |
| **Solo Position Tracking** | Built-in free | With TarkovPilotSync | Paid tier | Tier dependent | Yes |
| **Compact Frameless Window** | Circle & Square | No | No | Desktop window | No |
| **No Memory Injection** | Screenshot + logs only | Yes | Yes | Yes | Yes |

## Safety, Privacy & Anti-Cheat FAQ

- **Does it inject into Escape from Tarkov or read memory?** No. Tarkov Squad Companion never attaches to the game process, reads RAM, hooks rendering APIs, or modifies game files. It watches your local EFT screenshot folder and parses coordinates from screenshot filenames alongside local game logs for map detection.
- **Do my screenshots or logs leave my PC?** No. Only parsed map coordinates are sent to your `tarkov.dev` session.
- **Can I verify the binaries?** Yes — inspect the Go/Wails source in this repo and verify every release zip against its published `.sha256` file.

## How It Works

When you take a screenshot in Tarkov, the game saves your coordinates in the
screenshot filename. Tarkov Squad Companion watches the screenshot folder, extracts those
coordinates, and sends the position to the configured map integration.

1. **Setup** — Download Tarkov Squad Companion and follow the setup wizard.
2. **Connect** — Configure the map integration and optional quest tracking.
3. **Play** — Load into a raid and use your screenshot key when position data is needed.
4. **See Your Position** — Tarkov Squad Companion updates the map from the detected coordinates.

## Requirements

- Windows 10 or 11 (64-bit)
- Escape from Tarkov
- Internet access for tarkov.dev and optional external providers

## Installation

1. Download `TarkovSquadCompanion_windows_amd64.zip` from the [Releases page](https://github.com/DaniHRE/tarkov-squad-companion/releases). Choose the latest Stable release, or select Beta in Settings to receive development updates.
2. Extract the archive anywhere on your PC.
3. Run `TarkovSquadCompanion.exe`.
4. Follow the in-app setup wizard.

Each release also includes SHA-256 checksum files for download verification.

> Tarkov Squad Companion does not read or modify game memory. It watches local files used
> by its supported integrations and communicates with external services through
> their network interfaces.

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for Tarkov Squad Companion release history,
starting with the current `v1.0.4` stable release.

---

## Repository Structure

```text
.
├── internal/              # Go application packages
├── ui-wails/              # Wails desktop application and frontend
├── docs/                  # Product docs and screenshots
├── Branding/              # Public brand assets
├── CHANGELOG.md           # Public release history
└── .github/workflows/     # Public-repository CI workflows
```

## Contributing

Issues and pull requests are welcome. If you find a bug or have an idea for a
feature, please [open an issue](https://github.com/DaniHRE/tarkov-squad-companion/issues).

## Disclaimer

Tarkov Squad Companion is a community-made tool and is **not affiliated with Battlestate
Games** or the official Escape from Tarkov product. All trademarks belong to
their respective owners.

Map artwork attribution and third-party asset licenses are listed in
[`docs/third-party-assets.md`](docs/third-party-assets.md).
