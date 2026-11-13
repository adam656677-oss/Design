# Handoff: finishing the Design app

Prepared 2026-11-11 for the owner to give to a developer or team. It lists what is still needed to ship a Windows app that designs buildings, kitchens and cabinets, models from photos, loads vendor catalogs and designs custom furniture, with an interface in the style of 20-20 Design. It is based on CHECKLIST.md (commit ff5cbf7) and a read of several modules. No developer has reviewed it. Sizes are relative guesses, not quotes or schedules.

Update (same day, later session): a browser-based interface now exists in app/ (see CHECKLIST Phase 2b), all tests were run (383 passing) and the dead fallback in custom.js was fixed. The 2020 Design Quick Start guide and Cyncly's Fusion support site could not be fetched from that session (network allowlist), so the interface is NOT built from them; its layout follows only the publicly verified points in section 9 (work area with floor plan and elevation, split screen, ribbon with standard and simplified modes, catalog browser) and generic CAD conventions, with its own tab names.

Later update (2026-11-12): the owner supplied a screenshot of an older 20-20 Design and the Autodesk "Getting Started with Fusion 360" handout (Autodesk's product, not Cyncly's 2020 Fusion). The app's layout was revised from them; see docs/UI-SPEC.md, which lists what was taken, what was not and what remains unread. The current 20-20 ribbon interface is still unverified beyond section 9.

Important limit: what 20-20's interface actually looks like and does has NOT been verified. Only a few public facts were confirmed (section 9). Where this file describes a 20-20-style feature, treat it as a proposal until the owner supplies the 2020 Design Quick Start guide or screenshots from a licensed copy. An interface spec, docs/UI-SPEC.md, was written from the two references supplied later; it is not a substitute for the current guide.

Related files: CHECKLIST.md (status).

## 1. The product
A Windows desktop program, using Three.js for 3D, that lets a designer:
- draw a room and building shell in 2D and 3D from typed dimensions;
- start from photos or scanned drawings of an existing design and model from them;
- place cabinets from vendor catalogs (the owner calls these spec books), with sizes, options, rules, prices and quotes;
- design custom cabinets and custom furniture from parts, with cut lists and costs;
- produce plans, elevations, item lists, quotes, renderings and 3D exports.

## 2. What already exists
All code is plain JavaScript modules (ES modules, Node 20), tested with node --test. There is a browser-based interface in app/ (added later the same day, see the update above); there is no Electron shell.

