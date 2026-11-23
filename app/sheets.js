// Presentation sheets: the project as letter-size landscape pages (cover, floor plan, wall elevations, item list, countertops and trim, cut list,
// checks) for printing or Save as PDF. Pure: takes the derived view and returns page objects { title, html }; the caller puts them in the page.
// All text goes through esc(), so project and cabinet names cannot inject markup.
import { plantSchedule } from '../src/landscape/plants.js';
import { hardscapeTakeoff } from '../src/landscape/hardscape.js';
import { FENCE_STYLES, fenceProfileSvg } from '../src/landscape/fences.js';
import { HEAD_TYPES, PIPE_SIZES, PIPE_MATERIALS } from '../src/landscape/irrigation.js';
import { LIGHT_TYPES, WIRE } from '../src/landscape/lighting.js';
import { STRUCTURE_TYPES } from '../src/landscape/structures.js';
import { planView, PLAN_VIEWS, resolveView } from './planView.js';
import { stackLevels } from '../src/arch/levels.js';
import { materialById } from '../src/core/materials.js';
import { buildTakeoff } from '../src/arch/takeoff.js';
import { projectCosts } from '../src/arch/costReport.js';
import { PAPERS, SCALES, bodyInches, calloutRefs } from '../src/arch/annotations.js';
import { roomSchedule } from '../src/arch/roomProps.js';
import { exteriorElevation, buildingSection, defaultSections, FACES } from '../src/arch/houseViews.js';
import { houseSvg } from './houseSvg.js';
import { elevationSvg } from '../src/cabinets/elevation.js';
import { cutListRows, partLabels } from '../src/cabinets/shopCutList.js';
import { formatLength } from '../src/core/units.js';
import { extraLines, quoteTotals } from '../src/cabinets/quoteLines.js';
import { inchesToFeet } from '../src/core/scale.js';
import { stairSectionSvg, electricSymbol } from './archPlan.js';
import { sizeLabel as PIPE_LABEL } from '../src/arch/plumbing.js';
import { constructionDetails } from '../src/arch/details.js';
import { detailSvg } from './detailSvg.js';
import { commentList } from '../src/core/comments.js';

