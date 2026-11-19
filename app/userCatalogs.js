// Catalogs the user brings in (a catalog JSON file, see src/catalog/catalog.js for the format): checked, then kept in the browser so they show up in the
// catalog list next time. Pure over a storage object (localStorage), so it can be tested without a browser.
import { validateCatalog } from '../src/catalog/catalog.js';

const KEY = 'designapp.catalogs.v1',
  MAX_COUNT = 8,
  MAX_CHARS = 2_000_000;
const slug = (s) =>
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
const read = (storage) => {
  try {
    const v = JSON.parse(storage.getItem(KEY));
    return Array.isArray(v) ? v.filter((e) => e && typeof e.id === 'string' && typeof e.text === 'string') : [];
  } catch {
    return [];
  }
};

// The problems with a catalog file's text, as a list of sentences; empty if it is a valid catalog.
export function catalogProblems(text) {
  let cat;
  try {
    cat = JSON.parse(text);
  } catch (e) {
    return [`The file is not valid JSON: ${e.message}`];
  }
  return validateCatalog(cat);
}

export const listUserCatalogs = (storage) => read(storage).map((e) => ({ id: e.id, label: e.label, chars: e.text.length }));
export const readUserCatalog = (storage, id) => read(storage).find((e) => e.id === id)?.text ?? null;

// Checks the text and keeps it; a catalog with the same vendor, collection and revision is replaced. Throws an Error whose `problems` lists what is wrong.
export function addUserCatalog(storage, text) {
  if (typeof text !== 'string' || text.length > MAX_CHARS)
    throw Object.assign(new Error('The catalog file is too large (2 MB at most)'), { problems: ['The catalog file is too large (2 MB at most)'] });
  const problems = catalogProblems(text);
  if (problems.length)
    throw Object.assign(new Error(`The file is not a valid catalog (${problems.length} problem${problems.length > 1 ? 's' : ''})`), { problems });
  const cat = JSON.parse(text),
    id = `user-${slug(cat.vendor.id)}-${slug(cat.collection)}-${slug(cat.revision)}`,
    label = `${cat.vendor.name} · ${cat.collection} · ${cat.revision}`;
  const all = read(storage).filter((e) => e.id !== id);
  if (all.length >= MAX_COUNT) throw Object.assign(new Error(`At most ${MAX_COUNT} imported catalogs are kept; remove one first`), { problems: [] });
  storage.setItem(KEY, JSON.stringify([...all, { id, label, text }]));
  return { id, label };
}

export function removeUserCatalog(storage, id) {
  storage.setItem(KEY, JSON.stringify(read(storage).filter((e) => e.id !== id)));
}
