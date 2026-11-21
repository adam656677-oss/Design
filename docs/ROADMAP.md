# Roadmap

The goal is the best house, site and playground design software we can build. This list comes from comparing the app with Chief Architect,
SoftPlan, Revit, ArchiCAD, Vectorworks Landmark and the playground makers (GameTime, Landscape Structures, Playworld), on 2026-11-21.
Effort: S about a day or two, M about a week, L several weeks. What the app already does is in CHECKLIST.md.

## Order agreed with the owner
1. Distances to nearby walls (type a distance to move a wall), multi-select and group edit
2. Playground module: use zones, fall heights, age groups, safety and accessibility checks, surfacing, GameTime catalog import
3. Property lines and setbacks, then terrain from USGS 3DEP elevation data
4. Plant library, plant schedule, hardscape
5. Grading and drainage
6. Electrical plans
7. Lumber list and cost estimating

Everything below is the full list; items move into the order above as they are picked.

## 1. Wall and plan editing
- [x] Distances from a selected wall to the walls beside it; click one and type a distance to move the wall exactly (M)
- [x] Box select (Shift + drag) and Shift + click; change wall type or height, or delete, for all of them at once (M)
- [x] Kept measurements: measurements that stay on a selected wall, door, window or furniture piece and follow it (S)
- [ ] Copy and paste, mirror, repeated copies at even spacing (M)
- [ ] Automatic outside and inside dimension strings (M)
- [ ] Curved walls and arc-shaped rooms (L)
- [ ] Edit behaviour choice: keep square, or move the end freely (S)
- [ ] Snap toggles in the status bar: grid, angle, object ends (S)
- [ ] Align, distribute and rotate tools for any object (M)
- [ ] Wall hatching and poché by wall type in plan (S)
- [ ] Ceiling plans: soffits, coffers, tray and vaulted ceilings (M)

## 2. Landscaping
- [ ] Plant library: trees, shrubs, perennials, grasses, ground covers; plan symbol, mature size, 3D form, zone, sun, water (L)
- [ ] Plant schedule: counts by species, size, spacing and cost (M)
- [ ] Hardscape: driveways, walks, patios, pavers, stepping stones, edging, curbs; area and volume takeoff (M)
- [ ] Beds with mulch or soil volume, lawn areas, mass planting at a spacing (M)
- [ ] Fences and gates that follow the ground; landscape walls (M)
- [ ] Ponds, pools, spas, fountains (M)
- [ ] Irrigation: zones, heads and spray patterns, pipe runs, flow and pressure, water budget (L)
- [ ] Landscape lighting: fixtures, circuits, schedule (S)
- [ ] Growth over time: plants at their size after a number of years (M)
- [ ] Outdoor kitchens, pergolas, arbors, sheds, gazebos as parametric objects (M)

## 3. Topography and site
- [ ] Terrain from USGS 3DEP elevation data for the job's location (M)
- [ ] Grading: proposed contours and spot elevations, existing vs proposed, slope arrows, drainage direction (L)
- [ ] Property lines from deed bearings and distances; setback lines and checks (M)
- [ ] Survey import: LandXML, point files, lidar point clouds (M)
- [ ] Paths and driveways that follow the ground, with slope checks (driveway grade, ADA ramp limits) (M)
- [ ] Swales, berms, catch basins, downspout runs, a basic runoff check (L)
- [ ] Earthwork report by area: cut, fill, topsoil strip (S)
- [ ] Aerial or satellite image under the site plan (licence terms permitting) (M)
- [ ] Utilities on the site: water, sewer, gas, electric lines and easements (M)
- [ ] North arrow and sun path tied to the real location and date (S)

## 4. Playgrounds (GameTime and others)
GameTime publishes free DWG CAD files, top-view PDFs and SketchUp models on each product page, and offers free design help. No data feed
was found. Ask GameTime in writing before shipping their product data or models inside the app.
- [ ] Play equipment objects: play structures, freestanding pieces, fitness equipment; footprint, use zone, fall height, age group (2-5, 5-12) (L)
- [ ] Safety checks from the CPSC Public Playground Safety Handbook and ASTM F1487: overlapping use zones, height for age group,
      surfacing rated for the fall height (ASTM F1292). The numbers must be taken from the handbook and standards themselves (M)
- [ ] Accessibility: accessible route to play components, ground-level and elevated component counts, accessible surface
      (ADA 2010 Standards, ASTM F1951) (M)
- [ ] Surfacing areas: engineered wood fibre, poured rubber, turf, tiles; depth, area, volume, cost (M)
- [ ] Catalog import (CSV): model number, footprint, use zone, fall height, age group, price (M)
- [ ] Top-view drawings traced in (DXF), and 3D models (GLB/OBJ; SketchUp needs its own importer) (L)
- [ ] Shade structures, benches, borders, signage, site furnishings (M)

## 5. Building design
- [ ] Electrical plans: outlets, switches, lights, fans, switch-to-light wiring, legend (M)
- [ ] Lumber list by length with waste optimisation; cost reports with labour and markup from supplier prices (L)
- [ ] Energy code: export to REScheck (M)
- [ ] Plumbing and HVAC layouts: fixtures, supply and drain runs, ducts, registers (L)
- [ ] Beam, header and point-load tracing to the foundation (L)
- [ ] Code checks: egress windows, stair geometry, guard heights, smoke and CO alarm placement (M)
- [ ] Real 3D models for furniture, appliances, plants (GLB/OBJ import) (L)
- [ ] Wall layers in IFC export; more IFC import; a commercial BIM viewer check (M)
- [ ] Interior finishes: flooring patterns, tile layouts, paint colours, trim profiles (M)
- [ ] More cabinet makers' catalogs and appliance catalogs (M each)

## 6. Drawings and presentation
- [ ] Ray-traced rendering, walkthrough video, 360 panoramas (L)
- [ ] Revision clouds and revision tables; drawing index on the cover sheet (S)
- [ ] Saved layer sets and per-sheet view settings (M)
- [ ] Section and detail callouts that link to their sheets (M)
- [ ] Construction details library (footings, wall sections, roof edges) (M)

## 7. Clients, teams and delivery
- [ ] Shareable 3D link or panorama for clients (M)
- [ ] Markup and comments on plans (M)
- [ ] Project templates: house, kitchen remodel, backyard, playground (S)
- [ ] Automatic updates (needs public releases) and a signed installer (needs a certificate) (S)
- [ ] Mobile or tablet viewer for job sites (L)

## Sources
Chief Architect product pages and knowledge base; SoftPlan product pages and 2024 brochure; Vectorworks Landmark capabilities; GameTime CAD
downloads and design resources; CPSC Public Playground Safety Handbook; U.S. Access Board play area guides; ASTM; USGS 3D Elevation Program.
The links are in the conversation of 2026-11-21 and in each feature's code comments as it is built.
