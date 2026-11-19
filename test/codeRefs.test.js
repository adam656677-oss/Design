import test from 'node:test';
import assert from 'node:assert/strict';
import { createCodeRegistry, addReference, labelElement, labelAll, checkEgressWindow, checkEgressDoor } from '../src/core/codeRefs.js';
test('windows and doors carry IRC 2024 labels', () => {
  const reg = createCodeRegistry();
  assert.ok(labelElement(reg, { kind: 'window' }).labels.includes('IRC 2024 R310.1 - Emergency escape and rescue opening required'));
  assert.ok(labelElement(reg, { kind: 'door' }).labels.some((l) => l.includes('R311.2')));
});
test('countertop outlet reference is ICC-sourced', () => {
  const l = labelElement(createCodeRegistry(), { kind: 'countertop' });
  assert.equal(l.refs[0].section, 'E3901.4');
  assert.equal(l.refs[0].status, 'icc-source');
});
test('glazing numbering is flagged as conflicting', () => {
  const r = labelElement(createCodeRegistry(), { kind: 'window' }).refs.find((x) => x.title.includes('Safety glazing'));
  assert.equal(r.status, 'conflicting-sources');
  assert.equal(labelElement(createCodeRegistry(), { kind: 'window' }).needsVerification, true);
});
test('kinds without references are reported, not invented', () => {
  const out = labelAll(createCodeRegistry(), [
    { id: 'w1', kind: 'wall' },
    { id: 'win1', kind: 'window' },
  ]);
  assert.deepEqual(out.unlabeled, ['w1']);
});
test('user references are accepted and marked', () => {
  const reg = createCodeRegistry();
  addReference(reg, 'wall', { section: 'R602.3', title: 'Design and construction' });
  const l = labelElement(reg, { kind: 'wall' });
  assert.equal(l.refs[0].status, 'user-supplied');
  assert.equal(l.labels[0], 'IRC 2024 R602.3 - Design and construction');
  assert.throws(() => addReference(reg, 'wall', { section: 'x' }), /section and a title/);
  assert.throws(() => addReference(reg, 'wall', { section: 'x', title: 'y', status: 'bogus' }), /status/);
});
test('element-level references are labeled', () => {
  const l = labelElement(createCodeRegistry(), { kind: 'bench', codeRefs: [{ section: 'R312.1', title: 'Guards' }] });
  assert.deepEqual(l.labels, ['IRC 2024 R312.1 - Guards']);
});
test('egress window checks', () => {
  assert.equal(checkEgressWindow({ netWidth: 24, netHeight: 36, sill: 40 }).pass, true);
  assert.equal(checkEgressWindow({ netWidth: 20, netHeight: 30, sill: 40 }).pass, false);
  assert.equal(checkEgressWindow({ netWidth: 20, netHeight: 36, sill: 40 }).pass, false);
  assert.equal(checkEgressWindow({ netWidth: 20, netHeight: 36, sill: 40, gradeFloor: true }).pass, true);
  assert.equal(checkEgressWindow({ netWidth: 30, netHeight: 30, sill: 45 }).failures.length, 1);
  assert.throws(() => checkEgressWindow({ netWidth: 30, sill: 20 }), /netHeight/);
});
test('egress door checks', () => {
  assert.equal(checkEgressDoor({ clearWidth: 32, clearHeight: 78 }).pass, true);
  assert.equal(checkEgressDoor({ clearWidth: 31.9, clearHeight: 80 }).pass, false);
  assert.equal(checkEgressDoor({ clearWidth: 36, clearHeight: 77 }).failures.length, 1);
  assert.throws(() => checkEgressDoor({ clearWidth: 36 }), /clearHeight/);
});
