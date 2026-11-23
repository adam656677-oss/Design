# Work list

The goal is the best house, site and playground design software we can build. The list comes from comparing the app with Chief Architect,
SoftPlan, Revit, ArchiCAD, Vectorworks Landmark and the playground makers (GameTime, Landscape Structures, Playworld) on 2026-11-21, plus the
owner's requests. It is worked top to bottom: each item is built, tested, merged and ticked here, then the next one starts.
Effort: S about a day or two, M about a week, L several weeks. What the app already does in detail is in CHECKLIST.md.

Rule for safety and code numbers: a check cites the source of each number. When a number cannot be confirmed from the source itself, it is
marked as a starting value the user must confirm, not presented as a code check.

## Done
- [x] 0.1 Furniture library: 47 pieces in eight groups (PR #39)
- [x] 0.2 App review fixes: layout, Home tab, usability, clearance checks, kitchen layout, delivery, code health (PRs #41 to #43)
- [x] 0.3 Mouse navigation (wheel zoom, middle-drag and Space-drag pan), wall handles, wall types on click, wall specification (PR #44)
- [x] 0.4 Distances from a selected wall to the walls beside it; type a distance to move the wall (PR #45)
- [x] 0.5 Shift + click and Shift + drag box selection; group wall type, height and delete; delete walls (PR #45)
- [x] 0.6 Kept measurements that stay on a wall, door, window or furniture piece and follow it (PR #46)

## 1. Playgrounds
- [x] 1.1 Play equipment objects: structures, freestanding pieces (slides, swings, climbers, spinners), fitness pieces; footprint, height, platform height, age group (2-5, 5-12); plan symbol, 3D block, properties (M)
- [x] 1.2 Use zones drawn from the CPSC Public Playground Safety Handbook (6 ft around stationary equipment, slide exit zones, swing front and rear zones of twice the pivot height, tire swings) (M)
- [x] 1.3 Safety checks: use zones that overlap where the handbook does not allow it (6 ft and 9 ft spacing), anything in a slide exit or swing zone, overlapping equipment (M)
- [x] 1.3b Heights for each age group from the CPSC handbook: guardrails and barriers by platform height (Table 4), overhead ladders (5.3.2.4) (S)
- [x] 1.4 Surfacing areas: engineered wood fibre, wood mulch, sand, pea gravel, shredded rubber, poured rubber, tiles, turf; depth, area, volume and the fall height each depth protects (handbook table) (M)
- [x] 1.5 Accessibility: accessible route, ground-level and elevated play component counts, accessible surfacing (ADA 2010 Standards section 240, ASTM F1951) (M)
- [x] 1.6 Catalog import (CSV): model number, name, footprint, use zone, fall height, age group, price; GameTime data only with their written permission (M)
- [x] 1.7 Playground sheet: plan with use zones, equipment schedule, surfacing takeoff, checks (S)
- [x] 1.8 Shade structures, benches, borders, signage, site furnishings (M)
- [x] 1.9 Top-view drawings traced in (DXF) and 3D models (GLB/OBJ import) for equipment (L)

## 2. Property and terrain
- [x] 2.1 Property lines from deed bearings and distances (N 45°30'00" E 120.00 ft), closure check, area (M)
- [x] 2.2 Setback lines and checks: the house, decks and equipment inside the setbacks (M)
- [x] 2.3 Terrain from USGS 3DEP elevation data for the job's location (M)
- [x] 2.4 North arrow and sun path tied to the real location and date (S)
- [x] 2.5 Survey import: LandXML, point files; lidar point clouds (M)
- [x] 2.6 Aerial image under the site plan: USGS National Map orthoimagery, public domain (M)
- [x] 2.7 Utilities on the site: water, sewer, gas, electric lines and easements (M)

## 3. Landscaping
- [x] 3.1 Plant library: trees, shrubs, perennials, grasses, ground covers; plan symbol, mature size, 3D form, hardiness zone, sun, water (L)
- [x] 3.2 Plant schedule: counts by species, size, spacing and cost (M)
- [x] 3.3 Hardscape: driveways, walks, patios, pavers, stepping stones, edging, curbs; area and volume takeoff (M)
- [x] 3.4 Beds with mulch or soil volume, lawn areas, mass planting at a spacing (M)
- [x] 3.5 Fences and gates that follow the ground; landscape walls (M)
- [x] 3.6 Ponds, pools, spas, fountains (M)
- [x] 3.7 Irrigation: zones, heads and spray patterns, pipe runs, flow and pressure, water budget (L)
- [x] 3.8 Landscape lighting: fixtures, circuits, schedule (S)
- [x] 3.9 Growth over time: plants at their size after a number of years (M)
- [x] 3.10 Outdoor kitchens, pergolas, arbors, sheds, gazebos as parametric objects (M)

## 4. Grading and drainage
- [x] 4.1 Proposed contours and spot elevations, existing vs proposed, slope arrows, drainage direction (L)
- [x] 4.2 Paths and driveways that follow the ground, with slope checks (driveway grade, ADA ramp limits) (M)
- [x] 4.3 Swales, berms, catch basins, downspout runs, a basic runoff check (L)
- [x] 4.4 Earthwork report by area: cut, fill, topsoil strip (S)

## 5. Building systems
- [x] 5.1 Electrical plans: outlets, switches, lights, fans, switch-to-light wiring, legend (M)
- [x] 5.2 Lumber list by length with waste optimisation (M)
- [x] 5.3 Cost reports with labour and markup from supplier prices (M)
- [x] 5.4 Plumbing layouts: fixtures, supply and drain runs (L)
- [x] 5.5 HVAC layouts: ducts, registers, equipment (L)
- [x] 5.6 Beam, header and point-load tracing to the foundation (L)
- [x] 5.7 Code checks: egress windows, stair geometry, guard heights, smoke and CO alarm placement (M)
- [x] 5.8 Energy code: export to REScheck (M)

## 6. Wall and plan editing
- [x] 6.1 Copy and paste, mirror, repeated copies at even spacing (M)
- [x] 6.2 Automatic outside and inside dimension strings (M)
- [x] 6.3 Snap toggles in the status bar: grid, angle, object ends (S)
- [x] 6.4 Edit behaviour choice: keep square, or move the end freely (S)
- [x] 6.5 Align, distribute and rotate tools for any object (M)
- [x] 6.6 Wall hatching and poché by wall type in plan (S)
- [x] 6.7 Curved walls and arc-shaped rooms (L)
- [x] 6.8 Ceiling plans: soffits, coffers, tray and vaulted ceilings (M)

## 7. Interiors and models
- [x] 7.1 Interior finishes: flooring patterns, tile layouts, paint colours, trim profiles (M)
- [x] 7.2 Real 3D models for furniture, appliances, plants (GLB/OBJ import) (L). Done for furniture (including appliances placed as furniture) and plants; appliances in cabinet runs still draw as their box
- [ ] 7.3 (needs the owner: catalog data and permission) More cabinet makers' catalogs and appliance catalogs (M each)
- [x] 7.4 Wall layers in IFC export; more IFC import; a commercial BIM viewer check (M). Layers done; the viewer check needs the owner (see CHECKLIST, Needs you)

## 8. Drawings and presentation
- [x] 8.1 Revision clouds and revision tables; drawing index on the cover sheet (S)
- [x] 8.2 Saved layer sets and per-sheet view settings (M)
- [x] 8.3 Section and detail callouts that link to their sheets (M)
- [x] 8.4 Construction details library (footings, wall sections, roof edges) (M)
- [x] 8.5 Ray-traced rendering, walkthrough video, 360 panoramas (L) (walkthrough video and 360 panoramas done; ray tracing is not built in: export GLB to Twinmotion for that)

## 9. Clients, teams and delivery
- [x] 9.1 Project templates: house, kitchen remodel, backyard, playground (S)
- [x] 9.2 Markup and comments on plans (M)
- [x] 9.3 Shareable 3D link or panorama for clients (M) (a single HTML file to send; no hosted link: there is no server)
- [x] 9.4 Mobile or tablet viewer for job sites (L) (an offline job-site file for a phone or tablet)
- [x] 9.6 The whole app on an iPad: a web copy to host on Cloudflare Pages, added to the Home Screen, working offline, with touch (L) (checked in Chromium, not yet on a real iPad)
- [ ] 9.5 Automatic updates (needs public releases) and a signed installer (needs a certificate) — needs the owner (S)

## 10. Kitchen design depth (from the CHECKLIST's recommended next)
- [x] 10.1 Kitchen work checks: the work triangle and the counter beside the sink and the range (NKBA guidelines as starting values) (S)
- [x] 10.2 Islands and peninsulas: free-standing runs of cabinets with their own counter, seating overhang and clearance checks (M)
- [x] 10.3 Shop-built cabinet designer: corner cabinets, drawer-box options, door profiles and glass (M) (blind corners; a pie-cut or lazy Susan corner is not built)
- [x] 10.4 Sheets: cut-list part labels and a company logo (S)
- [x] 10.5 Photo tracing: doors and windows on a traced wall, a perspective photo matched to the plan (L) (a flat surface in the photo is straightened; heights and lens distortion are not)

## Needs the owner
- GameTime's written permission before their product data or models ship inside the app (1.6, 1.9).
- A code-signing certificate and a public release channel (9.5).

## Sources
Chief Architect product pages and knowledge base; SoftPlan product pages and 2024 brochure; Vectorworks Landmark capabilities; GameTime CAD
downloads and design resources; CPSC Public Playground Safety Handbook; U.S. Access Board play area guides; ASTM; USGS 3D Elevation Program.
Each feature's code comments name the source it was built from.
