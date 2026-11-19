import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, copyFile, rename, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeSave, decodeSave, writeSafe, readSafe, writeFileSafe, readFileSafe, rememberRecent, forgetRecent } from '../src/core/safeSave.js';

const memory = (limit = Infinity) => {
  const m = new Map();
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) {
      if ([...m].reduce((a, [kk, vv]) => a + (kk === k ? 0 : vv.length), 0) + v.length > limit) throw new Error('quota');
      m.set(k, v);
    },
    removeItem: (k) => m.delete(k),
  };
};
const project = (n) => JSON.stringify({ format: 'designapp', n, pad: 'x'.repeat(50) });

test('a wrapped save round-trips and detects damage', () => {
  const env = encodeSave('{"a":1}', 1234);
  assert.deepEqual(decodeSave(env), { ok: true, text: '{"a":1}', savedAt: 1234, legacy: false });
  assert.equal(decodeSave(env.slice(0, -5)).ok, false); // cut off
  assert.match(decodeSave(env.replace('"a\\":1', '"a\\":2')).reason ?? 'x', /checksum|readable/);
  const edited = JSON.parse(env);
  edited.body = '{"a":2}';
  assert.match(decodeSave(JSON.stringify(edited)).reason, /checksum/);
  assert.equal(decodeSave('').ok, false);
  assert.equal(decodeSave(null).ok, false);
  assert.equal(decodeSave(JSON.stringify({ designSave: 9, body: '' })).ok, false);
});

test('text saved by an earlier version, with no wrapper, is passed through', () => {
  const d = decodeSave(project(1));
  assert.equal(d.ok, true);
  assert.equal(d.legacy, true);
  assert.equal(d.text, project(1));
});

test('writeSafe keeps the last good copy; readSafe returns the newest', () => {
  const s = memory();
  writeSafe(s, 'k', project(1), 1);
  writeSafe(s, 'k', project(2), 2);
  writeSafe(s, 'k', project(3), 3);
  const r = readSafe(s, 'k');
  assert.equal(JSON.parse(r.text).n, 3);
  assert.equal(r.source, 'current');
  assert.equal(r.recovered, false);
  assert.equal(r.savedAt, 3);
  assert.equal(JSON.parse(decodeSave(s.getItem('k.prev')).text).n, 2);
  assert.equal(s.getItem('k.next'), null);
});

test('a save cut off half way is skipped: the previous good copy comes back', () => {
  const s = memory();
  writeSafe(s, 'k', project(1));
  writeSafe(s, 'k', project(2));
  s.m.set('k', s.m.get('k').slice(0, 40)); // the current copy is truncated
  const r = readSafe(s, 'k');
  assert.equal(JSON.parse(r.text).n, 1);
  assert.equal(r.source, 'previous');
  assert.equal(r.recovered, true);
});

test('a crash after the side copy was written but before it became current: the newer side copy wins', () => {
  const s = memory();
  writeSafe(s, 'k', project(1), 1);
  s.m.set('k.next', encodeSave(project(2), 2));
  const r = readSafe(s, 'k');
  assert.equal(JSON.parse(r.text).n, 2);
  assert.equal(r.source, 'next');
  s.m.set('k.next', encodeSave(project(2), 2).slice(0, 30)); // ... or it was cut off too
  assert.equal(JSON.parse(readSafe(s, 'k').text).n, 1);
});

test('a copy that is intact but will not load is skipped when the caller says so', () => {
  const s = memory();
  writeSafe(s, 'k', project(1));
  writeSafe(s, 'k', 'not a project');
  const r = readSafe(s, 'k', { validate: (t) => JSON.parse(t).format === 'designapp' });
  assert.equal(JSON.parse(r.text).n, 1);
  assert.equal(r.source, 'previous');
  assert.equal(readSafe(s, 'none'), null);
});

test('a full store refuses the write and leaves the previous copy as it was', () => {
  const s = memory();
  writeSafe(s, 'k', project(1));
  const small = memory(encodeSave(project(1)).length * 2 - 10);
  small.m = new Map(s.m);
  small.getItem = s.getItem;
  small.setItem = (k, v) => {
    throw new Error('quota');
  };
  small.removeItem = s.removeItem;
  const before = s.getItem('k');
  assert.throws(() => writeSafe(small, 'k', project(2)), /quota/);
  assert.equal(s.getItem('k'), before);
});

test('files: written through a temp file, the old one kept as .bak', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'safesave-'));
  const fs = { writeFile, rename, copyFile, readFile, rm };
  try {
    const p = join(dir, 'kitchen.design.json');
    assert.deepEqual(await writeFileSafe(fs, p, project(1)), { path: p, backedUp: false });
    assert.deepEqual(await writeFileSafe(fs, p, project(2)), { path: p, backedUp: true });
    assert.equal(JSON.parse(await readFile(p, 'utf8')).n, 2);
    assert.equal(JSON.parse(await readFile(`${p}.bak`, 'utf8')).n, 1);
    await assert.rejects(access(`${p}.tmp`)); // no temp file left behind
    await writeFile(p, project(3).slice(0, 20)); // the file is damaged
    const r = await readFileSafe(fs, p, { validate: (t) => JSON.parse(t).format === 'designapp' });
    assert.equal(JSON.parse(r.text).n, 1);
    assert.equal(r.source, 'backup');
    assert.equal(r.recovered, true);
    assert.equal(await readFileSafe(fs, join(dir, 'missing.json')), null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('files: a failed rename leaves the old project in place', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'safesave-'));
  const real = { writeFile, rename, copyFile, readFile, rm };
  try {
    const p = join(dir, 'a.json');
    await writeFileSafe(real, p, project(1));
    await assert.rejects(
      writeFileSafe(
        {
          ...real,
          rename: async () => {
            throw new Error('disk gone');
          },
        },
        p,
        project(2),
      ),
      /disk gone/,
    );
    assert.equal(JSON.parse(await readFile(p, 'utf8')).n, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the recent list puts the newest first, drops repeats and stops at the limit', () => {
  let l = [];
  for (const [i, n] of ['a', 'b', 'c', 'a', 'd'].entries()) l = rememberRecent(l, { path: `/p/${n}`, name: n, at: i }, 3);
  assert.deepEqual(
    l.map((e) => e.name),
    ['d', 'a', 'c'],
  );
  assert.deepEqual(
    forgetRecent(l, '/p/a').map((e) => e.name),
    ['d', 'c'],
  );
  assert.ok(rememberRecent([], { path: '/x', name: 'x' })[0].at > 0);
});
