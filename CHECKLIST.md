# Checklist

[x] done  [~] partly done  [ ] not started

Test status (2026-11-11, Node 22): `npm test` runs every test file and shows 476 passing, 0 failing. That includes all the tests listed in earlier versions of this file as "never run". Earlier the script `node --test test/` failed outright on Node 22 (it treated the folder as a module); the script is now `node --test`, and CI runs Node 20 and 22. Node 20 was not available in the session where this was checked, so the 20 leg is unconfirmed until Actions runs. A browser check (e2e/smoke.cjs, 75 checks) passes against headless Chromium.

## Phase 0 - Foundation
- [ ] Confirm vendor targets; v1 = shop drawings/cut lists or design + quotes
- [ ] TypeScript config, lint
- [~] CI: .github/workflows/test.yml runs `npm test` on push and pull requests (Node 20); Actions results have not been read back by the assistant
- [ ] Electron shell launches on Windows with React UI (the interface in app/ runs in a browser; see Phase 2b)
- [x] Three.js viewport renders the project (app/viewport3d.js, three 0.170.0): walls, floors and cabinets from the same meshes the GLB export uses; checked in headless Chromium with a software renderer only; picking and materials not done
- [x] Repo created
- [x] Versioned project file format with migrations
- [x] Automated test harness (node --test)

## Phase 1 - Editor core
- [x] Core data model, commands with undo/redo
- [x] Snapping, alignment, typed-dimension math (click-select needs viewport)
- [x] Units: feet/inches and metric
- [x] Save/reopen without data loss (autosave timer not built)
- [x] Two-wall mitre corner joins
- [x] Opening data model: openings carry wallId and sill; project schema v3 with migration from v2 (project.js, commands.js); addOpening checks that the opening fits along the wall, not overlaps or header height
- [~] T-junction and 3+ wall joins: solver (src/core/junctions.js) is wired into findJoints() and buildWallJoins() (544dbad), keeping the old two-wall record shape; the integration tests are unrun; rooms and cabinet generation do not use junction polygons; not checked against real project wall data

## Phase 2 - Plan and 3D views
- [x] Room detection from wall loops (islands, gap welding)
- [x] Floor and ceiling data from rooms
- [x] Door/window cut-out geometry
- [ ] 2D plan editor synced with 3D (needs viewport)
- [ ] Properties panel and object browser
- [ ] Dimensioned plan PDF export

