// @ts-check
// Internal unit: decimal feet (imperial projects) or metres (metric projects).
const N = '(\\d+(?:\\.\\d+)?)';
export function parseLength(input, units = 'imperial') {
  const s = String(input).trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) throw new Error('Empty length');
  if (/^-\s*\d/.test(s)) return -parseLength(s.replace(/^-\s*/, ''), units); // below zero, for a basement floor and the like
  let m;
  if (units === 'metric') {
    if ((m = s.match(new RegExp(`^${N}\\s*mm$`)))) return +m[1] / 1000;
    if ((m = s.match(new RegExp(`^${N}\\s*cm$`)))) return +m[1] / 100;
    if ((m = s.match(new RegExp(`^${N}\\s*m?$`)))) return +m[1];
    throw new Error(`Cannot parse "${input}"`);
  }
  const frac = (a, b) => {
    if (+b === 0) throw new Error('Zero denominator');
    return +a / +b;
  };
  // feet with optional inches: 5'  5'-6"  5' 6 1/2"  5'6"
  if ((m = s.match(new RegExp(`^${N}\\s*(?:'|ft)\\s*-?\\s*(?:(\\d+)\\s+)?(?:(\\d+)\\s*/\\s*(\\d+)|${N})?\\s*(?:"|in)?$`)))) {
    let inch = 0;
    if (m[3] !== undefined) inch = (m[2] ? +m[2] : 0) + frac(m[3], m[4]);
    else if (m[5] !== undefined) inch = +m[5];
    else if (m[2] !== undefined) inch = +m[2];
    return +m[1] + inch / 12;
  }
  // inches only: 66"  3/4"  1 1/2"
  if ((m = s.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)\s*(?:"|in)$/))) return ((m[1] ? +m[1] : 0) + frac(m[2], m[3])) / 12;
  if ((m = s.match(new RegExp(`^${N}\\s*(?:"|in)$`)))) return +m[1] / 12;
  if ((m = s.match(new RegExp(`^${N}$`)))) return +m[1] / 12; // bare number = inches
  throw new Error(`Cannot parse "${input}"`);
}

export function formatLength(value, units = 'imperial', denom = 16) {
  if (value < 0 && Math.round(Math.abs(value) * 12 * denom) > 0) return `-${formatLength(-value, units, denom)}`;
  if (units === 'metric') return `${Math.round(value * 1000)} mm`;
  const totalIn = Math.round(value * 12 * denom) / denom;
  let ft = Math.floor(totalIn / 12 + 1e-9);
  const inch = totalIn - ft * 12;
  let whole = Math.floor(inch + 1e-9);
  let num = Math.round((inch - whole) * denom);
  if (num === denom) {
    whole += 1;
    num = 0;
  }
  if (whole === 12) {
    ft += 1;
    whole = 0;
  }
  let frac = '';
  if (num) {
    let a = num,
      b = denom;
    while (b) [a, b] = [b, a % b];
    frac = ` ${num / a}/${denom / a}`;
  }
  const inStr = whole ? `${whole}${frac}"` : frac ? `${frac.trim()}"` : '';
  if (ft && inStr) return `${ft}'-${inStr}`;
  if (ft) return `${ft}'`;
  return inStr || `0"`;
}
