# Checklist

[x] done  [~] partly done  [ ] not started

Last updated 2026-11-13. Everything below is on `main` (the last merged change is pull request #30: stepped footings, retaining walls, bow windows with pitched bay roofs, IFC exchange).

## Where we are
- **Tests:** `npm test` shows 940 passing, 0 failing on this branch; CI was green on Node 20 and 22 on the last merged change. `e2e/smoke.cjs` runs 277 browser checks in headless Chromium and they pass.
- **Not tested anywhere:** a real person's Windows machine (the Electron shell and the unsigned installer are built and checked on a Windows runner in CI), auto-update, signing, Twinmotion, a real printer, a real manufacturing run. The PDF is Chromium's own print-to-PDF of the sheets.
- **What exists:** a browser app and an Electron shell that draw a multi-storey house (levels, basements, split levels), place real KraftMaid cabinets from the owner's Spec Book and shop-built cabinets, check the layout, and produce plans, exterior elevations, building sections, framing, foundations, roofs, decks, stairs, a site, a door and window schedule, printable sheets, a quote, and GLB, SVG, PNG, DXF, IFC and CSV files. There are no cabinet prices (price book de-scoped), no part-based furniture designer, no photo-real rendering, and the Windows installer is built in CI but not tried on a real Windows machine.

### Where we stand on a completed app
- **Complete as a tool for the owner's own kitchens and baths:** vendor cabinet layout with order codes, checks, quotes, cut lists, wall elevations and sheets. This part works end to end and is tested.
- **Complete as a first pass at a whole house:** every part of a house a designer sketches (storeys, stairs, roofs, framing, foundation, site, decks, doors and windows, elevations, sections, sheets) exists, with tested numbers. Every size table (spans, headers, footings, steps, retaining walls, decks, frost depth) is a placeholder, so nothing here is a design an engineer or a building department will accept without checking.
- **Not complete, and not near it:** photo-real (ray-traced) rendering; DWG (a closed format; DXF is the way in); SKP; the IFC export is checked by ifcopenshell but not yet by a commercial BIM viewer; IFC import covers storeys, straight walls, their doors and windows, roofs as footprints and stair flights only (no slabs as rooms, no curved or profiled walls, no mapped or boolean geometry, no roof pitch from faces); furniture beyond boxes (curves, joinery, a saved library); real prices; winders, curved stairs and walls, trusses, I-joists, terraced and tiered walls.
- **Not tested:** a real Windows machine, auto-update, signing, a printer, a manufacturing run.
- **Honest verdict:** the app is feature-wide enough to draw and document a simple house with real cabinets, and it is ahead of Chief Architect and Plan 7 only on vendor cabinets and checkable numbers. It is not a finished replacement for either. The gaps that matter most, in order (the full plan is in `PLAN.md`): ray-traced rendering and photo textures, a library of saved furniture pieces with joinery and a cutting diagram, IFC import of slabs and curved walls, a check of the IFC export in a commercial viewer. Stairs from a deck, your own size tables, the second-program IFC check, more of IFC import, render mode and furniture with parts are done.

| Phase | Done | Partly | Not started |
|---|---|---|---|
| Phase 0 - Foundation | 3 | 2 | 1 |
| Phase 1 - Editor core | 3 | 1 | 0 |
| Phase 2 - Plan and 3D views | 4 | 1 | 0 |
| Phase 2b - Application interface (`app/`, runs in a browser) | 5 | 20 | 0 |
| Phase 3 - Reference images | 1 | 2 | 0 |
| Phase 4 - Vendor catalogs | 3 | 2 | 2 |
| Phase 5 - Cabinets (engine, `src/cabinets/`) | 5 | 11 | 0 |
| Phase 6 - Furniture | 0 | 2 | 0 |
| Phase 7 - Architecture expansion | 0 | 20 | 1 |
| Phase 8 - Interop | 0 | 6 | 0 |
| Phase 9 - Release | 0 | 1 | 0 |
| Cross-cutting | 0 | 3 | 0 |
| **Total** | **24** | **71** | **4** |

- **Compared with Chief Architect, Plan 7 and similar programs:** still not better overall, and the next section says exactly where it is ahead, where it is behind and what to build to change that. Short version: ahead on real vendor cabinets and checkable numbers, level on stairs, joists and simple roofs, behind on everything that makes a whole house (exterior elevations, sections, decks, doors and windows libraries, rendering, DXF/IFC exchange, code checks).

## Target: better than Chief Architect and Plan 7
"Better" is only claimed when a test or a hand check shows it. Each line below is a thing a designer does; the status is what this app does today, honestly. A line is **done** when it has tests that check the numbers by hand and a browser check; **partly** when it works for the common case only (the limits are in the line); **not started** when it does not exist.

| # | What a designer needs | Chief Architect / Plan 7 | This app today | Status |
|---|---|---|---|---|
| 1 | Several storeys, each with its own walls, rooms and cabinets | yes, with copy, ceiling heights, split levels, basements | Levels with their own walls, rooms and cabinets, copy the walls up, per-level plans and sheets, 3D stacked. Basements (a poured-wall level under the house with its own foundation, excavation and damp-proofing) and split levels (a level half a storey up, stairs of half the rise). Walkout basements are found from the survey and pad (the wall with the ground at the basement floor). No floor opening cut into the level below for anything but stairs | partly |
| 2 | Stairs between storeys that follow the floor heights | yes | A stair takes its rise from the levels it joins; the floor above leaves its opening out; straight, L, U. No winders, spirals, curved | partly |
| 3 | Roofs over any house plan, valleys, cross gables | automatic, any shape, per-plane pitch | Gable, hip, shed, flat over convex plans and over L, T, U and plus plans with right-angle walls, any rotation; valleys, cross gables, rafters, quantities; gable, shed and hip dormers with a window on any planar slope, chimneys (3 ft and 2 ft over the roof rule) and skylights on a curb, in plan, 3D and elevations. Not: angled walls (non-convex), per-plane pitch, doghouse dormers across a ridge, flashing and framing detail around openings | partly |
| 4 | Wall framing with openings, headers, corners | yes, with load paths | Studs, plates, kings, jacks, headers, cripples, sills, corners, T backers, lumber list, sheet goods; plan, 3D, sheet. Header table is a placeholder until you enter your own under Framing > Size tables; no load path, no shear walls, no engineered members | partly |
| 5 | Floor and ceiling framing | yes | Rectangular areas, rim, blocking, beams, openings; span table is a placeholder until you enter your own under Framing > Size tables. Not: irregular outlines, I-joists, trusses | partly |
| 6 | Foundations | slab, stem, basement, piers, footings, retaining | Slab on grade, stem wall with slab, crawl space, basement; footings, concrete yards, anchor bolts, trench, excavation, drain tile; plan, 3D, sheet. On a surveyed slope (survey points and a building pad) the footings step down in whole steps (24 in high, each level at least 48 in long: both are changeable rule-of-thumb values) below the frost line with taller stems on the low side, in plan, elevations, sections and 3D; the drainage and clearance checks use the real ground. Retaining walls (a plan line, the higher ground read from the survey on each side or a typed height): stem and footing sizes by height, drain tile, gravel, concrete and digging quantities, an engineer flag over 4 ft, in plan, 3D and the checks. Sizes are typical, not engineered; the step and wall sizes are placeholders, not a code check; no piers, grade beams, tiered or terraced walls, or retaining walls in the elevations and sections | partly |
| 7 | Site and grades | contours, pads, driveways, cut and fill | Survey points from CSV, contours, slope, section, pad, cut and fill, drainage check. Not: DXF or LandXML import, driveways, terraces, grading tools | partly |
| 8 | Materials in 3D | large libraries, photo textures, rendering | 28 materials with colour, roughness, metal and drawn patterns, per kind and per wall, roof or stair; carried in the GLB as colour and roughness. Render mode lights the 3D view with a sun, soft shadows on a ground plane, a sky and film-like tone mapping, with a sun study (latitude, date and hour of solar time, checked against the textbook noon elevations) and Save image (PNG at twice the pane size). It is a lit and shaded view, not ray tracing: no reflections, bounced light, glass refraction or photo textures | partly |
| 9 | Plans from pictures | tracing tools | Auto-trace of axis-aligned walls from a calibrated picture, flagged unmeasured. Not: perspective, curved or double-line walls, doors and windows | partly |
| 10 | Printed sheets | layout with title blocks, scales | Letter-landscape sheets: one plan per level, exterior elevations, building sections, door and window schedule, framing, wall framing, foundation, roof, stairs, site, cabinet wall elevations, item and cut lists. No chosen scale or paper size | partly |
| 11 | Exterior elevations and building sections of the house | automatic | Four exterior elevations (walls, doors and windows by type, roof faces, gable ends, foundation to the ground, material colours, level lines, overall dimensions) and building sections along any line (cut walls, floors, slab, stem, footings, roof, openings; walls beyond shown lighter), stored with a name and marked on the plan; pane views and sheets. Stairs (as cut treads and risers), decks and dormers (in elevations) are drawn too. Not drawn yet: framing members, chimneys, dormers in sections, stairs in elevations, ground that follows the terrain, dimension strings per opening | partly |
| 12 | Doors and windows with styles, casings, library | large libraries | 34 stock types (interior, pocket, bifold, double, entry, entry with glass, French, sliding, garage doors; double-hung, single-hung, casement, picture, slider, awning, hopper windows), each with its size, swing and hinge side, drawn by type in plan, elevation and 3D (frame, glass, leaf), a door and window schedule with marks. Seven casing styles chosen inside and outside, drawn in the elevation and 3D, with lineal feet on the schedule. Maker catalogs: no maker's data is shipped; import your own CSV (unit-size codes like 3050, rough openings) and the types travel inside the project file. Arch-top, segmental, round and arched-door shapes (with the wall left in the corners) four bay windows (45, 30 and box bays, projecting from the wall) and two bow windows (3 or 5 equal panels on an arc), each under a pitched hip roof (4:12 by default, or the maker's pitch from a catalog), in plan, elevation, 3D and the GLB. No copper or standing-seam bay roofs, no bay roof tied into the main roof, no sidelight or transom pieces as separate units | partly |
| 13 | Decks, porches, railings, columns | yes | Rectangular decks and porches: joists from a ledger to a beam with a cantilever (or two beams if freestanding), posts, footings, decking boards, railing with balusters, lumber list, hangers and ledger bolts, checks for span, guard and baluster gap; in plan, 3D, elevations, sections and a sheet. Stairs down from a deck (risers from the drop, treads, stringers, landing pad, an opening in the railing, checks on riser, tread, width and height; in plan, 3D and the lumber list; not yet in the elevations or sections). Not done: curved or angled decks, multi-level decks, pergolas, columns for a roofed porch (add a roof over it separately) | partly |
| 14 | Exchange | DXF, DWG, IFC, SKP | GLB, SVG, PNG, DXF and IFC4 out (walls, doors and windows as voids with fillings, floor slabs, roof faces, cabinets, furniture, on storeys; deterministic ids; not stairs, decks, framing or foundations); ASCII DXF in (lines and polylines as walls, points and elevation polylines as survey points, by layer and units); IFC2X3 and IFC4 in (storeys, walls from an extruded rectangle or a closed outline or an axis line with a material thickness, doors and windows in them, roofs from an outline or the corners of their faces at a default 6:12 pitch, stair flights from their riser count and height); survey CSV and pictures in. DWG is a closed binary format that cannot be read honestly without a licensed library, so a DWG gets a message to save it as ASCII DXF instead. The IFC export is also checked by a second program, ifcopenshell (`tools/check-ifc.py` with `tools/make-sample-ifc.mjs`): schema and EXPRESS rules report nothing, every wall, door, window, slab, roof and cabinet builds geometry, and the sizes, positions and storeys read back match (a 30 ft wall is 9.144 m, a 24 x 96 in cabinet is 0.61 x 2.438 m). Checked in a toolkit, not in a commercial BIM viewer: open the file in the program you use before relying on it. The reader also reads a file written by ifcopenshell (metres, walls drawn from a closed outline, two storeys, a door). No SKP, no arcs, circles, blocks or text from DXF, no binary DXF, no curved or profiled IFC walls | partly |
| 15 | Code checks | some | Stair limits, header span, frost depth, clearance above grade, cabinet checks; all labelled defaults, none a code check | partly |
| 16 | Cabinets from real vendor catalogs, with order codes and layout checks | partly (generic libraries) | KraftMaid Spec Book slice (133 products) with order codes, corner and install rules; shop-built cabinets with cut lists | **ahead** |
| 17 | Numbers a person can check | opaque | Every engine is small, tested against hand calculations, and says which values are placeholders | **ahead** |
| 18 | Cost | free? | Free to run, files are plain JSON | **ahead** |
| 19 | Furniture and custom pieces | libraries of furniture, some parametric | Five parametric templates and custom pieces made of boxes: parts, bill of materials, cut list, exploded view, plan, 3D and IFC (see Phase 6). No curves or joinery, no library of saved pieces, no cutting diagram | partly |

