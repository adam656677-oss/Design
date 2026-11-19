// @ts-check
// Does the appliance you plan to install fit the cut-out of its cabinet? The Spec Book prints a minimum and maximum width and height for some
// oven and microwave cabinets (item.appliance.cutOut, keyed by cabinet width, or by "widthxheight"); the size of the appliance is typed by the user
// (item.applianceSize, inches). Cabinets with no printed table are not checked.
import { fmtIn } from './elevation.js';

export function cutOutRange(item) {
  const t = item.appliance?.cutOut;
  if (!t) return null;
  const w = Number(item.width),
    h = Number((item.top - item.bottom).toFixed(4));
  return t[String(w)] ?? t[`${w}x${h}`] ?? null;
}

export function applianceProblems(runs) {
  const out = [];
  runs.forEach((run, n) => {
    for (const it of run.items) {
      const size = it.applianceSize,
        r = size && cutOutRange(it);
      if (!r) continue;
      const bad = [];
      if (size.width < r.minWidth || size.width > r.maxWidth) bad.push(`width ${fmtIn(size.width)} is outside ${fmtIn(r.minWidth)} to ${fmtIn(r.maxWidth)}`);
      if (size.height < r.minHeight || size.height > r.maxHeight)
        bad.push(`height ${fmtIn(size.height)} is outside ${fmtIn(r.minHeight)} to ${fmtIn(r.maxHeight)}`);
      if (bad.length) out.push(`${it.code ?? it.sku} (wall ${n + 1}): the appliance does not fit the cut-out, ${bad.join(' and ')}`);
    }
  });
  return out;
}
