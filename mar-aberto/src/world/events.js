// Events of the open sea: a schedule on the sea's clock, one at a time, the same for both seats. Something the two
// did not ask for, that they meet together while sailing: a bottle afloat, a derelict with a chest, a ship asking for
// help, a whale surfacing beside the boat, a ghost ship far off. Pure and deterministic, like everything in src/world.
// rules.js calls the hooks below (init, upgrade, OPS); the rest of this module's exports are read by the page and the
// world. The sea that is being read must be named first (useSea(seed)), as for every other read in src/world.
import { islandsNear, depthAt, rng, wrapDx, wrapX } from './island.js';
import { hash, num, round } from './fightbase.js';
import { CARRY, countIn, give, take } from './craft.js';

/** Seconds between the start of one event's slot and the next (one at a time: the life is shorter than this). */
export const EVENT_EVERY = 360;
/** How long an event stays before it is gone, missed (seconds). */
export const EVENT_LIFE = 240;
/** Metres from the event's place at which the two may act on it (eventAt answers it). */
export const EVENT_MEET = 520;
/** Metres from the boat at which the event's far signal may be drawn (eventsNear's default). */
export const EVENT_SIGHT = 2600;
/** Most events lie in the home waters' square (where the two sail); the rest out in the near ring. */
export const EVENT_RANGE = 1400, EVENT_FAR = 3000;
/** The share of slots that carry an event. */
const P_EVENT = 0.8;
/** An event's place keeps clear of any shore by this much (piers stand at the shore, so this keeps clear of them too). */
const SHORE = 260;
/** How many resolved events the journal keeps. */
export const MAX_LOG = 10;

/**
 * Every kind of event. `name`/`verb` are what the player reads (pt-BR); `act` is the op's act that resolves it; `reach`
 * metres (the nearer of where the one who acts stands and where the boat is must be within it); `coins` [low, high] what
 * it grants the purse; `cost` what it spends from the hold or the bag (null: nothing); `items` what it puts in the
 * opener's bag (null: nothing).
 */
export const EVENT_KINDS = {
  bottle: { name: 'garrafa', verb: 'apanhar', act: 'take', reach: 26, coins: [8, 16], cost: null, items: null },
  wreck: { name: 'casco à deriva', verb: 'abrir o baú', act: 'open', reach: 34, coins: [15, 34], cost: null, items: { plank: 2, cloth: 1 } },
  distress: { name: 'navio pedindo reboque', verb: 'ajudar', act: 'help', reach: 40, coins: [24, 44], cost: { rope: 1, plank: 1 }, items: null },
  whale: { name: 'baleia', verb: 'observar', act: 'watch', reach: 90, coins: [4, 9], cost: null, items: null },
  ghost: { name: 'navio fantasma', verb: 'observar', act: 'watch', reach: 120, coins: [10, 20], cost: null, items: null },
};
const KINDS = Object.keys(EVENT_KINDS);

/** The slot of the sea's clock, and the event's id in a slot. One slot, one event. */
export const slotN = (t) => Math.floor(t / EVENT_EVERY);
export const slotId = (n) => `e${n}`;

/** The event a slot names in this sea, or null (an empty slot): { kind, x, z } in deep water away from every shore. */
export function slotOf(seed, n) {
  const r = rng(hash(`${seed}:ev:${n}`));
  if (r() >= P_EVENT) return null;
  const kind = KINDS[Math.floor(r() * KINDS.length)];
  const range = r() >= 0.8 ? EVENT_FAR : EVENT_RANGE;
  for (let k = 0; k < 24; k++) {
    const x = wrapX((r() * 2 - 1) * range), z = (r() * 2 - 1) * range;
    if (Math.abs(z) > 9000 || depthAt(x, z) < 3 || islandsNear(x, z, SHORE).length) continue;
    return { kind, x: round(x), z: round(z) };
  }
  return null;
}

/** Whether the event of that slot was already resolved (its id is in the journal). */
const resolved = (state, id) => (state.events?.log ?? []).some((e) => e.id === id);

/** The event as the page and the world read it, whole: id, kind, words, place, window, and what it grants or spends. */
function eventOf(state, n, slot, t) {
  const k = EVENT_KINDS[slot.kind], id = slotId(n), t0 = n * EVENT_EVERY;
  return {
    id, kind: slot.kind, name: k.name, verb: k.verb, act: k.act, reach: k.reach,
    x: slot.x, z: slot.z, t0, t1: t0 + EVENT_LIFE, left: round(t0 + EVENT_LIFE - t, 10),
    coins: k.coins, cost: k.cost, items: k.items,
  };
}

/**
 * The one event now that the boat has come within EVENT_MEET of it, or null. `boat` is the live boat [x, z] (world
 * metres; both pages hold the same one through net.boat); `t` the sea's clock. Called every frame, it answers the same
 * event on both seats.
 */
