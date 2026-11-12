# Design

Windows architecture, cabinet and custom furniture design app.

Planned stack: Electron + React + TypeScript + Three.js. Right now the core model is dependency-free JavaScript, and there is a browser-based interface in `app/` that runs on that core (plain ES modules, Three.js for the 3D view, no build step).

## Run

```
npm install      # Node 20 or newer; installs Three.js
npm start        # serves http://localhost:5173/app/
npm test         # node --test, 521 tests
```

The interface has a ribbon, a catalog and browser panel, a work area that shows the floor plan, a wall elevation and a 3D view side by side, a properties panel with an item list and checks, a history timeline and a status bar. docs/UI-SPEC.md says where its layout ideas came from. It reads `data/sample-catalog.json` (invented test data). Walls are drawn by clicking or typing lengths, and cabinets can be dragged along or between walls. Projects save to and open from a `.design.json` file and are autosaved in the browser.

Browser check (needs Playwright and Chromium): `NODE_PATH=$(npm root -g) node e2e/smoke.cjs`

See CHECKLIST.md for progress and docs/HANDOFF.md for what is left.

## Catalogs
`data/sample-catalog.json` is invented test data. `data/kraftmaid-2022-23-slice.json` is a slice of the KraftMaid Specifications Guide 2022-2023 (corner, sink, standard base and wall cabinets, fillers, tall utility and oven cabinets, vanity bases; no prices). Pick one in the catalog panel. To rebuild the slice from the PDF: `node tools/extract-spec-slice.mjs "Spec Book.pdf"` (needs poppler's `pdftotext`).
