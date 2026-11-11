# Checklist

[x] done  [~] partly done  [ ] not started

Test status: modules were tested one at a time, in a workspace, often against trimmed copies of neighbouring files. A GitHub Actions workflow now runs `npm test`, but no result has been read back. Run `npm test` before relying on any [x] below.

## Phase 0 - Foundation
- [ ] Confirm vendor targets; v1 = shop drawings/cut lists or design + quotes
- [ ] TypeScript config, lint
- [~] CI: .github/workflows/test.yml runs `npm test` on push and pull requests (Node 20); added 2026-11-10; first run result not seen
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
- [~] T-junction and 3+ wall joins: solver and tests exist (src/core/junctions.js); not yet used by joins.js, rooms or any viewport output; not checked against real project wall data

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
- [~] Inside-corner conflicts between two runs (first cut)
- [~] Cabinet overlap detection between runs in plan view (src/cabinets/planConflicts.js, commit 8301ba3): finds cabinets from different runs that occupy the same plan area; project export warns or errors on overlaps; added 2026-11-10; written after the last test results were seen, so not yet confirmed by a CI run; corner cabinets and runs at non-right angles not checked
- [~] Countertops: segments, overhangs, seams, cutouts, pricing (first cut)
- [~] L-shaped tops at inside corners (src/cabinets/lcounter.js): outline, miter/butt seams, area, edges, pricing; no cutouts, radiused corners or outside corners; not wired into buildCountertops
- [~] Backsplash geometry (src/cabinets/backsplash.js): short/full zones with window and outlet holes, tile count; not wired to countertops or L-tops; defaults are assumptions
- [~] Door swing clearance (src/cabinets/swing.js): 90 degree swings vs same run, perpendicular run and facing run, aisle check; door layouts inferred unless supplied; no appliances or pulls
- [~] Moldings, toe kicks, end panels: straight-run lengths and parts only (src/cabinets/trim.js); no corner miters, no pricing; defaults are assumptions
- [~] Link runs to walls/rooms (src/cabinets/link.js): runs, openings and corner flags built from a room; matches openings by wallId; nearest-run lookup; run-to-trim conversion; straight walls only; placeCabinet in run.js still takes openings by hand; tested on a sample rectangular room and one T-junction piece count
- [~] Elevations and schedules (src/cabinets/elevation.js, schedule.js): run elevation data and SVG, cabinet and opening schedules with CSV; layout drawing only, no title block or line weights; built against assumed run data shapes
- [~] Custom cabinet construction: frameless and face-frame (overlay and inset) build parts, cut list, hardware and cost (src/cabinets/custom.js, faceframe.js); custom.js use of faceframe.js checked by reading the code on 2026-11-10, not by running it; hardwood priced by board foot; mullions and false fronts missing; joinery is a separate module and is not wired in; assumed defaults unverified against real shops
- [~] Joinery detail (src/cabinets/joinery.js): dados, back rabbets, shelf-pin holes (32 mm), pocket holes, drawer-box rabbets and grooves, fastener counts, adjusted panel sizes; checked by hand against real buildCabinet output for five cabinet types on 2026-11-10; custom.js cut list does not use the adjusted sizes yet; all dimensions are assumed defaults
- [~] Cabinet parts for 3D (src/export/cabinetMesh.js): carcass panels, shelves, toe kick, doors (slab, shaker, glass), drawer fronts, bar pulls; door and frame sizes follow custom.js for base and wall units but are defined separately, so the two can drift; door count defaults to 1 up to 24 in wide and 2 above unless item.fronts is set; no hinges, drawer boxes or corner cabinets; all dimensions are assumed defaults

## Phase 6 - Furniture
- [ ] Part-based assemblies, templates, shape editing
- [ ] Exploded views, BOM, cut lists, library

## Phase 7 - Architecture expansion
- [ ] Multi-story, roofs, stairs, foundations, terrain, sheets, takeoffs

## Phase 8 - Interop
- [ ] PDF/image, DXF/DWG study, IFC study, CNC (separate)
- [~] glTF/GLB writer (src/export/gltf.js): inches to meters, Y up, node names, colors and metadata, translucent materials; header, alignment, scaling and winding tested; not opened in Twinmotion; no live link to Twinmotion
- [~] Wall, floor and ceiling meshes (src/export/wallMesh.js, slabMesh.js): closed meshes with openings cut out and floors with island holes; volumes and shared edges tested; corners use a two-wall extension rule, not the junction solver
- [~] Whole-project GLB export (src/export/projectExport.js): walls with openings found through wallId, floors, optional ceilings, cabinets from runs (options.runs or project.runs), IRC labels in node data; warns or errors on cabinet overlaps between runs; imperial projects only; not opened in Twinmotion

## Phase 9 - Release
- [ ] Performance, workers, crash recovery, installer, end-to-end acceptance test

## Cross-cutting
- [~] IRC 2024 code labels (src/core/codeRefs.js): section numbers and short titles for windows, doors and countertops; egress window and door checks; each reference carries a source status; glazing numbering is flagged as conflicting; labels are attached to project export nodes, and walls, floors, ceilings and cabinets are reported as unlabeled because they have no references yet; secondary-source values must be verified against the licensed code book
- [~] Custom design elements (src/core/customElements.js): named box-shaped types with bounded parameters, placement, rotation, code references and GLB export; no non-box shapes, no cut lists, not connected to the project file or undo/redo

## Repo notes
- 2026-11-10: faceframe.js and its test were overwritten by mistake (05720cd) and restored (9052f8d). A duplicate construction.js and its test were added (edfefae) and removed (cd5c051, bbd3bf9).
- 2026-11-10: added joinery.js (7644241), then codeRefs.js, gltf.js and customElements.js (b4161bf). Their tests passed in a workspace, not from a clean checkout.
- 2026-11-10: wall and slab meshes (f842564), project export (c99aac9), wallId and schema v3 (2eb9ed5), test workflow (265831c), cabinet export (d131d90), cabinet parts (4e759fb).
- 2026-11-10: cabinet overlap detection (planConflicts.js) wired into project export (8301ba3).
- 2026-11-11: all work is on main; there are no open feature branches or pull requests to merge. src/cabinets/construct.js is a separate file from the removed construction.js; its role has not been reviewed.

## Known issues
- Project coordinates are feet; cabinet items and cabinet code are inches. The project export converts walls and slabs and takes cabinets as inches.
- The schema v3 change was checked against core.test.js; other test files were read, not run.
- Many tests were run against trimmed copies of the files they import, not a clean checkout.
- Overlap detection (planConflicts.js) reports conflicts between runs in the export, but corners.js and planConflicts.js overlap in purpose; they have not been merged or compared.
