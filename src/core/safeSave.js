// Saving that survives a crash or a full disk. Two helpers, both pure over an injected store so they can be tested without a browser or Electron:
//  - writeSafe / readSafe: for the browser's autosave (any object with getItem / setItem / removeItem, such as localStorage). Each save is wrapped
//    with its length and a checksum, written to a side slot, checked by reading it back, and only then made current; the previous good copy is kept.
//    Reading takes the newest copy that checks out, so a save cut off half way, or a damaged one, falls back to the last good state.
//  - writeFileSafe / readFileSafe: for files on disk (the Electron shell): write to a temporary file, flush it, keep the old file as .bak, rename the
//    new one into place. A rename is all or nothing, so the file is always either the old project or the new one.
// Also a small recent-files list. The checksum is FNV-1a: it catches truncation and damage, it is not a security feature.
const fnv = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
};

export const encodeSave = (text, now = Date.now()) => JSON.stringify({ designSave: 1, savedAt: now, length: text.length, check: fnv(text), body: text });

// { ok: true, text, savedAt } or { ok: false, reason }. Text without the wrapper (written by an earlier version) is passed through as is, for the caller to validate.
export function decodeSave(raw) {
  if (typeof raw !== 'string' || !raw) return { ok: false, reason: 'empty' };
  let env;
  try {
    env = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'not readable (cut off or damaged)' };
  }
  if (!env || typeof env !== 'object' || env.designSave === undefined) return { ok: true, text: raw, savedAt: null, legacy: true };
  if (env.designSave !== 1) return { ok: false, reason: `saved by a newer version (${env.designSave})` };
  if (typeof env.body !== 'string' || env.body.length !== env.length || fnv(env.body) !== env.check)
    return { ok: false, reason: 'the checksum does not match' };
  return { ok: true, text: env.body, savedAt: env.savedAt, legacy: false };
}

// storage: getItem / setItem / removeItem. Throws if the new copy cannot be written or read back; the previous copy is then still in place.
export function writeSafe(storage, key, text, now = Date.now()) {
  const env = encodeSave(text, now);
  storage.setItem(`${key}.next`, env);
  if (!decodeSave(storage.getItem(`${key}.next`)).ok) {
    storage.removeItem(`${key}.next`);
    throw new Error('The saved copy could not be read back');
  }
  const cur = storage.getItem(key);
  if (cur != null) storage.setItem(`${key}.prev`, cur);
  storage.setItem(key, env);
  storage.removeItem(`${key}.next`);
}

// The newest copy that checks out (and that `validate(text)` accepts), or null. source: 'current' | 'next' | 'previous'; recovered is true when it is not the current one.
export function readSafe(storage, key, { validate = () => true } = {}) {
  for (const [slot, source] of [
    [`${key}.next`, 'next'],
    [key, 'current'],
    [`${key}.prev`, 'previous'],
  ]) {
    let raw;
    try {
      raw = storage.getItem(slot);
    } catch {
      continue;
    }
    const d = decodeSave(raw);
    if (!d.ok) continue;
    let good = false;
    try {
      good = !!validate(d.text);
    } catch {
      good = false;
    }
    if (good) return { text: d.text, savedAt: d.savedAt, source, recovered: source !== 'current' && !(source === 'next' && raw == null) };
  }
  return null;
}

// fs: { writeFile, rename, copyFile, readFile, rm, access? } promise versions (node:fs/promises). `open` and `sync` are used if given for a flush before the rename.
export async function writeFileSafe(fs, path, text) {
  const tmp = `${path}.tmp`;
  await fs.writeFile(tmp, text, 'utf8');
  if (fs.flush) await fs.flush(tmp);
  let hadOld = true;
  try {
    await fs.copyFile(path, `${path}.bak`);
  } catch (e) {
    if (e?.code !== 'ENOENT') throw e;
    hadOld = false;
  }
  await fs.rename(tmp, path);
  return { path, backedUp: hadOld };
}
export async function readFileSafe(fs, path, { validate = () => true } = {}) {
  for (const [p, source] of [
    [path, 'file'],
    [`${path}.bak`, 'backup'],
  ]) {
    let text;
    try {
      text = await fs.readFile(p, 'utf8');
    } catch {
      continue;
    }
    let good = false;
    try {
      good = !!validate(text);
    } catch {
      good = false;
    }
    if (good) return { text, source, recovered: source !== 'file' };
  }
  return null;
}

// Recent files, newest first, one line per path, at most `max`.
export const rememberRecent = (list, entry, max = 10) => [{ ...entry, at: entry.at ?? Date.now() }, ...list.filter((e) => e.path !== entry.path)].slice(0, max);
export const forgetRecent = (list, path) => list.filter((e) => e.path !== path);
