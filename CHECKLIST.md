# Checklist

[x] done  [~] partly done  [ ] not started

Test status: modules were tested one at a time in earlier sessions. No full-suite run from a clean checkout is recorded. Run `npm test` before relying on any [x] below.

## Phase 0 - Foundation
- [ ] Confirm vendor targets; v1 = shop drawings/cut lists or design + quotes
- [ ] TypeScript config, lint, CI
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
- [~] Countertops: segments, overhangs, seams, cutouts, pricing (first cut)
- [~] L-shaped tops at inside corners (src/cabinets/lcounter.js): outline, miter/butt seams, area, edges, pricing; no cutouts, radiused corners or outside corners; not wired into buildCountertops
- [~] Backsplash geometry (src/cabinets/backsplash.js): short/full zones with window and outlet holes, tile count; not wired to countertops or L-tops; defaults are assumptions
- [~] Door swing clearance (src/cabinets/swing.js): 90 degree swings vs same run, perpendicular run and facing run, aisle check; door layouts inferred unless supplied; no appliances or pulls
- [~] Moldings, toe kicks, end panels: straight-run lengths and parts only (src/cabinets/trim.js); no corner miters, no pricing; defaults are assumptions
- [~] Link runs to walls/rooms (src/cabinets/link.js): runs, openings and corner flags built from a room; nearest-run lookup; run-to-trim conversion; straight walls only; placeCabinet in run.js still takes openings by hand; tested on a sample rectangular room and one T-junction piece count
- [~] Elevations and schedules (src/cabinets/elevation.js, schedule.js): run elevation data and SVG, cabinet and opening schedules with CSV; layout drawing only, no title block or line weights; built against assumed run data shapes
- [~] Custom cabinet construction: frameless and face-frame (overlay and inset) build parts, cut list, hardware and cost (src/cabinets/custom.js, faceframe.js); custom.js use of faceframe.js checked by reading the code on 2026-11-10, not by running it; hardwood priced by board foot; mullions and false fronts missing; joinery is a separate module and is not wired in; assumed defaults unverified against real shops
- [~] Joinery detail (src/cabinets/joinery.js): dados, back rabbets, shelf-pin holes (32 mm), pocket holes, drawer-box rabbets and grooves, fastener counts, adjusted panel sizes; checked by hand against real buildCabinet output for five cabinet types on 2026-11-10; custom.js cut list does not use the adjusted sizes yet; all dimensions are assumed defaults

## Phase 6 - Furniture
- [ ] Part-based assemblies, templates, shape editing
- [ ] Exploded views, BOM, cut lists, library

## Phase 7 - Architecture expansion
- [ ] Multi-story, roofs, stairs, foundations, terrain, sheets, takeoffs

## Phase 8 - Interop
- [ ] PDF/image, DXF/DWG study, IFC study, CNC (separate)
- [~] glTF/GLB export for Twinmotion (src/export/gltf.js): box meshes only, inches to meters, Y up, names/colors/metadata per node; header, alignment, scaling and winding tested; not opened in Twinmotion; no wall, room or cabinet mesh builders yet; no live link to Twinmotion

## Phase 9 - Release
- [ ] Performance, workers, crash recovery, installer, end-to-end acceptance test

## Cross-cutting
- [~] IRC 2024 code labels (src/core/codeRefs.js): section numbers and short titles for windows, doors and countertops; egress window and door checks; each reference carries a source status; glazing numbering is flagged as conflicting; walls, rooms, floors and cabinets have no references yet; secondary-source values must be verified against the licensed code book
- [~] Custom design elements (src/core/customElements.js): named box-shaped types with bounded parameters, placement, rotation, code references and GLB export; no non-box shapes, no cut lists, not connected to the project file or undo/redo

## Repo notes
- 2026-11-10: faceframe.js and its test were overwritten by mistake (05720cd) and restored (9052f8d). A duplicate construction.js and its test were added (edfefae) and removed (cd5c051, bbd3bf9).
- 2026-11-10: added joinery.js (7644241), then codeRefs.js, gltf.js and customElements.js (b4161bf). Their tests passed in a workspace, not from a clean checkout.