**What would make it better overall, in order:** IFC import of more than walls and openings, and a check of the IFC export in a second program, under (14), then framing and flashing detail around roof openings under (3), then photo-real rendering under (8). The honest answer to "is it better than Chief Architect?" is still no: it is ahead on cabinets and checkable numbers and level on the basics of a house, but behind on exchange, decks, rendering and breadth.

### What works in the app today (`npm install && npm start`)
- Draw walls by clicking or typing lengths, or make a rectangular room; change wall length (corners stay square); move walls; add doors and windows.
- Pick a catalog (the invented sample, or the KraftMaid Spec Book slice), search, configure, then drag onto the plan or "Add to wall".
- Corner cabinets (blind, lazy susan, diagonal, easy reach, corner sink) go into inside corners; neighbours stop at them. Sink bases show a basin symbol.
- Drag cabinets along or between walls with snapping; fillers; order codes; checks for overlaps and blind-corner hand.
- Countertops and backsplash over the base cabinets (L-shaped at corners, sink cutouts, material and price) in plan, 3D, quote and GLB.
- Trim: toe kick, end panels on open cabinet sides, and crown on wall cabinets, with mitres at inside corners, in plan, 3D, quote and GLB.
- One project can hold KraftMaid and shop-built cabinets (catalog "KraftMaid + shop-built"). Presentation > Sheets (PDF) shows letter-landscape sheets (cover, plan, elevations, item list, countertops and trim, cut list, checks) and prints them to a PDF. Autosave keeps the last good copy, so a save cut off half way or a damaged one falls back to it.
- Shop-built cabinets (third catalog): frameless or face-frame base, wall and tall cabinets with doors, drawers and shelves, a designer (Design cabinet: mixed drawer heights, false fronts, mullions, door style, with a sketch of the front; height and depth in half inches; a sink base), and a cut list for the whole project: grouped parts, sheets by thickness, banding, solid wood, hardware, fasteners, material cost, CSV.
- Floor plan, wall elevation and 3D views; item list, quote, CSV and GLB export; undo/redo with a history timeline; save, open and autosave.

