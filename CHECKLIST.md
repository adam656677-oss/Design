# Checklist

[x] done  [ ] not started

## Phase 0 - Foundation
- [ ] Confirm vendor targets; v1 = shop drawings/cut lists or design + quotes
- [ ] Repo, TypeScript config, lint, CI
- [ ] Electron shell launches on Windows with React UI
- [ ] Three.js viewport renders a test scene
- [x] Versioned project file format with migrations
- [x] Automated test harness

## Phase 1 - Editor core
- [x] Core data model
- [x] Command system with undo/redo
- [x] Snapping, alignment, typed-dimension math (click-select needs viewport)
- [x] Units: feet/inches and metric
- [x] Save/reopen without data loss (autosave timer not built)
- [x] Wall corner joins (two-wall mitres)
- [ ] T-junction and 3+ wall joins

## Phase 2 - Plan and 3D views
- [x] Room detection from wall loops (islands, gap welding)
- [x] Floor and ceiling data from rooms
- [x] Door/window cut-out geometry
- [ ] 2D plan editor synced with 3D (needs viewport)
- [ ] Properties panel and object browser
- [ ] Dimensioned plan PDF export

## Phase 3 - Reference images
- [ ] Image reference layers
- [x] Two-point scale calibration (math only)
- [ ] Trace tools, perspective photo match, multi-photo
- [ ] Unverified-dimension flags

## Phase 4 - Vendor catalogs
- [ ] Package schema, importer, authoring tool, browser
- [ ] Compatibility rules, revision tracking, update flow
- [ ] Sample catalog; vendor data feasibility

## Phase 5 - Cabinets
- [ ] Cabinet types, snapping, fillers, countertops
- [ ] Manufacturer vs custom mode
- [ ] Elevations, schedules, quotes

## Phase 6 - Furniture
- [ ] Part-based assemblies, templates, shape editing
- [ ] Exploded views, BOM, cut lists, library

## Phase 7 - Architecture expansion
- [ ] Multi-story, roofs, stairs, foundations, terrain, sheets, takeoffs

## Phase 8 - Interop
- [ ] PDF/image, OBJ/glTF, DXF/DWG study, IFC study, CNC (separate)

## Phase 9 - Release
- [ ] Performance, workers, crash recovery, installer, end-to-end acceptance test
