# Checklist

[x] done  [~] partly done  [ ] not started

Test status: a run uploaded on 2026-11-11 showed 298 passing and 0 failing (the commit was not recorded; it was probably 544dbad). Tests added after that run have never been run: manufacturing.test.js (5), joins-integration.test.js (5), run-manufacturing.test.js (3), junction-project-export.test.js (4), surface-assembly.test.js (5), dimensions.test.js (4), scale.test.js (5), scale-adoption.test.js (6, e7a6590), corners-vs-plan.test.js (4, aad3832), swing-gap.test.js (3) and fasteners.test.js (5, c9c2a0c), shared-dimensions.test.js (4, 6ed9eff), falsefront-mullion.test.js (8, 3d7fdf3), plus two changed expectations in cabinetParts.test.js (a706f71) and the edits to link.js (f13d329), run.js, countertops.js, lcounter.js, backsplash.js, schedule.js, planConflicts.js, cabinetMesh.js, projectExport.js, junctionProjectExport.js (e7a6590), custom.js, faceframe.js and dimensions.js (3d7fdf3). Run `npm test` on the latest main before relying on any [x] below.

Last reviewed against commits through 3d7fdf3 (2026-11-11 18:04 UTC). The review read the file lists of the five newest commits, the patch of aad3832 and the new test files; the source changes inside the other commits were not read in full.

## Phase 0 - Foundation
- [ ] Confirm vendor targets; v1 = shop drawings/cut lists or design + quotes
- [ ] TypeScript config, lint
- [~] CI: .github/workflows/test.yml runs `npm test` on push and pull requests (Node 20); Actions results have not been read back by the assistant
- [ ] Electron shell launches on Windows with React UI
- [ ] Three.js viewport renders a test scene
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

## Phase 3 - Reference images
- [~] Two-point scale calibration (math only)
- [ ] Image reference layers, trace tools, perspective photo match, multi-photo
- [ ] Unverified-dimension flags

## Phase 4 - Vendor catalogs
- [x] Package schema, importer/validator
- [x] Compatibility rules
- [x] Revision tracking, snapshots, update diff
- [x] Sample catalog (invented test data)
- [ ] Catalog authoring tool and browser (need UI)
- [ ] Vendor data feasibility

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
- [~] Custom cabinet construction: frameless and face-frame (overlay and inset) build parts, cut list, hardware and cost (src/cabinets/custom.js, faceframe.js); face-frame integration passed in the 2026-11-11 run; hardwood priced by board foot; false fronts (frameless and face-frame, no slides, one pull each) and door mullions (hardwood bars sized from the door minus its frame, vertical and horizontal counts) were added in 3d7fdf3 with 8 tests, unrun; assumed defaults unverified against real shops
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
- [~] glTF/GLB writer (src/export/gltf.js): inches to meters, Y up, node names, colors and metadata, translucent materials; header, alignment, scaling and winding tested; not opened in Twinmotion; no live link to Twinmotion
- [~] Wall, floor and ceiling meshes (src/export/wallMesh.js, slabMesh.js): closed meshes with openings cut out and floors with island holes; volumes and shared edges tested; corners use a two-wall extension rule
- [~] Whole-project GLB export (src/export/projectExport.js): walls with openings found through wallId, floors, optional ceilings, cabinets from runs (options.runs or project.runs), IRC labels in node data; warns or errors on cabinet overlaps between runs; imperial projects only; not opened in Twinmotion
- [~] Junction project export (src/export/junctionProjectExport.js, c9718b0): opt-in exportJunctionProjectGlb; wall cells with internal contact faces, not unioned into one solid; 4 tests, unrun; not opened in Twinmotion

## Phase 9 - Release
- [ ] Performance, workers, crash recovery, installer, end-to-end acceptance test

## Cross-cutting
- [~] IRC 2024 code labels (src/core/codeRefs.js): section numbers and short titles for windows, doors and countertops; egress window and door checks; each reference carries a source status; glazing numbering is flagged as conflicting; labels are attached to project export nodes, and walls, floors, ceilings and cabinets are reported as unlabeled because they have no references yet; secondary-source values must be verified against the licensed code book
- [~] Custom design elements (src/core/customElements.js): named box-shaped types with bounded parameters, placement, rotation, code references and GLB export; no non-box shapes, no cut lists, not connected to the project file or undo/redo
- [~] Feet/inches boundary (src/core/scale.js): conversion helpers for lengths, areas and openings; e7a6590 edited backsplash, countertops, lcounter, planConflicts, run, schedule, cabinetMesh, projectExport and junctionProjectExport to use scale.js (its message says these were the remaining conversions); scale-adoption.test.js (6 tests, unrun) scans a list of 15 files for hand-written multiply or divide by 12 or 144: those nine plus link, elevation, surfaceAssembly, trim, swing and corners; files outside that list are not scanned

## Repo notes
- 2026-11-10: faceframe.js and its test were overwritten by mistake (05720cd) and restored (9052f8d). A duplicate construction.js and its test were added (edfefae) and removed (cd5c051, bbd3bf9).
- 2026-11-10: added joinery.js (7644241), then codeRefs.js, gltf.js and customElements.js (b4161bf).
- 2026-11-10: wall and slab meshes (f842564), project export (c99aac9), wallId and schema v3 (2eb9ed5), test workflow (265831c), cabinet export (d131d90), cabinet parts (4e759fb).
- 2026-11-10: cabinet overlap detection (planConflicts.js) wired into project export (8301ba3).
- 2026-11-11: all work is on main; there are no open feature branches or pull requests.
- 2026-11-11: junction solver wired into joins (544dbad); manufacturing.js and tests (b6891eb); run manufacturing (0147519); junction project export (c9718b0); surface assembly (aadc07d); one test dimension restored to 12 in (4defef5); shared DOOR_GAP (a706f71); checklist update (77b6208); shared feet/inches helpers in src/core/scale.js, used by link.js (f13d329).
- 2026-11-11 (later): remaining conversions moved onto scale.js (e7a6590); corners.js and construct.js roles documented and corners-vs-plan test added (aad3832); swing.js on the shared door gap and opt-in fastener pricing (c9c2a0c); shared carcass dimensions (6ed9eff); false fronts and door mullions (3d7fdf3); checklist brought up to date (728a923).

## Known issues
- Project coordinates are feet; cabinet items and cabinet code are inches. Conversion goes through src/core/scale.js in the 15 files that scale-adoption.test.js scans; files outside that list have not been checked for hand-written 12s. Metric projects are stored in metres and the project export rejects them.
- Tests written after the 2026-11-11 run (listed under Test status) have not been run.
- corners.js and planConflicts.js overlap in purpose by design (corners.js is the 90 degree case); they agree on the tested layouts but are not merged.
- custom.js and cabinetMesh.js now share the carcass dimensions and door gap in dimensions.js; other construction dimensions have not been compared, and the 3D parts do not model false fronts or mullions.
- construct.js still exists beside custom.js and disagrees with it on several defaults; it is kept only for its test.
- Rooms and cabinet generation do not use junction polygons; metric export is not handled; nothing has been opened in Twinmotion.