export function eventAt(state, boat, t) {
  if (!state.events || !num(t) || !Array.isArray(boat) || !num(boat[0]) || !num(boat[1])) return null;
  const n = slotN(t), t0 = n * EVENT_EVERY;
  if (t < t0 || t >= t0 + EVENT_LIFE || resolved(state, slotId(n))) return null;
  const slot = slotOf(state.seed, n);
  if (!slot || Math.hypot(wrapDx(boat[0] - slot.x), boat[1] - slot.z) > EVENT_MEET) return null;
  return eventOf(state, n, slot, t);
}

/** The live, unresolved events within `radius` of the boat (a far signal for the world), nearest first. */
export function eventsNear(state, boat, t, radius = EVENT_SIGHT) {
  if (!state.events || !num(t) || !Array.isArray(boat) || !num(boat[0]) || !num(boat[1])) return [];
  const n = slotN(t), t0 = n * EVENT_EVERY;
  if (t < t0 || t >= t0 + EVENT_LIFE || resolved(state, slotId(n))) return [];
  const slot = slotOf(state.seed, n);
  if (!slot) return [];
  const d = Math.hypot(wrapDx(boat[0] - slot.x), boat[1] - slot.z);
  return d <= radius ? [eventOf(state, n, slot, t)] : [];
}

/** The live event by its id ('e<n>'), or null (expired, resolved, or no such slot). */
export function eventById(state, id, t) {
  if (!state.events || typeof id !== 'string' || !/^e\d+$/.test(id) || !num(t)) return null;
  const n = Number(id.slice(1)), t0 = n * EVENT_EVERY;
  if (t < t0 || t >= t0 + EVENT_LIFE || resolved(state, id)) return null;
  const slot = slotOf(state.seed, n);
  return slot ? eventOf(state, n, slot, t) : null;
}

/** What a new sea holds of this module's state (merged into the sea by createIsland). */
export const init = () => ({ events: { log: [] } });

/** A stored sea brought forward: add what it lacks, change nothing else (no version bump). Called on every sea read. */
export function upgrade(s) {
  if (s.events === undefined) s.events = { log: [] };
  if (!Array.isArray(s.events.log)) s.events.log = [];
}

/** The coins an event grants: a whole number in its range, fixed by the sea's seed and the slot (both pages agree). */
const coinsOf = (state, ev) => {
  const [lo, hi] = ev.coins;
  return lo + Math.floor(rng(hash(`${state.seed}:${ev.id}:coins`))() * (hi - lo + 1));
};

export const OPS = {
  /**
   * event { act, id, t, at, live }: what one of the two does at an event. `act` is the kind's act (`take` a bottle,
   * `open` the derelict's chest, `help` the ship in distress, `watch` the whale or the ghost). `t` is the sea's clock
   * (the server stamps it); `at` is where the one who acts stands [x, z] and `live` the boat as it is sailed [x, z, h]
   * (the page fills both, as EXPLORE's ops fill `at`); the nearer of the two must be within the kind's `reach`.
   */
  event(s, seat, op) {
    if (!num(op.t)) return 't';
    if (typeof op.id !== 'string' || !/^e\d+$/.test(op.id)) return 'event';
    const ev = eventById(s, op.id, op.t);
    if (!ev) return 'gone';
    if (op.act !== ev.act) return 'act';
    const pt = (a) => Array.isArray(a) && a.length >= 2 && num(a[0]) && num(a[1]);
    let near = Infinity;
    if (pt(op.at)) near = Math.min(near, Math.hypot(wrapDx(op.at[0] - ev.x), op.at[1] - ev.z));
    if (pt(op.live)) near = Math.min(near, Math.hypot(wrapDx(op.live[0] - ev.x), op.live[1] - ev.z));
    if (near === Infinity) return 'at';
    if (near > ev.reach) return 'far';
    // The one event with a cost: rope and plank from the hold or the helper's bag.
    if (ev.cost) {
      const pays = (bag) => Object.entries(ev.cost).every(([item, n]) => (bag[item] ?? 0) >= n);
      if (!pays(s.hold) && !pays(s.inv[seat])) return 'need';
      if (pays(s.hold)) take(s.hold, { ...ev.cost }); else take(s.inv[seat], { ...ev.cost });
    }
    // The reward: coins to the purse, things into the opener's bag.
    if (ev.items) {
      if (countIn(s.inv[seat]) + countIn(ev.items) > CARRY) return 'full';
      give(s.inv[seat], { ...ev.items });
    }
    s.coins += coinsOf(s, ev);
    (s.events.log ??= []).push({ id: ev.id, kind: ev.kind, act: op.act, t: round(op.t, 10), seat });
    if (s.events.log.length > MAX_LOG) s.events.log.splice(0, s.events.log.length - MAX_LOG);
  },
};
