# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed
- All tools: replaced `npm-shrinkwrap.json` with `package-lock.json` (resolved dependency versions unchanged; Security Role Comparator's lockfile is resynced with its `package.json`), dropped the `finalize-package` script and the shrinkwrap entry in `files`, and bumped each tool's patch version to release through the Publish Tools workflow: Data Migrator 2.0.2, Dataverse Trace Analyzer 1.1.2, Entity Field Catalog 1.1.8, ERD Generator 2.0.8, PCF Builder 1.0.5, Plugin Registration 1.0.5, Root Cause Analyzer 2.0.4, Security Role Comparator 2.1.1, Solution Dependency Analyzer 0.0.4, View Layout Copier 2.0.13.

### Security
- ERD Generator 2.0.8: raised the `dompurify` override to `^3.5.1` (lockfile now pins 3.5.1) to clear high-severity advisories GHSA-qm7q-q8h9-jg8q and GHSA-hrxw-jjj6-2g2j, which affect 3.4.18 and earlier.
- ERD Generator 2.0.7: raised the `follow-redirects` override to `^1.16.2` (shrinkwrap now pins 1.16.3) to clear high-severity advisory GHSA-mrwp-f3q8-3g9p, which affects 1.16.0 to 1.16.1.
- Entity Field Catalog 1.1.7: updated `brace-expansion` 1.1.18 to 1.1.22 (high-severity advisories GHSA-qhr7-859c-m2p7 and GHSA-6j4f-fj2g-mc7p, plus moderate GHSA-q2hr-2g5m-vwhr), and dev-only `vite` 6.4.3 to 6.4.6 (GHSA-587h-7wmj-h5pm and others) and `source-map-js` 1.2.1 to 1.2.3 (GHSA-68fv-2mgg-jv7q) in `npm-shrinkwrap.json`.

### Fixed
- Data Migrator 2.0.5: the OData preview, and so the migration, stopped at 100 records. It now loads up to 5,000, as FetchXML filters already did, and warns when more records match (#87).
- Plugin Registration 1.0.4: registering a plug-in package failed with 0x800608ad ("Export key attribute uniquename for component PluginPackage must start with a valid customization prefix") when the unique name used a publisher prefix other than the Default Solution's. The Register New Package dialog now asks for a solution, suggests a unique name with that solution's publisher prefix, checks the prefix before saving, and creates the package in that solution.

### Added
- Copilot Studio Cost & Usage Analyzer playground: all three reports start preloaded with sample Azure access approved; refresh and individual reruns return instantly without changing the live tool's polling delays.
- Copilot Studio Cost & Usage Analyzer: offline playground now renders all four tabs from the real tool components with a typed sample host adapter, working report controls/filters/exports, host theme preview, and a self-contained static-hosting build.
- Copilot Studio Cost & Usage Analyzer: standalone interactive dashboard playground and README preview; redesigned live Summary with KPI sparklines, prepaid/PAYG split, metric/currency trend explorer, accessible daily values and missing-data gaps, ranked consumer bars, exact agent/environment drill-downs, and insight tiles.
- Copilot Studio Cost & Usage Analyzer 0.1.1: unified Summary dashboard with parallel agent/environment/Azure loading, shared UTC dates, progressive results, independent source retries and coverage, Stop all, cached detail views, daily trends, top consumers, and the non-interrupting coffee-bean game.
- Copilot Studio Cost & Usage Analyzer: Azure costs tab using PPTB's Azure API (subscription selection, Power Platform billing-plan filter, actual/amortized costs, grouping, daily chart, per-currency totals, CSV export, Stop), plus a Prerequisites & permissions dialog with live checks and copyable administrator details.
- Copilot Studio Cost & Usage Analyzer: direct delegated API reports with CSV export, environment/feature/model/channel filters, period comparisons, coverage metadata, spike indicators, and a month-end estimate based on the last 30 complete UTC days.
- Publish Tools workflow (`.github/workflows/publish-tools.yml`): publishes each tool to npm when it reaches `main` with a version that isn't on npm yet, for every tool. It replaces the Plugin Registration and Data Migrator workflows. Added the `repository` field the other tools need for npm trusted publishing.
- Security Role Comparator 2.1.0: compare roles across up to five Dataverse environments, a toggle to show parent (root) roles only, and search in the role pickers.
- Data Migrator: selectable sources and up to five destinations, repeated playlist combinations, destination-specific system mappings, and final migration confirmation.
- Initial monorepo structure with npm workspaces
- ERD Generator package (`@dvdt-tools/erd-generator`)
  - **VS Code WebView integration** - simple function call integration, no command registration needed
  - **Webpack-bundled architecture** - TypeScript webview code compiled to JavaScript with consistent naming
  - **Direct API access** - webview directly uses DataverseClient and ERDGenerator without postMessage overhead
  - **Self-contained WebView UI** - complete UI with modern dropdown controls
  - **Minimal integration design** - DVDT provides credentials, ERD tool handles everything else
  - **Modern UI** - dropdown solution selector, single-page experience
  - Support for Mermaid diagram format
  - Support for PlantUML diagram format
  - Support for Graphviz DOT format
  - Configurable attributes display (via UI checkbox)
  - Configurable relationships display (via UI checkbox)
  - Support for limiting attributes per table (via UI number input)
  - TypeScript types for Dataverse solutions, tables, attributes, and relationships
  - Automatic fetching of solutions, tables, attributes, and relationships
  - List available solutions from Dataverse
  - File saving and clipboard operations

### Fixed
- Content Security Policy (CSP) now includes `connect-src https:` to allow Dataverse API calls from webview
- Comprehensive documentation
  - VS Code WebView integration guide (VSCODE_INTEGRATION.md)
  - Local testing guide (LOCAL_TESTING.md)
  - Package documentation
- Contributing guidelines

### Changed
- Copilot Studio Cost & Usage Analyzer: replaced the coffee-bean game target with the Copilot Studio icon and added agent-themed waiting quips; scoring, timing, and non-interrupting readiness behavior are unchanged.
- Data Migrator: sticky error notifications, missing playlist connection warnings beside Start playlist, left-aligned preview/playlist actions, and consistent environment step headers.
- Data Migrator: made environment selection the first step, display actual linked connection counts, removed the large title banner, unified action styling, and kept playlist controls and entries together below configuration. PPTB connection events now invalidate stale previews and stop subsequent writes safely.
- Data Migrator: grouped configuration actions separately from playlist execution and entry editing; upgraded `@pptb/types` and minimum PPTB API to 1.2.7 with a two-to-six connection range.
- Simplified VS Code integration from command registration to direct function call
- Replaced solution cards with modern dropdown control
- Removed step-based UI for cleaner single-page experience
- Updated axios dependency to fix version

### Removed
- CLI tool (not needed for DVDT integration)
- Standalone web server (not needed for DVDT integration)
- Example files for standalone usage
- Express and nodemon dependencies
- `registerERDTool()` function (replaced with `showERDPanel()`)
- Step indicator UI components

## [1.0.0] - 2024-10-05

### Added
- Initial release
- Repository structure setup
- Basic README and LICENSE files
