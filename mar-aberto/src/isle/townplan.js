// A settlement laid out for the world to draw and its people to walk: pure arithmetic, no three (it runs in Node for
// the tests). From the town the game hands over (trade.js townOf, plus its name, people and goods) it finds the walk
// grid between the lots (the streets are the columns the lots leave free; the water, a lot and what the two built are
// never walked), the square's furniture, the quay at the landing, the freight board, the market and the trading post,
// and the places the people go to. Each person's place is then a pure function of (seed, town, person, clock): both
// players see the same person in the same place, with no state and nothing on the network.
//
//   const plan = planTown(town, { seed, solid, heightAt });
//   folkAt(plan, i, clock, { ships }) → { x, y, z, yaw, moving, act, inside, speed, carry }
//
// The day (looks.js: 1440 s, sunrise at phase 0, sunset at 0.87) is cut into SLOT-second turns. At the start of each
// turn every person picks where to be (by the hour, the weather over the square, a ship at the pier, their role and a
// hash), sets off after a little while from where the last turn left them, walks the streets there and does their work.
import { CELL, LEVEL, columnOf, terrainY, islands, weatherAt, mooringOf } from '../world/island.js';
import { landingOf, pierHead } from '../world/trade.js';
import { phaseOf } from './looks.js';

/** Seconds a turn of the people's day lasts. */
export const SLOT = 40;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;