| Area | Files | State |
|---|---|---|
| Project, commands, units, snapping, joins, junctions, rooms, gap welding, floor slabs, openings | src/core/*.js | Logic works. The last recorded run was 298 passing; many tests added later have never been run. |
| Vendor catalog format | src/catalog/catalog.js, data/sample-catalog.json | Schema, validation, option rules, integer-cent pricing, revision diff and snapshots. Sample data is invented. |
| Cabinet layout | src/cabinets/run.js, link.js, corners.js, planConflicts.js, swing.js, trim.js | Placement, collisions, openings, fillers, best-fit, corner and overlap checks, door swing, straight-run trim. First cuts. |
| Countertops and surfaces | countertops.js, lcounter.js, backsplash.js, surfaceAssembly.js | Straight and L-shaped tops, backsplash, assembly. No wizard, cutout editing or rounded corners. |
| Drawings and lists | elevation.js, schedule.js | Elevation data and SVG, schedules with CSV. No title block. |
| Cabinet construction | custom.js, faceframe.js, joinery.js, manufacturing.js, runManufacturing.js, dimensions.js | Parts, cut lists, hardware, cost, joinery sizes, fastener pricing. construct.js is superseded. |
| Export | src/export/*.js | GLB writers for walls, floors, ceilings, cabinets and whole projects. Never opened in Twinmotion. |
| Code labels and custom elements | src/core/codeRefs.js, customElements.js | IRC 2024 labels (secondary sources, unverified); box-shaped custom elements only. |
| CI | .github/workflows/test.yml | Runs npm test on push. Results have never been read. |

Not in the repo at all: Electron, React, TypeScript, photo tools, furniture code, a real vendor catalog, an installer.

## 3. Decisions the owner must make first
| # | Decision | Why it matters |
|---|---|---|
| D1 | Version 1 scope: shop drawings and cut lists, or design and quotes only | Changes WP10 and WP13 and what counts as done. |
| D2 | Which manufacturers' catalogs, and on what terms (2026-11-12: the owner supplied the KraftMaid Specifications Guide 2022-2023 and states they have the right to use it; a slice is in data/, see CHECKLIST Vendor data feasibility; no prices exist in that book) | Real catalog data is the core of the 20-20 experience. Rights to reuse a maker's items, images and prices must come from that maker. |
| D3 | How close the interface should be to 20-20 | Copy workflow and layout ideas; do not copy logos, names, icons, screenshots or catalog content. Have a lawyer review before release. |
| D4 | Platform | Recommended: Electron with React, TypeScript and Three.js, as in the original brief and the existing JavaScript. A native toolkit is possible but means rewriting. |
| D5 | Move to TypeScript now or later | Cheaper to do before the interface grows. |
| D6 | Cloud | 2020 Design Live was introduced with online configurable catalogs (Kitchen & Bath Business, 2020). Decide local-only, or accounts, sync and online catalog updates. |
| D7 | Rendering | Real-time Three.js only, or also a high-quality renderer or Twinmotion export. |
| D8 | Business model | Sale or subscription, activation, code-signing certificate, support. |
| D9 | Units | Imperial is the working default. Decide how far metric must go. |
| D10 | Door gap | Decided on 2026-11-11: keep 1/16 in for frameless cabinets. Recorded here only. |

## 4. Work packages
Size key: S small, M medium, L large, XL very large. Each is relative to the others. Items marked (proposal) are 20-20-style ideas to confirm against the owner's guide.

### WP1 Stabilize the base (S)
- Done 2026-11-11: npm test fixed for Node 22 and run (383 pass). Still to do: read the GitHub Actions results (matrix Node 20 and 22).
- Remove or isolate construct.js; decide whether corners.js stays beside planConflicts.js; (the dead fallback on the boxW line in custom.js was fixed 2026-11-11).
- Finish the feet/inches boundary beyond the 15 files already scanned.
- Add lint, coverage reporting and TypeScript types (D5).
- Done when: all tests pass in CI and the checklist test status is current.

### WP2 Application shell (M)
- Electron main and renderer processes, React, project new/open/save/save-as/recent files, crash-safe save (write to a temp file, then rename), autosave timer.
- Wire undo/redo to the existing command system; keep one project store shared by 2D, 3D and lists.
- Settings, logging, error dialogs.
- Reuse: project.js (serialize, migrate), commands.js.
- Done when: a project can be created, edited, saved, closed, reopened and compared as identical.

### WP3 Ribbon, panels and docking (M)
- A ribbon with customizable tabs and a quick access toolbar, dockable panels, a status bar and keyboard shortcuts (proposal: tabs for file, home, room layout, items, presentation and view; exact tab names, panels and shortcuts to be taken from the owner's guide).
- Done when: every panel can be shown, hidden and docked and the layout persists between sessions.

### WP4 2D floor plan editor (L)
Status 2026-11-12: partly built in app/ (draw walls by pointing and typing, linked and square wall resize, move wall, doors and windows by dialog, grid, zoom, view tabs); still missing: angle entry, arcs, wall properties dialog, dragging openings, print.
- Canvas or SVG plan. Draw walls by pointing a direction and typing a length. Ortho at 45 degrees, snapping, collision display, linked wall editing (proposal), wall properties dialog, door and window placement from a catalog, dimensions, print.
- Reuse: snap.js, units.js, joins.js, junctions.js, rooms.js, openings.js, weld.js.
- Done when: a user can draw a closed room with typed lengths, add a door and window, edit a length, and see the room area update.

### WP5 Three.js viewport (L)
- Turn wallMesh, slabMesh and cabinetMesh output into Three.js geometry. Orbit, pan, zoom; perspective, top, front and isometric views; picking and selection highlight; clipping; materials and textures; shadows.
- Decide WebGL 2 or WebGPU (WebGPURenderer falls back to WebGL 2 when WebGPU is missing).
- Reuse: src/export/*.js mesh builders.
- Done when: a plan edit shows in 3D within an agreed response time on a typical kitchen (set the target with the developer).

### WP6 Elevation view (M)
- Elevation areas created from a wall or placement zone; stack cabinets vertically, raise and lower items, cut openings in walls; side elevation of one cabinet.
- Reuse: elevation.js, run.js.
- Done when: a user can open an elevation, move a wall cabinet up, and see collisions flagged.

### WP7 Catalog browser and placement (L)
Status 2026-11-12: catalog panel with search, configurator with live price, drag onto the plan, and drag-to-move with snapping are built against the sample catalog; corner cabinets (blind, lazy susan, diagonal) and a fillers command are built against the sample catalog; automatic fillers on placement, hinge and pull options, and global attributes are not.
- Catalog panel with category tree, breadcrumb history, quick search by item code, and several lists open at once (proposal).
- Panels for space left on a wall, item facts, 3D preview and typed placement coordinates (proposal).
- Drag-to-place with visual cues at placement zones; corner cabinets position themselves; fillers trim to fit; replace item; attributes dialog (size, hinge, add-ons); global attributes (textures, door style, finish); styles and pricing (door, drawer and pull styles, cost and sell rates, discounts, surcharges, price levels) (proposal).
- Reuse: catalog.js, run.js, link.js, bestFit, corners.js.
- Done when: a designer builds a kitchen run from a real catalog using only the interface and sees live price.

### WP8 Catalog authoring and ingestion (L)
Status 2026-11-12: a first extractor exists (tools/extract-spec-slice.mjs) for corner, sink, standard base and wall cabinets and fillers from the KraftMaid book (45 products); it is specific to that book's layout. Prices need a separate price book. Door styles, finishes, options and the other cabinet families are not extracted.
- Importer for vendor data; editor for products, options, rules and prices; validation report; price list import; catalog update screen built on diffCatalogs and checkSnapshot (nothing changes silently); image and 3D asset pipeline.
- Resolve D2 first. Options: vendor-supplied data under agreement; keying a published spec book with permission; reading 2020 catalog files (format not investigated and likely proprietary).
- Done when: one real manufacturer catalog loads, validates and prices correctly against that maker's own quote.

### WP9 Countertops, trims, appliances, lighting (L)
Status 2026-11-12: countertops and backsplash are in the interface (src/cabinets/surfaces.js and the Items > Surfaces group): L-shaped tops at inside corners, corner patches, sink cutouts estimated from sink cabinets, material and pricing, plan, 3D, quote and GLB. Trim is in the interface too (src/cabinets/roomTrim.js and the Items > Trim group): toe kick, end panels and crown with inside-corner mitres, pricing, plan, 3D, quote and GLB; it does not yet do base moulding, light rail, scribe or stock-length cut lists. Still open: rounded and outside corners, real sink cutouts from a chosen sink, islands and peninsulas, edge profiles, slab layout, the worktop edit tools below, appliances, plumbing fixtures and lighting.
- Countertop and trim tools with a guided flow (proposal).
- Worktop edit tools such as those named in 2020 Fusion help: split a selected edge, single corner cut, move a corner point, and a fourth whose title begins with Merge.
- L-tops with cutouts, rounded corners and outside corners; backsplash; moldings with corner miters and pricing; toe kicks and end panels; appliances and plumbing fixtures with cutouts; lighting themes and backgrounds for renderings (2020 Fusion help has articles on both).
- Reuse: countertops.js, lcounter.js, backsplash.js, surfaceAssembly.js, trim.js.

### WP10 Custom cabinets and manufacturing (L)
Status 2026-11-12: the first cut of this is in the app: a shop-built catalog (data/shop-catalog.json) places base, wall and tall cabinets with doors, drawers and shelves, and src/cabinets/shopCutList.js builds a project-wide cut list with sheets, banding, hardware and material cost (Presentation > Cut list). The designer is in too (Design cabinet: mixed drawer heights, false fronts, mullions, door style, a sketch of the front). Height and depth in half inches and a sink base are in too. Still open: corner shop cabinets, mixed vendor and shop projects, labels and shop drawings.
- Interface for custom.js and faceframe.js inputs; part list; joinery-adjusted cut list as the default output; hinge and slide charts from makers; labels.
- Replace the row-packing estimate with a real sheet optimizer (grain, kerf, stacking small parts).
- Have a cabinetmaker confirm the unverified defaults: stretcher width, mullion width, shelf clearance, hardwood waste.
- Machine output (CNC) is a separate later package.
- Done when: a cabinetmaker builds from the cut list for three sample cabinets without corrections.

### WP11 Photo and reference modeling (XL)
- Image layers; calibrate scale from two points and a known distance (math exists); trace tools that turn outlines into walls, cabinets or parts; perspective photo match (estimate vanishing points and camera, then trace over the photo); several photos per object; flags for unverified dimensions.
- Single photos are not measurement-grade; confirmed measurements must control any size used for fabrication.
- Reuse: calibrateScale in src/core/geometry.js.
- Done when: a room modeled from one calibrated photo matches a tape measurement within an agreed tolerance.

### WP12 Furniture workspace (XL)
- Part-based assemblies; parametric templates (table, desk, bookcase, built-in); shape editing (profiles, extrusions, tapered and curved parts); joinery; exploded views; bill of materials and cut lists through the same engine as cabinets; reusable library; place furniture in a project.
- Reuse: custom.js, joinery.js, manufacturing.js, customElements.js.

### WP13 Presentation and documents (L)
- Drawing layout sheets holding the plan, elevations, items list, renderings, images and a logo; title block and line weights.
- Reports: quotes, contracts, cost and sell reports, cabinet lists, PDF export.
- Rendering: perspective, front, top and isometric views, lighting presets, saved named views, and long renders that run in the background (proposal).
- Reuse: schedule.js, elevation.js, run.js quote and bomLines.

### WP14 Architecture expansion (XL)
- Multiple stories, roofs, stairs, foundations, terrain, drawing sheets, takeoffs.
- Use junction polygons in rooms and cabinet generation; curved and angled walls.
- Design assistants that check layouts against kitchen design rules (rule text must be licensed).
- Code labels for walls, floors, ceilings and cabinets; verify IRC references against the licensed code book.

### WP15 Interoperability (L)
- Open the GLB in Twinmotion and fix what breaks; metric export; DXF/DWG import and export (check library licensing and fees); IFC; OBJ; image export.

### WP16 Release engineering (L, runs alongside everything)
- Performance on large projects, background workers for heavy geometry, crash recovery, installer, auto-update, code signing, activation if needed, help and documentation, test matrix for Windows 10 and 11 and varied graphics hardware, beta program, final acceptance test.

## 5. Suggested order
1. Decisions D1 to D4, and WP1.
2. Walking skeleton: WP2, WP3, WP4, WP5 (draw a room, see it in 3D, save it).
3. Cabinet core: WP7 and WP8 with one real catalog, then WP6 and WP9.
4. Output: WP10 and WP13.
5. Photo and furniture: WP11 and WP12 (they can run in parallel with step 4 by a separate developer).
6. Breadth: WP14 and WP15.
7. WP16 from the start, with the installer and CI in place early.

## 6. End-to-end acceptance scenario
1. Create a project and import three photos of an existing kitchen; calibrate each with a known measurement.
2. Trace the room and openings; confirm the dimensions with a tape and clear the unverified flags.
3. Load a real manufacturer catalog.
4. Place corner, sink base, appliances, base and wall cabinets, fillers; no collisions or door swing conflicts.
5. Add countertops, backsplash and trim; edit a corner.
6. Design a custom island and a matching dining table.
7. Set styles and pricing; produce a quote.
8. Render perspective and elevation views; produce a drawing layout PDF.
9. Export the cut list for the custom pieces and the project GLB.
10. Save, reopen, and confirm identical state and price. Upgrade the catalog revision and confirm the change report.
Each step needs a measurable pass condition, written with the developer.

## 7. Risks and open questions
- Vendor data rights and format (D2) can block the headline feature.
- DWG libraries often carry license fees.
- Photo matching accuracy limits what can be fabricated from a photo.
- Three.js performance on large scenes is untested.
- Resemblance to 20-20 raises trade dress and trademark questions (D3).
- The 20-20 interface details in this file are unverified until the owner shares the guide.
- Cabinet defaults come from published stock-cabinet sources, not from your shop; a cabinetmaker must confirm them.
- Many tests have never been run, and CI results have not been read.
- The code has no types, and feet and inches mix at the project/cabinet boundary.
- IRC labels come from secondary sources.

## 8. What to give the developer
- Repository access, this file and CHECKLIST.md.
- The decisions D1 to D10.
- The 2020 Design Quick Start guide or screenshots from a copy you are licensed to use, for reference only (the interface spec will be written from these).
- Vendor spec books or data, with written permission to use them.
- Two or three real projects with drawings and photos, and the finished cabinet cut lists from your shop.
- A Windows test machine, a code-signing certificate, and accounts for the installer and updates.

## 9. What was verified about 20-20 (and what was not)
Verified from public pages seen on 2026-11-11:
- Kitchen & Bath Business (2020): 2020 Design Live offers online configurable cabinetry, appliance and plumbing catalogs.
- A search listing for the 2020 Design Quick Start guide says it covers the work area, the floor plan and the elevation area (the listing is cut off).
- Cyncly's 2020 Fusion support site: the ribbon has three display settings; article titles include worktop edit tools (split selected edge, single corner cut, move corner point), lighting themes and backgrounds, and a Validation and Warnings category.
- A YouTube channel of 2020 design tutorials lists a lighting tutorial and a virtual reality tutorial for V11.
Not verified: ribbon tab names, panel names and contents, keyboard shortcuts, toolbar toggles, snap defaults, plan color codes, the assistants feature, and how catalogs are packaged. Do not rely on any such detail until it is checked against the guide.

## Status 2026-11-12: desktop shell, sheets, mixed projects
- `src/core/safeSave.js` is the crash-safe save (browser autosave and file writes) and the recent-files list; `electron/` holds a thin Electron shell that uses it. The shell has not been run: install Electron (`npm install --save-dev electron`) and `npm run electron` on a Windows machine before trusting it.
- `app/sheets.js` builds the presentation sheets from the derived view; `src/catalog/compose.js` puts two catalogs in one project.
- `src/core/references.js` and Room > Photo: reference photos with two-point calibration; walls traced over a calibrated photo carry `verified: false` until measured (`resizeWall` with a typed length, or `confirmWall`). Photo data lives outside the undo history (`images` in `app/store.js`) so snapshots do not copy it.
- `src/cabinets/doorChecks.js` (door swing against other cabinets), `src/cabinets/quoteLines.js` (the priced extra lines and the quote totals, shared by the quote dialog and the sheets); the ceiling check is in `deriveView` in `app/store.js`.
- `mountCabinet` and `setApplianceSize` in `src/cabinets/run.js`; `src/cabinets/applianceCheck.js` (cut-out ranges); `aisleProblems` in `src/cabinets/doorChecks.js`.
