# Desktop shell: a Chief Architect style layout with 20-20 style cabinet handling

Written 2026-11-14. The owner asked for the layout, features and button locations of a current Chief Architect release, combined with the way 20-20 Design handles cabinets, and left the detailed calls to the builder. No name, icon, colour or screenshot of either product is used (decision D3 in docs/UI-SPEC.md); only the arrangement and the workflow ideas.

## Intent
The current interface is an Office style ribbon over a catalog panel, two stacked view panes and a properties panel. The owner works in Chief Architect every day and wants this app to feel the same: menus and compact icon toolbars across the top, every view a tab, the library docked on the right, a toolbar at the bottom that changes with the selection, a floor selector always in reach. From 20-20 they want the cabinet workflow: a catalog of codes and descriptions with categories, a placement pane (which wall, what offset), item codes on the plan and the plan tabs under it.

## Goals
- Same commands, new shell: all 70 ribbon commands keep their ids, so the store, the dialogs and the browser checks stay as they are.
- Menu bar + two toolbars + contextual edit toolbar + right dock + status bar, in that order on the screen.
- A view is a tab in its pane; one, two stacked or two side by side.
- Floor (level) up/down in the toolbar.
- Cabinet placement from the library with a wall and an offset, as 20-20 does.
- A dark theme, a command finder and a tool palette on the left as modern extras.

## Non-goals
Floating and re-docking of panels, saved toolbar customisation, per-user toolbars, a dialog based property system (properties stay in the dock), anything that needs new engine features.

## Approaches considered
1. **Restyle the ribbon only** (dark theme, flatter buttons). Cheapest, but the ribbon is the thing the owner wants gone, so it misses the request.
2. **Menu bar, icon toolbars, right dock, edit toolbar; keep the current modules** (chosen). `index.html`, `styles.css` and a new `shell.js` change; `main.js` changes where it renders the shell and the pane headers. The views, dialogs, store and tests stay.
3. **New React shell**. The README names React as the planned stack, but the app is dependency free ES modules and 283 browser checks drive it by element ids. A framework rewrite would cost weeks and break every check for no visible gain.

## The design
- **Title bar**: app name, project name, quick Save / Undo / Redo, a command finder (type a word, Enter runs the first match), theme and label toggles.
- **Menu bar**: File, Edit, Room, Build, Items, Presentation, View, Help. A menu opens as a panel of groups under its title (the old ribbon groups, now vertical lists). Hovering another title while one is open switches menus; Esc or a click elsewhere closes.
- **Toolbars**: row one for building (select, walls, room, door, window, stairs, roof, deck, framing, foundation, site, dimension, section, and the level control at the right: previous level, level name, next level, add level); row two for views and cabinets (plan, cabinet elevation, house elevation, section, 3D; one view, two stacked, side by side; camera, sun and shadows, pull apart, save image; add to run, fillers, pack, countertops, trim, design cabinet; quote, sheets). A button with related tools has a small chevron that opens a flyout. Labels under the icons can be hidden (the old "Simplify ribbon" button).
- **Tool palette** (left edge, narrow): select, draw walls, room, door, window, dimension, note, zoom in, zoom out, fit, grid.
- **Work area**: one or two panes; each pane's header is a strip of view tabs (Floor plan, Cabinet elevation, House elevation, Section, 3D) with the pane's own controls to the right; the plan keeps its level chip and its plan tabs at the bottom.
- **Right dock**: top half Library (catalog pick, search, categories, items by code and description, the configurator with a Place box: wall and offset) and Project (the tree of everything); bottom half Properties, Item list, Checks. A splitter between the halves; View > Panels hides either half or the palette.
- **Edit toolbar** (above the status bar): the selection's name and the tools that apply to it (a cabinet: pack, fillers, gaps, design, delete; a wall: length, move, door, window, wall types, material; and so on). Nothing selected: the ways to start.
- **History strip and status bar** stay.
- **Theme**: light, dark or follow the system; remembered with the rest of the layout.

## Builder's calls
Menu ids keep the old tab ids (`home` is now labelled Edit) so the browser checks' `data-tab` clicks still work; toolbar and edit-toolbar buttons use `data-tool` so a command never has two `data-cmd` elements. The pane view select becomes tabs (`data-view`); the browser check is updated to click them. The remembered layout gains `theme` and `paletteOpen`, drops the open menu, and allows the side-by-side layout and all five view kinds in a pane.