/** A hash of whole numbers to [0, 1): the same on every machine. */
export function hrand(...ns) {
  let h = 0x9e3779b9;
  for (const n of ns) { h = Math.imul(h ^ (n | 0), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; }
  return (h >>> 0) / 4294967296;
}
const strHash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

/** What each role does, as the game says it (for a tool or a caption; the people never speak). */
export const ROLES = {
  porter: 'carregador', seller: 'vendedora', keeper: 'taverneiro', smith: 'ferreiro', fisher: 'pescador',
  sweeper: 'varredor', elder: 'velho no banco', child: 'criança', walker: 'morador', guard: 'vigia', crane: 'guindasteiro',
  wright: 'calafate', drinker: 'freguês',
};

/** The height the people stand at: a pier's deck, or the ground. */
const defaultHeight = (x, z) => terrainY(x, z);

/**
 * A town laid out: { id, level, style, isl, centre: [x, z], spots, lots, roles, props, streets, points, grid, path() }.
 * `solid(gx, gz)` is what the two built (never walked through); `heightAt` the walker's.
 */
export function planTown(town, opts = {}) {
  const job = planSteps(town, opts);
  for (;;) { const r = job.next(); if (r.done) return r.value; }
}
/** planTown a little at a time: a generator that yields between pieces of the work and returns the plan. */
export function* planSteps(town, { seed = 0, solid = null, heightAt = defaultHeight } = {}) {
  const isl = islands()[town.id];
  const level = clamp(town.level | 0, 1, 5);
  const key = strHash(`${seed}:${town.id}`);
  const [cx, cz] = columnOf(town.square.x, town.square.z);
  const centre = [(cx + 0.5) * CELL, (cz + 0.5) * CELL];
  const land = landingOf(isl), head = pierHead(isl), dock = isl.dock;
  // ---- the grid: every column within reach of the square and the landing --------------------------------------
  const lotOf = new Map();
  // the box round the lots, the square, the landing, the quay and the yard, a few columns over
  const sqC = Math.max(6, Math.ceil((town.square.r ?? 12) / CELL) + 3);
  let bx0 = cx - sqC, bx1 = cx + sqC, bz0 = cz - sqC, bz1 = cz + sqC;
  const take = (gx, gz, m) => { bx0 = Math.min(bx0, gx - m); bx1 = Math.max(bx1, gx + m); bz0 = Math.min(bz0, gz - m); bz1 = Math.max(bz1, gz + m); };
  town.lots.forEach((lot, li) => {
    for (const [gx, , gz] of lot.cells) { lotOf.set(`${gx},${gz}`, li); take(gx, gz, 3); }
  });
  const [lx, lz] = columnOf(land.x, land.z);
  take(lx, lz, 4);
  for (const p of [town.quay?.a, town.quay?.b]) if (p) { const [qx, qz] = columnOf(p[0], p[1]); take(qx, qz, 6); }
  if (town.yard) { const [yx, yz] = columnOf(town.yard.x, town.yard.z); take(yx, yz, 9); }
  const gx0 = bx0, gz0 = bz0, gx1 = bx1, gz1 = bz1;
  const W = gx1 - gx0 + 1, H = gz1 - gz0 + 1;
  const walk = new Uint8Array(W * H);
  const idx = (gx, gz) => (gx < gx0 || gx > gx1 || gz < gz0 || gz > gz1 ? -1 : (gx - gx0) + (gz - gz0) * W);
  const DRY = 0.25;   // over the high tide and its waves
  // a few rows at a time (a plain function: a generator's own loops run slow)
  const rows = (za, zb) => { for (let gz = za; gz <= zb; gz++) for (let gx = gx0; gx <= gx1; gx++) {
    if (lotOf.has(`${gx},${gz}`) || solid?.(gx, gz)) continue;
    const x = (gx + 0.5) * CELL, z = (gz + 0.5) * CELL;
    let lo = Infinity, hi = -Infinity;
    for (const [ox, oz] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) { const y = terrainY(x + ox, z + oz); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    if (lo < DRY || hi - lo > 1.3) continue;
    walk[idx(gx, gz)] = 1;
  } };
  for (let gz = gz0; gz <= gz1; gz += 6) { rows(gz, Math.min(gz1, gz + 5)); yield; }
  const colAt = (x, z) => { const [gx, gz] = columnOf(x, z); return idx(gx, gz); };
  const centreOf = (i) => [((i % W) + gx0 + 0.5) * CELL, (Math.floor(i / W) + gz0 + 0.5) * CELL];
  /** The nearest walkable column to (x, z) within a few columns, or -1. */
  function snap(x, z, r = 4) {
    const [gx, gz] = columnOf(x, z);
    let best = -1, bd = Infinity;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const i = idx(gx + dx, gz + dz);
      if (i < 0 || !walk[i]) continue;
      const [px, pz] = centreOf(i), d = Math.hypot(px - x, pz - z);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  // ---- what the town has: its lots, the square, the landing, the pier ------------------------------------------
  const dirL = (() => { const dx = land.x - centre[0], dz = land.z - centre[1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; })();
  const spots = [];
  /** A place someone goes to: the point, which way they face there, its kind and the column the walk ends in. */
  function spot(x, z, yaw, kind, extra = {}) {
    // a place on the pier is walked to through the landing, then out along the deck
    const [qx, qz] = extra.pier ? [land.x, land.z] : [x, z], i = colAt(qx, qz);
    const c = i >= 0 && walk[i] ? i : snap(qx, qz, extra.pier ? 6 : 4);
    if (c < 0) return -1;
    // a loose place (the square's ring, a street) that fell in a lot or the water moves to the column it walks to
    if (!extra.pier && c !== i && kind !== 'seat' && kind !== 'stall') [x, z] = centreOf(c);
    spots.push({ x, z, yaw, kind, c, ...extra });
    return spots.length - 1;
  }
  const faceTo = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z));   // the game's yaw: 0 looks to -z

  // the doors: in the middle of the lot's front side, just outside its wall, facing out
  const lots = town.lots.map((lot, li) => {
    const xs = lot.cells.map((c) => c[0]), zs = lot.cells.map((c) => c[2]);
    const ax = Math.min(...xs), bx = Math.max(...xs) + 1, az = Math.min(...zs), bz = Math.max(...zs) + 1;
    const top = Math.max(...lot.cells.map((c) => c[1])) + 1;
    const mid = [(ax + bx) / 2 * CELL, (az + bz) / 2 * CELL];
    const [fx, fz] = lot.front ?? [0, 1];
    let door = fx ? [(fx > 0 ? bx : ax) * CELL + fx * 0.55, mid[1]] : [mid[0], (fz > 0 ? bz : az) * CELL + fz * 0.55];
    const yaw = Math.atan2(-fx, -fz);
    const ground = terrainY(door[0], door[1]);
    const base = Math.min(...lot.cells.map((c) => c[1]));
    const d = spot(door[0], door[1], yaw, 'door', { lot: li });
    return { ...lot, li, box: [ax * CELL, az * CELL, bx * CELL, bz * CELL], mid, top, base, floor: base * LEVEL, door, yaw, ground, spot: d };
  });
  const byUse = (u) => lots.filter((l) => l.use === u && l.spot >= 0);
  // the square: its middle (the well), a ring of places to stand, benches round its edge, the board at the quay end
  const sqR = Math.max(4.2, (town.square.r ?? 6) - 1);
  const ring = [];
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * TAU + 0.3, r = 2.6 + (k % 2) * 1.0, x = centre[0] + Math.cos(a) * r, z = centre[1] + Math.sin(a) * r;
    const s = spot(x, z, faceTo(x, z, centre[0], centre[1]), 'square');
    if (s >= 0) ring.push(s);
  }
  const aL = Math.atan2(dirL[1], dirL[0]);
  const benches = [];
  const nb = level >= 3 ? 4 : level >= 2 ? 2 : 1;
  for (let k = 0; k < nb; k++) {
    const a = aL + Math.PI * (0.5 + k / nb) + (k % 2 ? 0.35 : -0.35), r = sqR - 0.4;
    const x = centre[0] + Math.cos(a) * r, z = centre[1] + Math.sin(a) * r, yaw = faceTo(x, z, centre[0], centre[1]);
    if (walk[colAt(x, z)] !== 1) continue;
    benches.push({ x, z, yaw, seats: [spot(x - Math.cos(yaw) * 0.45, z + Math.sin(yaw) * 0.45, yaw, 'seat', { y: 0.45 }), spot(x + Math.cos(yaw) * 0.45, z - Math.sin(yaw) * 0.45, yaw, 'seat', { y: 0.45 })].filter((s) => s >= 0) });
  }
  // the freight board: at the square's quay end, facing into the square
  const bp = [centre[0] + dirL[0] * (sqR - 0.3), centre[1] + dirL[1] * (sqR - 0.3)];
  const board = { x: bp[0], z: bp[1], yaw: faceTo(bp[0], bp[1], centre[0], centre[1]) + Math.PI };
  const boardStand = [bp[0] - dirL[0] * 1.3, bp[1] - dirL[1] * 1.3];
  const boardSpot = spot(boardStand[0], boardStand[1], faceTo(boardStand[0], boardStand[1], bp[0], bp[1]), 'board');
  // the market: a stall in front of the market's door from level 2, else a trader's table by the warehouse
  let market = null;
  {
    const m = byUse('market')[0], w = byUse('warehouse')[0];
    if (level >= 2 && m) {
      const [fx, fz] = m.front ?? [0, 1], x = m.door[0] + fx * 1.6, z = m.door[1] + fz * 1.6;
      market = { kind: 'stall', x, z, yaw: Math.atan2(-fx, -fz), lot: m.li };  // its front to the street, the seller by the door
    } else if (level >= 2) {
      const a = aL + Math.PI, x = centre[0] + Math.cos(a) * (sqR - 1.2), z = centre[1] + Math.sin(a) * (sqR - 1.2);
      market = { kind: 'stall', x, z, yaw: faceTo(x, z, centre[0], centre[1]) + Math.PI };
    } else {
      const base = w ?? lots[0];
      if (base) {
        const [fx, fz] = base.front ?? [0, 1], sx = -fz, sz = fx;
        const x = base.door[0] + fx * 1.3 + sx * 1.5, z = base.door[1] + fz * 1.3 + sz * 1.5;
        market = { kind: 'table', x, z, yaw: Math.atan2(-fx, -fz), lot: base.li };
      } else {
        const a = aL + Math.PI, x = centre[0] + Math.cos(a) * 2.5, z = centre[1] + Math.sin(a) * 2.5;
        market = { kind: 'table', x, z, yaw: faceTo(x, z, centre[0], centre[1]) + Math.PI };
      }
    }
    // the seller stands behind it, the buyer in front
    const fwd = [-Math.sin(market.yaw), -Math.cos(market.yaw)];
    market.seller = spot(market.x - fwd[0] * 0.75, market.z - fwd[1] * 0.75, market.yaw, 'stall');
    market.front = [market.x + fwd[0] * 1.2, market.z + fwd[1] * 1.2];
    market.buyer = spot(market.front[0], market.front[1], market.yaw + Math.PI, 'buy');
  }
  // the quay: along the shore at the landing and on the pier
  const quay = [], pierSpots = [];
  const across = [-dock.s, dock.c];
  for (let k = 0; k < 5; k++) {
    const o = (k - 2) * 1.8, x = land.x + across[0] * o - dock.c * 0.8, z = land.z + across[1] * o - dock.s * 0.8;
    const s = spot(x, z, Math.atan2(-dock.c, -dock.s), 'quay');
    if (s >= 0) quay.push(s);
  }
  for (let k = 0; k < 6; k++) {
    const along = dock.d0 + 4 + k * ((dock.d1 - dock.d0 - 6) / 5), side = k % 2 ? 1 : -1;
    const x = dock.x + dock.c * along + across[0] * side * (dock.half - 0.55), z = dock.z + dock.s * along + across[1] * side * (dock.half - 0.55);
    // facing out over the water on its side
    const s = spot(x, z, Math.atan2(-across[0] * side, -across[1] * side), 'pier', { pier: true, along, side });
    if (s >= 0) pierSpots.push(s);
  }
  // the crates by the warehouse and at the quay, the crane from level 3, nets drying at a fishing place
  const fishing = town.style === 'v' || isl.kind === 'areia';
  const crates = [];
  for (let k = 0; k < 2 + level * 2; k++) {
    const r = hrand(key, 7, k), o = (k % 2 ? 1 : -1) * (2.2 + 0.9 * Math.floor(k / 2) + r * 0.3);
    crates.push({ x: land.x + across[0] * o + dock.c * (0.6 + r), z: land.z + across[1] * o + dock.s * (0.6 + r), yaw: r * TAU, kind: hrand(key, 8, k) < 0.4 ? 'barrel' : 'crate', stack: hrand(key, 9, k) < 0.3 ? 2 : 1 });
  }
  const crane = level >= 3 && !(town.quay?.pts?.length >= 2) ? { x: land.x + across[0] * -3.6 + dock.c * 3.2, z: land.z + across[1] * -3.6 + dock.s * 3.2, yaw: Math.atan2(-dock.c, -dock.s) } : null;
  const nets = fishing ? (() => {
    const o = 6.5, x = land.x + across[0] * o - dock.c * 1.5, z = land.z + across[1] * o - dock.s * 1.5;
    return walk[colAt(x, z)] ? { x, z, yaw: Math.atan2(-across[0], -across[1]) } : null;
  })() : null;
  yield;
  // ---- the port as a port: the stone quay, its cranes and freight, the square's stalls, the yard, the tavern's room --
  const Q = town.quay ?? null, out = Q ? Q.out : [dock.c, dock.s];
  /** A point of the quay's face at fraction f of its length, and the way along it there. */
  const qAt = (f) => {
    const P = Q.pts, k = clamp(f, 0, 1) * (P.length - 1), i = Math.min(P.length - 2, Math.floor(k)), u = k - i;
    const a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, ax: (b[0] - a[0]) / l, az: (b[1] - a[1]) / l };
  };
  /** The quay's top: where the ground stands a metre over the high tide, in from its face. */
  const QUAY_Y = 0.8;
  const inFrom = (x, z) => { for (let d = 0; d <= 8; d += 0.25) if (terrainY(x - out[0] * d, z - out[1] * d) >= QUAY_Y) return d; return 8; };
  const quayLine = [];
  if (Q) for (let i = 0; i <= Math.round(Q.length / 2); i++) {
    const p = qAt(i / Math.round(Q.length / 2)), d = inFrom(p.x, p.z);
    quayLine.push({ x: p.x - out[0] * d, z: p.z - out[1] * d, ax: p.ax, az: p.az, foot: [p.x, p.z] });
  }
  const qLine = (f) => quayLine[Math.round(clamp(f, 0, 1) * (quayLine.length - 1))];
  // spots along the apron (a few metres in from the edge), and the edge's ends to fish from
  if (Q) for (let k = 0; k < Math.min(12, Math.round(Q.length / 7)); k++) {
    const p = qLine((k + 0.5) / Math.min(12, Math.round(Q.length / 7))), x = p.x - out[0] * 2.5, z = p.z - out[1] * 2.5;
    if (Math.hypot(x - land.x, z - land.z) < 4) continue;
    const s = spot(x, z, Math.atan2(-out[0], -out[1]), 'quay');
    if (s >= 0) quay.push(s);
  }
  const fishSpots = [];
  if (Q) for (const f of [0.02, 0.98]) { const p = qLine(f), x = p.x - out[0] * 0.7, z = p.z - out[1] * 0.7; const s = spot(x, z, Math.atan2(-out[0], -out[1]), 'fish'); if (s >= 0) fishSpots.push(s); }
  // the cranes: one at a vila, two at a cidade, three at a porto grande, on the edge, their jibs over the water
  const cranes = [];
  if (Q && level >= 3) for (const f of [0.3, 0.72, 0.1].slice(0, level - 2)) {
    const p = qLine(f), x = p.x - out[0] * 1.6, z = p.z - out[1] * 1.6;
    if (Math.hypot(x - land.x, z - land.z) < 6) continue;
    cranes.push({ x, z, yaw: Math.atan2(-out[0], -out[1]), spot: spot(x - out[0] * 2.2, z - out[1] * 2.2, Math.atan2(-out[0], -out[1]), 'crane') });
  }
  // the freight on the apron: more where more routes come in, in piles by the cranes and the warehouses' doors
  const routes = town.routes | 0, piles = [];
  if (Q) {
    const n = 3 + level * 3 + routes * 4;
    for (let k = 0; k < n; k++) {
      const f = hrand(key, 61, k), p = qLine(f), back = 3.2 + hrand(key, 62, k) * 3.2;
      const x = p.x - out[0] * back + p.ax * (hrand(key, 63, k) - 0.5) * 1.5, z = p.z - out[1] * back + p.az * (hrand(key, 63, k) - 0.5) * 1.5;
      if (Math.hypot(x - land.x, z - land.z) < 3.5 || cranes.some((c) => Math.hypot(c.x - x, c.z - z) < 2.6)) continue;
      piles.push({ x, z, yaw: Math.atan2(p.ax, p.az) + (hrand(key, 64, k) < 0.5 ? 0 : 0.2), kind: ['crate', 'barrel', 'sacks', 'crate'][Math.floor(hrand(key, 65, k) * 4)], stack: 1 + Math.floor(hrand(key, 66, k) * Math.min(3, 1 + level / 2)) });
    }
  }
  // the square's stalls: set out round its edge by day (a seller behind each), more as the town grows
  const stalls = [];
  {
    const n = [0, 0, 2, 4, 6, 8][level];
    for (let k = 0; k < n; k++) {
      const a = aL + Math.PI * (0.62 + (k / Math.max(1, n)) * 0.76) + (k % 2 ? 1 : -1) * 0.04 + Math.PI * (k % 2), r = sqR - 1.6;
      const x = centre[0] + Math.cos(a) * r, z = centre[1] + Math.sin(a) * r, yaw = faceTo(x, z, centre[0], centre[1]) + Math.PI;
      if (walk[colAt(x, z)] !== 1) continue;
      const fwd = [-Math.sin(yaw), -Math.cos(yaw)];
      stalls.push({ x, z, yaw, k: Math.floor(hrand(key, 67, k) * 4), seller: spot(x - fwd[0] * 0.8, z - fwd[1] * 0.8, yaw, 'stall'), buyer: spot(x + fwd[0] * 1.3, z + fwd[1] * 1.3, yaw + Math.PI, 'buy') });
    }
  }
  // the port's own yard: the shipwrights at the hull on its slip, at the sawpit and the loft
  const Y = town.yard ?? null, wright = [];
  if (Y) {
    const f = [-Math.sin(Y.yaw), -Math.cos(Y.yaw)], rx = -f[1], rz = f[0];
    for (const [along, across] of [[3, 4.6], [3, -4.6], [7, 4.6], [-1, -4.6], [-4, -9.5], [-6, -12.5]]) {
      const x = Y.x + f[0] * along + rx * across, z = Y.z + f[1] * along + rz * across;
      if (terrainY(x, z) < 0.3) continue;
      const s = spot(x, z, across > 3 || across < -3 && across > -6 ? Math.atan2(rx * Math.sign(across), rz * Math.sign(across)) : Math.atan2(-f[0], -f[1]), 'yard');
      if (s >= 0) wright.push(s);
    }
  }
  // the tavern's room: places to stand and drink inside, behind its door
  const drinks = [];
  for (const t of lots.filter((l) => l.use === 'tavern')) {
    const [fx, fz] = t.front ?? [0, 1], sx = -fz, sz = fx;
    for (const [inn, side] of [[2.2, -1.1], [2.2, 1.2], [3.6, 0], [4.4, -1.4]]) {
      const x = t.door[0] - fx * (0.55 + inn) + sx * side, z = t.door[1] - fz * (0.55 + inn) + sz * side;
      if (x < t.box[0] + 0.5 || x > t.box[2] - 0.5 || z < t.box[1] + 0.5 || z > t.box[3] - 0.5) continue;
      spots.push({ x, z, yaw: Math.atan2(-sx * Math.sign(side || 1), -sz * Math.sign(side || 1)), kind: 'inside', c: spots[t.spot]?.c ?? -1, floor: t.floor, lot: t.li });
      drinks.push(spots.length - 1);
    }
  }
  // boats pulled up on the beach past the quay's ends, a washing line by some homes
  const beached = [];
  {
    const n = level <= 2 ? 3 : 2, side = [-dock.s, dock.c], half = Q ? Q.length / 2 + 6 : 8;
    for (let k = 0; k < n; k++) {
      const sgn = k % 2 ? -1 : 1, t = sgn * (half + 3 + 3.5 * (k >> 1)), bx = land.x + dock.c * 6 + side[0] * t, bz = land.z + dock.s * 6 + side[1] * t;
      // walk down to where the ground meets the water, and pull it up a metre and a half
      let x = bx, z = bz;
      for (let d = -10; d < 30; d += 0.5) { const y = terrainY(bx + dock.c * d, bz + dock.s * d); if (y < 0.15) { x = bx + dock.c * (d - 2.2); z = bz + dock.s * (d - 2.2); break; } }
      if (terrainY(x, z) > 1.4 || terrainY(x, z) < 0) continue;
      beached.push({ x, z, yaw: Math.atan2(-dock.c, -dock.s) + (hrand(key, 71, k) - 0.5) * 0.5, len: 3.4 + hrand(key, 72, k) * 1.4, tint: hrand(key, 73, k) });
    }
  }
  const washing = [];
  if (level >= 2) for (const l of lots) {
    if (l.use !== 'house' || hrand(key, 81, l.li) > 0.35) continue;
    const [fx, fz] = l.front ?? [0, 1], sx = -fz, sz = fx, w = Math.abs(sx) ? l.box[2] - l.box[0] : l.box[3] - l.box[1];
    // along the side of the house, a metre out from its wall
    const ox = sx * (w / 2 + 1.0), oz = sz * (w / 2 + 1.0), cxm = l.mid[0] + ox, czm = l.mid[1] + oz, len = Math.min(3.6, (Math.abs(fx) ? l.box[2] - l.box[0] : l.box[3] - l.box[1]));
    const a = [cxm - fx * len / 2, czm - fz * len / 2], b = [cxm + fx * len / 2, czm + fz * len / 2];
    if (walk[colAt(a[0], a[1])] !== 1 || walk[colAt(b[0], b[1])] !== 1) continue;
    washing.push({ a, b, seed: hrand(key, 82, l.li) });
  }
  const moreTrees = [];
  for (let k = 0; k < Math.max(0, level - 2) * 2; k++) {
    const a = aL + Math.PI * (0.25 + k * 0.5) + 0.3, x = centre[0] + Math.cos(a) * (sqR + 0.9), z = centre[1] + Math.sin(a) * (sqR + 0.9);
    if (walk[colAt(x, z)] === 1 && !benches.some((b) => Math.hypot(b.x - x, b.z - z) < 2)) moreTrees.push({ x, z, s: 0.7 + 0.25 * hrand(key, 91, k) });
  }
  const netSpot = nets ? spot(nets.x - across[0] * 0.9 * 0 - dock.c * 0.9, nets.z - dock.s * 0.9, Math.atan2(dock.c, dock.s), 'nets') : -1;
  const craneSpot = crane ? spot(crane.x - dock.c * 1.2, crane.z - dock.s * 1.2, Math.atan2(-dock.c, -dock.s), 'crane') : -1;
  // where a ship lies at this pier, to look at when one comes in
  const moor = mooringOf(isl);
  const watch = pierSpots.length ? pierSpots : quay;
  // a few spots for the children's games between the square and the quay, and on the streets
  const play = [...ring];
  for (let k = 0; k < 6; k++) {
    const a = hrand(key, 11, k) * TAU, r = sqR + 2 + hrand(key, 12, k) * 8, x = centre[0] + Math.cos(a) * r, z = centre[1] + Math.sin(a) * r;
    const s = spot(x, z, a, 'street');
    if (s >= 0) play.push(s);
  }
  // lamps: round the square by level, and along the way to the quay
  const lamps = [];
  {
    const n = [1, 2, 3, 4, 6][level - 1];
    for (let k = 0; k < n; k++) {
      const a = aL + Math.PI / 4 + (k / n) * TAU, x = centre[0] + Math.cos(a) * (sqR + 0.2), z = centre[1] + Math.sin(a) * (sqR + 0.2);
      if (walk[colAt(x, z)] || colAt(x, z) < 0) lamps.push([x, z]);
    }
    lamps.push([land.x + across[0] * 1.7 - dock.c * 0.5, land.z + across[1] * 1.7 - dock.s * 0.5]);
    // along the quay, every sixteen metres, a little in from its edge
    if (Q && level >= 3) for (let k = 0; k <= Math.floor(Q.length / 16); k++) { const p = qLine(k / Math.max(1, Math.floor(Q.length / 16))), x = p.x - out[0] * 1.2 + p.ax * 0.8, z = p.z - out[1] * 1.2 + p.az * 0.8; if (Math.hypot(x - land.x, z - land.z) > 3 && !cranes.some((c) => Math.hypot(c.x - x, c.z - z) < 2.5)) lamps.push([x, z]); }
  }
  const tree = level >= 2 ? (() => { const a = aL + Math.PI * 1.25, x = centre[0] + Math.cos(a) * (sqR + 0.2), z = centre[1] + Math.sin(a) * (sqR + 0.2); return { x, z, s: 0.75 + 0.15 * level / 5 }; })() : null;

  yield;
  // ---- the walk: breadth first over the free columns, a path between any two spots, pulled straight -----------
  const fields = new Map();
  function field(src) {
    if (fields.has(src)) return fields.get(src);
    const from = new Int32Array(W * H).fill(-2);
    const q = new Int32Array(W * H);
    let qh = 0, qt = 0;
    from[src] = -1; q[qt++] = src;
    while (qh < qt) {
      const i = q[qh++], gx = i % W, gz = (i / W) | 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = gx + dx, nz = gz + dz;
        if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
        const j = nx + nz * W;
        if (from[j] !== -2 || !walk[j]) continue;
        from[j] = i; q[qt++] = j;
      }
    }
    fields.set(src, from);
    return from;
  }
  /** True when the straight line between two points keeps to walkable columns (or the pier). */
  function clear(a, b) {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / 0.4);
    const ox = -(b[1] - a[1]) / (d || 1) * 0.5, oz = (b[0] - a[0]) / (d || 1) * 0.5;
    for (let k = 1; k < n; k++) {
      const x = a[0] + (b[0] - a[0]) * (k / n), z = a[1] + (b[1] - a[1]) * (k / n);
      for (const s of [0, 1, -1]) { const i = colAt(x + ox * s, z + oz * s); if (i < 0 || !walk[i]) return false; }
    }
    return true;
  }
  const paths = new Map();
  const pierRoot = [dock.x + dock.c * (dock.d0 + 1.2), dock.z + dock.s * (dock.d0 + 1.2)];
  /** The way over the free columns from spot a to spot b: [[x, z]…] and its length; on the pier along its middle. */
  function gridPath(a, b) {
    const k = `${a}>${b}`;
    if (paths.has(k)) return paths.get(k);
    const A = spots[a], B = spots[b];
    let pts;
    const from = field(A.c);
    const a0 = A.pier ? [land.x, land.z] : [A.x, A.z], b0 = B.pier ? [land.x, land.z] : [B.x, B.z];
    if (A.c !== B.c && from[B.c] === -2) pts = [a0, b0];   // cut off from it: straight (it never happens on a good town)
    else {
      const cells = [];
      for (let i = B.c; i >= 0; i = from[i]) cells.push(centreOf(i));
      cells.reverse();
      const raw = [a0, ...cells.slice(1, -1), b0];
      // pulled straight: each point goes to the furthest one it sees
      pts = [raw[0]];
      for (let i = 0; i < raw.length - 1;) {
        let j = raw.length - 1;
        while (j > i + 1 && !clear(raw[i], raw[j])) j--;
        pts.push(raw[j]); i = j;
      }
    }
    if (A.pier) pts.unshift([A.x, A.z], pierRoot);
    if (B.pier) pts.push(pierRoot, [B.x, B.z]);
    for (let i = pts.length - 1; i > 0; i--) if (Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) < 1e-3) pts.splice(i, 1);
    let length = 0;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) { length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); cum.push(length); }
    const out = { pts, cum, length };
    paths.set(k, out);
    return out;
  }

  yield;
  // ---- the streets: from each door to the square, and the square to the landing --------------------------------
  const sqSpot = spot(centre[0] + dirL[0] * 1.6, centre[1] + dirL[1] * 1.6, 0, 'centre');
  const landSpot = spot(land.x, land.z, Math.atan2(-dock.c, -dock.s), 'landing');
  const streets = [];
  if (sqSpot >= 0) {
    // the main street first, then the doors nearest the square; a later door joins the nearest street already laid
    // when that is much nearer than the square and the way there is clear, so the streets branch instead of
    // running each its own spoke to the middle
    const net = [];
    const lay = (pts) => { for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az))); for (let k = 0; k <= n; k++) net.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); } };
    if (landSpot >= 0) { const pts = gridPath(sqSpot, landSpot).pts; streets.push({ pts, w: [2.4, 3, 3.8, 4.4, 5][level - 1] ?? 2.4, main: true }); lay(pts); }
    const byNear = lots.filter((l) => l.spot >= 0).sort((a, b) => Math.hypot(spots[a.spot].x - centre[0], spots[a.spot].z - centre[1]) - Math.hypot(spots[b.spot].x - centre[0], spots[b.spot].z - centre[1]));
    for (const l of byNear) {
      const S = spots[l.spot], toSq = gridPath(l.spot, sqSpot);
      let best = null, bd = toSq.length * 0.6;
      for (const q of net) { const d = Math.hypot(q[0] - S.x, q[1] - S.z); if (d < bd && d > 1.2 && Math.hypot(q[0] - centre[0], q[1] - centre[1]) > sqR + 0.5 && clear([S.x, S.z], q)) { bd = d; best = q; } }
      const pts = best ? [[S.x, S.z], best] : toSq.pts;
      streets.push({ pts, w: [1.3, 1.5, 1.8, 2.1, 2.4][level - 1] ?? 1.3 }); lay(pts);
      yield;
    }
  }

  // ---- the walk on the streets: the drawn streets as a graph; a spot steps onto its nearest point it sees -------
  const gKey = (p) => `${Math.round(p[0] * 20)},${Math.round(p[1] * 20)}`;
  const gNodes = [], gIndex = new Map(), gAdj = [];
  const gNode = (p) => { const k = gKey(p); let i = gIndex.get(k); if (i === undefined) { i = gNodes.length; gIndex.set(k, i); gNodes.push([p[0], p[1]]); gAdj.push([]); } return i; };
  const gLink = (a, b) => { if (a === b) return; const d = Math.hypot(gNodes[a][0] - gNodes[b][0], gNodes[a][1] - gNodes[b][1]); gAdj[a].push([b, d]); gAdj[b].push([a, d]); };
  for (const st of streets) {
    // each street sampled every metre, so a branch that joins another mid-way (at one of its samples) is linked there
    let prev = -1;
    for (let i = 1; i < st.pts.length; i++) {
      const [ax, az] = st.pts[i - 1], [bx, bz] = st.pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) { const q = gNode([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); if (prev >= 0) gLink(prev, q); prev = q; }
    }
  }
  // the square is open ground: every street's end on it is linked to the square's own spot
  if (sqSpot >= 0) { const c = gNode([spots[sqSpot].x, spots[sqSpot].z]); for (let i = 0; i < gNodes.length; i++) if (i !== c && Math.hypot(gNodes[i][0] - centre[0], gNodes[i][1] - centre[1]) < sqR + 1.2) gLink(c, i); }
  const gFrom = new Map();
  function gDijkstra(src) {
    if (gFrom.has(src)) return gFrom.get(src);
    const n = gNodes.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    dist[src] = 0;
    // a binary heap of [distance, node]
    const heap = [[0, src]];
    const push = (e) => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [du, u] = pop();
      if (done[u]) continue;
      done[u] = 1;
      for (const [v, d] of gAdj[u]) if (du + d < dist[v]) { dist[v] = du + d; prev[v] = u; push([dist[v], v]); }
    }
    const out = { dist, prev }; gFrom.set(src, out); return out;
  }
  const gOn = new Map();
  /** The street point a spot steps onto: the nearest one in a clear straight line (within 14 m), or -1. */
  function gEntry(si) {
    if (gOn.has(si)) return gOn.get(si);
    const S = spots[si], p = S.pier ? [land.x, land.z] : [S.x, S.z];
    let best = -1, bd = 14;
    for (let i = 0; i < gNodes.length; i++) { const d = Math.hypot(gNodes[i][0] - p[0], gNodes[i][1] - p[1]); if (d < bd && (d < 0.6 || clear(p, gNodes[i]))) { bd = d; best = i; } }
    gOn.set(si, best); return best;
  }
  const walks = new Map();
  /** The way a person walks from spot a to spot b: along the drawn streets where both reach them, else over the free columns. */
  function path(a, b) {
    const k = `${a}>${b}`;
    if (walks.has(k)) return walks.get(k);
    const A = spots[a], B = spots[b], ea = gEntry(a), eb = gEntry(b);
    let out = null;
    if (A && B && ea >= 0 && eb >= 0 && a !== b) {
      const D = gDijkstra(ea);
      if (Number.isFinite(D.dist[eb])) {
        const chain = [];
        for (let i = eb; i >= 0; i = D.prev[i]) { chain.push(gNodes[i]); if (i === ea) break; }
        chain.reverse();
        const a0 = A.pier ? [land.x, land.z] : [A.x, A.z], b0 = B.pier ? [land.x, land.z] : [B.x, B.z];
        const raw = [a0, ...chain, b0];
        // only the bends kept: points along a straight run dropped
        let pts = [raw[0]];
        for (let i = 1; i < raw.length - 1; i++) {
          const p = pts[pts.length - 1], q = raw[i], r = raw[i + 1];
          const c1 = Math.atan2(q[1] - p[1], q[0] - p[0]), c2 = Math.atan2(r[1] - q[1], r[0] - q[0]);
          const turn = Math.abs(Math.atan2(Math.sin(c2 - c1), Math.cos(c2 - c1)));
          if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 1e-3 && turn > 0.05) pts.push(q);
        }
        pts.push(raw[raw.length - 1]);
        if (A.pier) pts.unshift([A.x, A.z], pierRoot);
        if (B.pier) pts.push(pierRoot, [B.x, B.z]);
        for (let i = pts.length - 1; i > 0; i--) if (Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) < 1e-3) pts.splice(i, 1);
        let length = 0; const cum = [0];
        for (let i = 1; i < pts.length; i++) { length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); cum.push(length); }
        // a street walk much longer than the way across is not taken (a spot on the open quay, a bench by the square)
        const g = gridPath(a, b);
        out = length < g.length * 1.6 + 6 ? { pts, cum, length } : g;
      }
    }
    out ??= gridPath(a, b);
    walks.set(k, out);
    return out;
  }

  yield;
  // ---- the people: a role, a home and a look each -----------------------------------------------------------------
  const N = Math.max(0, town.people | 0);
  const order = ['porter', 'seller', fishing ? 'fisher' : 'walker', 'elder'];
  if (byUse('tavern').length) order.push('keeper');
  if (byUse('smithy').length) order.push('smith');
  order.push('sweeper', 'child', 'walker', 'porter', 'child', 'walker');
  if (crane) order.push('crane');
  if (byUse('tower').length) order.push('guard');
  if (byUse('market').length) order.push('seller');
  if (fishing) order.push('fisher');
  // the port's own trades: a man at each crane, a seller at each stall, the shipwrights at the yard, the tavern's regulars
  for (let k = 1; k < cranes.length; k++) order.push('crane', 'porter');
  for (let k = 0; k < stalls.length; k++) order.push('seller');
  if (wright.length) order.push('wright', 'wright', 'wright');
  if (drinks.length) order.push('drinker', 'drinker');
  if (fishSpots.length) order.push('fisher');
  const fill = ['walker', 'child', 'walker', 'elder', 'porter', 'walker', 'child', 'walker'];
  const homes = lots.filter((l) => l.use === 'house' && l.spot >= 0);
  const anyHome = homes.length ? homes : lots.filter((l) => l.spot >= 0);
  const roles = [];
  for (let i = 0; i < N; i++) {
    let role = order[i] ?? fill[i % fill.length];
    if (role === 'child' && level < 2 && i < 4) role = 'walker';
    const h = (k) => hrand(key, 100 + i, k);
    const home = role === 'keeper' ? byUse('tavern')[0] : role === 'smith' ? byUse('smithy')[0] : anyHome[(i * 7 + (h(0) * 3 | 0)) % Math.max(1, anyHome.length)];
    const child = role === 'child';
    roles.push({
      i, role, child, home: home?.spot ?? sqSpot,
      // the look: body, height, girth, clothes, a hat
      body: h(1) < 0.5 ? 0 : 1, height: child ? 1.05 + h(2) * 0.3 : 1.55 + h(2) * 0.3, girth: 0.88 + h(3) * 0.34,
      coat: h(4), legs: h(5), skin: h(6), hair: h(7), hat: h(8), dress: !child && h(9) < 0.35, apron: role === 'keeper' || role === 'smith' || role === 'seller',
      pace: child ? 1.7 + h(10) * 0.4 : 0.95 + h(10) * 0.4, lane: (h(11) - 0.5) * 0.5,
    });
  }

  const plan = {
    id: town.id, key, level, style: town.style, name: town.name ?? '', isl, centre, sqR, dirL, land, head, dock, moor, fishing,
    grid: { gx0, gz0, W, H, walk }, spots, lots, roles, ring, benches, board, boardSpot, market, quay, pierSpots, watch,
    crates, crane, craneSpot, nets, netSpot, play, lamps, tree, streets, sqSpot, landSpot, heightAt,
    quayLine, quayY: QUAY_Y, out, cranes, piles, stalls, wright, drinks, fishSpots, beached, washing, moreTrees, yard: Y,
    /** True where a person may stand: a street, the square, the quay (not a lot, the water or what the two built). */
    free: (x, z) => { const i = colAt(x, z); return i >= 0 && walk[i] === 1; },
    sells: town.sells ?? [], buys: town.buys ?? [], post: town.post ?? null, path, byUse,
    /** The columns the town keeps clear of plants: its lots, the square and the streets. */
    clearCols() {
      const out = new Set(lotOf.keys()), sq = Math.max(2, Math.ceil((sqR + 1) / CELL));
      for (let dz = -sq; dz <= sq; dz++) for (let dx = -sq; dx <= sq; dx++) out.add(`${cx + dx},${cz + dz}`);
      // the quay's apron, a few metres in from its edge
      for (const p of quayLine) for (let d = -1; d <= 7; d += 1.5) { const [gx, gz] = columnOf(p.x - Q.out[0] * d, p.z - Q.out[1] * d); out.add(`${gx},${gz}`); }
      // the port's yard: its slip, the staging and the shed beside it
      if (Y) { const f = [-Math.sin(Y.yaw), -Math.cos(Y.yaw)], rx = -f[1], rz = f[0]; for (let a = -12; a <= 12; a += 1.5) for (let c = -14; c <= 7; c += 1.5) { const [gx, gz] = columnOf(Y.x + f[0] * a + rx * c, Y.z + f[1] * a + rz * c); out.add(`${gx},${gz}`); } }
      for (const s of streets) for (let i = 1; i < s.pts.length; i++) {
        const [ax, az] = s.pts[i - 1], [bx, bz] = s.pts[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1);
        for (let k = 0; k <= n; k++) { const [gx, gz] = columnOf(ax + (bx - ax) * k / n, az + (bz - az) * k / n); out.add(`${gx},${gz}`); }
      }
      return out;
    },
  };
  return plan;
}