### Needs you
1. **v1 scope (D1):** shop drawings and cut lists, or design and quotes only. The cut list is started on your say-so; shop drawings, labels and a custom-cabinet designer (odd sizes, mixed drawer heights, mullions) are the rest of that choice.
2. **Prices:** the Spec Book has none. Do you have the matching price book?
3. **More of the Spec Book:** which sections next? Read so far: base, wall, corners, sinks, fillers, tall utility, oven cabinets, vanity base and sink base, wall microwave, wall top hinge, wall refrigerator top hinge and wall hood boxes. Not read: door styles and finishes, wall refrigerator and peninsula wall cabinets (pages 151-153: the printed codes do not form a grid that can be checked), peninsula and island base cabinets, end run cabinets, corner and end angle tall cabinets, vanity recessed wall cabinets, mirrors, all panels, hood component packages, fillers and the other hood families (pages 175-186), tall pantries and refrigerator enclosures, vanity tall, linen and mirror cabinets, peninsula and island, end-run cabinets, panels, moldings, accessories, office, Passport.
4. **A cabinetmaker or countertop fabricator** to confirm the default dimensions listed under "Default dimension review" before any cut list is trusted, and the countertop assumptions: 1.5 in thickness, 1 in front and 1.5 in free-end overhang, 120 in longest piece, 3 in filler gap.
5. **Platform (D4, D5):** Electron is in (dev dependency) and runs; move to TypeScript now or later? Run the Windows workflow in GitHub Actions to get the installer and a Windows test of the shell; a code-signing certificate is needed to sign it.

### Recommended next
1. Run the Windows workflow (Actions tab), look at its result and the installer it builds, then sign it.
2. Photo tracing next steps: perspective photo match, tracing doors, windows and cabinets, several photos of one wall.
3. More Spec Book sections (the rest of the wall hoods: component packages, canopy and chimney hoods; tall pantries and refrigerator enclosures, multi-storage pantries, vanity tall, linen and mirror cabinets, open-storage cabinets, then peninsula and island cabinets, panels and moldings).
4. More of the designer: corner shop cabinets, drawer-box options, door profiles and glass.
5. Sheets: a chosen scale and paper size, cut-list labels, a logo.
6. Checks to add: clearance in front of the range and sink; work triangle; an island or peninsula (not placeable yet). Door swings, aisle width and appliance size are done.

## Phase 0 - Foundation
- [x] Repo, versioned project file format with migrations, automated test harness (`node --test`)
- [x] CI on Node 20 and 22 (`.github/workflows/test.yml`): green on every pull request so far
- [x] Three.js viewport renders walls, floors and cabinets (`app/viewport3d.js`)
  - checked with a software renderer only; no picking or materials
- [ ] Confirm v1 scope: shop drawings and cut lists, or design and quotes only (decision D1)
- [~] Lint and typecheck: `test/syntax.test.js` parses every source file and `test/scale-adoption.test.js` scans them for hand-written feet/inches maths. ESLint and a TypeScript `tsconfig` check are not set up: installing them was refused by this environment's permission check and needs the owner's go-ahead (D5)
- [~] Electron shell (`electron/main.cjs`, `preload.cjs`; electron 45 is a dev dependency; `npm install`, `npm run electron`): window on the app, File menu with Open, Open Recent, Save and Save As, crash-safe file writes and a recent-files list. Run and tested on Linux under Xvfb with `npm run test:electron` (`e2e/electron.cjs`, 16 checks: menu, host bridge, no Node in the page, Save As, Save, Open, Open Recent, a non-project file refused, no temporary files left)
  - not run on Windows; electron-builder is installed: the Linux package builds here and passes the same 16 checks (`DESIGN_PACKAGED=dist/linux-unpacked/designapp npm run test:electron`), and an unsigned Windows zip builds here (`npm run dist:win:zip`, not run on Windows); the NSIS installer needs Windows (it needs wine on Linux), so `.github/workflows/windows.yml` runs the Electron test and builds the installer on a Windows machine in GitHub Actions (start it from the Actions tab or push a `v*` tag; first run not seen yet); no auto-update; no signing (needs your certificate as a secret); browser downloads (SVG, PNG, DXF, CSV, GLB) use Electron's default save dialog and are not tested

## Phase 1 - Editor core
- [x] Data model, commands with undo/redo, snapping and typed-dimension math, feet/inches and metric units
- [x] Save and reopen without data loss: autosave writes a checked copy beside the last good one and reading takes the newest that checks out (`src/core/safeSave.js`); files are written to a temporary file and renamed, keeping a `.bak` (used by the Electron shell)
- [x] Two-wall mitre joins; openings carry wallId and sill (project schema v3, migration from v2)
- [~] T-junction and 3+ wall joins (`src/core/junctions.js`)
  - wired into `findJoints()`; tests pass
  - rooms and cabinet generation do not use junction polygons; not checked against real wall data

## Phase 2 - Plan and 3D views
- [x] Room detection from wall loops (islands, gap welding); floor and ceiling data; door and window cut-outs
- [x] 2D floor plan editor that updates the 3D view (`app/`, see Phase 2b)
- [x] Properties panel and object browser (Browser tab)
- [x] Printing: Presentation > Sheets lays the project out as letter-landscape pages with a title block, and Print or Save as PDF prints only those (a PDF from Chromium checked at one page per sheet)
- [~] Dimensioned plan: the Floor plan sheet carries the wall dimensions and prints to PDF through the browser; no choice of scale or paper size, no vector PDF writer

## Phase 2b - Application interface (`app/`, runs in a browser)
Layout
- [~] Ribbon (six tabs, standard and simplified), quick-access toolbar, Catalog and Browser tabs, one or two work-area views (plan, wall elevation, 3D), plan view tabs, zoom/fit/grid, right-click menu, properties, item list, checks, history timeline, status bar
  - names are this project's own; ideas from an older 20-20 Design screenshot and the Autodesk Fusion 360 handout (`docs/UI-SPEC.md`); the current 20-20 interface is unverified
- [~] Save/open `.design.json`, crash-safe browser autosave, and with the desktop shell real Save, Save As and a recent-files list (shell not yet run)
- [~] Wall elevation of one wall: click a cabinet to select it (properties, delete); not draggable there
- [~] Keyboard shortcut list (`?`) and a remembered screen layout are done (`app/shortcuts.js`); docking panels and localization are not

Drawing and editing
- [x] Application state (`app/store.js`): every edit validated on a copy first; labelled history with jump-to-step
- [~] Draw walls by clicking or typing lengths: 45 degree lock, 1 in grid, snaps so loops close, Backspace/Enter/Esc
  - straight walls only, default thickness and height; no angle entry, no arcs
- [~] Wall editing: length keeps corners square by default; Move wall; refuses changes that would strand a cabinet or opening
  - only right-angle corners stay square; T-junctions and partitions do not follow
- [~] Drag cabinets along a wall or onto another wall: snapping, red ghost with the reason when a drop is refused
  - no door-swing check between runs while dragging
- [~] Doors and windows added through a dialog, dragged along their wall in the plan (never off the wall, over another opening or into a cabinet), and sized by typing in the properties

Cabinets
- [x] Catalog panel: grouped list, search, configurator with live price, drag onto the plan, catalog switcher (sample / Spec Book slice)
- [~] Corner cabinets: blind, lazy susan, diagonal, easy reach, corner sink angle
  - go into inside corners only; hand taken from the corner (R at the start of a wall, L at the end); neighbours on the next wall stop at them
  - drawn by kind in the plan; the shape is only a bounding square for checks and 3D, so the diagonal front is not modelled in 3D
  - blind-corner hardware is not priced or in the cut list; the 3 in filler shipped with a blind corner is counted inside its width
- [~] Sink bases: basin symbol in the plan, printed openings where the book gives them (see Phase 4)
  - no plumbing and no countertop cutout yet
- [~] Fillers: "Add fillers" fills each 3/4 to 3 in gap along a wall with a matching catalog filler
  - the Spec Book's fillers are fixed 3 and 6 in, so only exact 3 in gaps are filled with the real catalog; no filler is added automatically when a cabinet is placed
