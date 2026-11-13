// The interface for stairs, roofs, floor framing and the site: the commands (dialogs that add them), click-to-place, and the properties and summary panels.
// Kept apart from main.js: it gets what it needs from main through `env`. The engines are in src/arch/; nothing here does arithmetic beyond reading what they return.
import { planRoof } from '../src/arch/roof.js';
import { MATERIALS, MATERIAL_CATEGORIES } from '../src/core/materials.js';
import { planStair, stairOpeningPlan as stairOpeningRect } from '../src/arch/stairs.js';
import { LUMBER } from '../src/arch/joists.js';
import { parsePoints } from '../src/arch/terrain.js';
import { feetToInches, inchesToFeet } from '../src/core/scale.js';

const bbox = (poly) => ({ x0: Math.min(...poly.map((p) => p.x)), y0: Math.min(...poly.map((p) => p.y)), x1: Math.max(...poly.map((p) => p.x)), y1: Math.max(...poly.map((p) => p.y)) });
const rectPoly = (b) => [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }];
const num0 = (v) => { const n = Number(v); if (!Number.isFinite(n)) throw new Error('Type a number'); return n; };
const r2 = (x) => Math.round(x * 100) / 100;

export function createArchUi(env) {
  const { getApp, ui, h, askForm, toast, parseLength, formatLength, render, select, field, run2, units } = env;
  const fmt = (feet) => formatLength(feet, units());
  const rooms = () => getApp().view.rooms;
  const levelName = (id) => getApp().levels.find((l) => l.id === id)?.name ?? '';
  const roomOptions = () => rooms().map((r, i) => [String(i), `${getApp().levels.length > 1 ? `${levelName(r.levelId)}: ` : ''}Room ${i + 1} (${Math.round(r.area)} sq ft)`]);
  const levelOf = (room) => getApp().levels.find((l) => l.id === room?.levelId) ?? getApp().levels[0];
  const needRoom = () => { if (!rooms().length) throw new Error('Draw a room first (Room > New room), then add this to it'); };
  const sel = (kind, id) => select({ type: 'arch', kind, id });

  const commands = {
    // ---- stairs ----
    async addStair() {
      const r = await askForm('Add stairs', [
        { name: 'shape', label: 'Shape', type: 'select', value: 'straight', options: [['straight', 'Straight'], ['L', 'L-shaped (a landing and a turn)'], ['U', 'U-shaped (a landing and a return)']] },
        ...(getApp().levels.length > 1 ? [{ name: 'from', label: 'Climbs from', type: 'select', value: getApp().levels.some((l, i, a) => l.id === getApp().activeLevel && i < a.length - 1) ? getApp().activeLevel : '', options: [['', 'Set the rise by hand'], ...getApp().levels.slice(0, -1).map((l) => [l.id, `${l.name} to the level above`])] }] : []),
        { name: 'rise', label: 'Floor to floor', value: "9'", hint: "Finished floor to finished floor, for example 9' or 9' 1 1/8\". Ignored when it climbs between levels" },
        { name: 'width', label: 'Width (in)', value: '36', hint: 'Clear width of a flight; 36 in is the usual minimum' },
        { name: 'turn', label: 'Turns', type: 'select', value: 'left', options: [['left', 'Left'], ['right', 'Right']] },
      ], { ok: 'Add stairs' });
      if (!r) return;
      const app = getApp(), ws = Object.values(app.view.project.walls), at = ws.length ? { x: Math.min(...ws.flatMap((w) => [w.start.x, w.end.x])) + 1, y: Math.min(...ws.flatMap((w) => [w.start.y, w.end.y])) + 1 } : { x: 0, y: 0 };
      const id = app.addArch('stairs', { levelId: r.from ?? '', shape: r.shape, totalRise: feetToInches(parseLength(r.rise, units())), width: Number(r.width), turn: r.turn, x: at.x, y: at.y });
      ui.placing = { kind: 'stairs', id }; sel('stairs', id);
      toast('Click the plan where the bottom step goes. Esc leaves it where it is.');
    },
    // ---- roof ----
    async addRoof() {
      needRoom();
      const r = await askForm('Add a roof', [
        { name: 'room', label: 'Over', type: 'select', value: String(Math.max(0, rooms().findIndex((r) => r.levelId === getApp().activeLevel))), options: roomOptions() },
        { name: 'type', label: 'Type', type: 'select', value: 'gable', options: [['gable', 'Gable'], ['hip', 'Hip'], ['shed', 'Shed (one slope)'], ['flat', 'Flat']] },
        { name: 'pitch', label: 'Pitch (rise in 12)', value: '6', hint: '6 means 6 in of rise for every 12 in of run' },
        { name: 'overhang', label: 'Overhang (in)', value: '12' },
        { name: 'plate', label: 'Wall height to the roof', value: fmt(levelOf(rooms().find((r) => r.levelId === getApp().activeLevel)).height), hint: 'Floor to the top of the walls, where the roof starts' },
      ], { ok: 'Add roof' });
      if (!r) return;
      const room = rooms()[Number(r.room)] ?? rooms()[0];
      let polygon = room.footprint, note = '';
      if (!planRoof({ polygon, type: 'hip' }).faces.length) { polygon = rectPoly(bbox(room.footprint)); note = ' The room is not a simple shape, so the roof covers its bounding rectangle: give each wing its own roof for a closer fit.'; }
      const id = getApp().addArch('roofs', { levelId: room.levelId, polygon, type: r.type, pitch: Number(r.pitch), overhang: Number(r.overhang), plateHeight: parseLength(r.plate, units()) });
      sel('roofs', id); ui.planView = 'roof'; render(); toast(`Roof added: see the Roof tab and the 3D view.${note}`);
    },
    // ---- framing ----
    async addFraming() {
      needRoom();
      const stairs = getApp().view.arch.stairs;
      const r = await askForm('Add joists', [
        { name: 'room', label: 'Over', type: 'select', value: '0', options: roomOptions() },
        { name: 'mode', label: 'For', type: 'select', value: 'floor', options: [['floor', 'A floor'], ['ceiling', 'A ceiling']] },
        { name: 'size', label: 'Lumber', type: 'select', value: '2x10', options: Object.keys(LUMBER).map((k) => [k, k]) },
        { name: 'spacing', label: 'Spacing (in on centre)', type: 'select', value: '16', options: [['12', '12'], ['16', '16'], ['19.2', '19.2'], ['24', '24']] },
        ...(stairs.length ? [{ name: 'stair', label: 'Opening for stairs', type: 'select', value: '', options: [['', 'None'], ...stairs.map((s) => [s.stair.id, s.stair.name])] }] : []),
      ], { ok: 'Add joists' });
      if (!r) return;
      const room = rooms()[Number(r.room)] ?? rooms()[0], rect = bbox(room.interior), openings = [];
      if (r.stair) { const sp = stairs.find((s) => s.stair.id === r.stair); if (sp) openings.push(stairOpeningPlan(sp)); }
      const id = getApp().addArch('floors', { levelId: room.levelId, rect, mode: r.mode, size: r.size, spacing: Number(r.spacing), openings });
      sel('floors', id); ui.planView = 'framing'; render();
      toast(`Joists laid out. See the Framing tab; the span check uses placeholder values, so confirm sizes before building.`);
    },
    // ---- wall framing and foundation ----
    async wallFramingSettings() {
      const app = getApp(), cur = app.arch.wallFraming;
      if (!Object.keys(app.view.project.walls).length) throw new Error('Draw walls first (Room > New room)');
      const r = await askForm('Wall framing', [
        { name: 'on', label: 'Frame the walls', type: 'select', value: 'yes', options: [['yes', 'Yes: studs, plates, headers and cripples'], ['no', 'No: turn it off']] },
        { name: 'size', label: 'Studs', type: 'select', value: cur.size, options: [['2x4', '2x4 (3 1/2 in wall)'], ['2x6', '2x6 (5 1/2 in wall)']] },
        { name: 'spacing', label: 'Spacing (in on centre)', type: 'select', value: String(cur.spacing), options: [['12', '12'], ['16', '16'], ['19.2', '19.2'], ['24', '24']] },
        { name: 'top', label: 'Top plate', type: 'select', value: cur.doubleTop ? 'double' : 'single', options: [['double', 'Double'], ['single', 'Single']] },
      ], { ok: 'Apply' });
      if (!r) return;
      app.setWallFraming({ on: r.on === 'yes', size: r.size, spacing: Number(r.spacing), doubleTop: r.top === 'double' });
      if (r.on === 'yes') { ui.planView = 'wallframing'; render(); toast('Walls framed. See the Wall framing tab and the 3D view. Header sizes use a placeholder table: confirm them for bearing walls.'); } else render();
    },
    async foundationSettings() {
      const app = getApp(), cur = app.arch.foundation;
      if (!Object.keys(app.view.project.walls).length) throw new Error('Draw walls first (Room > New room)');
      const r = await askForm('Foundation', [
        { name: 'on', label: 'Foundation', type: 'select', value: 'yes', options: [['yes', 'Add a foundation under the ground floor'], ['no', 'Turn it off']] },
        { name: 'type', label: 'Type', type: 'select', value: cur.type, options: [['stem', 'Footing, stem wall and slab'], ['slab', 'Slab on grade with a thickened edge'], ['crawl', 'Footing and stem wall, crawl space']] },
        { name: 'fw', label: 'Footing width (in)', value: String(cur.footingWidth), hint: 'Typical 16 to 24 in. The soil and the load decide: this is not an engineered size.' },
        { name: 'fd', label: 'Footing depth (in)', value: String(cur.footingDepth) },
        { name: 'sh', label: 'Stem wall height (in)', value: String(cur.stemHeight), hint: 'From the top of the footing to the top of the stem' },
        { name: 'frost', label: 'Frost depth here (in)', value: String(cur.frostDepth), hint: 'Ask the building department: footings must be below it. The default is only a placeholder.' },
        { name: 'interior', label: 'Footings under inside walls', type: 'select', value: cur.interior ? 'yes' : 'no', options: [['no', 'No, only the outside walls'], ['yes', 'Yes']] },
      ], { ok: 'Apply' });
      if (!r) return;
      app.setFoundation({ on: r.on === 'yes', type: r.type, footingWidth: num0(r.fw), footingDepth: num0(r.fd), stemHeight: num0(r.sh), frostDepth: num0(r.frost), interior: r.interior === 'yes' });
      if (r.on === 'yes') { ui.planView = 'foundation'; render(); toast('Foundation added. See the Foundation tab, the 3D view and Sheets. Sizes are typical, not engineered.'); } else render();
    },
    // ---- building sections ----
    async addSection() {
      const app = getApp(), ws = Object.values(app.view.project.walls); if (!ws.length) throw new Error('Draw walls first (Room > New room), then cut a section through them');
      const xs = ws.flatMap((w) => [w.start.x, w.end.x]), ys = ws.flatMap((w) => [w.start.y, w.end.y]), n = Object.keys(app.arch.sections).length;
      const letter = String.fromCharCode(65 + (n % 26)), mid = (a) => (Math.min(...a) + Math.max(...a)) / 2;
      const r = await askForm('Add a section', [
        { name: 'name', label: 'Name', value: `Section ${letter}-${letter}` },
        { name: 'axis', label: 'The cut runs', type: 'select', value: 'y', options: [['y', 'Left to right on the plan (across the house)'], ['x', 'Bottom to top on the plan (along the house)']] },
        { name: 'at', label: 'Position', value: fmt(mid(ys)), hint: 'Feet from the plan origin: the y of a left-to-right cut, or the x of a bottom-to-top cut' },
        { name: 'dir', label: 'Looking toward', type: 'select', value: '1', options: [['1', 'The top of the plan, or the right'], ['-1', 'The bottom of the plan, or the left']] },
      ], { ok: 'Add section' });
      if (!r) return;
      const at = parseLength(r.at, units()), id = app.addArch('sections', { name: r.name, axis: r.axis, at, dir: Number(r.dir) });
      ui.sectionId = id; ui.panes[ui.active] = 'section'; sel('sections', id); render(); toast('Section added: see it in the section view and on the Sections sheet. Stairs are not drawn in a section yet.');
    },
    // ---- materials ----
    async materials() {
      const app = getApp(), cur = app.materials.defaults;
      const opts = (groups) => [['', 'Plain colour'], ...MATERIALS.filter((m) => groups.includes(m.group)).map((m) => [m.id, m.name])];
      const r = await askForm('Materials', Object.entries(MATERIAL_CATEGORIES).map(([k, c]) => ({ name: k, label: c.label, type: 'select', value: cur[k] ?? '', options: opts(c.groups) })), { ok: 'Apply' });
      if (!r) return;
      app.setMaterialDefaults(Object.fromEntries(Object.keys(MATERIAL_CATEGORIES).filter((k) => r[k]).map((k) => [k, r[k]])));
      render(); toast('Materials applied. Open the 3D view to see them; patterns show in the app, the GLB file carries colour, roughness and metal.');
    },
    async selectionMaterial() {
      const app = getApp(), s = ui.selection;
      const target = s?.type === 'wall' ? ['wall', s.id, 'wall'] : s?.type === 'arch' && s.kind === 'roofs' ? ['roof', s.id, 'roof'] : s?.type === 'arch' && s.kind === 'stairs' ? ['stair', s.id, 'stair'] : null;
      if (!target) throw new Error('Select a wall, roof or stair first');
      const [kind, id, cat] = target, own = app.materials.overrides[`${kind}:${id}`] ?? '';
      const r = await askForm('Material of the selection', [{ name: 'm', label: MATERIAL_CATEGORIES[cat].label.replace(/ \(.*/, ''), type: 'select', value: own, options: [['', 'Same as the rest'], ...MATERIALS.filter((m) => MATERIAL_CATEGORIES[cat].groups.includes(m.group)).map((m) => [m.id, m.name])] }], { ok: 'Apply' });
      if (!r) return;
      app.setMaterialFor(kind, id, r.m); render();
    },
    // ---- levels ----
    async addLevel() {
      const app = getApp(), top = app.levels.at(-1);
      const r = await askForm('Add a level', [
        { name: 'name', label: 'Name', value: `Level ${app.levels.length + 1}` },
        { name: 'height', label: 'Wall height', value: fmt(top?.height ?? 8), hint: 'Floor to ceiling on the new level' },
        { name: 'copy', label: 'Start with', type: 'select', value: 'copy', options: [['copy', 'A copy of the walls below'], ['empty', 'An empty level']] },
      ], { ok: 'Add level' });
      if (!r) return;
      app.addLevel({ name: r.name, height: parseLength(r.height, units()), copyWalls: r.copy === 'copy' });
      ui.selection = null; render(); toast(`${r.name} added and ready to draw on. Stairs can now connect the levels (Build > Add stairs).`);
    },
    async levelSettings() {
      const app = getApp(), lv = app.levels.find((l) => l.id === app.activeLevel);
      const r = await askForm('Level settings', [
        { name: 'name', label: 'Name', value: lv.name },
        { name: 'height', label: 'Wall height', value: fmt(lv.height) },
        { name: 'floor', label: 'Floor thickness', value: fmt(lv.floorThickness), hint: 'The floor structure above this level: joists and subfloor' },
        ...(app.levels.length > 1 ? [{ name: 'del', label: 'Delete this level', type: 'select', value: 'no', options: [['no', 'No'], ['yes', 'Yes: with its walls, cabinets, stairs and framing']] }] : []),
      ], { ok: 'Save' });
      if (!r) return;
      if (r.del === 'yes') { app.removeLevel(lv.id); ui.selection = null; render(); toast(`${lv.name} deleted`); return; }
      app.updateLevel(lv.id, { name: r.name, height: parseLength(r.height, units()), floorThickness: parseLength(r.floor, units()) });
      render();
    },
    // ---- site ----
    async importSurvey() { document.getElementById('survey-open').click(); },
    async sitePad() {
      const app = getApp(), site = app.arch.site;
      if (!site.points.length) throw new Error('Import survey points first (Site > Import survey)');
      const room = rooms()[0], cur = site.pad;
      const r = await askForm('Building pad', [
        { name: 'room', label: 'Under', type: 'select', value: '0', options: rooms().length ? roomOptions() : [['-', 'No room yet']] },
        { name: 'elevation', label: 'Pad elevation (ft)', value: String(cur?.elevation ?? r2(site.points.reduce((a, p) => a + p.z, 0) / site.points.length)), hint: 'Finished floor level above the survey datum' },
        { name: 'interval', label: 'Contour interval (ft)', value: String(site.interval) },
      ], { ok: 'Set' });
      if (!r) return;
      const chosen = rooms()[Number(r.room)] ?? room;
      app.setSite({ interval: Number(r.interval), pad: chosen ? { polygon: chosen.footprint, elevation: Number(r.elevation) } : null });
      ui.planView = 'site'; render();
    },
    clearSite() { getApp().setSite({ points: [], pad: null }); toast('Survey points cleared'); },
  };

  // plan rectangle of a stair's floor opening, in feet
  function stairOpeningPlan(p) { return stairOpeningRect(p); }

  // click-to-place: the next plan click moves the thing to that point
  function placeClick(body, e) {
    const pl = ui.placing; ui.placing = null;
    if (!body._toWorld) return;
    const w = body._toWorld(e.clientX, e.clientY);
    run2(() => { getApp().updateArch(pl.kind, pl.id, { x: Math.round(w.x * 4) / 4, y: Math.round(w.y * 4) / 4 }); });
  }

  // ---- properties ----
  const input = (value, onchange, label) => h('input', { type: 'text', value, 'aria-label': label, onchange: (e) => run2(() => onchange(e.target.value)) });
  const pick = (value, options, onchange, label) => h('select', { 'aria-label': label, onchange: (e) => run2(() => onchange(e.target.value)) }, ...options.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) }, t)));
  const num = (v) => { const n = Number(v); if (!Number.isFinite(n)) throw new Error('Type a number'); return n; };
  const len = (v) => parseLength(v, units());
  const messages = (p) => [...p.problems.map((t) => h('p', { class: 'warn' }, t)), ...(p.notes ?? []).map((t) => h('p', { class: 'muted' }, t))];
  const del = (kind, id) => h('div', { class: 'btnrow' }, h('button', { class: 'danger', type: 'button', onclick: () => run2(() => { getApp().removeArch(kind, id); ui.selection = null; render(); }) }, 'Delete'));

  function stairProps(p) {
    const s = p.stair, up = (c) => getApp().updateArch('stairs', s.id, c);
    return [h('h3', {}, s.name), h('div', { class: 'kv' },
      ...field('Shape', pick(s.shape, [['straight', 'Straight'], ['L', 'L-shaped'], ['U', 'U-shaped']], (v) => up({ shape: v }), 'Shape')),
      ...field('Floor to floor', input(fmt(inchesToFeet(s.totalRise)), (v) => up({ totalRise: feetToInches(len(v)) }), 'Floor to floor')),
      ...field('Width (in)', input(String(s.width), (v) => up({ width: num(v) }), 'Stair width')),
      ...(s.shape !== 'straight' ? field('Turns', pick(s.turn, [['left', 'Left'], ['right', 'Right']], (v) => up({ turn: v }), 'Turn')) : []),
      ...field('Risers', input(s.risers ? String(s.risers) : '', (v) => up({ risers: v.trim() ? num(v) : 0 }), 'Number of risers (blank chooses)')),
      ...field('Tread depth (in)', input(s.treadDepth ? String(s.treadDepth) : '', (v) => up({ treadDepth: v.trim() ? num(v) : 0 }), 'Tread depth (blank chooses)')),
      ...field('Floor thickness (in)', input(String(s.floorThickness), (v) => up({ floorThickness: num(v) }), 'Floor thickness')),
      ...field('Position X', input(fmt(s.x), (v) => up({ x: len(v) }), 'Position x')), ...field('Position Y', input(fmt(s.y), (v) => up({ y: len(v) }), 'Position y')),
      ...field('Rotation', h('span', {}, h('input', { type: 'text', value: String(s.rotation), 'aria-label': 'Rotation in degrees', style: 'width:5em', onchange: (e) => run2(() => up({ rotation: num(e.target.value) })) }), h('button', { class: 'ghost', type: 'button', onclick: () => run2(() => up({ rotation: (s.rotation + 90) % 360 })) }, '+90'))),
    ),
    h('div', { class: 'kv result' }, ...field('Steps', h('strong', {}, p.summary)), ...field('Footprint', h('span', {}, `${fmt(inchesToFeet(p.footprint.width))} x ${fmt(inchesToFeet(p.footprint.length))}`)),
      ...field('Floor opening', h('span', {}, `${fmt(inchesToFeet(p.openingLength))} long at least (6 ft 8 in headroom)`)),
      ...field('Stringers', h('span', {}, `${p.lumber.stringers} x ${fmt(inchesToFeet(p.lumber.stringerLength))}`))),
    ...messages(p), h('div', { class: 'btnrow' }, h('button', { class: 'ghost', type: 'button', onclick: () => { ui.placing = { kind: 'stairs', id: s.id }; toast('Click the plan where the bottom step goes.'); } }, 'Place on plan')), del('stairs', s.id)];
  }
  function roofProps(p) {
    const r = p.roof, up = (c) => getApp().updateArch('roofs', r.id, c), q = p.quantities;
    return [h('h3', {}, r.name), h('div', { class: 'kv' },
      ...field('Type', pick(r.type, [['gable', 'Gable'], ['hip', 'Hip'], ['shed', 'Shed'], ['flat', 'Flat']], (v) => up({ type: v }), 'Roof type')),
      ...field('Pitch (in 12)', input(String(r.pitch), (v) => up({ pitch: num(v) }), 'Pitch')), ...field('Overhang (in)', input(String(r.overhang), (v) => up({ overhang: num(v), rakeOverhang: num(v) }), 'Overhang')),
      ...field('Wall height', input(fmt(r.plateHeight), (v) => up({ plateHeight: len(v) }), 'Wall height')), ...field('Rafter spacing (in)', input(String(r.spacing), (v) => up({ spacing: num(v) }), 'Rafter spacing')),
      ...field('Rafters', pick(r.rafterSize, Object.keys(LUMBER).map((k) => [k, k]), (v) => up({ rafterSize: v }), 'Rafter size')),
      ...(r.type === 'shed' ? field('Low edge', pick(r.shedLow, p.outline ? r.polygon.map((_, i) => [i, `Edge ${i + 1}`]) : [], (v) => up({ shedLow: num(v) }), 'Low edge')) : [])),
    ...(q ? [h('div', { class: 'kv result' }, ...field('Roof area', h('strong', {}, `${q.roofArea} sq ft (${q.squares} squares, ${q.squaresWithWaste} with ${Math.round(r.waste * 100)}% waste)`)),
      ...field('Ridge height', h('span', {}, `${fmt(q.ridgeHeight)} (${fmt(q.riseOverPlate)} above the walls, ${q.angle} degrees)`)),
      ...field('Ridge / hips', h('span', {}, `${fmt(q.ridgeLength)} / ${fmt(q.hipLength)}`)), ...field('Eaves / rakes', h('span', {}, `${fmt(q.eaveLength)} / ${fmt(q.rakeLength)}`)),
      ...field('Rafters', h('span', {}, `${q.rafters} pieces, ${fmt(q.rafterFeet)} total, longest ${fmt(q.longestRafter)}`)))] : []),
    ...messages(p), del('roofs', r.id)];
  }
  function floorProps(p) {
    const f = p.floor, up = (c) => getApp().updateArch('floors', f.id, c), t = p.totals;
    return [h('h3', {}, f.name), h('div', { class: 'kv' },
      ...field('For', pick(f.mode, [['floor', 'A floor'], ['ceiling', 'A ceiling']], (v) => up({ mode: v }), 'Floor or ceiling')),
      ...field('Lumber', pick(f.size, Object.keys(LUMBER).map((k) => [k, k]), (v) => up({ size: v }), 'Lumber')),
      ...field('Spacing (in)', pick(f.spacing, [['12', '12'], ['16', '16'], ['19.2', '19.2'], ['24', '24']], (v) => up({ spacing: num(v) }), 'Spacing')),
      ...field('Direction', pick(f.direction, [['auto', 'The short way'], ['x', 'Along x'], ['y', 'Along y']], (v) => up({ direction: v }), 'Joist direction')),
      ...field('Beams at (ft)', input(f.beams.map((b) => r2(b)).join(', '), (v) => up({ beams: v.split(/[,\s]+/).filter(Boolean).map(len) }), 'Beam positions across the span, feet from the first edge'))),
    ...(t ? [h('div', { class: 'kv result' }, ...field('Joists', h('strong', {}, `${t.joists} at ${f.spacing} in, ${fmt(t.spanOfJoists)} span`)), ...field('Also', h('span', {}, `${t.rim} rim, ${t.headers} headers, ${t.trimmers} trimmers, ${t.blocking} blocking`)),
      ...field('Lumber', h('span', {}, `${p.lumber.map((l) => `${l.count} x ${l.size} x ${l.stock}'`).join(', ')}`)), ...field('Board feet', h('span', {}, String(t.boardFeet))))] : []),
    ...messages(p), del('floors', f.id)];
  }
  function sectionProps(p) {
    const s = p.section, up = (c) => getApp().updateArch('sections', s.id, c);
    return [h('h3', {}, s.name), h('div', { class: 'kv' },
      ...field('Name', input(s.name, (v) => up({ name: v }), 'Section name')),
      ...field('Runs', pick(s.axis, [['y', 'Left to right'], ['x', 'Bottom to top']], (v) => up({ axis: v }), 'Direction of the cut')),
      ...field('Position', input(fmt(s.at), (v) => up({ at: len(v) }), 'Position of the cut')),
      ...field('Looking', pick(String(s.dir), [['1', 'Toward the top or right'], ['-1', 'Toward the bottom or left']], (v) => up({ dir: Number(v) }), 'Looking toward'))),
    h('div', { class: 'btnrow' }, h('button', { class: 'ghost', type: 'button', onclick: () => { ui.sectionId = s.id; ui.panes[ui.active] = 'section'; render(); } }, 'Show this section')), del('sections', s.id)];
  }
  function siteProps(site) {
    const t = site.terrain, up = (c) => getApp().setSite(c);
    const out = [h('h3', {}, 'Site and building pad'), h('div', { class: 'kv' }, ...field('Survey points', h('span', {}, String(t.points.length))), ...field('Contour interval (ft)', input(String(t.site.interval), (v) => up({ interval: num(v) }), 'Contour interval')))];
    if (t.range) out.push(h('div', { class: 'kv result' }, ...field('Elevations', h('span', {}, `${t.range.min} to ${t.range.max} ft`))));
    const pad = t.site.pad;
    if (pad) {
      out.push(h('div', { class: 'kv' }, ...field('Pad elevation (ft)', input(String(pad.elevation), (v) => up({ pad: { ...pad, elevation: num(v) } }), 'Pad elevation'))));
      const cf = site.cutFill; if (cf) out.push(h('div', { class: 'kv result' }, ...field('Cut', h('strong', {}, `${cf.cutYards} cu yd`)), ...field('Fill', h('strong', {}, `${cf.fillYards} cu yd`)), ...field('Net', h('span', {}, `${cf.netYards > 0 ? 'export' : 'import'} ${Math.abs(cf.netYards)} cu yd`)), ...field('Pad area', h('span', {}, `${cf.area} sq ft`))));
      if (site.drainage.length) out.push(h('table', { class: 'list' }, h('tr', {}, h('th', {}, 'Edge'), h('th', {}, 'Fall over 10 ft'), h('th', {}, '')), ...site.drainage.map((d) => h('tr', {}, h('td', {}, String(d.edge + 1)), h('td', {}, d.percent === null ? 'no data' : `${d.percent}%`), h('td', {}, d.ok === false ? 'check' : d.ok ? 'ok' : '')))));
    }
    return [...out, ...site.problems.map((t2) => h('p', { class: 'warn' }, t2)), ...site.notes.map((t2) => h('p', { class: 'muted' }, t2))];
  }

  function renderProps(box, s) {
    const arch = getApp().view.arch;
    let kids = null;
    if (s.kind === 'stairs') { const p = arch.stairs.find((x) => x.stair.id === s.id); if (p) kids = stairProps(p); }
    else if (s.kind === 'roofs') { const p = arch.roofs.find((x) => x.roof.id === s.id); if (p) kids = roofProps(p); }
    else if (s.kind === 'floors') { const p = arch.floors.find((x) => x.floor.id === s.id); if (p) kids = floorProps(p); }
    else if (s.kind === 'sections') { const p = arch.sections.find((x) => x.section.id === s.id); if (p) kids = sectionProps(p); }
    else if (s.kind === 'site') kids = siteProps(arch.site);
    if (!kids) return false;
    box.append(...kids); return true;
  }

  // what exists, as a list in the properties pane when nothing is selected
  function summary() {
    const arch = getApp().view.arch, rows = [];
    for (const p of arch.stairs) rows.push(['stairs', p.stair.id, p.stair.name, p.summary]);
    for (const p of arch.roofs) rows.push(['roofs', p.roof.id, p.roof.name, p.quantities ? `${p.roof.type} ${p.roof.pitch}:12, ${p.quantities.squares} squares` : 'needs a footprint']);
    for (const p of arch.floors) rows.push(['floors', p.floor.id, p.floor.name, p.totals ? `${p.totals.joists} x ${p.floor.size} @ ${p.floor.spacing}` : 'needs a rectangle']);
    for (const p of arch.sections) rows.push(['sections', p.section.id, p.section.name, `${p.section.axis === 'y' ? 'left to right' : 'bottom to top'} at ${fmt(p.section.at)}`]);
    if (arch.site.terrain.points.length) rows.push(['site', 'pad', 'Site', `${arch.site.terrain.points.length} survey points${arch.site.terrain.site.pad ? ', pad set' : ''}`]);
    if (arch.wallFraming) rows.push([null, 'wallframing', 'Wall framing', `${arch.wallFraming.totals.studs} studs, ${arch.wallFraming.totals.boardFeet} board ft`]);
    if (arch.foundation?.quantities) rows.push([null, 'foundation', 'Foundation', `${arch.foundation.settings.type}, ${arch.foundation.quantities.totalYards} cu yd`]);
    if (!rows.length) return null;
    return h('div', { class: 'archlist' }, h('h3', {}, 'Structure'), h('table', { class: 'list' }, ...rows.map(([kind, id, name, what]) => h('tr', kind ? { class: 'clickable', onclick: () => sel(kind, id) } : { class: 'clickable', onclick: () => { ui.planView = id; render(); } }, h('td', {}, name), h('td', { class: 'muted' }, what)))));
  }

  async function readSurvey(file) {
    const text = await file.text(), r = parsePoints(text);
    if (!r.points.length) throw new Error(`No survey points found in ${file.name}. Use one point per line: x, y, elevation (feet).`);
    getApp().setSite({ points: [...getApp().arch.site.points, ...r.points] });
    ui.planView = 'site'; render();
    toast(`${r.points.length} survey points added${r.skipped.length ? `; ${r.skipped.length} line${r.skipped.length > 1 ? 's were' : ' was'} not understood (first: line ${r.skipped[0].line})` : ''}`, r.skipped.length > 0);
  }

  return { commands, placeClick, renderProps, summary, readSurvey, stairOpeningPlan, planStair };
}