// ---- the places things go: the board's papers, the market's goods and tags, the landing's sign ----------------------
// Each is a pure function of the plan and the ground (`g(x, z)` → the height), so the game, the world and the tests
// agree where a paper hangs. An anchor's `yaw` is the turn about y that faces a +z-facing plate the way it reads.

export const BOARD_SLOTS = 7, MARKET_SLOTS = 5;
/** A paper on the board: width and height in metres. */
export const PAPER = { w: 0.34, h: 0.42 };
/** A price tag on the market: width and height in metres. */
export const TAG = { w: 0.2, h: 0.13 };

// the frame of a thing at (x, z) turned by yaw: local (lx, lz) → world (x, z); its face looks along local −z
const frameOf = (x, z, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); return (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c]; };

/**
 * The freight board's seven places for a paper, four above and three below, on its face:
 * [{ i, pos: [x, y, z] (the paper's middle), yaw, normal: [x, y, z], tilt (a little askew, about its normal), w, h }].
 */
export function boardSlots(plan, g = terrainY) {
  const { x, z, yaw } = plan.board, y = g(x, z), at = frameOf(x, z, yaw);
  const out = [];
  for (let i = 0; i < BOARD_SLOTS; i++) {
    const top = i < 4, u = top ? -0.6 + i * 0.4 : -0.42 + (i - 4) * 0.42, v = top ? 1.64 : 1.15;  // clear of the posts at ±0.79
    const [px, pz] = at(-u, -0.046);  // slot 0 at the reader's left
    out.push({ i, pos: [px, y + v, pz], yaw: yaw + Math.PI, normal: [-Math.sin(yaw), 0, -Math.cos(yaw)], tilt: (hrand(plan.key, i, 71) - 0.5) * 0.1, w: PAPER.w, h: PAPER.h });
  }
  return out;
}