- [x] Order codes (B24 BUTT, BBC48 L, WBC2724 R, SB24 BUTT.W) shown in plan, lists and quote; height code 24 is a 23 1/2 in cabinet
- [~] Countertops and backsplash (Items > Surfaces): `src/cabinets/surfaces.js` runs the per-wall engine over the whole room
  - a top over each stretch of base cabinets; wall end runs to the wall, free ends overhang; a gap over 3 in starts a new top; split into pieces at cabinet boundaries when over the longest piece
  - L-shaped tops at inside corners (mitre or butt seam); a wall joined at both ends works; a corner cabinet deeper than its neighbours adds a patch of its bounding square
  - sink cutouts from sink cabinets (the printed opening where the book gives one, otherwise the cabinet less 3 in each side and 4 in front and back); short or full backsplash
  - material, price per sq ft (top and backsplash), overhangs, thickness and seam in a settings dialog; saved with the project; undoable
  - drawn in the plan (Countertops tab) and in 3D, listed in the item list and quote, included in the GLB; problems appear in Checks
  - assumptions: thickness 1.5 in and the overhangs are defaults; cutouts are estimates, not taken from a real sink; no holes in the 3D slab; a diagonal-fronted corner gets a square top; no stepped tops other than the corner patch; no islands or peninsulas, edge profiles or slab layout
- [~] Trim (Items > Trim): `src/cabinets/roomTrim.js` looks at every cabinet edge and asks what stands against it (a wall, another cabinet on this wall or the next, or nothing)
  - toe kick boards along open fronts, with a return where a board ends in the open (when end panels are off); a diagonal corner cabinet gets a diagonal board
  - end panels on every open side (height of the cabinet, visible width, thickness); a deeper cabinet beside a shallower one gets a panel for the part that shows
  - crown on wall cabinets: front boards, a return at each open end and where a taller run steps up, mitres at inside corners, waste factor; checked against the wall height
  - settings (setback, thickness, crown height and projection, waste, price per foot or sq ft) in a dialog; saved with the project; undoable
  - drawn in the plan (Trim tab, and in All), listed in the item list and quote, end panels and crown in 3D and the GLB; the toe kick is already part of the cabinet meshes
  - assumptions: lengths are measured along the cabinet faces and the recess and mitre allowance are covered by the waste factor; a cabinet on the next wall counts as its bounding box; a side next to any cabinet counts as closed even if that cabinet is shorter; crown is drawn as the box it fits in, not its real profile; no base moulding, light rail, scribe or fillers as trim; no cut list or stock-length optimisation
- [~] Cut list and designer for shop-built cabinets (catalog `data/shop-catalog.json`, engine `src/cabinets/shopCutList.js`; Presentation > Cut list, Items > Shop prices)
  - SB-BASE, SB-WALL and SB-TALL: width, height, construction (frameless or face-frame), doors 0 to 3, drawers 0 to 4, shelves; each placed cabinet is built with `custom.js` and `joinery.js` and the parts carry the joinery allowances
  - one grouped list for the project (identical parts from different cabinets are one line, with the cabinet marks), sheets by material and thickness with how full they are, edge banding, solid wood in board feet, hardware, fasteners, material cost from your prices; CSV; problems appear in Checks and a cabinet that cannot be built is reported, not fatal
  - assumptions: carcass 3/4 in shallower than the cabinet; drawers beside doors 6 in high, otherwise equal; sheet counts are an upper-bound row packing, not a nesting layout; no kerf, grain matching or edge-banding cost; no labour; every dimension in the engine is an assumed default until a cabinetmaker confirms it
  - designer (Items > Shop > Design cabinet, or Design... in the properties): per cabinet, construction, door style (face frame), doors 0 to 3, shelves 0 to 5, drawer front heights top to bottom, false fronts, vertical and horizontal mullions in every door; a sketch of the front in the properties panel; a design the cabinet cannot be built with is refused with the reason; "start again" drops it; one undo step; saved with the project; travels with the cabinet when it is resized or moved to another wall; a designed cabinet is its own line in the item list
  - sizes: any width (base 9 to 48, tall 12 to 36), height and depth in half or whole inches (base 30 to 40 high and 12 to 30 deep, wall 12 to 48 and 8 to 24, tall 60 to 96 and 12 to 30); set when placing or afterwards with the Height and Depth lists in the properties; the cut list follows; a wall cabinet keeps its bottom
  - sink base (SB-SINK, 24 to 60 wide, starts 36): a 5 in false front over doors, a sink cutout in the countertop (cabinet less 3 in each side and 4 in front and back), basin symbol in the plan; "start again" in the designer goes back to that starting design; there is no plumbing cutout in the cabinet itself and no sink-front or tilt-out tray
  - catalogs can now say where a size range starts (`defaults`) and give a product a starting design (`design`)
  - the sketch is exact for frameless cabinets and approximate for face-frame ones (rails are not drawn)
  - not yet: corner shop cabinets, a check that a tall cabinet fits under the ceiling, drawer-box options, door profiles, glass, mixing shop and vendor cabinets in one project (each catalog has its own project), cut-list labels or a shop drawing
- [~] Presentation sheets (Presentation > Sheets (PDF), `app/sheets.js`): letter landscape, a title block on every page, long lists continue on the next sheet; Print or Save as PDF prints only the sheets (a PDF from Chromium has one page per sheet)
  - sheets: cover with counts and an index, floor plan, wall elevations (two to a page), item list with prices when the catalog has them, countertops and trim, cut list summary and parts, checks
  - not yet: a chosen scale or paper size, dimensions on the elevations, 3D views on a sheet, a table of contents with page numbers, a PDF written by the app itself rather than the browser's print
- [x] Mount height (properties > Mount): a wall cabinet's height above the floor is an editable value, 12 in or more; its top, the ceiling check, openings, other cabinets and the crown follow; one undoable step
- [~] Aisle width: facing runs of floor cabinets that stand opposite each other must leave 36 in clear (a fixed default, not a code value, not yet editable); wall cabinets and walls that meet at a corner do not count; islands and peninsulas are not placeable yet
- [~] Install rules from the Spec Book (`src/cabinets/installChecks.js`, catalog `install` on a product): a wall hood box must stand between two cabinets or a cabinet and a wall, otherwise it is a check saying it needs extra support; wall top hinge and wall refrigerator top hinge cabinets may not stand directly against the ceiling. These are the book's rules, not a building code; hoods against a cooking surface need the local code's clearance, which is not checked
- [~] Appliance size: oven and microwave cabinets with a printed cut-out table (single oven OC3S, microwave extended opening WMCE) show the range; typing the appliance's width x height flags one that does not fit; cabinets with no printed table (double oven, plain microwave) are not checked
- [x] Ceiling check: any cabinet whose top is above its wall's height is a check in the app (a 96 in tall cabinet in an 8 ft wall is fine)
- [~] Quote settings (Presentation > Quote settings): your company and contact, who it is for, markup, discount and tax in percent, notes and terms; the quote, the status bar total and the item list sheet follow them; saved with the project, undoable
  - markup on the subtotal, discount on that, tax on what is left, each rounded to a cent; no per-line discounts, no deposit or payment schedule, no cost versus sell report
- [~] Photo tracing (Room > Photo; see Phase 3)

