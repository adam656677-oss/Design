// The interface for stairs, roofs, floor framing and the site: the commands (dialogs that add them), click-to-place, and the properties and summary panels.
// Kept apart from main.js: it gets what it needs from main through `env`. The engines are in src/arch/; nothing here does arithmetic beyond reading what they return.
import { planRoof } from '../src/arch/roof.js';
import { planeOf } from '../src/arch/dormers.js';
import { openingTypesFor } from '../src/core/openingLibrary.js';
import { porchRoofSpec } from '../src/arch/porch.js';
import { PAPERS, SCALES } from '../src/arch/annotations.js';
import { ROOM_USES, CEILING_KINDS, roomSchedule } from '../src/arch/roomProps.js';
import { openingGuardPoints } from '../src/arch/railings.js';
import { exteriorOutline } from '../src/arch/autoRoof.js';
import { allWallTypes, typeThicknessIn } from '../src/arch/wallTypes.js';
import { TEMPLATES, FINISHES } from '../src/furniture/furniture.js';
import { PLAY_TEMPLATES, PLAY_KINDS, AGE_GROUPS, SURFACES, EDGINGS, GUARDS, surfacingAround } from '../src/playground/playground.js';
import { GROUND_TYPES } from '../src/playground/access.js';
import { formatBearing } from '../src/site/property.js';
import { gridPoints, fetchElevations } from '../src/site/usgs.js';
import { aerialRequest } from '../src/site/aerial.js';
import { UTILITY_KINDS } from '../src/site/utilities.js';
import { PLANTS, PLANT_TYPES } from '../src/landscape/plants.js';
import { HARDSCAPE_TYPES, HARDSCAPE_MATERIALS, EDGE_MATERIALS } from '../src/landscape/hardscape.js';
import { BED_KINDS, COVERS, SEEDS } from '../src/landscape/beds.js';
import { FENCE_STYLES, isWall, fenceProfileSvg } from '../src/landscape/fences.js';
import { WATER_KINDS } from '../src/landscape/water.js';
import { HEAD_TYPES, PIPE_SIZES, PIPE_MATERIALS, PLANT_FACTORS } from '../src/landscape/irrigation.js';
import { LIGHT_TYPES, WIRE, TRANSFORMER_SIZES } from '../src/landscape/lighting.js';
import { STRUCTURE_TYPES, KITCHEN_ITEMS } from '../src/landscape/structures.js';
import { normalizeGrading } from '../src/site/grading.js';
import { DRAIN_KINDS } from '../src/site/drainage.js';
import { normalizeEarthwork } from '../src/site/earthwork.js';
import { DEVICE_TYPES, snapToWallFace } from '../src/arch/electrical.js';
import { projectCosts, parsePriceBook } from '../src/arch/costReport.js';
import { FIXTURES, RUN_KINDS, PIPE_SIZES as PLUMB_SIZES, sizeLabel } from '../src/arch/plumbing.js';
import { HVAC_TYPES, DUCT_KINDS, ROUND_SIZES } from '../src/arch/hvac.js';
import { bulgeThrough } from '../src/core/arcWalls.js';
import { PATTERNS, BASE_PROFILES, CROWN_PROFILES, normalizeFinish } from '../src/arch/finishes.js';
import { parsePointFile, guessOrder, ORDERS, parseLandXml, parseLas, moveNearOrigin } from '../src/site/surveyImport.js';
import { parseObj, parseGlb, fitModel, dxfTopView, MODEL_UNITS } from '../src/core/modelImport.js';
import { parseIfc, ifcToModel } from '../src/core/ifcRead.js';
import { parseDxf, dxfToWalls, dxfToPoints, feetPerUnit, DXF_UNITS } from '../src/core/dxf.js';
import { MATERIALS, MATERIAL_CATEGORIES } from '../src/core/materials.js';
import { planStair, stairOpeningPlan as stairOpeningRect } from '../src/arch/stairs.js';
import { LUMBER } from '../src/arch/joists.js';
import { feetToInches, inchesToFeet } from '../src/core/scale.js';
import { LAYER_KEYS } from '../src/arch/annotations.js';
import { PLAN_VIEWS, resolveView } from './planView.js';

const bbox = (poly) => ({
  x0: Math.min(...poly.map((p) => p.x)),
  y0: Math.min(...poly.map((p) => p.y)),
  x1: Math.max(...poly.map((p) => p.x)),
  y1: Math.max(...poly.map((p) => p.y)),
});
const rectPoly = (b) => [
  { x: b.x0, y: b.y0 },
  { x: b.x1, y: b.y0 },
  { x: b.x1, y: b.y1 },
  { x: b.x0, y: b.y1 },
];
const num0 = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error('Type a number');
  return n;
};
const r2 = (x) => Math.round(x * 100) / 100;

