// A person's health: hurt, down at zero, lifted by the other, or coming to alone after a while; mended by time, food
// and a fire. Nothing is ever lost by being down.
import { groundY, SPAWN, islands, wrapDx } from './island.js';
import { ITEMS, take } from './craft.js';
import { portOf, landingOf, portIds } from './trade.js';
import { shipOf, STARTER } from './ship.js';
import { num, round, clamp, other, apart, atOf, complete, lieAtLive } from './fightbase.js';

/** Seconds beside a person who is down that it takes to lift them, and metres that count as beside. */
export const LIFT = 4, BESIDE = 3.5;
/** Seconds until a person who is down comes to alone. */
export const WAKE = 75;
/** Health a second of the clock gives back to one who is up (a quarter of an hour from nothing to whole). */
export const REGEN = 1 / 900;
/** What a mouthful gives back. */
export const FOOD = { meal: 0.35, fish: 0.08, berry: 0.06, coconut: 0.06 };
export const EAT_EVERY = 2, SIT_EVERY = 6, SIT_GIVES = 0.05, FIRE_REACH = 9;
/** A bunk mends twice as fast as a fireside, every few seconds like sitting: a proper rest, not a doze. */
export const SLEEP_EVERY = 6, SLEEP_GIVES = 0.1;
/** Health a person has on getting up. */
const LIFTED = 0.5, WOKEN = 0.4;

/**
 * Whether the point `at` { x, z } lies within the boat's own footprint: aboard the ship. The boat's place is the
 * ship's middle (the hull is lofted round it), so its length and beam are the footprint, with a metre to spare for
 * the rail; a ship at the bottom is no place to rest aboard.
 */
export function aboardAt(state, at) {
  const b = state.boat;
  if (!b || !at || (b.hull ?? 1) <= 0 || state.wreck || state.tow) return false;
  const { length, beam } = shipOf(b.design ?? STARTER);
  const dx = wrapDx(at.x - b.x), dz = at.z - b.z, h = b.h ?? 0;
  const along = Math.abs(-dx * Math.sin(h) - dz * Math.cos(h));
  const across = Math.abs(dx * Math.cos(h) - dz * Math.sin(h));
  return along <= length / 2 + 1 && across <= beam / 2 + 1;
}

/** A seat's health at the clock `t`, 1 … 0 (0 while down). */
export function healthOf(state, seat, t) {
  if (state.down?.[seat]) return 0;
  const h = state.health?.[seat];
  if (!h) return 1;
  return round(clamp(h.hp + Math.max(0, (t ?? h.t) - h.t) * REGEN, 0, 1), 1000);
}
/** What it takes for a seat that is down: { t, wakeAt, lift } or null. */
export function downOf(state, seat) {
  const d = state.down?.[seat];
  return d ? { t: d.t, wakeAt: d.t + WAKE, lift: d.lift ?? null } : null;
}
export const isDown = (state, seat) => Boolean(state.down?.[seat]);

/**
 * Where a seat comes to (lifted nowhere: this is for coming to alone, and for the page to put them): on the ship if
 * it floats and the person is within 150 m of it, else the landing of the nearest found port (the home island's
 * spawn at home). { x, y, z, aboard, port } or null when nothing is known.
 */
export function placeAfter(state, seat, at) {
  const b = state.boat, floats = b && (b.hull ?? 1) > 0 && !state.wreck && !state.tow;
  const from = at ?? (floats ? b : state.wreck ?? b);
  if (floats && from && apart(from, b) <= 150) return { x: b.x, y: 1, z: b.z, aboard: true, port: null };
  let best = null;
  const ids = new Set([0, ...portIds(state).filter((id) => state.found?.[id])]);
  for (const id of ids) {
    const isl = islands()[id];
    if (!isl || (id !== 0 && !portOf(state, id))) continue;
    const p = id === 0 ? { x: SPAWN[seat].pos[0], z: SPAWN[seat].pos[2], y: SPAWN[seat].pos[1] } : landingOf(isl);
    const d = from ? apart(from, p) : 0;
    if (!best || d < best.d) best = { d, id, p };
  }
  if (!best) return null;
  return { x: round(best.p.x), y: best.p.y ?? (groundY(best.p.x, best.p.z) ?? 1), z: round(best.p.z), aboard: false, port: best.id };
}

/**
 * Hurts a seat by `amount` (a share of the whole, 0 … 1) at the clock `t`, in place. At zero the person is down: the
 * wheel, the watch and the oars they held are let go. Returns true when they went down.
 */
