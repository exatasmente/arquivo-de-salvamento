// Fighting: the health of the two, the hull of the ship (hurt, disabled, sunk, towed, mended, refloated), weapons,
// and the foes (creatures and pirates). Pure and deterministic, like everything in src/world. rules.js calls the
// hooks below (`init`, `upgrade`, `OPS`, `guard`); the rest of this module's exports are read by the page and the server.
import * as health from './health.js';
import * as hull from './hull.js';
import * as foes from './foes.js';
import { complete } from './fightbase.js';

export * from './fightbase.js';
export * from './health.js';
export * from './hull.js';
export * from './arms.js';
export { foesNear, foeById, foesCleared, siteFoesOf, tierAt, foeHp, FOE_KINDS, PIRATE_SHIPS, census } from './foes.js';

/** What a new sea holds of this module's state (merged into the sea by createIsland). */
export const init = () => ({
  health: { a: { hp: 1, t: 0 }, b: { hp: 1, t: 0 } }, down: { a: null, b: null },
  wreck: null, tow: null, foes: {}, arms: { last: {} }, foeHit: {},
});

/** A stored sea brought forward: add what it lacks, change nothing else. Called on every sea read from disk. */
export function upgrade(s) { complete(s); }

/** Ops that name a seat's own person and that a person who is down may still do, or that are not theirs. */
const DOWN_OK = new Set(['join', 'rest', 'find', 'enter', 'wake', 'hurt', 'arrive']);
/** What a ship does that a sunk ship cannot, and a ship in tow. */
const SHIP = new Set(['watch', 'anchor', 'launch', 'stow', 'haul', 'travel', 'fuel', 'take', 'deliver', 'float', 'ship']);
/** What a ship cannot do when it is disabled: sail, run its engine, take freight, go anywhere. */
const SAIL = new Set(['watch', 'travel', 'fuel', 'take']);
/**
 * Why an op may not be done at all by that seat in the sea as it is, or null: 'down' (a person who is down only looks),
 * 'sunk', 'towed' and 'disabled' (a ship that cannot do that). rules.js asks it before everything else.
 */
export function guard(state, seat, op) {
  const k = op.k;
  if (state.down?.[seat] && !DOWN_OK.has(k)) return 'down';
  const hullNow = state.boat?.hull ?? 1;
  const hold = (k === 'buy' || k === 'sell') && op.bag === 'hold';
  const ship = SHIP.has(k) || hold || (k === 'helm' && op.on);
  if (!ship) return null;
  if (hullNow <= 0) return k === 'ship' || k === 'float' ? null : 'sunk';
  if (state.tow) return 'towed';
  if (hullNow < hull.DISABLED && (SAIL.has(k) || (k === 'helm' && op.on))) return 'disabled';
  return null;
}
export const OPS = { ...health.OPS, ...hull.OPS, ...foes.OPS };
