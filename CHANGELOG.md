# Changelog

All notable changes to Spielregal. Versions follow [Semantic Versioning](https://semver.org/).

## Unreleased
### Added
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

## 0.7.0 – 2026-11-29 (faulty build, use 0.7.1)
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
- Consoles grouped by manufacturer and sortable
- Checklist sections with section checkboxes and collapsing

### Fixed
- Checklist no longer jumps to the top when checking items

## 0.5.x – 2026-11-09
- Console photo search (Wikimedia Commons) and uniform centered product photos
- Detailed eBay error messages

## 0.4.x – 2026-11-08
- Modular detail panels, automatic trophy linking, auto-add games from PSN/Xbox
- Checklist import from websites, exact release dates
- Notion import support (skip duplicates, assign inventory numbers)
