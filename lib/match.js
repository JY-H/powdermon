// Matches a resort's trail names to the names on OpenStreetMap.

const POSITION = /^(upper|lower|middle|mid|top|bottom)$/;

const words = (name) => name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’‘`.]/g, '')
  .replace(/&/g, ' and ').replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
  .map((w) => (w === 'mid' ? 'middle' : w.length > 3 ? w.replace(/s$/, '') : w))
  .filter((w) => w && !/^(the|trail|run|ski)$/.test(w));

// Spaces are dropped so that "Whiteway" and "White Way" agree.
const baseKey = (name) => words(name).filter((w) => !POSITION.test(w)).join('') || name.toLowerCase();
const exactKey = (name) => `${words(name).filter((w) => POSITION.test(w)).sort().join(' ')}|${baseKey(name)}`;
const hasPosition = (name) => words(name).some((w) => POSITION.test(w));

const combine = (list) => {
  const kinds = new Set(list);
  if (kinds.size === 1) return list[0];
  return kinds.has('open') ? 'partly open' : 'closed';
};

/**
 * Returns the status for each map name, the map names for each of the resort's
 * trails, and the trails that aren't on the map. "Upper X" falls back to "X" (and the reverse), because the two
 * sources split trails differently; it never falls back to a different "Lower X".
 */
export function matchTrails(mapNames, trails) {
  const exact = new Map();
  const base = new Map();
  for (const t of trails) {
    const e = exactKey(t.name);
    exact.set(e, [...(exact.get(e) ?? []), t]);
    const b = baseKey(t.name);
    base.set(b, [...(base.get(b) ?? []), t]);
  }
  const statuses = {};
  const onMap = {}; // resort's trail name -> map names
  for (const name of new Set(mapNames.filter(Boolean))) {
    let found = exact.get(exactKey(name));
    if (!found) {
      const family = base.get(baseKey(name)) ?? [];
      found = hasPosition(name) ? family.filter((t) => !hasPosition(t.name)) : family;
    }
    if (!found.length) continue;
    statuses[name] = combine(found.map((t) => t.status));
    for (const t of found) (onMap[t.name] ??= []).push(name);
  }
  return { statuses, onMap, unmapped: trails.filter((t) => !onMap[t.name]) };
}
