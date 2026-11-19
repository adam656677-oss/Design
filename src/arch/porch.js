// @ts-check
// A roof over a porch: a lean-to (shed) roof, or a hip or gable roof, over a deck's rectangle, with columns along its open side. The shed roof slopes away from the house and meets the wall just under the
// main roof's eaves, so its pitch is limited by the porch's depth and the height of the wall: the porch ceiling (the top of the columns) must stay at least 7 ft. This works out the pitch and the column
// height, and what to say if they cannot both be met. The roof is an ordinary roof item (src/arch/roof.js) and the columns belong to the deck (src/arch/decks.js). Pure; plan feet.
const SIDE_EDGE = { south: 0, east: 1, north: 2, west: 3 }; // edge index of the rectangle [(x0,y0) (x1,y0) (x1,y1) (x0,y1)]: the south edge is edge 0
export const PORCH = { minCeiling: 7, minPitch: 2, attachBelowTop: 0.25 };

// deck: a normalised deck (rect, ledger); wallHeight: feet from the floor to the top of the wall the porch roof meets
export function porchRoofSpec(deck, wallHeight, { type = 'shed', pitch = 3, overhang = 12, rake = 6 } = {}) {
  const r = deck.rect,
    notes = [],
    problems = [];
  if (!r) return { ok: false, problems: ['The deck has no rectangle'], notes };
  const W = r.x1 - r.x0,
    D = r.y1 - r.y0,
    polygon = [
      { x: r.x0, y: r.y0 },
      { x: r.x1, y: r.y0 },
      { x: r.x1, y: r.y1 },
      { x: r.x0, y: r.y1 },
    ];
  const attached = deck.ledger !== 'none' && SIDE_EDGE[deck.ledger] !== undefined,
    depth = attached ? (deck.ledger === 'south' || deck.ledger === 'north' ? D : W) : Math.min(W, D);
  const attach = wallHeight - PORCH.attachBelowTop,
    run = depth + rake / 12;
  let p = Number(pitch),
    top; // the rake overhang also runs up the slope at the wall, so the roof meets the wall's top at depth + rake

  if (type === 'shed' && attached) {
    top = attach - (p / 12) * run; // the roof at the column line; it rises toward the wall
    while (top < PORCH.minCeiling - 1e-9 && p > PORCH.minPitch) {
      p = Math.max(PORCH.minPitch, p - 0.5);
      top = attach - (p / 12) * run;
    }
    if (p < Number(pitch))
      notes.push(
        `The pitch was lowered from ${pitch}:12 to ${p}:12 so the porch ceiling stays at ${Math.round(top * 100) / 100} ft under a roof that meets the wall at ${Math.round(attach * 100) / 100} ft`,
      );
    if (top < PORCH.minCeiling - 1e-9)
      problems.push(
        `A ${depth} ft deep lean-to under a wall ${wallHeight} ft high leaves a porch ceiling of ${Math.round(top * 100) / 100} ft at ${p}:12, under the 7 ft usual minimum: make the porch shallower, raise the wall, or use a hip or gable roof`,
      );
  } else {
    top = Math.min(wallHeight - 1, 8.5);
    notes.push(`The porch ceiling is ${top} ft. Fit this roof to the house yourself: it is drawn as its own roof.`);
  }
  const low = attached ? (SIDE_EDGE[deck.ledger] + 2) % 4 : 0;
  return {
    ok: problems.length === 0,
    problems,
    notes,
    polygon,
    shedLow: low,
    pitch: p,
    columnTop: Math.round(top * 1000) / 1000,
    depth: Math.round(depth * 1000) / 1000,
    overhang,
    rake,
    type,
  };
}