## Phase 3 - Reference images
- [x] Two-point scale calibration (`calibrateScale`), used by the app: click two points on a photo, type the real distance
- [~] Reference photos (Room > Photo: Add photo, Set scale, Photo settings; `src/core/references.js`)
  - add a PNG, JPEG or WebP (shrunk to 1600 px and kept as a JPEG in the project and autosave, about 1.5 MB at most; up to 4 photos); it sits under the plan, centred on the walls, at a guessed size until its scale is set
  - Set scale: click two points, type the real distance; the photo grows about the first point; undoable; opacity, turn, move, show/hide, lock and remove in Photo settings
  - tracing is the ordinary Draw walls over the photo (no automatic tracing); the photo does not print on the sheets
  - not yet: perspective photo match, tracing doors, windows and cabinets, snapping to edges in the photo, several photos of one wall tied together, a photo on a layer in 3D
  - a photo is not measurement-grade: perspective and lens distortion are not corrected, so a wall's length from a photo is only as good as the scale and how square the picture is
- [~] Unverified-dimension flags: a wall drawn over a calibrated photo is flagged in Checks and in the properties until its measured length is typed in (or "Confirm measurement" is pressed); a door or window put on such a wall is flagged the same way until its size is typed in or confirmed (confirming the wall does not confirm its openings); saved with the project
  - not yet: flags on doors, windows and cabinet positions, a report of what is still unverified, blocking the cut list or quote while dimensions are unverified

## Phase 4 - Vendor catalogs
- [x] Package schema, importer and validator; compatibility rules; revision tracking, snapshots and update diff
- [x] Catalog features added for real data: corner and sink metadata, order codes (`codePattern`, `codeSuffix`, `heightCodes`), `mount`, `priced: false`
- [x] Sample catalog (invented test data, 10 products)
- [~] KraftMaid Specifications Guide 2022-2023 slice (`data/kraftmaid-2022-23-slice.json`, 133 products, including the tall utility stacks, pantry storage, multi storage pantry, tall pantry pull-out, walk-through pantry, vanity utility (tall) cabinets, the single-code vanity hamper, towel, wastebasket and lift door cabinets, the vanity linen cabinets (88 1/2, 48 and 52 1/2 in high), the wall top hinge and wall refrigerator top hinge cabinets (one product per height because the book's grid is irregular) and the vanity wall cabinets, wall hood boxes, plain and with cove or straight valances (real depth in the geometry, nominal depth in the order code; the valance's 5/32 in side allowance, the fillers and the component packages are not modelled)), built by `tools/extract-spec-slice.mjs` from the owner's PDF (owner states they have the right to use it)
  - included: standard base single/double door; standard wall cabinets 12-24 in; base corners (Easy Reach, lazy susan, blind with wall-space tables); wall corners (blind, angle, Easy Reach); base fillers; sink bases (standard 24 and 27 in deep, CoreGuard, clipped corners, roll-out tray, drawer, wastebasket, corner sink angle)
  - second slice (PDF pages 289-294, 313, 318, 343, 349): tall utility cabinets with shelves (54 and 66 in high; extended top and extended bottom 84 to 96 in high; 12 and 24 in deep; single door 9 to 24 in wide with R or L, double door 24 to 36 in wide), oven cabinets with 3 in stiles (single and double oven opening, 24 to 33 in wide, 84 to 96 in high, with the printed appliance cut-out sizes for the single oven), vanity base drawer cabinets and vanity sink bases (18 or 21 in deep, 31 1/2 or 34 1/2 in high)
  - these pages print every order code, so sizes come from the codes (last two digits the height, the two before the depth, the rest the width); the extractor refuses to run unless the codes form a full width-by-height grid and agree with the widths printed on the page
  - wall microwave cabinets (pages 188, 189): WMC (27 and 30 in wide, 18, 21 or 24 in deep, 36 to 45 in high) and WMCE with the printed microwave cut-out sizes; not the solid-wood-shelf versions
  - not included from those sections: the full-height-door vanity cabinet (its single and double door widths cannot be told apart from the page text), utility cabinets with roll-out trays and the stack versions, multi storage pantries, oven cabinet variants with drawers, cut-out options and the universal oven cabinet, vanity sink bases with drawers
  - the catalog now has `widthCodes` (a 31 1/2 in cabinet is ordered as 31) and an `appliance` field; vanity sink bases carry the same estimated countertop cut-out as other sink bases
  - parsed tables are checked in the tests against values read off the printed pages
  - read so far: pages for the sections above; the rest of the 480-page book is unread
- [ ] Prices: the Spec Book has none; a price book is needed
- [ ] More of the book: door styles and finishes, construction options, sink fronts, multi-storage sink bases, Sink Front Angle (SFA), tall pantries and refrigerator enclosures, vanity tall cabinets, vanity linen, lift door and mirror cabinets, multi-storage pantries (MSP), peninsula and island units, double-door wall cabinets, wall fillers, corner drawer and Smart Space units, sink blind corners (SBBC)
- [~] Catalog import, validation, export and removal (File tab; up to 8 catalogs kept in the browser, 2 MB each); there is no editor for writing a catalog by hand

## Phase 5 - Cabinets (engine, `src/cabinets/`)
- [x] Runs: placement, collisions, openings, resize, move, pack; first-fit placement; gap analysis, best-fit; BOM and quote in integer cents
- [x] Cabinets on neighbouring walls as obstacles (`crossrun.js`); cabinet overlap between runs (`planConflicts.js`)
- [~] Inside-corner conflicts (`corners.js`): the 90 degree case of `planConflicts.js`; the two are not merged
- [~] Countertops: segments, overhangs, seams, cutouts, pricing (first cut)
- [x] Room-level countertop builder (`surfaces.js`): joins tops at inside corners and matches `lcounter.js` for a plain L; see Phase 2b
- [~] L-shaped tops (`lcounter.js`): no cutouts, radiused or outside corners; still used by its own tests
- [~] Backsplash (`backsplash.js`) and surface assembly (`surfaceAssembly.js`): defaults are assumptions
- [~] Door swing (`swing.js`, `doorChecks.js`): a cabinet door that opens 90 degrees into another cabinet, on its own wall or one that meets or faces it, is a check; the selected cabinet's open doors are drawn in the plan
  - checked only where the door layout is known (vendor single door with its hand, vendor double door, shop-built one or two doors; a shop single door counts only if both hinge sides are blocked); drawers, corner and appliance cabinets are not checked; doors open 90 degrees only; no check against walls, door openings or appliances; aisle width is not checked in the app yet
- [~] Moldings, toe kicks, end panels (`trim.js`): straight runs only; no corner miters or pricing. The interface uses the room-level `roomTrim.js` instead (see Phase 2b); `trim.js` is kept with its tests
- [~] Link runs to walls and rooms (`link.js`): straight walls only; marks inside and outside corners
- [~] Elevations and schedules (`elevation.js`, `schedule.js`): widths of the floor cabinets below, widths of the wall cabinets above, heights up the right side (floor, cabinet bottoms and tops, ceiling) and the overall length; door and window sizes and sills are written inside them; no line weights (the title block is on the sheet)
- [~] Custom cabinet construction (`custom.js`, `faceframe.js`): frameless and face-frame, cut list, hardware, cost, false fronts, door mullions
  - defaults compared with published sources, not checked against any shop (see Default dimension review)
- [~] Joinery (`joinery.js`) and manufacturing output (`manufacturing.js`): joinery-adjusted cut list, opt-in fastener pricing; all dimensions are assumed defaults
- [~] Cabinet parts for 3D (`cabinetMesh.js`): share carcass dimensions and door gap with the cut list; no hinges, drawer boxes or false fronts
- [x] `custom.js` accepts the construction values `frameless` and `face-frame` only
- [x] `construct.js` (the old frameless builder) is removed; `custom.js` is the builder

