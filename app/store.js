// Application state for the Design app. No DOM here: the UI only calls these methods and renders `view`.
// Document = project (walls and openings, feet) + placements (cabinets per wall, inches).
// Every edit runs on a copy and is validated before it replaces the document, so a refused change leaves nothing half done.
import { createProject, migrate, newId } from '../src/core/project.js';
import { detectRooms } from '../src/core/rooms.js';
import { wallLength, openingFits } from '../src/core/geometry.js';
import { OPENING_PRESETS } from '../src/core/openings.js';
import { createRunsForRoom } from '../src/cabinets/link.js';
import { createRun, placeCabinet, removeCabinet, moveCabinet, resizeCabinet, packLeft, analyzeGaps, quote } from '../src/cabinets/run.js';
import { planConflicts, describeConflict } from '../src/cabinets/planConflicts.js';
import { cabinetSchedule, openingSchedule } from '../src/cabinets/schedule.js';
import { exportProjectGlb } from '../src/export/projectExport.js';

export const DOCUMENT_FORMAT = 'designapp-document';
export const DOCUMENT_VERSION = 1;
const WALL_THICKNESS = 0.375, WALL_HEIGHT = 8, EPS = 1e-6;
const samePoint = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < EPS;

// Runs follow the room walls; saved cabinets are attached by wall id. Throws if a change would leave a cabinet
// outside its wall, inside a door or window, or on a wall that no longer bounds a room.
export function deriveView(doc, catalog) {
  const walls = Object.values(doc.project.walls);
  const openings = Object.values(doc.project.openings);
  const rooms = detectRooms(walls);
  const seen = new Map(), runs = [];
  rooms.forEach((room, roomIndex) => {
    for (const r of createRunsForRoom(room, walls, openings, { createRun })) {
      const n = seen.get(r.wallId) ?? 0;
      seen.set(r.wallId, n + 1);
      const saved = n ? null : doc.placements[r.wallId];
      runs.push({ ...r, id: `run-${r.wallId}${n ? `-${n + 1}` : ''}`, roomIndex, items: saved?.items ?? [], nextId: saved?.nextId ?? 1 });
    }
  });
  for (const [wallId, p] of Object.entries(doc.placements))
    if (p.items.length && !seen.has(wallId)) throw new Error(`Cabinets on wall ${wallId} would no longer face a room`);
  for (const run of runs) for (const it of run.items) {
    if (it.u < -EPS || it.u + it.width > run.lengthIn + EPS) throw new Error(`${it.sku} (${it.id}) does not fit the ${run.lengthIn.toFixed(1)}" wall`);
    for (const op of run.openings) {
      const hit = it.u < op.u + op.width - EPS && op.u < it.u + it.width - EPS && it.bottom < op.top - EPS && op.bottom < it.top - EPS;
      if (hit) throw new Error(`${it.sku} (${it.id}) collides with opening ${op.id}`);
    }
  }
  const conflicts = planConflicts(runs);
  const warnings = [...conflicts.map(describeConflict), ...runs.flatMap((r) => r.items.flatMap((i) => (i.warnings ?? []).map((w) => `${i.id}: ${w}`)))];
  const q = quote(runs);
  return {
    project: doc.project, rooms, runs, conflicts, warnings, quote: q,
    schedule: cabinetSchedule(runs), openings: openingSchedule(doc.project.openings),
    gaps: Object.fromEntries(runs.map((r) => [r.id, analyzeGaps(r)])),
  };
}

