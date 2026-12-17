// The events of the liminal parts: one file per part (data/liminar/eventos-<parte>.json, an array in the format of data/events.json), so that parts built in
// parallel never edit the same JSON. game.js `loadData` joins them to `data.events` before `createEvents` reads it (systems/events.js:22); kit.js is untouched.
export const EVENT_FILES = ['substituto', 'promotores', 'voz', 'posto', 'corredor', 'loja', 'casa'];
/** Joins `base` (data/events.json) and the parts' arrays, in order. A repeated id throws (the test) unless `onDup` is given (the game: it logs and keeps the first). */
export function mergeEvents(base, parts, onDup = null) {
  const out = [...base], seen = new Set(base.map((e) => e.id));
  for (const [name, list] of Object.entries(parts)) {
    if (!Array.isArray(list)) throw new Error(`eventos-${name}: not an array`);
    for (const e of list) {
      if (!e || typeof e.id !== 'string') throw new Error(`eventos-${name}: a record without id`);
      if (seen.has(e.id)) { if (onDup) { onDup(e.id, name); continue; } throw new Error(`duplicate event id "${e.id}" (eventos-${name})`); }
      seen.add(e.id); out.push(e);
    }
  }
  return out;
}