## Phase 6 - Furniture
- [~] Part-based assemblies and templates (`src/furniture/furniture.js`; Items > Add furniture): a piece is a template (table, bookcase, desk, bed frame, bench) turned into parts of real sizes from its overall size, or a custom piece whose parts you add, size and place yourself (editing one part keeps all parts as they are; Back to the template undoes it). Wood or finish per piece, position and turn in the plan. Drawn in plan (footprint, front edge, name and size), in 3D (each part a box, lit and shadowed in render mode) and in the IFC file (a furnishing element of boxes, checked in ifcopenshell); saved with the project and undoable. Not done: shape editing beyond boxes (curves, tapers, mitres), joinery (mortises, dowels, dados), a library of your own saved pieces, drawers and doors, hardware, piece-to-piece snapping, material per part from the materials library
- [~] Exploded view, bill of materials and cut list for a furniture piece: board feet with 15 percent waste, sheets of plywood at 80 percent yield, identical parts merged into cut-list rows; a 3D view that pulls the parts apart from the middle of the piece. Rough woodworking checks only (a shelf sags over about 32 in at 3/4 in, a tall narrow piece must be anchored, usual heights): no joinery strength, wood movement or load rating. Not done: a cutting diagram (nesting parts on sheets), a library of saved pieces, the furniture on the printed sheets

## Phase 7 - Architecture expansion
- [~] Smart stairs (`src/arch/stairs.js`; Build > Add stairs): straight, L and U stairs from the floor-to-floor rise. Riser count from the 7 3/4 in limit, tread from the 25 in comfort rule, footprint, the floor opening needed for 6 ft 8 in headroom, stringer count and length, checks against the usual residential limits (riser, tread, width, 12 ft 3 in between landings) as defaults, not a code check. Placed by clicking the plan, rotated and sized in the properties, drawn in the plan, in a section on its own sheet and in 3D. Not done: winders, spiral and curved stairs, handrails and guards, stair cut-out drawings, a stair that joins two stories (there is no multi-story yet), headroom under a sloping ceiling
- [~] Smart roof (`src/arch/roof.js`; Build > Add roof): gable, hip, shed and flat roofs from a room's outline, with pitch, overhang, plate height and rafter spacing; the faces, ridge, hips, gable end walls, areas and squares (with waste), ridge height and every common and jack rafter with its length. Footprints that are not convex are handled by `src/arch/roofRectilinear.js` (see below). Not done: wing roofs that join, dormers, hip-and-gable and gambrel shapes, soffits and fascia, trusses, rafter sizing (only a note on long rafters), roofing material takeoff beyond squares, a roof that follows the walls when they change
- [~] Smart joists (`src/arch/joists.js`; Build > Add joists): floor or ceiling joists over a room's rectangle, the short way, at 12, 16, 19.2 or 24 in; rim joists, mid-span blocking over 8 ft, beams, a stair opening framed with double headers and trimmers, a lumber list in stock lengths with board feet, and a span check. **The span table is a placeholder** (round conservative values, editable in code), not the code's tables: sizes must be confirmed for the lumber and loads. Not done: engineered joists and hangers, ledgers, subfloor, point loads, bearing walls, non-rectangular floors
- [~] Terrain and topo grades (`src/arch/terrain.js`; Build > Import survey, Building pad): survey points from CSV (x, y, elevation; a point number column is allowed) triangulated into a surface; elevation and slope at any point, contours at an interval (every fifth heavier, labelled), a section along a line, the cut and fill in cubic yards for a level building pad, and the fall away from each pad edge against the 5% in 10 ft rule. Shown in the Site tab, in 3D and on its own sheet. Not done: importing DXF, LandXML or GeoTIFF surveys, grading tools (slopes, swales, retaining walls, driveways), property lines and setbacks, smoothed contours, compaction and swell in the volumes, soils
- [~] Design from pictures (`src/core/planTrace.js`; Room > Photo > Trace walls): finds straight horizontal and vertical wall lines in an uploaded plan picture, closes them into joined walls through the calibrated photo scale, and flags them as not measured. Tested on drawn plans with noise; works for dark lines on a light page. Not done: diagonal or curved walls, double-line walls, doors and windows, shaded rooms, photos with perspective, handwriting
- [~] Roofs over L, T, U and plus plans (`src/arch/roofRectilinear.js`, reached from Add roof when the room is not convex): the plan is covered with its largest rectangles, each gets a hip or gable roof at the same pitch, and the roof is the highest of them at every point, so valleys and cross gables appear where wings meet. Faces tile the overhang outline exactly (tested), any rotation of the house, valleys drawn dashed on the Roof tab, valley length in the sheet. Shed and flat roofs are one plane or one level. Not done: walls at angles other than 90 degrees, per-edge eave choice, per-plane pitch, dormers, skylights
- [~] Multi-story (`src/arch/levels.js`, store levels API, level chip over the plan, Build > Add level and Level settings): each level has its own walls, rooms, runs and cabinets; Add level can copy the walls of the level below; the plan shows one level with the walls below faintly and a stair as UP or DN; stairs, roofs and framing belong to a level and are lifted to its elevation in 3D and the GLB; a stair that climbs from a level takes its rise from the level stack and the floor framing above leaves its opening out; one floor plan sheet per level. Not done: basements, split levels, a floor opening cut into the level below for anything but stairs, copying cabinets between levels
- [~] Wall framing (`src/arch/wallFraming.js`; Build > Wall framing): studs at 12, 16, 19.2 or 24 in, double top plate, bottom plate cut across doors, kings, jacks, headers and cripples at every opening, rough sills, extra studs at corners and behind T-junctions; lumber list in stock lengths with board feet, wall area and 4 x 8 sheathing and drywall sheets. Plan (cut at 4 ft), 3D, GLB, Wall framing sheet. **The header table is a placeholder** and there is no load path: have headers in bearing walls sized by an engineer. Not done: shear walls, hold-downs, blocking and fire stops, engineered lumber, rake walls under gables
- [~] Foundation (`src/arch/foundation.js`; Build > Foundation): footings under the outside walls (and optionally inside walls), stem wall, slab on grade with a thickened edge, or a crawl space; concrete in cubic yards (checked by hand in the tests), gravel, trench, anchor bolts, sill plate, two continuous bars; checks for frost depth, clearance above grade and a narrow footing. Plan, 3D, Foundation sheet. **Sizes are typical, not engineered, and the frost depth is a placeholder.** Not done: basements, piers and grade beams, retaining walls, sloped sites (the foundation does not follow the terrain), drainage
- [~] Materials (`src/core/materials.js`, `app/materialTextures.js`; Presentation > Materials): 28 materials (paint, stucco, brick, siding, stone, cedar, shingles, metal, tile, flooring, concrete, lumber, ground) with colour, roughness, metal and a drawn pattern; a default for each kind of surface and a different one for a single wall, roof or stair; shown in 3D with patterns at real size, carried in the GLB as colour, roughness and metal. Nothing is applied until chosen. Not done: photo textures, per-face materials, material on cabinets and furniture, lighting, rendering
- [~] Exterior elevations and building sections (`src/arch/houseViews.js`, `app/houseSvg.js`; View > House elevation, Section; Build > Add section): see target 11 above. Sections are stored (`arch.sections`), have a name, a line position and a looking direction, are marked on the plan with arrows and a letter, and a default pair (across and along) is used on the sheets when none are set. A cut exactly along a ridge still meets both roof slopes
- [~] Door and window library (`src/core/openingLibrary.js`, `src/export/openingMesh.js`; Room > Add door, Add window; Properties > Type, Hinge, Swings): see target 12 above. Types set the size; a door's hinge and swing side are kept; the plan draws swings, sliding tracks, bifold and garage symbols and window glass lines with schedule marks; the 3D view and the GLB get frames, glass and door leaves
- [~] Decks and porches (`src/arch/decks.js`; Build > Add deck or porch): see target 13. **Spans, footings, post spacing and railing limits are placeholders**, not a code check
- [~] Gable dormers (`src/arch/dormers.js`; Build > Add dormer): a front wall standing on the roof face with a library window, the gable above it, two triangular cheeks and two roof planes meeting the main roof in valleys; areas, ridge and valley lengths; plan, 3D and elevations. The main roof's own quantities are not reduced under a dormer
- [~] DXF import (`src/core/dxf.js`; File > Drawing (DXF)): see target 14. Walls from lines and polylines (split where they meet), survey points from points and elevation polylines, by layer, with units from the file or chosen
- [~] Basements and split levels (`src/arch/levels.js`, foundation type Basement; Build > Add level > A basement or A split level): a basement is a level with poured walls (not stud framed, drawn dashed below the ground in elevations, as a hollow in the earth in sections); its foundation is footings, slab and the walls' concrete with excavation, damp-proofing and drain tile; a ceiling under 7 ft is a check. Split levels use any floor elevation. Negative lengths now parse and print. Not done: walkout or daylight basements, window wells, waterproofing and sump design, egress windows as a check
- [~] Shed and hip dormers, chimneys and skylights (`src/arch/dormers.js`, `src/arch/roofPenetrations.js`): see target 3. Chimney tops follow the 3 ft and 2 ft rule against the roof faces; skylights sit on a curb and must lie wholly on one face
- [~] Door and window casings and maker catalogs (`src/core/openingLibrary.js`, `src/core/openingCatalog.js`; File > Door and window catalog, Catalog template): see target 12. **No maker's catalog is included**: rough openings default to the unit size plus 1/2 in, which is a common rule and not any maker's figure
- [~] Sloped-site foundations and walkout basements (`src/arch/foundation.js` with a grade from the survey and pad; walls and levels as above): each piece of footing goes below the frost line under the lowest ground along it, so the stem grows where the ground falls away; a basement wall with the ground at its floor is a walkout; excavation is counted over the footprint against the ground; a door or window below the ground outside is a check that names the fix (areaway, window well). The building pad is the level of the main floor. The 3D terrain is now measured from the main floor, so the house sits on it. Footing steps follow a step height and a minimum run (placeholders); retaining walls are in the entry below. Not done: drainage design
- [~] Arched, round and bay windows (`src/core/openingShapes.js`; Room > Add window > Shaped, Bay): see target 12
- [ ] Site walls, takeoffs across all of the above

