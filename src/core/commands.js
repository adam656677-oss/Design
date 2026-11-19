// @ts-check
import { newId } from './project.js';
import { wallLength, openingFits } from './geometry.js';
import { OPENING_PRESETS } from './openings.js';

export class Editor {
  constructor(project) {
    this.project = project;
    this.undoStack = [];
    this.redoStack = [];
  }
  run(cmd) {
    const draft = structuredClone(this.project);
    cmd(draft);
    this.undoStack.push(this.project);
    this.project = draft;
    this.redoStack = [];
  }
  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(this.project);
    this.project = this.undoStack.pop();
    return true;
  }
  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(this.project);
    this.project = this.redoStack.pop();
    return true;
  }
}

export const addWall =
  (start, end, o = {}) =>
  (p) => {
    const id = newId('wall');
    const wall = { id, level: p.levels[0].id, start, end, thickness: o.thickness ?? 0.375, height: o.height ?? 8 };
    if (wallLength(wall) === 0) throw new Error('Zero-length wall');
    p.walls[id] = wall;
  };
export const setWallLength = (id, len) => (p) => {
  const w = p.walls[id];
  const L = wallLength(w);
  w.end = { x: w.start.x + ((w.end.x - w.start.x) / L) * len, y: w.start.y + ((w.end.y - w.start.y) / L) * len };
  for (const op of Object.values(p.openings)) if ((op.wallId ?? op.wall) === id && !openingFits(w, op)) throw new Error('Opening no longer fits');
};
export const addOpening = (wallId, kind, offset, width, height, sill) => (p) => {
  const wall = p.walls[wallId];
  if (!wall) throw new Error(`Unknown wall: ${wallId}`);
  const id = newId('op');
  const op = { id, wallId, kind, offset, width, height, sill: sill ?? OPENING_PRESETS[kind]?.sill ?? 0 };
  if (!openingFits(wall, op)) throw new Error('Opening does not fit wall');
  p.openings[id] = op;
};
