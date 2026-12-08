// The ship's hull: hurt, disabled below a quarter, sunk at zero (a wreck that holds what the hold held), mended at sea
// with planks and tar or whole at a yard, towed by a tug that comes from the nearest found port, refloated at a
// yard. Nothing built is destroyed and nobody is stranded: the only thing ever spent for good is the coins of a tow.
import { depthAt, anchorageOf, forward, islands, islandsNear, SHELF, wrapDx, wrapX } from './island.js';
import { afloat } from './sail.js';
import { STARTER, shipOf, costOf } from './ship.js';
import * as trade from './trade.js';
import { ITEMS, countIn, CARRY, has, take, give } from './craft.js';
import { num, round, clamp, apart, atOf, complete, lieAtLive, SEATS, other } from './fightbase.js';

/** The hull below which a ship is disabled, how far a patch at sea mends it, and what one patch (a tenth) costs. */
export const DISABLED = 0.25, MEND_SEA = 0.5, PATCH = 0.1, PATCH_COST = { plank: 2, pitch: 1 }, MEND_EVERY = 3;
/** How near a yard a ship mends whole, how near the yard a swimmer must be to have a ship refloated, the share of a design's cost to refloat it. */
export const YARD_MEND = 90, YARD_NEAR = 80, SHARE = 0.4;
/** The deepest a wreck's hold can be dived for, how near the wreck the swimmer must be, seconds between dives, what one dive takes up. */
export const DIVE_DEPTH = 28, DIVE_NEAR = 22, DIVE_EVERY = 4, DIVE_TAKES = 10;
/** Where a yard's berth is, from the yard (as rules.js `berthOf`). */
const SLIP = 7;

/** The hull's points: what a ship takes to be sunk, by its size. */
export const hullPoints = (design) => 60 + 4 * Object.keys((design ?? STARTER).cells).length;
export const hullOf = (state) => state.boat?.hull ?? 1;
/** 'sunk' | 'towed' | 'disabled' | 'hurt' | 'sound'. */
export function shipState(state) {
  const h = hullOf(state);
  if (h <= 0) return 'sunk';
  if (state.tow) return 'towed';
  return h < DISABLED ? 'disabled' : h < 1 ? 'hurt' : 'sound';
}

// ---- yards ------------------------------------------------------------------------------------------------------

/** Every yard of the sea: the stations of kind yard, and the port yards (`portYard` of trade.js, once it exists). [{ id, x, z, yaw }] */
export function yardsOf(state) {
  const out = (state.stations ?? []).filter((st) => st.kind === 'yard').map((st) => ({ id: st.id, x: st.x, z: st.z, yaw: st.yaw }));
  if (typeof trade.portYard === 'function') {
    for (const id of trade.portIds(state)) { const y = trade.portYard(state, id); if (y) out.push({ id: `p${id}`, x: y.x, z: y.z, yaw: y.yaw ?? 0 }); }
  }
  return out;
}
const berthOfYard = (y) => { const f = forward(y.yaw); return { x: y.x + f[0] * SLIP, z: y.z + f[2] * SLIP }; };
/** The yard whose berth is nearest (x, z) and within `reach`, or null. */
export function yardNear(state, x, z, reach = YARD_MEND) {
  let best = null;
  for (const y of yardsOf(state)) { const d = apart({ x, z }, berthOfYard(y)); if (d <= reach && (!best || d < best.d)) best = { ...y, d }; }
  return best;
}
const yardById = (state, id) => yardsOf(state).find((y) => y.id === id) ?? null;

// ---- hurting and sinking ----------------------------------------------------------------------------------------