export const PAGE = { width: 11, height: 8.5 }; // inches
const PX = 96; // CSS pixels per inch
const ROWS_PER_PAGE = 26;

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = (cents, currency = 'USD') => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
const table = (head, rows, { right = [] } = {}) =>
  `<table class="sh-table"><thead><tr>${head.map((h, i) => `<th${right.includes(i) ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c, i) => `<td${right.includes(i) ? ' class="n"' : ''}>${esc(c)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;
const r1 = (x) => Math.round(x * 10) / 10;
// inches to two places for the cut plan (8 in, 70.13 in)
const fmtIn = (v) => `${Math.round(v * 100) / 100}`;
// one sheet for each level that has any of these level ids (no level counts as the lowest), titled by level when there are several
function levelsWith(ids, stack, title) {
  const set = new Set(ids.map((id) => id || stack[0]?.id || ''));
  const lvs = stack.filter((l) => set.has(l.id));
  if (!lvs.length) return [{ id: null, title }];
  return lvs.map((l) => ({ id: l.id, title: lvs.length > 1 ? `${title}: ${l.name}` : title }));
}
const ceilingLevels = (arch, stack) =>
  levelsWith(
    [...(arch?.ceilings?.rooms ?? []).filter((r) => r.kind !== 'flat').map((r) => r.levelId), ...(arch?.soffits ?? []).map((s) => s.soffit.levelId)],
    stack,
    'Ceiling plan',
  );
const loadLevels = (stack) =>
  stack.length > 1 ? stack.map((l) => ({ id: l.id, title: `Load path: ${l.name}` })) : [{ id: stack[0]?.id ?? null, title: 'Load path' }];
const hvacLevels = (arch, stack) =>
  levelsWith([...(arch?.hvac ?? []).map((u) => u.unit.levelId), ...(arch?.ducts ?? []).map((d) => d.duct.levelId)], stack, 'HVAC plan');
// one plumbing sheet for each level with fixtures or runs, like the electrical sheets
function plumbingLevels(arch, stack) {
  const ids = new Set(
    [...(arch?.fixtures ?? []).map((f) => f.fixture.levelId), ...(arch?.plumbRuns ?? []).map((r) => r.line.levelId)].map((id) => id || stack[0]?.id || ''),
  );
  const lvs = stack.filter((l) => ids.has(l.id));
  if (!lvs.length) return [{ id: null, title: 'Plumbing plan' }];
  return lvs.map((l) => ({ id: l.id, title: lvs.length > 1 ? `Plumbing plan: ${l.name}` : 'Plumbing plan' }));
}
// one electrical sheet for each level with devices (devices with no level go on the lowest), titled by level when there are several
function electricalLevels(arch, stack) {
  const ids = new Set((arch?.electric ?? []).map((e) => e.device.levelId || stack[0]?.id || ''));
  const lvs = stack.filter((l) => ids.has(l.id));
  if (!lvs.length) return [{ id: null, title: 'Electrical plan' }];
  return lvs.map((l) => ({ id: l.id, title: lvs.length > 1 ? `Electrical plan: ${l.name}` : 'Electrical plan' }));
}
const chunks = (xs, n) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

const hasHouse0 = (view) =>
  Object.keys(view.project?.walls ?? {}).length > 0 &&
  (view.arch?.roofs?.length ?? 0) +
    (view.arch?.decks?.length ?? 0) +
    (view.arch?.wallFraming ? 1 : 0) +
    (view.arch?.foundation ? 1 : 0) +
    (view.arch?.stairs?.length ?? 0) >
    0;
export function buildSheets(
  view,
  {
    catalog,
    units = 'imperial',
    date = new Date().toISOString().slice(0, 10),
    projectName = view.project.name ?? 'Project',
    setup = view.arch?.sheet ?? { paper: 'letter', scale: 'fit' },
  } = {},
) {
  const pages = [],
    cur = catalog.currency,
    paper = PAPERS[setup.paper] ?? PAPERS.letter,
    body = bodyInches(PAPERS[setup.paper] ? setup.paper : 'letter'),
    BODY_W = body.w * PX,
    BODY_H = body.h * PX,
    kFont = Math.max(1, Math.min(2.2, paper.w / 11));
  const priced = catalog.priced !== false,
    shown = (c) => (priced ? money(c, cur) : '');
  const add = (title, html) => pages.push({ title, html });

  // floor plan
  const stack = stackLevels(view.project.levels ?? []),
    multi = stack.length > 1;
  const chosen = SCALES[setup.scale]?.inPerFt ?? null;
  let scaleNote = chosen ? '' : 'Drawn to fit the sheet';
  const planFor = (levelId) => {
    const base = {
      units,
      show: { ...resolveView(setup.planView ?? 'all', view.arch), photo: false },
      grid: false,
      hint: false,
      minWidth: 100,
      minHeight: 100,
      levelId,
      poche: setup.walls === 'poche',
      refs,
    };
    if (chosen) {
      const p = planView(view, { ...base, scale: chosen * PX, margin: 24 });
      if (p.width <= BODY_W + 1 && p.height <= BODY_H + 1) {
        scaleNote = `Scale ${SCALES[setup.scale].label}`;
        return p;
      }
      scaleNote = `This plan does not fit the ${paper.label} sheet at ${SCALES[setup.scale].label}: drawn to fit instead (choose a smaller scale or a larger sheet)`;
    }
    return planView(view, { ...base, fit: { width: BODY_W, height: BODY_H } });
  };
  const walls = Object.values(view.project.walls),
    rooms = view.rooms;
  const area = rooms.reduce((a, r) => a + r.area, 0);
  const items = view.runs.reduce((a, r) => a + r.items.length, 0),
    shopItems = view.cutList?.totals.cabinets ?? 0;

  // elevations: every wall that has cabinets, two to a page
  const elevs = view.runs.map((run, i) => ({ run, n: i + 1 })).filter((e) => e.run.items.length);
  const elevPages = chunks(elevs, 2);

  // item list
  const rows = view.schedule.rows.map((r) => [r.mark, r.sku, r.name, r.size, r.qty, shown(r.unitCents), shown(r.totalCents)]);
  const rowPages = chunks(rows, ROWS_PER_PAGE);

  const sf = view.surfaces,
    tr = view.trim,
    cl = view.cutList;
  // totals under the item list: cabinets, the priced extras, then markup, discount and tax if they change anything
  const extras = extraLines(view).filter((l) => l.priced),
    qs = view.quoteSettings,
    sub = (priced ? view.schedule.totalCents : 0) + extras.reduce((a, l) => a + l.cents, 0),
    sums = quoteTotals(sub, qs);
  const totalsHtml =
    priced || extras.length
      ? `${table(
          ['Totals', ''],
          [
            ...(priced ? [['Cabinets', money(view.schedule.totalCents, cur)]] : []),
            ...extras.map((l) => [l.label, money(l.cents, cur)]),
            ...(sums.changed
              ? [
                  ['Subtotal', money(sums.subtotalCents, cur)],
                  ...(sums.markupCents ? [[`Markup ${qs.markupPct}%`, money(sums.markupCents, cur)]] : []),
                  ...(sums.discountCents ? [[`Discount ${qs.discountPct}%`, `-${money(sums.discountCents, cur)}`]] : []),
                  ...(sums.taxCents ? [[`Tax ${qs.taxPct}%`, money(sums.taxCents, cur)]] : []),
                ]
              : []),
            ['Total', money(sums.totalCents, cur)],
          ],
          { right: [1] },
        )}`
      : '';
  const notesHtml = qs.notes ? `<p class="sh-note">${esc(qs.notes)}</p>` : '';
  const partPages = cl ? chunks(cutListRows(cl.cutList), ROWS_PER_PAGE) : [];
  // part labels for the shop: one per part, 20 to a page, when Sheet setup asks for them
  const labelPages = cl && setup.labels ? chunks(partLabels(cl.cutList), 20) : [];
  const arch = view.arch,
    hasSite = !!arch?.site?.terrain?.points?.length,
    hasDecks = !!arch?.decks?.some((x) => x.totals),
    hasFraming = !!arch?.floors?.some((f) => f.totals),
    hasRoof = !!arch?.roofs?.some((r) => r.quantities),
    hasStairs = !!arch?.stairs?.length,
    hasWallFraming = !!arch?.wallFraming,
    hasFoundation = !!arch?.foundation?.quantities;
  const hasOpenings = view.openings.rows.length > 0,
    hasHouse = walls.length > 0,
    secList = arch?.sections?.length ? arch.sections.map((p) => p.section) : defaultSections(view),
    secPages = chunks(secList, 2);
  // detail callouts: each one drawn larger on a Details sheet, four to a sheet
  const detailList = (arch?.annotations ?? []).map((p) => p.annotation).filter((a) => a.kind === 'detail'),
    detailPages = chunks(detailList, 4);
  // construction details: the footing, a wall section and the roof edge, drawn from the project's own settings
  const conDetails = constructionDetails(view);
  const takeoff = hasHouse0(view) ? buildTakeoff(view) : { sections: [], rows: [] };
  // the lumber list: the summary by size and length, then the cut plan (each board and what is cut from it) over as many pages as it takes
  const lumber = arch?.lumber ?? null,
    lumberCuts = lumber
      ? lumber.groups.flatMap((g) =>
          g.boards.map((b, i) => [g.size, String(i + 1), `${b.stock} ft`, b.cuts.map((c) => fmtIn(c)).join(' + '), fmtIn(b.wasteIn)]),
        )
      : [],
    lumberPages = lumber ? chunks(lumberCuts, 34) : [];
  // the cost report, once anything has a price: the lines by section with their material and labour, then the totals
  const costs = hasHouse0(view) ? projectCosts(view) : null,
    costed = costs && costs.report.priced ? costs.report : null,
    costPages = costed
      ? chunks(
          costed.sections.flatMap((s) => [{ head: s }, ...s.rows]),
          32,
        )
      : [];
  const hasRoomProps = (view.rooms ?? []).some((r) => r.props),
    roomRows = hasRoomProps ? roomSchedule(view.rooms, view.project.levels) : [];
  const sheetNames = [
    'Cover',
    ...(multi ? stack.map((l) => `Floor plan: ${l.name}`) : ['Floor plan']),
    ...(hasHouse ? ['Exterior elevations'] : []),
    ...(hasHouse && secList.length ? secPages.map((_, i) => `Building sections${secPages.length > 1 ? ` ${i + 1}` : ''}`) : []),
    ...detailPages.map((_, i) => `Details${detailPages.length > 1 ? ` ${i + 1}` : ''}`),
    ...(conDetails.length ? ['Construction details'] : []),
    ...(arch?.comments?.length ? ['Comments'] : []),
    ...(hasRoomProps ? ['Room schedule'] : []),
    ...(takeoff.rows.length ? ['Material takeoff'] : []),
    ...costPages.map((_, i) => `Cost report${costPages.length > 1 ? ` ${i + 1}` : ''}`),
    ...(lumber ? ['Lumber list', ...lumberPages.map((_, i) => `Cut plan${lumberPages.length > 1 ? ` ${i + 1}` : ''}`)] : []),
    ...(hasOpenings ? ['Door and window schedule'] : []),
    ...(hasFoundation ? ['Foundation plan'] : []),
    ...(hasWallFraming ? (multi ? stack.map((l) => `Wall framing: ${l.name}`) : ['Wall framing']) : []),
    ...(hasDecks ? ['Decks and porches'] : []),
    ...(hasFraming ? ['Framing plan'] : []),
    ...(hasRoof ? ['Roof plan'] : []),
    ...(hasStairs ? arch.stairs.map((p) => `Stairs: ${p.stair.name}`) : []),
    ...(hasSite ? ['Site plan'] : []),
    ...(arch?.lots?.length ? ['Property plan'] : []),
    ...(arch?.plants?.length || arch?.beds?.length ? ['Planting plan'] : []),
    ...(arch?.hardscape?.length ? ['Hardscape plan'] : []),
    ...(arch?.fences?.length ? ['Fences and walls'] : []),
    ...(arch?.water?.length ? ['Pools and water features'] : []),
    ...(arch?.irrigation ? ['Irrigation plan'] : []),
    ...(arch?.electrical ? electricalLevels(arch, stack).map((x) => x.title) : []),
    ...(arch?.plumbing ? plumbingLevels(arch, stack).map((x) => x.title) : []),
    ...(arch?.mechanical ? hvacLevels(arch, stack).map((x) => x.title) : []),
    ...(arch?.loadPath ? loadLevels(stack).map((x) => x.title) : []),
    ...(arch?.ceilings ? ceilingLevels(arch, stack).map((x) => x.title) : []),
    ...(arch?.finishes?.rows.length ? ['Finish schedule'] : []),
    ...(arch?.codeCheck && arch.codeCheck.rules.some((r) => r.status !== 'not checked') ? ['Code check'] : []),
    ...(arch?.energy?.settings.zone ? ['Energy envelope'] : []),
    ...(arch?.lighting ? ['Lighting plan'] : []),
    ...(arch?.structures?.length ? ['Outdoor structures'] : []),
    ...(arch?.grading ? ['Grading plan'] : []),
    ...(arch?.drainage ? ['Drainage plan'] : []),
    ...(arch?.earthwork ? ['Earthwork report'] : []),
    ...(arch?.play?.length || arch?.surfacing?.length ? ['Playground plan'] : []),
    ...elevPages.map((_, i) => `Elevations${elevPages.length > 1 ? ` ${i + 1}` : ''}`),
    ...(rows.length ? rowPages.map((_, i) => `Item list${rowPages.length > 1 ? ` ${i + 1}` : ''}`) : []),
    ...(sf || tr ? ['Countertops and trim'] : []),
    ...(cl ? ['Cut list summary', ...partPages.map((_, i) => `Cut list parts${partPages.length > 1 ? ` ${i + 1}` : ''}`)] : []),
    ...labelPages.map((_, i) => `Part labels${labelPages.length > 1 ? ` ${i + 1}` : ''}`),
    ...(view.warnings.length ? ['Checks'] : []),
  ];
  // which sheet each section and detail is on, for the callouts on the plans
  const refs = calloutRefs(sheetNames, hasHouse ? secList : [], detailList);

  add(
    'Cover',
    `<h1>${esc(projectName)}</h1><p class="sh-sub">${esc(catalog.vendor.name)} · ${esc(catalog.collection)} · ${esc(catalog.revision)}</p>${qs.customer ? `<p class="sh-sub">Prepared for ${esc(qs.customer)}</p>` : ''}${qs.logo ? `<img class="sh-logo" src="${qs.logo}" alt="">` : ''}${qs.company ? `<p class="sh-company"><strong>${esc(qs.company)}</strong>${qs.contact ? `<br>${esc(qs.contact)}` : ''}</p>` : ''}
    <div class="sh-cols"><div>${table(
      ['Project', ''],
      [
        ['Rooms', rooms.length],
        ['Floor area', `${area.toFixed(0)} sq ft`],
        ['Walls', walls.length],
        ['Doors and windows', Object.keys(view.project.openings).length],
        ['Cabinets', items],
        ...(shopItems ? [['Made in the shop', shopItems]] : []),
        ['Checks to review', view.warnings.length],
      ],
      { right: [1] },
    )}</div>
      <div><h2>Drawing index</h2>${table(
        ['Sheet', 'Title'],
        sheetNames.map((n, i) => [String(i + 1), n]),
        { right: [0] },
      )}${
        (arch?.revisions ?? []).length
          ? `<h2>Revisions</h2>${table(
              ['Rev', 'Date', 'Description', 'By'],
              arch.revisions.map((r) => [String(r.number), r.date, r.description, r.by]),
            )}`
          : ''
      }</div></div>`,
  );

  if (multi)
    for (const l of stack)
      add(
        `Floor plan: ${l.name}`,
        `<h2>${esc(l.name)}</h2><p class="sh-sub">Floor at ${esc(formatLength(l.elevation, units))}, walls ${esc(formatLength(l.height, units))} high</p><div class="sh-draw">${planFor(l.id).svg}</div>`,
      );
  else add('Floor plan', `<div class="sh-draw">${planFor(null).svg}</div><p class="sh-note">${esc(scaleNote)}</p>`);
  // the house from outside, and cut through
  if (hasHouse) {
    const w2 = Math.floor(BODY_W / 2) - 6,
      h2 = Math.floor(BODY_H / 2) - 6;
    add(
      'Exterior elevations',
      `<div class="sh-grid4">${Object.keys(FACES)
        .map((k) => `<div>${houseSvg(exteriorElevation(view, k), { width: w2, height: h2, units, uid: `ex-${k}` })}</div>`)
        .join('')}</div>`,
    );
    if (secList.length)
      secPages.forEach((pair, i) =>
        add(
          `Building sections${secPages.length > 1 ? ` ${i + 1}` : ''}`,
          `<div class="sh-stack">${pair.map((s) => `<div>${houseSvg(buildingSection(view, s), { width: BODY_W - 10, height: Math.floor(BODY_H / 2) - 10, units, uid: `se-${i}-${s.id}` })}</div>`).join('')}</div><p class="sh-note">Stairs and framing members are not drawn in a section yet. Walls, floors, slab, stem wall, footings and roof are cut where the line passes through them.</p>`,
        ),
      );
  }
  // details: the part of the plan inside each detail circle, drawn larger, numbered to match its callout
  detailPages.forEach((four, i) => {
    const dw = Math.floor(BODY_W / 2) - 8,
      dh = Math.floor(BODY_H / 2) - 34;
    add(
      `Details${detailPages.length > 1 ? ` ${i + 1}` : ''}`,
      `<div class="sh-grid4">${four
        .map((d) => {
          const r = Math.max(0.5, Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y)),
            pl = planView(view, {
              units,
              fit: { width: dw, height: dh },
              frame: { minX: d.a.x - r, maxX: d.a.x + r, minY: d.a.y - r, maxY: d.a.y + r },
              pan: { x: 0, y: 0 },
              margin: 8,
              show: { ...resolveView(setup.planView ?? 'all', view.arch), photo: false },
              grid: false,
              hint: false,
              levelId: d.levelId || null,
              poche: setup.walls === 'poche',
              refs,
            });
          return `<div><h3>${refs.details[d.id].num} ${esc(d.text || 'Detail')}</h3>${pl.svg}</div>`;
        })
        .join('')}</div><p class="sh-note">Each detail is the part of the plan inside its circle, drawn larger. The number matches the bubble on the plan.</p>`,
    );
  });
  if (conDetails.length) {
    const dw = Math.floor(BODY_W / 2) - 8,
      dh = Math.floor(BODY_H / 2) - 40,
      said = [...new Set(conDetails.flatMap((d) => [...d.problems, ...d.notes]))];
    add(
      'Construction details',
      `<div class="sh-grid4">${conDetails
        .map((d, i) => `<div><h3>${String.fromCharCode(65 + i)} ${esc(d.title)}</h3>${detailSvg(d, { width: dw, height: dh, uid: `cd-${d.id}` })}</div>`)
        .join('')}${
        said.length ? `<div><h3>Notes</h3><ul class="sh-list">${said.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''
      }</div><p class="sh-note">Typical sections drawn from the project's foundation, wall type and roof settings, not a stamped design. Anchor bolts, flashing, fasteners and reinforcing follow your local code and your engineer.</p>`,
    );
  }
  // comments: each with its number on the plan, who and when, whether it is open, and the replies
  if (arch?.comments?.length) {
    const cl = commentList(arch.comments);
    add(
      'Comments',
      `<p>${cl.rows.length} comment(s), ${cl.open} open.</p>${table(
        ['#', 'Comment', 'By', 'Date', 'Status'],
        cl.rows.flatMap((r) => [
          [String(r.number), r.text, r.author, r.date, r.status === 'open' ? 'Open' : 'Resolved'],
          ...r.replies.map((x) => ['', `Reply: ${x.text}`, x.author, x.date, '']),
        ]),
      )}`,
    );
  }
  if (hasRoomProps) {
    const tot = roomRows.reduce((a, r) => a + r.area, 0),
      vol = roomRows.reduce((a, r) => a + r.volume, 0);
    add(
      'Room schedule',
      `${table(
        ['Room', 'Level', 'Use', 'Area (sq ft)', 'Ceiling', 'Volume (cu ft)', 'Floor'],
        roomRows.map((r) => [
          r.name,
          r.level,
          r.useLabel,
          r.area,
          `${r.ceilingKind}, ${formatLength(r.ceiling, units)}`,
          r.volume,
          r.floor ? (materialById(r.floor)?.name ?? r.floor) : '',
        ]),
        { right: [3, 5] },
      )}<p class="sh-note">${roomRows.length} rooms, ${Math.round(tot * 100) / 100} sq ft of floor inside the walls, ${Math.round(vol)} cu ft of air. Ceiling heights are the level's unless set on the room.</p>`,
    );
  }
  if (takeoff.rows.length)
    for (const [i, chunk] of chunks(
      takeoff.sections.flatMap((s) => [{ head: s.title }, ...s.rows]),
      34,
    ).entries())
      add(
        `Material takeoff${i ? ` ${i + 1}` : ''}`,
        `${table(
          ['Item', 'Quantity', 'Unit', 'Note'],
          chunk.map((r) => (r.head ? [r.head, '', '', ''] : [r.item, r.qty, r.unit, r.note])),
          { right: [1] },
        )}<p class="sh-note">Quantities only, with the waste the engines state: no prices. Areas are net of openings.</p>`,
      );
  if (costed) {
    const C = costed.settings.currency,
      m = (v) => (v === null || v === undefined ? '' : money(Math.round(v * 100), C)),
      T = costed.totals,
      st = costed.settings;
    costPages.forEach((rows, i) =>
      add(
        `Cost report${costPages.length > 1 ? ` ${i + 1}` : ''}`,
        table(
          ['Item', 'Qty', 'Unit', 'Unit price', 'Material', 'Hours', 'Labour'],
          rows.map((r) =>
            r.head
              ? [r.head.title, '', '', '', m(r.head.material), r.head.hours ? String(r.head.hours) : '', m(r.head.labour)]
              : [
                  r.item,
                  String(r.qty),
                  r.unit,
                  r.unitPrice === null ? 'no price' : m(r.unitPrice),
                  m(r.material),
                  r.hours === null ? '' : String(r.hours),
                  m(r.labour),
                ],
          ),
          { right: [1, 3, 4, 5, 6] },
        ) +
          (i === costPages.length - 1
            ? table(
                ['', 'Amount'],
                [
                  ['Materials', m(T.material)],
                  [`Sales tax on materials (${st.taxPct} %)`, m(T.tax)],
                  [`Labour (${T.hours} hours at ${m(st.labourRate)})`, m(T.labour)],
                  ['Cost', m(T.cost)],
                  [`Contingency (${st.contingencyPct} %)`, m(T.contingency)],
                  [`Markup (${st.markupPct} %)`, m(T.markup)],
                  ['Total', m(T.total)],
                ],
                { right: [1] },
              ) +
              (costed.notes.length ? '<ul class="sh-checks">' + costed.notes.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
              '<p class="sh-note">Prices, labour hours and rates are the ones entered in the price book and File, Cost report: none are built in. Lines with no price are left out of the totals. Quantities are from the material takeoff; with framing on, lumber is the packed lumber list.</p>'
            : ''),
      ),
    );
  }
  if (lumber) {
    const T = lumber.totals,
      st = lumber.settings;
    add(
      'Lumber list',
      table(
        ['Size', 'Length', 'Qty', 'Board ft'],
        lumber.groups.flatMap((g) => g.rows.map((r) => [g.size, r.label, String(r.count), String(r.boardFeet)])),
        { right: [2, 3] },
      ) +
        table(
          ['Size', 'Cuts', 'Boards bought (ft)', 'Offcuts', 'A board for each cut (ft)'],
          lumber.groups.map((g) => [g.size, String(g.cuts), String(g.feet), `${g.wastePct} %`, String(g.naiveFeet)]),
          { right: [1, 2, 3, 4] },
        ) +
        `<p class="sh-note">${T.cuts} cuts from ${lumber.sources.join(', ').toLowerCase()}: ${T.boards} boards, ${T.boardFeet} board ft, ${T.savedPct} % less than buying a board for each cut (${T.naiveBoardFeet} board ft).</p>` +
        (lumber.notes.length ? '<ul class="sh-checks">' + lumber.notes.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
        `<p class="sh-note">Cuts are packed longest first onto the board with the least room left that holds them; a new board starts at ${st.longest} ft and each is bought at the shortest stock length (${st.stock.join(', ')} ft) that holds its cuts, with ${fmtIn(st.kerfIn)} for each saw cut. ${st.precut ? 'Studs that match a precut length are bought precut. ' : ''}Trusses, sheathing and blocking the engines do not lay out are not in this list. Stock lengths, kerf and the longest usual board are starting values: set them to your lumber yard's with Build, Lumber list.</p>`,
    );
    lumberPages.forEach((rows, i) =>
      add(
        `Cut plan${lumberPages.length > 1 ? ` ${i + 1}` : ''}`,
        table(['Size', 'Board', 'Stock', 'Cuts (in)', 'Offcut (in)'], rows, { right: [1, 4] }) +
          '<p class="sh-note">Cut each board in the order shown; the offcut is what is left after the saw cuts.</p>',
      ),
    );
  }
  if (hasOpenings)
    add(
      'Door and window schedule',
      `${table(
        ['Mark', 'Type', 'Size (W x H)', 'Sill', 'Qty', 'Walls'],
        view.openings.rows.map((r) => [r.mark, r.name, r.size, r.sill, r.qty, r.walls]),
        { right: [4] },
      )}${
        view.openings.trim?.length
          ? `<h3>Casing</h3>${table(
              ['Casing', 'Side', 'Openings', 'Lineal ft', 'With 10% waste'],
              view.openings.trim.map((r) => [r.name, r.side, r.openings, r.feet, r.feetWithWaste]),
              { right: [2, 3, 4] },
            )}`
          : ''
      }<p class="sh-note">Sizes are the rough openings the walls are framed for. Check the maker's rough opening when ordering a unit; the library sizes are common stock sizes, not any one maker's catalog.</p>`,
    );
  // architecture: framing, roof, stairs and site get a sheet each when the project has them
  const archPlan = (show, extra = '', levelId = null) => {
    const pl = planView(view, {
      units,
      fit: { width: BODY_W, height: BODY_H - 130 },
      show: { ...show, photo: false },
      grid: false,
      hint: false,
      minWidth: 100,
      minHeight: 100,
      levelId,
      poche: setup.walls === 'poche',
      refs,
    });
    return `<div class="sh-draw">${pl.svg}</div>${extra}`;
  };
  const kv = (rowsIn) => table(['', ''], rowsIn, { right: [1] });
  if (hasFoundation) {
    const fd = arch.foundation,
      q = fd.quantities,
      s = fd.settings;
    add(
      'Foundation plan',
      archPlan(
        PLAN_VIEWS.foundation.show,
        `<div class="sh-cols"><div>${kv([['Type', s.type === 'basement' ? 'Basement: footings, poured walls and a slab' : s.type === 'slab' ? 'Slab on grade, thickened edge' : s.type === 'stem' ? 'Footing, stem wall and slab' : 'Footing and stem wall, crawl space'], ['Footing', `${s.footingWidth} x ${s.footingDepth} in`], ...(s.type === 'slab' ? [] : [['Stem wall', `${s.stemThickness} in thick, ${s.stemHeight} in high`]]), ['Slab', s.type === 'crawl' ? 'None' : `${s.slabThickness} in, ${q.slabArea} sq ft`], ['Top above ground', `${s.aboveGrade} in`], ['Frost depth set to', `${s.frostDepth} in`]])}</div><div>${kv(
          [
            ['Footing length', formatLength(q.footingLength, units)],
            ['Footings', `${q.footingYards} cu yd`],
            ['Stem wall', `${q.stemYards} cu yd`],
            ['Slab', `${q.slabYards} cu yd`],
            ['Concrete', `${q.totalYards} cu yd`],
            ['Gravel under slab', `${q.gravelYards} cu yd`],
            ['Trench', `${q.trenchYards} cu yd`],
            ['Anchor bolts', q.anchorBolts],
            ['Sill plate', formatLength(q.sillPlateFeet, units)],
            ['Bars, 2 continuous', formatLength(q.rebarFeet, units)],
            ...(q.sloped
              ? [
                  ['Footing steps', q.steps],
                  ['Tallest stem or edge', `${q.tallestStem} in`],
                  ['Ground along the walls', `${formatLength(q.groundRange[0], units)} to ${formatLength(q.groundRange[1], units)} against the main floor`],
                ]
              : []),
            ...(q.walkoutLength ? [['Walkout wall', formatLength(q.walkoutLength, units)]] : []),
            ...(q.excavationYards
              ? [
                  ['Excavation', `${q.excavationYards} cu yd`],
                  ['Damp-proofing', `${q.dampproofSqft} sq ft`],
                  ['Drain tile', formatLength(q.drainTileFeet, units)],
                  ['Basement wall', `${q.wallArea} sq ft`],
                ]
              : []),
          ],
        )}<p class="sh-note">${esc(fd.notes.join(' '))} Sizes are typical, not engineered: confirm with the soil, frost depth and code before pouring.</p></div></div>`,
      ),
    );
  }
  if (hasWallFraming)
    for (const l of multi ? stack : [null]) {
      const wf = arch.wallFraming,
        ws = wf.walls.filter((w) => !l || (w.wall.level ?? stack[0].id) === l.id),
        tot = wf.totals;
      add(
        l ? `Wall framing: ${l.name}` : 'Wall framing',
        archPlan(
          PLAN_VIEWS.wallframing.show,
          `<div class="sh-cols"><div>${table(
            ['Lumber', 'Length', 'Count', 'Board feet'],
            wf.lumber.map((x) => [x.size, `${x.stock} ft`, x.count, x.boardFeet]),
            { right: [1, 2, 3] },
          )}</div><div>${kv([
            ['Walls', ws.length],
            ['Studs, kings and jacks', ws.reduce((a, w) => a + w.totals.studs, 0)],
            ['Cripples', ws.reduce((a, w) => a + w.totals.cripples, 0)],
            ['Headers', ws.reduce((a, w) => a + w.totals.headers, 0)],
            ['Wall area, net of openings', `${r1(ws.reduce((a, w) => a + w.totals.netArea, 0))} sq ft`],
            ['Sheathing, 4 x 8 sheets (whole project)', tot.sheathingSheets],
            ['Drywall, 4 x 8 sheets, both sides (whole project)', tot.drywallSheets],
          ])}<p class="sh-note">${esc(wf.settings.size)} studs at ${esc(wf.settings.spacing)} in. Header sizes come from a placeholder table: confirm them for bearing walls.</p></div></div>`,
          l?.id ?? null,
        ),
      );
    }
  if (hasDecks)
    add(
      'Decks and porches',
      archPlan(
        PLAN_VIEWS.decks.show,
        `<div class="sh-cols">${arch.decks
          .filter((x) => x.totals)
          .map((x) => {
            const q = x.totals;
            return `<div><h3>${esc(x.deck.name)}: ${esc(formatLength(x.deck.rect.x1 - x.deck.rect.x0, units))} x ${esc(formatLength(x.deck.rect.y1 - x.deck.rect.y0, units))}</h3>${table(
              ['Lumber', 'Length', 'Count', 'Board feet'],
              x.lumber.map((l) => [l.size, `${l.stock} ft`, l.count, l.boardFeet]),
              { right: [1, 2, 3] },
            )}<p class="sh-note">${q.joists} ${esc(x.deck.joistSize)} joists at ${x.deck.spacing} in, ${esc(formatLength(q.spanOfJoists, units))} span to the beam, ${q.posts} ${esc(x.deck.postSize)} posts, ${q.boards} boards (${q.boardFeet} lin ft), railing ${esc(formatLength(q.railFeet, units))} with ${q.balusters} balusters, ${q.footingYards} cu yd of footings, ${q.hangers} joist hangers, ${q.ledgerBolts} ledger bolts. Spans, footings and railing limits are placeholder values: have the deck checked.</p></div>`;
          })
          .join('')}</div>`,
      ),
    );
  if (hasFraming)
    add(
      'Framing plan',
      archPlan(
        PLAN_VIEWS.framing.show,
        `<div class="sh-cols">${arch.floors
          .filter((f) => f.totals)
          .map(
            (f) =>
              `<div><h3>${esc(f.floor.name)}: ${f.floor.mode}</h3>${table(
                ['Lumber', 'Length', 'Count', 'Board feet'],
                f.lumber.map((l) => [l.size, `${l.stock} ft`, l.count, l.boardFeet]),
                { right: [1, 2, 3] },
              )}<p class="sh-note">${f.totals.joists} joists at ${f.floor.spacing} in, ${formatLength(f.totals.spanOfJoists, units)} span; ${f.totals.rim} rim, ${f.totals.headers} headers, ${f.totals.trimmers} trimmers, ${f.totals.blocking} blocking. Span limits are placeholder values: confirm sizes before building.</p></div>`,
          )
          .join('')}</div>`,
      ),
    );
  if (hasRoof)
    add(
      'Roof plan',
      archPlan(
        PLAN_VIEWS.roof.show,
        `<div class="sh-cols">${arch.roofs
          .filter((r) => r.quantities)
          .map((r) => {
            const q = r.quantities;
            return `<div><h3>${esc(r.roof.name)}: ${r.roof.type}, ${r.roof.pitch}:12</h3>${kv([
              ['Roof area', `${q.roofArea} sq ft (${q.squaresWithWaste} squares with ${Math.round(r.roof.waste * 100)}% waste)`],
              ['Ridge height', formatLength(q.ridgeHeight, units)],
              [
                'Ridge / hips / valleys',
                `${formatLength(q.ridgeLength, units)} / ${formatLength(q.hipLength, units)} / ${formatLength(q.valleyLength ?? 0, units)}`,
              ],
              ['Eaves / rakes', `${formatLength(q.eaveLength, units)} / ${formatLength(q.rakeLength, units)}`],
              ['Rafters', `${q.rafters} pieces, ${r.roof.rafterSize} at ${r.roof.spacing} in, longest ${formatLength(q.longestRafter, units)}`],
            ])}</div>`;
          })
          .join(
            '',
          )}</div>${arch.chimneys?.some((x) => x.quantities) || arch.skylights?.some((x) => x.quantities) ? `<h3>Chimneys and skylights</h3>${table(['Item', 'Size', 'Where', 'Detail'], [...arch.chimneys.filter((x) => x.quantities).map((x) => [x.chimney.name, `${formatLength(x.chimney.width, units)} x ${formatLength(x.chimney.depth, units)}`, `${x.roofId}`, `top ${formatLength(x.geometry.top, units)}, ${formatLength(x.quantities.aboveRoof, units)} over the roof`]), ...arch.skylights.filter((x) => x.quantities).map((x) => [x.skylight.name, `${formatLength(x.skylight.width, units)} x ${formatLength(x.skylight.length, units)}`, `${x.roofId}`, `${x.quantities.area} sq ft, flashing ${formatLength(x.quantities.flashingFeet, units)}`])])}` : ''}${
          arch.dormers?.some((x) => x.quantities)
            ? `<h3>Dormers</h3>${table(
                ['Dormer', 'Width', 'Front wall', 'Ridge height', 'Roof (sq ft)', 'Ridge / valleys'],
                arch.dormers
                  .filter((x) => x.quantities)
                  .map((x) => [
                    x.dormer.name,
                    formatLength(x.dormer.width, units),
                    formatLength(x.dormer.wallHeight, units),
                    formatLength(x.quantities.ridgeHeight, units),
                    x.quantities.roofArea,
                    `${formatLength(x.quantities.ridgeLength, units)} / ${formatLength(x.quantities.valleyLength, units)}`,
                  ]),
                { right: [4] },
              )}`
            : ''
        }`,
      ),
    );
  if (hasStairs)
    for (const p of arch.stairs)
      add(
        `Stairs: ${p.stair.name}`,
        `<div class="sh-cols"><div><h3>Section</h3>${stairSectionSvg(p)}</div><div><h3>Numbers</h3>${kv([
          ['Shape', p.stair.shape],
          ['Floor to floor', formatLength(inchesToFeet(p.stair.totalRise), units)],
          ['Risers', `${p.risers} at ${p.riserHeight} in`],
          ['Treads', `${p.treads} at ${p.treadDepth} in`],
          ['Width', `${p.width} in`],
          ['Total run', `${p.totalRun} in`],
          ['Footprint', `${formatLength(inchesToFeet(p.footprint.width), units)} x ${formatLength(inchesToFeet(p.footprint.length), units)}`],
          ['Floor opening at least', `${formatLength(inchesToFeet(p.openingLength), units)} long`],
          ['Stringers', `${p.lumber.stringers} x ${formatLength(inchesToFeet(p.lumber.stringerLength), units)}`],
        ])}${p.problems.length ? `<ul class="sh-checks">${p.problems.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}<p class="sh-note">Limits are common residential defaults (riser 7 3/4 in, tread 10 in, width 36 in, headroom 6 ft 8 in): confirm them with the local building department.</p></div></div>`,
      );
  if (hasSite) {
    const st = arch.site,
      t = st.terrain;
    add(
      'Site plan',
      archPlan(
        PLAN_VIEWS.site.show,
        `<div class="sh-cols"><div>${kv([
          ['Survey points', t.points.length],
          ['Elevations', `${t.range.min} to ${t.range.max} ft`],
          ['Contour interval', `${t.site.interval} ft`],
        ])}</div>${
          st.cutFill
            ? `<div>${kv([
                ['Pad elevation', `${t.site.pad.elevation} ft`],
                ['Cut', `${st.cutFill.cutYards} cu yd`],
                ['Fill', `${st.cutFill.fillYards} cu yd`],
                ['Net', `${st.cutFill.netYards > 0 ? 'export' : 'import'} ${Math.abs(st.cutFill.netYards)} cu yd`],
              ])}<p class="sh-note">Without compaction, swell or footing excavation. Drainage rule checked: 5% fall in 10 ft away from the foundation.</p></div>`
            : '<div></div>'
        }</div>`,
      ),
    );
  }
  // property: the plan with the property and setback lines, the calls, area, closure and the setback checks
  if (arch?.lots?.length) {
    const checks = (arch.problems ?? []).filter((t) => /^Property/.test(t));
    add(
      'Property plan',
      archPlan(
        PLAN_VIEWS.site.show,
        arch.lots
          .map(
            (lp) =>
              `<h3>${esc(lp.lot.name)}${lp.polygon ? ` · ${lp.area} sq ft (${lp.acres} acres)` : ''}</h3>` +
              table(
                ['Line', 'Bearing', 'Distance', 'Setback'],
                lp.legs.map((g, i) => [String(i + 1), g.bearing, formatLength(g.distance, units), g.setback ? formatLength(g.setback, units) : '']),
                { right: [2, 3] },
              ) +
              (lp.polygon
                ? `<p class="sh-note">Closure: ${lp.misclosure ? `${lp.misclosure} ft (1 in ${lp.precision})` : 'exact'}. Setbacks from the local zoning code.</p>`
                : ''),
          )
          .join('') +
          (checks.length
            ? `<ul class="sh-checks">${checks.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`
            : '<p class="sh-note">Everything stands inside the setbacks.</p>'),
      ),
    );
  }
  // hardscape: the site plan with the paving, then the combined takeoff and each piece's own quantities
  // earthwork: cut, fill and topsoil by area, the balance and the trucks
  if (arch?.earthwork) {
    const E = arch.earthwork,
      T = E.totals,
      st = E.settings;
    add(
      'Earthwork report',
      table(
        ['Area', 'Area (sq ft)', 'Cut (cu yd)', 'Fill (cu yd)', 'Topsoil (cu yd)'],
        E.rows.map((r) => [r.name, String(r.area), String(r.cutYards), String(r.fillYards), r.topsoilYards ? String(r.topsoilYards) : '']),
        { right: [1, 2, 3, 4] },
      ) +
        `<p class="sh-note">Whole site: cut ${T.cutYards} cu yd, fill ${T.fillYards} cu yd (taking ${T.fillBankYards} cu yd of bank soil at ${st.compaction} compaction). ${T.balance >= 0 ? `About ${T.balance} cu yd to haul away` : `About ${-T.balance} cu yd to bring in`}: ${T.trucks} truck load${T.trucks === 1 ? '' : 's'} of ${st.truck} cu yd${T.balance >= 0 ? ` with the cut swelling ${Math.round((st.swell - 1) * 100)} %` : ''}. Topsoil stripped from the worked areas: ${T.topsoilYards} cu yd (${T.topsoilTrucks} loads) to stockpile and spread back.</p>` +
        (E.notes.length ? '<ul class="sh-checks">' + E.notes.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
        `<p class="sh-note">The areas above overlap the whole site, so only the whole-site row is totalled. Cut and fill in the worked areas are measured after ${st.stripIn} in of topsoil comes off. The topsoil depth, swell, compaction and truck size are starting values: confirm with the soils report and the excavator.</p>`,
    );
  }
  // drainage: the plan with swales, drains and pipes, the pipe table, the runoff before and after, and the checks
  if (arch?.drainage) {
    const D = arch.drainage,
      R = D.runoff,
      msgs = [...(arch.problems ?? []), ...(arch.notes ?? [])].filter((x) => /^Drainage/.test(x));
    add(
      'Drainage plan',
      archPlan(
        PLAN_VIEWS.site.show,
        (D.runs.length
          ? table(
              ['Pipe', 'Size', 'Length', 'Inverts', 'Slope', 'Capacity full', 'Runoff in'],
              D.runs.map((r) => [
                r.run.name,
                `${r.run.size} in`,
                `${r.length} ft`,
                r.startInvert === null ? '' : `${r.startInvert} to ${r.endInvert}`,
                r.slope === null ? '' : `${r.slope} %`,
                r.capacity === null ? '' : `${r.capacity} cfs`,
                `${r.flow} cfs`,
              ]),
              { right: [1, 2, 4, 5, 6] },
            )
          : '') +
          (D.swales.length
            ? table(
                ['Swale or berm', 'Fall', 'Slope'],
                D.swales.map((r) => [r.swale.name, r.fall === null ? '' : `${r.fall} ft`, r.slope === null ? '' : `${r.slope} %`]),
                { right: [1, 2] },
              )
            : '') +
          table(
            ['Surface', 'Area', 'Runoff coefficient'],
            [
              ['Roofs', `${Math.round(R.areas.roof)} sq ft`, '0.95'],
              ['Paving', `${Math.round(R.areas.paving)} sq ft`, '0.9'],
              ['Gravel', `${Math.round(R.areas.gravel)} sq ft`, '0.6'],
              ['Lawn', `${Math.round(R.areas.lawn)} sq ft`, '0.25'],
              ['Planting beds', `${Math.round(R.areas.beds)} sq ft`, '0.3'],
              ['The rest of the site', `${Math.round(R.areas.rest)} sq ft`, '0.25'],
            ],
            { right: [1, 2] },
          ) +
          `<p class="sh-note">At ${R.intensity} in per hour: about ${R.before} cfs before the work and ${R.after} cfs after (rational method, Q = C i A)${R.increase > 0 ? `; one hour of the increase is about ${R.extraCuFt} cu ft` : ''}.</p>` +
          (msgs.length ? '<ul class="sh-checks">' + msgs.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
          '<p class="sh-note">A check of the idea, not a drainage design: pipe slope, cover, Manning n, runoff coefficients and the rainfall are starting values. Confirm with the local code, the local storm data and a civil engineer.</p>',
      ),
    );
  }
  // grading: the site plan with existing (dashed) and proposed contours, slope arrows and spots, the spot table, the earthwork and the checks
  if (arch?.grading) {
    const G = arch.grading,
      msgs = [...(arch.problems ?? []), ...(arch.notes ?? [])].filter((x) => /^Grading/.test(x));
    add(
      'Grading plan',
      archPlan(
        PLAN_VIEWS.site.show,
        (G.spots.length
          ? table(
              ['Spot', 'Proposed', 'Existing', 'Cut or fill'],
              G.spots.map((r) => [
                r.spot.name,
                `${r.proposed.toFixed(2)} ft`,
                r.existing === null ? 'not surveyed' : `${r.existing.toFixed(2)} ft`,
                r.change === null ? '' : r.change >= 0 ? `fill ${r.change} ft` : `cut ${-r.change} ft`,
              ]),
              { right: [1, 2, 3] },
            )
          : '') +
          (G.earthwork
            ? `<p class="sh-note">Between the existing and the proposed ground: cut ${G.earthwork.cutYards} cu yd, fill ${G.earthwork.fillYards} cu yd (${G.earthwork.netYards >= 0 ? 'export' : 'import'} ${Math.abs(G.earthwork.netYards)} cu yd) over ${G.earthwork.area} sq ft, without swell or compaction.</p>`
            : '') +
          (msgs.length ? '<ul class="sh-checks">' + msgs.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
          '<p class="sh-note">Existing contours dashed, proposed solid; spot elevations proposed with the existing in brackets; arrows point downhill with the slope. The 6 in fall in 10 ft round the house follows the common rule (IRC R401.3); the 1 % and 3:1 limits are starting values. Confirm with the local code and a civil engineer.</p>',
      ),
    );
  }
  // outdoor structures: the site plan, then each structure's size and takeoff, and the notes
  if (arch?.structures?.length) {
    const msgs = [...(arch.problems ?? []), ...(arch.notes ?? [])].filter(
      (x) => /^Structures/.test(x) || arch.structures.some((sp) => x.startsWith(sp.structure.name + ':')),
    );
    add(
      'Outdoor structures',
      archPlan(
        PLAN_VIEWS.site.show,
        arch.structures
          .map(
            (sp) =>
              '<h3>' +
              esc(sp.structure.name) +
              ' (' +
              esc(STRUCTURE_TYPES[sp.structure.type].label) +
              ', ' +
              esc(formatLength(sp.structure.width, units)) +
              ' x ' +
              esc(formatLength(sp.structure.depth, units)) +
              ', ' +
              esc(formatLength(sp.structure.height, units)) +
              ' high)</h3>' +
              table(
                ['Item', 'Quantity'],
                sp.rows.map((r) => [r.item, `${r.qty} ${r.unit}`]),
                { right: [1] },
              ),
          )
          .join('') +
          ([...new Set(msgs)].length ? '<ul class="sh-checks">' + [...new Set(msgs)].map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
          '<p class="sh-note">Member sizes, spacings and the permit and span guides are starting values: check with the local code and a builder, and have anything that carries snow or wind loads checked by an engineer.</p>',
      ),
    );
  }
  // landscape lighting: the plan with fixtures and cable runs, the fixture schedule, the transformer and circuit table, energy, checks
  if (arch?.lighting) {
    const L = arch.lighting,
      msgs = [...(arch.problems ?? []), ...(arch.notes ?? [])].filter((x) => /^Lighting/.test(x)),
      fx = (arch.lights ?? []).filter((l) => l.light.type !== 'transformer'),
      groups = new Map();
    for (const l of fx) {
      const k = `${l.light.type}|${l.light.watts}`,
        g = groups.get(k) ?? { type: l.light.type, watts: l.light.watts, n: 0 };
      g.n++;
      groups.set(k, g);
    }
    add(
      'Lighting plan',
      archPlan(
        PLAN_VIEWS.site.show,
        table(
          ['Mark', 'Fixture', 'Watts', 'Qty', 'Total'],
          [...groups.values()].map((g) => [
            LIGHT_TYPES[g.type].letter,
            LIGHT_TYPES[g.type].label,
            `${g.watts} W`,
            String(g.n),
            `${Math.round(g.watts * g.n * 100) / 100} W`,
          ]),
          { right: [2, 3, 4] },
        ) +
          table(
            ['Transformer', 'Circuit', 'Lights', 'Load', 'Cable', 'Tap', 'At the last light'],
            L.transformers.flatMap((T) =>
              T.circuits.map((c) => [
                `${T.transformer.name} (${T.transformer.rating} VA)`,
                String(c.circuit),
                String(c.fixtures),
                `${c.watts} W`,
                `${c.length} ft ${WIRE[c.gauge].label}`,
                c.tap ? `${c.tap} V` : 'none',
                `${c.farVolts} V`,
              ]),
            ),
            { right: [2, 3, 5, 6] },
          ) +
          `<p class="sh-note">${L.watts} W of fixtures; about ${L.kwhYear} kWh a year on the transformers' timers.</p>` +
          (msgs.length ? '<ul class="sh-checks">' + msgs.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
          '<p class="sh-note">Voltage drop is worked with all of a circuit\'s load at its last light. Wire resistances, cable limits, the 10.5 V minimum, the 80 % rule and fixture watts are starting values: check with the fixture and transformer makers.</p>',
      ),
    );
  }
  // electrical: a plan for each level with devices, the legend with counts, the circuits, the outlets by room and the checks
  if (arch?.electrical) {
    const E = arch.electrical,
      msgs = [...(arch.problems ?? []), ...(arch.notes ?? [])].filter((x) => /^Electrical/.test(x)),
      legend =
        '<table class="sh-table sh-legend"><thead><tr><th>Symbol</th><th>What</th><th class="n">Qty</th></tr></thead><tbody>' +
        E.legend
          .map(
            (r) =>
              `<tr><td><svg width="34" height="26" viewBox="-17 -11 34 26">${electricSymbol(r.type, 0, 0)}</svg></td><td>${esc(r.label)}</td><td class="n">${r.count}</td></tr>`,
          )
          .join('') +
        '</tbody></table>';
    electricalLevels(arch, stack).forEach((lv, i) =>
      add(
        lv.title,
        archPlan(
          PLAN_VIEWS.electrical.show,
          i
            ? legend
            : legend +
                table(
                  ['Circuit', 'Outlets', 'Lights and fans', 'Switches', 'Watts', 'GFCI'],
                  E.circuits.map((c) => [String(c.circuit), String(c.outlets), String(c.lights), String(c.switches), `${c.watts} W`, c.gfci ? 'yes' : '']),
                  { right: [1, 2, 3, 4] },
                ) +
                (E.rooms.length
                  ? table(
                      ['Room', 'Outlets', 'Needed', 'Lights'],
                      E.rooms.map((r) => [r.name, String(r.outlets), String(r.need), String(r.lights)]),
                      { right: [1, 2, 3] },
                    )
                  : '') +
                (msgs.length ? '<ul class="sh-checks">' + msgs.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
                '<p class="sh-note">Dashed curves join each switch to what it works. The checks follow the commonly adopted NEC and IRC rules (outlets so no point on a wall is more than 6 ft from one, GFCI in wet rooms and outdoors, a switched light in each room, smoke alarms in bedrooms and on each level, carbon monoxide alarms with an attached garage) as starting values: confirm with the edition your local authority has adopted and an electrician.</p>',
          lv.id,
        ),
      ),
    );
  }
  // energy envelope: the REScheck list with U-factors, UA and the rough UA check, once a climate zone is set
  if (arch?.energy?.settings.zone) {
    const E = arch.energy,
      C = E.check;
    add(
      'Energy envelope',
      table(
        ['Part', 'Area (sq ft)', 'U-factor', 'UA', 'Code U', 'Code UA'],
        E.rows.map((r) => [
          r.description,
          String(r.area),
          r.u === null ? 'enter it' : String(r.u),
          r.ua === null ? '' : String(r.ua),
          r.codeU === null ? '' : String(r.codeU),
          r.codeUa === null ? '' : String(r.codeUa),
        ]),
        { right: [1, 2, 3, 4, 5] },
      ) +
        `<p class="sh-note">Climate zone ${E.settings.zone}. Conditioned floor ${E.conditionedArea} sq ft; windows are ${E.windowRatio} % of the gross wall.${E.slabEdge ? ` Slab edge ${E.slabEdge} ft.` : ''} ${
          !C
            ? ''
            : C.ok === null
              ? 'Enter every U-factor to finish the UA check.'
              : `Total UA ${C.ua} against ${C.codeUa} for the same house built to the code table: ${C.ok ? `passes by ${C.margin} %` : 'does not pass'} (rough check).`
        }</p>` +
        (E.notes.length ? '<ul class="sh-checks">' + E.notes.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
        '<p class="sh-note">This is the list to type into REScheck, not a REScheck file. The code U-factors are IECC 2021 Table R402.1.2 as starting values to confirm with the edition adopted locally (doors at 0.30). The UA check leaves out REScheck\'s slab, infiltration and equipment adjustments, so REScheck\'s report is the one that counts. Garages are left out as unconditioned.</p>',
    );
  }
  // code check: every rule with its section, what was checked and what was found
  if (arch?.codeCheck && arch.codeCheck.rules.some((r) => r.status !== 'not checked')) {
    const C = arch.codeCheck;
    add(
      'Code check',
      table(
        ['Rule', 'Section', 'Checked', 'Result'],
        C.rules.map((r) => [
          r.title,
          r.ref,
          r.checked ? String(r.checked) : '',
          r.status === 'issues' ? `${r.problems.length} to fix` : r.status === 'ok' ? 'meets the check' : 'nothing to check',
        ]),
        { right: [2] },
      ) +
        C.rules
          .filter((r) => r.problems.length)
          .map(
            (r) =>
              `<h3 class="sh-sub">${esc(r.title)} (${esc(r.ref)})</h3><ul class="sh-checks">${r.problems.map((x) => '<li>' + esc(x) + '</li>').join('')}</ul>`,
          )
          .join('') +
        '<p class="sh-note">Rooms are checked once they have a use set. The sections and values are the commonly adopted IRC ones as starting values: confirm with the edition your local authority has adopted. This is a design aid, not a plan review.</p>',
    );
  }
  // finish schedule: the plan with each room's tile layout, then floor tiles, paint and trim by room, and the paint and trim to buy
  if (arch?.finishes?.rows.length) {
    const F = arch.finishes,
      sw = (c) => (c ? `<span class="sh-swatch" style="background:${c}"></span> ${esc(c)}` : '');
    add(
      'Finish schedule',
      archPlan(
        PLAN_VIEWS.finishes.show,
        '<table class="sh-table"><thead><tr><th>Room</th><th>Floor tile</th><th class="n">Tiles</th><th>Walls</th><th class="n">Gal</th><th>Ceiling</th><th class="n">Gal</th><th class="n">Base (ft)</th><th class="n">Crown (ft)</th></tr></thead><tbody>' +
          F.rows
            .map(
              (r) =>
                `<tr><td>${esc(r.name)}</td><td>${esc(r.tile)}</td><td class="n">${r.tiles ? `${r.tiles.tiles}${r.tiles.boxes ? ` (${r.tiles.boxes} boxes)` : ''}` : ''}</td><td>${sw(r.wallColor)}</td><td class="n">${r.wallGallons || ''}</td><td>${sw(r.ceilingColor)}</td><td class="n">${r.ceilingGallons || ''}</td><td class="n">${r.baseFeet || ''}</td><td class="n">${r.crownFeet || ''}</td></tr>`,
            )
            .join('') +
          '</tbody></table>' +
          (F.paint.length
            ? table(
                ['Paint', 'Gallons', 'Buy'],
                F.paint.map((p) => [p.color, String(p.gallons), `${p.buy} gal`]),
                { right: [1, 2] },
              )
            : '') +
          (F.trim.length
            ? table(
                ['Trim', 'Feet'],
                F.trim.map((t) => [t.item, String(t.feet)]),
                { right: [1] },
              )
            : '') +
          '<p class="sh-note">Tiles are laid from the middle of each room; the count is full and cut tiles plus waste (10 % straight and running bond, 15 % diagonal, 20 % herringbone). Paint is the wall area less doors and windows, at 350 sq ft a gallon for each coat. Baseboard stops at doors. The waste, coverage and coats are starting values: confirm with the tile setter and the paint maker.</p>',
      ),
    );
  }
  // ceiling plan: a reflected ceiling plan for each level with special ceilings or soffits, and the ceiling schedule
  if (arch?.ceilings) {
    const C = arch.ceilings,
      msgs = (arch.problems ?? []).filter((x) => /^Ceiling|^Soffit/.test(x));
    ceilingLevels(arch, stack).forEach((lv, i) =>
      add(
        lv.title,
        archPlan(
          PLAN_VIEWS.ceiling.show,
          i
            ? ''
            : table(
                ['Room', 'Ceiling'],
                C.rooms.map((r) => [r.name, r.label]),
              ) +
                ((arch.soffits ?? []).length
                  ? table(
                      ['Soffit', 'Underside', 'Area'],
                      arch.soffits.map((s) => [s.soffit.name, `${s.soffit.bottom} ft`, `${s.area} sq ft`]),
                      { right: [1, 2] },
                    )
                  : '') +
                (msgs.length ? '<ul class="sh-checks">' + msgs.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
                '<p class="sh-note">A reflected ceiling plan: drawn as if looking up. Trays show their raised middle dashed, coffers their beams, vaults their ridge. The 6 ft 4 in lowest soffit is the commonly adopted IRC value as a starting value to confirm.</p>',
          lv.id,
        ),
      ),
    );
  }
  // load path: a plan for each level with the bearing walls, the gaps and the posts; then what each sits on and the checks
  if (arch?.loadPath) {
    const LP = arch.loadPath,
      msgs = [...(arch.problems ?? []), ...(arch.notes ?? [])].filter((x) => /^Load path/.test(x)),
      nameOf = (id) => stack.find((l) => l.id === id)?.name ?? '';
    loadLevels(stack).forEach((lv, i) =>
      add(
        lv.title,
        archPlan(
          PLAN_VIEWS.loads.show,
          i
            ? ''
            : table(
                ['Carries load', 'Level', 'Sits on'],
                LP.rows.map((r) => [r.kind === 'post' ? r.name : r.name.replace(/ on .*$/, ''), nameOf(r.levelId), r.on]),
              ) +
                (msgs.length ? '<ul class="sh-checks">' + msgs.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
                '<p class="sh-note">Heavy bands are bearing walls: the outside walls, the walls marked bearing and the walls that carry one from above. Red dashes are lengths with nothing under them. This shows where loads go; it does not size the beams, headers, posts or footings: have them sized by the span tables or an engineer.</p>',
          lv.id,
        ),
      ),
    );
  }
  // HVAC: a plan for each level with units or ducts, the schedule, the room airflows, the ducts and the checks
  if (arch?.mechanical) {
    const M = arch.mechanical,
      msgs = [...(arch.problems ?? []), ...(arch.notes ?? [])].filter((x) => /^HVAC/.test(x));
    hvacLevels(arch, stack).forEach((lv, i) =>
      add(
        lv.title,
        archPlan(
          PLAN_VIEWS.hvac.show,
          i
            ? ''
            : table(
                ['Mark', 'What', 'Qty'],
                M.schedule.map((r) => [r.letter, r.label, String(r.count)]),
                { right: [2] },
              ) +
                (M.rooms.length
                  ? table(
                      ['Room', 'Area', 'Target', 'Registers', 'Supplied'],
                      M.rooms.map((r) => [r.name, `${r.area} sq ft`, `${r.target} CFM`, String(r.registers), `${r.cfm} CFM`]),
                      { right: [1, 2, 3, 4] },
                    )
                  : '') +
                table(
                  ['Duct', 'Size', 'Length', 'Outlets', 'Airflow', 'Velocity', 'Size for the limit'],
                  M.ducts.map((d) => [
                    d.name,
                    `${d.size} in`,
                    `${d.length} ft`,
                    String(d.outlets),
                    `${d.cfm} CFM`,
                    `${d.velocity} fpm`,
                    d.want ? `${d.want} in` : '',
                  ]),
                  { right: [2, 3, 4, 5] },
                ) +
                table(
                  ['Duct', 'Size', 'Material', 'Length'],
                  M.takeoff.map((t) => [t.kind, `${t.size} in round`, t.material, `${t.feet} ft`]),
                  { right: [3] },
                ) +
                `<p class="sh-note">${M.totals.cfm} CFM of supply: about ${M.totals.tonsNeeded} tons at 400 CFM a ton${M.totals.tonsHave ? `; the equipment placed is ${M.totals.tonsHave} tons` : ''}.</p>` +
                (msgs.length ? '<ul class="sh-checks">' + msgs.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
                '<p class="sh-note">This is not a Manual J load or a Manual D duct design. Room targets of 1 CFM a sq ft, 400 CFM a ton and the velocity limits (supply trunk 900 fpm, branch and return 700) are starting values: confirm with a load calculation and an HVAC designer.</p>',
          lv.id,
        ),
      ),
    );
  }
  // plumbing: a plan for each level with fixtures or runs, the fixture schedule, the runs with their loads, the pipe takeoff and the checks
  if (arch?.plumbing) {
    const P = arch.plumbing,
      msgs = [...(arch.problems ?? []), ...(arch.notes ?? [])].filter((x) => /^Plumbing/.test(x));
    plumbingLevels(arch, stack).forEach((lv, i) =>
      add(
        lv.title,
        archPlan(
          PLAN_VIEWS.plumbing.show,
          i
            ? ''
            : table(
                ['Mark', 'Fixture', 'Qty', 'DFU each', 'WSFU each', 'Trap'],
                P.schedule.map((r) => [r.letter, r.label, String(r.count), String(r.dfu), String(r.wsfu), r.trap ? `${PIPE_LABEL(r.trap)} in` : '']),
                { right: [2, 3, 4] },
              ) +
                table(
                  ['Run', 'Size', 'Length', 'Fixtures', 'Load', 'Fall'],
                  P.runs.map((r) => [
                    r.name,
                    `${PIPE_LABEL(r.size)} in`,
                    `${r.length} ft`,
                    String(r.fixtures),
                    r.kind === 'drain' ? `${r.dfu} DFU` : r.kind === 'vent' ? '' : `${r.wsfu} WSFU`,
                    r.kind === 'drain' ? `${r.drop} in` : '',
                  ]),
                  { right: [2, 3, 5] },
                ) +
                table(
                  ['Pipe', 'Size', 'Material', 'Length'],
                  P.takeoff.map((t) => [t.kind, `${PIPE_LABEL(t.size)} in`, t.material, `${t.feet} ft`]),
                  { right: [3] },
                ) +
                `<p class="sh-note">${P.totals.fixtures} fixtures: ${P.totals.dfu} DFU, ${P.totals.wsfu} WSFU.</p>` +
                (msgs.length ? '<ul class="sh-checks">' + msgs.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
                '<p class="sh-note">A run serves the fixtures within 3 ft of it. Fixture units, trap sizes, the drain and supply tables, slopes and vent distances are the commonly adopted IPC values as starting values: confirm with the code your local authority has adopted (IPC or UPC) and a plumber. Supply sizing is a rough check, not a pressure-loss design.</p>',
          lv.id,
        ),
      ),
    );
  }
  // irrigation: the plan with heads, throws and pipes, the zone schedule, the head and pipe takeoff, the checks
  if (arch?.irrigation) {
    const I = arch.irrigation,
      msgs = [...(arch.problems ?? []), ...(arch.notes ?? [])].filter((x) => /^Irrigation/.test(x)),
      byType = new Map(),
      bySize = new Map();
    for (const hp of arch.sprinklers) byType.set(HEAD_TYPES[hp.head.type].label, (byType.get(HEAD_TYPES[hp.head.type].label) ?? 0) + 1);
    for (const pp of arch.irrPipes) {
      const k = `${PIPE_SIZES[pp.pipe.size].label} ${PIPE_MATERIALS[pp.pipe.material].label}`;
      bySize.set(k, Math.round(((bySize.get(k) ?? 0) + pp.length) * 100) / 100);
    }
    add(
      'Irrigation plan',
      archPlan(
        PLAN_VIEWS.site.show,
        table(
          ['Zone', 'Heads', 'Flow', 'At the heads', 'Peak week', 'Minutes a week', 'Gallons a week'],
          I.zones.map((z) => [
            z.name,
            `${z.heads} ${z.types.map((t) => HEAD_TYPES[t].label.toLowerCase()).join(', ')}`,
            `${z.gpm} gpm`,
            `${z.pressureLeft} psi (needs ${z.needPsi})`,
            `${z.depth} in`,
            String(z.minutesPerWeek ?? ''),
            String(z.gallonsPerWeek ?? ''),
          ]),
          { right: [2, 3, 4, 5, 6] },
        ) +
          table(['Item', 'Quantity'], [...[...byType].map(([k, n]) => [`${k} heads`, String(n)]), ...[...bySize].map(([k, l]) => [`${k} pipe`, `${l} ft`])], {
            right: [1],
          }) +
          `<p class="sh-note">Supply: ${I.system.staticPsi} psi static, ${I.system.supplyGpm} gpm, ${I.system.meterLossPsi} psi through the meter and backflow; peak ET ${I.system.et} in a week. About ${I.gallonsPerWeek.toLocaleString('en-US')} gallons in a peak week.</p>` +
          (msgs.length ? '<ul class="sh-checks">' + msgs.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
          '<p class="sh-note">Head flows are estimated from typical precipitation rates unless a nozzle chart figure is entered. Pressures, efficiencies, plant factors and the 5 ft/s velocity limit are starting values: confirm with the maker\'s charts, a pressure reading and local ET data.</p>',
      ),
    );
  }
  // water features: the site plan, a schedule with volume, pump and liner, and the barrier checks
  if (arch?.water?.length) {
    const msgs = [...(arch.problems ?? []), ...(arch.notes ?? [])].filter((x) => /^Water/.test(x));
    add(
      'Pools and water features',
      archPlan(
        PLAN_VIEWS.site.show,
        table(
          ['Feature', 'Surface', 'Depth', 'Volume', 'Pump', 'Liner or coping'],
          arch.water.map((wp) => [
            wp.water.name,
            `${wp.area} sq ft`,
            wp.water.shallow === wp.water.deep
              ? formatLength(wp.water.deep, units)
              : `${formatLength(wp.water.shallow, units)} to ${formatLength(wp.water.deep, units)}`,
            `${wp.gallons.toLocaleString('en-US')} gal`,
            `${wp.pumpGpm} gpm`,
            wp.liner ? `liner ${wp.liner.w} x ${wp.liner.l} ft` : wp.water.coping ? `${wp.perimeter} ft coping` : '',
          ]),
          { right: [1, 3, 4] },
        ) +
          (msgs.length ? '<ul class="sh-checks">' + msgs.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
          '<p class="sh-note">Pools and spas need a barrier at least 48 in high with self-closing, self-latching gates (IRC Appendix AG / ISPSC as commonly adopted); confirm the local code. Turnover times and liner sizes are starting values.</p>',
      ),
    );
  }
  // fences and landscape walls: the site plan, then each run's elevation along the ground and its takeoff
  if (arch?.fences?.length) {
    const notes = (arch.notes ?? []).filter((x) => /^Fences/.test(x)),
      probs = (arch.problems ?? []).filter((x) => arch.fences.some((fp) => x.startsWith(fp.fence.name + ':')));
    add(
      'Fences and walls',
      archPlan(
        PLAN_VIEWS.site.show,
        arch.fences
          .map(
            (fp) =>
              '<h3>' +
              esc(fp.fence.name) +
              ' (' +
              esc(FENCE_STYLES[fp.fence.style].label) +
              ', ' +
              esc(formatLength(fp.fence.height, units)) +
              ' high, ' +
              esc(formatLength(fp.length, units)) +
              ' long)</h3>' +
              fenceProfileSvg(fp) +
              table(
                ['Item', 'Quantity'],
                fp.rows.map((r) => [r.item, r.unit === '$' ? '$' + r.qty.toFixed(2) : `${r.qty} ${r.unit}`]),
                { right: [1] },
              ),
          )
          .join('') +
          ([...probs, ...notes].length ? '<ul class="sh-checks">' + [...probs, ...notes].map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
          '<p class="sh-note">Elevations show the ground and the top at each post; heights are exaggerated on long runs. Post spacing and depth, material amounts and height guides are starting values; check the local code for limits and permits.</p>',
      ),
    );
  }
  if (arch?.hardscape?.length) {
    const t = hardscapeTakeoff(arch.hardscape),
      notes = (arch.notes ?? []).filter((x) => /^Hardscape/.test(x)),
      probs = (arch.problems ?? []).filter((x) => arch.hardscape.some((hp) => x.startsWith(hp.hardscape.name + ':')));
    add(
      'Hardscape plan',
      archPlan(
        PLAN_VIEWS.site.show,
        table(
          ['Material', 'Quantity', 'Unit'],
          t.rows.map((r) => [r.item, String(r.qty), r.unit]),
          { right: [1] },
        ) +
          table(
            ['Piece', 'Size', 'Slope along / across', 'Cost'],
            arch.hardscape.map((hp) => [
              hp.hardscape.name,
              hp.form === 'area'
                ? `${hp.area} sq ft, about ${formatLength(hp.width, units)} wide`
                : hp.stones
                  ? `${hp.stones.length} stones along ${formatLength(hp.length, units)}`
                  : formatLength(hp.length, units),
              hp.grade ? `${hp.grade.running} % / ${hp.grade.cross} %` : '',
              hp.cost ? '$' + hp.cost.toFixed(2) : '',
            ]),
            { right: [2, 3] },
          ) +
          (t.cost ? '<p class="sh-note">Hardscape: $' + t.cost.toFixed(2) + '</p>' : '') +
          ([...probs, ...notes].length ? '<ul class="sh-checks">' + [...probs, ...notes].map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
          '<p class="sh-note">Thicknesses, gravel base depths, waste and weights are starting values; confirm them with the installer, the supplier and the local code.</p>',
      ),
    );
  }
  // planting: the plan with the plants at their mature spread, the plant schedule, the total and the planting notes
  if (arch?.plants?.length || arch?.beds?.length) {
    const beds = arch.beds ?? [],
      bedCost = beds.reduce((a, b) => a + b.cost, 0),
      rows = plantSchedule(arch.plants ?? []),
      total = rows.reduce((a, r) => a + r.cost, 0),
      notes = [...(arch.problems ?? []).filter((t) => /grows in zones/.test(t)), ...(arch.notes ?? []).filter((t) => /^Planting/.test(t))];
    add(
      'Planting plan',
      archPlan(
        PLAN_VIEWS.site.show,
        table(
          ['Qty', 'Plant', 'Botanical name', 'Planted', 'Mature (h x w)', 'Spacing', 'Cost'],
          rows.map((r) => [
            String(r.count),
            r.label,
            r.botanical,
            r.planted,
            r.mature,
            r.spacing === null ? '' : formatLength(r.spacing, units),
            r.cost ? '$' + r.cost.toFixed(2) : '',
          ]),
          { right: [0, 5, 6] },
        ) +
          (beds.length
            ? table(
                ['Bed or lawn', 'Area', 'Materials', 'Cost'],
                beds.map((b) => [
                  b.bed.name,
                  `${b.area} sq ft`,
                  b.rows.map((r) => `${r.qty} ${r.unit} ${r.item}`).join('; '),
                  b.cost ? '$' + b.cost.toFixed(2) : '',
                ]),
                { right: [1, 3] },
              )
            : '') +
          (total ? '<p class="sh-note">Plants: $' + total.toFixed(2) + '</p>' : '') +
          (bedCost ? '<p class="sh-note">Beds and lawn: $' + bedCost.toFixed(2) + '</p>' : '') +
          (notes.length ? '<ul class="sh-checks">' + notes.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') +
          '<p class="sh-note">' +
          (arch.growthYears
            ? `Plants are drawn ${arch.growthYears >= 100 ? 'at full size' : `${arch.growthYears} year${arch.growthYears === 1 ? '' : 's'} after planting`} (solid); `
            : 'Plants are drawn as planted (solid); ') +
          'dashed circles show the spread at maturity. Growth is a straight-line estimate from the planted size to the mature size over the typical years to maturity, and mature sizes are typical values: confirm with the nursery.</p>',
      ),
    );
  }
  // playground: the plan with use zones and surfacing, the equipment schedule, the surfacing takeoff and the checks
  if (arch?.play?.length || arch?.surfacing?.length) {
    const play = arch.play ?? [],
      surf = arch.surfacing ?? [],
      checks = (arch.problems ?? []).filter((t) => /^Playground/.test(t)),
      money2 = (v) => (v ? `$${Number(v).toFixed(2)}` : '');
    const equip = play.map((p, i) => [
      `P${i + 1}`,
      p.piece.model || '',
      p.piece.name,
      `${formatLength(p.piece.w, units)} x ${formatLength(p.piece.d, units)}`,
      formatLength(p.fallHeight, units),
      p.piece.age,
      money2(p.piece.price),
    ]);
    const surfRows = surf.map((s) => [
      s.surfacing.name,
      `${s.surfacing.depth} in`,
      `${s.area} sq ft`,
      s.cubicYards ? `${s.cubicYards} cu yd` : '',
      s.edgingFeet ? `${formatLength(s.edgingFeet, units)} ${s.surfacing.edging}` : '',
      s.protects ? formatLength(s.protects, units) : 'not rated',
      money2(s.cost),
    ]);
    const total = play.reduce((a, p) => a + (p.piece.price || 0), 0) + surf.reduce((a, s) => a + (s.cost || 0), 0);
    const checkHtml = checks.length
      ? `<ul class="sh-checks">${checks.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`
      : '<p class="sh-note">No playground problems found.</p>';
    add(
      'Playground plan',
      archPlan(
        PLAN_VIEWS.playground.show,
        table(['Mark', 'Model', 'Equipment', 'Size', 'Fall height', 'Ages', 'Price'], equip, { right: [4, 6] }) +
          (surfRows.length ? table(['Surfacing', 'Depth', 'Area', 'To order', 'Border', 'Protects to', 'Cost'], surfRows, { right: [2, 3, 5, 6] }) : '') +
          (total ? `<p class="sh-note">Equipment and surfacing: $${total.toFixed(2)}</p>` : '') +
          checkHtml +
          '<p class="sh-note">Use zones and surfacing from the CPSC Public Playground Safety Handbook; access from the 2010 ADA Standards. These checks help a design; have a certified playground safety inspector check the built playground.</p>',
      ),
    );
  }
  elevPages.forEach((pair, i) =>
    add(
      `Elevations${elevPages.length > 1 ? ` ${i + 1}` : ''}`,
      pair
        .map(
          ({ run, n }) =>
            `<div class="sh-elev"><h3>${run.island ? esc(run.island.name) : `Wall ${n}`} · ${esc(formatLength(inchesToFeet(run.lengthIn), units))}</h3>${elevationSvg(run, { scale: 3.2, margin: 24 })}</div>`,
        )
        .join(''),
    ),
  );

  if (rows.length)
    rowPages.forEach((chunk, i) =>
      add(
        `Item list${rowPages.length > 1 ? ` ${i + 1}` : ''}`,
        `${table(['Mark', 'Code', 'Item', 'Size', 'Qty', ...(priced ? ['Each', 'Total'] : ['', ''])], chunk, { right: [4, 5, 6] })}${
          i === rowPages.length - 1
            ? `<p class="sh-note">${view.schedule.totalQty} cabinet${view.schedule.totalQty === 1 ? '' : 's'}${priced ? `, ${money(view.schedule.totalCents, cur)}` : ''}. ${priced ? '' : 'This catalog has no prices.'}</p>${totalsHtml}${notesHtml}`
            : ''
        }`,
      ),
    );

  if (sf || tr) {
    const lines = [];
    if (sf) {
      for (const t of sf.tops)
        lines.push([
          `Countertop, ${t.island ?? `${t.kind === 'L' ? 'L-shaped, walls ' : 'wall '}${t.walls.join(' + ')}`}`,
          `${t.areaSqFt.toFixed(1)} sq ft`,
          t.cutouts.length ? `${t.cutouts.length} cutout${t.cutouts.length > 1 ? 's' : ''}` : '',
        ]);
      if (sf.backsplashes.length) lines.push([`Backsplash (${sf.settings.backsplash.style})`, `${sf.totals.backsplashAreaSqFt.toFixed(1)} sq ft`, '']);
    }
    if (tr) {
      const t = tr.totals;
      if (tr.toeKick.boards.length)
        lines.push(['Toe kick', `${inchesToFeet(t.toeKickIn).toFixed(1)} ft`, `${inchesToFeet(t.toeKickOrderIn).toFixed(1)} ft to order`]);
      if (tr.endPanels.length) lines.push([`End panels (${tr.endPanels.length})`, `${t.endPanelAreaSqFt.toFixed(1)} sq ft`, '']);
      if (tr.crown.boards.length)
        lines.push(['Crown molding', `${inchesToFeet(t.crownIn).toFixed(1)} ft`, `${inchesToFeet(t.crownOrderIn).toFixed(1)} ft to order`]);
    }
    add(
      'Countertops and trim',
      `${lines.length ? table(['Item', 'Quantity', 'Note'], lines, { right: [1] }) : '<p class="sh-note">Nothing to list yet.</p>'}<p class="sh-note">Sizes are estimates from the layout; confirm with the fabricator before ordering.</p>`,
    );
  }

  if (cl) {
    const t = cl.totals;
    add(
      'Cut list summary',
      `${table(
        ['Material', 'Sheets', 'Used'],
        [
          ...cl.sheets.map((x) => [x.label, x.sheets, `${x.usedPct}%`]),
          ...(t.boardFeet ? [['Solid wood (with waste)', `${t.boardFeet.toFixed(1)} bd ft`, '']] : []),
          ['Edge banding', `${inchesToFeet(t.bandingIn).toFixed(1)} ft`, ''],
          ...cl.hardware.map((x) => [x.label, x.qty, '']),
          ...cl.fasteners.map((x) => [x.label, x.qty, '']),
          ...(cl.glass ?? []).map((g) => [`Glass ${fmtIn(g.width)} x ${fmtIn(g.height)} in (${g.marks.join(', ')})`, g.qty, '']),
        ],
        { right: [1, 2] },
      )}
      <p class="sh-note">${t.cabinets} shop-built cabinet${t.cabinets === 1 ? '' : 's'}, ${t.parts} parts. Cut sizes include joinery allowances; sheet counts are an upper-bound packing, not a nesting layout.${t.cents ? ` Materials and hardware ${money(t.cents)}.` : ''}</p>`,
    );
    partPages.forEach((chunk, i) =>
      add(
        `Cut list parts${partPages.length > 1 ? ` ${i + 1}` : ''}`,
        table(
          ['Qty', 'Part', 'Length', 'Width', 'Thickness', 'Material', 'Grain', 'Cabinets'],
          chunk.map((r) => [r.qty, r.part, r.length_in, r.width_in, r.thickness_in, r.material, r.grain, r.cabinets]),
          { right: [0] },
        ),
      ),
    );
  }
  labelPages.forEach((twenty, i) =>
    add(
      `Part labels${labelPages.length > 1 ? ` ${i + 1}` : ''}`,
      `<div class="sh-labels">${twenty
        .map(
          (l) =>
            `<div class="sh-label"><b>${esc(l.mark)}</b> <span class="n">${l.n} of ${l.of}</span><br>${esc(l.part)}<br>${esc(l.size)}<br><span class="m">${esc(l.material)}${l.grain ? ` · grain ${esc(l.grain)}` : ''}</span></div>`,
        )
        .join('')}</div><p class="sh-note">Print on plain paper and cut apart, or on full-sheet label stock; not laid out for a particular label brand.</p>`,
    ),
  );

  if (view.warnings.length) add('Checks', `<ul class="sh-checks">${view.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`);

  return pages.map((p, i) => ({
    ...p,
    number: i + 1,
    count: pages.length,
    html: sheetHtml(
      p,
      i + 1,
      pages.length,
      view.quoteSettings?.company ? `${view.quoteSettings.company} \u00b7 ${projectName}` : projectName,
      date,
      paper,
      kFont,
      arch?.revisions?.at(-1) ?? null,
      view.quoteSettings?.logo || '',
    ),
  }));
}

// one page: title, the content, and a title block along the bottom
function sheetHtml(p, n, count, projectName, date, paper, kFont, rev = null, logo = '') {
  return (
    `<section class="sheet" id="sheet-${n}" style="width:${paper.w}in;height:${paper.h}in;--k:${kFont}" data-sheet="${n}" aria-label="Sheet ${n} of ${count}: ${esc(p.title)}"><header><h2>${esc(p.title)}</h2></header><div class="sh-body">${p.html}</div>` +
    `<footer><span>${logo ? `<img class="sh-foot-logo" src="${logo}" alt="">` : ''}${esc(projectName)}</span><span>${esc(p.title)}</span><span>Sheet ${n} of ${count}</span><span>${esc(date)}${rev ? ` \u00b7 Rev ${rev.number}${rev.date ? ` ${esc(rev.date)}` : ''}` : ''}</span></footer></section>`
  );
}
