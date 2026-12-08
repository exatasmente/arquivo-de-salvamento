// What the fighting modules share: small arithmetic, the home waters (where nothing fights), and how an op says where
// the one who acts stands. The server stamps `at`, `live` and `near` on every fighting op and overwrites what the page
// sent, so a confused or cheating page cannot make a blow land from where it was not.
import { wrapDx } from './island.js';
import { afloat } from './sail.js';

export const HOME_HALF = 1500;
export const SEATS = ['a', 'b'];
export const other = (seat) => (seat === 'a' ? 'b' : 'a');
export const num = (v) => typeof v === 'number' && Number.isFinite(v);
export const round = (v, k = 100) => Math.round(v * k) / k;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
/** True inside the home waters, where there are no foes at all. */
export const inHome = (x, z) => Math.abs(wrapDx(x)) <= HOME_HALF && Math.abs(z) <= HOME_HALF;
/** Metres between two { x, z } on the round world. */
export const apart = (a, b) => Math.hypot(wrapDx(a.x - b.x), a.z - b.z);
const pt = (a) => Array.isArray(a) && a.length >= 2 && num(a[0]) && num(a[1]) && Math.abs(a[0]) < 62000 && Math.abs(a[1]) < 12000;
/** Where the one who acts stands: { x, z } or null. */
export const atOf = (op) => (pt(op?.at) ? { x: op.at[0], z: op.at[1] } : null);
/** Where the boat is while it is sailed: { x, z, h } or null. */
export const liveOf = (op) => (pt(op?.live) ? { x: op.live[0], z: op.live[1], h: num(op.live[2]) ? op.live[2] : 0 } : null);
/** The state's own fields of this module, whole: what a sea of before gains. */
export function complete(s) {
  s.health ??= {}; s.down ??= {};
  for (const k of SEATS) { s.health[k] ??= { hp: 1, t: 0 }; s.down[k] ??= null; }
  s.wreck ??= null; s.tow ??= null; s.foes ??= {}; s.arms ??= { last: {} }; s.arms.last ??= {}; s.foeHit ??= {};
  if (s.boat) s.boat.hull ??= 1;
}
/** The boat at anchor where it was last seen (`live`, if it floats there), sails down, nobody on watch or at the wheel. */
export function lieAtLive(boat, live) {
  if (live && afloat(live.x, live.z)) { boat.x = round(live.x); boat.z = round(live.z); boat.h = round(live.h, 1000); }
  boat.helm = null; boat.under = null; boat.sail = 0;
}
