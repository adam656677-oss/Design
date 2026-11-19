// Installation rules the Spec Book prints for a few cabinets, kept in the catalog as `install` on the product and copied onto the placed cabinet:
//   install.support 'between': must stand between two cabinets, or a cabinet and a wall (wall hoods; otherwise they need extra support: anchored to the ceiling or wall)
//   install.notAtCeiling: may not stand directly against the ceiling (wall top hinge and wall refrigerator top hinge cabinets: the door lifts up)
// A cabinet or wall counts at an end if it touches that end and overlaps the cabinet in height. These are the book's rules, not a building code.
import { crossRunObstacles } from './crossrun.js';

const TOL = 0.1;
const overlaps = (a0, a1, b0, b1) => a0 < b1 - 1e-9 && b0 < a1 - 1e-9;

export function installProblems(runs, { ceilings } = {}) {
  const out = [];
  runs.forEach((run, n) => {
    const link = run.link ?? {},
      wallAt = { start: link.startWall !== undefined && link.startKind !== 'outside', end: link.endWall !== undefined && link.endKind !== 'outside' };
    const boxes = run.items.some((i) => i.install?.support) ? crossRunObstacles(run, runs) : [];
    for (const it of run.items) {
      const inst = it.install;
      if (!inst) continue;
      const name = `${it.code ?? it.sku} (wall ${n + 1})`;
      if (inst.support === 'between') {
        const covered = (c) =>
          (Math.abs(c) < TOL && wallAt.start) ||
          (Math.abs(c - run.lengthIn) < TOL && wallAt.end) ||
          run.items.some((y) => y !== it && overlaps(y.bottom, y.top, it.bottom, it.top) && (Math.abs(y.u + y.width - c) < TOL || Math.abs(y.u - c) < TOL)) ||
          boxes.some((b) => overlaps(b.bottom, b.top, it.bottom, it.top) && (Math.abs(b.u0 - c) < TOL || Math.abs(b.u1 - c) < TOL));
        const open = [covered(it.u) ? null : 'left', covered(it.u + it.width) ? null : 'right'].filter(Boolean);
        if (open.length)
          out.push(
            `${name}: must stand between two cabinets, or a cabinet and a wall; its ${open.join(' and ')} end is open, so it needs extra support (anchor it to the ceiling or wall)`,
          );
      }
      const ceiling = ceilings?.get(run.id);
      if (inst.notAtCeiling && ceiling !== undefined && it.top >= ceiling - 1e-6)
        out.push(`${name}: cannot be installed directly against the ceiling (its top is at ${it.top} in and the wall is ${ceiling} in high)`);
    }
  });
  return out;
}
