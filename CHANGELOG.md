# Changelog

All notable changes to Spielregal. Versions follow [Semantic Versioning](https://semver.org/).

## 0.10.0 – 2026-12-04
### Added
- Receipts: purchase date and price are read from receipts (PDF text, or local text recognition for photos) and filled in when still empty. The German text recognition model (about 2 MB) is downloaded once on first use
- Appearance: light, dark or system theme and a freely selectable accent colour (Settings → General)
- Dashboard grid: resize cards by dragging the corner, snapping to a 12-column grid with a minimum size; gaps fill automatically
- Report builder: choose the contents (summary, value chart, statistics, physical and digital games, consoles, accessories, photos, signature line) and columns, with presets for insurance, personal use and inventory list
- Trophy cabinet: trophy totals, platinum and 100 % shelf with dates, rarest trophies, almost finished games and milestones
- Detail view: hide panels you don't need and show them again
- Custom parts in the completeness list

### Changed
- Detail view reorganized: Details (incl. region, edition, variant) · play status · condition & completeness · purchase & value incl. receipts · photos · lending · inventory with storage location and label always last
- Condition is derived from the checked parts (all = CIB, without manual = OVP, only game/device = loose); sealed and damaged can be set manually
- Library toolbar: status and format filters moved into one "Filter" button; sort and grouping are labelled
- Consoles: visible separation between manufacturers, manufacturer order can be changed by dragging
- Shelf view: platform labels on the spines are no longer cut off
- Each installer build now starts the packaged app once before it is published
- New wrench icon for maintenance

### Removed
- Console photo search via Wikimedia Commons and automatic Wikipedia photos (unreliable)


### Added
- New "Auswertung" section with four tabs:
  - Statistics: games, completion rate, playtime, average rating, spending; by platform, genre, release period, purchase year, status, publisher, most played and ratings
  - Value history: collection value vs. purchase value per month as a chart, biggest gains and losses
  - Trophy wall: platinum trophies, 100 % achievements and finished games
  - Year in review: bought, spent, finished, played, value change and highlights per year
- Insurance report as PDF: all physical items with inventory number, condition, purchase, current value, photos and receipts
- Shelf view in the library: games as spines on shelves per platform, cover on hover
- Ratings with 1–5 stars, rating badge and sorting by rating or last played
- Play timer and diary: start/stop sessions, playtime and "last played" are updated, notes per session, manual entries
- Play queue ("Als Nächstes spielen"): plan your next games, reorder them on the dashboard, library filter
- Completion date is recorded when a game is set to finished


### Fixed
- Collector goals: filter buttons (Fehlt, Vorhanden, Wunschliste, Alle, Ausgeblendet) now show the count next to the label instead of below it

## 0.8.1 – 2026-12-01
### Changed
- Updated to Electron 45 and electron-builder 26 (current Chromium with all security fixes)
- macOS 13 (Ventura) or newer is now required

### Added
- Smoke test that starts the real app in CI before installers are built

## 0.8.0 – 2026-12-01
### Added
- Collector goals with four modes: complete set of a platform, rule-based set (publisher, developer, genre, years), game series and custom list
- Goal lists come from IGDB; owned games are ticked off automatically, missing ones can go to the wishlist, be marked as owned or hidden
- Series tracker: every series in the library with progress and missing parts
- Duplicate warning when adding a game or wish that is already in the collection
- Console profile: games, accessories, completion, playtime and total value per console, plus colour, firmware, storage, production date and mods
- Battery reminders for consoles, controllers and cartridges (built-in battery, replaceable batteries, save battery, clock battery)
- Dashboard cards for collector goals and batteries
- Automated tests (unit + UI) that run before every build
- Weekly dependency report as a GitHub issue

## 0.7.1 – 2026-11-30
### Added
- Customizable dashboard: reorder, resize (S/M/L/XL), remove and add cards
- New dashboard cards: recently added, incomplete items, by storage location, play status, what to play next
- Settings → Info tab with version, publisher and copyright (Kristian Steinbeck)
- Copyright and author in installer metadata and the macOS About panel
- Pre-build check (`scripts/verify.js`) that stops the build if a file the app loads is missing

### Changed
- Repository restructured: app moved from `Spielregal/` to the repository root
- New build workflow: macOS Intel and Apple Silicon built in separate jobs, release only when all builds succeed

### Fixed
- Release 0.7.0 was built without `renderer/js/inventory.js`; this release contains all 0.7.0 features
- macOS build failing with `hdiutil detach` "resource busy" while creating disk images

## 0.7.0 – 2026-11-29
> **Faulty build:** `renderer/js/inventory.js` is missing, so the new features don't appear. Please use 0.7.1.

### Added
- Storage location and slot per item, filter, grouping and search
- Detailed completeness (disc, case, manual, inlays, extras; console box, power supply, cables, controller)
- Region and variant/print run with card badges
- Seller and warranty end with dashboard reminder
- Condition photos and receipts (image/PDF), included in backups
- Lending tracker with due dates, overdue state and history
- eBay valuation: per-item search term, required/excluded words, category filter, preview with deselectable listings, value history

### Fixed
- Backups now include accessory covers

## 0.6.0 – 2026-11-10
### Added
- Consoles grouped by manufacturer (Nintendo, PlayStation, Xbox, Sega, other)
- Console sorting by name, release year, date added, value or maintenance due
- Checklist sections: checking a section checks all its items, sections can be collapsed

### Changed
- Symbols removed from the sort and group dropdowns

### Fixed
- Checklist no longer jumps to the top when checking items

## 0.5.x – 2026-11-09
### Added
- Console photo search (Wikimedia Commons) with uniform, centered product photos

### Changed
- Detailed error messages for the eBay connection

## 0.4.0 – 2026-11-08
### Added
- Draggable, collapsible detail panels for games, consoles and accessories
- Automatic trophy and playtime matching on startup and when adding games
- Optionally add games from PSN/Xbox to the library automatically
- Checklist import from guide/wiki pages or pasted text
- Exact release date (year on cards, full date in details)
- Notion import (skips duplicates, assigns inventory numbers)

### Changed
- Card badges moved below the title so they no longer cover the artwork
- Trophy panel shows trophies only; playtime and last played moved to details

## 0.3.0 – 2026-11-08
### Added
- Accessories & extras section (controllers, amiibo, figures, steelbooks, merch) with own inventory numbers and labels
- Physical and digital games incl. store and library filter
- Per-game checklists with templates; trophies/achievements as checklist
- PlayStation (PSN) and Xbox sync: trophies, progress and playtime
- Collection value with eBay.de estimate and total in the overview
- Price comparison links and 100 % guide links
- Console photos, release year and summary via IGDB
- Tabbed settings

### Changed
- Wishlist marks titles that are already released and fills in missing dates

## 0.2.0 – 2026-11-08
### Added
- Game search via IGDB when adding: cover, publisher, developer, genre, series and age rating
- Release calendar with "Add to wishlist"
- Online data settings (free Twitch developer account)

## 0.1.0 – 2026-11-08
### Added
- Library for games incl. limited/collector's editions, steelbooks and bundles
- Play status, progress and playtime
- Grid and list view, sorting, grouping, platform filter and search
- Consoles with maintenance log and reminders
- Automatic inventory numbers and printable QR labels (single or A4 sheet)
- Wishlist with priority, release date, target price and shop link
- Overview with key figures, maintenance status and upcoming dates
- Backup export and import as JSON incl. covers
- Installers for macOS (Intel and Apple Silicon) and Windows