/**
 * The market's places: five for what it sells (on the counter, or the table's front), five for what it buys (on the
 * shelf above the counter, or the table's riser), each with its tag; and the scales one puts down what one sells on.
 * { kind, sells: [{ i, pos (where the good sits, its foot), yaw, tag: { pos, yaw, lean, w, h } }], buys: [...],
 *   scales: { pos (the pan's top), yaw, foot } }.
 */
export function marketSlots(plan, g = terrainY) {
  const M = plan.market, y = g(M.x, M.z), at = frameOf(M.x, M.z, M.yaw), face = M.yaw + Math.PI;
  const place = (lx, lz, py, tx, tz, ty, lean, i) => {
    const [px, pz] = at(lx, lz), [qx, qz] = at(tx, tz);
    return { i, pos: [px, py, pz], yaw: face, tag: { pos: [qx, ty, qz], yaw: face, lean, w: TAG.w, h: TAG.h } };
  };
  const sells = [], buys = [];
  let scales;
  if (M.kind === 'stall') {
    for (let k = 0; k < MARKET_SLOTS; k++) {
      const u = 0.96 - k * 0.48;  // place 0 at the buyer's left
      sells.push(place(u, -0.5, y + 0.96, u, -0.8, y + 0.96 + TAG.h / 2, -0.35, k));
      buys.push(place(u, -0.52, y + 1.6, u, -0.68, y + 1.5, 0, k));
    }
    const [sx, sz] = at(-1.6, -0.45);  // the scales at the buyer's right
    scales = { pos: [sx, y + 0.98, sz], yaw: face, foot: [sx, y, sz] };
  } else {
    for (let k = 0; k < MARKET_SLOTS; k++) {
      const u = 0.8 - k * 0.4;
      sells.push(place(u, -0.4, y + 0.79, u, -0.61, y + 0.79 + TAG.h / 2, -0.35, k));
      buys.push(place(u, 0.1, y + 0.97, u, -0.1, y + 0.97 + TAG.h / 2, -0.35, k));  // on the riser, the tag before the good
    }
    const [sx, sz] = at(-1.45, -0.2);
    scales = { pos: [sx, y + 0.85, sz], yaw: face, foot: [sx, y, sz] };
  }
  return { kind: M.kind, sells, buys, scales };
}

