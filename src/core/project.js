// @ts-check
import { OPENING_PRESETS } from './openings.js';
export const SCHEMA_VERSION = 3;
let n = 0;
export const newId = (p) => `${p}_${(++n).toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

export function createProject(name = 'Untitled', units = 'imperial') {
  return {
    schemaVersion: SCHEMA_VERSION,
    name,
    units,
    levels: [{ id: newId('lvl'), name: 'Level 1', elevation: 0 }],
    walls: {},
    openings: {},
    references: {},
    objects: {},
  };
}

const migrations = {
  1: (p) => ({ ...p, references: p.references ?? {}, objects: p.objects ?? {}, schemaVersion: 2 }),
  // v3: openings point to their wall with wallId (was "wall") and always carry a sill height.
  2: (p) => ({
    ...p,
    schemaVersion: 3,
    openings: Object.fromEntries(
      Object.entries(p.openings ?? {}).map(([id, o]) => {
        const { wall, ...rest } = o;
        return [id, { ...rest, wallId: o.wallId ?? wall, sill: o.sill ?? OPENING_PRESETS[o.kind]?.sill ?? 0 }];
      }),
    ),
  }),
};

export function migrate(p) {
  let cur = structuredClone(p);
  if (cur.schemaVersion > SCHEMA_VERSION) throw new Error('Project is from a newer version');
  while (cur.schemaVersion < SCHEMA_VERSION) {
    const m = migrations[cur.schemaVersion];
    if (!m) throw new Error(`No migration from v${cur.schemaVersion}`);
    cur = m(cur);
  }
  return cur;
}

export const serialize = (p) => JSON.stringify(p, null, 2);
export const deserialize = (s) => migrate(JSON.parse(s));