## Phase 8 - Interop
- [~] GLB writer (`gltf.js`, works in a browser) and wall, floor, ceiling and whole-project export (`src/export/`): tested; imperial projects only
  - never opened in Twinmotion; no live link
- [~] Retaining walls (`src/arch/retainingWalls.js`; Build > Add retaining wall): a line in plan with the higher ground on one side; the height is the ground on the two sides from the survey (sampled every foot), or a typed height; stem thickness, footing width (0.6 x the height, at least 16 in) with a toe, frost depth, concrete (stem and footing), drain tile, gravel and digging quantities; a check over 4 ft that says an engineer must design it; drawn in plan (footing, stem and ticks on the retained side) and in 3D. Sizes are placeholders. Not done: tiered walls, surcharge from a slope or building above, the wall in elevations and sections
- [~] Size tables (`src/arch/sizeTables.js`; Framing > Size tables): the project is in placeholder mode (the built-in round numbers, as before) or in your own: floor and ceiling joist spans at 16 in on centre and doubled-header spans, typed from the code book or an engineer's letter with a named source. The joist layouts, deck joists and wall-frame headers use them and every note and check says which table it used; a size you leave out is refused by name; a project in your mode with no source, spans or headers raises a check. The app ships no code tables and does not check that what you typed matches your species, grade or loads. Saved with the project. Not covered: footing, deck post and railing sizes and the frost depth (they are typed settings already), beam and rafter tables, load paths
- [~] IFC and DWG exchange (`src/export/ifc.js`, `src/core/ifcRead.js`; File > Model (IFC), Import > Model (IFC)): see row 14. DWG is explained, not read
- [~] Junction project export (`junctionProjectExport.js`): opt-in
- [~] Plan export (File tab): standalone SVG, PNG, and DXF (R12 ASCII, inches, layers for walls, doors, windows, cabinets, tops and trim). Sheets as PDF through the browser. DXF and IFC import and IFC export are in the entries above. Not started: DWG (closed format), CNC output

## Phase 9 - Release
- [~] Performance: `test/perf.test.js` keeps a 60-cabinet room within generous time limits for edit, undo, sheets, export, save and load. Crash recovery: checked autosave slots and atomic file writes. Not started: workers, installer, auto-update, code signing, a Windows acceptance test

## Cross-cutting
- [~] IRC 2024 code labels (`codeRefs.js`): secondary sources; must be verified against the licensed code book
- [~] Custom design elements (`customElements.js`): box shapes only; not connected to the project file or undo
- [~] Feet/inches boundary (`scale.js`): project is feet, cabinets are inches; a test scans every file under `src/cabinets`, `src/export` and `app` for hand-written conversions

## Default dimension review (2026-11-11)
Method: web search of published cabinet standards and guides, plus reading dimensions.js, faceframe.js, custom.js and cabinetMesh.js. Most sources are retailer, maker and calculator pages with no independent rating; the KCMA A161.1 standard was seen only as a search excerpt, not in full. The sources describe stock cabinets, so a custom shop may reasonably differ. No tests were run and no code was changed.

Matches published sources:
- Base cabinet 34.5 in high by 24 in deep (KCMA A161.1 excerpt, kcma.org; KraftMaid; The Spruce).
- Wall cabinet 12 in deep and 30 in high (KCMA; KraftMaid; cabinetshop.com guide). The Spruce lists wall depths of 15 to 24 in, which conflicts with KCMA and KraftMaid.
- Toe kick 4.5 in high and 3 in deep (closeoutkitchens.com, kitchencabinetkings.com); other sources say about 4 in high; the KCMA excerpt gives a minimum toe space of 3 in high by 2 in deep.
- Minimum width 9 in (closeoutkitchens.com lists base widths of 9 to 48 in in 3 in steps).
- Panel thickness 3/4 in (cutlistor.com calls 3/4 in carcasses the shop standard).
- Back thickness 1/4 in is one common practice: one shop forum thread describes 1/4 in backs in dados with 3/4 in nailers, others use 3/4 in rabbeted backs, and cutlistor.com lists 1/4 in or 1/2 in full backs. It is a choice, not a standard.
- Tall cabinet 24 in deep; 84 in is the shortest of the three common heights of 84, 90 and 96 in (tcwholesalecabinetry.com, doublebuilding.com).
- Drawer slide side clearance 1/2 in per side (zoro.com resource hub). Slide lengths of 9, 12, 15, 18 and 21 in are sold (undermount 12, 15, 18 and 21 in at bertastore.com and hingeoutlet.com; 9 in at zoro.com).
- Shaker door frame 2.25 in (a door calculator page, buildrefs.com, gives 2 to 2.5 in).
- Face-frame inset gap 1/16 in (myikeabedroom.com; toolraxy.com).
- Wall cabinet bottom at 54 in, 18 in above a 36 in counter (kitchencabinetkings.com, finaldraftcabinetry.com). The constant DEFAULT_WALL_MOUNT is in run.js as pushed in 178c1f6; run.js was not re-read.

Shop preference with no single standard:
- Face-frame overlay 1/2 in: one source lists partial overlay at 3/8 to 1/2 in and full overlay at 5/8 to 1 in (myikeabedroom.com); another gives a typical range of 1/2 to 1-1/4 in (best-calculators.com). 1/2 in is the low end.
- Stile and rail width 1.5 in: 1.5 to 2 in is common and the choice trades strength against hinge room and look (calculatorhub.com).

