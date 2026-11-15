# Design

Windows architecture, cabinet and custom furniture design app.

Planned stack: Electron + React + TypeScript + Three.js. Right now the core model is dependency-free JavaScript, and there is a browser-based interface in `app/` that runs on that core (plain ES modules, Three.js for the 3D view, no build step).

## Get the Windows app
There is no `.exe` in the repository: a GitHub Action builds it on a Windows machine. Open the repository's **Actions** tab, choose **Windows desktop app**, click **Run workflow** (or open the newest run), and when the run is green download the `design-windows-installer` file under **Artifacts** at the bottom of the run page. Unzip it and run `Design Setup <version>.exe`. It is unsigned, so Windows SmartScreen asks first: **More info**, then **Run anyway**. To try the app without installing: `npm install`, then `npm run electron` (a window) or `npm start` (a browser tab).

## Run

```
npm install      # Node 20 or newer; installs Three.js
npm start        # serves http://localhost:5173/app/
npm test         # node --test, 521 tests
```

The interface is laid out like a desktop CAD program: a menu bar and two icon toolbars across the top (with a level selector at the right), a narrow tool palette down the left, a work area of one or two panes where each view (floor plan, cabinet elevation, house elevation, section, 3D) is a tab, a dock on the right with the Library (catalog, search, categories, a Place box for the wall and offset) and Project tree above the Properties, item list and checks, an edit toolbar at the bottom that changes with the selection, a history strip and a status bar. There is a command finder in the title bar (Ctrl+K), a light and a dark look, a Layers list under the plan to show or hide each layer, a right-click menu on everything in the plan, a properties dialog on double-click, saved 3D views that print on the sheets, a dealer order form among the sheets, and Page Up / Page Down move between levels. docs/UI-SPEC.md says where its layout ideas came from. It reads `data/sample-catalog.json` (invented test data). Walls are drawn by clicking or typing lengths, and cabinets can be dragged along or between walls. Projects save to and open from a `.design.json` file and are autosaved in the browser.

Browser check (needs Playwright and Chromium): `NODE_PATH=$(npm root -g) node e2e/smoke.cjs`

See CHECKLIST.md for progress and docs/HANDOFF.md for what is left.

## Catalogs
`data/sample-catalog.json` is invented test data. `data/kraftmaid-2022-23-slice.json` is a slice of the KraftMaid Specifications Guide 2022-2023 (corner, sink, standard base and wall cabinets, fillers, tall utility and oven cabinets, vanity bases; no prices). Pick one in the catalog panel. To rebuild the slice from the PDF: `node tools/extract-spec-slice.mjs "Spec Book.pdf"` (needs poppler's `pdftotext`).
