# Spielregal

A desktop app for managing a video game collection – games, consoles, accessories and collectibles – for macOS and Windows. The interface is in German.

![Version](https://img.shields.io/badge/version-0.10.0-5b5bd6) ![Platforms](https://img.shields.io/badge/platforms-macOS%20%7C%20Windows-444)

## Download

Get the latest installer from **[Releases](../../releases/latest)**:

| System | File |
|---|---|
| Mac with Intel processor | `Spielregal-<version>-Mac-x64.dmg` |
| Mac with Apple Silicon (M1–M4) | `Spielregal-<version>-Mac-arm64.dmg` |
| Windows 10/11 | `Spielregal-Setup-<version>.exe` |

Requires macOS 13 (Ventura) or newer, or Windows 10/11 (64-bit).

> **macOS:** The app is not notarized. On first launch, right-click the app → *Open*, or allow it under *System Settings → Privacy & Security → Open Anyway*.

## Features

**Collection**
- Library of games, consoles, accessories and collectibles with covers, inventory numbers and QR labels
- Physical and digital games, condition (sealed, CIB, loose …), edition, region and variant/print run
- Detailed completeness (disc/cartridge, case, manual, inlays, extras; console box, power supply, cables …)
- Storage location and slot, condition photos and receipts, seller and warranty
- Lending tracker with due dates and overdue warnings
- Wishlist and release calendar
- Collector goals (complete sets, rule-based sets, series, custom lists) and series tracker
- Duplicate warning, console profile and battery reminders
- Statistics, value history chart, trophy wall, year in review and insurance report (PDF)
- Shelf view, ratings, play timer with diary and play queue
- Receipts with automatic purchase date and price, report builder (PDF), trophy cabinet
- Light/dark mode and selectable accent colour, resizable dashboard cards

**Data & integrations**
- Game and console data from IGDB (cover, release date, publisher, genre, age rating)
- PlayStation and Xbox: trophies/achievements, playtime and last played, matched automatically
- Value estimation via eBay.de with adjustable search, preview and value history
- Uniform, centered product photos for consoles
- Import from Notion exports and JSON backups

**Playing & progress**
- Status, progress, checklists with sections and import from guide/wiki pages
- Customizable dashboard with movable and resizable cards

See [CHANGELOG.md](CHANGELOG.md) for the full version history.

## Development

Requirements: [Node.js](https://nodejs.org/) 20 or newer.

```bash
npm install
npm start            # run the app
npm run verify       # check that all files the app loads are present
npm test             # unit and UI tests (UI tests need: npm i --no-save playwright && npx playwright install chromium)
npm run dist:mac     # build macOS installers (Intel + Apple Silicon)
npm run dist:win     # build the Windows installer
```

### Project structure

```
├── main.js              Electron main process (window, menu, storage, IPC)
├── preload.js           Secure bridge between main process and UI
├── igdb.js              IGDB API client
├── services.js          PSN, Xbox and eBay clients
├── imagefit.js          Product photo normalization
├── pdftext.js           Text extraction from receipt PDFs
├── renderer/            User interface (HTML, CSS, JavaScript)
│   ├── index.html
│   ├── styles.css
│   └── js/              Views, editors, inspectors, dashboard, inventory …
├── build/               App icons
├── scripts/verify.js    Pre-build file check
├── test/                Unit tests and UI tests (Playwright, mocked main process)
└── .github/workflows/
    ├── build.yml        Tests → installers → release (push to main)
    ├── ci.yml           Tests for branches and pull requests
    └── dependencies.yml Weekly dependency report (issue, no commits)
```

### Release process

1. Bump `version` in `package.json`.
2. Add a section for the new version at the top of `CHANGELOG.md`.
3. Commit and push to `main`.

GitHub Actions runs the tests first, then builds the installers for macOS and Windows. A release is only published when **all** builds succeed and the version is new; the release notes are taken from `CHANGELOG.md`.

## Data & privacy

All collection data is stored locally on your computer (`Spielregal` folder in the app data directory). Credentials for IGDB, PlayStation, Xbox and eBay are stored locally and are not included in backups.

## Credits

Game data by [IGDB.com](https://www.igdb.com/) · Prices via eBay · Text recognition by [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0). All trademarks belong to their respective owners.

---

© 2026 Kristian Steinbeck. All rights reserved.