/**
 * The sign with the settlement's name at its landing: two posts beside the pier's root, the board across them facing
 * the sea (its back, which says the same, faces the street). { pos (the board's middle), yaw, w, h, posts: [[x, z], [x, z]] }.
 */
export function landingSign(plan, g = terrainY) {
  const d = plan.dock, side = [-d.s, d.c];
  // the side of the pier's root that is higher (drier) ground
  const try_ = (k) => { const x = plan.land.x - d.c * 1.4 + side[0] * k * 2.8, z = plan.land.z - d.s * 1.4 + side[1] * k * 2.8; return { x, z, y: g(x, z) }; };
  const a = try_(1), b = try_(-1), p = a.y >= b.y ? a : b;
  const w = Math.min(2.2, 0.55 + 0.13 * Math.max(4, (plan.name || '').length)), h = 0.42, y = Math.max(p.y, 0.3);
  return {
    pos: [p.x, y + 1.75, p.z], yaw: Math.atan2(d.c, d.s), w, h,
    posts: [-1, 1].map((k) => [p.x + side[0] * k * (w / 2 - 0.1), p.z + side[1] * k * (w / 2 - 0.1)]), foot: y,
  };
}

// ---- the people's day ------------------------------------------------------------------------------------------

/** The part of the day at phase p: 'night' (indoors), 'morning', 'work', 'noon', 'evening' (the square and the tavern), 'late'. */
export function partOf(p) {
  if (p < 0.035 || p >= 0.93) return 'night';
  if (p < 0.09) return 'morning';
  if (p >= 0.42 && p < 0.48) return 'noon';
  if (p < 0.74) return 'work';
  if (p < 0.88) return 'evening';
  return 'late';
}