## Phase 2b - Application interface (app/, browser-based, added 2026-11-11)
- [~] Interface layout (app/index.html, styles.css, ribbon.js, main.js): ribbon with six tabs (File, Home, Room, Items, Presentation, View), standard and simplified ribbon modes, quick-access toolbar, left panel with Catalog and Browser (tree) tabs, work area with one or two views (floor plan, wall elevation, 3D), plan view tabs (All, No dimensions, Cabinets, Architecture), plan navigation (zoom, fit, grid), right-click context menu, properties panel, item list, checks list, history timeline, status bar. Tab and group names are this project's own. Ideas were taken from two owner-supplied references (a screenshot of an older 20-20 Design and the Autodesk Fusion 360 getting-started handout): see docs/UI-SPEC.md for what was taken and what was not. The Cyncly Quick Start guide and Fusion support site could not be read
- [x] Application state (app/store.js): new room, linked wall resize, openings, place/move/resize/remove cabinets, pack, undo/redo, save/load with validation, GLB export; every edit is validated on a copy before it replaces the document; labelled history with jump-to-step (14 tests)
- [x] Floor plan renderer (app/planView.js): walls, openings, cabinets (wall-hung dashed), room area, wall dimensions, selection, fit to pane, grid, view filters, zoom, centring, pointer-to-world transform (10 tests)
- [x] Catalog panel: grouped list, search by code or name, configurator with live price and rule messages, drag onto the plan (app/catalogUi.js, 5 tests)
- [~] Save/open to a .design.json file and browser autosave; no recent-files list, no crash-safe temp-file save (needs Electron)
- [~] Elevation view of one wall (reuses elevation.js); cabinets are not clickable there and cannot be dragged
- [~] Draw walls by pointing and typing (app/wallTool.js, store.addWalls): click points or type a length and press Enter along the pointer direction; 45 degree ortho lock (Shift for free angle), 1 inch grid, snaps to existing wall ends and midpoints so loops close exactly; Backspace takes back a point, Enter or right-click finishes, Esc cancels; a chain is one history step; straight walls only, all with the default thickness (4.5 in) and height (8 ft); no angle entry, no arcs
- [~] Drag cabinets in the plan (app/dragMove.js, store.moveTo): along the wall or onto another wall, snapping to wall ends and to neighbour and opening edges, red ghost and a reason when the drop is not allowed; one history step; the moved cabinet gets a new id; no door-swing check while dragging, no automatic fillers, no corner-cabinet handling, no snapping to other runs
- [~] Wall editing: length keeps corners square by default (a perpendicular neighbour slides, the wall joined at its far end follows) with an option to move only the shared corner; Move wall slides a wall toward or away from its room; both refuse changes that would strand a cabinet or opening; only rectangle-style corners are handled (walls that meet at other angles just move their end); T-junctions and partitions do not follow
- [~] Corner cabinets, real catalog (see Vendor data feasibility): blind corners take their hand from the corner they go in (R at the start of a wall, L at the end, seen from inside the room facing the wall; checked against the book's "Blind Right Shown" drawing), a given hand that faces away is refused, and a blind corner dragged to the wrong end raises a check; order codes (B24 R, BBC48 L, WBC2724 R) show in the plan, lists and quote; the book's height code 24 is a 23 1/2 in high cabinet and is stored as such. The 3 in filler shipped with each blind corner is counted inside the width (code number = wall space A = cabinet + filler), not modelled as a separate piece; the wall-space and exposed-front ranges are stored in the catalog but not checked; asymmetrical Easy Reach leg direction is not mirrored by hand
- [~] Corner cabinets (src/cabinets/crossrun.js, store.placeCorner/placeFlush, catalog `corner` metadata): the catalog can mark a product as a blind, lazy susan or diagonal corner cabinet (lazy susan and diagonal must be square); runs know which wall ends are inside or outside corners (run.link.startKind/endKind); a corner cabinet goes into an inside corner and is refused at an outside or straight end or where something already stands; cabinets on a neighbouring wall are treated as obstacles, so default placement (now first fit), flush placement, catalog drop and dragging all stop at a corner cabinet, and gap analysis counts the space a corner cabinet fills; plan drawing shows the diagonal front, a lazy susan circle and the blind line; the corner shape is only the bounding square for checks and the 3D export, so the diagonal front is not modelled in 3D, and blind-panel and lazy susan hardware are not priced or cut; the sample corner products are invented
- [~] Fillers (store.addFillers): fills each 3/4 in to 3 in gap along a wall (floor row and wall row) with a catalog filler matching the neighbouring cabinet's height, depth and finish; counts the space a corner cabinet on the next wall fills; a gap with no cabinet beside it, or no catalog filler that fits, is skipped and reported; no automatic filler when a cabinet is placed or moved
- [ ] Door-swing check against corner cabinets and between runs while dragging (swing.js exists, same-wall only); countertops, trim and surface assembly in the UI; custom cabinet designer; photo tracing; presentation sheets; PDF export; docking and a saved layout; keyboard shortcut list; localization

## Phase 3 - Reference images
- [~] Two-point scale calibration (math only)
- [ ] Image reference layers, trace tools, perspective photo match, multi-photo
- [ ] Unverified-dimension flags

## Phase 4 - Vendor catalogs
- [x] Package schema, importer/validator
- [x] Compatibility rules
- [x] Revision tracking, snapshots, update diff
- [x] Sample catalog (invented test data; 10 products including blind, lazy susan and diagonal corner cabinets and base and wall fillers)
- [ ] Catalog authoring tool and browser (need UI)
- [~] Vendor data feasibility: the owner supplied their copy of the KraftMaid Specifications Guide 2022-2023 (480 pages, no prices) and stated on 2026-11-12 that they have the right to use it. A slice is extracted by tools/extract-spec-slice.mjs (needs the PDF and poppler's pdftotext) into data/kraftmaid-2022-23-slice.json: 32 products (standard base single and double door, standard wall cabinets 12-24 in, base corners EZR33/36/3633/3336, LS36, LSA36, blind corners BBC and BBCU with their wall-space tables, wall corners WBC24-48, WA21/24/27, WEZR21/24, base fillers BF3/BF6/BF3X3). Not included: prices, door styles and finishes, construction options, sink and appliance cabinets, peninsula and island units, tall and vanity cabinets, double-door wall cabinets, wall fillers, corner drawer and Smart Space units, SBBC sink blind corners. Tables were parsed from the PDF text and checked against the page images for the blind-corner tables, wall corner table and the pages for the Easy Reach, lazy susan, wall angle and standard base and wall cabinets; the rest of the book is unread. The app can load it (catalog drop-down); it shows an item list with no prices

## Phase 5 - Cabinets
- [x] Cabinet runs: placement, collisions, openings, resize, move, pack
- [x] Gap analysis, filler logic, best-fit suggestions
- [x] BOM and quote in integer cents
- [~] Inside-corner conflicts between two runs (src/cabinets/corners.js): the 90 degree special case of planConflicts.js (aad3832 documents this); corners-vs-plan.test.js compares the two on 300 random inside corners and checks that cornerStartOffset leaves no conflict (tests unrun); cornerStartOffset has no equivalent in planConflicts.js; the two files are not merged
- [~] Cabinet overlap detection between runs in plan view (src/cabinets/planConflicts.js): finds cabinets from different runs that occupy the same plan area; project export warns or errors on overlaps; the 2026-11-11 test run passed its tests, including non-right-angle layouts and 300 random layouts; corner cabinets not checked
- [~] Countertops: segments, overhangs, seams, cutouts, pricing (first cut)
- [~] L-shaped tops at inside corners (src/cabinets/lcounter.js): outline, miter/butt seams, area, edges, pricing; no cutouts, radiused corners or outside corners; not wired into buildCountertops, but surfaceAssembly.js uses it
- [~] Backsplash geometry (src/cabinets/backsplash.js): short/full zones with window and outlet holes, tile count; defaults are assumptions; surfaceAssembly.js uses it
- [~] Surface assembly (src/cabinets/surfaceAssembly.js, aadc07d): straight tops, L-corners and backsplash combined; totals are null if any problem is reported; corner pairs need a local-origin frame; L-corner cutouts are rejected; tests unrun
- [~] Door swing clearance (src/cabinets/swing.js): 90 degree swings vs same run, perpendicular run and facing run, aisle check; door layouts inferred unless supplied; no appliances or pulls; leaf radius now uses the shared DOOR_GAP, and swing-gap.test.js checks that it equals the 3D door width for 18, 24, 30 and 36 in cabinets (c9c2a0c, tests unrun)
- [~] Moldings, toe kicks, end panels: straight-run lengths and parts only (src/cabinets/trim.js); no corner miters, no pricing; defaults are assumptions
- [~] Link runs to walls/rooms (src/cabinets/link.js): runs, openings and corner flags built from a room; matches openings by wallId; nearest-run lookup; run-to-trim conversion; feet/inches conversion goes through src/core/scale.js; straight walls only; placeCabinet in run.js still takes openings by hand
- [~] Elevations and schedules (src/cabinets/elevation.js, schedule.js): run elevation data and SVG, cabinet and opening schedules with CSV; layout drawing only, no title block or line weights; built against assumed run data shapes
- [~] Custom cabinet construction: frameless and face-frame (overlay and inset) build parts, cut list, hardware and cost (src/cabinets/custom.js, faceframe.js); face-frame integration passed in the 2026-11-11 run; hardwood priced by board foot; false fronts (frameless and face-frame, no slides, one pull each) and door mullions (hardwood bars sized from the door minus its frame, vertical and horizontal counts) were added in 3d7fdf3 with 8 tests, unrun; defaults were compared with published sources on 2026-11-11 (see Default dimension review) and are not checked against any specific shop
- [x] Face-frame construction value: custom.js accepts construction values frameless and face-frame only and throws Unknown construction for any other spelling (faceframe and faceFrame included); joinery.js checks the same face-frame string; faceframe.js is only the module name (buildFaceFrame). Confirmed by reading custom.js, joinery.js, manufacturing.js and runManufacturing.js on 2026-11-11, not by running tests; faceframe.js and cabinetMesh.js were not read.
- [~] Superseded: src/cabinets/construct.js is the old frameless builder. Its header (aad3832) says it is superseded by custom.js, is kept only because test/construct.test.js covers it, and differs from custom.js (door gap 1/8 in, different bottom and back panel sizes, 49 x 97 sheet, no face-frame, no joinery). Do not use it for new work.
- [~] Joinery detail (src/cabinets/joinery.js): dados, back rabbets, shelf-pin holes (32 mm), pocket holes, drawer-box rabbets and grooves, fastener counts, adjusted panel sizes; all dimensions are assumed defaults; buildCabinet itself still outputs unadjusted sizes
- [~] Manufacturing output (src/cabinets/manufacturing.js, b6891eb; buildRunManufacturing in 0147519): joinery-adjusted cut list for one cabinet or a whole run; opt-in fastener pricing (c9c2a0c): buildManufacturing prices fastener counts only when fastenerPrices is supplied, throws on a missing or invalid price for a counted fastener, adds fastenerCost to totalCents, and does not price face-frame stretcher pocket screws twice (it warns instead); fasteners.test.js has 5 tests, unrun; fastener prices are caller-supplied, with no default values
- [~] Cabinet parts for 3D (src/export/cabinetMesh.js): carcass panels, shelves, toe kick, doors (slab, shaker, glass), drawer fronts, bar pulls; the cut list and the 3D parts now share the carcass dimensions in src/cabinets/dimensions.js (panel 3/4 in, back 1/4 in, toe kick 4.5 in, stretcher 3 in, front thickness 3/4 in) and the door gap and edge reveal of 1/16 in (6ed9eff, a706f71); shared-dimensions.test.js checks the defaults and that side, back, toe kick and stretcher sizes agree, and that the 3D carcass stops one front thickness short of the item depth; override keys still differ (doorGap in custom.js, gap in cabinetMesh.js); face-frame doors are not covered; door count defaults to 1 up to 24 in wide and 2 above unless item.fronts is set; no hinges, drawer boxes or corner cabinets; no false fronts or mullions in the 3D parts; all dimensions are assumed defaults

## Phase 6 - Furniture
- [ ] Part-based assemblies, templates, shape editing
- [ ] Exploded views, BOM, cut lists, library

## Phase 7 - Architecture expansion
- [ ] Multi-story, roofs, stairs, foundations, terrain, sheets, takeoffs

## Phase 8 - Interop
- [ ] PDF/image, DXF/DWG study, IFC study, CNC (separate)
- [~] glTF/GLB writer (src/export/gltf.js; no longer needs Node's Buffer, returns a Buffer in Node and a Uint8Array elsewhere): inches to meters, Y up, node names, colors and metadata, translucent materials; header, alignment, scaling and winding tested; not opened in Twinmotion; no live link to Twinmotion
- [~] Wall, floor and ceiling meshes (src/export/wallMesh.js, slabMesh.js): closed meshes with openings cut out and floors with island holes; volumes and shared edges tested; corners use a two-wall extension rule
- [~] Whole-project GLB export (src/export/projectExport.js): walls with openings found through wallId, floors, optional ceilings, cabinets from runs (options.runs or project.runs), IRC labels in node data; warns or errors on cabinet overlaps between runs; imperial projects only; not opened in Twinmotion
- [~] Junction project export (src/export/junctionProjectExport.js, c9718b0): opt-in exportJunctionProjectGlb; wall cells with internal contact faces, not unioned into one solid; 4 tests, unrun; not opened in Twinmotion

## Phase 9 - Release
- [ ] Performance, workers, crash recovery, installer, end-to-end acceptance test

## Cross-cutting
- [~] IRC 2024 code labels (src/core/codeRefs.js): section numbers and short titles for windows, doors and countertops; egress window and door checks; each reference carries a source status; glazing numbering is flagged as conflicting; labels are attached to project export nodes, and walls, floors, ceilings and cabinets are reported as unlabeled because they have no references yet; secondary-source values must be verified against the licensed code book
- [~] Custom design elements (src/core/customElements.js): named box-shaped types with bounded parameters, placement, rotation, code references and GLB export; no non-box shapes, no cut lists, not connected to the project file or undo/redo
- [~] Feet/inches boundary (src/core/scale.js): conversion helpers for lengths, areas and openings; e7a6590 edited backsplash, countertops, lcounter, planConflicts, run, schedule, cabinetMesh, projectExport and junctionProjectExport to use scale.js (its message says these were the remaining conversions); scale-adoption.test.js (6 tests, unrun) scans a list of 15 files for hand-written multiply or divide by 12 or 144: those nine plus link, elevation, surfaceAssembly, trim, swing and corners; files outside that list are not scanned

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

## Repo notes
- 2026-11-10: faceframe.js and its test were overwritten by mistake (05720cd) and restored (9052f8d). A duplicate construction.js and its test were added (edfefae) and removed (cd5c051, bbd3bf9).
- 2026-11-10: added joinery.js (7644241), then codeRefs.js, gltf.js and customElements.js (b4161bf).
- 2026-11-10: wall and slab meshes (f842564), project export (c99aac9), wallId and schema v3 (2eb9ed5), test workflow (265831c), cabinet export (d131d90), cabinet parts (4e759fb).
- 2026-11-10: cabinet overlap detection (planConflicts.js) wired into project export (8301ba3).
- 2026-11-11: all work is on main; there are no open feature branches or pull requests.
- 2026-11-11: junction solver wired into joins (544dbad); manufacturing.js and tests (b6891eb); run manufacturing (0147519); junction project export (c9718b0); surface assembly (aadc07d); one test dimension restored to 12 in (4defef5); shared DOOR_GAP (a706f71); checklist update (77b6208); shared feet/inches helpers in src/core/scale.js, used by link.js (f13d329).
- 2026-11-11 (later): remaining conversions moved onto scale.js (e7a6590); corners.js and construct.js roles documented and corners-vs-plan test added (aad3832); swing.js on the shared door gap and opt-in fastener pricing (c9c2a0c); shared carcass dimensions (6ed9eff); false fronts and door mullions (3d7fdf3); checklist brought up to date (728a923) and face-frame value confirmed (a1cf792).
- 2026-11-11 (review): default dimensions compared with published sources (a7c2ed9); findings are in the Default dimension review section; no code was changed.
- 2026-11-11 (decision): DOOR_GAP kept at 1/16 in.

## Known issues
- Project coordinates are feet; cabinet items and cabinet code are inches. Conversion goes through src/core/scale.js in the 15 files that scale-adoption.test.js scans; files outside that list have not been checked for hand-written 12s. Metric projects are stored in metres and the project export rejects them.
- Interface (app/): wall editing moves the far end and the walls joined there, so lengthening one wall of a rectangle skews the room instead of keeping it square; GLB export now works without Node's Buffer (browser); the interface has only been exercised in headless Chromium, not in Electron or on Windows.
- corners.js and planConflicts.js overlap in purpose by design (corners.js is the 90 degree case); they agree on the tested layouts but are not merged.
- custom.js and cabinetMesh.js now share the carcass dimensions and door gap in dimensions.js; other construction dimensions have not been compared, and the 3D parts do not model false fronts or mullions.
- construct.js still exists beside custom.js and disagrees with it on several defaults; it is kept only for its test.
- Rooms and cabinet generation do not use junction polygons; metric export is not handled; nothing has been opened in Twinmotion.
- Door gap: decided to keep 1/16 in for frameless cabinets; face-frame pairs keep 1/8 in. Sources favor 1/8 in between doors, so check for rubbing doors on a built sample. See Default dimension review.
- Hinge counts, the 36 in shelf span warning and the drawer slide length rule are less cautious than some sources; see Default dimension review.
- 2026-11-11 (session): npm test script fixed for Node 22; dead `?.width - 1 ?? boxW` fallback in custom.js fixed; gltf.js made browser-safe; browser interface added in app/ with tests; CI matrix Node 20 and 22; README rewritten.
- 2026-11-12 (session): layout pass from the owner's references: labelled history timeline, browser tree, context menu, plan view tabs, grid and zoom; docs/UI-SPEC.md added; two click bugs fixed (dimension labels and wall cabinets intercepting clicks).
- 2026-11-12 (session, later): wall drawing, cabinet dragging, square wall resize and Move wall added (app/wallTool.js, dragMove.js, store.js); empty sheet now has a real coordinate system; 33 new unit tests and 19 new browser checks.
- 2026-11-12 (session, later): corner cabinets, cross-wall obstacles, first-fit placement and fillers added; sample catalog extended; 29 new unit tests and 8 new browser checks. The owner's real Spec Book (a manufacturer catalog PDF on their desktop) has not been read yet: it could not be reached from the cloud session.
- 2026-11-12 (session, later): Spec Book (KraftMaid 2022-2023) read; extractor, catalog slice, order codes, height codes, blind-corner hand, catalog switcher and no-price display added; 25 new unit tests and 12 new browser checks.