export function createArchUi(env) {
  const { getApp, ui, h, askForm, toast, parseLength, formatLength, render, select, field, run2, units, onPano = () => {} } = env;
  const fmt = (feet) => formatLength(feet, units());
  const rooms = () => getApp().view.rooms;
  const levelName = (id) => getApp().levels.find((l) => l.id === id)?.name ?? '';
  const roomOptions = () =>
    rooms().map((r, i) => [String(i), `${getApp().levels.length > 1 ? `${levelName(r.levelId)}: ` : ''}Room ${i + 1} (${Math.round(r.area)} sq ft)`]);
  const levelOf = (room) => getApp().levels.find((l) => l.id === room?.levelId) ?? getApp().levels[0];
  const needRoom = () => {
    if (!rooms().length) throw new Error('Draw a room first (Room > New room), then add this to it');
  };
  const sel = (kind, id) => select({ type: 'arch', kind, id });

  const commands = {
    // ---- stairs ----
    async addStair() {
      const r = await askForm(
        'Add stairs',
        [
          {
            name: 'shape',
            label: 'Shape',
            type: 'select',
            value: 'straight',
            options: [
              ['straight', 'Straight'],
              ['L', 'L-shaped (a landing and a turn)'],
              ['U', 'U-shaped (a landing and a return)'],
            ],
          },
          ...(getApp().levels.length > 1
            ? [
                {
                  name: 'from',
                  label: 'Climbs from',
                  type: 'select',
                  value: getApp().levels.some((l, i, a) => l.id === getApp().activeLevel && i < a.length - 1) ? getApp().activeLevel : '',
                  options: [
                    ['', 'Set the rise by hand'],
                    ...getApp()
                      .levels.slice(0, -1)
                      .map((l) => [l.id, `${l.name} to the level above`]),
                  ],
                },
              ]
            : []),
          {
            name: 'rise',
            label: 'Floor to floor',
            value: "9'",
            hint: "Finished floor to finished floor, for example 9' or 9' 1 1/8\". Ignored when it climbs between levels",
          },
          { name: 'width', label: 'Width (in)', value: '36', hint: 'Clear width of a flight; 36 in is the usual minimum' },
          {
            name: 'turn',
            label: 'Turns',
            type: 'select',
            value: 'left',
            options: [
              ['left', 'Left'],
              ['right', 'Right'],
            ],
          },
        ],
        { ok: 'Add stairs' },
      );
      if (!r) return;
      const app = getApp(),
        ws = Object.values(app.view.project.walls),
        at = ws.length
          ? { x: Math.min(...ws.flatMap((w) => [w.start.x, w.end.x])) + 1, y: Math.min(...ws.flatMap((w) => [w.start.y, w.end.y])) + 1 }
          : { x: 0, y: 0 };
      const id = app.addArch('stairs', {
        levelId: r.from ?? '',
        shape: r.shape,
        totalRise: feetToInches(parseLength(r.rise, units())),
        width: Number(r.width),
        turn: r.turn,
        x: at.x,
        y: at.y,
      });
      ui.placing = { kind: 'stairs', id };
      sel('stairs', id);
      toast('Click the plan where the bottom step goes. Esc leaves it where it is.');
    },
    // ---- roof ----
    async addRoof() {
      needRoom();
      const r = await askForm(
        'Add a roof',
        [
          {
            name: 'room',
            label: 'Over',
            type: 'select',
            value: String(
              Math.max(
                0,
                rooms().findIndex((r) => r.levelId === getApp().activeLevel),
              ),
            ),
            options: roomOptions(),
          },
          {
            name: 'type',
            label: 'Type',
            type: 'select',
            value: 'gable',
            options: [
              ['gable', 'Gable'],
              ['hip', 'Hip'],
              ['shed', 'Shed (one slope)'],
              ['flat', 'Flat'],
            ],
          },
          { name: 'pitch', label: 'Pitch (rise in 12)', value: '6', hint: '6 means 6 in of rise for every 12 in of run' },
          { name: 'overhang', label: 'Overhang (in)', value: '12' },
          {
            name: 'plate',
            label: 'Wall height to the roof',
            value: fmt(levelOf(rooms().find((r) => r.levelId === getApp().activeLevel)).height),
            hint: 'Floor to the top of the walls, where the roof starts',
          },
        ],
        { ok: 'Add roof' },
      );
      if (!r) return;
      const room = rooms()[Number(r.room)] ?? rooms()[0];
      let polygon = room.footprint,
        note = '';
      if (!planRoof({ polygon, type: 'hip' }).faces.length) {
        polygon = rectPoly(bbox(room.footprint));
        note = ' The room is not a simple shape, so the roof covers its bounding rectangle: give each wing its own roof for a closer fit.';
      }
      const id = getApp().addArch('roofs', {
        levelId: room.levelId,
        polygon,
        type: r.type,
        pitch: Number(r.pitch),
        overhang: Number(r.overhang),
        plateHeight: parseLength(r.plate, units()),
      });
      sel('roofs', id);
      ui.planView = 'roof';
      render();
      toast(`Roof added: see the Roof tab and the 3D view.${note}`);
    },
    // a roof over the whole house: the outline of the outside walls of a level, the overhang, and the edge trim
    async addAutoRoof() {
      const app = getApp(),
        walls = Object.values(app.view.project.walls);
      if (!walls.length) throw new Error('Draw walls first (Room > New room)');
      const stack = [...app.levels].sort((a, b) => a.elevation - b.elevation).filter((l) => l.kind !== 'basement'),
        top = stack.at(-1) ?? app.levels[0];
      const r = await askForm(
        'Roof over the house',
        [
          {
            name: 'level',
            label: 'On top of',
            type: 'select',
            value: top.id,
            options: app.levels.map((l) => [l.id, l.name]),
            hint: 'The roof follows the outside walls of this level',
          },
          {
            name: 'type',
            label: 'Type',
            type: 'select',
            value: 'hip',
            options: [
              ['gable', 'Gable'],
              ['hip', 'Hip'],
              ['shed', 'Shed (one slope)'],
              ['flat', 'Flat'],
            ],
          },
          { name: 'pitch', label: 'Pitch (rise in 12)', value: '6' },
          { name: 'overhang', label: 'Overhang (in)', value: '16', hint: 'How far the eaves reach past the outside of the walls' },
          {
            name: 'soffit',
            label: 'Soffit under the overhang',
            type: 'select',
            value: 'on',
            options: [
              ['on', 'Yes'],
              ['off', 'No'],
            ],
          },
          {
            name: 'fascia',
            label: 'Fascia board',
            type: 'select',
            value: 'on',
            options: [
              ['on', 'Yes'],
              ['off', 'No'],
            ],
          },
          {
            name: 'gutters',
            label: 'Gutters and downspouts',
            type: 'select',
            value: 'on',
            options: [
              ['on', 'Yes'],
              ['off', 'No'],
            ],
          },
        ],
        { ok: 'Add roof' },
      );
      if (!r) return;
      const lv = app.levels.find((l) => l.id === r.level),
        mine = walls.filter((w) => (w.level ?? app.levels[0].id) === lv.id),
        o = exteriorOutline(
          mine,
          app.view.rooms.filter((x) => (x.levelId ?? app.levels[0].id) === lv.id),
        );
      if (!o.ok) throw new Error(o.problems[0]);
      const id = app.addArch('roofs', {
        levelId: lv.id,
        polygon: o.polygon,
        type: r.type,
        pitch: Number(r.pitch),
        overhang: Number(r.overhang),
        rakeOverhang: Number(r.overhang),
        plateHeight: lv.height,
        trim: { soffit: r.soffit === 'on', fascia: r.fascia === 'on', gutters: r.gutters === 'on' },
      });
      const made = app.view.arch.roofs.find((x) => x.roof.id === id);
      sel('roofs', id);
      ui.planView = 'roof';
      render();
      toast(
        made?.ok
          ? `Roof added over ${lv.name}.${o.problems.length ? ` ${o.problems[0]}.` : ''} Fascia, soffit and gutter sizes are typical, not designed.`
          : `Roof added but the roof engine reports: ${made?.problems?.[0] ?? 'a problem'}`,
        !made?.ok,
      );
    },
    // ---- framing ----
    async addFraming() {
      needRoom();
      const stairs = getApp().view.arch.stairs;
      const r = await askForm(
        'Add joists',
        [
          { name: 'room', label: 'Over', type: 'select', value: '0', options: roomOptions() },
          {
            name: 'mode',
            label: 'For',
            type: 'select',
            value: 'floor',
            options: [
              ['floor', 'A floor'],
              ['ceiling', 'A ceiling'],
            ],
          },
          { name: 'size', label: 'Lumber', type: 'select', value: '2x10', options: Object.keys(LUMBER).map((k) => [k, k]) },
          {
            name: 'spacing',
            label: 'Spacing (in on centre)',
            type: 'select',
            value: '16',
            options: [
              ['12', '12'],
              ['16', '16'],
              ['19.2', '19.2'],
              ['24', '24'],
            ],
          },
          ...(stairs.length
            ? [
                {
                  name: 'stair',
                  label: 'Opening for stairs',
                  type: 'select',
                  value: '',
                  options: [['', 'None'], ...stairs.map((s) => [s.stair.id, s.stair.name])],
                },
              ]
            : []),
        ],
        { ok: 'Add joists' },
      );
      if (!r) return;
      const room = rooms()[Number(r.room)] ?? rooms()[0],
        rect = bbox(room.interior),
        openings = [];
      if (r.stair) {
        const sp = stairs.find((s) => s.stair.id === r.stair);
        if (sp) openings.push(stairOpeningPlan(sp));
      }
      const id = getApp().addArch('floors', { levelId: room.levelId, rect, mode: r.mode, size: r.size, spacing: Number(r.spacing), openings });
      sel('floors', id);
      ui.planView = 'framing';
      render();
      toast(`Joists laid out. See the Framing tab; the span check uses placeholder values, so confirm sizes before building.`);
    },
    // ---- wall framing and foundation ----
    async wallFramingSettings() {
      const app = getApp(),
        cur = app.arch.wallFraming;
      if (!Object.keys(app.view.project.walls).length) throw new Error('Draw walls first (Room > New room)');
      const r = await askForm(
        'Wall framing',
        [
          {
            name: 'on',
            label: 'Frame the walls',
            type: 'select',
            value: 'yes',
            options: [
              ['yes', 'Yes: studs, plates, headers and cripples'],
              ['no', 'No: turn it off'],
            ],
          },
          {
            name: 'size',
            label: 'Studs',
            type: 'select',
            value: cur.size,
            options: [
              ['2x4', '2x4 (3 1/2 in wall)'],
              ['2x6', '2x6 (5 1/2 in wall)'],
            ],
          },
          {
            name: 'spacing',
            label: 'Spacing (in on centre)',
            type: 'select',
            value: String(cur.spacing),
            options: [
              ['12', '12'],
              ['16', '16'],
              ['19.2', '19.2'],
              ['24', '24'],
            ],
          },
          {
            name: 'top',
            label: 'Top plate',
            type: 'select',
            value: cur.doubleTop ? 'double' : 'single',
            options: [
              ['double', 'Double'],
              ['single', 'Single'],
            ],
          },
        ],
        { ok: 'Apply' },
      );
      if (!r) return;
      app.setWallFraming({ on: r.on === 'yes', size: r.size, spacing: Number(r.spacing), doubleTop: r.top === 'double' });
      if (r.on === 'yes') {
        ui.planView = 'wallframing';
        render();
        toast('Walls framed. See the Wall framing tab and the 3D view. Header sizes use a placeholder table: confirm them for bearing walls.');
      } else render();
    },
    async sizeTables() {
      const app = getApp(),
        cur = app.view.arch.tables.settings,
        S = ['2x6', '2x8', '2x10', '2x12'],
        v = (x) => (x === undefined ? '' : String(x));
      const r = await askForm(
        'Size tables',
        [
          {
            name: 'mode',
            label: 'Use',
            type: 'select',
            value: cur.mode,
            options: [
              ['placeholder', 'The built-in round numbers (placeholders)'],
              ['mine', 'The tables I enter below'],
            ],
            hint: 'This app ships no code tables. Copy the numbers from the code book or your engineer; the sheets will say where they came from.',
          },
          {
            name: 'source',
            label: 'Source of my tables',
            value: cur.source,
            hint: 'For example: book, edition and table, or the engineer and the date of the letter',
          },
          ...S.map((s) => ({
            name: `f${s}`,
            label: `Floor joist ${s}: longest span (ft)`,
            value: v(cur.floor[s]),
            hint: s === '2x6' ? 'At 16 in on centre; other spacings scale from it. Leave empty for a size you do not allow' : undefined,
          })),
          ...S.map((s) => ({ name: `c${s}`, label: `Ceiling joist ${s}: longest span (ft)`, value: v(cur.ceiling[s]) })),
          ...S.map((s, i) => ({
            name: `h${s}`,
            label: `Header ${s} (doubled): widest opening (in)`,
            value: v(cur.headers.find((h) => h.size === s)?.span),
            hint: i === 0 ? 'Clear span the doubled header may cross; leave empty for a size you do not allow' : undefined,
          })),
        ],
        { ok: 'Apply' },
      );
      if (!r) return;
      app.setSizeTables({
        mode: r.mode,
        source: r.source,
        floor: Object.fromEntries(S.map((s) => [s, r[`f${s}`]])),
        ceiling: Object.fromEntries(S.map((s) => [s, r[`c${s}`]])),
        headers: S.map((s) => ({ size: s, span: r[`h${s}`] })),
      });
      render();
      const p = app.view.arch.tables.problems;
      toast(
        r.mode === 'mine'
          ? p.length
            ? p[0]
            : `Using your size tables (${app.view.arch.tables.settings.source}). Every span and header check now says so.`
          : 'Using the built-in placeholder numbers again.',
        p.length > 0 && r.mode === 'mine',
      );
    },
    async foundationSettings() {
      const app = getApp(),
        cur = app.arch.foundation;
      if (!Object.keys(app.view.project.walls).length) throw new Error('Draw walls first (Room > New room)');
      const r = await askForm(
        'Foundation',
        [
          {
            name: 'on',
            label: 'Foundation',
            type: 'select',
            value: 'yes',
            options: [
              ['yes', 'Add a foundation under the ground floor'],
              ['no', 'Turn it off'],
            ],
          },
          {
            name: 'type',
            label: 'Type',
            type: 'select',
            value: cur.type,
            options: [
              ['basement', 'Basement (for a level added as a basement)'],
              ['stem', 'Footing, stem wall and slab'],
              ['slab', 'Slab on grade with a thickened edge'],
              ['crawl', 'Footing and stem wall, crawl space'],
            ],
          },
          {
            name: 'fw',
            label: 'Footing width (in)',
            value: String(cur.footingWidth),
            hint: 'Typical 16 to 24 in. The soil and the load decide: this is not an engineered size.',
          },
          { name: 'fd', label: 'Footing depth (in)', value: String(cur.footingDepth) },
          { name: 'sh', label: 'Stem wall height (in)', value: String(cur.stemHeight), hint: 'From the top of the footing to the top of the stem' },
          {
            name: 'frost',
            label: 'Frost depth here (in)',
            value: String(cur.frostDepth),
            hint: 'Ask the building department: footings must be below it. The default is only a placeholder.',
          },
          {
            name: 'interior',
            label: 'Footings under inside walls',
            type: 'select',
            value: cur.interior ? 'yes' : 'no',
            options: [
              ['no', 'No, only the outside walls'],
              ['yes', 'Yes'],
            ],
          },
        ],
        { ok: 'Apply' },
      );
      if (!r) return;
      app.setFoundation({
        on: r.on === 'yes',
        type: r.type,
        footingWidth: num0(r.fw),
        footingDepth: num0(r.fd),
        stemHeight: num0(r.sh),
        frostDepth: num0(r.frost),
        interior: r.interior === 'yes',
      });
      if (r.on === 'yes') {
        ui.planView = 'foundation';
        render();
        toast('Foundation added. See the Foundation tab, the 3D view and Sheets. Sizes are typical, not engineered.');
      } else render();
    },
    // ---- chimneys and skylights ----
    async addChimney() {
      const { roofs, faceOpts, centre } = roofFaces();
      const r = await askForm(
        'Add a chimney',
        [
          { name: 'face', label: 'On', type: 'select', value: faceOpts[0][0], options: faceOpts },
          { name: 'width', label: 'Width', value: '2\'-6"' },
          { name: 'depth', label: 'Depth', value: "2'" },
          {
            name: 'base',
            label: 'Starts at',
            value: "0'",
            hint: "Height above the floor of the roof's level: lower it (a negative number such as -8') for a stack that starts at the foundation",
          },
        ],
        { ok: 'Add chimney' },
      );
      if (!r) return;
      const [roofId, edge] = r.face.split('|'),
        c = centre(roofs, roofId, edge);
      const id = getApp().addArch('chimneys', {
        roofId,
        x: c.x,
        y: c.y,
        width: parseLength(r.width, units()),
        depth: parseLength(r.depth, units()),
        base: parseLength(r.base, units()),
      });
      sel('chimneys', id);
      ui.planView = 'roof';
      render();
      toast('Chimney added: it ends 3 ft above the roof where it passes through and 2 ft above the roof within 10 ft. Move it with its Position boxes.');
    },
    async addSkylight() {
      const { roofs, faceOpts, centre } = roofFaces();
      const r = await askForm(
        'Add a skylight',
        [
          { name: 'face', label: 'On', type: 'select', value: faceOpts[0][0], options: faceOpts },
          { name: 'width', label: 'Width (across the slope)', value: "2'" },
          { name: 'length', label: 'Length (up the slope)', value: "3'" },
          {
            name: 'kind',
            label: 'Kind',
            type: 'select',
            value: 'fixed',
            options: [
              ['fixed', 'Fixed'],
              ['venting', 'Venting (opens)'],
            ],
          },
        ],
        { ok: 'Add skylight' },
      );
      if (!r) return;
      const [roofId, edge] = r.face.split('|'),
        c = centre(roofs, roofId, edge);
      const id = getApp().addArch('skylights', {
        roofId,
        x: c.x,
        y: c.y,
        width: parseLength(r.width, units()),
        length: parseLength(r.length, units()),
        kind: r.kind,
      });
      sel('skylights', id);
      ui.planView = 'roof';
      render();
      toast('Skylight added in the middle of that roof face. Move it with its Position boxes.');
    },
    // ---- dormers ----
    async addDormer() {
      const app = getApp(),
        roofs = app.view.arch.roofs.filter((r) => r.faces?.length);
      if (!roofs.length) throw new Error('Add a roof first (Build > Add roof), then put a dormer on it');
      const compass = (f) => {
        const pl = f.plane ?? planeOf(f.poly3);
        const g = Math.hypot(pl.A, pl.B);
        if (g < 1e-6) return '';
        const dx = -pl.A / g,
          dy = -pl.B / g;
        return Math.abs(dy) >= Math.abs(dx) ? (dy < 0 ? 'south' : 'north') : dx < 0 ? 'west' : 'east';
      };
      const faceOpts = roofs.flatMap((r) =>
        r.faces
          .filter((f) => compass(f))
          .map((f, i) => [
            `${r.roof.id}|${f.edge}`,
            `${r.roof.name}: the ${compass(f)}-facing slope${r.faces.filter((x) => compass(x) === compass(f)).length > 1 ? ` (${i + 1})` : ''}`,
          ]),
      );
      if (!faceOpts.length) throw new Error('These roofs are flat: a dormer needs a slope to stand on');
      const r = await askForm(
        'Add a dormer',
        [
          { name: 'face', label: 'On', type: 'select', value: faceOpts[0][0], options: faceOpts },
          {
            name: 'type',
            label: 'Kind',
            type: 'select',
            value: 'gable',
            options: [
              ['gable', 'Gable (a gabled roof across the front)'],
              ['shed', 'Shed (one sloping roof, a taller front wall)'],
              ['hip', 'Hip (the front slopes back too)'],
            ],
          },
          { name: 'width', label: 'Width', value: "4'" },
          { name: 'wall', label: 'Front wall height', value: "3'", hint: 'From the roof surface to the dormer eave. The window sits in this wall' },
          { name: 'win', label: 'Window', type: 'select', value: 'win-dh-3048', options: openingTypesFor('window').map((x) => [x.id, x.name]) },
        ],
        { ok: 'Add dormer' },
      );
      if (!r) return;
      const [roofId, edge] = r.face.split('|'),
        rp = roofs.find((x) => x.roof.id === roofId),
        face = rp.faces.find((f) => String(f.edge) === edge),
        c = face.poly2.reduce((a, q) => ({ x: a.x + q.x / face.poly2.length, y: a.y + q.y / face.poly2.length }), { x: 0, y: 0 });
      const pl = face.plane ?? planeOf(face.poly3),
        g = Math.hypot(pl.A, pl.B),
        P = { x: c.x + (-pl.A / g) * 1.5, y: c.y + (-pl.B / g) * 1.5 }; // a little downhill of the middle of the face
      const id = app.addArch('dormers', {
        type: r.type,
        wallHeight: r.type === 'shed' ? Math.max(parseLength(r.wall, units()), 3.5) : parseLength(r.wall, units()),
        roofId,
        x: Math.round(P.x * 4) / 4,
        y: Math.round(P.y * 4) / 4,
        width: parseLength(r.width, units()),
        windowType: r.win,
      });
      sel('dormers', id);
      ui.planView = 'roof';
      render();
      toast('Dormer added. Move it with its Position boxes, and check Checks if it runs off the roof face.');
    },
    // ---- decks and porches ----
    async addDeck() {
      const app = getApp(),
        ws = Object.values(app.view.project.walls);
      if (!ws.length) throw new Error('Draw walls first (Room > New room), then add a deck beside them');
      const lv = app.levels.find((l) => l.id === app.activeLevel) ?? app.levels[0],
        mine = ws.filter((w) => (w.level ?? app.levels[0].id) === lv.id);
      const xs = mine.flatMap((w) => [w.start.x, w.end.x]),
        ys = mine.flatMap((w) => [w.start.y, w.end.y]);
      const r = await askForm(
        'Add a deck or porch',
        [
          {
            name: 'kind',
            label: 'It is',
            type: 'select',
            value: 'deck',
            options: [
              ['deck', 'An open deck'],
              ['porch', 'A porch (add a roof over it afterwards)'],
            ],
          },
          {
            name: 'side',
            label: 'Beside the house on its',
            type: 'select',
            value: 'south',
            options: [
              ['south', 'South side (bottom of the plan)'],
              ['north', 'North side (top)'],
              ['east', 'East side (right)'],
              ['west', 'West side (left)'],
            ],
          },
          { name: 'width', label: 'Along the house', value: "16'", hint: 'Length of the side that runs along the house wall' },
          { name: 'depth', label: 'Out from the house', value: "12'" },
          {
            name: 'drop',
            label: 'Surface to the ground',
            value: "3'",
            hint: 'How far the surface stands above the ground; the deck surface is set an inch under the floor of the level',
          },
          {
            name: 'rail',
            label: 'Railing',
            type: 'select',
            value: 'on',
            options: [
              ['on', 'Railing on every open side'],
              ['off', 'No railing'],
            ],
          },
        ],
        { ok: 'Add' },
      );
      if (!r) return;
      const w = parseLength(r.width, units()),
        dpt = parseLength(r.depth, units()),
        mx = (Math.min(...xs) + Math.max(...xs)) / 2,
        my = (Math.min(...ys) + Math.max(...ys)) / 2;
      const rect = {
        south: { x0: mx - w / 2, x1: mx + w / 2, y0: Math.min(...ys) - dpt, y1: Math.min(...ys) },
        north: { x0: mx - w / 2, x1: mx + w / 2, y0: Math.max(...ys), y1: Math.max(...ys) + dpt },
        east: { y0: my - w / 2, y1: my + w / 2, x0: Math.max(...xs), x1: Math.max(...xs) + dpt },
        west: { y0: my - w / 2, y1: my + w / 2, x0: Math.min(...xs) - dpt, x1: Math.min(...xs) },
      }[r.side];
      const opposite = { south: 'north', north: 'south', east: 'west', west: 'east' }[r.side];
      const id = app.addArch('decks', { kind: r.kind, rect, ledger: opposite, groundDrop: parseLength(r.drop, units()), railing: { on: r.rail === 'on' } });
      sel('decks', id);
      ui.planView = 'decks';
      render();
      toast(`${r.kind === 'porch' ? 'Porch' : 'Deck'} added: see the Decks tab and the 3D view. Sizes and spans use placeholder values: have it checked.`);
    },
    // ---- wall types ----
    async wallTypes() {
      const app = getApp();
      if (!Object.keys(app.view.project.walls).length) throw new Error('Draw walls first (Room > New room)');
      const types = allWallTypes(app.view.arch.wallTypes),
        opt = (kind) => [
          ['', 'Leave as they are'],
          ...types.filter((x) => !kind || x.kind === kind).map((x) => [x.id, `${x.label} (${Math.round(typeThicknessIn(x) * 1000) / 1000} in)`]),
        ];
      const levels = app.levels.length > 1 ? [['', 'All levels'], ...app.levels.map((l) => [l.id, l.name])] : [['', 'The whole house']];
      const r = await askForm(
        'Wall types',
        [
          {
            name: 'exterior',
            label: 'Outside walls',
            type: 'select',
            value: 'ext-2x6-siding',
            options: opt('exterior'),
            hint: 'An outside wall has no room on one side. The wall line stays in the middle of the new thickness, so the rooms get a little smaller.',
          },
          { name: 'interior', label: 'Inside walls', type: 'select', value: 'int-2x4', options: opt('interior') },
          { name: 'level', label: 'Apply to', type: 'select', value: app.levels.length > 1 ? app.activeLevel : '', options: levels },
        ],
        { ok: 'Apply' },
      );
      if (!r) return;
      app.setWallTypes({ exterior: r.exterior || null, interior: r.interior || null, levelId: r.level || null });
      render();
      toast(
        'Wall types applied: the walls have their real thickness, and the 3D view and the GLB show the layers with their own materials. Layer sizes are the usual nominal ones: set them from your own wall sections.',
      );
    },
    async customWallType() {
      const app = getApp(),
        mats = MATERIALS.filter((m) => m.group === 'wall').map((m) => [m.id, m.name]);
      const r = await askForm(
        'Custom wall type',
        [
          { name: 'label', label: 'Name', value: 'My exterior wall' },
          { name: 'outer', label: 'Outside finish', type: 'select', value: 'siding-white', options: [['', 'None'], ...mats] },
          { name: 'outerT', label: 'Outside finish thickness (in)', value: '0.5' },
          {
            name: 'stud',
            label: 'Studs',
            type: 'select',
            value: '2x6',
            options: [
              ['2x4', '2x4 (3 1/2 in)'],
              ['2x6', '2x6 (5 1/2 in)'],
              ['2x8', '2x8 (7 1/4 in)'],
            ],
          },
          { name: 'sheath', label: 'Sheathing and air space (in)', value: '0.5', hint: 'Between the outside finish and the studs; 0 for none' },
          { name: 'inner', label: 'Inside finish thickness (in)', value: '0.5' },
        ],
        { ok: 'Create' },
      );
      if (!r) return;
      const depth = { '2x4': 3.5, '2x6': 5.5, '2x8': 7.25 }[r.stud],
        n = (v) => {
          const x = Number(v);
          if (!Number.isFinite(x) || x < 0) throw new Error('Type thicknesses as numbers of inches');
          return x;
        };
      const layers = [
        ...(r.outer && n(r.outerT) > 0
          ? [{ name: MATERIALS.find((m) => m.id === r.outer)?.name ?? 'Finish', thickness: n(r.outerT), role: 'outer', material: r.outer }]
          : []),
        ...(n(r.sheath) > 0 ? [{ name: 'Sheathing', thickness: n(r.sheath), role: 'core', material: 'lumber' }] : []),
        { name: `${r.stud} studs`, thickness: depth, role: 'core', material: 'lumber', stud: r.stud },
        ...(n(r.inner) > 0 ? [{ name: 'Drywall', thickness: n(r.inner), role: 'inner', material: 'paint-white' }] : []),
      ];
      const id = app.addWallType({ label: r.label, kind: 'exterior', layers });
      toast(
        `Wall type "${r.label}" added (${Math.round(typeThicknessIn(app.wallTypeList.find((x) => x.id === id)) * 1000) / 1000} in). Choose it in Build > Wall types or in a wall's properties.`,
      );
      render();
    },
    // ---- porches ----
    async addPorchRoof() {
      const app = getApp(),
        decks = app.view.arch.decks.filter((x) => x.rect);
      if (!decks.length) throw new Error('Add a deck or porch first (Build > Add deck or porch)');
      const r = await askForm(
        'Roof and columns for a porch',
        [
          { name: 'deck', label: 'Over', type: 'select', value: decks[0].deck.id, options: decks.map((x) => [x.deck.id, x.deck.name]) },
          {
            name: 'type',
            label: 'Roof',
            type: 'select',
            value: 'shed',
            options: [
              ['shed', 'Lean-to against the house (shed)'],
              ['hip', 'Hip'],
              ['gable', 'Gable'],
            ],
          },
          {
            name: 'pitch',
            label: 'Pitch (rise in 12)',
            value: '3',
            hint: 'A lean-to is limited by the height of the wall it meets; the pitch is lowered if it has to be',
          },
          { name: 'overhang', label: 'Overhang (in)', value: '12' },
          {
            name: 'columns',
            label: 'Columns',
            type: 'select',
            value: 'on',
            options: [
              ['on', 'Along the open edge'],
              ['off', 'None'],
            ],
          },
        ],
        { ok: 'Add' },
      );
      if (!r) return;
      const dk = decks.find((x) => x.deck.id === r.deck).deck,
        lv = app.levels.find((l) => l.id === dk.levelId) ?? app.levels[0],
        spec = porchRoofSpec(dk, lv.height, { type: r.type, pitch: Number(r.pitch), overhang: Number(r.overhang) });
      if (!spec.ok) throw new Error(spec.problems[0]);
      const rid = app.addArch('roofs', {
        levelId: lv.id,
        name: `${dk.name} roof`,
        polygon: spec.polygon,
        type: r.type,
        pitch: spec.pitch,
        overhang: spec.overhang,
        rakeOverhang: spec.rake,
        plateHeight: spec.columnTop,
        shedLow: spec.shedLow,
        trim: { fascia: true, soffit: false, gutters: false },
      });
      app.updateArch('decks', dk.id, { columns: { on: r.columns === 'on', size: dk.columns.size, spacing: dk.columns.spacing, top: spec.columnTop } });
      sel('roofs', rid);
      ui.planView = 'architecture';
      render();
      toast(`Porch roof added.${spec.notes.length ? ` ${spec.notes[0]}.` : ''} Columns, roof and fastening are not designed here.`);
    },
    // ---- annotations and sheet setup ----
    async autoDimension() {
      const app = getApp();
      const r = await askForm(
        'Automatic dimensions',
        [
          {
            name: 'what',
            label: 'Dimension',
            type: 'select',
            value: 'both',
            options: [
              ['both', 'Outside and inside'],
              ['outside', 'Outside only'],
              ['inside', 'Inside only (rooms)'],
            ],
          },
          {
            name: 'openings',
            label: 'Doors and windows',
            type: 'select',
            value: 'yes',
            options: [
              ['yes', 'To the centre of each'],
              ['no', 'Leave them out'],
            ],
          },
        ],
        { ok: 'Dimension this level' },
      );
      if (!r) return;
      let n = 0;
      run2(() => {
        n = app.autoDimension({ outside: r.what !== 'inside', inside: r.what !== 'outside', openings: r.openings === 'yes' });
      });
      toast(`${n} dimension strings on this level. Run it again after changes to replace them; dimensions you drew stay.`);
      render();
    },
    async addDimension() {
      ui.placing = { kind: 'annotations', mode: 'dimension', pts: [] };
      ui.planView = 'all';
      ui.panes[ui.active] = 'plan';
      render();
      toast('Click the first point on the plan (it snaps to a wall corner), then the second. Esc cancels.');
    },
    async layerSets() {
      const app = getApp(),
        cur = resolveView(ui.planView, app.view.arch),
        sets = Object.entries(app.view.arch.layerSets ?? {});
      const r = await askForm(
        'Layer set',
        [
          { name: 'name', label: 'Name', value: '', hint: 'Saved with the project; it shows in the plan view menu as "Set: name"' },
          ...Object.entries(LAYER_KEYS).map(([k, label]) => ({
            name: `l_${k}`,
            label,
            type: 'select',
            value: cur[k] ? 'on' : 'off',
            options: [
              ['on', 'Show'],
              ['off', 'Hide'],
            ],
          })),
          ...(sets.length
            ? [{ name: 'remove', label: 'Or delete a saved set', type: 'select', value: '', options: [['', 'None'], ...sets.map(([id, v]) => [id, v.name])] }]
            : []),
        ],
        { ok: 'Save' },
      );
      if (!r) return;
      if (r.remove) {
        run2(() => app.removeLayerSet(r.remove));
        if (ui.planView === `set:${r.remove}`) ui.planView = 'all';
        toast('Layer set deleted.');
        return render();
      }
      let id = null;
      run2(() => {
        id = app.saveLayerSet(r.name, Object.fromEntries(Object.keys(LAYER_KEYS).map((k) => [k, r[`l_${k}`] === 'on'])));
      });
      if (id) ui.planView = `set:${id}`;
      toast(`Layer set "${r.name}" saved and shown. Pick it in the plan's Show menu, or for the floor plan sheets in Sheet setup.`);
      render();
    },
    async addRevision() {
      const app = getApp();
      const r = await askForm(
        'New revision',
        [
          { name: 'date', label: 'Date', value: new Date().toISOString().slice(0, 10), hint: 'YYYY-MM-DD' },
          { name: 'description', label: 'What changed', value: '' },
          { name: 'by', label: 'By', value: '' },
        ],
        { ok: 'Add' },
      );
      if (!r) return;
      let n = 0;
      run2(() => {
        n = app.addRevision({ date: r.date, description: r.description, by: r.by });
      });
      toast(`Revision ${n} added: it shows in every title block and in the list on the cover. Mark what changed with Revision cloud.`);
    },
    async addDetail() {
      const r = await askForm(
        'Detail callout',
        [{ name: 'title', label: 'Title', value: 'Detail', hint: 'Drawn larger on a Details sheet, numbered to match' }],
        {
          ok: 'Then click the centre and the edge',
        },
      );
      if (!r) return;
      ui.placing = { kind: 'annotations', mode: 'detail', pts: [], text: String(r.title) };
      ui.panes[ui.active] = 'plan';
      toast('Click the centre of the part to show larger, then a point on the edge of the circle. Esc cancels.');
      render();
    },
    async addCloud() {
      const revs = getApp().arch.revisions ?? [];
      const r = await askForm(
        'Revision cloud',
        [
          {
            name: 'rev',
            label: 'Revision',
            value: String(revs.at(-1)?.number ?? 1),
            hint: revs.length ? '' : 'Add the revision with New revision too, so it is listed',
          },
        ],
        { ok: 'Then click two corners' },
      );
      if (!r) return;
      ui.placing = { kind: 'annotations', mode: 'cloud', pts: [], text: String(r.rev) };
      ui.panes[ui.active] = 'plan';
      toast('Click one corner of the cloud, then the opposite corner. Esc cancels.');
      render();
    },
    async addNote() {
      const r = await askForm(
        'Note',
        [
          { name: 'text', label: 'Text', value: '', hint: 'Use \\n for a new line' },
          {
            name: 'size',
            label: 'Size',
            type: 'select',
            value: 'M',
            options: [
              ['S', 'Small'],
              ['M', 'Medium'],
              ['L', 'Large'],
            ],
          },
        ],
        { ok: 'Place' },
      );
      if (!r) return;
      if (!String(r.text).trim()) throw new Error('Type some text');
      ui.placing = { kind: 'annotations', mode: 'text', pts: [], text: String(r.text).replace(/\\n/g, '\n') };
      ui.planView = 'all';
      ui.panes[ui.active] = 'plan';
      render();
      toast('Click the plan where the note goes. Esc cancels.');
    },
    async addLeader() {
      const r = await askForm('Leader', [{ name: 'text', label: 'Text', value: '' }], { ok: 'Place' });
      if (!r) return;
      if (!String(r.text).trim()) throw new Error('Type some text');
      ui.placing = { kind: 'annotations', mode: 'leader', pts: [], text: String(r.text) };
      ui.planView = 'all';
      ui.panes[ui.active] = 'plan';
      render();
      toast('Click the thing the arrow points at, then where the note goes. Esc cancels.');
    },
    async addNorthArrow() {
      const r = await askForm(
        'North arrow',
        [
          {
            name: 'angle',
            label: 'Direction of north on the plan (degrees)',
            value: '0',
            hint: '0 means north is the top of the plan; 90 means it points right',
          },
        ],
        { ok: 'Place' },
      );
      if (!r) return;
      ui.placing = { kind: 'annotations', mode: 'north', pts: [], angle: Number(r.angle) || 0 };
      ui.planView = 'all';
      ui.panes[ui.active] = 'plan';
      render();
      toast('Click the plan where the north arrow goes. Esc cancels.');
    },
    async sheetSetup() {
      const app = getApp(),
        cur = app.arch.sheet;
      const r = await askForm(
        'Sheet setup',
        [
          {
            name: 'paper',
            label: 'Paper',
            type: 'select',
            value: cur.paper,
            options: Object.entries(PAPERS).map(([k, v]) => [k, v.label]),
            hint: 'Landscape. Printing from the browser or Electron uses this size for the PDF.',
          },
          {
            name: 'scale',
            label: 'Floor plan scale',
            type: 'select',
            value: cur.scale,
            options: Object.entries(SCALES).map(([k, v]) => [k, v.label]),
            hint: 'A plan that does not fit the sheet at this scale is drawn to fit, and the sheet says so',
          },
          {
            name: 'labels',
            label: 'Part labels for the shop',
            type: 'select',
            value: cur.labels ? 'yes' : 'no',
            options: [
              ['no', 'No'],
              ['yes', 'Yes: a label for every part of the shop-built cabinets'],
            ],
          },
          {
            name: 'planView',
            label: 'Floor plan sheets show',
            type: 'select',
            value: cur.planView ?? 'all',
            options: [
              ...Object.entries(PLAN_VIEWS).map(([k, v]) => [k, v.label]),
              ...Object.entries(app.view.arch.layerSets ?? {}).map(([id, v]) => [`set:${id}`, `Set: ${v.name}`]),
            ],
          },
          {
            name: 'walls',
            label: 'Walls on the plans',
            type: 'select',
            value: cur.walls ?? 'layers',
            options: [
              ['layers', 'Layers, hatched by material'],
              ['poche', 'Solid (poche)'],
            ],
          },
        ],
        { ok: 'Apply' },
      );
      if (!r) return;
      app.setSheetSetup({ paper: r.paper, scale: r.scale, walls: r.walls, planView: r.planView, labels: r.labels === 'yes' });
      toast(`Sheets are ${PAPERS[r.paper].label}, floor plans at ${SCALES[r.scale].label}. Open Presentation > Sheets to see them.`);
      render();
    },
    // ---- rooms ----
    async roomFinishes() {
      const app = getApp(),
        rooms = app.view.rooms;
      if (!rooms.length) throw new Error('Draw walls that close into a room first (Room > New room)');
      const rows = roomSchedule(rooms, app.levels);
      const pick1 = await askForm(
        'Room finishes',
        [
          {
            name: 'room',
            label: 'Which room',
            type: 'select',
            value: '0',
            options: rows.map((r, i) => [String(i), `${r.name} (${r.level}, ${r.area} sq ft)`]),
          },
        ],
        { ok: 'Next' },
      );
      if (!pick1) return;
      const room = rooms[Number(pick1.room)],
        f = normalizeFinish(room.props?.finish ?? {});
      const r = await askForm(
        `Finishes: ${rows[Number(pick1.room)].name}`,
        [
          {
            name: 'pattern',
            label: 'Floor tile',
            type: 'select',
            value: f.pattern ?? '',
            options: [['', 'Not tiled'], ...Object.entries(PATTERNS).map(([k, v]) => [k, v.label])],
          },
          { name: 'tileW', label: 'Tile width (in)', value: String(f.tileW) },
          { name: 'tileL', label: 'Tile length (in)', value: String(f.tileL) },
          { name: 'grout', label: 'Grout joint (in)', value: String(f.grout) },
          { name: 'tilesPerBox', label: 'Tiles in a box (0 if not known)', value: String(f.tilesPerBox) },
          { name: 'wallColor', label: 'Wall paint colour (#rrggbb, blank for none)', value: f.wallColor ?? '' },
          { name: 'ceilingColor', label: 'Ceiling paint colour (#rrggbb, blank for none)', value: f.ceilingColor ?? '' },
          { name: 'coats', label: 'Coats', value: String(f.coats) },
          { name: 'base', label: 'Baseboard', type: 'select', value: f.base, options: Object.entries(BASE_PROFILES) },
          { name: 'baseHeight', label: 'Baseboard height (in)', value: String(f.baseHeight) },
          { name: 'crown', label: 'Crown', type: 'select', value: f.crown, options: Object.entries(CROWN_PROFILES) },
        ],
        { ok: 'Apply' },
      );
      if (!r) return;
      run2(() =>
        app.setRoomProps(room.key, {
          finish: {
            pattern: r.pattern || null,
            tileW: num(r.tileW),
            tileL: num(r.tileL),
            grout: num(r.grout),
            tilesPerBox: num(r.tilesPerBox),
            wallColor: r.wallColor.trim() || null,
            ceilingColor: r.ceilingColor.trim() || null,
            coats: num(r.coats),
            base: r.base,
            baseHeight: num(r.baseHeight),
            crown: r.crown,
          },
        }),
      );
      ui.planView = 'finishes';
      const row = getApp().view.arch.finishes?.rows.find((x) => x.name === (room.props?.name || x.name));
      toast(
        row?.tiles
          ? `${row.tiles.full} full and ${row.tiles.cut} cut tiles: order ${row.tiles.tiles}${row.tiles.boxes ? ` (${row.tiles.boxes} boxes)` : ''}. See the Finish schedule sheet.`
          : 'Saved. See the Finish schedule sheet.',
      );
      render();
    },
    async roomProperties() {
      const app = getApp(),
        rooms = app.view.rooms;
      if (!rooms.length) throw new Error('Draw walls that close into a room first (Room > New room)');
      const rows = roomSchedule(rooms, app.levels),
        floorMats = MATERIALS.filter((m) => m.group === 'floor').map((m) => [m.id, m.name]);
      const pick1 = await askForm(
        'Room properties',
        [
          {
            name: 'room',
            label: 'Which room',
            type: 'select',
            value: String(
              Math.max(
                0,
                rooms.findIndex((r) => r.levelId === app.activeLevel),
              ),
            ),
            options: rows.map((r, i) => [String(i), `${r.name} (${r.level}, ${r.area} sq ft)`]),
          },
        ],
        { ok: 'Next' },
      );
      if (!pick1) return;
      const room = rooms[Number(pick1.room)],
        p = room.props ?? {},
        row = rows[Number(pick1.room)];
      const r = await askForm(
        `Properties of ${row.name}`,
        [
          { name: 'name', label: 'Name', value: p.name ?? '', hint: 'Shows on the plan, the schedule and the 3D floor' },
          {
            name: 'use',
            label: 'Use',
            type: 'select',
            value: p.use ?? 'other',
            options: Object.entries(ROOM_USES).map(([k, v]) => [k, v.label]),
            hint: 'A room with a use is checked: bedroom escape window, habitable room size and ceiling height',
          },
          { name: 'floor', label: 'Floor finish', type: 'select', value: p.floor ?? '', options: [['', 'None'], ...floorMats] },
          { name: 'ceilingKind', label: 'Ceiling', type: 'select', value: p.ceilingKind ?? 'flat', options: Object.entries(CEILING_KINDS) },
          { name: 'ceilingHeight', label: 'Ceiling height', value: p.ceilingHeight ? fmt(p.ceilingHeight) : '', hint: "Empty uses the level's wall height" },
          { name: 'trayInset', label: 'Tray: inset from the walls (ft)', value: String(p.trayInset ?? 1.5) },
          { name: 'trayRise', label: 'Tray: rise (in)', value: String(p.trayRise ?? 12) },
          { name: 'cofferSpacing', label: 'Coffers: beam spacing (ft)', value: String(p.cofferSpacing ?? 4) },
          {
            name: 'peakHeight',
            label: 'Vaulted or cathedral: peak height',
            value: p.peakHeight ? fmt(p.peakHeight) : '',
            hint: 'Empty is 4 ft above the walls',
          },
        ],
        { ok: 'Apply' },
      );
      if (!r) return;
      app.setRoomProps(room.key, {
        name: r.name,
        use: r.use,
        floor: r.floor,
        ceilingKind: r.ceilingKind,
        ceilingHeight: String(r.ceilingHeight).trim() ? parseLength(r.ceilingHeight, units()) : null,
        trayInset: num(r.trayInset),
        trayRise: num(r.trayRise),
        cofferSpacing: num(r.cofferSpacing),
        peakHeight: String(r.peakHeight).trim() ? parseLength(r.peakHeight, units()) : null,
      });
      render();
      toast(
        `${r.name || row.name} saved. ${r.use !== 'other' ? 'Its checks are in the Checks list. ' : ''}Room minimums are common starting values, not your code.`,
      );
    },
    // ---- railings ----
    async addStairRailing() {
      const app = getApp(),
        stairs = app.view.arch.stairs;
      if (!stairs.length) throw new Error('Add a stair first (Build > Add stair)');
      const r = await askForm(
        'Stair railing',
        [
          { name: 'stair', label: 'Stair', type: 'select', value: stairs[0].stair.id, options: stairs.map((s) => [s.stair.id, s.stair.name]) },
          {
            name: 'side',
            label: 'On',
            type: 'select',
            value: 'both',
            options: [
              ['both', 'Both sides'],
              ['a', 'First side'],
              ['b', 'Second side'],
            ],
          },
          { name: 'height', label: 'Rail height above the nosing line (in)', value: '36', hint: '34 to 38 in is the usual range' },
          {
            name: 'guard',
            label: 'Also a guard round the stair well upstairs',
            type: 'select',
            value: 'yes',
            options: [
              ['yes', 'Yes'],
              ['no', 'No'],
            ],
          },
        ],
        { ok: 'Add' },
      );
      if (!r) return;
      const sp = stairs.find((s) => s.stair.id === r.stair),
        id = app.addArch('railings', {
          kind: 'stair',
          stairId: sp.stair.id,
          levelId: sp.stair.levelId || app.levels[0].id,
          side: r.side,
          height: Number(r.height),
        });
      let note = '';
      if (r.guard === 'yes') {
        const above = app.levels.slice().sort((a, b) => a.elevation - b.elevation),
          i = above.findIndex((l) => l.id === (sp.stair.levelId || app.levels[0].id)),
          up = above[i + 1];
        if (up) {
          app.addArch('railings', { kind: 'guard', name: 'Stair well guard', levelId: up.id, points: openingGuardPoints(sp), height: 36 });
          note = ' A guard goes round the stair well upstairs.';
        } else note = ' There is no level above the stair for a guard.';
      }
      sel('railings', id);
      ui.planView = 'architecture';
      render();
      toast(`Railing added.${note} Heights and gaps use common limits, not your code: check them.`);
    },
    async addGuard() {
      const app = getApp(),
        r = await askForm(
          'Add a guard',
          [
            {
              name: 'points',
              label: 'Path (feet, x, y; one point after another)',
              value: '0, 0; 10, 0',
              hint: 'For example 0, 0; 10, 0; 10, 4 runs along two sides. The guard stands on the active level.',
            },
            { name: 'height', label: 'Height (in)', value: '36' },
          ],
          { ok: 'Add' },
        );
      if (!r) return;
      const pts = String(r.points)
        .split(/;/)
        .map((s) => s.split(/[ ,]+/).filter(Boolean).map(Number))
        .filter((a) => a.length >= 2);
      if (pts.length < 2 || pts.some((a) => a.some((v) => !Number.isFinite(v)))) throw new Error('Type at least two points like 0, 0; 10, 0');
      const id = app.addArch('railings', { kind: 'guard', levelId: app.activeLevel, points: pts.map(([x, y]) => ({ x, y })), height: Number(r.height) });
      sel('railings', id);
      ui.planView = 'architecture';
      render();
      toast('Guard added. Move its points in the properties.');
    },
    // ---- furniture ----
    async addFurniture() {
      const app = getApp(),
        r = await askForm(
          'Add furniture',
          [
            {
              name: 'template',
              label: 'Piece',
              type: 'select',
              value: 'table',
              options: Object.entries(TEMPLATES).map(([k, v]) => [k, `${v.cat}: ${v.label}`]),
            },
            {
              name: 'finish',
              label: 'Wood or finish',
              type: 'select',
              value: '',
              options: [['', 'Usual for this piece'], ...Object.keys(FINISHES).map((k) => [k, k])],
            },
            { name: 'size', label: 'Size (width x depth x height)', value: '', hint: "Empty uses the usual size for the piece. Example: 6' x 3' x 30\"" },
          ],
          { ok: 'Add' },
        );
      if (!r) return;
      const T = TEMPLATES[r.template];
      let w = inchesToFeet(T.w),
        d = inchesToFeet(T.d),
        hh = inchesToFeet(T.h);
      if (String(r.size).trim()) {
        const parts = String(r.size).split(/\s*[x×]\s*/i);
        if (parts.length !== 3) throw new Error("Type three sizes, for example 6' x 3' x 30\"");
        [w, d, hh] = parts.map((q) => parseLength(q, units()));
      }
      const ws = Object.values(app.view.project.walls),
        cx = ws.length ? ws.reduce((a, q) => a + q.start.x + q.end.x, 0) / (2 * ws.length) : 0,
        cy = ws.length ? ws.reduce((a, q) => a + q.start.y + q.end.y, 0) / (2 * ws.length) : 0;
      const id = app.addArch('furniture', {
        template: r.template,
        finish: r.finish,
        w: feetToInches(w),
        d: feetToInches(d),
        h: feetToInches(hh),
        x: Math.round((cx - w / 2) * 4) / 4,
        y: Math.round((cy - d / 2) * 4) / 4,
      });
      sel('furniture', id);
      ui.planView = 'furniture';
      render();
      toast('Added. Move it with its Position boxes; edit its parts in the properties panel. Heights and spans are rough woodworking rules, not engineering.');
    },
    // ---- playground ----
    async addPlay() {
      const app = getApp(),
        r = await askForm(
          'Add play equipment',
          [
            {
              name: 'template',
              label: 'Equipment',
              type: 'select',
              value: app.playCatalog.length ? `cat:${app.playCatalog[0].model}` : 'structure512',
              options: [
                ...app.playCatalog.map((p) => [`cat:${p.model}`, `${p.maker ? `${p.maker} ` : ''}${p.model}: ${p.name}`]),
                ...Object.entries(PLAY_TEMPLATES).map(([k, v]) => [k, `Generic: ${v.label}`]),
              ],
            },
            { name: 'model', label: 'Model number (optional)', value: '', hint: "The maker's model number, to find it on the schedule" },
          ],
          { ok: 'Add' },
        );
      if (!r) return;
      const product = String(r.template).startsWith('cat:') ? app.playCatalog.find((p) => `cat:${p.model}` === r.template) : null,
        // a catalog product starts from the generic piece of its kind, then takes the product's own sizes
        tKey = product ? (Object.keys(PLAY_TEMPLATES).find((k) => PLAY_TEMPLATES[k].kind === product.kind) ?? 'structure512') : r.template,
        T = product ? { label: product.name } : PLAY_TEMPLATES[tKey],
        arch = app.view.arch,
        // beside what is already there: to the right of the last piece's zone, or at the origin
        ext = (arch.play ?? []).flatMap((p) => p.extent),
        x = ext.length ? Math.ceil(Math.max(...ext.map((q) => q.x))) + 6 : 0,
        y = ext.length ? Math.round(Math.min(...(arch.play ?? []).flatMap((p) => p.footprint).map((q) => q.y))) : 0;
      const id = app.addArch(
        'play',
        product ? { ...product, template: tKey, model: r.model || product.model, x, y } : { template: tKey, model: r.model, x, y },
      );
      sel('play', id);
      ui.planView = 'playground';
      render();
      toast(`${T.label} added with its use zone. Drag it into place (R turns it). Then Surfacing covers the zones.`);
    },
    async addSurfacing() {
      const app = getApp(),
        play = app.view.arch.play ?? [];
      const r = await askForm(
        'Protective surfacing',
        [
          { name: 'material', label: 'Material', type: 'select', value: 'woodChips', options: Object.entries(SURFACES).map(([k, v]) => [k, v.label]) },
          { name: 'depth', label: 'Depth (in)', value: '9', hint: 'Loose fill: the compressed depth (the handbook table lists 9 in; 6 in for rubber)' },
          {
            name: 'rated',
            label: 'Rated critical height (ft)',
            value: '',
            hint: 'Poured rubber, tiles, engineered wood fibre, turf: the height the maker rates it for (ASTM F1292)',
          },
        ],
        { ok: 'Add' },
      );
      if (!r) return;
      const points = surfacingAround(play) ?? [
        { x: 0, y: 0 },
        { x: 20, y: 0 },
        { x: 20, y: 20 },
        { x: 0, y: 20 },
      ];
      const label = SURFACES[r.material].label.split(' (')[0];
      const id = app.addArch('surfacing', { material: r.material, depth: num(r.depth || 0), rated: r.rated ? num(r.rated) : 0, points, name: label });
      sel('surfacing', id);
      ui.planView = 'playground';
      render();
      toast(play.length ? 'Surfacing covers every use zone. Edit its corners in the properties.' : 'Surfacing added. Edit its corners in the properties.');
    },
    addPlayRoute() {
      ui.placing = { kind: 'playRoutes', pts: [] };
      toast('Click where the accessible route starts, then where it ends. Add corners in its properties. Esc cancels.');
      render();
    },
    // ---- property lines ----
    async addLot() {
      const r = await askForm(
        'Property lines',
        [
          { name: 'name', label: 'Name', value: 'Property' },
          {
            name: 'calls',
            label: 'Calls from the deed or plat',
            type: 'textarea',
            value: 'N 0 E, 100, 25\nN 90 E, 60, 8\nS 0 E, 100, 25\nS 90 W, 60, 8',
            hint: 'One line per call: bearing, distance in feet, setback in feet. Example: N 45 30 00 E, 120.00, 25. Start at the point of beginning and go round the lot.',
          },
          { name: 'x', label: 'Point of beginning x (ft)', value: '-20' },
          { name: 'y', label: 'Point of beginning y (ft)', value: '-20' },
        ],
        { ok: 'Add' },
      );
      if (!r) return;
      const id = getApp().addArch('lots', { name: r.name, calls: parseCalls(r.calls), start: { x: num(r.x), y: num(r.y) } });
      sel('lots', id);
      ui.planView = 'site';
      render();
      const lp = getApp().view.arch.lots.find((x) => x.lot.id === id);
      toast(
        lp?.ok
          ? `${lp.area} sq ft (${lp.acres} acres). The setback line is drawn inside; anything built outside it is flagged.`
          : `Added, with problems: ${lp?.problems[0]}`,
        !lp?.ok,
      );
    },
    // ---- retaining walls ----
    async addRetainingWall() {
      const app = getApp(),
        ws = Object.values(app.view.project.walls);
      if (!ws.length) throw new Error('Draw walls first (Room > New room), then add a retaining wall beside them');
      const xs = ws.flatMap((w) => [w.start.x, w.end.x]),
        ys = ws.flatMap((w) => [w.start.y, w.end.y]),
        g = app.view.arch.grade;
      const r = await askForm(
        'Add a retaining wall',
        [
          {
            name: 'side',
            label: 'Beside the house on its',
            type: 'select',
            value: 'south',
            options: [
              ['south', 'South side (bottom of the plan)'],
              ['north', 'North side (top)'],
              ['east', 'East side (right)'],
              ['west', 'West side (left)'],
            ],
          },
          { name: 'length', label: 'Length', value: "20'" },
          { name: 'dist', label: 'Out from the house', value: "10'" },
          {
            name: 'holds',
            label: 'The higher ground is',
            type: 'select',
            value: 'auto',
            options: [
              ['auto', g ? 'Found from the survey' : 'Toward the house'],
              ['house', 'On the house side'],
              ['away', 'On the far side'],
            ],
          },
          {
            name: 'height',
            label: 'Height',
            value: '',
            hint: g ? 'Leave empty to take it from the ground on each side' : "No survey and pad yet, so type a height (4' if left empty)",
          },
        ],
        { ok: 'Add' },
      );
      if (!r) return;
      const L = parseLength(r.length, units()),
        dist = parseLength(r.dist, units()),
        mx = (Math.min(...xs) + Math.max(...xs)) / 2,
        my = (Math.min(...ys) + Math.max(...ys)) / 2;
      const line = {
        south: [
          { x: mx - L / 2, y: Math.min(...ys) - dist },
          { x: mx + L / 2, y: Math.min(...ys) - dist },
        ],
        north: [
          { x: mx + L / 2, y: Math.max(...ys) + dist },
          { x: mx - L / 2, y: Math.max(...ys) + dist },
        ],
        east: [
          { x: Math.max(...xs) + dist, y: my - L / 2 },
          { x: Math.max(...xs) + dist, y: my + L / 2 },
        ],
        west: [
          { x: Math.min(...xs) - dist, y: my + L / 2 },
          { x: Math.min(...xs) - dist, y: my - L / 2 },
        ],
      }[r.side];
      let high = r.holds === 'away' ? 'right' : 'left';
      if (r.holds === 'auto' && g) {
        const m = { x: (line[0].x + line[1].x) / 2, y: (line[0].y + line[1].y) / 2 },
          d = Math.hypot(line[1].x - line[0].x, line[1].y - line[0].y),
          nx = -(line[1].y - line[0].y) / d,
          ny = (line[1].x - line[0].x) / d,
          gl = g(m.x + nx * 2, m.y + ny * 2),
          gr = g(m.x - nx * 2, m.y - ny * 2);
        if (gl !== null && gr !== null) high = gl >= gr ? 'left' : 'right';
      }
      const h = String(r.height ?? '').trim(),
        id = app.addArch('retainingWalls', { a: line[0], b: line[1], high, height: h ? parseLength(h, units()) : null });
      sel('retainingWalls', id);
      ui.planView = 'site';
      render();
      toast('Retaining wall added: see the Site tab and the 3D view. Sizes are placeholders and any wall over 4 ft needs an engineer.');
    },
    // ---- building sections ----
    async addSection() {
      const app = getApp(),
        ws = Object.values(app.view.project.walls);
      if (!ws.length) throw new Error('Draw walls first (Room > New room), then cut a section through them');
      const xs = ws.flatMap((w) => [w.start.x, w.end.x]),
        ys = ws.flatMap((w) => [w.start.y, w.end.y]),
        n = Object.keys(app.arch.sections).length;
      const letter = String.fromCharCode(65 + (n % 26)),
        mid = (a) => (Math.min(...a) + Math.max(...a)) / 2;
      const r = await askForm(
        'Add a section',
        [
          { name: 'name', label: 'Name', value: `Section ${letter}-${letter}` },
          {
            name: 'axis',
            label: 'The cut runs',
            type: 'select',
            value: 'y',
            options: [
              ['y', 'Left to right on the plan (across the house)'],
              ['x', 'Bottom to top on the plan (along the house)'],
            ],
          },
          {
            name: 'at',
            label: 'Position',
            value: fmt(mid(ys)),
            hint: 'Feet from the plan origin: the y of a left-to-right cut, or the x of a bottom-to-top cut',
          },
          {
            name: 'dir',
            label: 'Looking toward',
            type: 'select',
            value: '1',
            options: [
              ['1', 'The top of the plan, or the right'],
              ['-1', 'The bottom of the plan, or the left'],
            ],
          },
        ],
        { ok: 'Add section' },
      );
      if (!r) return;
      const at = parseLength(r.at, units()),
        id = app.addArch('sections', { name: r.name, axis: r.axis, at, dir: Number(r.dir) });
      ui.sectionId = id;
      ui.panes[ui.active] = 'section';
      sel('sections', id);
      render();
      toast('Section added: see it in the section view and on the Sections sheet. Stairs are not drawn in a section yet.');
    },
    // ---- materials ----
    async materials() {
      const app = getApp(),
        cur = app.materials.defaults;
      const opts = (groups) => [['', 'Plain colour'], ...MATERIALS.filter((m) => groups.includes(m.group)).map((m) => [m.id, m.name])];
      const r = await askForm(
        'Materials',
        Object.entries(MATERIAL_CATEGORIES).map(([k, c]) => ({ name: k, label: c.label, type: 'select', value: cur[k] ?? '', options: opts(c.groups) })),
        { ok: 'Apply' },
      );
      if (!r) return;
      app.setMaterialDefaults(
        Object.fromEntries(
          Object.keys(MATERIAL_CATEGORIES)
            .filter((k) => r[k])
            .map((k) => [k, r[k]]),
        ),
      );
      render();
      toast('Materials applied. Open the 3D view to see them; patterns show in the app, the GLB file carries colour, roughness and metal.');
    },
    async selectionMaterial() {
      const app = getApp(),
        s = ui.selection;
      const target =
        s?.type === 'wall'
          ? ['wall', s.id, 'wall']
          : s?.type === 'arch' && s.kind === 'roofs'
            ? ['roof', s.id, 'roof']
            : s?.type === 'arch' && s.kind === 'stairs'
              ? ['stair', s.id, 'stair']
              : null;
      if (!target) throw new Error('Select a wall, roof or stair first');
      const [kind, id, cat] = target,
        own = app.materials.overrides[`${kind}:${id}`] ?? '';
      const r = await askForm(
        'Material of the selection',
        [
          {
            name: 'm',
            label: MATERIAL_CATEGORIES[cat].label.replace(/ \(.*/, ''),
            type: 'select',
            value: own,
            options: [['', 'Same as the rest'], ...MATERIALS.filter((m) => MATERIAL_CATEGORIES[cat].groups.includes(m.group)).map((m) => [m.id, m.name])],
          },
        ],
        { ok: 'Apply' },
      );
      if (!r) return;
      app.setMaterialFor(kind, id, r.m);
      render();
    },
    // ---- levels ----
    async addLevel() {
      const app = getApp(),
        top = app.levels.at(-1);
      const r = await askForm(
        'Add a level',
        [
          {
            name: 'position',
            label: 'Where',
            type: 'select',
            value: 'above',
            options: [
              ['above', 'A storey on top'],
              ['basement', 'A basement under the house'],
              ['split', 'A split level, half a storey up'],
            ],
            hint: 'A basement has poured concrete walls, and its foundation is worked out from them',
          },
          { name: 'name', label: 'Name', value: `Level ${app.levels.length + 1}`, hint: 'Leave it as is for Basement or Split level' },
          { name: 'height', label: 'Wall height', value: fmt(top?.height ?? 8), hint: 'Floor to ceiling on the new level' },
          {
            name: 'copy',
            label: 'Start with',
            type: 'select',
            value: 'copy',
            options: [
              ['copy', 'A copy of the walls below'],
              ['empty', 'An empty level'],
            ],
          },
        ],
        { ok: 'Add level' },
      );
      if (!r) return;
      const nm = r.position !== 'above' && /^Level \d+$/.test(r.name) ? '' : r.name;
      app.addLevel({ name: nm, height: parseLength(r.height, units()), copyWalls: r.copy === 'copy', position: r.position });
      ui.selection = null;
      render();
      toast(
        `${nm || (r.position === 'basement' ? 'Basement' : 'Split level')} added and ready to draw on. Stairs can now connect the levels (Build > Add stairs).`,
      );
    },
    async levelSettings() {
      const app = getApp(),
        lv = app.levels.find((l) => l.id === app.activeLevel);
      const r = await askForm(
        'Level settings',
        [
          { name: 'name', label: 'Name', value: lv.name },
          {
            name: 'elevation',
            label: 'Floor elevation',
            value: fmt(lv.elevation),
            hint: 'Height of this floor above the lowest main floor; negative for a basement. Change it to make a split level',
          },
          { name: 'height', label: 'Wall height', value: fmt(lv.height) },
          { name: 'floor', label: 'Floor thickness', value: fmt(lv.floorThickness), hint: 'The floor structure above this level: joists and subfloor' },
          ...(app.levels.length > 1
            ? [
                {
                  name: 'del',
                  label: 'Delete this level',
                  type: 'select',
                  value: 'no',
                  options: [
                    ['no', 'No'],
                    ['yes', 'Yes: with its walls, cabinets, stairs and framing'],
                  ],
                },
              ]
            : []),
        ],
        { ok: 'Save' },
      );
      if (!r) return;
      if (r.del === 'yes') {
        app.removeLevel(lv.id);
        ui.selection = null;
        render();
        toast(`${lv.name} deleted`);
        return;
      }
      app.updateLevel(lv.id, {
        name: r.name,
        elevation: parseLength(r.elevation, units()),
        height: parseLength(r.height, units()),
        floorThickness: parseLength(r.floor, units()),
      });
      render();
    },
    async importDxf() {
      document.getElementById('dxf-open').click();
    },
    async importIfc() {
      document.getElementById('ifc-open').click();
    },
    // ---- site ----
    async importSurvey() {
      document.getElementById('survey-open').click();
    },
    async sitePad() {
      const app = getApp(),
        site = app.arch.site;
      if (!site.points.length) throw new Error('Import survey points first (Site > Import survey)');
      const room = rooms()[0],
        cur = site.pad;
      const r = await askForm(
        'Building pad',
        [
          { name: 'room', label: 'Under', type: 'select', value: '0', options: rooms().length ? roomOptions() : [['-', 'No room yet']] },
          {
            name: 'elevation',
            label: 'Pad elevation (ft)',
            value: String(cur?.elevation ?? r2(site.points.reduce((a, p) => a + p.z, 0) / site.points.length)),
            hint: 'Finished floor level above the survey datum',
          },
          { name: 'interval', label: 'Contour interval (ft)', value: String(site.interval) },
        ],
        { ok: 'Set' },
      );
      if (!r) return;
      const chosen = rooms()[Number(r.room)] ?? room;
      app.setSite({ interval: Number(r.interval), pad: chosen ? { polygon: chosen.footprint, elevation: Number(r.elevation) } : null });
      ui.planView = 'site';
      render();
    },
    // where the site is: latitude and longitude, true north on the plan, and the sun path drawn over the house
    async siteLocation() {
      const app = getApp(),
        loc = app.arch.location;
      const r = await askForm(
        'Site location',
        [
          { name: 'lat', label: 'Latitude', value: loc ? String(loc.lat) : '', hint: 'Decimal degrees, north positive' },
          { name: 'lon', label: 'Longitude', value: loc ? String(loc.lon) : '', hint: 'Decimal degrees, east positive (the United States is negative)' },
          {
            name: 'north',
            label: 'True north on the plan (degrees)',
            value: String(loc?.north ?? 0),
            hint: '0: true north is the top of the plan; 90: it points right. Read it from the survey or plat',
          },
          {
            name: 'zone',
            label: 'USDA hardiness zone',
            value: loc?.zone ? String(loc.zone) : '',
            hint: 'For the plant checks: 1 (coldest) to 13; find it on the USDA Plant Hardiness Zone Map',
          },
          {
            name: 'sun',
            label: 'Sun path over the house',
            type: 'select',
            value: loc?.sunPath === false ? 'no' : 'yes',
            options: [
              ['yes', 'Show it on the site plan'],
              ['no', 'Hide it'],
            ],
          },
        ],
        { ok: 'Set' },
      );
      if (!r) return;
      app.setLocation({ lat: num(r.lat), lon: num(r.lon), north: num(r.north || 0), sunPath: r.sun === 'yes', zone: r.zone === '' ? null : num(r.zone) });
      ui.look.latitude = num(r.lat);
      ui.planView = 'site';
      render();
      toast('True north and the sun path (June, March/September and December, local solar time) are drawn on the site plan. The sun study uses this latitude.');
    },
    // an aerial photo under the site plan from the USGS National Map (public domain), placed and turned to match the plan
    async aerialUsgs() {
      const app = getApp(),
        loc = app.arch.location;
      if (!loc) throw new Error('Set the site location first (Roof & Site > Site location and sun)');
      const arch = app.view.arch,
        pts = [
          ...Object.values(app.view.project.walls).flatMap((w) => [w.start, w.end]),
          ...(arch.lots ?? []).flatMap((l) => l.polygon ?? []),
          ...(arch.play ?? []).flatMap((p) => p.extent),
        ];
      const ext = pts.length
        ? {
            x0: Math.min(...pts.map((q) => q.x)) - 40,
            y0: Math.min(...pts.map((q) => q.y)) - 40,
            x1: Math.max(...pts.map((q) => q.x)) + 40,
            y1: Math.max(...pts.map((q) => q.y)) + 40,
          }
        : { x0: -150, y0: -150, x1: 150, y1: 150 };
      const req = aerialRequest({ lat: loc.lat, lon: loc.lon, north: loc.north, ...ext, maxPx: 1400 });
      toast('Asking the USGS for the aerial photo...');
      const res = await globalThis.fetch(req.url);
      if (!res.ok) throw new Error(`The USGS imagery service answered ${res.status}`);
      const blob = await res.blob();
      const dataUrl = await new Promise((ok, bad) => {
        const fr = new FileReader();
        fr.onload = () => ok(String(fr.result));
        fr.onerror = () => bad(new Error('The aerial photo could not be read'));
        fr.readAsDataURL(blob);
      });
      const id = app.addReference({ name: 'USGS aerial (public domain)', dataUrl, widthPx: req.widthPx, heightPx: req.heightPx });
      app.updateReference(id, { cx: req.cx, cy: req.cy, feetPerPixel: req.feetPerPixel, rotation: req.rotation, opacity: 0.6, locked: true });
      ui.planView = 'site';
      render();
      toast(
        `Aerial photo placed under the plan: ${fmt(ext.x1 - ext.x0)} x ${fmt(ext.y1 - ext.y0)}, ${req.feetPerPixel.toFixed(2)} ft per pixel. USGS National Map imagery, public domain; it is locked in place (Room > Photo to change it).`,
      );
    },
    // plants: pick a species, then click to plant it, again and again until Esc
    async addPlant() {
      const r = await askForm(
        'Plant',
        [
          {
            name: 'species',
            label: 'Plant',
            type: 'select',
            value: 'red-maple',
            options: Object.entries(PLANTS).map(([k, p]) => [
              k,
              `${PLANT_TYPES[p.type]}: ${p.label} (${p.height}' x ${p.spread}', zones ${p.zoneLo}-${p.zoneHi})`,
            ]),
          },
        ],
        { ok: 'Then click where each goes' },
      );
      if (!r) return;
      ui.placing = { kind: 'plants', pts: [], species: r.species };
      toast(`Click to plant ${PLANTS[r.species].label}; keep clicking for more; Esc when done.`);
      render();
    },
    async gradingSettings() {
      const app = getApp(),
        g = normalizeGrading(app.arch.site.grading);
      const r = await askForm('Proposed grading', [
        {
          name: 'on',
          label: 'Proposed grading',
          type: 'select',
          value: g.on ? 'on' : 'off',
          options: [
            ['on', 'Show the proposed ground'],
            ['off', 'Off (spots still switch it on)'],
          ],
        },
        {
          name: 'ring',
          label: 'Round the building pad',
          type: 'select',
          value: g.ring ? 'yes' : 'no',
          options: [
            ['yes', 'Grade a ring that falls away from the house'],
            ['no', 'Leave the ground as surveyed'],
          ],
        },
        { name: 'ringWidth', label: 'Ring width (ft)', value: String(g.ringWidth) },
        { name: 'ringFall', label: 'Fall over the ring (in)', value: String(Math.round(feetToInches(g.ringFall) * 100) / 100) },
        { name: 'arrowSpacing', label: 'Slope arrows every (ft)', value: String(g.arrowSpacing) },
        { name: 'rain', label: 'Design rainfall (in per hour)', value: String(g.rain) },
        { name: 'stripIn', label: 'Topsoil stripped (in)', value: String(normalizeEarthwork(app.arch.site.grading).stripIn) },
        { name: 'swell', label: 'Cut swells to (x bank volume)', value: String(normalizeEarthwork(app.arch.site.grading).swell) },
        { name: 'truck', label: 'A truck carries (cu yd)', value: String(normalizeEarthwork(app.arch.site.grading).truck) },
      ]);
      if (!r) return;
      run2(() =>
        app.setSite({
          grading: {
            on: r.on === 'on',
            ring: r.ring === 'yes',
            ringWidth: num(r.ringWidth),
            ringFall: inchesToFeet(num(r.ringFall)),
            arrowSpacing: num(r.arrowSpacing),
            rain: num(r.rain),
            stripIn: num(r.stripIn),
            swell: num(r.swell),
            truck: num(r.truck),
          },
        }),
      );
      ui.planView = 'site';
      render();
      if (!app.view.arch.site.terrain.ok) toast('Add survey points first (Site, Import survey or USGS terrain): grading works on the surveyed ground', true);
    },
    // a walkthrough path: clicked on the plan, walked at eye height in the 3D view and saved as a video (Record walkthrough)
    async addWalk() {
      const r = await askForm(
        'Walkthrough path',
        [
          { name: 'name', label: 'Name', value: 'Walkthrough' },
          { name: 'eye', label: 'Eye height', value: '5\'-3"' },
          { name: 'speed', label: 'Pace (feet per second)', value: '3', hint: '3 is an easy stroll; the video plays in real time' },
        ],
        { ok: 'Then click the path' },
      );
      if (!r) return;
      ui.panes[ui.active] = 'plan';
      ui.placing = { kind: 'walks', pts: [], props: { name: r.name || 'Walkthrough', eye: parseLength(r.eye, units()), speed: Number(r.speed) } };
      toast('Click the points the walk goes through; press Enter to finish. Esc cancels.');
      render();
    },
    // a comment pinned to the plan: who and what, then click where it belongs
    async addComment() {
      const r = await askForm(
        'Comment',
        [
          { name: 'text', label: 'Comment', value: '' },
          { name: 'author', label: 'By', value: ui.commentAuthor ?? '' },
        ],
        { ok: 'Then click where it goes' },
      );
      if (!r) return;
      if (!String(r.text).trim()) throw new Error('Write the comment first');
      ui.commentAuthor = r.author;
      ui.panes[ui.active] = 'plan';
      ui.placing = { kind: 'comments', pts: [], props: { text: r.text, author: r.author, date: new Date().toISOString().slice(0, 10) } };
      toast('Click where the comment belongs. Esc cancels.');
      render();
    },
    // a pen line on the plan: click the points it goes through, Enter to finish
    async addMarkup() {
      const r = await askForm('Markup pen', [
        {
          name: 'color',
          label: 'Colour',
          type: 'select',
          value: 'red',
          options: [
            ['red', 'Red'],
            ['blue', 'Blue'],
            ['green', 'Green'],
          ],
        },
      ]);
      if (!r) return;
      ui.panes[ui.active] = 'plan';
      ui.placing = { kind: 'markups', pts: [], props: { color: r.color } };
      toast('Click the points the pen line goes through; press Enter to finish. Esc cancels.');
      render();
    },
    // a 360 panorama: click where to stand on the plan
    panorama360() {
      ui.panes[ui.active] = 'plan';
      ui.placing = { kind: 'pano', pts: [] };
      toast('Click where to stand for the 360 panorama (eye height 5 ft 3 in on this level). Esc cancels.');
      render();
    },
    async addSoffit() {
      const r = await askForm(
        'Soffit',
        [
          { name: 'name', label: 'Name', value: 'Soffit' },
          { name: 'bottom', label: 'Underside above the floor', value: "7'" },
        ],
        { ok: 'Then click its corners' },
      );
      if (!r) return;
      ui.planView = 'ceiling';
      ui.placing = { kind: 'soffits', pts: [], area: true, props: { name: r.name || 'Soffit', bottom: parseLength(r.bottom, units()) } };
      toast('Click each corner of the soffit; press Enter or click the first corner to close it. Esc cancels.');
      render();
    },
    async addEarthArea() {
      const r = await askForm('Graded area', [{ name: 'name', label: 'Name', value: 'Graded area' }], { ok: 'Then click its corners' });
      if (!r) return;
      ui.placing = { kind: 'earthAreas', pts: [], area: true, props: { name: r.name || 'Graded area' } };
      toast('Click each corner of the area; press Enter or click the first corner to close it. Esc cancels.');
      render();
    },
    async addSwale() {
      const r = await askForm(
        'Swale or berm',
        [
          {
            name: 'kind',
            label: 'What',
            type: 'select',
            value: 'swale',
            options: [
              ['swale', 'Swale (a shallow channel that carries water away)'],
              ['berm', 'Berm (a low mound that turns water aside)'],
            ],
          },
          { name: 'depth', label: 'Depth or height (ft)', value: '' },
          { name: 'width', label: 'Width (ft)', value: '' },
        ],
        { ok: 'Then click along it' },
      );
      if (!r) return;
      ui.placing = {
        kind: 'swales',
        pts: [],
        area: false,
        props: { kind: r.kind, ...(r.depth ? { depth: num(r.depth) } : {}), ...(r.width ? { width: num(r.width) } : {}) },
      };
      toast('Click along it from the high end; press Enter at the last point. Esc cancels.');
      render();
    },
    async addDrain() {
      const r = await askForm(
        'Drain',
        [
          { name: 'kind', label: 'What', type: 'select', value: 'basin', options: Object.entries(DRAIN_KINDS).map(([k, v]) => [k, v.label]) },
          { name: 'depth', label: 'Rim to invert (ft, blank for the usual)', value: '' },
        ],
        { ok: 'Then click where it goes' },
      );
      if (!r) return;
      ui.placing = { kind: 'drains', pts: [], props: { kind: r.kind, ...(r.depth ? { depth: num(r.depth) } : {}) } };
      toast(`Click where the ${DRAIN_KINDS[r.kind].label.toLowerCase()} goes. Esc cancels.`);
      render();
    },
    async addDrainRun() {
      const r = await askForm(
        'Drain pipe',
        [
          { name: 'size', label: 'Pipe size (in)', type: 'select', value: '4', options: ['3', '4', '6', '8'].map((v) => [v, `${v} in`]) },
          { name: 'serves', label: 'Roof or paving it drains (sq ft)', value: '600' },
        ],
        { ok: 'Then click along it' },
      );
      if (!r) return;
      ui.placing = { kind: 'drainRuns', pts: [], area: false, props: { size: num(r.size), serves: num(r.serves) } };
      toast('Click along the pipe from the downspout or high end to the outlet; press Enter at the last point. Esc cancels.');
      render();
    },
    async addSpot() {
      const r = await askForm('Spot elevation', [{ name: 'z', label: 'Proposed elevation (ft)', value: String(getApp().arch.site.pad?.elevation ?? 100) }], {
        ok: 'Then click where each goes',
      });
      if (!r) return;
      ui.placing = { kind: 'spots', pts: [], z: num(r.z) };
      toast(`Click to place spot elevations at ${r.z} ft; keep clicking for more; Esc when done. Change each one's elevation in its properties.`);
      render();
    },
    async addStructure() {
      const r = await askForm(
        'Outdoor structure',
        [
          { name: 'type', label: 'What', type: 'select', value: 'pergola', options: Object.entries(STRUCTURE_TYPES).map(([k, v]) => [k, v.label]) },
          { name: 'width', label: 'Width (ft, blank for the usual)', value: '' },
          { name: 'depth', label: 'Depth (ft, blank for the usual)', value: '' },
        ],
        { ok: 'Then click where its centre goes' },
      );
      if (!r) return;
      ui.placing = {
        kind: 'structures',
        pts: [],
        props: { type: r.type, ...(r.width ? { width: num(r.width) } : {}), ...(r.depth ? { depth: num(r.depth) } : {}) },
      };
      toast(`Click where the middle of the ${STRUCTURE_TYPES[r.type].label.toLowerCase()} goes. Esc cancels.`);
      render();
    },
    async growthYears() {
      const app = getApp(),
        cur = app.view.arch.growthYears ?? 0;
      const r = await askForm('Plants after some years', [
        {
          name: 'years',
          label: 'Show the plants',
          type: 'select',
          value: String(cur),
          options: [
            ['0', 'As planted'],
            ['1', 'After 1 year'],
            ['3', 'After 3 years'],
            ['5', 'After 5 years'],
            ['10', 'After 10 years'],
            ['20', 'After 20 years'],
            ['100', 'At full size'],
          ],
        },
      ]);
      if (!r) return;
      run2(() => app.setGrowthYears(num(r.years)));
      ui.planView = 'site';
      render();
      toast(
        r.years === '0'
          ? 'Plants shown as planted'
          : r.years === '100'
            ? 'Plants shown at full size'
            : `Plants shown ${r.years} year${r.years === '1' ? '' : 's'} after planting`,
      );
    },
    async costSettings() {
      const app = getApp(),
        c = app.view.arch.costs ?? {};
      const r = await askForm(
        'Cost report',
        [
          { name: 'rate', label: 'Labour rate (per hour)', value: String(c.labourRate ?? 0) },
          { name: 'tax', label: 'Sales tax on materials (%)', value: String(c.taxPct ?? 0) },
          { name: 'contingency', label: 'Contingency (%)', value: String(c.contingencyPct ?? 0) },
          { name: 'markup', label: 'Markup (%)', value: String(c.markupPct ?? 0) },
        ],
        { ok: 'Save' },
      );
      if (!r) return;
      run2(() => app.setCosts({ labourRate: num(r.rate), taxPct: num(r.tax), contingencyPct: num(r.contingency), markupPct: num(r.markup) }));
      const P = projectCosts(app.view);
      toast(
        P && P.report.priced
          ? `Cost report: ${P.report.priced} lines priced, total ${P.report.totals.total.toFixed(2)} ${P.report.settings.currency}${P.report.unpriced ? `; ${P.report.unpriced} lines have no price yet` : ''}. See the Cost report sheet.`
          : 'Saved. No prices yet: File, Price book (CSV), fill in your supplier prices, then File, Import price book.',
      );
    },
    importPriceBook() {
      const app = getApp();
      pickFile('.csv,text/csv', async (f) => {
        const { prices, skipped } = parsePriceBook(await f.text());
        const n = Object.keys(prices).length;
        if (!n) throw new Error(`No prices in ${f.name}${skipped.length ? `: ${skipped.slice(0, 3).join('; ')}` : ''}`);
        run2(() => app.setCosts({ prices }));
        const P = projectCosts(app.view);
        toast(
          `Imported ${n} price${n === 1 ? '' : 's'}${skipped.length ? ` (${skipped.length} line${skipped.length === 1 ? '' : 's'} skipped)` : ''}${P ? `: ${P.report.priced} lines priced, ${P.report.unpriced} without a price` : ''}`,
        );
      });
    },
    async lumberSettings() {
      const app = getApp(),
        s = app.arch.lumber ?? {},
        L = app.view.arch?.lumber;
      const r = await askForm(
        'Lumber list',
        [
          { name: 'stock', label: 'Stock lengths the yard sells (ft, commas between)', value: (s.stock ?? []).join(', ') },
          { name: 'kerf', label: 'Saw kerf (in)', value: String(s.kerfIn ?? 0.125) },
          { name: 'longest', label: 'Longest usual board (ft): new boards start at this length', value: String(s.longest ?? 16) },
          {
            name: 'precut',
            label: 'Studs',
            type: 'select',
            value: s.precut === false ? 'no' : 'yes',
            options: [
              ['yes', 'Buy precut studs where they match'],
              ['no', 'Cut studs from stock'],
            ],
          },
        ],
        { ok: 'Save' },
      );
      if (!r) return;
      run2(() =>
        app.setLumber({
          stock: r.stock
            .split(/[,\s]+/)
            .filter(Boolean)
            .map(Number),
          kerfIn: num(r.kerf),
          longest: num(r.longest),
          precut: r.precut === 'yes',
        }),
      );
      const N = app.view.arch?.lumber;
      toast(
        N
          ? `Lumber list: ${N.totals.boards} boards, ${N.totals.boardFeet} board ft, ${N.totals.savedPct} % less than a board for each cut. See the Lumber list sheet or File, Lumber list (CSV).`
          : L === null
            ? 'Saved. Nothing is framed yet: turn on wall framing, or add joists, a deck or a roof with rafters.'
            : 'Saved.',
      );
    },
    async energySettings() {
      const app = getApp(),
        E = app.arch.energy ?? { zone: null, u: {} },
        u = E.u ?? {},
        val = (v) => (v === null || v === undefined ? '' : String(v));
      const r = await askForm(
        'Energy code (for REScheck)',
        [
          { name: 'zone', label: 'IECC climate zone (1 to 8)', value: val(E.zone) },
          { name: 'ceiling', label: 'Ceiling U-factor', value: val(u.ceiling) },
          { name: 'wall', label: 'Wall U-factor', value: val(u.wall) },
          { name: 'window', label: 'Window U-factor', value: val(u.window) },
          { name: 'door', label: 'Door U-factor', value: val(u.door) },
          { name: 'skylight', label: 'Skylight U-factor', value: val(u.skylight) },
          { name: 'floor', label: 'Floor U-factor (over a crawl space)', value: val(u.floor) },
          { name: 'basementWall', label: 'Basement wall U-factor', value: val(u.basementWall) },
        ],
        { ok: 'Save' },
      );
      if (!r) return;
      run2(() =>
        app.setEnergy({
          zone: r.zone === '' ? null : num(r.zone),
          u: Object.fromEntries(['ceiling', 'wall', 'window', 'door', 'skylight', 'floor', 'basementWall'].map((k) => [k, r[k] === '' ? null : num(r[k])])),
        }),
      );
      const C = app.view.arch.energy?.check;
      toast(
        !C
          ? 'Saved. Set the climate zone to compare with the code table.'
          : C.ok === null
            ? 'Saved. Enter every U-factor to finish the UA check (see the Energy envelope sheet).'
            : C.ok
              ? `UA ${C.ua} against ${C.codeUa} for the code table: it passes the rough UA check by ${C.margin} %. Confirm in REScheck.`
              : `UA ${C.ua} against ${C.codeUa} for the code table: it does not pass the rough UA check. Confirm in REScheck.`,
        C?.ok === false,
      );
    },
    codeCheck() {
      const C = getApp().view.arch.codeCheck;
      if (!C) throw new Error('Draw rooms and set their uses first (Room properties), then run the code check');
      const bad = C.rules.filter((r) => r.problems.length);
      toast(
        bad.length
          ? `Code check: ${C.issues} thing${C.issues === 1 ? '' : 's'} to fix under ${bad.map((r) => r.title.toLowerCase()).join(', ')}. See the Code check sheet.`
          : `Code check: nothing to fix in the ${C.rules.filter((r) => r.status === 'ok').length} rules checked. See the Code check sheet.`,
        bad.length > 0,
      );
    },
    loadPath() {
      const app = getApp(),
        on = !app.arch.loadPath;
      run2(() => app.setLoadPath(on));
      if (on) ui.planView = 'loads';
      const LP = app.view.arch.loadPath;
      toast(
        on && LP
          ? `Load path: ${LP.gaps.length} length${LP.gaps.length === 1 ? '' : 's'} with nothing under ${LP.gaps.length === 1 ? 'it' : 'them'}, ${LP.headers.length} header${LP.headers.length === 1 ? '' : 's'} carrying load. Outside walls bear; mark inside bearing walls with Bearing walls.`
          : on
            ? 'Load path on: draw walls on more than one level to trace'
            : 'Load path off',
      );
      render();
    },
    markBearing() {
      if (!Object.keys(getApp().view.project.walls).length) throw new Error('Draw walls first (Room > New room)');
      ui.planView = 'loads';
      ui.placing = { kind: 'bearing', pts: [] };
      toast('Click inside walls to mark them bearing (click again to unmark); outside walls always bear. Esc when done.');
      render();
    },
    // a kitchen island or a peninsula: a free-standing run of base cabinets with its own counter (src/cabinets/island.js)
    async addIsland() {
      const r = await askForm(
        'Island or peninsula',
        [
          {
            name: 'kind',
            label: 'Kind',
            type: 'select',
            value: 'island',
            options: [
              ['island', 'Island (free-standing)'],
              ['peninsula', 'Peninsula (one end against a wall or cabinets)'],
            ],
          },
          { name: 'length', label: 'Length of the cabinets', value: formatLength(6, units()) },
          { name: 'overhang', label: 'Seating overhang at the back (in, 0 for none)', value: '15' },
        ],
        { ok: 'Then click where its middle goes' },
      );
      if (!r) return;
      const lengthIn = feetToInches(parseLength(r.length, units()));
      if (!(lengthIn >= 12)) throw new Error('Type a length of at least 1 ft');
      ui.placing = { kind: 'islands', pts: [], props: { kind: r.kind, lengthIn, overhang: num(r.overhang) } };
      toast('Click where the middle of the cabinets goes; turn it and size it in Properties, then add cabinets to it from the catalog');
      render();
    },
    async addPost() {
      const r = await askForm(
        'Posts and point loads',
        [
          { name: 'size', label: 'Post size', value: '4x4' },
          { name: 'load', label: 'Load (lb, blank if not known)', value: '' },
        ],
        { ok: 'Then click where each goes' },
      );
      if (!r) return;
      ui.planView = 'loads';
      ui.placing = { kind: 'loads', pts: [], props: { size: r.size || '4x4', ...(r.load ? { load: num(r.load) } : {}) } };
      toast('Click to place posts; Esc when done. Each is traced down to what is under it on the level below.');
      render();
    },
    drawCurvedWall() {
      ui.placing = { kind: 'arcWall', pts: [] };
      toast('Click where the curved wall starts, then where it ends, then a point the curve passes through. Esc cancels.');
      render();
    },
    async addHvac() {
      const r = await askForm(
        'HVAC',
        [
          { name: 'type', label: 'What', type: 'select', value: 'supply', options: Object.entries(HVAC_TYPES).map(([k, v]) => [k, v.label]) },
          { name: 'cfm', label: 'Airflow (CFM, blank to share the room target)', value: '' },
        ],
        { ok: 'Then click where each goes' },
      );
      if (!r) return;
      if (!['all', 'architecture', 'hvac'].includes(ui.planView)) ui.planView = 'hvac';
      ui.placing = { kind: 'hvac', pts: [], props: { type: r.type, ...(r.cfm ? { cfm: num(r.cfm) } : {}) } };
      toast(`Click to place ${HVAC_TYPES[r.type].label.toLowerCase()}s; Esc when done. Then draw the ducts past them.`);
      render();
    },
    async addDuct() {
      const r = await askForm(
        'Duct',
        [
          { name: 'kind', label: 'What', type: 'select', value: 'supply', options: Object.entries(DUCT_KINDS).map(([k, v]) => [k, v.label]) },
          {
            name: 'size',
            label: 'Round size',
            type: 'select',
            value: '',
            options: [['', 'The usual for it'], ...ROUND_SIZES.map((s) => [String(s), `${s} in`])],
          },
          {
            name: 'trunk',
            label: 'Trunk or branch',
            type: 'select',
            value: 'branch',
            options: [
              ['branch', 'Branch'],
              ['trunk', 'Trunk'],
            ],
          },
        ],
        { ok: 'Then click along it' },
      );
      if (!r) return;
      if (!['all', 'architecture', 'hvac'].includes(ui.planView)) ui.planView = 'hvac';
      ui.placing = { kind: 'ducts', pts: [], area: false, props: { kind: r.kind, trunk: r.trunk === 'trunk', ...(r.size ? { size: num(r.size) } : {}) } };
      toast('Click along the duct, passing within 3 ft of the registers it feeds; press Enter at the last point. Esc cancels.');
      render();
    },
    async addFixture() {
      const r = await askForm(
        'Plumbing fixtures',
        [{ name: 'type', label: 'What', type: 'select', value: 'toilet', options: Object.entries(FIXTURES).map(([k, v]) => [k, v.label]) }],
        { ok: 'Then click where each goes' },
      );
      if (!r) return;
      if (!['all', 'architecture', 'plumbing'].includes(ui.planView)) ui.planView = 'plumbing';
      ui.placing = { kind: 'fixtures', pts: [], props: { type: r.type } };
      toast(`Click to place ${FIXTURES[r.type].label.toLowerCase()}s; Esc when done. Then draw the drain, vent and supply runs past them.`);
      render();
    },
    async addPlumbRun() {
      const r = await askForm(
        'Plumbing run',
        [
          { name: 'kind', label: 'What', type: 'select', value: 'drain', options: Object.entries(RUN_KINDS).map(([k, v]) => [k, v.label]) },
          {
            name: 'size',
            label: 'Pipe size',
            type: 'select',
            value: '',
            options: [['', 'The usual for it'], ...PLUMB_SIZES.map((s) => [String(s), `${sizeLabel(s)} in`])],
          },
        ],
        { ok: 'Then click along it' },
      );
      if (!r) return;
      if (!['all', 'architecture', 'plumbing'].includes(ui.planView)) ui.planView = 'plumbing';
      ui.placing = { kind: 'plumbRuns', pts: [], area: false, props: { kind: r.kind, ...(r.size ? { size: num(r.size) } : {}) } };
      toast('Click along the run, passing within 3 ft of the fixtures it serves; press Enter at the last point. Esc cancels.');
      render();
    },
    async addElectric() {
      const r = await askForm(
        'Electrical',
        [
          { name: 'type', label: 'What', type: 'select', value: 'outlet', options: Object.entries(DEVICE_TYPES).map(([k, v]) => [k, v.label]) },
          { name: 'circuit', label: 'Circuit', value: '1' },
        ],
        { ok: 'Then click where each goes' },
      );
      if (!r) return;
      // show the devices: switch to the electrical plan view unless the current view already shows them
      if (!['all', 'architecture', 'electrical'].includes(ui.planView)) ui.planView = 'electrical';
      ui.placing = { kind: 'electric', pts: [], props: { type: r.type, circuit: num(r.circuit || 1) } };
      toast(
        `Click to place ${DEVICE_TYPES[r.type].label.toLowerCase()}s; outlets and switches snap to the nearest wall face; Esc when done. Select a switch to pick the lights it works.`,
      );
      render();
    },
    async addLight() {
      const r = await askForm(
        'Landscape lights',
        [
          { name: 'type', label: 'What', type: 'select', value: 'path', options: Object.entries(LIGHT_TYPES).map(([k, v]) => [k, v.label]) },
          { name: 'circuit', label: 'Circuit', value: '1' },
          { name: 'watts', label: 'Watts (blank for the usual)', value: '' },
        ],
        { ok: 'Then click where each goes' },
      );
      if (!r) return;
      ui.placing = { kind: 'lights', pts: [], props: { type: r.type, circuit: num(r.circuit || 1), ...(r.watts ? { watts: num(r.watts) } : {}) } };
      toast(`Click to place ${LIGHT_TYPES[r.type].label.toLowerCase()}s; keep clicking for more; Esc when done. A system needs a transformer too.`);
      render();
    },
    async addSprinkler() {
      const r = await askForm(
        'Sprinkler heads',
        [
          { name: 'type', label: 'Head', type: 'select', value: 'spray', options: Object.entries(HEAD_TYPES).map(([k, v]) => [k, v.label]) },
          { name: 'zone', label: 'Zone', value: '1' },
          { name: 'radius', label: 'Radius (ft, blank for the usual)', value: '' },
          {
            name: 'arc',
            label: 'Pattern',
            type: 'select',
            value: '360',
            options: [
              ['360', 'Full circle'],
              ['180', 'Half circle'],
              ['90', 'Quarter circle'],
            ],
          },
        ],
        { ok: 'Then click where each goes' },
      );
      if (!r) return;
      ui.placing = {
        kind: 'sprinklers',
        pts: [],
        props: { type: r.type, zone: num(r.zone || 1), arc: num(r.arc), ...(r.radius ? { radius: num(r.radius) } : {}) },
      };
      toast(
        `Click to place ${HEAD_TYPES[r.type].label.toLowerCase()} heads in zone ${r.zone || 1}; keep clicking for more; Esc when done. Turn a part circle in its properties.`,
      );
      render();
    },
    async addIrrPipe() {
      const r = await askForm(
        'Irrigation pipe',
        [
          { name: 'zone', label: 'Zone (0 for the mainline)', value: '1' },
          { name: 'size', label: 'Size', type: 'select', value: '0.75', options: Object.entries(PIPE_SIZES).map(([k, v]) => [k, v.label]) },
          { name: 'material', label: 'Pipe', type: 'select', value: 'pvc', options: Object.entries(PIPE_MATERIALS).map(([k, v]) => [k, v.label]) },
        ],
        { ok: 'Then click along it' },
      );
      if (!r) return;
      ui.placing = { kind: 'irrPipes', pts: [], area: false, props: { zone: num(r.zone || 0), size: r.size, material: r.material } };
      toast('Click along the pipe from the valve; press Enter at the last point. Esc cancels.');
      render();
    },
    async irrigationSettings() {
      const app = getApp(),
        cur = app.view.arch.irrigation?.system ?? app.doc?.arch?.irrigation ?? {},
        zones = [...new Set((app.view.arch.sprinklers ?? []).map((h) => h.head.zone))].sort((a, b) => a - b);
      const r = await askForm('Irrigation system', [
        { name: 'staticPsi', label: 'Static pressure at the supply (psi)', value: String(cur.staticPsi ?? 60) },
        { name: 'supplyGpm', label: 'Flow the supply can give (gpm)', value: String(cur.supplyGpm ?? 10) },
        { name: 'meterLossPsi', label: 'Loss through meter and backflow (psi)', value: String(cur.meterLossPsi ?? 8) },
        { name: 'et', label: 'Peak evapotranspiration (in a week)', value: String(cur.et ?? 1.5) },
        ...zones.map((z) => ({
          name: `plants${z}`,
          label: `Zone ${z} waters`,
          type: 'select',
          value: cur.zonePlants?.[String(z)] ?? '',
          options: [['', 'Usual for its heads'], ...Object.entries(PLANT_FACTORS).map(([k, v]) => [k, v.label])],
        })),
      ]);
      if (!r) return;
      run2(() =>
        app.setIrrigation({
          staticPsi: num(r.staticPsi),
          supplyGpm: num(r.supplyGpm),
          meterLossPsi: num(r.meterLossPsi),
          et: num(r.et),
          zonePlants: Object.fromEntries(zones.filter((z) => r[`plants${z}`]).map((z) => [String(z), r[`plants${z}`]])),
        }),
      );
      toast('Irrigation system set');
    },
    async addWater() {
      const r = await askForm(
        'Pool, spa, pond or fountain',
        [{ name: 'kind', label: 'What', type: 'select', value: 'pool', options: Object.entries(WATER_KINDS).map(([k, v]) => [k, v.label]) }],
        { ok: 'Then click its corners' },
      );
      if (!r) return;
      ui.placing = { kind: 'water', pts: [], area: true, props: { kind: r.kind } };
      toast(`Click each corner of the ${WATER_KINDS[r.kind].label.toLowerCase()}; press Enter or click the first corner to close it. Esc cancels.`);
      render();
    },
    async addFence() {
      const r = await askForm(
        'Fence or wall',
        [
          { name: 'style', label: 'Kind', type: 'select', value: 'privacy', options: Object.entries(FENCE_STYLES).map(([k, v]) => [k, v.label]) },
          { name: 'height', label: 'Height (ft)', value: '' },
          {
            name: 'follow',
            label: 'On a slope',
            type: 'select',
            value: 'rack',
            options: [
              ['rack', 'Follow the ground (racked)'],
              ['step', 'Level panels that step'],
            ],
          },
        ],
        { ok: 'Then click along it' },
      );
      if (!r) return;
      ui.placing = { kind: 'fences', pts: [], area: false, props: { style: r.style, follow: r.follow, ...(r.height ? { height: num(r.height) } : {}) } };
      toast(`Click along the ${FENCE_STYLES[r.style].label.toLowerCase()}; press Enter at the last point. Add gates in its properties. Esc cancels.`);
      render();
    },
    async addBed() {
      const r = await askForm(
        'Bed or lawn',
        [
          { name: 'kind', label: 'What', type: 'select', value: 'bed', options: Object.entries(BED_KINDS).map(([k, v]) => [k, v.label]) },
          {
            name: 'species',
            label: 'Mass plant (beds)',
            type: 'select',
            value: '',
            options: [
              ['', 'None'],
              ...Object.entries(PLANTS)
                .filter(([, p]) => ['shrub', 'perennial', 'grass', 'groundcover'].includes(p.type))
                .map(([k, p]) => [k, `${PLANT_TYPES[p.type]}: ${p.label}`]),
            ],
          },
          { name: 'spacing', label: 'Spacing (in)', value: '18' },
        ],
        { ok: 'Then click its corners' },
      );
      if (!r) return;
      ui.placing = {
        kind: 'beds',
        pts: [],
        area: true,
        props: { kind: r.kind, ...(r.kind === 'bed' && r.species ? { species: r.species, spacing: num(r.spacing || 18) } : {}) },
      };
      toast(`Click each corner of the ${BED_KINDS[r.kind].label.toLowerCase()}; press Enter or click the first corner to close it. Esc cancels.`);
      render();
    },
    async addHardscape() {
      const r = await askForm(
        'Hardscape',
        [
          { name: 'type', label: 'What', type: 'select', value: 'patio', options: Object.entries(HARDSCAPE_TYPES).map(([k, v]) => [k, v.label]) },
          {
            name: 'material',
            label: 'Material (areas and stones)',
            type: 'select',
            value: '',
            options: [['', 'Usual for the kind'], ...Object.entries(HARDSCAPE_MATERIALS).map(([k, v]) => [k, v.label])],
          },
        ],
        { ok: 'Then click its corners' },
      );
      if (!r) return;
      const area = HARDSCAPE_TYPES[r.type].form === 'area';
      ui.placing = { kind: 'hardscape', pts: [], props: { type: r.type, ...(r.material ? { material: r.material } : {}) }, area };
      toast(
        area
          ? `Click each corner of the ${HARDSCAPE_TYPES[r.type].label.toLowerCase()}; press Enter or click the first corner to close it. Esc cancels.`
          : `Click along the ${HARDSCAPE_TYPES[r.type].label.toLowerCase()}; press Enter at the last point. Esc cancels.`,
      );
      render();
    },
    async addUtility() {
      const r = await askForm(
        'Utility line',
        [
          {
            name: 'kind',
            label: 'Utility',
            type: 'select',
            value: 'water',
            options: Object.entries(UTILITY_KINDS).map(([k, v]) => [k, `${v.letter}: ${v.label}`]),
          },
          {
            name: 'existing',
            label: 'Status',
            type: 'select',
            value: 'yes',
            options: [
              ['yes', 'Existing'],
              ['no', 'Proposed'],
            ],
          },
          { name: 'easement', label: 'Easement width (ft)', value: '0', hint: 'The recorded easement, if any: total width, centred on the line' },
        ],
        { ok: 'Then click its ends' },
      );
      if (!r) return;
      ui.placing = { kind: 'utilities', pts: [], props: { kind: r.kind, existing: r.existing === 'yes', easement: num(r.easement || 0) } };
      toast('Click where the line starts, then where it ends. Add bends in its properties. Esc cancels.');
      render();
    },
    // ground from the USGS 3D Elevation Program: a grid of points around the house and the property, asked of the USGS service
    async terrainUsgs() {
      const app = getApp(),
        loc = app.arch.location,
        arch = app.view.arch,
        pts = [
          ...Object.values(app.view.project.walls).flatMap((w) => [w.start, w.end]),
          ...(arch.lots ?? []).flatMap((l) => l.polygon ?? []),
          ...(arch.play ?? []).flatMap((p) => p.extent),
        ];
      const ext = pts.length
        ? {
            x0: Math.min(...pts.map((q) => q.x)) - 30,
            y0: Math.min(...pts.map((q) => q.y)) - 30,
            x1: Math.max(...pts.map((q) => q.x)) + 30,
            y1: Math.max(...pts.map((q) => q.y)) + 30,
          }
        : { x0: -100, y0: -100, x1: 100, y1: 100 };
      const r = await askForm(
        'Ground from USGS elevation data',
        [
          {
            name: 'lat',
            label: 'Latitude of the plan origin',
            value: loc ? String(loc.lat) : '',
            hint: 'Decimal degrees, north positive (from a map: right-click a spot in most map apps)',
          },
          {
            name: 'lon',
            label: 'Longitude of the plan origin',
            value: loc ? String(loc.lon) : '',
            hint: 'Decimal degrees, east positive (the United States is negative)',
          },
          {
            name: 'spacing',
            label: 'Point spacing (ft)',
            value: '20',
            hint: `Samples ${Math.round(ext.x1 - ext.x0)} x ${Math.round(ext.y1 - ext.y0)} ft round the house, the property and the playground`,
          },
        ],
        { ok: 'Get the ground' },
      );
      if (!r) return;
      const lat = num(r.lat),
        lon = num(r.lon);
      const g = gridPoints({ lat, lon, ...ext, spacing: num(r.spacing), max: 400 });
      toast(`Asking the USGS for ${g.points.length} elevations...`);
      const res = await fetchElevations(g.points, {
        fetch: (url) => globalThis.fetch(url),
        onProgress: (d, n) => d % 20 === 0 && toast(`USGS elevations: ${d} of ${n}`),
      });
      if (res.points.length < 3) throw new Error('The USGS service has no elevation data here (it covers the United States and its territories)');
      app.setLocation({ lat, lon });
      app.setSite({ points: res.points });
      ui.planView = 'site';
      render();
      toast(
        `${res.points.length} ground points from the USGS 3D Elevation Program, ${g.spacing} ft apart${res.missing ? ` (${res.missing} had no data)` : ''}. Set the building pad next for cut and fill.`,
      );
    },
    clearSite() {
      getApp().setSite({ points: [], pad: null });
      toast('Survey points cleared');
    },
  };

  // plan rectangle of a stair's floor opening, in feet
  function stairOpeningPlan(p) {
    return stairOpeningRect(p);
  }

  // click-to-place: the next plan click moves the thing to that point
  // a click on the plan while placing: a stair (move it), or an annotation (a dimension takes two clicks, a leader two, a note and a north arrow one); points snap to a wall's corner when one is close
  // the corner of a wall within 0.6 ft, else the nearest quarter foot; the status-bar snap switches turn either off
  const snapPoint = (w) => {
    let best = null,
      bd = 0.6;
    if (ui.snaps?.ends === false) bd = -1;
    for (const wl of Object.values(getApp().view.project.walls))
      for (const q of [wl.start, wl.end]) {
        const d = Math.hypot(q.x - w.x, q.y - w.y);
        if (d < bd) {
          bd = d;
          best = q;
        }
      }
    if (best) return { x: best.x, y: best.y };
    return ui.snaps?.grid === false ? { x: w.x, y: w.y } : { x: Math.round(w.x * 4) / 4, y: Math.round(w.y * 4) / 4 };
  };
  // Enter while placing hardscape: make it from the points clicked so far
  function finishPlacing() {
    const pl = ui.placing;
    if (
      !pl ||
      !['hardscape', 'beds', 'fences', 'water', 'irrPipes', 'swales', 'drainRuns', 'earthAreas', 'plumbRuns', 'ducts', 'soffits', 'walks', 'markups'].includes(
        pl.kind,
      )
    )
      return false;
    if (pl.pts.length < (pl.area ? 3 : 2)) {
      toast(pl.area ? 'Click at least three corners' : 'Click at least two points', true);
      return true;
    }
    ui.placing = null;
    const app = getApp();
    run2(() => {
      const id = app.addArch(pl.kind, { ...pl.props, points: pl.pts, levelId: app.activeLevel });
      sel(pl.kind, id);
      render();
    });
    return true;
  }
  function placeClick(body, e) {
    const pl = ui.placing;
    if (!body._toWorld) {
      ui.placing = null;
      return;
    }
    const w = body._toWorld(e.clientX, e.clientY),
      app = getApp();
    if (pl.kind === 'comments') {
      ui.placing = null;
      const q = snapPoint(w);
      run2(() => {
        const id = app.addArch('comments', { ...pl.props, x: q.x, y: q.y, levelId: app.activeLevel });
        sel('comments', id);
        render();
      });
      return;
    }
    if (pl.kind === 'pano') {
      ui.placing = null;
      onPano(snapPoint(w));
      return;
    }
    if (pl.kind === 'plants') {
      const pt = snapPoint(w);
      run2(() => {
        const id = app.addArch('plants', { species: pl.species, x: pt.x, y: pt.y, levelId: app.activeLevel });
        sel('plants', id);
        ui.placing = pl; // keep planting until Esc
        render();
      });
      return;
    }
    if (pl.kind === 'spots') {
      const q = snapPoint(w);
      run2(() => {
        const n = (app.view.arch.spots ?? []).length + 1,
          id = app.addArch('spots', { x: q.x, y: q.y, z: pl.z, name: `Spot ${n}`, levelId: app.activeLevel });
        sel('spots', id);
        ui.placing = pl;
        ui.planView = 'site';
        render();
      });
      return;
    }
    if (pl.kind === 'structures') {
      const q = snapPoint(w);
      ui.placing = null;
      run2(() => {
        const id = app.addArch('structures', { ...pl.props, x: q.x, y: q.y, levelId: app.activeLevel });
        sel('structures', id);
        render();
      });
      return;
    }
    if (pl.kind === 'bearing') {
      let best = null,
        bd = 1;
      for (const wl of Object.values(app.view.project.walls)) {
        if (app.activeLevel && wl.level && wl.level !== app.activeLevel) continue;
        const dx = wl.end.x - wl.start.x,
          dy = wl.end.y - wl.start.y,
          L2 = dx * dx + dy * dy,
          t = L2 ? Math.max(0, Math.min(1, ((w.x - wl.start.x) * dx + (w.y - wl.start.y) * dy) / L2)) : 0,
          d = Math.hypot(w.x - wl.start.x - t * dx, w.y - wl.start.y - t * dy);
        if (d < bd) {
          bd = d;
          best = wl;
        }
      }
      if (!best) return toast('Click on a wall', true);
      run2(() => app.toggleBearing(best.id));
      toast(app.arch.bearing?.[best.id] ? 'Marked bearing' : 'No longer marked bearing');
      render();
      return;
    }
    if (pl.kind === 'islands') {
      const q = snapPoint(w);
      ui.placing = null;
      run2(() => {
        const id = app.addArch('islands', { ...pl.props, x: q.x, y: q.y, levelId: app.activeLevel });
        sel('islands', id);
        render();
      });
      return;
    }
    if (pl.kind === 'loads') {
      const q = snapPoint(w);
      run2(() => {
        const n = (app.view.arch.loads ?? []).length + 1,
          id = app.addArch('loads', { ...pl.props, name: `Post ${n}`, x: q.x, y: q.y, levelId: app.activeLevel });
        sel('loads', id);
        ui.placing = pl; // keep placing until Esc
        render();
      });
      return;
    }
    if (pl.kind === 'arcWall') {
      const q = snapPoint(w);
      if (pl.pts.length < 2) {
        pl.pts.push(q);
        toast(pl.pts.length === 1 ? 'Now click where it ends' : 'Now click a point the curve passes through');
        return;
      }
      const [a, b] = pl.pts;
      ui.placing = null;
      run2(() => {
        app.addCurvedWall(a, b, bulgeThrough(a, b, { x: w.x, y: w.y }), { type: ui.drawType || null });
        render();
      });
      return;
    }
    if (pl.kind === 'hvac') {
      const q = snapPoint(w);
      run2(() => {
        const id = app.addArch('hvac', { ...pl.props, x: q.x, y: q.y, levelId: app.activeLevel });
        sel('hvac', id);
        ui.placing = pl; // keep placing until Esc
        render();
      });
      return;
    }
    if (pl.kind === 'fixtures') {
      const q = snapPoint(w);
      run2(() => {
        const id = app.addArch('fixtures', { ...pl.props, x: q.x, y: q.y, levelId: app.activeLevel });
        sel('fixtures', id);
        ui.placing = pl; // keep placing until Esc
        render();
      });
      return;
    }
    if (pl.kind === 'electric') {
      const T = DEVICE_TYPES[pl.props.type],
        onWall = T.group === 'outlet' || T.group === 'switch' || pl.props.type === 'wallLight' || pl.props.type === 'exterior',
        q = onWall ? snapToWallFace(w, Object.values(app.view.project.walls ?? {}), { levelId: app.activeLevel }) : snapPoint(w);
      run2(() => {
        const id = app.addArch('electric', { ...pl.props, x: q.x, y: q.y, levelId: app.activeLevel });
        sel('electric', id);
        ui.placing = pl; // keep placing until Esc
        render();
      });
      return;
    }
    if (pl.kind === 'lights') {
      const q = snapPoint(w);
      run2(() => {
        const id = app.addArch('lights', { ...pl.props, x: q.x, y: q.y, levelId: app.activeLevel });
        sel('lights', id);
        ui.placing = pl; // keep placing until Esc
        render();
      });
      return;
    }
    if (pl.kind === 'sprinklers') {
      const q = snapPoint(w);
      run2(() => {
        const id = app.addArch('sprinklers', { ...pl.props, x: q.x, y: q.y, levelId: app.activeLevel });
        sel('sprinklers', id);
        ui.placing = pl; // keep placing heads until Esc
        render();
      });
      return;
    }
    if (pl.kind === 'drains') {
      const q = snapPoint(w);
      ui.placing = null;
      run2(() => {
        const id = app.addArch('drains', { ...pl.props, x: q.x, y: q.y, levelId: app.activeLevel });
        sel('drains', id);
        ui.planView = 'site';
        render();
      });
      return;
    }
    if (
      ['hardscape', 'beds', 'fences', 'water', 'irrPipes', 'swales', 'drainRuns', 'earthAreas', 'plumbRuns', 'ducts', 'soffits', 'walks', 'markups'].includes(
        pl.kind,
      )
    ) {
      const q = snapPoint(w);
      if (pl.area && pl.pts.length >= 3 && Math.hypot(q.x - pl.pts[0].x, q.y - pl.pts[0].y) < 1) return finishPlacing();
      pl.pts.push(q);
      toast(`${pl.pts.length} point${pl.pts.length > 1 ? 's' : ''}; Enter to finish`);
      return;
    }
    if (pl.kind === 'utilities') {
      pl.pts.push(snapPoint(w));
      if (pl.pts.length < 2) {
        toast('Now click where the line ends');
        return;
      }
      ui.placing = null;
      run2(() => {
        const id = app.addArch('utilities', { ...pl.props, points: pl.pts, levelId: app.activeLevel });
        sel('utilities', id);
        ui.planView = 'site';
        render();
      });
      return;
    }
    if (pl.kind === 'playRoutes') {
      pl.pts.push(snapPoint(w));
      if (pl.pts.length < 2) {
        toast('Now click where the route ends');
        return;
      }
      ui.placing = null;
      run2(() => {
        const id = app.addArch('playRoutes', { points: pl.pts, width: 60, levelId: app.activeLevel });
        sel('playRoutes', id);
        ui.planView = 'playground';
        render();
      });
      return;
    }
    if (pl.kind === 'annotations') {
      const pt = snapPoint(w);
      pl.pts.push(pt);
      if ((pl.mode === 'dimension' || pl.mode === 'leader' || pl.mode === 'cloud' || pl.mode === 'detail') && pl.pts.length < 2) {
        toast(
          pl.mode === 'dimension'
            ? 'Now click the second point'
            : pl.mode === 'cloud'
              ? 'Now click the opposite corner'
              : pl.mode === 'detail'
                ? 'Now click the edge of the circle'
                : 'Now click where the note goes',
        );
        return;
      }
      ui.placing = null;
      run2(() => {
        const base = { levelId: app.activeLevel },
          id =
            pl.mode === 'dimension'
              ? app.addArch('annotations', { ...base, kind: 'dimension', a: pl.pts[0], b: pl.pts[1], offset: 2 })
              : pl.mode === 'cloud'
                ? app.addArch('annotations', { ...base, kind: 'cloud', a: pl.pts[0], b: pl.pts[1], text: pl.text })
                : pl.mode === 'detail'
                  ? app.addArch('annotations', { ...base, kind: 'detail', a: pl.pts[0], b: pl.pts[1], text: pl.text })
                  : pl.mode === 'leader'
                    ? app.addArch('annotations', { ...base, kind: 'leader', a: pl.pts[0], b: pl.pts[1], text: pl.text })
                    : pl.mode === 'north'
                      ? app.addArch('annotations', { ...base, kind: 'north', a: pt, angle: pl.angle ?? 0 })
                      : app.addArch('annotations', { ...base, kind: 'text', a: pt, text: pl.text });
        sel('annotations', id);
        ui.planView = 'all';
        render();
      });
      return;
    }
    ui.placing = null;
    run2(() => {
      app.updateArch(pl.kind, pl.id, { x: Math.round(w.x * 4) / 4, y: Math.round(w.y * 4) / 4 });
    });
  }

  // ---- properties ----
  const input = (value, onchange, label) => h('input', { type: 'text', value, 'aria-label': label, onchange: (e) => run2(() => onchange(e.target.value)) });
  const pick = (value, options, onchange, label) =>
    h(
      'select',
      { 'aria-label': label, onchange: (e) => run2(() => onchange(e.target.value)) },
      ...options.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) }, t)),
    );
  const num = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) throw new Error('Type a number');
    return n;
  };
  const len = (v) => parseLength(v, units());
  const messages = (p) => [...p.problems.map((t) => h('p', { class: 'warn' }, t)), ...(p.notes ?? []).map((t) => h('p', { class: 'muted' }, t))];
  const del = (kind, id) =>
    h(
      'div',
      { class: 'btnrow' },
      h(
        'button',
        {
          class: 'danger',
          type: 'button',
          onclick: () =>
            run2(() => {
              getApp().removeArch(kind, id);
              ui.selection = null;
              render();
            }),
        },
        'Delete',
      ),
    );

  function stairProps(p) {
    const s = p.stair,
      up = (c) => getApp().updateArch('stairs', s.id, c);
    return [
      h('h3', {}, s.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Shape',
          pick(
            s.shape,
            [
              ['straight', 'Straight'],
              ['L', 'L-shaped'],
              ['U', 'U-shaped'],
            ],
            (v) => up({ shape: v }),
            'Shape',
          ),
        ),
        ...field(
          'Floor to floor',
          input(fmt(inchesToFeet(s.totalRise)), (v) => up({ totalRise: feetToInches(len(v)) }), 'Floor to floor'),
        ),
        ...field(
          'Width (in)',
          input(String(s.width), (v) => up({ width: num(v) }), 'Stair width'),
        ),
        ...(s.shape !== 'straight'
          ? field(
              'Turns',
              pick(
                s.turn,
                [
                  ['left', 'Left'],
                  ['right', 'Right'],
                ],
                (v) => up({ turn: v }),
                'Turn',
              ),
            )
          : []),
        ...field(
          'Risers',
          input(s.risers ? String(s.risers) : '', (v) => up({ risers: v.trim() ? num(v) : 0 }), 'Number of risers (blank chooses)'),
        ),
        ...field(
          'Tread depth (in)',
          input(s.treadDepth ? String(s.treadDepth) : '', (v) => up({ treadDepth: v.trim() ? num(v) : 0 }), 'Tread depth (blank chooses)'),
        ),
        ...field(
          'Floor thickness (in)',
          input(String(s.floorThickness), (v) => up({ floorThickness: num(v) }), 'Floor thickness'),
        ),
        ...field(
          'Position X',
          input(fmt(s.x), (v) => up({ x: len(v) }), 'Position x'),
        ),
        ...field(
          'Position Y',
          input(fmt(s.y), (v) => up({ y: len(v) }), 'Position y'),
        ),
        ...field(
          'Rotation',
          h(
            'span',
            {},
            h('input', {
              type: 'text',
              value: String(s.rotation),
              'aria-label': 'Rotation in degrees',
              style: 'width:5em',
              onchange: (e) => run2(() => up({ rotation: num(e.target.value) })),
            }),
            h('button', { class: 'ghost', type: 'button', onclick: () => run2(() => up({ rotation: (s.rotation + 90) % 360 })) }, '+90'),
          ),
        ),
      ),
      h(
        'div',
        { class: 'kv result' },
        ...field('Steps', h('strong', {}, p.summary)),
        ...field('Footprint', h('span', {}, `${fmt(inchesToFeet(p.footprint.width))} x ${fmt(inchesToFeet(p.footprint.length))}`)),
        ...field('Floor opening', h('span', {}, `${fmt(inchesToFeet(p.openingLength))} long at least (6 ft 8 in headroom)`)),
        ...field('Stringers', h('span', {}, `${p.lumber.stringers} x ${fmt(inchesToFeet(p.lumber.stringerLength))}`)),
      ),
      ...messages(p),
      h(
        'div',
        { class: 'btnrow' },
        h(
          'button',
          {
            class: 'ghost',
            type: 'button',
            onclick: () => {
              ui.placing = { kind: 'stairs', id: s.id };
              toast('Click the plan where the bottom step goes.');
            },
          },
          'Place on plan',
        ),
      ),
      del('stairs', s.id),
    ];
  }
  function roofProps(p) {
    const r = p.roof,
      up = (c) => getApp().updateArch('roofs', r.id, c),
      q = p.quantities;
    return [
      h('h3', {}, r.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Type',
          pick(
            r.type,
            [
              ['gable', 'Gable'],
              ['hip', 'Hip'],
              ['shed', 'Shed'],
              ['flat', 'Flat'],
            ],
            (v) => up({ type: v }),
            'Roof type',
          ),
        ),
        ...field(
          'Pitch (in 12)',
          input(String(r.pitch), (v) => up({ pitch: num(v) }), 'Pitch'),
        ),
        ...field(
          'Overhang (in)',
          input(String(r.overhang), (v) => up({ overhang: num(v), rakeOverhang: num(v) }), 'Overhang'),
        ),
        ...field(
          'Wall height',
          input(fmt(r.plateHeight), (v) => up({ plateHeight: len(v) }), 'Wall height'),
        ),
        ...field(
          'Rafter spacing (in)',
          input(String(r.spacing), (v) => up({ spacing: num(v) }), 'Rafter spacing'),
        ),
        ...field(
          'Rafters',
          pick(
            r.rafterSize,
            Object.keys(LUMBER).map((k) => [k, k]),
            (v) => up({ rafterSize: v }),
            'Rafter size',
          ),
        ),
        ...field(
          'Framing',
          pick(
            r.framing,
            [
              ['rafters', 'Rafters, built on site'],
              ['trusses', 'Trusses, from a maker'],
            ],
            (v) => up({ framing: v }),
            'Roof framing',
          ),
        ),
        ...['soffit', 'fascia', 'gutters'].flatMap((k) =>
          field(
            { soffit: 'Soffit', fascia: 'Fascia', gutters: 'Gutters' }[k],
            pick(
              r.trim?.[k] ? 'on' : 'off',
              [
                ['on', 'On'],
                ['off', 'Off'],
              ],
              (v) => up({ trim: { ...(r.trim ?? {}), [k]: v === 'on' } }),
              k,
            ),
          ),
        ),
        ...(r.type === 'shed'
          ? field(
              'Low edge',
              pick(r.shedLow, p.outline ? r.polygon.map((_, i) => [i, `Edge ${i + 1}`]) : [], (v) => up({ shedLow: num(v) }), 'Low edge'),
            )
          : []),
      ),
      ...(q
        ? [
            h(
              'div',
              { class: 'kv result' },
              ...field(
                'Roof area',
                h('strong', {}, `${q.roofArea} sq ft (${q.squares} squares, ${q.squaresWithWaste} with ${Math.round(r.waste * 100)}% waste)`),
              ),
              ...field('Ridge height', h('span', {}, `${fmt(q.ridgeHeight)} (${fmt(q.riseOverPlate)} above the walls, ${q.angle} degrees)`)),
              ...field('Ridge / hips', h('span', {}, `${fmt(q.ridgeLength)} / ${fmt(q.hipLength)}`)),
              ...field('Eaves / rakes', h('span', {}, `${fmt(q.eaveLength)} / ${fmt(q.rakeLength)}`)),
              ...field('Rafters', h('span', {}, `${q.rafters} pieces, ${fmt(q.rafterFeet)} total, longest ${fmt(q.longestRafter)}`)),
            ),
          ]
        : []),
      ...(p.trim?.quantities
        ? [
            h(
              'div',
              { class: 'kv result' },
              ...field('Roof edge', h('span', {}, `fascia ${fmt(p.trim.quantities.fasciaFeet)}, soffit ${p.trim.quantities.soffitArea} sq ft`)),
              ...(p.trim.quantities.gutterFeet
                ? field(
                    'Gutters',
                    h('span', {}, `${fmt(p.trim.quantities.gutterFeet)}, ${p.trim.quantities.downspouts} downspouts (${fmt(p.trim.quantities.downspoutFeet)})`),
                  )
                : []),
            ),
          ]
        : []),
      ...(p.trusses
        ? [
            h(
              'div',
              { class: 'kv result' },
              ...(p.trusses.count
                ? [
                    ...field('Trusses', h('strong', {}, `${p.trusses.count} at ${p.trusses.spacing} in, spanning ${fmt(p.trusses.span)}`)),
                    ...field('Rise', h('span', {}, `${fmt(p.trusses.rise)} over the bearing walls`)),
                  ]
                : []),
            ),
          ]
        : []),
      ...(p.trusses?.problems ?? []).map((t) => h('p', { class: 'warn' }, t)),
      ...(p.trusses?.notes ?? []).map((t) => h('p', { class: 'muted' }, t)),
      ...(p.trim?.notes ?? []).map((t) => h('p', { class: 'muted' }, t)),
      ...messages(p),
      del('roofs', r.id),
    ];
  }
  function floorProps(p) {
    const f = p.floor,
      up = (c) => getApp().updateArch('floors', f.id, c),
      t = p.totals;
    return [
      h('h3', {}, f.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'For',
          pick(
            f.mode,
            [
              ['floor', 'A floor'],
              ['ceiling', 'A ceiling'],
            ],
            (v) => up({ mode: v }),
            'Floor or ceiling',
          ),
        ),
        ...field(
          'Lumber',
          pick(
            f.size,
            Object.keys(LUMBER).map((k) => [k, k]),
            (v) => up({ size: v }),
            'Lumber',
          ),
        ),
        ...field(
          'Spacing (in)',
          pick(
            f.spacing,
            [
              ['12', '12'],
              ['16', '16'],
              ['19.2', '19.2'],
              ['24', '24'],
            ],
            (v) => up({ spacing: num(v) }),
            'Spacing',
          ),
        ),
        ...field(
          'Direction',
          pick(
            f.direction,
            [
              ['auto', 'The short way'],
              ['x', 'Along x'],
              ['y', 'Along y'],
            ],
            (v) => up({ direction: v }),
            'Joist direction',
          ),
        ),
        ...field(
          'Beams at (ft)',
          input(
            f.beams.map((b) => r2(b)).join(', '),
            (v) =>
              up({
                beams: v
                  .split(/[,\s]+/)
                  .filter(Boolean)
                  .map(len),
              }),
            'Beam positions across the span, feet from the first edge',
          ),
        ),
      ),
      ...(t
        ? [
            h(
              'div',
              { class: 'kv result' },
              ...field('Joists', h('strong', {}, `${t.joists} at ${f.spacing} in, ${fmt(t.spanOfJoists)} span`)),
              ...field('Also', h('span', {}, `${t.rim} rim, ${t.headers} headers, ${t.trimmers} trimmers, ${t.blocking} blocking`)),
              ...field('Lumber', h('span', {}, `${p.lumber.map((l) => `${l.count} x ${l.size} x ${l.stock}'`).join(', ')}`)),
              ...field('Board feet', h('span', {}, String(t.boardFeet))),
            ),
          ]
        : []),
      ...messages(p),
      del('floors', f.id),
    ];
  }
  // the roof faces with a slope, named by the direction they face, for choosing where something goes; centre() is a point a little below the middle of a face
  function roofFaces() {
    const app = getApp(),
      roofs = app.view.arch.roofs.filter((r) => r.faces?.length);
    if (!roofs.length) throw new Error('Add a roof first (Build > Add roof), then put this on it');
    const compass = (f) => {
      const pl = f.plane ?? planeOf(f.poly3),
        g = Math.hypot(pl.A, pl.B);
      if (g < 1e-6) return '';
      const dx = -pl.A / g,
        dy = -pl.B / g;
      return Math.abs(dy) >= Math.abs(dx) ? (dy < 0 ? 'south' : 'north') : dx < 0 ? 'west' : 'east';
    };
    const faceOpts = roofs.flatMap((r) =>
      r.faces
        .filter((f) => compass(f))
        .map((f, i) => [
          `${r.roof.id}|${f.edge}`,
          `${r.roof.name}: the ${compass(f)}-facing slope${r.faces.filter((x) => compass(x) === compass(f)).length > 1 ? ` (${i + 1})` : ''}`,
        ]),
    );
    if (!faceOpts.length) throw new Error('These roofs are flat: this needs a slope to sit on');
    const centre = (rs, roofId, edge) => {
      const rp = rs.find((x) => x.roof.id === roofId),
        face = rp.faces.find((f) => String(f.edge) === edge),
        c = face.poly2.reduce((a, q) => ({ x: a.x + q.x / face.poly2.length, y: a.y + q.y / face.poly2.length }), { x: 0, y: 0 });
      return { x: Math.round(c.x * 4) / 4, y: Math.round(c.y * 4) / 4 };
    };
    return { roofs, faceOpts, centre };
  }
  function penetrationProps(kind, p) {
    const d = p[kind === 'chimneys' ? 'chimney' : 'skylight'],
      up = (c) => getApp().updateArch(kind, d.id, c),
      roofs = getApp().view.arch.roofs,
      q = p.quantities,
      isC = kind === 'chimneys';
    return [
      h('h3', {}, d.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(d.name, (v) => up({ name: v }), 'Name'),
        ),
        ...field(
          'Roof',
          pick(
            d.roofId,
            roofs.map((r) => [r.roof.id, r.roof.name]),
            (v) => up({ roofId: v }),
            'Roof',
          ),
        ),
        ...field(
          'Position x',
          input(fmt(d.x), (v) => up({ x: len(v) }), 'Position x'),
        ),
        ...field(
          'Position y',
          input(fmt(d.y), (v) => up({ y: len(v) }), 'Position y'),
        ),
        ...field(
          'Width',
          input(fmt(d.width), (v) => up({ width: len(v) }), 'Width'),
        ),
        ...(isC
          ? [
              ...field(
                'Depth',
                input(fmt(d.depth), (v) => up({ depth: len(v) }), 'Depth'),
              ),
              ...field(
                'Turn (degrees)',
                input(String(d.rotation), (v) => up({ rotation: num(v) }), 'Rotation'),
              ),
              ...field(
                'Starts at',
                input(fmt(d.base), (v) => up({ base: len(v) }), 'Base'),
              ),
              ...field(
                'Extra height',
                input(fmt(d.extra), (v) => up({ extra: len(v) }), 'Extra height'),
              ),
            ]
          : [
              ...field(
                'Length',
                input(fmt(d.length), (v) => up({ length: len(v) }), 'Length'),
              ),
              ...field(
                'Kind',
                pick(
                  d.kind,
                  [
                    ['fixed', 'Fixed'],
                    ['venting', 'Venting'],
                  ],
                  (v) => up({ kind: v }),
                  'Kind',
                ),
              ),
            ]),
      ),
      ...(q
        ? [
            h(
              'div',
              { class: 'kv result' },
              ...(isC
                ? [
                    ...field('Top', h('strong', {}, fmt(p.geometry.top))),
                    ...field('Above the roof', h('span', {}, fmt(q.aboveRoof))),
                    ...field('Masonry', h('span', {}, `${q.masonryVolume} cu ft, ${q.faceArea} sq ft of face`)),
                  ]
                : [
                    ...field('Area', h('strong', {}, `${q.area} sq ft`)),
                    ...field('Flashing', h('span', {}, fmt(q.flashingFeet))),
                    ...field('Roof pitch', h('span', {}, `${q.pitch}:12`)),
                  ]),
            ),
          ]
        : []),
      ...messages(p),
      del(kind, d.id),
    ];
  }
  function dormerProps(p) {
    const d = p.dormer,
      up = (c) => getApp().updateArch('dormers', d.id, c),
      roofs = getApp().view.arch.roofs;
    return [
      h('h3', {}, d.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(d.name, (v) => up({ name: v }), 'Dormer name'),
        ),
        ...field(
          'Kind',
          pick(
            d.type,
            [
              ['gable', 'Gable'],
              ['shed', 'Shed'],
              ['hip', 'Hip'],
            ],
            (v) => up({ type: v }),
            'Dormer kind',
          ),
        ),
        ...field(
          'Roof',
          pick(
            d.roofId,
            roofs.map((r) => [r.roof.id, r.roof.name]),
            (v) => up({ roofId: v }),
            'Roof',
          ),
        ),
        ...field(
          'Position x',
          input(fmt(d.x), (v) => up({ x: len(v) }), 'Dormer position x'),
        ),
        ...field(
          'Position y',
          input(fmt(d.y), (v) => up({ y: len(v) }), 'Dormer position y'),
        ),
        ...field(
          'Width',
          input(fmt(d.width), (v) => up({ width: len(v) }), 'Dormer width'),
        ),
        ...field(
          'Front wall',
          input(fmt(d.wallHeight), (v) => up({ wallHeight: len(v) }), 'Dormer front wall height'),
        ),
        ...field(
          'Pitch (rise in 12)',
          input(String(d.pitch || ''), (v) => up({ pitch: v === '' ? 0 : num(v) }), 'Dormer pitch, blank for the same as the roof'),
        ),
        ...field(
          'Window',
          pick(
            d.windowType,
            openingTypesFor('window').map((x) => [x.id, x.name]),
            (v) => up({ windowType: v }),
            'Dormer window',
          ),
        ),
      ),
      ...(p.quantities
        ? [
            h(
              'div',
              { class: 'kv result' },
              ...field('Ridge height', h('strong', {}, fmt(p.quantities.ridgeHeight))),
              ...field('Dormer roof', h('span', {}, `${p.quantities.roofArea} sq ft`)),
              ...field('Ridge / valleys', h('span', {}, `${fmt(p.quantities.ridgeLength)} / ${fmt(p.quantities.valleyLength)}`)),
              ...field('Walls', h('span', {}, `${p.quantities.wallArea} sq ft`)),
            ),
          ]
        : []),
      ...messages(p),
      del('dormers', d.id),
    ];
  }
  function deckProps(p) {
    const d = p.deck,
      up = (c) => getApp().updateArch('decks', d.id, c),
      t = p.totals,
      r = d.rect;
    const rectInput = (key, label) =>
      field(
        label,
        input(fmt(r[key]), (v) => up({ rect: { ...r, [key]: len(v) } }), label),
      );
    return [
      h('h3', {}, d.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(d.name, (v) => up({ name: v }), 'Deck name'),
        ),
        ...field(
          'Attached to the house on',
          pick(
            d.ledger,
            [
              ['south', 'Its south edge'],
              ['north', 'Its north edge'],
              ['east', 'Its east edge'],
              ['west', 'Its west edge'],
              ['none', 'Nothing: freestanding'],
            ],
            (v) => up({ ledger: v }),
            'Ledger side',
          ),
        ),
        ...rectInput('x0', 'Left (x)'),
        ...rectInput('x1', 'Right (x)'),
        ...rectInput('y0', 'Bottom (y)'),
        ...rectInput('y1', 'Top (y)'),
        ...field(
          'Surface to the ground',
          input(fmt(d.groundDrop), (v) => up({ groundDrop: len(v) }), 'Surface to the ground'),
        ),
        ...field(
          'Joists',
          pick(
            d.joistSize,
            Object.keys(LUMBER).map((k) => [k, k]),
            (v) => up({ joistSize: v }),
            'Joist size',
          ),
        ),
        ...field(
          'Spacing (in)',
          pick(
            d.spacing,
            [
              ['12', '12'],
              ['16', '16'],
              ['24', '24'],
            ],
            (v) => up({ spacing: num(v) }),
            'Joist spacing',
          ),
        ),
        ...field(
          'Beam',
          pick(
            d.beamSize,
            Object.keys(LUMBER).map((k) => [k, k]),
            (v) => up({ beamSize: v }),
            'Beam size',
          ),
        ),
        ...field(
          'Posts',
          pick(
            d.postSize,
            [
              ['6x6', '6x6'],
              ['4x4', '4x4'],
            ],
            (v) => up({ postSize: v }),
            'Post size',
          ),
        ),
        ...field(
          'Railing',
          pick(
            d.railing.on ? 'on' : 'off',
            [
              ['on', 'On the open sides'],
              ['off', 'None'],
            ],
            (v) => up({ railing: { ...d.railing, on: v === 'on' } }),
            'Railing',
          ),
        ),
        ...field(
          'Porch columns',
          pick(
            d.columns.on ? 'on' : 'off',
            [
              ['on', 'On'],
              ['off', 'Off'],
            ],
            (v) => up({ columns: { ...d.columns, on: v === 'on' } }),
            'Porch columns',
          ),
        ),
        ...(d.columns.on
          ? [
              ...field(
                'Column top (ft above the floor)',
                input(fmt(d.columns.top), (v) => up({ columns: { ...d.columns, top: len(v) } }), 'Column top'),
              ),
              ...field(
                'Column size (in)',
                input(String(d.columns.size), (v) => up({ columns: { ...d.columns, size: num(v) } }), 'Column size'),
              ),
              ...field(
                'Column spacing (ft)',
                input(fmt(d.columns.spacing), (v) => up({ columns: { ...d.columns, spacing: len(v) } }), 'Column spacing'),
              ),
            ]
          : []),
        ...field(
          'Stairs to the ground',
          pick(
            d.stairs.on ? d.stairs.side : 'off',
            [
              ['off', 'None'],
              ['south', 'On the south side'],
              ['north', 'On the north side'],
              ['east', 'On the east side'],
              ['west', 'On the west side'],
            ],
            (v) => up({ stairs: v === 'off' ? { ...d.stairs, on: false } : { ...d.stairs, on: true, side: v } }),
            'Stairs',
          ),
        ),
        ...(d.stairs.on
          ? [
              ...field(
                'Stair width',
                input(fmt(inchesToFeet(d.stairs.width)), (v) => up({ stairs: { ...d.stairs, width: feetToInches(len(v)) } }), 'Stair width'),
              ),
              ...field(
                'Tread depth (in)',
                input(String(d.stairs.tread), (v) => up({ stairs: { ...d.stairs, tread: num(v) } }), 'Tread depth'),
              ),
              ...field(
                'Along the side',
                input(fmt(d.stairs.offset), (v) => up({ stairs: { ...d.stairs, offset: len(v) } }), 'Stair position'),
              ),
            ]
          : []),
      ),
      ...(p.stairs
        ? [
            h(
              'div',
              { class: 'kv result' },
              ...field('Stairs', h('strong', {}, `${p.stairs.risers} risers of ${p.stairs.riser} in, ${p.stairs.treads} treads of ${p.stairs.treadDepth} in`)),
              ...field('Run', h('span', {}, `${fmt(inchesToFeet(p.stairs.run))} out, ${p.stairs.stringers} stringers of ${fmt(p.stairs.stringerLength)}`)),
              ...field('Landing pad', h('span', {}, `${p.stairs.landingYards} cu yd`)),
            ),
          ]
        : []),
      ...(t
        ? [
            h(
              'div',
              { class: 'kv result' },
              ...field('Joists', h('strong', {}, `${t.joists} x ${d.joistSize}, ${fmt(t.spanOfJoists)} span, ${fmt(t.cantilever)} cantilever`)),
              ...field('Posts', h('span', {}, `${t.posts} ${d.postSize}, ${fmt(t.postHeight)} high`)),
              ...field('Decking', h('span', {}, `${t.boards} boards, ${t.boardFeet} lin ft`)),
              ...field('Railing', h('span', {}, `${fmt(t.railFeet)}, ${t.railPosts} posts, ${t.balusters} balusters`)),
              ...field('Footings', h('span', {}, `${t.posts} at ${d.footingDia} in x ${d.footingDepth} in, ${t.footingYards} cu yd`)),
              ...field('Lumber', h('span', {}, p.lumber.map((l) => `${l.count} x ${l.size} x ${l.stock}'`).join(', '))),
              ...field('Area', h('span', {}, `${t.area} sq ft`)),
            ),
          ]
        : []),
      ...messages(p),
      del('decks', d.id),
    ];
  }
  function playProps(pp) {
    const p = pp.piece,
      up = (c) => getApp().updateArch('play', p.id, c);
    const zoneText = (z) =>
      z.kind === 'stationary'
        ? '6 ft all round'
        : z.kind === 'slideExit'
          ? `slide exit ${fmt(z.length)} long`
          : z.kind === 'swingPath'
            ? `${fmt(z.length)} in front and behind (twice the pivot height)`
            : `${fmt(z.length)} all round the tire`;
    return [
      h('h3', {}, p.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(p.name, (v) => up({ name: v }), 'Name'),
        ),
        ...field(
          'Kind',
          pick(
            p.kind,
            Object.entries(PLAY_KINDS).map(([k, v]) => [k, v.label]),
            (v) => up({ kind: v }),
            'Kind',
          ),
        ),
        ...field(
          'Maker',
          input(p.maker, (v) => up({ maker: v }), 'Maker'),
        ),
        ...field(
          'Model number',
          input(p.model, (v) => up({ model: v }), 'Model number'),
        ),
        ...field(
          'Age group',
          pick(p.age, Object.entries(AGE_GROUPS), (v) => up({ age: v }), 'Age group'),
        ),
        ...field(
          'Width',
          input(fmt(p.w), (v) => up({ w: len(v) }), 'Width'),
        ),
        ...field(
          'Depth',
          input(fmt(p.d), (v) => up({ d: len(v) }), 'Depth'),
        ),
        ...field(
          'Overall height',
          input(fmt(p.height), (v) => up({ height: len(v) }), 'Overall height'),
        ),
        ...field(
          p.kind === 'swing' || p.kind === 'tireSwing'
            ? 'Pivot height (fall height)'
            : p.kind === 'slide'
              ? 'Platform height (fall height)'
              : 'Highest play surface (fall height)',
          input(fmt(p.deck), (v) => up({ deck: len(v) }), 'Fall height'),
        ),
        ...(p.kind === 'tireSwing'
          ? field(
              'Chain length',
              input(fmt(p.chain), (v) => up({ chain: len(v) }), 'Chain length'),
            )
          : []),
        ...(p.kind === 'structure' || p.kind === 'slide'
          ? field(
              'Fall protection on the platform',
              pick(p.guard, Object.entries(GUARDS), (v) => up({ guard: v }), 'Fall protection'),
            )
          : []),
        ...field(
          'Position x',
          input(fmt(p.x), (v) => up({ x: len(v) }), 'Position x'),
        ),
        ...field(
          'Position y',
          input(fmt(p.y), (v) => up({ y: len(v) }), 'Position y'),
        ),
        ...field(
          'Turn (degrees)',
          input(String(p.rotation), (v) => up({ rotation: num(v) }), 'Turn'),
        ),
        ...field(
          'Price',
          input(String(p.price || ''), (v) => up({ price: v === '' ? 0 : num(v) }), 'Price'),
        ),
        ...field(
          'Ground-level component',
          pick(p.groundType, [['', 'No (or elevated only)'], ...Object.entries(GROUND_TYPES)], (v) => up({ groundType: v }), 'Ground-level component'),
        ),
        ...field(
          'Elevated play components',
          input(String(p.elevated), (v) => up({ elevated: num(v) }), 'Elevated play components'),
        ),
        ...(p.elevated
          ? [
              ...field(
                'Reached by ramp',
                input(String(p.elevatedRamp), (v) => up({ elevatedRamp: num(v) }), 'Reached by ramp'),
              ),
              ...field(
                'Reached by transfer system',
                input(String(p.elevatedTransfer), (v) => up({ elevatedTransfer: num(v) }), 'Reached by transfer system'),
              ),
            ]
          : []),
      ),
      h(
        'p',
        { class: 'muted' },
        `Use zone: ${pp.zones.map(zoneText).join('; ')}. From the CPSC Public Playground Safety Handbook. Sizes are generic starting values: type the product's own.`,
      ),
      ...messages(pp),
      h(
        'div',
        { class: 'btnrow' },
        h(
          'button',
          { type: 'button', onclick: () => run2(() => pickFile('.glb,.obj', (f) => loadModel('play', p.id, f))) },
          p.model3d ? 'Replace 3D model' : 'Load 3D model (GLB or OBJ)',
        ),
        h(
          'button',
          { type: 'button', onclick: () => run2(() => pickFile('.dxf', (f) => loadTopView('play', p.id, f))) },
          p.topView ? 'Replace top view' : 'Load top view (DXF)',
        ),
        p.model3d || p.topView
          ? h('button', { type: 'button', onclick: () => run2(() => up({ model3d: null, topView: null })) }, 'Back to the generic shape')
          : null,
      ),
      p.model3d || p.topView
        ? h(
            'p',
            { class: 'muted' },
            [
              p.model3d ? `3D model: ${p.model3d.name || 'imported'} (${Math.round(p.model3d.indices.length / 3)} triangles)` : '',
              p.topView ? `top view: ${p.topView.name || 'imported'} (${p.topView.lines.length} lines)` : '',
            ]
              .filter(Boolean)
              .join('; ') + '. Both stretch to the width, depth and height above.',
          )
        : null,
      del('play', p.id),
    ];
  }
  function surfacingProps(sp) {
    const s = sp.surfacing,
      up = (c) => getApp().updateArch('surfacing', s.id, c),
      setPt = (i, k, v) => up({ points: s.points.map((q, j) => (j === i ? { ...q, [k]: len(v) } : q)) });
    const facts = [
      `${sp.area} sq ft.`,
      sp.protects ? `Protects to ${fmt(sp.protects)}: ${sp.why}.` : `Not rated: ${sp.why}.`,
      sp.cubicYards ? `About ${sp.cubicYards} cu yd to order (installed a quarter deeper than the compressed depth; confirm with the supplier).` : '',
      sp.edgingFeet ? `${EDGINGS[s.edging]}: ${fmt(sp.edgingFeet)}.` : '',
      sp.cost ? `Cost $${sp.cost.toFixed(2)}.` : '',
    ];
    return [
      h('h3', {}, s.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(s.name, (v) => up({ name: v }), 'Name'),
        ),
        ...field(
          'Material',
          pick(
            s.material,
            Object.entries(SURFACES).map(([k, v]) => [k, v.label]),
            (v) => up({ material: v }),
            'Material',
          ),
        ),
        ...field(
          'Depth (in)',
          input(String(s.depth), (v) => up({ depth: num(v) }), 'Depth'),
        ),
        ...(SURFACES[s.material].loose
          ? []
          : field(
              'Rated critical height (ft)',
              input(String(s.rated || ''), (v) => up({ rated: v === '' ? 0 : num(v) }), 'Rated height'),
            )),
        ...field(
          'Price per sq ft',
          input(String(s.pricePerSqFt || ''), (v) => up({ pricePerSqFt: v === '' ? 0 : num(v) }), 'Price per sq ft'),
        ),
        ...field(
          'Border',
          pick(s.edging, Object.entries(EDGINGS), (v) => up({ edging: v }), 'Border'),
        ),
        ...(s.edging === 'none'
          ? []
          : field(
              'Border price per ft',
              input(String(s.edgingPerFt || ''), (v) => up({ edgingPerFt: v === '' ? 0 : num(v) }), 'Border price per ft'),
            )),
        ...field(
          'Accessible surface (ASTM F1951)',
          pick(
            s.f1951 ? 'yes' : 'no',
            [
              ['yes', 'Yes, certified'],
              ['no', 'No'],
            ],
            (v) => up({ f1951: v === 'yes' }),
            'Accessible surface',
          ),
        ),
        ...s.points.flatMap((q, i) => [
          ...field(
            `Corner ${i + 1} x`,
            input(fmt(q.x), (v) => setPt(i, 'x', v), `Corner ${i + 1} x`),
          ),
          ...field(
            `Corner ${i + 1} y`,
            input(fmt(q.y), (v) => setPt(i, 'y', v), `Corner ${i + 1} y`),
          ),
        ]),
      ),
      h('p', { class: 'muted' }, facts.filter(Boolean).join(' ')),
      ...messages(sp),
      del('surfacing', s.id),
    ];
  }
  function routeProps(rp) {
    const r = rp.route,
      up = (c) => getApp().updateArch('playRoutes', r.id, c),
      setPt = (i, k, v) => up({ points: r.points.map((q, j) => (j === i ? { ...q, [k]: len(v) } : q)) });
    const acc = getApp().view.arch.playAccess?.facts ?? {};
    return [
      h('h3', {}, r.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(r.name, (v) => up({ name: v }), 'Name'),
        ),
        ...field(
          'Clear width (in)',
          input(String(r.width), (v) => up({ width: num(v) }), 'Clear width'),
        ),
        ...r.points.flatMap((q, i) => [
          ...field(
            `Point ${i + 1} x`,
            input(fmt(q.x), (v) => setPt(i, 'x', v), `Point ${i + 1} x`),
          ),
          ...field(
            `Point ${i + 1} y`,
            input(fmt(q.y), (v) => setPt(i, 'y', v), `Point ${i + 1} y`),
          ),
        ]),
      ),
      h(
        'div',
        { class: 'btnrow' },
        h(
          'button',
          {
            type: 'button',
            onclick: () => {
              const a = r.points[r.points.length - 2],
                b = r.points[r.points.length - 1];
              run2(() => up({ points: [...r.points, { x: b.x + (b.x - a.x), y: b.y + (b.y - a.y) }] }));
            },
          },
          'Add a corner at the end',
        ),
        r.points.length > 2
          ? h('button', { type: 'button', onclick: () => run2(() => up({ points: r.points.slice(0, -1) })) }, 'Remove the last corner')
          : null,
      ),
      h(
        'p',
        { class: 'muted' },
        `${fmt(rp.length)} long. On the routes: ${acc.groundOnRoute ?? 0} of ${acc.ground ?? 0} ground-level components (${acc.typesOnRoute ?? 0} of ${acc.types ?? 0} types); ${(acc.ramp ?? 0) + (acc.transfer ?? 0)} of ${acc.elevated ?? 0} elevated components reached by ramp or transfer. ADA 2010 Standards 240 and 1008.`,
      ),
      ...messages(rp),
      del('playRoutes', r.id),
    ];
  }
  // deed calls typed one per line: bearing, distance, setback (commas or two spaces between them)
  function parseCalls(text) {
    return String(text ?? '')
      .split(/\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l, i) => {
        const parts = l.split(/\s*,\s*|\t+/);
        if (parts.length < 2) throw new Error(`Call ${i + 1}: write the bearing, then a comma, then the distance (and a setback if there is one)`);
        const distance = Number(parts[1]),
          setback = parts[2] === undefined || parts[2] === '' ? 0 : Number(parts[2]);
        if (!(distance > 0)) throw new Error(`Call ${i + 1}: "${parts[1]}" is not a distance in feet`);
        if (!(setback >= 0)) throw new Error(`Call ${i + 1}: "${parts[2]}" is not a setback in feet`);
        return { bearing: parts[0], distance, setback };
      });
  }
  function lotProps(lp) {
    const l = lp.lot,
      up = (c) => getApp().updateArch('lots', l.id, c);
    const text = l.calls.map((c) => `${c.bearing}, ${c.distance}, ${c.setback}`).join('\n');
    return [
      h('h3', {}, l.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(l.name, (v) => up({ name: v }), 'Name'),
        ),
        ...field(
          'Point of beginning x',
          input(fmt(l.start.x), (v) => up({ start: { ...l.start, x: len(v) } }), 'Point of beginning x'),
        ),
        ...field(
          'Point of beginning y',
          input(fmt(l.start.y), (v) => up({ start: { ...l.start, y: len(v) } }), 'Point of beginning y'),
        ),
      ),
      h('label', { class: 'muted' }, 'Calls: bearing, distance (ft), setback (ft), one per line'),
      h(
        'textarea',
        {
          rows: Math.min(12, l.calls.length + 1),
          'aria-label': 'Calls',
          style: 'width:100%;font-family:monospace',
          onchange: (e) => run2(() => up({ calls: parseCalls(e.target.value) })),
        },
        text,
      ),
      lp.polygon
        ? h(
            'p',
            { class: 'muted' },
            `${lp.area} sq ft (${lp.acres} acres), perimeter ${fmt(lp.perimeter)}. Closure: ${lp.misclosure ? `misses by ${lp.misclosure} ft (1 in ${lp.precision})` : 'exact'}.${lp.buildableArea !== null ? ` Inside the setbacks: ${lp.buildableArea} sq ft.` : ''} Setbacks come from the local zoning code: confirm them there.`,
          )
        : null,
      h(
        'table',
        { class: 'mini' },
        h('tr', {}, h('th', {}, '#'), h('th', {}, 'Bearing'), h('th', {}, 'Distance'), h('th', {}, 'Setback')),
        ...lp.legs.map((g, i) =>
          h(
            'tr',
            {},
            h('td', {}, String(i + 1)),
            h('td', {}, formatBearing(g.azimuth)),
            h('td', {}, fmt(g.distance)),
            h('td', {}, g.setback ? fmt(g.setback) : ''),
          ),
        ),
      ),
      ...messages(lp),
      del('lots', l.id),
    ];
  }
  function plantProps(pp) {
    const p = pp.plant,
      s = pp.species,
      upd = (c) => getApp().updateArch('plants', p.id, c);
    return [
      h('h3', {}, p.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(p.name, (v) => upd({ name: v }), 'Name'),
        ),
        ...field(
          'Plant',
          pick(
            p.species,
            Object.entries(PLANTS).map(([k, q]) => [k, `${PLANT_TYPES[q.type]}: ${q.label}`]),
            (v) => upd({ species: v, name: PLANTS[v].label }),
            'Plant',
          ),
        ),
        ...field(
          'Planted at',
          input(p.planted, (v) => upd({ planted: v }), 'Planted at'),
        ),
        ...field(
          'Spread when planted (ft)',
          input(String(p.plantedSpread), (v) => upd({ plantedSpread: num(v) }), 'Spread when planted'),
        ),
        ...field(
          'Position x',
          input(fmt(p.x), (v) => upd({ x: len(v) }), 'Position x'),
        ),
        ...field(
          'Position y',
          input(fmt(p.y), (v) => upd({ y: len(v) }), 'Position y'),
        ),
        ...field(
          'Price',
          input(String(p.price || ''), (v) => upd({ price: v === '' ? 0 : num(v) }), 'Price'),
        ),
      ),
      h(
        'p',
        { class: 'muted' },
        `${s.botanical}. ${PLANT_TYPES[s.type]}, about ${s.height} ft tall and ${s.spread} ft wide when mature (${s.years} years or so); zones ${s.zoneLo} to ${s.zoneHi}; ${s.sun}; ${s.water} water. Typical values: confirm with a local nursery.` +
          (getApp().view.arch.growthYears
            ? ` Drawn at ${getApp().view.arch.growthYears >= 100 ? 'full size' : `year ${getApp().view.arch.growthYears}`}: about ${pp.now.height} ft tall and ${pp.now.spread} ft wide.`
            : ''),
      ),
      ...messages(pp),
      h(
        'div',
        { class: 'btnrow' },
        h(
          'button',
          { type: 'button', onclick: () => run2(() => pickFile('.glb,.obj', (f) => loadModel('plants', p.id, f))) },
          p.model3d ? 'Replace 3D model' : 'Load 3D model (GLB or OBJ)',
        ),
        p.model3d ? h('button', { type: 'button', onclick: () => run2(() => upd({ model3d: null })) }, 'Back to the simple crown') : null,
      ),
      del('plants', p.id),
    ];
  }
  function drainageProps(kind, item, rows) {
    const upd = (c) => getApp().updateArch(kind, item.id, c),
      setPt = (i, k, v) => upd({ points: item.points.map((q, j) => (j === i ? { ...q, [k]: len(v) } : q)) }),
      n = (label, key) =>
        field(
          label,
          input(String(item[key]), (v) => upd({ [key]: v === '' ? undefined : num(v) }), label),
        );
    const f = [
      ...field(
        'Name',
        input(item.name, (v) => upd({ name: v }), 'Name'),
      ),
    ];
    if (kind === 'swales')
      f.push(
        ...field(
          'What',
          pick(
            item.kind,
            [
              ['swale', 'Swale'],
              ['berm', 'Berm'],
            ],
            (v) => upd({ kind: v }),
            'What',
          ),
        ),
        ...n(item.kind === 'berm' ? 'Height (ft)' : 'Depth (ft)', 'depth'),
        ...n('Width (ft)', 'width'),
      );
    if (kind === 'drains')
      f.push(
        ...field(
          'What',
          pick(
            item.kind,
            Object.entries(DRAIN_KINDS).map(([k, v]) => [k, v.label]),
            (v) => upd({ kind: v }),
            'What',
          ),
        ),
        ...n('Rim to invert (ft)', 'depth'),
        ...field(
          'Position x',
          input(fmt(item.x), (v) => upd({ x: len(v) }), 'Position x'),
        ),
        ...field(
          'Position y',
          input(fmt(item.y), (v) => upd({ y: len(v) }), 'Position y'),
        ),
      );
    if (kind === 'drainRuns')
      f.push(
        ...n('Pipe size (in)', 'size'),
        ...n('Cover at the start (ft)', 'cover'),
        ...n('Roof or paving it drains (sq ft)', 'serves'),
        ...n('Runoff coefficient', 'c'),
      );
    if (item.points)
      f.push(
        ...item.points.flatMap((q, i) => [
          ...field(
            `Point ${i + 1} x`,
            input(fmt(q.x), (v) => setPt(i, 'x', v), `Point ${i + 1} x`),
          ),
          ...field(
            `Point ${i + 1} y`,
            input(fmt(q.y), (v) => setPt(i, 'y', v), `Point ${i + 1} y`),
          ),
        ]),
      );
    return [h('h3', {}, item.name), h('div', { class: 'kv' }, ...f), ...rows.map((t) => h('p', { class: 'muted' }, t)), del(kind, item.id)];
  }
  function spotProps(sp) {
    const s = sp.spot,
      upd = (c) => getApp().updateArch('spots', s.id, c),
      row = getApp().view.arch.grading?.spots.find((r) => r.spot.id === s.id);
    return [
      h('h3', {}, s.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(s.name, (v) => upd({ name: v }), 'Name'),
        ),
        ...field(
          'Proposed elevation (ft)',
          input(String(s.z), (v) => upd({ z: num(v) }), 'Proposed elevation'),
        ),
        ...field(
          'Replaces survey points within (ft)',
          input(String(s.radius), (v) => upd({ radius: num(v) }), 'Replaces survey points within'),
        ),
        ...field(
          'Position x',
          input(fmt(s.x), (v) => upd({ x: len(v) }), 'Position x'),
        ),
        ...field(
          'Position y',
          input(fmt(s.y), (v) => upd({ y: len(v) }), 'Position y'),
        ),
      ),
      h(
        'p',
        { class: 'muted' },
        row && row.existing !== null
          ? `Existing ground ${row.existing} ft: ${row.change >= 0 ? `fill ${row.change}` : `cut ${-row.change}`} ft.`
          : 'Outside the surveyed ground.',
      ),
      del('spots', s.id),
    ];
  }
  function structureProps(sp) {
    const s = sp.structure,
      upd = (c) => getApp().updateArch('structures', s.id, c),
      n = (label, key, title = label) =>
        field(
          label,
          input(String(s[key]), (v) => upd({ [key]: v === '' ? undefined : num(v) }), title),
        );
    const f = [
      ...field(
        'Name',
        input(s.name, (v) => upd({ name: v }), 'Name'),
      ),
      ...field(
        'What',
        pick(
          s.type,
          Object.entries(STRUCTURE_TYPES).map(([k, v]) => [k, v.label]),
          (v) =>
            upd({
              type: v,
              width: undefined,
              depth: undefined,
              height: undefined,
              post: undefined,
              spacing: undefined,
              overhang: undefined,
              pitch: undefined,
              items: undefined,
              name: STRUCTURE_TYPES[v].label,
            }),
          'What',
        ),
      ),
      ...n('Width (ft)', 'width', 'Width'),
      ...n('Depth (ft)', 'depth', 'Depth'),
      ...n('Height (ft)', 'height', 'Height'),
      ...n('Turn (degrees)', 'rotation', 'Turn'),
    ];
    if (s.type !== 'kitchen') f.push(...n('Posts (in square)', 'post', 'Posts'), ...n('Overhang (ft)', 'overhang', 'Overhang'));
    if (s.type === 'pergola' || s.type === 'arbor') f.push(...n('Rafter spacing (in)', 'spacing', 'Rafter spacing'));
    if (s.type === 'shed' || s.type === 'gazebo') f.push(...n('Roof pitch (in 12)', 'pitch', 'Roof pitch'));
    if (s.type === 'kitchen')
      f.push(
        ...field(
          'Along the counter',
          input(
            s.items.join(', '),
            (v) =>
              upd({
                items: v
                  .split(/[,\s]+/)
                  .map((t) => t.trim())
                  .filter(Boolean),
              }),
            'Along the counter',
          ),
        ),
      );
    f.push(
      ...field(
        'Centre x',
        input(fmt(s.x), (v) => upd({ x: len(v) }), 'Centre x'),
      ),
      ...field(
        'Centre y',
        input(fmt(s.y), (v) => upd({ y: len(v) }), 'Centre y'),
      ),
    );
    return [
      h('h3', {}, s.name),
      h('div', { class: 'kv' }, ...f),
      ...(s.type === 'kitchen' ? [h('p', { class: 'muted' }, `Items: ${Object.keys(KITCHEN_ITEMS).join(', ')} (in order from the left).`)] : []),
      h('table', { class: 'takeoff' }, ...sp.rows.map((r) => h('tr', {}, h('td', {}, r.item), h('td', { class: 'n' }, `${r.qty} ${r.unit}`)))),
      h(
        'p',
        { class: 'muted' },
        'Member sizes, spacings and the permit guides are starting values; check with the local code and a builder, and an engineer for snow or wind.',
      ),
      ...messages(sp),
      del('structures', s.id),
    ];
  }
  function islandProps(ip) {
    const isl = ip.island,
      upd = (c) => getApp().updateArch('islands', isl.id, c),
      inch = (v) => feetToInches(len(v)),
      run = getApp().view.runs.find((r) => r.island?.id === isl.id),
      checks = getApp().view.warnings.filter((w) => w.startsWith(`${isl.name}:`));
    return [
      h('h3', {}, isl.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(isl.name, (v) => upd({ name: v }), 'Name'),
        ),
        ...field(
          'Kind',
          pick(
            isl.kind,
            [
              ['island', 'Island'],
              ['peninsula', 'Peninsula'],
            ],
            (v) => upd({ kind: v }),
            'Kind',
          ),
        ),
        ...field(
          'Length of the cabinets',
          input(fmt(inchesToFeet(isl.lengthIn)), (v) => upd({ lengthIn: inch(v) }), 'Length'),
        ),
        ...field(
          'Depth of the cabinets',
          input(fmt(inchesToFeet(isl.depthIn)), (v) => upd({ depthIn: inch(v) }), 'Depth'),
        ),
        ...field(
          'Turn (degrees)',
          input(String(isl.angle), (v) => upd({ angle: num(v) }), 'Turn'),
        ),
        ...field(
          'Middle x',
          input(fmt(isl.x), (v) => upd({ x: len(v) }), 'Middle x'),
        ),
        ...field(
          'Middle y',
          input(fmt(isl.y), (v) => upd({ y: len(v) }), 'Middle y'),
        ),
        ...field(
          'Seating overhang (in)',
          input(String(isl.overhang), (v) => upd({ overhang: num(v) }), 'Seating overhang'),
        ),
        ...field(
          'Overhang at the ends (in)',
          input(String(isl.endOverhang), (v) => upd({ endOverhang: num(v) }), 'End overhang'),
        ),
        ...field(
          'Counter height',
          pick(
            isl.counterHeight,
            [
              [30, 'Table, 30 in'],
              [36, 'Counter, 36 in'],
              [42, 'Bar, 42 in'],
            ],
            (v) => upd({ counterHeight: num(v) }),
            'Counter height',
          ),
        ),
        ...field(
          'Seats (blank: as many as fit)',
          input(isl.seats < 0 ? '' : String(isl.seats), (v) => upd({ seats: v.trim() === '' ? -1 : num(v) }), 'Seats'),
        ),
        ...field(
          'Cooks at once',
          pick(
            isl.cooks,
            [
              [1, 'One (42 in aisle)'],
              [2, 'Two (48 in aisle)'],
            ],
            (v) => upd({ cooks: num(v) }),
            'Cooks',
          ),
        ),
        ...field(
          'People walk behind the seats',
          pick(
            isl.walkBehind ? 'yes' : 'no',
            [
              ['no', 'No (36 in behind)'],
              ['yes', 'Yes (44 in behind)'],
            ],
            (v) => upd({ walkBehind: v === 'yes' }),
            'Walk behind',
          ),
        ),
      ),
      h('p', {}, `${ip.seats} seat${ip.seats === 1 ? '' : 's'}; ${run?.items.length ?? 0} cabinet${run?.items.length === 1 ? '' : 's'} on it.`),
      h(
        'p',
        { class: 'muted' },
        'Add cabinets to it as to a wall: pick one in the catalog and click on the island. Drag the counter to move it. The clearances are the NKBA guidelines as commonly quoted: starting values to confirm.',
      ),
      ...checks.map((t) => h('p', { class: 'warn' }, t.slice(isl.name.length + 2))),
      ...messages(ip),
      del('islands', isl.id),
    ];
  }
  function postProps(pp) {
    const p = pp.post,
      upd = (c) => getApp().updateArch('loads', p.id, c),
      row = getApp().view.arch.loadPath?.rows.find((r) => r.id === p.id);
    return [
      h('h3', {}, p.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(p.name, (v) => upd({ name: v }), 'Name'),
        ),
        ...field(
          'Post size',
          input(p.size, (v) => upd({ size: v }), 'Post size'),
        ),
        ...field(
          'Load (lb, 0 if not known)',
          input(String(p.load), (v) => upd({ load: num(v) }), 'Load'),
        ),
        ...field(
          'Position x',
          input(fmt(p.x), (v) => upd({ x: len(v) }), 'Position x'),
        ),
        ...field(
          'Position y',
          input(fmt(p.y), (v) => upd({ y: len(v) }), 'Position y'),
        ),
      ),
      ...(row ? [h('p', {}, `Sits on ${row.on}.`)] : []),
      h(
        'p',
        { class: 'muted' },
        'The load path shows where loads go; it does not size posts, beams, headers or footings. Have them sized by the span tables or an engineer.',
      ),
      ...messages(pp),
      del('loads', p.id),
    ];
  }
  function hvacProps(hp) {
    const u = hp.unit,
      upd = (c) => getApp().updateArch('hvac', u.id, c),
      reg = getApp().view.arch.mechanical?.registers.find((x) => x.id === u.id);
    return [
      h('h3', {}, u.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(u.name, (v) => upd({ name: v }), 'Name'),
        ),
        ...field(
          'What',
          pick(
            u.type,
            Object.entries(HVAC_TYPES).map(([k, v]) => [k, v.label]),
            (v) => upd({ type: v, name: HVAC_TYPES[v].label, tons: undefined }),
            'What',
          ),
        ),
        ...(u.type === 'supply' || u.type === 'return'
          ? field(
              'Airflow (CFM, blank to share)',
              input(u.cfm === null ? '' : String(u.cfm), (v) => upd({ cfm: v === '' ? null : num(v) }), 'Airflow'),
            )
          : []),
        ...(u.tons !== null
          ? field(
              'Capacity (tons)',
              input(String(u.tons), (v) => upd({ tons: num(v) }), 'Capacity'),
            )
          : []),
        ...field(
          'Position x',
          input(fmt(u.x), (v) => upd({ x: len(v) }), 'Position x'),
        ),
        ...field(
          'Position y',
          input(fmt(u.y), (v) => upd({ y: len(v) }), 'Position y'),
        ),
      ),
      ...(reg ? [h('p', {}, `${reg.cfm} CFM${reg.own ? '' : ', its share of the room target'}.`)] : []),
      h(
        'p',
        { class: 'muted' },
        'Room targets (1 CFM a sq ft), 400 CFM a ton and the duct velocity limits are starting values: confirm with a Manual J load and an HVAC designer.',
      ),
      ...messages(hp),
      del('hvac', u.id),
    ];
  }
  function ductProps(dp) {
    const D = dp.duct,
      upd = (c) => getApp().updateArch('ducts', D.id, c),
      row = getApp().view.arch.mechanical?.ducts.find((x) => x.id === D.id);
    return [
      h('h3', {}, D.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(D.name, (v) => upd({ name: v }), 'Name'),
        ),
        ...field(
          'What',
          pick(
            D.kind,
            Object.entries(DUCT_KINDS).map(([k, v]) => [k, v.label]),
            (v) => upd({ kind: v, name: DUCT_KINDS[v].label, size: undefined }),
            'What',
          ),
        ),
        ...field(
          'Round size',
          pick(
            String(D.size),
            ROUND_SIZES.map((s) => [String(s), `${s} in`]),
            (v) => upd({ size: num(v) }),
            'Round size',
          ),
        ),
        ...(D.kind === 'supply'
          ? field(
              'Trunk or branch',
              pick(
                D.trunk ? 'trunk' : 'branch',
                [
                  ['branch', 'Branch'],
                  ['trunk', 'Trunk'],
                ],
                (v) => upd({ trunk: v === 'trunk' }),
                'Trunk or branch',
              ),
            )
          : []),
        ...field(
          'Material',
          input(D.material, (v) => upd({ material: v }), 'Material'),
        ),
      ),
      ...(row
        ? [
            h(
              'p',
              {},
              `${dp.length} ft, ${row.outlets} ${D.kind === 'supply' ? 'register' : 'grille'}${row.outlets === 1 ? '' : 's'} within 3 ft: ${row.cfm} CFM at ${row.velocity} fpm (limit ${row.limit})${row.want && row.want !== D.size ? `; ${row.want} in keeps under it` : ''}.`,
            ),
          ]
        : []),
      ...messages(dp),
      del('ducts', D.id),
    ];
  }
  function fixtureProps(fp) {
    const f = fp.fixture,
      T = FIXTURES[f.type],
      upd = (c) => getApp().updateArch('fixtures', f.id, c);
    return [
      h('h3', {}, f.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(f.name, (v) => upd({ name: v }), 'Name'),
        ),
        ...field(
          'What',
          pick(
            f.type,
            Object.entries(FIXTURES).map(([k, v]) => [k, v.label]),
            (v) => upd({ type: v, name: FIXTURES[v].label }),
            'What',
          ),
        ),
        ...field(
          'Turn (degrees)',
          input(String(f.rotation), (v) => upd({ rotation: num(v) }), 'Turn'),
        ),
        ...field(
          'Position x',
          input(fmt(f.x), (v) => upd({ x: len(v) }), 'Position x'),
        ),
        ...field(
          'Position y',
          input(fmt(f.y), (v) => upd({ y: len(v) }), 'Position y'),
        ),
      ),
      h(
        'p',
        { class: 'muted' },
        `${T.dfu} DFU, ${T.wsfu} WSFU${T.trap ? `, ${sizeLabel(T.trap)} in trap` : ''}: the commonly adopted IPC values as starting values; confirm with the local code and a plumber.`,
      ),
      ...messages(fp),
      del('fixtures', f.id),
    ];
  }
  function plumbRunProps(rp) {
    const L = rp.line,
      upd = (c) => getApp().updateArch('plumbRuns', L.id, c),
      row = getApp().view.arch.plumbing?.runs.find((x) => x.id === L.id);
    return [
      h('h3', {}, L.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(L.name, (v) => upd({ name: v }), 'Name'),
        ),
        ...field(
          'What',
          pick(
            L.kind,
            Object.entries(RUN_KINDS).map(([k, v]) => [k, v.label]),
            (v) => upd({ kind: v, name: RUN_KINDS[v].label, size: undefined, slope: undefined, material: undefined }),
            'What',
          ),
        ),
        ...field(
          'Size',
          pick(
            String(L.size),
            PLUMB_SIZES.map((s) => [String(s), `${sizeLabel(s)} in`]),
            (v) => upd({ size: num(v) }),
            'Size',
          ),
        ),
        ...(L.kind === 'drain'
          ? field(
              'Slope (in per ft)',
              input(String(L.slope), (v) => upd({ slope: num(v) }), 'Slope'),
            )
          : []),
        ...field(
          'Material',
          input(L.material, (v) => upd({ material: v }), 'Material'),
        ),
      ),
      ...(row
        ? [
            h(
              'p',
              {},
              `${rp.length} ft, ${row.fixtures} fixture${row.fixtures === 1 ? '' : 's'} within 3 ft${L.kind === 'drain' ? `: ${row.dfu} DFU, falls ${row.drop} in` : L.kind === 'vent' ? '' : `: about ${row.wsfu} WSFU`}.`,
            ),
          ]
        : []),
      ...messages(rp),
      del('plumbRuns', L.id),
    ];
  }
  function electricProps(ep) {
    const d = ep.device,
      T = DEVICE_TYPES[d.type],
      upd = (c) => getApp().updateArch('electric', d.id, c),
      targets = (getApp().view.arch.electric ?? []).filter(
        (x) =>
          x.device.id !== d.id &&
          (DEVICE_TYPES[x.device.type].group === 'light' || DEVICE_TYPES[x.device.type].group === 'outlet') &&
          (!d.levelId || !x.device.levelId || x.device.levelId === d.levelId),
      );
    const f = [
      ...field(
        'Name',
        input(d.name, (v) => upd({ name: v }), 'Name'),
      ),
      ...field(
        'What',
        pick(
          d.type,
          Object.entries(DEVICE_TYPES).map(([k, v]) => [k, v.label]),
          (v) => upd({ type: v, name: DEVICE_TYPES[v].label, height: undefined, watts: undefined }),
          'What',
        ),
      ),
      ...field(
        'Circuit',
        input(String(d.circuit), (v) => upd({ circuit: num(v) }), 'Circuit'),
      ),
      ...field(
        'Height above the floor (in, 0 on the ceiling)',
        input(String(d.height), (v) => upd({ height: num(v) }), 'Height'),
      ),
      ...(T.group === 'light'
        ? field(
            'Watts',
            input(String(d.watts), (v) => upd({ watts: num(v) }), 'Watts'),
          )
        : []),
      ...field(
        'Position x',
        input(fmt(d.x), (v) => upd({ x: len(v) }), 'Position x'),
      ),
      ...field(
        'Position y',
        input(fmt(d.y), (v) => upd({ y: len(v) }), 'Position y'),
      ),
    ];
    const works =
      T.group === 'switch'
        ? [
            h('h4', {}, 'Works'),
            ...(targets.length
              ? targets.map((x) =>
                  h(
                    'label',
                    { class: 'check' },
                    h('input', {
                      type: 'checkbox',
                      checked: d.controls.includes(x.device.id),
                      'aria-label': `Works ${x.device.id}`,
                      onchange: (e) =>
                        run2(() => upd({ controls: e.target.checked ? [...d.controls, x.device.id] : d.controls.filter((i) => i !== x.device.id) })),
                    }),
                    ` ${x.device.name} at ${fmt(x.device.x)}, ${fmt(x.device.y)}`,
                  ),
                )
              : [h('p', { class: 'muted' }, 'Place the lights first, then pick them here.')]),
          ]
        : [];
    return [
      h('h3', {}, d.name),
      h('div', { class: 'kv' }, ...f),
      ...works,
      h(
        'p',
        { class: 'muted' },
        'Mounting heights and the code checks are the commonly adopted NEC and IRC rules as starting values: confirm with the local code and an electrician.',
      ),
      ...messages(ep),
      del('electric', d.id),
    ];
  }
  function lightProps(lp) {
    const l = lp.light,
      upd = (c) => getApp().updateArch('lights', l.id, c),
      sys = getApp().view.arch.lighting,
      T = sys?.transformers.find((t) => t.transformer.id === l.id),
      trans = (getApp().view.arch.lights ?? []).filter((x) => x.light.type === 'transformer');
    const f = [
      ...field(
        'Name',
        input(l.name, (v) => upd({ name: v }), 'Name'),
      ),
      ...field(
        'What',
        pick(
          l.type,
          Object.entries(LIGHT_TYPES).map(([k, v]) => [k, v.label]),
          (v) => upd({ type: v, watts: undefined, name: LIGHT_TYPES[v].label }),
          'What',
        ),
      ),
    ];
    if (l.type === 'transformer')
      f.push(
        ...field(
          'Rating (VA)',
          pick(
            String(l.rating),
            TRANSFORMER_SIZES.map((v) => [String(v), `${v} VA`]),
            (v) => upd({ rating: num(v) }),
            'Rating',
          ),
        ),
        ...field(
          'Hours a night',
          input(String(l.hours), (v) => upd({ hours: num(v) }), 'Hours a night'),
        ),
        ...(T?.circuits ?? []).flatMap((c) =>
          field(
            `Circuit ${c.circuit} cable`,
            pick(
              c.gauge,
              Object.entries(WIRE).map(([k, v]) => [k, v.label]),
              (v) => upd({ circuits: { ...l.circuits, [String(c.circuit)]: { gauge: v } } }),
              `Circuit ${c.circuit} cable`,
            ),
          ),
        ),
      );
    else
      f.push(
        ...field(
          'Watts',
          input(String(l.watts), (v) => upd({ watts: v === '' ? undefined : num(v) }), 'Watts'),
        ),
        ...field(
          'Circuit',
          input(String(l.circuit), (v) => upd({ circuit: num(v) }), 'Circuit'),
        ),
        ...(trans.length > 1
          ? field(
              'Transformer',
              pick(l.transformer, [['', 'Nearest'], ...trans.map((t) => [t.light.id, t.light.name])], (v) => upd({ transformer: v }), 'Transformer'),
            )
          : []),
      );
    f.push(
      ...field(
        'Position x',
        input(fmt(l.x), (v) => upd({ x: len(v) }), 'Position x'),
      ),
      ...field(
        'Position y',
        input(fmt(l.y), (v) => upd({ y: len(v) }), 'Position y'),
      ),
    );
    return [
      h('h3', {}, l.name),
      h('div', { class: 'kv' }, ...f),
      ...(T
        ? [
            h(
              'table',
              { class: 'takeoff' },
              ...T.circuits.map((c) =>
                h(
                  'tr',
                  {},
                  h('td', {}, `Circuit ${c.circuit}: ${c.fixtures} lights, ${c.watts} W, ${c.length} ft ${WIRE[c.gauge].label}`),
                  h('td', { class: 'n' }, c.tap ? `${c.tap} V tap, ${c.farVolts} V at the end` : 'too long'),
                ),
              ),
              h('tr', {}, h('td', {}, `Load ${T.load} W of ${l.rating} VA`), h('td', { class: 'n' }, `${T.kwhYear} kWh a year`)),
            ),
          ]
        : []),
      h(
        'p',
        { class: 'muted' },
        'Wire resistance, cable limits, the 10.5 V fixture minimum and the 80 % transformer rule are starting values; check with the makers.',
      ),
      ...messages(lp),
      del('lights', l.id),
    ];
  }
  function headProps(hp) {
    const x = hp.head,
      upd = (c) => getApp().updateArch('sprinklers', x.id, c),
      zone = getApp().view.arch.irrigation?.zones.find((z) => z.zone === x.zone);
    return [
      h('h3', {}, x.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Head',
          pick(
            x.type,
            Object.entries(HEAD_TYPES).map(([k, v]) => [k, v.label]),
            (v) => upd({ type: v, radius: undefined, name: HEAD_TYPES[v].label }),
            'Head',
          ),
        ),
        ...field(
          'Zone',
          input(String(x.zone), (v) => upd({ zone: num(v) }), 'Zone'),
        ),
        ...field(
          'Radius (ft)',
          input(String(x.radius), (v) => upd({ radius: v === '' ? undefined : num(v) }), 'Radius'),
        ),
        ...field(
          'Arc (degrees)',
          input(String(x.arc), (v) => upd({ arc: num(v) }), 'Arc'),
        ),
        ...field(
          'Arc starts at (degrees)',
          input(String(x.start), (v) => upd({ start: num(v) }), 'Arc starts at'),
        ),
        ...field(
          "Maker's flow (gpm)",
          input(x.gpm === null ? '' : String(x.gpm), (v) => upd({ gpm: v === '' ? null : num(v) }), "Maker's flow"),
        ),
        ...field(
          'Position x',
          input(fmt(x.x), (v) => upd({ x: len(v) }), 'Position x'),
        ),
        ...field(
          'Position y',
          input(fmt(x.y), (v) => upd({ y: len(v) }), 'Position y'),
        ),
      ),
      h(
        'p',
        { class: 'muted' },
        `About ${hp.gpm} gpm${x.gpm === null ? ' (estimated; enter the nozzle chart figure)' : ''}.` +
          (zone
            ? ` ${zone.name}: ${zone.heads} heads, ${zone.gpm} gpm, about ${zone.pressureLeft} psi at the heads, ${zone.minutesPerWeek ?? '?'} min a week at the peak.`
            : ''),
      ),
      ...messages(hp),
      del('sprinklers', x.id),
    ];
  }
  function irrPipeProps(pp) {
    const p = pp.pipe,
      upd = (c) => getApp().updateArch('irrPipes', p.id, c),
      setPt = (i, k, v) => upd({ points: p.points.map((q, j) => (j === i ? { ...q, [k]: len(v) } : q)) });
    return [
      h('h3', {}, p.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Zone (0 is the mainline)',
          input(String(p.zone), (v) => upd({ zone: num(v) }), 'Zone'),
        ),
        ...field(
          'Size',
          pick(
            p.size,
            Object.entries(PIPE_SIZES).map(([k, v]) => [k, v.label]),
            (v) => upd({ size: v }),
            'Size',
          ),
        ),
        ...field(
          'Pipe',
          pick(
            p.material,
            Object.entries(PIPE_MATERIALS).map(([k, v]) => [k, v.label]),
            (v) => upd({ material: v }),
            'Pipe',
          ),
        ),
        ...p.points.flatMap((q, i) => [
          ...field(
            `Point ${i + 1} x`,
            input(fmt(q.x), (v) => setPt(i, 'x', v), `Point ${i + 1} x`),
          ),
          ...field(
            `Point ${i + 1} y`,
            input(fmt(q.y), (v) => setPt(i, 'y', v), `Point ${i + 1} y`),
          ),
        ]),
      ),
      h('p', { class: 'muted' }, `${pp.length} ft of ${PIPE_SIZES[p.size].label} ${PIPE_MATERIALS[p.material].label}.`),
      ...messages(pp),
      del('irrPipes', p.id),
    ];
  }
  function waterProps(wp) {
    const w = wp.water,
      upd = (c) => getApp().updateArch('water', w.id, c),
      setPt = (i, k, v) => upd({ points: w.points.map((q, j) => (j === i ? { ...q, [k]: len(v) } : q)) }),
      n = (label, key, title = label) =>
        field(
          label,
          input(String(w[key] ?? ''), (v) => upd({ [key]: v === '' ? undefined : num(v) }), title),
        );
    return [
      h('h3', {}, w.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(w.name, (v) => upd({ name: v }), 'Name'),
        ),
        ...field(
          'What',
          pick(
            w.kind,
            Object.entries(WATER_KINDS).map(([k, v]) => [k, v.label]),
            (v) => upd({ kind: v, shallow: undefined, deep: undefined, turnover: undefined, coping: undefined }),
            'What',
          ),
        ),
        ...n('Shallow end (ft)', 'shallow', 'Shallow end'),
        ...n('Deep end (ft)', 'deep', 'Deep end'),
        ...n('Turnover (hours)', 'turnover', 'Turnover'),
        ...n('Coping width (in)', 'coping', 'Coping width'),
        ...n('Price', 'price', 'Price'),
        ...w.points.flatMap((q, i) => [
          ...field(
            `Point ${i + 1} x`,
            input(fmt(q.x), (v) => setPt(i, 'x', v), `Point ${i + 1} x`),
          ),
          ...field(
            `Point ${i + 1} y`,
            input(fmt(q.y), (v) => setPt(i, 'y', v), `Point ${i + 1} y`),
          ),
        ]),
      ),
      h(
        'table',
        { class: 'takeoff' },
        ...wp.rows.map((r) => h('tr', {}, h('td', {}, r.item), h('td', { class: 'n' }, `${r.qty.toLocaleString('en-US')} ${r.unit}`))),
      ),
      h(
        'p',
        { class: 'muted' },
        wp.needsBarrier
          ? 'Needs a barrier at least 48 in high all round (IRC Appendix AG / ISPSC as commonly adopted): draw a closed fence round it, or one that closes against the house. Confirm the local code.'
          : 'Turnover times and liner sizes are starting values; confirm with the builder or supplier.',
      ),
      ...messages(wp),
      del('water', w.id),
    ];
  }
  function fenceProps(fp) {
    const f = fp.fence,
      upd = (c) => getApp().updateArch('fences', f.id, c),
      setPt = (i, k, v) => upd({ points: f.points.map((q, j) => (j === i ? { ...q, [k]: len(v) } : q)) }),
      setGate = (i, c) => upd({ gates: f.gates.map((g, j) => (j === i ? { ...g, ...c } : g)) }),
      wall = isWall(f.style);
    const rows = [
      ...field(
        'Name',
        input(f.name, (v) => upd({ name: v }), 'Name'),
      ),
      ...field(
        'Kind',
        pick(
          f.style,
          Object.entries(FENCE_STYLES).map(([k, v]) => [k, v.label]),
          (v) => upd({ style: v, height: undefined, spacing: undefined }),
          'Kind',
        ),
      ),
      ...field(
        'Height (ft)',
        input(String(f.height), (v) => upd({ height: v === '' ? undefined : num(v) }), 'Height'),
      ),
    ];
    if (!wall)
      rows.push(
        ...field(
          'Post spacing (ft)',
          input(String(f.spacing), (v) => upd({ spacing: v === '' ? undefined : num(v) }), 'Post spacing'),
        ),
        ...field(
          'On a slope',
          pick(
            f.follow,
            [
              ['rack', 'Follow the ground (racked)'],
              ['step', 'Level panels that step'],
            ],
            (v) => upd({ follow: v }),
            'On a slope',
          ),
        ),
        ...f.gates.flatMap((g, i) => [
          ...field(
            `Gate ${i + 1} from the start (ft)`,
            input(String(g.at), (v) => setGate(i, { at: num(v) }), `Gate ${i + 1} from the start`),
          ),
          ...field(
            `Gate ${i + 1} width (ft)`,
            input(String(g.width), (v) => setGate(i, { width: num(v) }), `Gate ${i + 1} width`),
          ),
        ]),
        ...field(
          'Price per gate',
          input(String(f.gatePrice || ''), (v) => upd({ gatePrice: v === '' ? 0 : num(v) }), 'Price per gate'),
        ),
      );
    rows.push(
      ...field(
        'Price per ft',
        input(String(f.price || ''), (v) => upd({ price: v === '' ? 0 : num(v) }), 'Price per ft'),
      ),
      ...f.points.flatMap((q, i) => [
        ...field(
          `Point ${i + 1} x`,
          input(fmt(q.x), (v) => setPt(i, 'x', v), `Point ${i + 1} x`),
        ),
        ...field(
          `Point ${i + 1} y`,
          input(fmt(q.y), (v) => setPt(i, 'y', v), `Point ${i + 1} y`),
        ),
      ]),
    );
    const profile = h('div', { class: 'fence-profile-box' });
    profile.innerHTML = fenceProfileSvg(fp, { width: 280, height: 110 });
    return [
      h('h3', {}, f.name),
      h('div', { class: 'kv' }, ...rows),
      ...(wall
        ? []
        : [
            h(
              'button',
              {
                class: 'btn',
                'data-act': 'add-gate',
                onclick: () => upd({ gates: [...f.gates, { at: Math.max(0, Math.round(fp.length / 2 - 2)), width: 4 }] }),
              },
              'Add a gate',
            ),
          ]),
      profile,
      h(
        'table',
        { class: 'takeoff' },
        h('tr', {}, h('td', {}, 'Length'), h('td', { class: 'n' }, `${fp.length} ft${fp.rise ? `, ground rises ${fp.rise} ft` : ''}`)),
        ...fp.rows.map((r) => h('tr', {}, h('td', {}, r.item), h('td', { class: 'n' }, r.unit === '$' ? `$${r.qty.toFixed(2)}` : `${r.qty} ${r.unit}`))),
      ),
      h(
        'p',
        { class: 'muted' },
        'Post spacing and depth, board, block and concrete amounts are starting values; check the local code for height limits and permits.',
      ),
      ...messages(fp),
      del('fences', f.id),
    ];
  }
  function bedProps(bp) {
    const b = bp.bed,
      upd = (c) => getApp().updateArch('beds', b.id, c),
      setPt = (i, k, v) => upd({ points: b.points.map((q, j) => (j === i ? { ...q, [k]: len(v) } : q)) }),
      lawn = b.kind === 'lawn';
    const f = [
      ...field(
        'Name',
        input(b.name, (v) => upd({ name: v }), 'Name'),
      ),
      ...field(
        'What',
        pick(
          b.kind,
          Object.entries(BED_KINDS).map(([k, v]) => [k, v.label]),
          (v) => upd({ kind: v, cover: undefined, depth: undefined }),
          'What',
        ),
      ),
      ...field(
        'Cover',
        pick(
          b.cover,
          Object.entries(COVERS).map(([k, v]) => [k, v.label]),
          (v) => upd({ cover: v, depth: undefined }),
          'Cover',
        ),
      ),
      ...field(
        'Depth (in)',
        input(String(b.depth), (v) => upd({ depth: v === '' ? undefined : num(v) }), 'Depth'),
      ),
    ];
    if (lawn)
      f.push(
        ...field(
          'Lawn from',
          pick(
            b.lawn,
            [
              ['sod', 'Sod'],
              ['seed', 'Seed'],
            ],
            (v) => upd({ lawn: v }),
            'Lawn from',
          ),
        ),
        ...(b.lawn === 'seed'
          ? field(
              'Seed',
              pick(
                b.seed,
                Object.entries(SEEDS).map(([k, v]) => [k, v.label]),
                (v) => upd({ seed: v }),
                'Seed',
              ),
            )
          : []),
        ...field(
          'Price per sq ft',
          input(String(b.price || ''), (v) => upd({ price: v === '' ? 0 : num(v) }), 'Price'),
        ),
      );
    else
      f.push(
        ...field(
          'Price per cu yd of cover',
          input(String(b.price || ''), (v) => upd({ price: v === '' ? 0 : num(v) }), 'Price'),
        ),
        ...field(
          'Mass plant',
          pick(
            b.species,
            [
              ['', 'None'],
              ...Object.entries(PLANTS)
                .filter(([, p]) => ['shrub', 'perennial', 'grass', 'groundcover'].includes(p.type))
                .map(([k, p]) => [k, p.label]),
            ],
            (v) => upd({ species: v }),
            'Mass plant',
          ),
        ),
        ...(b.species
          ? [
              ...field(
                'Spacing (in)',
                input(String(b.spacing), (v) => upd({ spacing: num(v) }), 'Spacing'),
              ),
              ...field(
                'Price per plant',
                input(String(b.plantPrice || ''), (v) => upd({ plantPrice: v === '' ? 0 : num(v) }), 'Price per plant'),
              ),
            ]
          : []),
      );
    f.push(
      ...b.points.flatMap((q, i) => [
        ...field(
          `Point ${i + 1} x`,
          input(fmt(q.x), (v) => setPt(i, 'x', v), `Point ${i + 1} x`),
        ),
        ...field(
          `Point ${i + 1} y`,
          input(fmt(q.y), (v) => setPt(i, 'y', v), `Point ${i + 1} y`),
        ),
      ]),
    );
    return [
      h('h3', {}, b.name),
      h('div', { class: 'kv' }, ...f),
      h(
        'table',
        { class: 'takeoff' },
        h('tr', {}, h('td', {}, 'Area'), h('td', { class: 'n' }, `${bp.area} sq ft`)),
        ...bp.rows.map((r) => h('tr', {}, h('td', {}, r.item), h('td', { class: 'n' }, `${r.qty} ${r.unit}`))),
        ...(bp.cost ? [h('tr', {}, h('td', {}, 'Cost'), h('td', { class: 'n' }, `$${bp.cost.toFixed(2)}`))] : []),
      ),
      h(
        'p',
        { class: 'muted' },
        'Depths, sod roll size, seeding rates and spacings are starting values; confirm them with the supplier, the seed label and the nursery.',
      ),
      ...messages(bp),
      del('beds', b.id),
    ];
  }
  function hardscapeProps(hp) {
    const x = hp.hardscape,
      upd = (c) => getApp().updateArch('hardscape', x.id, c),
      setPt = (i, k, v) => upd({ points: x.points.map((q, j) => (j === i ? { ...q, [k]: len(v) } : q)) }),
      n = (label, key, title = label) =>
        field(
          label,
          input(String(x[key] ?? ''), (v) => upd({ [key]: v === '' ? undefined : num(v) }), title),
        ),
      area = hp.form === 'area';
    const f = [
      ...field(
        'Name',
        input(x.name, (v) => upd({ name: v }), 'Name'),
      ),
      ...field(
        'What',
        pick(
          x.type,
          Object.entries(HARDSCAPE_TYPES)
            .filter(([, v]) => v.form === HARDSCAPE_TYPES[x.type].form)
            .map(([k, v]) => [k, v.label]),
          (v) => upd({ type: v }),
          'What',
        ),
      ),
    ];
    if (area || x.type === 'stones')
      f.push(
        ...field(
          'Material',
          pick(
            x.material,
            Object.entries(HARDSCAPE_MATERIALS).map(([k, v]) => [k, v.label]),
            // a new material takes its own usual thickness, base and unit size
            (v) => upd({ material: v, thickness: undefined, base: undefined, bed: undefined, unitW: undefined, unitL: undefined, waste: undefined }),
            'Material',
          ),
        ),
      );
    if (area) {
      f.push(
        ...n('Thickness (in)', 'thickness', 'Thickness'),
        ...n('Gravel base (in)', 'base', 'Gravel base'),
        ...n('Bedding sand (in)', 'bed', 'Bedding sand'),
      );
      if (HARDSCAPE_MATERIALS[x.material].unit) f.push(...n('Unit width (in)', 'unitW', 'Unit width'), ...n('Unit length (in)', 'unitL', 'Unit length'));
      f.push(
        ...field(
          'Waste (%)',
          input(String(Math.round(x.waste * 100)), (v) => upd({ waste: v === '' ? undefined : num(v) / 100 }), 'Waste'),
        ),
        ...field(
          'Edging round it',
          pick(
            x.edged ? x.edge : 'none',
            [['none', 'None'], ...Object.entries(EDGE_MATERIALS).map(([k, v]) => [k, v.label])],
            (v) => upd(v === 'none' ? { edged: false } : { edged: true, edge: v }),
            'Edging round it',
          ),
        ),
        ...n('Price per sq ft', 'price', 'Price'),
      );
    } else if (x.type === 'stones')
      f.push(...n('Stone size (in)', 'stone', 'Stone size'), ...n('Stride (in)', 'stride', 'Stride'), ...n('Price per stone', 'price', 'Price'));
    else if (x.type === 'curb')
      f.push(...n('Curb width (in)', 'curbW', 'Curb width'), ...n('Curb height (in)', 'curbH', 'Curb height'), ...n('Price per ft', 'price', 'Price'));
    else
      f.push(
        ...field(
          'Edging',
          pick(
            x.edge,
            Object.entries(EDGE_MATERIALS).map(([k, v]) => [k, v.label]),
            (v) => upd({ edge: v }),
            'Edging',
          ),
        ),
        ...n('Price per ft', 'price', 'Price'),
      );
    f.push(
      ...x.points.flatMap((q, i) => [
        ...field(
          `Point ${i + 1} x`,
          input(fmt(q.x), (v) => setPt(i, 'x', v), `Point ${i + 1} x`),
        ),
        ...field(
          `Point ${i + 1} y`,
          input(fmt(q.y), (v) => setPt(i, 'y', v), `Point ${i + 1} y`),
        ),
      ]),
    );
    return [
      h('h3', {}, x.name),
      h('div', { class: 'kv' }, ...f),
      h(
        'table',
        { class: 'takeoff' },
        ...hp.rows.map((r) => h('tr', {}, h('td', {}, r.item), h('td', { class: 'n' }, `${r.qty} ${r.unit}`))),
        ...(hp.cost ? [h('tr', {}, h('td', {}, 'Cost'), h('td', { class: 'n' }, `$${hp.cost.toFixed(2)}`))] : []),
      ),
      ...(x.type === 'walk'
        ? field(
            'Accessible route',
            pick(
              x.accessible ? 'yes' : 'no',
              [
                ['no', 'No'],
                ['yes', 'Yes: check the ADA slopes'],
              ],
              (v) => upd({ accessible: v === 'yes' }),
              'Accessible route',
            ),
          )
        : []),
      ...(hp.grade
        ? [
            h(
              'p',
              { class: 'muted' },
              `On the ground: ${hp.grade.running} % at the steepest along it (${hp.grade.overall} % overall, rising ${hp.grade.rise} ft over ${hp.grade.length} ft), ${hp.grade.cross} % across.`,
            ),
          ]
        : []),
      h('p', { class: 'muted' }, 'Thicknesses, base depths and waste are starting values; confirm them with the installer and the local code.'),
      ...messages(hp),
      del('hardscape', x.id),
    ];
  }
  function utilityProps(up) {
    const u = up.utility,
      upd = (c) => getApp().updateArch('utilities', u.id, c),
      setPt = (i, k, v) => upd({ points: u.points.map((q, j) => (j === i ? { ...q, [k]: len(v) } : q)) });
    return [
      h('h3', {}, u.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(u.name, (v) => upd({ name: v }), 'Name'),
        ),
        ...field(
          'Utility',
          pick(
            u.kind,
            Object.entries(UTILITY_KINDS).map(([k, v]) => [k, `${v.letter}: ${v.label}`]),
            (v) => upd({ kind: v }),
            'Utility',
          ),
        ),
        ...field(
          'Status',
          pick(
            u.existing ? 'yes' : 'no',
            [
              ['yes', 'Existing'],
              ['no', 'Proposed'],
            ],
            (v) => upd({ existing: v === 'yes' }),
            'Status',
          ),
        ),
        ...field(
          'Size (in)',
          input(String(u.size || ''), (v) => upd({ size: v === '' ? 0 : num(v) }), 'Size'),
        ),
        ...field(
          'Depth of cover (ft)',
          input(String(u.depth || ''), (v) => upd({ depth: v === '' ? 0 : num(v) }), 'Depth'),
        ),
        ...field(
          'Easement width (ft)',
          input(String(u.easement || ''), (v) => upd({ easement: v === '' ? 0 : num(v) }), 'Easement width'),
        ),
        ...u.points.flatMap((q, i) => [
          ...field(
            `Point ${i + 1} x`,
            input(fmt(q.x), (v) => setPt(i, 'x', v), `Point ${i + 1} x`),
          ),
          ...field(
            `Point ${i + 1} y`,
            input(fmt(q.y), (v) => setPt(i, 'y', v), `Point ${i + 1} y`),
          ),
        ]),
      ),
      h(
        'div',
        { class: 'btnrow' },
        h(
          'button',
          {
            type: 'button',
            onclick: () => {
              const a = u.points[u.points.length - 2],
                b = u.points[u.points.length - 1];
              run2(() => upd({ points: [...u.points, { x: b.x + (b.x - a.x), y: b.y + (b.y - a.y) }] }));
            },
          },
          'Add a bend at the end',
        ),
        u.points.length > 2 ? h('button', { type: 'button', onclick: () => run2(() => upd({ points: u.points.slice(0, -1) })) }, 'Remove the last bend') : null,
      ),
      h(
        'p',
        { class: 'muted' },
        `${fmt(up.length)} long. Colours follow the APWA uniform colour code. Locate existing lines before digging (811 in the United States).`,
      ),
      ...messages(up),
      del('utilities', u.id),
    ];
  }
  function retainingProps(p) {
    const w = p.wall,
      up = (c) => getApp().updateArch('retainingWalls', w.id, c),
      q = p.quantities;
    const pointInput = (key, axis, label) =>
      field(
        label,
        input(fmt(w[key][axis]), (v) => up({ [key]: { ...w[key], [axis]: len(v) } }), label),
      );
    return [
      h('h3', {}, w.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(w.name, (v) => up({ name: v }), 'Wall name'),
        ),
        ...pointInput('a', 'x', 'Start x'),
        ...pointInput('a', 'y', 'Start y'),
        ...pointInput('b', 'x', 'End x'),
        ...pointInput('b', 'y', 'End y'),
        ...field(
          'The higher ground is',
          pick(
            w.high,
            [
              ['left', 'On the left of start to end'],
              ['right', 'On the right'],
            ],
            (v) => up({ high: v }),
            'Retained side',
          ),
        ),
        ...field(
          'Height',
          input(w.height === null ? '' : fmt(w.height), (v) => up({ height: String(v).trim() === '' ? null : len(v) }), 'Height (empty reads the survey)'),
        ),
        ...field(
          'Frost depth (in)',
          input(String(w.frost), (v) => up({ frost: num(v) }), 'Frost depth'),
        ),
        ...field(
          'Drain and gravel',
          pick(
            w.drain ? 'on' : 'off',
            [
              ['on', 'Drain tile and gravel'],
              ['off', 'None'],
            ],
            (v) => up({ drain: v === 'on' }),
            'Drain',
          ),
        ),
      ),
      ...(q
        ? [
            h(
              'div',
              { class: 'kv result' },
              ...field('Height', h('strong', {}, `${fmt(q.maxHeight)} high, ${fmt(q.length)} long`)),
              ...field('Stem', h('span', {}, `${q.stemThickness} in thick`)),
              ...field('Footing', h('span', {}, `${q.footingWidth} in wide x ${q.footingThickness} in, ${q.embed} in below the low ground`)),
              ...field('Concrete', h('span', {}, `${q.totalYards} cu yd (stem ${q.stemYards}, footing ${q.footingYards})`)),
              ...field('Behind the wall', h('span', {}, `${fmt(q.drainFeet)} drain tile, ${q.gravelYards} cu yd gravel`)),
              ...field('Digging', h('span', {}, `${q.excavationYards} cu yd`)),
            ),
          ]
        : []),
      ...messages(p),
      del('retainingWalls', w.id),
    ];
  }
  function furnitureProps(p) {
    const f = p.piece,
      up = (c) => getApp().updateArch('furniture', f.id, c),
      B = p.bom,
      partsNow = () => p.parts.map((q) => ({ id: q.id, name: q.name, kind: q.kind, w: q.w, d: q.d, h: q.h, x: q.x, y: q.y, z: q.z, finish: q.finish }));
    const inch = (v) => feetToInches(len(v)),
      fmtIn = (v) => fmt(inchesToFeet(v));
    const setPart = (i, change) => up({ parts: partsNow().map((q, k) => (k === i ? { ...q, ...change } : q)) });
    const partRow = (q, i) =>
      h(
        'tr',
        {},
        h(
          'td',
          {},
          input(q.name, (v) => setPart(i, { name: v }), 'Part name'),
        ),
        ...['w', 'd', 'h', 'x', 'y', 'z'].map((k) =>
          h(
            'td',
            {},
            input(fmtIn(q[k]), (v) => setPart(i, { [k]: inch(v) }), `${q.name} ${k}`),
          ),
        ),
        h(
          'td',
          {},
          h(
            'button',
            {
              type: 'button',
              class: 'danger',
              'aria-label': `Delete ${q.name}`,
              onclick: () => run2(() => up({ parts: partsNow().filter((_, k) => k !== i) })),
            },
            'x',
          ),
        ),
      );
    return [
      h('h3', {}, f.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(f.name, (v) => up({ name: v }), 'Name'),
        ),
        ...field('Piece', h('span', {}, f.parts ? `${TEMPLATES[f.template].label.replace(/ \(.*/, '')}, edited parts` : TEMPLATES[f.template].label)),
        ...field(
          'Wood or finish',
          pick(
            f.finish,
            Object.keys(FINISHES).map((k) => [k, k]),
            (v) => up({ finish: v }),
            'Finish',
          ),
        ),
        ...(!f.parts
          ? [
              ...field(
                'Width',
                input(fmtIn(f.w), (v) => up({ w: inch(v) }), 'Width'),
              ),
              ...field(
                'Depth',
                input(fmtIn(f.d), (v) => up({ d: inch(v) }), 'Depth'),
              ),
              ...field(
                'Height',
                input(fmtIn(f.h), (v) => up({ h: inch(v) }), 'Height'),
              ),
              ...(f.template === 'bookcase'
                ? field(
                    'Shelves',
                    input(String(f.shelves), (v) => up({ shelves: num(v) }), 'Shelves'),
                  )
                : []),
            ]
          : []),
        ...field(
          'Position x',
          input(fmt(f.x), (v) => up({ x: len(v) }), 'Position x'),
        ),
        ...field(
          'Position y',
          input(fmt(f.y), (v) => up({ y: len(v) }), 'Position y'),
        ),
        ...field(
          'Turn (degrees)',
          input(String(f.rotation), (v) => up({ rotation: num(v) }), 'Rotation'),
        ),
      ),
      h(
        'div',
        { class: 'kv result' },
        ...field('Size', h('strong', {}, `${fmtIn(p.bounds.w)} x ${fmtIn(p.bounds.d)} x ${fmtIn(p.bounds.h)}`)),
        ...field('Parts', h('span', {}, String(B.parts))),
        ...field('Lumber', h('span', {}, `${B.boardFeet} board feet with 15% waste`)),
        ...field('Sheets', h('span', {}, B.sheets.length ? B.sheets.map((s) => `${s.count} x ${s.stock}`).join(', ') : 'none')),
      ),
      h('h4', {}, 'Cut list'),
      h(
        'table',
        { class: 'list' },
        h('tr', {}, ...['Part', 'Qty', 'Length', 'Width', 'Thick', 'Stock'].map((x) => h('th', {}, x))),
        ...p.cutList.map((c) =>
          h(
            'tr',
            {},
            h('td', {}, c.name),
            h('td', {}, String(c.qty)),
            h('td', {}, `${c.length}"`),
            h('td', {}, `${c.width}"`),
            h('td', {}, `${c.thickness}"`),
            h('td', {}, c.stock),
          ),
        ),
      ),
      h('h4', {}, 'Parts (feet and inches: width, depth, height, then position from the front left bottom corner)'),
      h('table', { class: 'list' }, h('tr', {}, ...['Name', 'W', 'D', 'H', 'X', 'Y', 'Z', ''].map((x) => h('th', {}, x))), ...p.parts.map(partRow)),
      h(
        'div',
        { class: 'btnrow' },
        h(
          'button',
          {
            type: 'button',
            onclick: () =>
              run2(() => up({ parts: [...partsNow(), { name: `Part ${p.parts.length + 1}`, kind: 'board', w: 12, d: 3.5, h: 0.75, x: 0, y: 0, z: 0 }] })),
          },
          'Add a part',
        ),
        ...(f.parts ? [h('button', { type: 'button', onclick: () => run2(() => up({ parts: null })) }, 'Back to the template')] : []),
      ),
      ...messages(p),
      h(
        'div',
        { class: 'btnrow' },
        h(
          'button',
          { type: 'button', onclick: () => run2(() => pickFile('.glb,.obj', (file) => loadModel('furniture', f.id, file))) },
          f.model3d ? 'Replace 3D model' : 'Load 3D model (GLB or OBJ)',
        ),
        f.model3d ? h('button', { type: 'button', onclick: () => run2(() => up({ model3d: null })) }, 'Back to the parts') : null,
      ),
      f.model3d
        ? h(
            'p',
            { class: 'muted' },
            `3D model: ${f.model3d.name || 'imported'} (${Math.round(f.model3d.indices.length / 3)} triangles), stretched to the size above.`,
          )
        : null,
      del('furniture', f.id),
    ];
  }
  function annotationProps(p) {
    const a = p.annotation,
      up = (c) => getApp().updateArch('annotations', a.id, c),
      pt = (key, label) =>
        ['x', 'y'].flatMap((ax) =>
          field(
            `${label} ${ax}`,
            input(fmt(a[key][ax]), (v) => up({ [key]: { ...a[key], [ax]: len(v) } }), `${label} ${ax}`),
          ),
        );
    return [
      h('h3', {}, a.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(a.name, (v) => up({ name: v }), 'Name'),
        ),
        ...(a.kind !== 'north' && a.kind !== 'measure'
          ? field(
              a.kind === 'dimension' ? 'Text (empty: the length)' : 'Text',
              input(a.text, (v) => up({ text: v.replace(/\\n/g, '\n') }), 'Text'),
            )
          : []),
        ...(a.kind === 'dimension'
          ? [
              ...field(
                'Offset (ft)',
                input(fmt(a.offset), (v) => up({ offset: len(v) }), 'Offset'),
              ),
              ...pt('a', 'From'),
              ...pt('b', 'To'),
            ]
          : []),
        ...(a.kind === 'text' ? pt('a', 'At') : []),
        ...(a.kind === 'leader' ? [...pt('a', 'Points at'), ...pt('b', 'Note at')] : []),
        ...(a.kind === 'north'
          ? [
              ...pt('a', 'At'),
              ...field(
                'Direction (degrees)',
                input(String(a.angle), (v) => up({ angle: num(v) }), 'Direction'),
              ),
            ]
          : []),
        ...field(
          'Size',
          pick(
            a.size,
            [
              ['S', 'Small'],
              ['M', 'Medium'],
              ['L', 'Large'],
            ],
            (v) => up({ size: v }),
            'Size',
          ),
        ),
      ),
      ...(a.kind === 'measure'
        ? [
            h(
              'p',
              { class: 'muted' },
              `Kept on a ${a.target?.type === 'opening' ? 'door or window' : (a.target?.type ?? 'item')}: ${(p.dims ?? []).map((d) => `${d.role} ${fmt(d.length)}`).join(', ') || 'nothing to show'}. They follow the item and go when it is deleted.`,
            ),
          ]
        : []),
      ...(a.kind === 'dimension'
        ? [h('p', { class: 'muted' }, `${fmt(p.length)} between the points. A dimension reads the distance unless you type other text.`)]
        : []),
      ...messages(p),
      del('annotations', a.id),
    ];
  }
  function railingProps(p) {
    const r = p.railing,
      up = (c) => getApp().updateArch('railings', r.id, c),
      q = p.quantities;
    const ptRow = (pt, i) =>
      h(
        'div',
        { class: 'kv' },
        ...field(
          `Point ${i + 1} x`,
          input(fmt(pt.x), (v) => up({ points: r.points.map((z, k) => (k === i ? { ...z, x: len(v) } : z)) }), `Point ${i + 1} x`),
        ),
        ...field(
          `Point ${i + 1} y`,
          input(fmt(pt.y), (v) => up({ points: r.points.map((z, k) => (k === i ? { ...z, y: len(v) } : z)) }), `Point ${i + 1} y`),
        ),
      );
    return [
      h('h3', {}, r.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(r.name, (v) => up({ name: v }), 'Name'),
        ),
        ...field(
          'Height (in)',
          input(String(r.height), (v) => up({ height: num(v) }), 'Height'),
        ),
        ...field(
          'Post spacing (ft)',
          input(String(r.postSpacing), (v) => up({ postSpacing: num(v) }), 'Post spacing'),
        ),
        ...field(
          'Baluster gap (in)',
          input(String(r.balusterGap), (v) => up({ balusterGap: num(v) }), 'Baluster gap'),
        ),
        ...field(
          'Finish',
          pick(
            r.finish,
            Object.keys(FINISHES).map((k) => [k, k]),
            (v) => up({ finish: v }),
            'Finish',
          ),
        ),
        ...(r.kind === 'stair'
          ? field(
              'Sides',
              pick(
                r.side,
                [
                  ['both', 'Both'],
                  ['a', 'First side'],
                  ['b', 'Second side'],
                ],
                (v) => up({ side: v }),
                'Sides',
              ),
            )
          : []),
      ),
      ...(r.kind === 'guard' ? r.points.map(ptRow) : []),
      ...(q ? [h('div', { class: 'kv result' }, ...field('Rail', h('strong', {}, `${fmt(q.railFeet)}, ${q.posts} posts, ${q.balusters} balusters`)))] : []),
      ...messages(p),
      del('railings', r.id),
    ];
  }
  function sectionProps(p) {
    const s = p.section,
      up = (c) => getApp().updateArch('sections', s.id, c);
    return [
      h('h3', {}, s.name),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Name',
          input(s.name, (v) => up({ name: v }), 'Section name'),
        ),
        ...field(
          'Runs',
          pick(
            s.axis,
            [
              ['y', 'Left to right'],
              ['x', 'Bottom to top'],
            ],
            (v) => up({ axis: v }),
            'Direction of the cut',
          ),
        ),
        ...field(
          'Position',
          input(fmt(s.at), (v) => up({ at: len(v) }), 'Position of the cut'),
        ),
        ...field(
          'Looking',
          pick(
            String(s.dir),
            [
              ['1', 'Toward the top or right'],
              ['-1', 'Toward the bottom or left'],
            ],
            (v) => up({ dir: Number(v) }),
            'Looking toward',
          ),
        ),
      ),
      h(
        'div',
        { class: 'btnrow' },
        h(
          'button',
          {
            class: 'ghost',
            type: 'button',
            onclick: () => {
              ui.sectionId = s.id;
              ui.panes[ui.active] = 'section';
              render();
            },
          },
          'Show this section',
        ),
      ),
      del('sections', s.id),
    ];
  }
  function siteProps(site) {
    const t = site.terrain,
      up = (c) => getApp().setSite(c);
    const out = [
      h('h3', {}, 'Site and building pad'),
      h(
        'div',
        { class: 'kv' },
        ...field('Survey points', h('span', {}, String(t.points.length))),
        ...field(
          'Contour interval (ft)',
          input(String(t.site.interval), (v) => up({ interval: num(v) }), 'Contour interval'),
        ),
      ),
    ];
    if (t.range) out.push(h('div', { class: 'kv result' }, ...field('Elevations', h('span', {}, `${t.range.min} to ${t.range.max} ft`))));
    const pad = t.site.pad;
    if (pad) {
      out.push(
        h(
          'div',
          { class: 'kv' },
          ...field(
            'Pad elevation (ft)',
            input(String(pad.elevation), (v) => up({ pad: { ...pad, elevation: num(v) } }), 'Pad elevation'),
          ),
        ),
      );
      const cf = site.cutFill;
      if (cf)
        out.push(
          h(
            'div',
            { class: 'kv result' },
            ...field('Cut', h('strong', {}, `${cf.cutYards} cu yd`)),
            ...field('Fill', h('strong', {}, `${cf.fillYards} cu yd`)),
            ...field('Net', h('span', {}, `${cf.netYards > 0 ? 'export' : 'import'} ${Math.abs(cf.netYards)} cu yd`)),
            ...field('Pad area', h('span', {}, `${cf.area} sq ft`)),
          ),
        );
      if (site.drainage.length)
        out.push(
          h(
            'table',
            { class: 'list' },
            h('tr', {}, h('th', {}, 'Edge'), h('th', {}, 'Fall over 10 ft'), h('th', {}, '')),
            ...site.drainage.map((d) =>
              h(
                'tr',
                {},
                h('td', {}, String(d.edge + 1)),
                h('td', {}, d.percent === null ? 'no data' : `${d.percent}%`),
                h('td', {}, d.ok === false ? 'check' : d.ok ? 'ok' : ''),
              ),
            ),
          ),
        );
    }
    return [...out, ...site.problems.map((t2) => h('p', { class: 'warn' }, t2)), ...site.notes.map((t2) => h('p', { class: 'muted' }, t2))];
  }

  function renderProps(box, s) {
    const arch = getApp().view.arch;
    let kids = null;
    if (s.kind === 'stairs') {
      const p = arch.stairs.find((x) => x.stair.id === s.id);
      if (p) kids = stairProps(p);
    } else if (s.kind === 'roofs') {
      const p = arch.roofs.find((x) => x.roof.id === s.id);
      if (p) kids = roofProps(p);
    } else if (s.kind === 'floors') {
      const p = arch.floors.find((x) => x.floor.id === s.id);
      if (p) kids = floorProps(p);
    } else if (s.kind === 'chimneys') {
      const p = arch.chimneys.find((x) => x.chimney.id === s.id);
      if (p) kids = penetrationProps('chimneys', p);
    } else if (s.kind === 'skylights') {
      const p = arch.skylights.find((x) => x.skylight.id === s.id);
      if (p) kids = penetrationProps('skylights', p);
    } else if (s.kind === 'dormers') {
      const p = arch.dormers.find((x) => x.dormer.id === s.id);
      if (p) kids = dormerProps(p);
    } else if (s.kind === 'decks') {
      const p = arch.decks.find((x) => x.deck.id === s.id);
      if (p) kids = deckProps(p);
    } else if (s.kind === 'annotations') {
      const p = arch.annotations.find((x) => x.annotation.id === s.id);
      if (p) kids = annotationProps(p);
    } else if (s.kind === 'railings') {
      const p = arch.railings.find((x) => x.railing.id === s.id);
      if (p) kids = railingProps(p);
    } else if (s.kind === 'furniture') {
      const p = arch.furniture.find((x) => x.piece.id === s.id);
      if (p) kids = furnitureProps(p);
    } else if (s.kind === 'play') {
      const p = arch.play.find((x) => x.piece.id === s.id);
      if (p) kids = playProps(p);
    } else if (s.kind === 'surfacing') {
      const p = arch.surfacing.find((x) => x.surfacing.id === s.id);
      if (p) kids = surfacingProps(p);
    } else if (s.kind === 'playRoutes') {
      const p = arch.playRoutes.find((x) => x.route.id === s.id);
      if (p) kids = routeProps(p);
    } else if (s.kind === 'lots') {
      const p = arch.lots.find((x) => x.lot.id === s.id);
      if (p) kids = lotProps(p);
    } else if (s.kind === 'plants') {
      const p = arch.plants.find((x) => x.plant.id === s.id);
      if (p) kids = plantProps(p);
    } else if (s.kind === 'earthAreas') {
      const p = arch.earthAreas.find((x) => x.area.id === s.id),
        row = arch.earthwork?.rows.find((r) => r.name === p?.area.name);
      if (p)
        kids = [
          ...drainageProps('earthAreas', p.area, [
            row
              ? `${row.area} sq ft: cut ${row.cutYards} cu yd, fill ${row.fillYards} cu yd, topsoil ${row.topsoilYards} cu yd.`
              : 'Switch the proposed grading on to measure it.',
          ]),
        ];
    } else if (s.kind === 'swales') {
      const p = arch.swales.find((x) => x.swale.id === s.id),
        row = arch.drainage?.swales.find((r) => r.swale.id === s.id);
      if (p)
        kids = drainageProps('swales', p.swale, [
          row?.slope !== null && row?.slope !== undefined ? `Its bottom falls ${row.fall} ft along ${p.length} ft (${row.slope} %).` : `${p.length} ft long.`,
        ]);
    } else if (s.kind === 'drains') {
      const p = arch.drains.find((x) => x.drain.id === s.id),
        row = arch.drainage?.drains.find((r) => r.drain.id === s.id);
      if (p)
        kids = drainageProps('drains', p.drain, [
          row?.rim !== null && row?.rim !== undefined ? `Rim ${row.rim} ft, invert ${row.invert} ft.` : 'Outside the surveyed ground.',
        ]);
    } else if (s.kind === 'drainRuns') {
      const p = arch.drainRuns.find((x) => x.run.id === s.id),
        row = arch.drainage?.runs.find((r) => r.run.id === s.id);
      if (p)
        kids = drainageProps('drainRuns', p.run, [
          row?.slope !== null && row?.slope !== undefined
            ? `${p.length} ft, inverts ${row.startInvert} to ${row.endInvert} ft, ${row.slope} %; carries about ${row.capacity ?? 0} cfs full against ${row.flow} cfs from ${p.run.serves} sq ft.`
            : `${p.length} ft.`,
          'Pipe slope, cover, n and the runoff coefficients are starting values; confirm with the local code and an engineer.',
        ]);
    } else if (s.kind === 'spots') {
      const p = arch.spots.find((x) => x.spot.id === s.id);
      if (p) kids = spotProps(p);
    } else if (s.kind === 'structures') {
      const p = arch.structures.find((x) => x.structure.id === s.id);
      if (p) kids = structureProps(p);
    } else if (s.kind === 'islands') {
      const p = arch.islands.find((x) => x.island.id === s.id);
      if (p) kids = islandProps(p);
    } else if (s.kind === 'loads') {
      const p = arch.loads.find((x) => x.post.id === s.id);
      if (p) kids = postProps(p);
    } else if (s.kind === 'comments') {
      const i = arch.comments.findIndex((x) => x.comment.id === s.id),
        p = arch.comments[i];
      if (p) {
        const c = p.comment,
          upd = (ch) => getApp().updateArch('comments', c.id, ch);
        kids = [
          h('h3', {}, `Comment ${i + 1}${c.status === 'resolved' ? ' (resolved)' : ''}`),
          h('p', {}, c.text),
          h('p', { class: 'muted' }, [c.author, c.date].filter(Boolean).join(', ')),
          ...c.replies.map((r) => h('p', { class: 'comment-reply' }, h('strong', {}, `${r.author || 'Reply'}${r.date ? `, ${r.date}` : ''}: `), r.text)),
          h(
            'div',
            { class: 'btnrow' },
            h(
              'button',
              {
                type: 'button',
                onclick: async () => {
                  const r = await askForm('Reply', [
                    { name: 'text', label: 'Reply', value: '' },
                    { name: 'author', label: 'By', value: ui.commentAuthor ?? '' },
                  ]);
                  if (!r || !String(r.text).trim()) return;
                  ui.commentAuthor = r.author;
                  run2(() => upd({ replies: [...c.replies, { text: r.text, author: r.author, date: new Date().toISOString().slice(0, 10) }] }));
                },
              },
              'Reply',
            ),
            h(
              'button',
              { type: 'button', onclick: () => run2(() => upd({ status: c.status === 'open' ? 'resolved' : 'open' })) },
              c.status === 'open' ? 'Resolve' : 'Reopen',
            ),
          ),
          del('comments', c.id),
        ];
      }
    } else if (s.kind === 'markups') {
      const p = arch.markups.find((x) => x.markup.id === s.id);
      if (p) kids = [h('h3', {}, 'Markup'), h('p', {}, `A ${p.markup.color} pen line through ${p.markup.points.length} points.`), del('markups', p.markup.id)];
    } else if (s.kind === 'walks') {
      const p = arch.walks.find((x) => x.walk.id === s.id);
      if (p) {
        const upd = (c) => getApp().updateArch('walks', p.walk.id, c);
        kids = [
          h('h3', {}, p.walk.name),
          h(
            'div',
            { class: 'kv' },
            ...field(
              'Name',
              input(p.walk.name, (v) => upd({ name: v }), 'Name'),
            ),
            ...field(
              'Eye height',
              input(fmt(p.walk.eye), (v) => upd({ eye: len(v) }), 'Eye height'),
            ),
            ...field(
              'Pace (ft per second)',
              input(String(p.walk.speed), (v) => upd({ speed: Number(v) }), 'Pace'),
            ),
          ),
          h('p', {}, `${fmt(p.length)} long, ${p.seconds} seconds at this pace. View > Record walkthrough saves it as a video.`),
          ...messages(p),
          del('walks', p.walk.id),
        ];
      }
    } else if (s.kind === 'soffits') {
      const p = arch.soffits.find((x) => x.soffit.id === s.id);
      if (p) {
        const upd = (c) => getApp().updateArch('soffits', p.soffit.id, c);
        kids = [
          h('h3', {}, p.soffit.name),
          h(
            'div',
            { class: 'kv' },
            ...field(
              'Name',
              input(p.soffit.name, (v) => upd({ name: v }), 'Name'),
            ),
            ...field(
              'Underside above the floor',
              input(fmt(p.soffit.bottom), (v) => upd({ bottom: len(v) }), 'Underside'),
            ),
          ),
          h('p', {}, `${p.area} sq ft.`),
          ...messages(p),
          del('soffits', p.soffit.id),
        ];
      }
    } else if (s.kind === 'hvac') {
      const p = arch.hvac.find((x) => x.unit.id === s.id);
      if (p) kids = hvacProps(p);
    } else if (s.kind === 'ducts') {
      const p = arch.ducts.find((x) => x.duct.id === s.id);
      if (p) kids = ductProps(p);
    } else if (s.kind === 'fixtures') {
      const p = arch.fixtures.find((x) => x.fixture.id === s.id);
      if (p) kids = fixtureProps(p);
    } else if (s.kind === 'plumbRuns') {
      const p = arch.plumbRuns.find((x) => x.line.id === s.id);
      if (p) kids = plumbRunProps(p);
    } else if (s.kind === 'electric') {
      const p = arch.electric.find((x) => x.device.id === s.id);
      if (p) kids = electricProps(p);
    } else if (s.kind === 'lights') {
      const p = arch.lights.find((x) => x.light.id === s.id);
      if (p) kids = lightProps(p);
    } else if (s.kind === 'sprinklers') {
      const p = arch.sprinklers.find((x) => x.head.id === s.id);
      if (p) kids = headProps(p);
    } else if (s.kind === 'irrPipes') {
      const p = arch.irrPipes.find((x) => x.pipe.id === s.id);
      if (p) kids = irrPipeProps(p);
    } else if (s.kind === 'water') {
      const p = arch.water.find((x) => x.water.id === s.id);
      if (p) kids = waterProps(p);
    } else if (s.kind === 'fences') {
      const p = arch.fences.find((x) => x.fence.id === s.id);
      if (p) kids = fenceProps(p);
    } else if (s.kind === 'beds') {
      const p = arch.beds.find((x) => x.bed.id === s.id);
      if (p) kids = bedProps(p);
    } else if (s.kind === 'hardscape') {
      const p = arch.hardscape.find((x) => x.hardscape.id === s.id);
      if (p) kids = hardscapeProps(p);
    } else if (s.kind === 'utilities') {
      const p = arch.utilities.find((x) => x.utility.id === s.id);
      if (p) kids = utilityProps(p);
    } else if (s.kind === 'retainingWalls') {
      const p = arch.retainingWalls.find((x) => x.wall.id === s.id);
      if (p) kids = retainingProps(p);
    } else if (s.kind === 'sections') {
      const p = arch.sections.find((x) => x.section.id === s.id);
      if (p) kids = sectionProps(p);
    } else if (s.kind === 'site') kids = siteProps(arch.site);
    if (!kids) return false;
    box.append(...kids);
    return true;
  }

  // what exists, as a list in the properties pane when nothing is selected
  // one row per stair, roof, deck, furniture piece and so on: [kind or null, id, name, what]; kind null rows switch the plan's Show menu instead of selecting
  function summaryRows() {
    const arch = getApp().view.arch,
      rows = [];
    for (const p of arch.stairs) rows.push(['stairs', p.stair.id, p.stair.name, p.summary]);
    for (const p of arch.roofs)
      rows.push(['roofs', p.roof.id, p.roof.name, p.quantities ? `${p.roof.type} ${p.roof.pitch}:12, ${p.quantities.squares} squares` : 'needs a footprint']);
    for (const p of arch.floors)
      rows.push(['floors', p.floor.id, p.floor.name, p.totals ? `${p.totals.joists} x ${p.floor.size} @ ${p.floor.spacing}` : 'needs a rectangle']);
    for (const p of arch.chimneys) rows.push(['chimneys', p.chimney.id, p.chimney.name, p.geometry ? `top ${fmt(p.geometry.top)}` : 'not on a roof']);
    for (const p of arch.skylights) rows.push(['skylights', p.skylight.id, p.skylight.name, p.quantities ? `${p.quantities.area} sq ft` : 'not on a roof']);
    for (const p of arch.dormers)
      rows.push([
        'dormers',
        p.dormer.id,
        p.dormer.name,
        p.quantities ? `ridge ${fmt(p.quantities.ridgeHeight)}, ${p.quantities.roofArea} sq ft` : 'not on a roof',
      ]);
    for (const p of arch.decks)
      rows.push(['decks', p.deck.id, p.deck.name, p.totals ? `${p.totals.area} sq ft, ${p.totals.joists} x ${p.deck.joistSize}` : 'needs a rectangle']);
    for (const p of arch.annotations ?? [])
      rows.push([
        'annotations',
        p.annotation.id,
        p.annotation.name,
        p.annotation.kind === 'dimension'
          ? fmt(p.length)
          : p.annotation.kind === 'measure'
            ? `on a ${p.annotation.target?.type === 'opening' ? 'door or window' : (p.annotation.target?.type ?? 'item')}`
            : (p.annotation.text || 'north arrow').slice(0, 30),
      ]);
    for (const p of arch.railings ?? [])
      rows.push([
        'railings',
        p.railing.id,
        p.railing.name,
        p.quantities ? `${fmt(p.quantities.railFeet)}, ${p.quantities.balusters} balusters` : 'needs points',
      ]);
    for (const p of arch.furniture ?? [])
      rows.push([
        'furniture',
        p.piece.id,
        p.piece.name,
        `${fmt(inchesToFeet(p.bounds.w))} x ${fmt(inchesToFeet(p.bounds.d))} x ${fmt(inchesToFeet(p.bounds.h))}, ${p.bom.parts} parts`,
      ]);
    for (const p of arch.play ?? [])
      rows.push([
        'play',
        p.piece.id,
        p.piece.name,
        `${fmt(p.piece.w)} x ${fmt(p.piece.d)}, fall height ${fmt(p.fallHeight)}, ages ${p.piece.age}${p.piece.model ? `, ${p.piece.model}` : ''}`,
      ]);
    for (const p of arch.surfacing ?? [])
      rows.push(['surfacing', p.surfacing.id, p.surfacing.name, `${p.area} sq ft, ${p.protects ? `protects to ${fmt(p.protects)}` : 'not rated'}`]);
    for (const p of arch.playRoutes ?? []) rows.push(['playRoutes', p.route.id, p.route.name, `${p.route.width} in wide, ${fmt(p.length)} long`]);
    for (const p of arch.plants ?? []) rows.push(['plants', p.plant.id, p.plant.name, `${p.species.botanical}, ${p.plant.planted}`]);
    for (const p of arch.utilities ?? []) rows.push(['utilities', p.utility.id, p.utility.name, `${UTILITY_KINDS[p.utility.kind].label}, ${fmt(p.length)}`]);
    for (const p of arch.structures ?? []) rows.push(['structures', p.structure.id, p.structure.name, `${p.structure.width} x ${p.structure.depth} ft`]);
    for (const p of arch.lights ?? []) if (p.light.type === 'transformer') rows.push(['lights', p.light.id, p.light.name, `${p.light.rating} VA`]);
    if (arch.lighting)
      rows.push([null, 'lighting', 'Landscape lights', `${arch.lights.length - arch.lighting.transformers.length} fixtures, ${arch.lighting.watts} W`]);
    for (const z of arch.irrigation?.zones ?? []) rows.push([null, `zone${z.zone}`, z.name, `${z.heads} heads, ${z.gpm} gpm`]);
    for (const p of arch.irrPipes ?? []) rows.push(['irrPipes', p.pipe.id, p.pipe.name, `${p.length} ft, ${PIPE_SIZES[p.pipe.size].label}`]);
    for (const p of arch.water ?? []) rows.push(['water', p.water.id, p.water.name, `${p.area} sq ft, ${p.gallons.toLocaleString('en-US')} gal`]);
    for (const p of arch.fences ?? [])
      rows.push(['fences', p.fence.id, p.fence.name, `${p.length} ft${p.gates.length ? `, ${p.gates.length} gate${p.gates.length > 1 ? 's' : ''}` : ''}`]);
    for (const p of arch.beds ?? []) rows.push(['beds', p.bed.id, p.bed.name, `${p.area} sq ft${p.mass ? `, ${p.mass.length} plants` : ''}`]);
    for (const p of arch.hardscape ?? [])
      rows.push([
        'hardscape',
        p.hardscape.id,
        p.hardscape.name,
        p.form === 'area' ? `${p.area} sq ft` : p.stones ? `${p.stones.length} stones` : `${p.length} ft`,
      ]);
    for (const p of arch.lots ?? []) rows.push(['lots', p.lot.id, p.lot.name, p.polygon ? `${p.area} sq ft, ${p.acres} acres` : 'does not close']);
    for (const p of arch.retainingWalls ?? [])
      rows.push([
        'retainingWalls',
        p.wall.id,
        p.wall.name,
        p.quantities ? `${fmt(p.quantities.maxHeight)} high, ${p.quantities.totalYards} cu yd${p.quantities.engineer ? ', engineer' : ''}` : 'needs two ends',
      ]);
    for (const p of arch.sections)
      rows.push(['sections', p.section.id, p.section.name, `${p.section.axis === 'y' ? 'left to right' : 'bottom to top'} at ${fmt(p.section.at)}`]);
    if (arch.site.terrain.points.length)
      rows.push(['site', 'pad', 'Site', `${arch.site.terrain.points.length} survey points${arch.site.terrain.site.pad ? ', pad set' : ''}`]);
    if (arch.tables?.mine) rows.push([null, 'tables', 'Size tables', arch.tables.label]);
    if (arch.wallFraming)
      rows.push([null, 'wallframing', 'Wall framing', `${arch.wallFraming.totals.studs} studs, ${arch.wallFraming.totals.boardFeet} board ft`]);
    if (arch.foundation?.quantities)
      rows.push([null, 'foundation', 'Foundation', `${arch.foundation.settings.type}, ${arch.foundation.quantities.totalYards} cu yd`]);
    return rows;
  }
  function summary() {
    const rows = summaryRows();
    if (!rows.length) return null;
    return h(
      'div',
      { class: 'archlist' },
      h('h3', {}, 'Structure'),
      h(
        'table',
        { class: 'list' },
        ...rows.map(([kind, id, name, what]) =>
          h(
            'tr',
            kind
              ? { class: 'clickable', onclick: () => sel(kind, id) }
              : {
                  class: 'clickable',
                  onclick: () => {
                    ui.planView = id;
                    render();
                  },
                },
            h('td', {}, name),
            h('td', { class: 'muted' }, what),
          ),
        ),
      ),
    );
  }

  // ---- makers' models and top views for an item ----
  function pickFile(accept, then) {
    const inp = h('input', { type: 'file', accept, hidden: true });
    inp.addEventListener('change', () => {
      const f = inp.files?.[0];
      inp.remove();
      if (f) Promise.resolve(then(f)).catch((err) => toast(err.message, true));
    });
    document.body.append(inp);
    inp.click();
  }
  // a GLB or OBJ: its geometry laid out in the item's frame; the item takes the model's size
  async function loadModel(kind, id, file) {
    const isGlb = /\.glb$/i.test(file.name);
    const r = await askForm(
      `3D model: ${file.name}`,
      [
        {
          name: 'unit',
          label: 'Units of the file',
          type: 'select',
          value: isGlb ? 'm' : 'in',
          options: Object.keys(MODEL_UNITS).map((k) => [k, k]),
          hint: isGlb ? 'glTF files are in metres' : 'OBJ files do not say: pick the unit it was made in',
        },
        {
          name: 'up',
          label: 'Up is',
          type: 'select',
          value: 'y',
          options: [
            ['y', 'Y (glTF, most OBJ)'],
            ['z', 'Z (some CAD exports)'],
          ],
        },
      ],
      { ok: 'Load' },
    );
    if (!r) return;
    const mesh = isGlb ? parseGlb(new Uint8Array(await file.arrayBuffer())) : parseObj(await file.text());
    const m = fitModel(mesh, { unit: r.unit, up: r.up });
    const model3d = { ...m, name: file.name };
    // play equipment is sized in feet; furniture in inches; a plant keeps its own size and the model is stretched to it
    const change =
      kind === 'furniture'
        ? { model3d, w: feetToInches(m.w), d: feetToInches(m.d), h: feetToInches(m.h) }
        : kind === 'plants'
          ? { model3d }
          : { model3d, w: m.w, d: m.d, height: m.h };
    getApp().updateArch(kind, id, change);
    render();
    toast(`${file.name}: ${m.triangles} triangles, ${fmt(m.w)} x ${fmt(m.d)} x ${fmt(m.h)}. It shows in 3D and goes into the GLB export.`);
  }
  // a DXF top view drawn in the plan instead of the plain rectangle
  async function loadTopView(kind, id, file) {
    const parsed = parseDxf(await file.text());
    const r = await askForm(
      `Top view: ${file.name}`,
      [
        {
          name: 'unit',
          label: 'Drawing units',
          type: 'select',
          value: parsed.unit ?? 'in',
          options: Object.entries(DXF_UNITS).map(([k, u]) => [k, `${u.label}${k === parsed.unit ? ' (from the file)' : ''}`]),
        },
      ],
      { ok: 'Load' },
    );
    if (!r) return;
    const t = dxfTopView(parsed, { scale: feetPerUnit(r.unit) ?? 1 });
    getApp().updateArch(kind, id, { topView: { ...t, name: file.name }, w: t.w, d: t.d });
    render();
    toast(`${file.name}: ${t.lines.length} lines, ${fmt(t.w)} x ${fmt(t.d)}. The use zone follows the new size.`);
  }

  // a DXF drawing: pick what it becomes (walls, or survey points), which layers, and its units
  async function readDxf(file) {
    if (/\.dwg$/i.test(file.name) || /^AC10\d\d/.test(await file.slice(0, 6).text()))
      throw new Error(
        `${file.name} is a DWG drawing. DWG is Autodesk's closed binary format and this app cannot read it. In AutoCAD, BricsCAD, LibreCAD or DWG TrueView use Save As and choose ASCII DXF (R12 or 2000), then import that file`,
      );
    const p = parseDxf(await file.text()),
      names = Object.keys(p.layers);
    if (!p.entities.length)
      throw new Error(
        `${file.name} has no lines, polylines or points this app reads${
          Object.keys(p.skipped).length
            ? ` (skipped: ${Object.entries(p.skipped)
                .map(([k, v]) => `${v} ${k}`)
                .join(', ')})`
            : ''
        }`,
      );
    const r = await askForm(
      'Import a DXF drawing',
      [
        {
          name: 'use',
          label: 'Use it as',
          type: 'select',
          value: p.hasElevation && !p.entities.some((e) => e.type === 'line' && e.points.every((q) => q.z === 0)) ? 'survey' : 'walls',
          options: [
            ['walls', 'Walls (lines and polylines become walls)'],
            ['survey', 'Survey points (points and polylines with an elevation)'],
          ],
        },
        {
          name: 'layer',
          label: 'Layer',
          type: 'select',
          value: '',
          options: [['', `All layers (${p.entities.length} items)`], ...names.map((n) => [n, `${n} (${p.layers[n]})`])],
        },
        {
          name: 'unit',
          label: 'Drawing units',
          type: 'select',
          value: p.unit ?? 'ft',
          options: Object.entries(DXF_UNITS).map(([k, u]) => [k, `${u.label}${k === p.unit ? ' (from the file)' : ''}`]),
          hint: p.unit ? 'The file says what its units are' : 'The file does not say: choose the unit it was drawn in',
        },
      ],
      { ok: 'Import' },
    );
    if (!r) return;
    const app = getApp(),
      scale = feetPerUnit(r.unit),
      layers = r.layer ? [r.layer] : null,
      skipped = Object.keys(p.skipped).length
        ? ` Skipped: ${Object.entries(p.skipped)
            .map(([k, v]) => `${v} ${k}`)
            .join(', ')}.`
        : '';
    if (r.use === 'survey') {
      const { points } = dxfToPoints(p, { layers, scale });
      if (!points.length) throw new Error('No points with an elevation on that layer. Try All layers, or import it as walls');
      app.setSite({ points: [...app.arch.site.points, ...points] });
      ui.planView = 'site';
      render();
      toast(`${points.length} survey points imported from ${file.name}.${skipped}`);
    } else {
      const { walls, dropped } = dxfToWalls(p, { layers, scale });
      if (!walls.length) throw new Error('No lines or polylines on that layer. Try All layers, or import it as survey points');
      if (walls.length > 800) throw new Error(`${walls.length} lines is too many to import as walls: pick the wall layer`);
      app.addWalls(walls);
      ui.panes[ui.active] = 'plan';
      render();
      toast(
        `${walls.length} walls imported from ${file.name}${dropped ? `; ${dropped} tiny line${dropped > 1 ? 's were' : ' was'} left out` : ''}.${skipped} Check them against the drawing.`,
      );
    }
  }

  // an IFC model: walls, doors and windows, and the storeys they stand on
  async function readIfc(file) {
    const m = ifcToModel(parseIfc(await file.text()), { fileName: file.name });
    if (!m.walls.length && !m.roofs?.length && !m.stairs?.length)
      throw new Error(
        `${file.name} has no walls this app can read${
          Object.keys(m.skipped).length
            ? ` (found: ${Object.entries(m.skipped)
                .map(([k, v]) => `${v} ${k}`)
                .join(', ')})`
            : ''
        }. Only walls drawn as an extruded rectangle are read`,
      );
    const many = m.levels.length > 1,
      app = getApp();
    const r = await askForm(
      'Import an IFC model',
      [
        {
          name: 'to',
          label: `${m.walls.length} walls, ${m.openings.length} doors and windows${m.roofs?.length ? `, ${m.roofs.length} roofs` : ''}${m.stairs?.length ? `, ${m.stairs.length} stair flights` : ''}${many ? `, ${m.levels.length} storeys` : ''}`,
          type: 'select',
          value: many ? 'levels' : 'active',
          options: [
            ...(many ? [['levels', `Put each storey on its own level (${m.levels.map((l) => l.name).join(', ')})`]] : []),
            ['active', 'Everything on the current level'],
          ],
          hint: 'Only the position, thickness and height of walls and the position and size of doors and windows come across',
        },
      ],
      { ok: 'Import' },
    );
    if (!r) return;
    const ids = [],
      start = app.activeLevel,
      empty = !Object.keys(app.view.project.walls).length;
    if (r.to === 'levels')
      m.levels.forEach((l, k) => {
        const have = app.levels[k]?.id;
        ids.push(have ?? app.addLevel({ name: l.name, height: m.levels[k - 1]?.height ?? undefined, position: 'above' }));
        if (have && empty && !app.levels[k].name.trim()) app.updateLevel(have, { name: l.name });
      });
    const made = new Map();
    let failed = 0;
    const groups = new Map();
    m.walls.forEach((w, i) => {
      const key = r.to === 'levels' ? ids[w.level] : start;
      groups.set(key, [...(groups.get(key) ?? []), [i, w]]);
    });
    for (const [lvl, list] of groups) {
      app.setActiveLevel(lvl);
      try {
        app.addWalls(list.map(([, w]) => ({ start: w.start, end: w.end, thickness: w.thickness, height: w.height })));
      } catch (e) {
        failed += list.length;
        continue;
      }
      const here = Object.values(app.view.project.walls).filter((w) => (w.level ?? app.levels[0].id) === lvl),
        near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-3;
      for (const [i, w] of list) {
        const f = here.find((q) => near(q.start, w.start) && near(q.end, w.end));
        if (f) made.set(i, f.id);
      }
    }
    let doors = 0,
      windows = 0;
    for (const o of m.openings) {
      const wid = made.get(o.wall);
      if (!wid) {
        failed++;
        continue;
      }
      try {
        app.addOpening(wid, o.kind, o.offset, o.width, o.height, o.sill);
        if (o.kind === 'door') doors++;
        else windows++;
      } catch {
        failed++;
      }
    }
    const lvlFor = (k) => (r.to === 'levels' ? ids[k] : start);
    let roofs = 0,
      stairs = 0;
    for (const o of m.roofs ?? []) {
      try {
        app.addArch('roofs', { levelId: lvlFor(o.level), name: o.name, polygon: o.polygon, pitch: 6 });
        roofs++;
      } catch {
        failed++;
      }
    }
    for (const s of m.stairs ?? []) {
      try {
        app.addArch('stairs', {
          levelId: lvlFor(s.level),
          x: s.x,
          y: s.y,
          rotation: s.rotation,
          risers: s.risers,
          totalRise: s.risers * s.riser,
          ...(s.tread ? { treadDepth: s.tread } : {}),
          ...(s.width ? { width: s.width } : {}),
        });
        stairs++;
      } catch {
        failed++;
      }
    }
    app.setActiveLevel(start);
    ui.panes[ui.active] = 'plan';
    render();
    const extra = `${roofs ? ` ${roofs} roof${roofs > 1 ? 's' : ''} (pitch 6:12: set the real pitch)` : ''}${stairs ? ` ${stairs} stair${stairs > 1 ? 's' : ''}` : ''}`;
    const skipped = Object.entries(m.skipped)
      .map(([k, v]) => `${v} ${k}`)
      .join(', ');
    toast(
      `${made.size} walls, ${doors} doors and ${windows} windows${extra ? ' and' + extra : ''} imported from ${file.name}.${failed ? ` ${failed} could not be placed.` : ''}${skipped ? ` Not read: ${skipped}.` : ''}${m.notes.length ? ` ${m.notes.join('. ')}.` : ''} Check them against the model.`,
      failed > 0,
    );
  }

  // survey points from a point file (PNEZD and the like), LandXML or LAS lidar; state plane or UTM coordinates are moved near 0, 0
  async function readSurvey(file) {
    const app = getApp(),
      name = file.name.toLowerCase();
    let pts = [],
      note = '';
    if (name.endsWith('.xml') || name.endsWith('.landxml')) {
      const r = parseLandXml(await file.text());
      pts = r.points;
      note = `LandXML in ${r.unit}${r.skipped.length ? `; ${r.skipped.length} points not understood` : ''}`;
    } else if (name.endsWith('.las')) {
      const r0 = await askForm(
        'Lidar point cloud',
        [
          {
            name: 'unit',
            label: 'Units of the file',
            type: 'select',
            value: 'm',
            options: [
              ['m', 'Metres (most lidar)'],
              ['ft', 'Feet'],
              ['usft', 'US survey feet'],
            ],
          },
        ],
        { ok: 'Import' },
      );
      if (!r0) return;
      const r = parseLas(await file.arrayBuffer(), { unit: r0.unit });
      pts = r.points;
      note = `${r.total} lidar points${r.ground ? ', ground class only' : ' (not classified: every point, trees and roofs too)'}, thinned to the lowest point every ${fmt(r.cell)}`;
    } else {
      const text = await file.text();
      const r0 = await askForm(
        `Survey points: ${file.name}`,
        [
          { name: 'order', label: 'Columns', type: 'select', value: guessOrder(text), options: Object.entries(ORDERS).map(([k, v]) => [k, v.label]) },
          {
            name: 'unit',
            label: 'Units',
            type: 'select',
            value: 'ft',
            options: [
              ['ft', 'Feet'],
              ['usft', 'US survey feet'],
              ['m', 'Metres'],
            ],
          },
        ],
        { ok: 'Import' },
      );
      if (!r0) return;
      const r = parsePointFile(text, { order: r0.order, unit: r0.unit });
      pts = r.points;
      note = r.skipped.length ? `${r.skipped.length} line${r.skipped.length > 1 ? 's' : ''} not understood (first: line ${r.skipped[0].line})` : '';
    }
    if (!pts.length) throw new Error(`No survey points found in ${file.name}`);
    let offset = null;
    if (pts.some((p) => Math.abs(p.x) > 20000 || Math.abs(p.y) > 20000)) {
      const m = moveNearOrigin(pts);
      pts = m.points;
      offset = m.offset;
      app.addArch('annotations', {
        kind: 'text',
        a: { x: 0, y: -6 },
        text: `Survey origin: E ${offset.x}, N ${offset.y} (subtract from survey coordinates)`,
        size: 'S',
      });
    }
    app.setSite({ points: [...app.arch.site.points, ...pts.map((p) => ({ x: p.x, y: p.y, z: p.z }))] });
    ui.planView = 'site';
    render();
    toast(
      `${pts.length} survey points added${note ? `: ${note}` : ''}.${offset ? ` Moved near 0, 0 by E ${offset.x}, N ${offset.y} (noted on the plan).` : ''}`,
    );
  }

  return { commands, placeClick, finishPlacing, renderProps, summary, summaryRows, readSurvey, readDxf, readIfc, stairOpeningPlan, planStair };
}