export function createApp({ catalog, name = 'Untitled' } = {}) {
  if (!catalog) throw new Error('createApp needs a catalog');
  let doc = { project: createProject(name), placements: {} };
  let view = deriveView(doc, catalog);
  // One linear timeline of snapshots; snapshot 0 is the starting state, every later one carries the label of the edit that made it.
  let timeline = [{ doc, view, label: 'Start' }], cursor = 0;
  const listeners = new Set();
  const emit = () => listeners.forEach((f) => f(view));
  const show = (i) => { cursor = i; ({ doc, view } = timeline[i]); emit(); };

  function commit(label, mutator) {
    const draft = structuredClone(doc);
    mutator(draft);
    const next = deriveView(draft, catalog);
    timeline = [...timeline.slice(0, cursor + 1), { doc: draft, view: next, label }];
    show(cursor + 1);
  }
  const runOf = (d, id) => { const r = deriveView(d, catalog).runs.find((x) => x.id === id); if (!r) throw new Error(`No run ${id}`); return r; };
  const store = (d, run) => { d.placements[run.wallId] = { items: run.items, nextId: run.nextId }; };

  return {
    get view() { return view; },
    get canUndo() { return cursor > 0; },
    get canRedo() { return cursor < timeline.length - 1; },
    get history() { return { labels: timeline.slice(1).map((t) => t.label), position: cursor }; },
    get catalog() { return catalog; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    // Rectangular room, walls drawn counter-clockwise from the origin so the room is on each wall's left.
    newRoom(width, depth, origin = { x: 0, y: 0 }) {
      if (!(width > 0 && depth > 0)) throw new Error('Room width and depth must be positive');
      commit('New room', (d) => {
        const { x, y } = origin;
        const pts = [{ x, y }, { x: x + width, y }, { x: x + width, y: y + depth }, { x, y: y + depth }];
        pts.forEach((start, i) => {
          const id = newId('wall');
          d.project.walls[id] = { id, level: d.project.levels[0].id, start, end: pts[(i + 1) % 4], thickness: WALL_THICKNESS, height: WALL_HEIGHT };
        });
      });
    },

    // Linked edit: moving a wall end also moves any wall that shares that corner, so rooms stay closed.
    resizeWall(id, length) {
      commit('Wall length', (d) => {
        const w = d.project.walls[id];
        if (!w) throw new Error(`No wall ${id}`);
        if (!(length > 0)) throw new Error('Wall length must be positive');
        const old = wallLength(w), oldEnd = { ...w.end };
        const end = { x: w.start.x + (w.end.x - w.start.x) / old * length, y: w.start.y + (w.end.y - w.start.y) / old * length };
        for (const o of Object.values(d.project.walls)) {
          if (o.id === id) continue;
          if (samePoint(o.start, oldEnd)) o.start = { ...end };
          if (samePoint(o.end, oldEnd)) o.end = { ...end };
        }
        w.end = end;
        for (const o of Object.values(d.project.walls)) {
          if (wallLength(o) < EPS) throw new Error('A wall would shrink to zero length');
          for (const op of Object.values(d.project.openings)) if (op.wallId === o.id && !openingFits(o, op)) throw new Error(`Opening ${op.id} no longer fits wall ${o.id}`);
        }
      });
    },

    addOpening(wallId, kind, offset, width, height, sill) {
      commit(`Add ${kind}`, (d) => {
        const wall = d.project.walls[wallId];
        if (!wall) throw new Error(`No wall ${wallId}`);
        const p = OPENING_PRESETS[kind];
        if (!p) throw new Error(`Unknown opening kind "${kind}"`);
        const op = { id: newId('op'), wallId, kind, offset, width: width ?? p.width, height: height ?? p.height, sill: sill ?? p.sill };
        if (!(op.width > 0 && op.height > 0)) throw new Error('Opening size must be positive');
        if (!openingFits(wall, op)) throw new Error('Opening does not fit wall');
        d.project.openings[op.id] = op;
      });
    },
    removeOpening(id) { commit('Delete opening', (d) => { if (!d.project.openings[id]) throw new Error(`No opening ${id}`); delete d.project.openings[id]; }); },

    place(runId, sku, selection, u) {
      commit(`Place ${sku}`, (d) => { const run = runOf(d, runId); store(d, placeCabinet(run, catalog, sku, selection, { u, openings: run.openings })); });
    },
    remove(runId, itemId) { commit('Delete cabinet', (d) => store(d, removeCabinet(runOf(d, runId), itemId))); },
    move(runId, itemId, u) { commit('Move cabinet', (d) => { const run = runOf(d, runId); store(d, moveCabinet(run, itemId, u, run.openings)); }); },
    resize(runId, itemId, width) { commit('Resize cabinet', (d) => { const run = runOf(d, runId); store(d, resizeCabinet(run, catalog, itemId, width, run.openings)); }); },
    pack(runId) { commit('Pack left', (d) => store(d, packLeft(runOf(d, runId)))); },

    undo() { if (cursor === 0) return false; show(cursor - 1); return true; },
    redo() { if (cursor === timeline.length - 1) return false; show(cursor + 1); return true; },
    // Jump to the state after `position` edits (0 = the starting state).
    goTo(position) { if (!Number.isInteger(position) || position < 0 || position > timeline.length - 1) throw new Error(`History position out of range: ${position}`); show(position); },

    save() { return JSON.stringify({ format: DOCUMENT_FORMAT, version: DOCUMENT_VERSION, project: doc.project, placements: doc.placements }, null, 2); },
    load(text) {
      const raw = JSON.parse(text);
      if (raw.format !== DOCUMENT_FORMAT) throw new Error('Not a Design app file');
      if (raw.version > DOCUMENT_VERSION) throw new Error('File is from a newer version of the app');
      const next = { project: migrate(raw.project), placements: raw.placements ?? {} };
      const nextView = deriveView(next, catalog);
      timeline = [{ doc: next, view: nextView, label: 'Start' }]; show(0);
    },

    exportGlb() { return exportProjectGlb(doc.project, { runs: view.runs }); },
  };
}