/**
 * Where person i of a town means to be during turn k: { s (a spot), act, inside, carry }. Pure: from the clock at
 * the turn's start, the weather over the square then, whether a ship lay at the pier then (`ships(t)`), the role
 * and a hash.
 */
export function aimOf(plan, i, k, ships = null) {
  const memo = plan.aims ??= new Map(), key = i * 1e7 + k;
  if (memo.has(key)) return memo.get(key);
  if (memo.size > 6000) memo.clear();
  const a = aimNow(plan, i, k, ships);
  memo.set(key, a);
  return a;
}
function aimNow(plan, i, k, ships) {
  const R = plan.roles[i], t = k * SLOT, p = phaseOf(t), part = partOf(p);
  const h = (n) => hrand(plan.key, i, k, n);
  const pick = (list, n = 0) => (list.length ? list[Math.floor(h(20 + n) * list.length) % list.length] : -1);
  const home = { s: R.home, act: 'stand', inside: true };
  // a squall over the square: under a roof, at home if it is near, else at the nearest door
  const wx = weatherAt(plan.centre[0], plan.centre[1], t);
  if (wx.storm > 0.3 || wx.rain > 0.6) return R.role === 'keeper' ? { s: R.home, act: 'wipe' } : home;
  if (part === 'night') return R.role === 'keeper' && p >= 0.93 && p < 0.96 ? { s: R.home, act: 'wipe' } : home;
  if (R.child && (part === 'late' || (part === 'evening' && p > 0.82))) return home;
  if (part === 'late') {
    if (R.role === 'keeper') return { s: R.home, act: 'wipe' };
    if (plan.drinks.length && !R.child && (R.role === 'drinker' || h(1) < 0.25)) return { s: plan.drinks[(i + k) % plan.drinks.length], act: 'drink' };
    const tav = plan.byUse('tavern')[0];
    if (tav && h(1) < 0.3) return { s: tav.spot, act: 'chat' };
    return home;
  }
  if (part === 'morning') {
    // out of the door at a staggered moment, then the morning's errands where they can be seen: the step swept,
    // water fetched from the well, a word on the square, the children already at their games
    if (p < 0.04 + h(3) * 0.025) return { s: R.home, act: 'stand', inside: h(2) < 0.6 };
    if (R.child) return { s: pick(plan.play, 7), act: 'play' };
    const u = h(2);
    if (u < 0.28) return { s: R.home, act: 'sweep' };
    if (u < 0.55) return { s: pick(plan.ring, 8), act: 'carry', carry: true };
    if (u < 0.8) return { s: pick(plan.ring, 9), act: 'chat' };
    return { s: R.home, act: 'stand' };
  }
  // a ship at the pier: the porters go down to it, and a few others come to look
  const shipIn = ships ? ships(t) : false;
  if (shipIn && !R.child && (R.role === 'porter' || R.role === 'crane' || (R.role !== 'seller' && R.role !== 'keeper' && R.role !== 'smith' && R.role !== 'wright' && h(4) < 0.4))) {
    if (R.role === 'crane' && plan.cranes.length) return { s: plan.cranes[i % plan.cranes.length].spot, act: 'haul' };
    if (R.role === 'porter') return k % 2 ? { s: pick(plan.quay, 1), act: 'carry', carry: true } : { s: pick(plan.watch, 2), act: 'haul' };
    return { s: pick(plan.watch, 3), act: h(5) < 0.3 ? 'wave' : 'watch' };
  }
  const tav = plan.byUse('tavern')[0];
  if (part === 'noon' && !R.child && R.role !== 'seller' && R.role !== 'keeper' && h(6) < 0.5) return { s: tav ? tav.spot : pick(plan.ring, 4), act: 'chat' };
  if (part === 'evening') {
    if (R.role === 'keeper') return { s: R.home, act: 'wipe' };
    if (plan.drinks.length && !R.child && (R.role === 'drinker' || h(7) > 0.8)) return { s: plan.drinks[(i + k) % plan.drinks.length], act: 'drink' };
    if (R.role === 'elder' || h(7) < 0.25) { const b = plan.benches[i % Math.max(1, plan.benches.length)]; if (b?.seats.length) return { s: b.seats[(i >> 1) % b.seats.length], act: 'sit' }; }
    if (R.child) return { s: pick(plan.play, 5), act: 'play' };
    if (tav && h(8) < 0.35) return { s: tav.spot, act: 'chat' };
    if (h(9) < 0.2) return { s: pick(plan.watch, 6), act: 'watch' };
    return { s: pick(plan.ring, 7), act: 'chat' };
  }
  // the working day, by role
  const wh = plan.byUse('warehouse')[0];
  switch (R.role) {
    case 'porter': {
      // between the warehouses' doors, the piles on the quay and the cranes
      const whs = plan.byUse('warehouse'), w = whs.length ? whs[(i + k) % whs.length] : wh;
      if (k % 2) return { s: w ? w.spot : pick(plan.quay, 8), act: 'stand', carry: true };
      return plan.cranes.length && h(9) < 0.4 ? { s: plan.cranes[(i + k) % plan.cranes.length].spot, act: 'haul' } : { s: pick(plan.quay, 9), act: 'haul' };
    }
    case 'crane': return { s: plan.cranes.length ? plan.cranes[i % plan.cranes.length].spot : plan.craneSpot >= 0 ? plan.craneSpot : pick(plan.quay, 10), act: 'haul' };
    case 'seller': {
      // the first seller keeps the market; the others a stall on the square each (the stalls are put away at night)
      const n = plan.roles.slice(0, i).filter((r) => r.role === 'seller').length;
      if (n > 0 && plan.stalls.length) { const st = plan.stalls[(n - 1) % plan.stalls.length]; return { s: st.seller, act: 'sell' }; }
      return h(10) < 0.15 && wh ? { s: wh.spot, act: 'stand', carry: true } : { s: plan.market.seller, act: 'sell' };
    }
    case 'wright': return plan.wright.length ? { s: plan.wright[(i + (k >> 2)) % plan.wright.length], act: h(19) < 0.7 ? 'caulk' : 'hammer' } : { s: pick(plan.quay, 18), act: 'haul' };
    case 'drinker': return part === 'noon' && plan.drinks.length ? { s: plan.drinks[i % plan.drinks.length], act: 'drink' } : { s: pick(plan.ring, 19), act: 'chat' };
    case 'keeper': return { s: R.home, act: 'wipe' };
    case 'smith': return { s: R.home, act: 'hammer' };
    case 'fisher': return p < 0.3 || plan.netSpot < 0 ? { s: pick([...plan.pierSpots, ...plan.fishSpots].length ? [...plan.pierSpots, ...plan.fishSpots] : plan.quay, 11), act: 'fish' } : { s: plan.netSpot, act: 'mend' };
    case 'sweeper': return { s: pick(plan.ring, 12), act: 'sweep' };
    case 'elder': { const b = plan.benches[0]; return b?.seats.length && h(13) < 0.75 ? { s: b.seats[i % b.seats.length], act: 'sit' } : { s: pick(plan.ring, 13), act: 'chat' }; }
    case 'child': return { s: pick(plan.play, 14), act: 'play' };
    case 'guard': { const tw = plan.byUse('tower')[0]; return { s: tw ? tw.spot : pick(plan.ring, 15), act: 'watch' }; }
    default: {
      const r = h(15);
      if (r < 0.2) return { s: plan.stalls.length && r < 0.12 ? plan.stalls[(i + k) % plan.stalls.length].buyer : plan.market.buyer, act: 'stand' };
      if (r < 0.32 && plan.boardSpot >= 0) return { s: plan.boardSpot, act: 'read' };
      if (r < 0.55) return { s: pick(plan.ring, 16), act: 'chat' };
      if (r < 0.7) return { s: pick(plan.quay, 17), act: 'watch' };
      const l = plan.lots[Math.floor(h(18) * plan.lots.length)];
      return { s: l?.spot >= 0 ? l.spot : R.home, act: 'stand' };
    }
  }
}
/** A small offset round a spot shared by many (the square, the quay), so two people never stand in one place. */
function jitter(plan, i, k, s) {
  const S = plan.spots[s];
  if (!S || S.kind === 'seat' || S.kind === 'stall' || S.kind === 'door' || S.kind === 'inside') return [0, 0];
  const a = hrand(plan.key, i, k, 31) * TAU, r = 0.35 + 0.45 * hrand(plan.key, i, k, 32);
  return S.kind === 'pier' ? [Math.cos(a) * 0.3, Math.sin(a) * 0.3] : [Math.cos(a) * r, Math.sin(a) * r];
}