/** Where a wreck lies: where it went down, or the nearest bottom a swimmer can reach. */
function wreckPlace(x, z) {
  if (depthAt(x, z) <= DIVE_DEPTH) return { x, z, deep: false };
  for (let r = 40; r <= 600; r += 40) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, px = wrapX(x + Math.cos(a) * r), pz = z + Math.sin(a) * r, d = depthAt(px, pz);
      if (d >= 2.5 && d <= DIVE_DEPTH) return { x: px, z: pz, deep: false };
    }
  }
  return { x, z, deep: true };
}
/** The ship goes down: the wreck keeps its design and hold, the watch and the wheel are freed, the two are in the water. */
function sink(s, live, t) {
  const b = s.boat, at = live && afloat(live.x, live.z) ? live : { x: b.x, z: b.z, h: b.h };
  const w = wreckPlace(at.x, at.z);
  s.wreck = { x: round(w.x), z: round(w.z), h: round(at.h, 1000), design: b.design ? structuredClone(b.design) : null, hold: { ...s.hold }, t: round(t, 10), deep: w.deep };
  s.hold = {};
  Object.assign(b, { x: s.wreck.x, z: s.wreck.z, h: s.wreck.h, hull: 0, helm: null, under: null, sail: 0 });
  // The dinghy floats off beside it; what it carried is not lost.
  if (s.dinghy.on === 'boat') s.dinghy = { on: 'water', x: round(w.x + 6), z: round(w.z), h: s.wreck.h, oars: null };
  s.dinghy.oars = null;
  for (const k of SEATS) if (s.rest?.[k]?.aboard) s.rest[k] = { ...s.rest[k], pos: [s.wreck.x, 0, s.wreck.z], aboard: false };
}
/** Hurts the hull by `pts` points at the clock `t`, in place; `live` is where the boat is. Returns the ship's state after. */
export function hurtHull(s, pts, t, live) {
  complete(s);
  const was = hullOf(s), now = round(Math.max(0, was - pts / hullPoints(s.boat.design)), 1000);
  s.boat.hull = now;
  if (now <= 0) sink(s, live, t);
  else if (now < DISABLED) lieAtLive(s.boat, live);
  return shipState(s);
}

// ---- the tow ------------------------------------------------------------------------------------------------------

/** Coins for a tow by the length of the way the tug must make there and back. */
export const towCost = (len) => Math.ceil(5 + len * 0.02);
/** Seconds the tug takes: coming, making fast, hauling (the longer the way the faster it goes, so no tow is a long wait). */
export const towTimes = (len) => ({ come: clamp(len / 14, 15, 240), hook: 10, haul: clamp(len / 8, 15, 360) });

/** A path from a to b round the islands in the way: [[x, z]…] (x as the shorter way round). */
export function detour(a, b) {
  const bx = wrapDx(b.x - a.x), bz = b.z - a.z, span = Math.hypot(bx, bz);
  const cand = span < 1 ? [] : islandsNear(a.x + bx / 2, (a.z + b.z) / 2, span * 0.6 + 600).map((i) => ({ i, x: wrapDx(i.x - a.x), z: i.z - a.z, R: i.reach + SHELF + 24 }));
  const free = cand.filter((c) => Math.hypot(c.x, c.z) >= c.R && Math.hypot(c.x - bx, c.z - bz) >= c.R);
  const mid = [[0, 0], [bx, bz]];
  for (let pass = 0; pass < 24; pass++) {
    let hit = null;
    for (let i = 0; i + 1 < mid.length && !hit; i++) {
      const [px, pz] = mid[i], [qx, qz] = mid[i + 1], vx = qx - px, vz = qz - pz, l2 = vx * vx + vz * vz || 1;
      let worst = 0;
      for (const c of free) {
        const k = clamp(((c.x - px) * vx + (c.z - pz) * vz) / l2, 0, 1), nx = px + vx * k, nz = pz + vz * k, dist = Math.hypot(nx - c.x, nz - c.z);
        if (dist >= c.R - 1 || k <= 0.001 || k >= 0.999) continue;
        if (c.R - dist > worst) {
          worst = c.R - dist;
          let ox = nx - c.x, oz = nz - c.z, ol = Math.hypot(ox, oz);
          if (ol < 1e-3) { ox = -vz; oz = vx; ol = Math.hypot(ox, oz); }
          hit = { at: i + 1, p: [c.x + ox / ol * c.R * 1.12, c.z + oz / ol * c.R * 1.12] };
        }
      }
    }
    if (!hit) break;
    mid.splice(hit.at, 0, hit.p);
  }
  return mid.map(([x, z]) => [round(wrapX(a.x + x), 10), round(a.z + z, 10)]);
}
const pathLength = (pts) => { let l = 0; for (let i = 0; i + 1 < pts.length; i++) l += Math.hypot(wrapDx(pts[i + 1][0] - pts[i][0]), pts[i + 1][1] - pts[i][1]); return l; };
/** A point `u` (0 … 1) of the way along a path, and the heading there (as the boat's: the bow points along [-sin h, -cos h]). */
function along(pts, u) {
  const total = pathLength(pts);
  let left = clamp(u, 0, 1) * total;
  for (let i = 0; i + 1 < pts.length; i++) {
    const dx = wrapDx(pts[i + 1][0] - pts[i][0]), dz = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dz);
    if (left <= l || i + 2 === pts.length) { const k = l ? clamp(left / l, 0, 1) : 0; return { x: round(wrapX(pts[i][0] + dx * k), 10), z: round(pts[i][1] + dz * k, 10), h: round(Math.atan2(-dx, -dz), 1000) }; }
    left -= l;
  }
  const p = pts[0]; return { x: p[0], z: p[1], h: 0 };
}
/**
 * Where the tug and the towed ship are at the clock `t`: { phase: 'coming' | 'hooking' | 'towing' | 'done', tug: { x, z, h },
 * boat: { x, z, h } | null } (null until the tug has hold of it). A pure function of the clock, so both see it alike.
 */
