// What a person can use, and which one the look rests on. Everything usable is registered here with where it is, a
// word ("o que é · o que o aperto faz", lower case) and how generous its volume is; `pick` answers the nearest usable
// thing in the cone of a look (or of a tap's ray on a phone). This module is pure arithmetic: it draws nothing and
// does nothing, the game decides what a press does and the stage draws the outline and the word.
//
//   usable(object, { id, kind, word, verb2?, reach?, radius?, act?, act2? }) -> { set({ word, on }), remove(), entry }
//   scan(list) -> the same entries, rebuilt every frame for things that move or come and go (nodes, people, cards)
//   pick(origin, dir) -> the entry nearest to the look, or null
//
// `object` is where the thing is: an array [x, y, z], a function returning one, or anything with `position` (a
// three.js object, read in world space through `getWorldPosition`).

const DEFAULT_REACH = 3, DEFAULT_RADIUS = 0.6;

function where(object, out) {
  if (typeof object === 'function') return object(out);
  if (Array.isArray(object)) return object;
  if (object?.getWorldPosition) { const v = object.getWorldPosition(out.v ??= { set() { return this; }, x: 0, y: 0, z: 0 }); return [v.x, v.y, v.z]; }
  if (object?.position) return [object.position.x, object.position.y, object.position.z];
  return null;
}

export function createFocus() {
  const fixed = new Map(), scanned = [];
  let seq = 0;
  const scratch = {};

  function usable(object, o = {}) {
    const entry = { object, id: o.id ?? `u${++seq}`, kind: o.kind ?? 'thing', word: o.word ?? '', verb2: o.verb2 ?? null, reach: o.reach ?? DEFAULT_REACH, radius: o.radius ?? DEFAULT_RADIUS, act: o.act ?? null, act2: o.act2 ?? null, on: true, data: o.data ?? null };
    fixed.set(entry.id, entry);
    return {
      entry,
      set({ word, on } = {}) { if (word !== undefined) entry.word = word; if (on !== undefined) entry.on = Boolean(on); },
      remove() { fixed.delete(entry.id); },
    };
  }

  /** Replaces the list of things that are rebuilt every frame; each one is `{ at: [x, y, z], id, kind, word, ... }`. */
  function scan(list) {
    scanned.length = 0;
    for (const e of list) scanned.push({ reach: DEFAULT_REACH, radius: DEFAULT_RADIUS, on: true, ...e, object: e.at });
  }

  /**
   * The nearest usable thing in the cone of the look: within `reach` of the eye, and its volume (a sphere of
   * `radius`, widened a little with the distance so far things stay easy to hit) touched by the ray. Of several, the
   * one the ray passes closest to (in units of its own radius) wins, a nearer one breaking a tie.
   */
  function pick(origin, dir, { only, grow = 1 } = {}) {
    const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1, d = [dir[0] / dl, dir[1] / dl, dir[2] / dl];
    let best = null, bs = Infinity;
    const test = (e) => {
      if (!e.on || (only && !only(e))) return;
      const p = where(e.object, scratch); if (!p) return;
      const vx = p[0] - origin[0], vy = p[1] - origin[1], vz = p[2] - origin[2];
      const t = vx * d[0] + vy * d[1] + vz * d[2], dist = Math.hypot(vx, vy, vz);
      if (dist > e.reach) return;
      // Right on top of the eye the ray's direction means little: anything that close is in reach.
      const off = Math.hypot(vx - d[0] * t, vy - d[1] * t, vz - d[2] * t), r = (e.radius + Math.max(0, t) * 0.1) * grow;
      if (t < -e.radius * grow || off > r) return;
      const score = off / r + dist * 0.04;
      if (score < bs) { bs = score; best = { ...e, at: p, dist, off }; }
    };
    for (const e of fixed.values()) test(e);
    for (const e of scanned) test(e);
    return best;
  }

  const entries = () => [...fixed.values(), ...scanned];
  return { usable, scan, pick, entries, get size() { return fixed.size + scanned.length; } };
}
