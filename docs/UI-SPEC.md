# Interface notes: what the references show and what the app does with them

Written 2026-11-11 from two items the owner supplied in the session:
1. A screenshot of an older Windows build of 20-20 Design (title bar "20-20 Design [VSR2_L-Shape2_20-20 DESIGN 1.kit]").
2. The Autodesk University 2014 handout "Getting Started with Fusion 360" (class SB5231), pages 1 to 14 read. Note that this is Autodesk's Fusion 360, not Cyncly's "2020 Fusion"; the handoff's earlier mention of Fusion referred to the latter, which could not be read (its support site and the old Quick Start guide URL refuse automated requests).

Neither reference is committed to the repo and none of their names, icons, colors or screenshots are used (HANDOFF decision D3). Only layout and workflow ideas are taken. Both references show older software; the current products may differ.

## What the 20-20 screenshot shows
- Menu bar: File, Edit, View, Place, Report, Design, Draw, Dimensions, Render, Window, Help; several toolbars under it.
- Docked panes on the left: a small placement pane with Offset and Angle fields and Place / Move / Coords tabs; a catalog pane with a catalog drop-down, a categories list (with a "< Categories >" back entry) and an item list showing code and description.
- Narrow vertical tool palettes between the panes and the plan (drawing tools, placement tools).
- Plan on a grid with chained dimensions, item codes printed on each cabinet, a colored outline for the selected group, an island with stools.
- Tabs along the bottom of the plan: All, All (no dims), Cabinets, Countertops, Architecture, NKBA, Legend, Print.
- Status bar with a row of small toggle buttons at the right.

## What the Fusion 360 handout shows (section 1.3)
Data panel (projects), File menu, save/undo/redo, user profile, help, document tabs, a toolbar grouped by workspace and task (Create, Modify and so on), a right-click marking menu that changes with context, a workspace switcher, a browser tree of everything in the design, an activity feed for comments, a timeline of operations with playback and roll-back, a navigation bar (zoom, pan, orbit, display settings, layout grid on/off and snap) and a view cube.

## What the app does with them
| Idea | Source | In the app |
|---|---|---|
| Plan on a grid, grid on/off | both | Grid button in the plan header; 1 ft lines, 5 ft major lines |
| Tabs under the plan that change what is shown | 20-20 | All, No dimensions, Cabinets, Architecture (planView.js PLAN_VIEWS) |
| Catalog list of code plus description, search | 20-20 | Catalog tab on the left |
| Tree of everything in the design | Fusion | Browser tab on the left: rooms, walls, openings, cabinets; click to select |
| Right-click menu that depends on what is under the pointer | Fusion | Plan context menu for cabinet, opening, wall and empty space |
| Timeline you can step back and forward through | Fusion | History strip at the bottom; each step is labelled; click to jump; editing after a jump drops the abandoned steps |
| Navigation bar: zoom, fit, grid | Fusion | Plan header buttons and Ctrl + mouse wheel |
| Save, undo, redo always visible | Fusion | Quick-access toolbar in the title bar |
| Properties of the selection | both | Properties panel on the right |

## Added later the same day
Wall drawing (Room > Draw walls), cabinet dragging with snapping, square-preserving wall resize and Move wall. Draw and drag behaviour is this project's own design from common CAD practice; it was not taken from either reference.

## Not done (and why)
- Menu bar and vertical tool palettes: the app uses a ribbon, since the handoff records that the current 20-20 products have a ribbon; the vertical palettes need the wall-drawing and placement tools that do not exist yet.
- Placement pane (Offset, Angle, Coords): needs drag placement with typed offsets; only drop-onto-plan and Add to wall exist.
- Countertops, NKBA, Legend and Print tabs: no countertop display, no design-rule checks (rule text must be licensed) and no print layouts in the UI yet.
- Dimension chains and item codes printed in the plan as in the screenshot: wall lengths and cabinet codes only.
- Categories back-navigation and a catalog drop-down: the sample has one catalog and three categories.
- Data panel, activity feed, document tabs, view cube, radial marking menu: cloud and multi-document features, deferred (HANDOFF D6).

## Not read
Pages 15 to 41 of the Fusion 360 handout (modelling tutorials, sculpting, rendering, and a section on inserting and calibrating images that may inform the photo-calibration work, WP11).