export function towAt(state, t) {
  const w = state.tow;
  if (!w) return null;
  const { come, hook, haul } = towTimes(w.len), back = w.path.slice().reverse();
  const here = state.boat;
  if (t < w.t0 + come) return { phase: 'coming', tug: along(w.path, (t - w.t0) / come), boat: null };
  if (t < w.t0 + come + hook) return { phase: 'hooking', tug: along(w.path, 1), boat: { x: here.x, z: here.z, h: here.h } };
  if (t < w.t0 + come + hook + haul) {
    const tug = along(back, (t - w.t0 - come - hook) / haul);
    const behind = along(back, Math.max(0, (t - w.t0 - come - hook) / haul - 22 / Math.max(w.len, 22)));
    return { phase: 'towing', tug, boat: { x: behind.x, z: behind.z, h: tug.h } };
  }
  const end = along(back, 1);
  return { phase: 'done', tug: end, boat: { x: end.x, z: end.z, h: end.h } };
}
/** The island ports a tow can bring a ship to: the home island and every found port. */
function towPorts(state) {
  const ids = new Set([0, ...trade.portIds(state).filter((id) => state.found?.[id])]);
  return [...ids].filter((id) => islands()[id]);
}

// ---- pooled bags --------------------------------------------------------------------------------------------------

/** Pays `cost` from the two people's bags (and the stash), the asker's first; false when they cannot between them. */
function pay(s, seat, cost, free) {
  if (free) return true;
  const bags = [s.inv[seat], s.inv[other(seat)], s.stash].filter(Boolean), pool = {};
  for (const b of bags) for (const k in b) pool[k] = (pool[k] ?? 0) + b[k];
  if (!has(pool, cost)) return false;
  const used = take(pool, cost);
  for (const k in used) { let n = used[k]; for (const b of bags) { const d = Math.min(n, b[k] ?? 0); if (d > 0) { b[k] -= d; if (b[k] <= 0) delete b[k]; n -= d; } } }
  return true;
}
const share = (design) => { const c = costOf(design ?? STARTER), out = {}; for (const k in c) out[k] = Math.ceil(c[k] * SHARE); return out; };

// ---- ops -----------------------------------------------------------------------------------------------------------

