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

## 2026-11-14: the desktop shell
The owner asked for the layout, features and button locations of a current Chief Architect release combined with 20-20's handling of cabinets, and left the calls to the builder (design note: `docs/superpowers/specs/2026-11-14-desktop-shell-design.md`). As before, only the arrangement and the workflow are taken; no name, icon, colour or screenshot of either product is used, and neither product was opened for this work: the arrangement is from the owner's description and common desktop CAD practice.

| Idea | In the app (`app/shell.js`, `app/index.html`, `app/styles.css`) |
|---|---|
| Menu bar over compact icon toolbars, a button with related tools opens a flyout | File, Edit, Room, Build, Items, Presentation, View, Help; two toolbars (build; views and cabinets); chevrons open flyouts (Roof: roof over the house, add roof, dormer, chimney, skylight) |
| Every view is a tab | Each pane's header is a tab strip: Floor plan, Cabinet elevation, House elevation, Section, 3D; one pane, two stacked, or two side by side |
| Floor selector always in reach | Level control at the right end of the first toolbar (level below, pick, level above, add); Page Up and Page Down; with more than one level each level is its own floor plan tab in the pane header (top level first) |
| Library docked on the right with a tree and search | Dock: Library (catalog pick, search, categories, items by code and description, configurator) and Project (tree) above Properties, item list and checks, with a splitter |
| Specification dialog on double-click | A second click on the same thing (or Properties in the edit toolbar, the Edit menu or the right-click menu) opens its properties in a dialog with tabs: General, Options (catalog options, or the shop designer), Material and Checks (the problems that name it). The same controls as the dock, redrawn with each change |
| Edit toolbar that changes with the selection | Bottom toolbar: a cabinet gets pack, fillers, gaps, design, delete; a wall gets length, move, door, window, wall types, material, dimension; nothing selected gets the ways to start |
| 20-20 placement pane (which wall, what offset) | The item's sizes, options, price and Place box (wall and offset from its start, blank for the next free spot, or which corner) sit in the Library under the preview, where the item is chosen; Add to wall places it |
| Click-to-place (every CAD program) | Choosing a library item arms placement: a ghost of the cabinet follows the pointer along the nearest wall, snapping to neighbours and corners, and a click places it; a corner cabinet shows which corner it would take. Esc, the Select tool or Done stop it |
| Tool first, then the thing (every CAD program) | Door and Window are on whenever there are walls: with no wall selected they ask for the wall, and the next click on a wall opens the dialog for it |
| 20-20 narrow tool palettes | Palette down the left: select, walls, room, door, window, dimension, note, zoom, fit, grid |
| Modern extras (the builder's) | Command finder in the title bar (Ctrl+K or /), light and dark look, toolbar labels on or off |
| Layer display options: tick what the drawing shows | The Layers list at the right end of the plan tabs: a checkbox per layer (dimensions, doors and windows, cabinets, countertops, trim, furniture, stairs and railings, roofs, floor and wall framing, foundation, decks, retaining walls, site, section lines, notes, photo); a change makes a custom set, a preset tab replaces it; remembered with the layout |
| 20-20 item preview in the catalog pane | A schematic front (doors, drawers, false fronts guessed from the type and the name, since the catalogs carry sizes and not door layouts) with the size and type, under the search box |
| Hint for the tool under the pointer | The status bar names the tool and its menu path while the pointer is on it |
| Right-click on anything | Cabinet: properties, pack, fillers, gaps, design, delete; door or window; wall: length, move, door, window, wall types, material, dimension; roof, stairs, deck and the rest: properties, material, dormer and skylight on a roof, delete; empty plan: room, draw walls, level, grid, fit, layers. Double-click brings the properties into view |
| Dock width | Drag the dock's left edge (or arrow keys on it); remembered with the layout |
| Dimensions that follow the walls | A dimension placed on two wall corners is anchored to those corners (`aRef`, `bRef` in the project file) and reads the new length when the wall is resized or moved; a point whose wall is gone keeps its last place |
| Text and dimension style (one dialog) | Presentation > Text and dimension style: text size (small, medium, large), dimension ends (dots, architectural slashes, arrows) and how lengths are written (feet and inches, inches, decimal feet); applied to the plan and the printed sheets, kept in the project |
| Saved cameras | Save view in the 3D pane (or View > 3D camera): a named camera position kept in the project, listed in the 3D pane, printed on a "3D views" sheet as pictures drawn at print time |
| Dealer order form | A sheet per cabinet line (the vendor, or shop-built): quantity, order code, description, W x H x D, hinging, door style and finish, and the marks on the plan; identical cabinets counted together |

The old ribbon's tab ids are kept as the menu ids, so `data-tab` and `data-cmd` in the browser check still address them; toolbar and edit-toolbar buttons use `data-tool`. Not done: floating or re-docking panels, saved toolbar layouts, dialog based properties.