Differs from, or is less cautious than, a source:
- Hinge counts: custom.js gives 2 hinges up to 40 in tall, 3 up to 60 in and 4 above. One door calculator (toolraxy.com) suggests 2 up to 24 in, 3 for 24 to 36 in and 4 above 36 in, and hinge makers also size by door weight. Check against the hinge maker chart before buying from these counts.
- Shelf span warning at 36 in: for 3/4 in plywood under heavy load the sources give lower limits, about 31 in at 20 lb per foot (theplywood.com), 32 to 36 in (woodcalcs.com) and about 32 in (myikeabedroom.com). AWI allows 1/4 in of sag on adjustable shelves (awinet.org), which permits longer spans. No warning fires for shelves of 31 to 36 in.
- Drawer slide length rule: custom.js picks the longest slide not over depth minus back thickness minus 1 in. One slide chart (zoro.com) lists a minimum internal depth of slide length plus 1.5 in. Under that chart the code can choose a slide 1/2 in too long for cabinet depths in a narrow band, for example 22.25 to under 22.75 in for a 21 in slide. Manufacturers differ; check the slide maker data.

Door gap mismatch:
- In code: dimensions.js sets DOOR_GAP and EDGE_REVEAL to 1/16 in each. custom.js (frameless), cabinetMesh.js and swing.js use them. faceframe.js has its own doorGap of 1/8 in (between a pair of overlay doors over a center stile) and insetGap of 1/16 in. So the gap between neighbouring doors is 1/16 in in frameless cabinets and 1/8 in in face-frame cabinets.
- In sources: the gap between neighbouring doors is usually 1/8 in or about 3 mm (knobs.co lists 1/8 to 3/16 in; craftedcabinet.com says about 3 mm and that under about 2 mm doors look crowded and catch each other; a cabinetry forum thread says 1/16 in at ends and 1/8 in in the middle; a woodworking forum thread calls 1/16 in tight and 1/8 in the most to use). Blum CLIP top side adjustment is plus or minus 2 mm (captivatingcabinets.com), so a gap near 1.6 mm leaves little room to adjust. The 1/16 in edge reveal is supported; the 1/16 in gap between doors and drawer fronts is the tight end.
- Size of the effect: moving frameless DOOR_GAP to 1/8 in narrows a pair of doors by 1/32 in each and adds 1/16 in for every gap in a stack of fronts. custom.js rounds sizes to 1/16 in, so some cut sizes would move by 1/16 in.
- Decision (2026-11-11): keep DOOR_GAP at 1/16 in, the project owner's call made with the comparison above in view. No code or test change follows: swing-gap.test.js, falsefront-mullion.test.js and cabinetParts.test.js keep their 1/16 in expectations. The face-frame pair gap of 1/8 in in faceframe.js stays as it is, so the two construction types still differ on purpose. The source concern that 1/16 in leaves little hinge adjustment is unchanged; revisit it if doors are found to rub.

Not verified by any source found:
- Stretcher width 3 in; mullion width 3/4 in; shelf clearance and setback; hardwood waste factor of 1.25 and rough thickness of 1 in; door width warning at 24 in; front thickness 3/4 in; pull sizes; minimum opening of 2 in; sheet size of 48 by 96 in.

## Known issues
- Project coordinates are feet; cabinet items and cabinet code are inches (see Cross-cutting). Metric projects are stored in metres and the project export rejects them.
- The interface has been exercised in headless Chromium and in Electron on Linux; Windows is untested.
- Corner cabinets and the sample catalog's corner products: the corner shape is a bounding square for checks and 3D; blind-corner wall-space ranges are stored but not checked.
- Rooms and cabinet generation do not use junction polygons; nothing has been opened in Twinmotion.
- Door gap: kept at 1/16 in for frameless cabinets (face-frame pairs keep 1/8 in); sources favour 1/8 in between doors, so check for rubbing doors on a built sample.
- Hinge counts, the 36 in shelf-span warning and the drawer-slide length rule are less cautious than some sources (see Default dimension review).
- The Spec Book's `(Butt)` and ` BUTT` ordering nomenclature is encoded for the cabinets in the slice only; other families are not checked.

## History
- 2026-11-13 (plan items 1 to 3): IFC import of roofs, stair flights and axis walls (and a fix for placements with no reference direction); render mode with a sun study and saved images; furniture and custom pieces made of parts with bill of materials, cut list, exploded view, plan, 3D and IFC.
- 2026-11-13 (plan steps 1 to 3): stairs down from a deck; size tables you enter yourself; the IFC export checked with ifcopenshell and the reader taught to read its files.
- 2026-11-13 (architecture batch 7): stepped footings with a step height and minimum run; retaining walls; bow windows and pitched bay and bow roofs; IFC4 export and limited IFC import; a DWG is explained and sent to DXF; status summary added.
- 2026-11-13 (architecture batch 6): sloped-site foundations that step with the survey; walkout basements; arched, round and bay windows; the 3D terrain sits on the house; an opening too tall for its wall is refused at once; the 3D view says why it could not build.
- 2026-11-13 (architecture batch 5): basements and split levels; shed and hip dormers; chimneys and skylights; door and window casings; importable maker catalogs.
- 2026-11-13 (architecture batch 4): DXF import; decks and porches; gable dormers; stairs cut in building sections, decks and dormers in the elevations.
- 2026-11-13 (architecture batch 3): exterior elevations and building sections of the house, with stored sections and a plan marker; door and window library with 34 types, swings, schedule and 3D frames and glass.
- 2026-11-13 (architecture batch 2): the target list against Chief Architect and Plan 7; roofs over L, T, U and plus plans with valleys; levels (multi-story) with per-level rooms, plans and sheets; stairs that take their rise from the levels; wall framing; foundations; materials in 3D.
- 2026-11-10: joinery, IRC labels, GLB writer, custom elements, wall and slab meshes, project export, schema v3, cabinet export and overlap detection.
- 2026-11-11: junction solver wired in; manufacturing output; surface assembly; shared door gap and carcass dimensions; false fronts and mullions; default dimensions compared with published sources; DOOR_GAP kept at 1/16 in; `npm test` fixed for Node 22; GLB writer made browser-safe; browser interface added (PR #1).
- 2026-11-12: interface layout from the owner's references; wall drawing, cabinet dragging and square wall editing; corner cabinets, first-fit placement and fillers; Spec Book read and a slice extracted, order codes, blind-corner hand and catalog switcher (PR #2); sink bases (PR #3); countertops and backsplash (PR #4); trim: toe kick, end panels and crown (PR #5); shop-built cabinets and cut list (PR #6); cabinet designer (PR #7); odd sizes and a sink base (PR #8); mixed projects, presentation sheets, crash-safe saving and the desktop-shell files, photo tracing and unverified-wall flags (PR #9); second Spec Book slice: tall utility, oven and vanity cabinets (PR #10); ceiling and door-swing checks, quote settings, company details on the sheets, wall microwave cabinets (PR #11); mount height, aisle width and appliance size checks (this change).
- 2026-11-13: plan export (SVG, PNG, DXF); wall elevation click-to-select; drag doors and windows; shortcut list and saved layout; catalog import and export; feet/inches sweep, syntax and performance tests, `construct.js` removed; doors and windows placed over a photo flagged until measured; Spec Book wall top hinge cabinets.
- 2026-11-13 (later): Spec Book wall hood boxes (WHB) and their valances.
- 2026-11-13 (later still): install rules for wall hoods and top hinge cabinets.
- 2026-11-13 (last): dimensioned wall elevations (upper widths and a height chain).
- 2026-11-13 (desktop): Electron installed and the shell run and tested on Linux; installer settings added (unbuilt).
- 2026-11-13 (Spec Book): tall utility stacks, pantry storage, multi storage pantry, tall pantry pull-out, walk-through pantry, vanity utility and the single-code vanity cabinets.