export const OPS = {
  mend(s, seat, op) {
    complete(s);
    if (!num(op.t)) return 't';
    const b = s.boat, h = hullOf(s);
    if (h <= 0) return 'sunk';
    if (s.tow) return 'towed';
    if (op.yard !== undefined) {
      const y = yardById(s, op.yard);
      if (!y) return 'yard';
      if (!(s.slip?.yard === y.id || apart(b, berthOfYard(y)) <= YARD_MEND)) return 'far';
      if (h >= 1) return 'enough';
      b.hull = 1; b.mendAt = round(op.t, 10);
      return undefined;
    }
    if (h >= MEND_SEA) return 'enough';
    if (b.helm || b.under) return 'under-way';
    const at = atOf(op);
    if (!at) return 'where';
    if (apart(at, b) > 60) return 'far';
    if (op.t - (b.mendAt ?? -99) < MEND_EVERY) return 'wait';
    const n = Number.isInteger(op.n) ? clamp(op.n, 1, 5) : 1;
    const patches = Math.min(n, Math.ceil((MEND_SEA - h) / PATCH - 1e-9));
    const cost = {}; for (const k in PATCH_COST) cost[k] = PATCH_COST[k] * patches;
    if (!s.free) {
      if (has(s.hold, cost)) take(s.hold, cost); else if (has(s.inv[seat], cost)) take(s.inv[seat], cost); else return 'need';
    }
    b.hull = round(Math.min(MEND_SEA, h + patches * PATCH), 1000); b.mendAt = round(op.t, 10);
    return undefined;
  },
  tow(s, seat, op) {
    complete(s);
    if (!num(op.t)) return 't';
    const h = hullOf(s);
    if (h <= 0) return 'sunk';
    if (s.tow) return 'towed';
    if (s.slip) return 'slip';
    if (h >= DISABLED) return 'afloat';
    const b = s.boat;
    let best = null;
    for (const id of towPorts(s)) { const isl = islands()[id], p = trade.pierHead(isl), d = apart(b, p); if (!best || d < best.d) best = { id, d }; }
    if (!best) return 'port';
    const where = anchorageOf(islands()[best.id], shipOf(b.design ?? STARTER).draft);
    if (!where) return 'shallow';
    const path = detour(where, b), len = pathLength(path), cost = towCost(len), paid = s.free ? 0 : Math.min(cost, s.coins);
    const { come, hook, haul } = towTimes(len);
    s.coins -= paid;
    s.tow = { port: best.id, to: { x: round(where.x), z: round(where.z), h: round(where.h, 1000) }, path, len: round(len, 10), t0: round(op.t, 10), t1: round(op.t + come + hook + haul, 10), cost: paid, by: seat };
    b.helm = null; b.under = null; b.sail = 0;
    return undefined;
  },
  arrive(s, seat, op) {
    complete(s);
    if (!num(op.t)) return 't';
    const w = s.tow;
    if (!w) return 'tow';
    if (op.t < w.t1) return 'wait';
    const b = s.boat, dx = wrapDx(w.to.x - b.x), dz = w.to.z - b.z;
    for (const k of SEATS) { const r = s.rest?.[k]; if (r?.aboard) r.pos = [round(wrapX(r.pos[0] + dx)), r.pos[1], round(r.pos[2] + dz)]; }
    Object.assign(b, { x: w.to.x, z: w.to.z, h: w.to.h, sail: 0, helm: null, under: null });
    // The tug's crew stops the worst leak: the ship floats and can sail, if not far, and a yard mends the rest.
    b.hull = Math.max(hullOf(s), 0.3);
    s.tow = null;
    return undefined;
  },
  refloat(s, seat, op) {
    complete(s);
    if (!num(op.t)) return 't';
    if (hullOf(s) > 0 || !s.wreck) return 'afloat';
    const y = yardById(s, op.yard);
    if (!y) return 'yard';
    const at = atOf(op);
    if (!at) return 'where';
    if (apart(at, y) > YARD_NEAR) return 'far';
    const w = s.wreck;
    let design = w.design ? structuredClone(w.design) : null, paid = true;
    // The sunk design comes back for its share; if the two cannot pay it, the first boat is laid down for nothing and the wreck's design waits.
    if (design) paid = pay(s, seat, share(design), s.free);
    const keep = design && !paid ? w.design : null;
    if (!paid) design = null;
    const draft = shipOf(design ?? STARTER).draft, f = forward(y.yaw), length = shipOf(design ?? STARTER).length;
    let spot = null;
    for (let out = Math.max(22, SLIP + length / 2 + 2); out <= 90 && !spot; out += 8) { const x = wrapX(y.x + f[0] * out), z = y.z + f[2] * out; if (afloat(x, z, { draft })) spot = { x, z }; }
    if (!spot) return 'shallow';
    // (a failed payment leaves the bags as they were: `pay` takes nothing unless it can pay in full)
    Object.assign(s.boat, { design, x: round(spot.x), z: round(spot.z), h: round(y.yaw, 1000), hull: 1, sail: 0, helm: null, under: null, mendAt: 0 });
    s.hold = !design ? { charcoal: 3 } : {};
    s.wreck = keep || countIn(w.hold) ? { ...w, design: keep } : null;
    return undefined;
  },
  raise(s, seat, op) {
    complete(s);
    if (!num(op.t)) return 't';
    if (!s.wreck?.design) return 'wreck';
    if (!s.slip) return 'slip';
    if (!pay(s, seat, share(s.wreck.design), s.free)) return 'need';
    s.slip.design = structuredClone(s.wreck.design);
    s.wreck = { ...s.wreck, design: null };
    if (!countIn(s.wreck.hold)) s.wreck = null;
    return undefined;
  },
  dive(s, seat, op) {
    complete(s);
    if (!num(op.t)) return 't';
    const w = s.wreck;
    if (!w || !countIn(w.hold)) return 'wreck';
    const at = atOf(op);
    if (!at) return 'where';
    if (apart(at, w) > DIVE_NEAR) return 'far';
    if (depthAt(w.x, w.z) > DIVE_DEPTH) return 'deep';
    if (op.t - (w.diveAt ?? -99) < DIVE_EVERY) return 'wait';
    let room = Math.min(DIVE_TAKES, CARRY - countIn(s.inv[seat]));
    if (room <= 0) return 'full';
    const got = {};
    for (const k of Object.keys(w.hold)) { const n = Math.min(room, w.hold[k]); if (n > 0 && ITEMS[k]) { got[k] = n; room -= n; w.hold[k] -= n; if (w.hold[k] <= 0) delete w.hold[k]; } }
    give(s.inv[seat], got);
    w.diveAt = round(op.t, 10);
    if (!countIn(w.hold) && !w.design) s.wreck = null;
    return undefined;
  },
};