export function hurtPerson(s, seat, amount, t, live) {
  complete(s);
  const hp = healthOf(s, seat, t) - amount;
  if (hp > 0) { s.health[seat] = { ...s.health[seat], hp: round(hp, 1000), t }; return false; }
  s.health[seat] = { ...s.health[seat], hp: 0, t };
  s.down[seat] = { t, lift: null };
  if (s.boat.helm === seat || s.boat.under === seat) lieAtLive(s.boat, live ?? null);
  if (s.dinghy?.oars === seat) s.dinghy.oars = null;
  return true;
}

export const OPS = {
  eat(s, seat, op) {
    complete(s);
    if (!num(op.t)) return 't';
    if (!(op.item in FOOD) || !ITEMS[op.item]) return 'item';
    if (!(s.inv[seat][op.item] > 0)) return 'need';
    const h = s.health[seat];
    if (op.t - (h.ate ?? -99) < EAT_EVERY) return 'wait';
    const now = healthOf(s, seat, op.t);
    if (now >= 0.999) return 'well';
    take(s.inv[seat], { [op.item]: 1 });
    s.health[seat] = { ...h, hp: round(Math.min(1, now + FOOD[op.item]), 1000), t: op.t, ate: round(op.t, 10) };
    return undefined;
  },
  sit(s, seat, op) {
    complete(s);
    if (!num(op.t)) return 't';
    const at = atOf(op);
    if (!at) return 'where';
    // By a fire on land, or by the galley stove aboard: the stove is the ship's fire, and the page only offers the
    // sit beside it. The sea can check aboard, not which piece of furniture the sitter is by.
    if (!s.stations.some((st) => st.kind === 'fire' && apart(at, st) <= FIRE_REACH) && !aboardAt(s, at)) return 'fire';
    const h = s.health[seat];
    if (op.t - (h.satAt ?? -99) < SIT_EVERY) return 'wait';
    const now = healthOf(s, seat, op.t);
    if (now >= 0.999) return 'well';
    s.health[seat] = { ...h, hp: round(Math.min(1, now + SIT_GIVES), 1000), t: op.t, satAt: round(op.t, 10) };
    return undefined;
  },
  sleep(s, seat, op) {
    complete(s);
    if (!num(op.t)) return 't';
    const at = atOf(op);
    if (!at) return 'where';
    // In a bunk aboard: the page only offers it beside a bunk, and the ship's own footprint is what the sea can check.
    if (!aboardAt(s, at)) return 'aboard';
    const h = s.health[seat];
    if (op.t - (h.sleptAt ?? -99) < SLEEP_EVERY) return 'wait';
    const now = healthOf(s, seat, op.t);
    if (now >= 0.999) return 'well';
    s.health[seat] = { ...h, hp: round(Math.min(1, now + SLEEP_GIVES), 1000), t: op.t, sleptAt: round(op.t, 10) };
    return undefined;
  },
  lift(s, seat, op) {
    complete(s);
    if (!num(op.t)) return 't';
    const to = other(seat), d = s.down[to];
    if (!d) return 'up';
    if (s.down[seat]) return 'down';
    if (!(num(op.near) && op.near <= BESIDE)) return 'far';
    // A lift begun long ago and let go is begun again.
    if (!d.lift || d.lift.by !== seat || op.t - d.lift.since > 20) { d.lift = { by: seat, since: round(op.t, 10) }; return undefined; }
    if (op.t - d.lift.since < LIFT) return 'wait';
    s.down[to] = null;
    s.health[to] = { ...s.health[to], hp: LIFTED, t: op.t };
    return undefined;
  },
  wake(s, seat, op) {
    complete(s);
    if (!num(op.t)) return 't';
    const d = s.down[seat];
    if (!d) return 'up';
    if (op.t - d.t < WAKE) return 'wait';
    const at = atOf(op) ?? (s.rest[seat] ? { x: s.rest[seat].pos[0], z: s.rest[seat].pos[2] } : null);
    const p = placeAfter(s, seat, at);
    s.down[seat] = null;
    s.health[seat] = { ...s.health[seat], hp: WOKEN, t: op.t };
    if (p) s.rest[seat] = { pos: [p.x, p.y, p.z], yaw: s.rest[seat]?.yaw ?? 0, aboard: p.aboard };
    return undefined;
  },
};