/**
 * Where person i is at the clock: { x, y, z, yaw, moving, speed, act, inside, carry, role, child }. A pure function
 * of the plan (the town and the seed), i and the clock; `ships(t)` says whether a ship lay at the pier at t.
 */
export function folkAt(plan, i, clock, { ships = null } = {}) {
  const R = plan.roles[i], k = Math.floor(clock / SLOT), tau = clock - k * SLOT;
  const A = aimOf(plan, i, k - 1, ships), B = aimOf(plan, i, k, ships);
  const jA = jitter(plan, i, k - 1, A.s), jB = jitter(plan, i, k, B.s);
  const SA = plan.spots[A.s] ?? plan.spots[0], SB = plan.spots[B.s] ?? SA;
  const out = { role: R.role, child: R.child, act: B.act, inside: false, carry: !!B.carry, moving: false, speed: 0 };
  const settle = (S, j, aim) => {
    out.x = S.x + j[0]; out.z = S.z + j[1]; out.yaw = S.yaw; out.inside = !!aim.inside; out.act = aim.act; out.carry = aim.act === 'carry';
    if (S.floor != null) out.floorY = S.floor;
    if (aim.act === 'watch' || aim.act === 'wave') out.yaw = Math.atan2(-(plan.moor.x - out.x), -(plan.moor.z - out.z));
  };
  if (A.s === B.s && Math.hypot(jA[0] - jB[0], jA[1] - jB[1]) < 1e-6) settle(SB, jB, B);
  else {
    const P = plan.path(A.s, B.s), delay = hrand(plan.key, i, k, 40) * Math.min(12, SLOT * 0.3);
    let v = R.pace;
    const room = SLOT - 2 - delay;
    if (P.length / v > room) v = Math.min(3.2, P.length / Math.max(1, room));
    const s = (tau - delay) * v;
    if (s <= 0) settle(SA, jA, A);
    else if (s >= P.length) settle(SB, jB, B);
    else {
      // along the path, the jitter eased from the start's to the end's, kept to the person's side of the street
      let n = 1;
      while (n < P.cum.length - 1 && P.cum[n] < s) n++;
      const a = P.pts[n - 1], b = P.pts[n], seg = P.cum[n] - P.cum[n - 1] || 1, f = (s - P.cum[n - 1]) / seg;
      const dx = (b[0] - a[0]) / seg, dz = (b[1] - a[1]) / seg;
      const fa = Math.max(0, 1 - s / 2), fb = Math.max(0, 1 - (P.length - s) / 2), mid = Math.min(1, s / 2, (P.length - s) / 2);
      out.x = a[0] + (b[0] - a[0]) * f + jA[0] * fa + jB[0] * fb - dz * R.lane * mid;
      out.z = a[1] + (b[1] - a[1]) * f + jA[1] * fa + jB[1] * fb + dx * R.lane * mid;
      out.yaw = Math.atan2(-dx, -dz);
      out.moving = true; out.speed = v; out.act = 'walk';
      out.carry = !!B.carry;
    }
  }
  // the little movement of who works on one spot: the sweeper's few steps, the children's running about
  if (!out.moving && !out.inside && (out.act === 'sweep' || out.act === 'play')) {
    // a figure of eight round the spot, shrunk where it would reach into a lot
    const play = out.act === 'play', u = clock * (play ? 0.9 : 0.22) + i * 1.7;
    let r = play ? 1.6 : 0.8;
    const px = Math.cos(u), pz = Math.sin(u * 1.3);
    while (r > 0.1 && !plan.free(out.x + px * (r + 0.3), out.z + pz * (r + 0.3))) r *= 0.6;
    out.x += px * r; out.z += pz * r;
    out.yaw = Math.atan2(Math.sin(u), -Math.cos(u * 1.3) * 1.3);
    if (play) { out.moving = true; out.speed = 2.2; } else out.speed = 0.3;
  }
  out.y = out.floorY ?? plan.heightAt(out.x, out.z);
  delete out.floorY;
  return out;
}
