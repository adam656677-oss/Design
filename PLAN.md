# Plan of action (from the status summary in CHECKLIST.md)

Each step is one pull request: engine and tests first, then plan, 3D and UI, then a browser check, then CHECKLIST.md updated honestly, then merge once CI is green on Node 20 and 22.

1. **Stairs down from a deck** (row 13). Risers from the deck height, treads, stringers, a landing pad, lumber and footing counts, checks on riser height, tread depth, width and the guard; plan, 3D, deck sheet. STATUS: done in code, tests and the plan, 3D and lumber list; not in the elevations and sections.
2. **Size tables behind a clear switch** (STATUS: done for joist spans and header sizes; footing and deck sizes were already typed settings) (rows 4, 5, 6, 13, 15). Today every span, header, footing and deck size is a placeholder. Add one project setting, "Size tables": Placeholder (as now) or Entered by me. In the second mode the user types the span, header and footing tables from the code book or the engineer's letter, and every check says which table it used. The app ships no code tables of its own.
3. **IFC export checked by a second program** (STATUS: done with ifcopenshell, zero validation messages; not yet in a commercial viewer) (row 14). Needs a standard IFC reader (for example ifcopenshell) installed in a scratch environment; the sandbox refused that install, so this needs the owner's permission or a run on their machine. Until then: a stricter built-in check (units, placement chains, closed profiles) and an honest note.
4. **IFC import of more** (STATUS: done for axis walls, roofs as footprints and stair flights; slabs as rooms and curved walls remain) (row 14): slabs as rooms, stairs and roofs read as notes with their sizes, mapped and boolean walls.
5. **Rendering** (STATUS: done as a lit view with sun, shadows, sun study and saved images; not ray tracing) (row 8): a lit, shaded 3D view with sun and shadows from the existing materials; not ray tracing.
6. **Phase 6, furniture and part-based assemblies** (STATUS: done for box-part pieces with templates, bill of materials, cut list and exploded view; curves, joinery, a saved library and a cutting diagram remain)
7. **Windows**: try the installer on a real Windows machine; this is the owner's to run.

Not planned: DWG (closed format; DXF is the way in), cabinet prices (de-scoped).

## Architecture batch (requested 2026-11-14)
A1 wall assemblies (done), A2 roof over the house with eaves, soffit, fascia and gutters (done), A3 railings and guards (done), A4 rooms with names, finishes, ceilings and a schedule (done), A5 annotation tools and sheet setup (done), A6 porches and entries (done: porch roof and columns; sidelight entry doors and garage doors were already in the library), A7 extra features from research (done: whole-house material takeoff as a sheet and CSV, truss layout for gable roofs, room code checks).
