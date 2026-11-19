# Design

Windows architecture, cabinet and custom furniture design app.

Stack: plain JavaScript ES modules with no build step. The engines in `src/` are dependency-free (65 of them type-checked with JSDoc and `tsc`); the interface in `app/` uses Three.js for the 3D view; `electron/` is the desktop shell. There is no React or TypeScript.

## Get the Windows app
There is no `.exe` in the repository: a GitHub Action builds it on a Windows machine. Open the repository's **Actions** tab, choose **Windows desktop app**, click **Run workflow** (or open the newest run), and when the run is green download the `design-windows-installer` file under **Artifacts** at the bottom of the run page. Unzip it and run `Design Setup <version>.exe`. It is unsigned, so Windows SmartScreen asks first: **More info**, then **Run anyway**. If something goes wrong, **Help > Show the error log** opens the folder with `design.log`; **Help > About Design** shows the version. To try the app without installing: `npm install`, then `npm run electron` (a window) or `npm start` (a browser tab).

## Run

```
npm install      # Node 20 or newer; installs Three.js
npm start        # serves http://localhost:5173/app/
npm test         # node --test, 994 tests
npm run lint     # ESLint (mistakes, not style)
npm run format   # Prettier (style); format:check in CI
npm run typecheck  # tsc on the files marked // @ts-check
npm run e2e      # the browser checks (needs Playwright)
```

The interface has a ribbon (Home holds the everyday tools), a left panel with the cabinet catalog, the furniture library and a project browser, a work area that shows the floor plan full size (View > Two views puts a wall elevation, house elevation, section or 3D view beside it), a properties panel with an item list and checks, a history timeline and a status bar. docs/UI-SPEC.md says where its layout ideas came from. It reads `data/sample-catalog.json` (invented test data). Walls are drawn by clicking or typing lengths, and cabinets can be dragged along or between walls. Projects save to and open from a `.design.json` file and are autosaved in the browser.

Browser check (needs Playwright and Chromium): `NODE_PATH=$(npm root -g) node e2e/smoke.cjs`

See CHECKLIST.md for progress and docs/HANDOFF.md for what is left.

## Catalogs
`data/sample-catalog.json` is invented test data. `data/kraftmaid-2022-23-slice.json` is a slice of the KraftMaid Specifications Guide 2022-2023 (corner, sink, standard base and wall cabinets, fillers, tall utility and oven cabinets, vanity bases; no prices). Pick one in the catalog panel. To rebuild the slice from the PDF: `node tools/extract-spec-slice.mjs "Spec Book.pdf"` (needs poppler's `pdftotext`).
