// The airship: the ship fitted with a balloon envelope, so it lifts off the water and its base travels with it
// (the person, 2026-12-04: "o navio também pode se tornar um dirigível, onde se torna uma base móvel"; 2026-12-07:
// "já implementar a função e dirigível"). Pure and deterministic, like everything in src/world. rules.js calls the
// three hooks below (`init`, `upgrade`, `OPS`); the rest of this module's exports are read by the page.
//
// What the rules hold is only *whether* the ship is fitted and aloft and *how high* (so the other end, and a page
// that loads mid-flight, see the ship in the air; the sea, the wind and the sailing are untouched). The flying itself
// is the page's, as the pack's flight is: it lifts the ship, drifts it and sets it down. Nothing here touches the
// sea, the hull, the hold or the fight.
import { has, take } from './craft.js';

/** The ceiling the envelope holds the ship at (metres over the waterline). */
export const AIR_MAX = 120;
/** How far one climb step moves the ship (metres): the page asks for the next step while the pilot holds the climb. */
export const ALT_STEP = 2;

/** One climb step from `alt` toward `target`: ALT_STEP nearer, bounded 0…AIR_MAX. */
export function nextAlt(alt, target) {
  const a = num(alt) ? alt : 0, t = num(target) ? target : 0;
  if (Math.abs(t - a) <= ALT_STEP) return clampAlt(t);
  return clampAlt(a + Math.sign(t - a) * ALT_STEP);
}
/** What bending the envelope on takes: cloth for the balloon, rope for its lines, planks for the basket ring. */
export const FIT_COST = { cloth: 24, rope: 10, plank: 6 };

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const clampAlt = (v) => Math.max(0, Math.min(AIR_MAX, Math.round(v * 10) / 10));
/** A new sea's air: no envelope, on the water, at zero. */
export const blank = () => ({ fit: false, aloft: false, alt: 0 });

/** What a new sea holds of this module's state (merged into the sea by createIsland). */
export const init = () => ({ air: blank() });

/** A stored sea brought forward: add what it lacks, change nothing else. Called on every sea read from disk. */
export function upgrade(s) {
  const a = s.air;
  if (!a || typeof a !== 'object') { s.air = blank(); return; }
  if (typeof a.fit !== 'boolean') a.fit = Boolean(a.fit);
  if (typeof a.aloft !== 'boolean') a.aloft = false;
  a.alt = num(a.alt) ? clampAlt(a.alt) : 0;
}

/** The air state of a sea, always an object (never throws on an old or half-read sea). */
export const airOf = (s) => (s?.air && typeof s.air === 'object' ? s.air : blank());
/** Whether the ship's envelope is bent on. */
export const fitted = (s) => Boolean(airOf(s).fit);
/** Whether the ship is off the water now. */
export const aloft = (s) => Boolean(airOf(s).fit) && Boolean(airOf(s).aloft);
/** How high the ship is over the waterline (0 when it is not aloft). */
export const altOf = (s) => (aloft(s) ? airOf(s).alt : 0);

/** Why the envelope may not be bent on now, or null: 'fit' (already there), 'under-way' (the ship is sailing). */
export function canFit(s) {
  if (airOf(s).fit) return 'fit';
  // a ship lying still, with nobody at the wheel and none under way: bending the envelope on is a job done at anchor
  if (!s.slip && (s.boat?.under || s.boat?.helm)) return 'under-way';
  return null;
}

/** Why the ship may not lift off now, or null: 'no-fit', 'aloft', 'slip' (on the carreira), 'watch' (nobody aboard). */
export function canCast(s, seat) {
  const a = airOf(s);
  if (!a.fit) return 'no-fit';
  if (a.aloft) return 'aloft';
  if (s.slip) return 'slip';
  if (s.boat?.helm !== seat && s.boat?.under !== seat) return 'watch';
  return null;
}

/** The acts of an airship, each: (s, seat, op) => undefined | 'error'. */
const ACTS = {
  fit(s, seat) {
    s.air ??= blank();
    const why = canFit(s);
    if (why) return why;
    if (!s.free) { if (!has(s.inv[seat], FIT_COST)) return 'need'; take(s.inv[seat], FIT_COST); }
    s.air.fit = true;
  },
  cast(s, seat, op) {
    s.air ??= blank();
    const why = canCast(s, seat);
    if (why) return why;
    s.air.aloft = true;
    s.air.alt = num(op.alt) ? clampAlt(op.alt) : 0;
  },
  land(s) {
    s.air ??= blank();
    if (!s.air.aloft) return 'grounded';
    s.air.aloft = false; s.air.alt = 0;
  },
  alt(s, seat, op) {
    s.air ??= blank();
    if (!s.air.aloft) return 'grounded';
    if (!num(op.alt)) return 'alt';
    s.air.alt = clampAlt(op.alt);
  },
};

export const OPS = {
  /**
   * air { act, alt?, t? } — the ship as a dirigible. `fit` bends the balloon on (at a yard's slip or at anchor;
   * cloth, rope and planks), once; `cast` lifts it off (the watch, or whoever is aboard at anchor), the altitude from
   * `alt`; `land` sets it back on the water; `alt` is the flying watch saying how high it holds it (bounded 0…AIR_MAX).
   * Errors: 'fit', 'under-way', 'need', 'no-fit', 'aloft', 'slip', 'watch', 'grounded', 'alt', 'act'.
   */
  air(s, seat, op) {
    const act = ACTS[op.act];
    if (!act) return 'act';
    return act(s, seat, op);
  },
};
