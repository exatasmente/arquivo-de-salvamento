// Walking aboard, in the ship's frame (x to starboard, y up from the waterline, z aft; metres). The deck inside its
// rails, the houses, the rooms below, and the ways between them (companionways, a trunk's steps, ladders, doors)
// are areas; a step lands in the area that holds it at the height of the feet, slides along a rail or a wall, and
// is pushed round what stands in the way. At a gap in the rail one steps off: the feet come back marked `off`.
//
//   const nav = shipNav(design, sol, { lines, anchors })
//   nav.step(prev, next, { t }) → [x, y, z] (with .off = true past the rail at a gap)
//   nav.inside(feet) → { room, use, level } below deck, { house, style } in a house, or null on deck
//   nav.stand(x, z, y) → the height to stand at there for feet near y, or null
//   nav.clear(x, z, y) → true where a walker's middle may be exactly (nothing in the way, not pushed)
//   nav.headroom(feet) → metres from the feet up to the ceiling or roof over them (Infinity on deck)
//   nav.eyeRoom(feet, eye = 1.62) → { side, up }: the eye's room from the hull's side and from the ceiling, below deck
//   nav.furniture → [{ kind, room, x0, x1, z0, z1, y0, y1 }] below deck, each one the feet keep R from
import { linesOf } from './lines.js';
import { houseShapes } from './house.js';
import { holesOf } from './gear.js';
import { shipPlan, R, STEP } from './plan.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TOL = 0.16;   // how far a step may be moved back into an area (a rail, a wall) and still count as in it

/** Is (x, z) inside an obstacle (grown by R), and where is the nearest point outside it. */
function hit(o, x, z, pad = 0) {
  if (o.kind === 'circle') {
    const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), r = o.r + R + pad;
    if (d >= r) return null;
    return d < 1e-6 ? [o.x + r, z] : [o.x + (dx / d) * r, o.z + (dz / d) * r];
  }
  if (o.kind === 'box') {
    const x0 = o.x0 - R - pad, x1 = o.x1 + R + pad, z0 = o.z0 - R - pad, z1 = o.z1 + R + pad;
    if (x <= x0 || x >= x1 || z <= z0 || z >= z1) return null;
    const c = [[x0 - x, 0], [x1 - x, 0], [0, z0 - z], [0, z1 - z]].sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]))[0];
    return [x + c[0] + Math.sign(c[0]) * 1e-4, z + c[1] + Math.sign(c[1]) * 1e-4];
  }
  if (o.kind === 'house') {
    const H = o.H;
    if (z <= H.zA - R - pad || z >= H.zB + R + pad) return null;
    // (the widest the house is within R along it, so a rounded front's corner is kept R away too)
    let h = 0;
    for (const dz of [-R, -R / 2, 0, R / 2, R]) h = Math.max(h, H.half(clamp(z + dz, H.zA + 1e-3, H.zB - 1e-3)));
    h += R + pad;
    if (Math.abs(x) >= h) return null;
    const opts = [[Math.sign(x || 1) * h - x, 0], [0, H.zA - R - z], [0, H.zB + R - z]];
    const c = opts.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]))[0];
    return [x + c[0] + Math.sign(c[0]) * 1e-4, z + c[1] + Math.sign(c[1]) * 1e-4];
  }
  return null;
}

// The walking grids of areas met before, by what makes them (see gridSig): the mending walks a ship again after
// each change of a stair or a door, and most of its areas are as they were. (The grids are never changed once made.)
const GRIDS = new Map();
let nextGrid = 1;
const JOINS = new Map();
/** The pieces of a grid: each free cell's piece (lc), and how many (nc). */
function piecesOf(g) {
  const lc = new Int32Array(g.nx * g.nz).fill(-1);
  let nc = 0;
  for (let q = 0; q < g.ok.length; q++) {
    if (!g.ok[q] || lc[q] >= 0) continue;
    const id = nc++;
    lc[q] = id;
    const todo = [q];
    while (todo.length) {
      const p = todo.pop(), k = p % g.nx, m = (p - k) / g.nx;
      for (const [dk, dm] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const kk = k + dk, mm = m + dm;
        if (kk < 0 || mm < 0 || kk >= g.nx || mm >= g.nz) continue;
        const n = mm * g.nx + kk;
        if (g.ok[n] && lc[n] < 0 && Math.abs(g.y[n] - g.y[p]) <= STEP) { lc[n] = id; todo.push(n); }
      }
    }
  }
  return { lc, nc };
}
/** Which pieces of grids A and B meet (cells within TOL and a little, a step's height apart): [a0, b0, a1, b1…]. */
function joinsOf(A, B, cell) {
  const key = A.id < B.id ? `${A.id}:${B.id}` : `${B.id}:${A.id}`;
  const was = JOINS.get(key);
  if (was) return A.id < B.id ? was : swap(was);
  const reachC = Math.floor((TOL + 0.09) / cell), seen = new Set(), out = [];
  const ka = Math.max(A.k0, B.k0 - reachC), kb = Math.min(A.k0 + A.nx - 1, B.k0 + B.nx - 1 + reachC);
  const ma = Math.max(A.m0, B.m0 - reachC), mb = Math.min(A.m0 + A.nz - 1, B.m0 + B.nz - 1 + reachC);
  if (ka <= kb && ma <= mb) for (let M = ma; M <= mb; M++) for (let Kx = ka; Kx <= kb; Kx++) {
    const qa = (M - A.m0) * A.nx + (Kx - A.k0);
    if (!A.ok[qa]) continue;
    for (let dm = -reachC; dm <= reachC; dm++) for (let dk = -reachC; dk <= reachC; dk++) {
      if ((dk * dk + dm * dm) * cell * cell > (TOL + 0.09) ** 2) continue;
      const kk = Kx + dk - B.k0, mm = M + dm - B.m0;
      if (kk < 0 || mm < 0 || kk >= B.nx || mm >= B.nz) continue;
      const qb = mm * B.nx + kk;
      if (B.ok[qb] && Math.abs(B.y[qb] - A.y[qa]) <= STEP) { const k = A.lc[qa] * 1048576 + B.lc[qb]; if (!seen.has(k)) { seen.add(k); out.push(A.lc[qa], B.lc[qb]); } }
    }
  }
  if (JOINS.size >= 20000) JOINS.delete(JOINS.keys().next().value);
  JOINS.set(key, A.id < B.id ? out : swap(out));
  return out;
}
const swap = (p) => { const o = new Array(p.length); for (let k = 0; k < p.length; k += 2) { o[k] = p[k + 1]; o[k + 1] = p[k]; } return o; };
const q4 = (v) => (Number.isFinite(v) ? Math.round(v * 1e4) : String(v));
/** What an area's grid is made of, as a string: its kind, bounds, width and floor along it, what stands in it. */
function gridSig(a, cell) {
  const out = [a.kind, cell];
  let z0, z1;
  if (a.box) { out.push(...a.box.map(q4)); z0 = a.box[2]; z1 = a.box[3]; } else { z0 = a.z0; z1 = a.z1; out.push(q4(z0), q4(z1)); }
  const xs = a.box ? [a.box[0], (a.box[0] + a.box[1]) / 2, a.box[1]] : [0];
  for (let z = z0; z <= z1 + 1e-9; z += 0.2) {
    out.push(a.box ? (a.clip ? q4(a.clip(z)) : 'n') : q4(a.halfAt(z)));
    for (const x of xs) out.push(q4(a.y(x, z)));
  }
  out.push(q4(a.y(xs[0], z1)), q4(a.y(xs[xs.length - 1], z1)));
  for (const o of a.obs) {
    if (o.kind === 'circle') out.push('c', q4(o.x), q4(o.z), q4(o.r));
    else if (o.kind === 'box') out.push('b', q4(o.x0), q4(o.x1), q4(o.z0), q4(o.z1));
    else { const H = o.H; out.push('h', H.id, q4(H.zA), q4(H.zB)); for (let z = H.zA; z <= H.zB; z += 0.1) out.push(q4(H.half(z))); }
  }
  return out.join(',');
}

export function shipNav(design, sol, { lines = null, anchors = null } = {}) {
  if (!design || !sol) return { step: (p) => p.slice(), inside: () => null, stand: () => null, clear: () => false, furniture: [], areas: [], plan: null };
  const L = lines ?? linesOf(design, sol);
  const houses = houseShapes(L, sol), holes = holesOf(L, sol, houses);
  const plan = shipPlan(L, sol, houses, holes, anchors);
  const areas = [];

  // the weather deck
  for (const d of plan.decks) {
    const obs = plan.deckObstacles;
    areas.push({
      // (a raised deck's face, or its edge, ends a deck as a wall does: a walker's middle keeps R from it)
      kind: 'deck', deck: d, z0: d.z0 + (d.i1 === sol.i1 ? 0.12 : R), z1: d.z1 - R, obs,
      halfAt: (z) => L.deckHalf(z) - R - 0.03,
      y: (x, z) => d.base + L.rise(z) + L.camberAt(z, x),
    });
  }
  // rooms
  for (const room of plan.rooms) {
    if (room.void) continue;
    const obs = [];
    for (const f of room.furniture) if (!f.flat) obs.push({ kind: 'box', x0: f.x0, x1: f.x1, z0: f.z0, z1: f.z1 });
    for (const m of room.masts ?? []) obs.push({ kind: 'circle', x: m.x, z: m.z, r: m.r });
    for (const r of plan.ramps) {
      const zlo = Math.min(r.zTop, r.zBot), zhi = Math.max(r.zTop, r.zBot), dn = Math.sign(r.zBot - r.zTop);
      // (a ladder up out of a trunk stands on the floor of the room the trunk opens into)
      const fromTrunk = r.kind === 'up' && houses[r.house]?.trunk && Math.abs(r.yBot - room.y) < 0.05 && zhi > room.z0 && zlo < room.z1;
      if (r.room === room.id || fromTrunk) {
        // the bottom room: the ramp's underside is in the way right to its foot, so one steps onto it there
        const foot = dn > 0 ? [zlo, zhi - 0.05] : [zlo + 0.05, zhi];
        if (foot[1] > foot[0]) obs.push({ kind: 'box', x0: r.x - r.half - 0.04, x1: r.x + r.half + 0.04, z0: foot[0], z1: foot[1] });
      }
      // the hole a ladder goes down through, in whichever room of its level lies over it
      if (r.kind === 'ladder' && plan.rooms[r.upper].level === room.level && zhi > room.z0 && zlo < room.z1) obs.push({ kind: 'box', x0: r.x - r.half - 0.06, x1: r.x + r.half + 0.06, z0: zlo, z1: zhi, hole: true });
    }
    areas.push({ kind: 'room', room, z0: room.z0 + R, z1: room.z1 - R, obs, halfAt: (z) => room.half(z) - R, y: () => room.y });
  }
  // houses
  for (const f of plan.houseFloors) {
    const H = f.H, obs = [];
    for (const h of holes) if (h.inHouse === H) obs.push({ kind: 'box', x0: (h.x ?? 0) - h.half - 0.04, x1: (h.x ?? 0) + h.half + 0.04, z0: h.z0, z1: h.z1, hole: true });
    for (const r of plan.ramps) {
      const zlo = Math.min(r.zTop, r.zBot), zhi = Math.max(r.zTop, r.zBot), up = r.zTop > r.zBot;
      // the lower house: the ladder's underside right to its foot (so a step forward there is a step onto it: the
      // floor beside it is never the nearer height); the upper: the hole it comes up through, but for its top
      if (r.kind === 'up' && r.house === H.id) obs.push({ kind: 'box', x0: r.x - r.half - 0.04, x1: r.x + r.half + 0.04, z0: up ? zlo + 0.05 : zlo, z1: up ? zhi : zhi - 0.05 });
      if (r.kind === 'up' && r.upHouse === H.id) obs.push({ kind: 'box', x0: r.x - r.half - 0.04, x1: r.x + r.half + 0.04, z0: up ? zlo : zlo + 0.05, z1: up ? zhi - 0.05 : zhi, hole: true });
    }
    for (const m of anchors?.masts ?? []) if (m.at[2] > H.zA && m.at[2] < H.zB) obs.push({ kind: 'circle', x: 0, z: m.at[2], r: m.radius + 0.04 });
    // (the instrument panel against the front, before the wheel: the walk goes round it; the wheel itself stands free)
    if (anchors?.helm && anchors.helm.house === H.id) { const P = anchors.helm.panel; obs.push({ kind: 'box', x0: -P.cw, x1: P.cw, z0: P.z0 - 0.1, z1: P.z1 }); }
    areas.push({ kind: 'house', house: H, z0: H.zA + 0.08 + R, z1: H.zB - 0.08 - R, obs, halfAt: (z) => H.half(z) - 0.08 - R, y: () => f.y });
  }
  // doors
  for (const d of plan.doors) {
    // (a house's door opens onto the deck: what stands on the deck there, a hatch cut before it, is in its way too)
    // (and a bulkhead's door is between two rooms: what stands in either by it, a stair's underside, is in its way)
    const Hd = d.kind === 'house' ? houses[d.house] : null, inHd = (z) => Hd && z > Hd.zA && z < Hd.zB;
    const obs = d.kind === 'house' ? plan.deckObstacles.filter((o) => !(o.kind === 'house' && o.H.id === d.house) && !o.deckOnly && !inHd(o.kind === 'circle' ? o.z : o.kind === 'box' ? (o.z0 + o.z1) / 2 : NaN))
      : areas.filter((a) => a.kind === 'room' && (d.rooms ?? []).includes(a.room.id)).flatMap((a) => a.obs);
    if (d.axis === 'x') { const xd = d.x; areas.push({ kind: 'door', door: d, box: [xd - 0.5, xd + 0.5, d.z - (d.half - R), d.z + (d.half - R)], y: () => d.y, obs }); }
    else if (d.kind === 'break') {
      // (a raised deck's door: its sill is the lower deck's, and the room's floor under the raised deck may lie lower
      // than that deck where the sheer rises; inside the face the threshold goes down to the room's floor in two
      // steps, drawn by hull.js, walked as one slope)
      const xd = d.x ?? 0, zDeck = d.z - d.dir * 0.5, deckA = areas.find((a) => a.kind === 'deck' && zDeck >= a.z0 - 0.6 && zDeck <= a.z1 + 0.6);
      const sill = (x) => (deckA ? Math.max(d.y, deckA.deck.base + L.rise(d.z) + L.camberAt(d.z, x)) : d.y);
      const y = (x, z) => { const t = Math.max(0, Math.min(1, ((z - d.z) * d.dir) / 0.5)); return (d.dir * (z - d.z) <= 0 ? sill(x) : sill(x) + (d.y - sill(x)) * t); };
      areas.push({ kind: 'door', door: d, box: [xd - (d.half - R), xd + d.half - R, d.z - 0.5, d.z + 0.5], y, obs });
    } else { const xd = d.x ?? 0; areas.push({ kind: 'door', door: d, box: [xd - (d.half - R), xd + d.half - R, d.z - 0.5, d.z + 0.5], y: () => d.y, obs }); }
  }
  // ramps
  for (const r of plan.ramps) {
    const zlo = Math.min(r.zTop, r.zBot), zhi = Math.max(r.zTop, r.zBot);
    const y = (x, z) => { const t = clamp((z - r.zTop) / (r.zBot - r.zTop), 0, 1); return r.yTop + (r.yBot - r.yTop) * t; };
    // past each end by a little, but never through the bulkhead of the room it lands in
    let a = zlo - 0.32, b = zhi + 0.32;
    const fit = (room, end) => { if (!room || room.void) return; if (end === 'lo') a = Math.max(a, room.z0 + R); else b = Math.min(b, room.z1 - R); };
    const botLo = r.zBot < r.zTop;
    fit(plan.rooms[r.room], botLo ? 'lo' : 'hi');
    if (r.upper !== undefined) fit(plan.rooms[r.upper], botLo ? 'hi' : 'lo');
    // a stair whose top is inside a house stays inside its walls (and a ladder between two houses, inside both)
    const inH = (id, end) => { const H = houses[id]; if (!H) return; if (end === 'lo') a = Math.max(a, H.zA + 0.08 + R); else b = Math.min(b, H.zB - 0.08 - R); };
    if (r.kind === 'house') inH(r.house, botLo ? 'hi' : 'lo');
    if (r.kind === 'up') { inH(r.upHouse, botLo ? 'hi' : 'lo'); inH(r.house, botLo ? 'lo' : 'hi'); }
    // and, along a house's length, inside its walls (a rounded front narrows it)
    // (a ladder up into a house above comes through its floor: only the lower house's walls hold it)
    const Hs = r.kind === 'house' || r.kind === 'up' ? [houses[r.house]].filter((H) => H && !H.trunk) : [];
    const clip = Hs.length ? (z) => { let m = Infinity; for (const H of Hs) if (z > H.zA && z < H.zB) m = Math.min(m, H.half(z) - 0.08 - R); return m; } : null;
    // (a ladder up a break stands on the deck: a house there is in its way)
    const obs = r.kind === 'break' ? houses.filter((H) => H.under === null && !H.trunk).map((H) => ({ kind: 'house', H })) : [];
    areas.push({ kind: 'ramp', ramp: r, box: [r.x - (r.half - R + 0.02), r.x + (r.half - R + 0.02), Math.min(a, zlo), Math.max(b, zhi)], y, obs, clip });
  }
  // the gaps in the rail, out over the side
  for (const g of plan.gaps) {
    for (const sd of [1, -1]) {
      areas.push({
        kind: 'gap', side: sd, gap: g, obs: [],
        box: sd > 0 ? [L.deckHalf(g.z) - R - 0.25, L.hb(g.z) + 1.4, g.z - (g.half - R), g.z + (g.half - R)] : [-(L.hb(g.z) + 1.4), -(L.deckHalf(g.z) - R - 0.25), g.z - (g.half - R), g.z + (g.half - R)],
        y: (x, z) => L.deckY(z) + L.camberAt(z, Math.min(Math.abs(x), L.deckHalf(z))),
        off: (x, z) => Math.abs(x) > L.hb(z) + 0.05,
      });
    }
  }

  /** The area's own version of (x, z): moved back inside it (a rail, a wall), or null if it is too far out. */
  function into(a, x, z) {
    let qx = x, qz = z;
    if (a.box) {
      qx = clamp(x, a.box[0], a.box[1]); qz = clamp(z, a.box[2], a.box[3]);
      if (a.clip) { const m = a.clip(qz); if (Math.abs(qx) > m) { qx = Math.sign(qx) * m; if (!(m > 0) || qx < a.box[0] - 1e-6 || qx > a.box[1] + 1e-6) return null; } }
    }
    else {
      qz = clamp(z, a.z0, a.z1);
      const h = a.halfAt(qz);
      if (!(h > 0)) return null;
      qx = clamp(x, -h, h);
    }
    if (Math.hypot(qx - x, qz - z) > TOL) return null;
    return [qx, qz];
  }
  function free(a, x, z) {
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const o of a.obs) { const p = hit(o, x, z); if (p) { x = p[0]; z = p[1]; moved = true; } }
      if (!moved) return [x, z];
      const q = into(a, x, z);
      if (!q) return null;
      [x, z] = q;
    }
    for (const o of a.obs) if (hit(o, x, z)) return null;
    return [x, z];
  }
  /** The best landing for a step to (x, z) from feet at y: { x, y, z, area } or null. */
  function land(x, z, y) {
    let best = null, bs = Infinity;
    for (const a of areas) {
      const q = into(a, x, z);
      if (!q) continue;
      const f = free(a, q[0], q[1]);
      // (pushed far out of something means the step came from the other side of it: a wall is not walked through)
      if (!f || Math.hypot(f[0] - x, f[1] - z) > 0.2) continue;
      const h = a.y(f[0], f[1]);
      const dy = Math.abs(h - y);
      if (dy > STEP) continue;
      const score = Math.hypot(f[0] - x, f[1] - z) * 4 + dy;
      if (score < bs) { bs = score; best = { x: f[0], y: h, z: f[1], area: a }; }
    }
    return best;
  }
  function out(b) { const p = [b.x, b.y, b.z]; if (b.area.kind === 'gap' && b.area.off(b.x, b.z)) p.off = true; return p; }
  function step(prev, next) {
    // a long move is taken in short steps, so no wall is jumped
    const d = Math.hypot(next[0] - prev[0], next[2] - prev[2]), n = Math.max(1, Math.ceil(d / 0.12));
    let cur = prev;
    for (let k = 1; k <= n; k++) {
      const tx = prev[0] + ((next[0] - prev[0]) * k) / n, tz = prev[2] + ((next[2] - prev[2]) * k) / n;
      const b = land(tx, tz, cur[1]) ?? land(tx, cur[2], cur[1]) ?? land(cur[0], tz, cur[1]);
      if (!b) break;
      cur = out(b);
    }
    return cur === prev ? [prev[0], prev[1], prev[2]] : cur;
  }
  /** How far it is from the feet up to what is over them (a room's ceiling, a house's roof; on deck, Infinity):
   *  where it is less than the eye's height and a little, a camera stoops. */
  function headroom(feet) {
    let best = null, bd = 0.35;
    for (const a of areas) {
      const q = into(a, feet[0], feet[2]);
      if (!q || Math.hypot(q[0] - feet[0], q[1] - feet[2]) > 0.02) continue;
      const d = Math.abs(a.y(q[0], q[1]) - feet[1]);
      if (d < bd) { bd = d; best = a; }
    }
    if (!best) return Infinity;
    if (best.kind === 'room') return best.room.ceil(feet[2]) - feet[1];
    if (best.kind === 'house') return best.house.top - 0.08 - feet[1];
    if (best.kind === 'door' && best.door.kind !== 'house') { const r = plan.rooms[best.door.rooms[0]]; return r.ceil(feet[2]) - feet[1]; }
    if (best.kind === 'ramp' && best.ramp.room !== undefined && feet[1] < L.deckY(feet[2]) - 0.6) return plan.rooms[best.ramp.room].ceil(feet[2]) - feet[1];
    return Infinity;
  }
  /** Below deck, how far the eye (eye metres over the feet) is from the hull's side at its own height, and from
   *  the ceiling: { side, up } (Infinity on deck). */
  function eyeRoom(feet, eye = 1.62) {
    const up = headroom(feet) - eye;
    if (!Number.isFinite(up)) return { side: Infinity, up: Infinity };
    return { side: L.innerAt(feet[2], feet[1] + eye) - Math.abs(feet[0]), up };
  }
  function inside(feet) {
    let best = null, bd = 0.35;
    for (const a of areas) {
      const q = into(a, feet[0], feet[2]);
      if (!q || Math.hypot(q[0] - feet[0], q[1] - feet[2]) > 0.02) continue;
      const d = Math.abs(a.y(q[0], q[1]) - feet[1]);
      if (d < bd) { bd = d; best = a; }
    }
    if (!best) return null;
    if (best.kind === 'room') return { room: best.room.id, use: best.room.use, level: best.room.level };
    if (best.kind === 'house') return { house: best.house.id, style: best.house.style };
    if (best.kind === 'ramp' && best.ramp.room !== undefined && feet[1] < L.deckY(feet[2]) - 0.6) { const r = plan.rooms[best.ramp.room]; return { room: r.id, use: r.use, level: r.level }; }
    if (best.kind === 'door' && (best.door.kind === 'bulkhead' || best.door.kind === 'break')) { const r = plan.rooms[best.door.rooms[0]]; return { room: r.id, use: r.use, level: r.level }; }
    return null;
  }
  /**
   * Everywhere one can walk to from `start`, worked out on a grid (cell metres) instead of by steps: each area's
   * cells where a walker's middle may stand (inside it, clear of what is in its way), joined to the cells beside
   * them in any area whose floor there is within a step's height. Fast enough to ask again and again while the
   * solution is being mended. → { rooms: Set of room ids, houses: Set of house ids, areas: Set of area indexes,
   * cell(area index, x, z): 0 in the way, 1 free, 2 free and reached }
   */
  function reach(start, { cell = 0.1 } = {}) {
    // each area's grid: where a walker's middle may stand, the floor's height there, its pieces (4-neighbours)
    const G = areas.map((a, ai) => {
      // (a gap in the rail is the way off the ship, out over the water: not a way round aboard)
      if (a.kind === 'gap') return null;
      // (the same area as one walked before, the mending's last try or the last design's: its grid again)
      const sig = gridSig(a, cell);
      let e = GRIDS.get(sig);
      if (e !== undefined) { GRIDS.delete(sig); GRIDS.set(sig, e); }
      else {
        const g = gridOf(a, ai);
        e = g ? { id: nextGrid++, k0: g.k0, m0: g.m0, nx: g.nx, nz: g.nz, ok: g.ok, y: g.y, ylo: g.ylo, yhi: g.yhi, ...piecesOf(g) } : null;
        if (GRIDS.size >= 4000) GRIDS.delete(GRIDS.keys().next().value);
        GRIDS.set(sig, e);
      }
      return e ? { ...e, ai } : null;
    });
    function gridOf(a, ai) {
      let x0, x1, z0, z1;
      if (a.box) [x0, x1, z0, z1] = a.box;
      else {
        z0 = a.z0; z1 = a.z1;
        let m = 0;
        for (let z = z0; z < z1; z += 0.2) m = Math.max(m, a.halfAt(z));
        m = Math.max(m, a.halfAt(z1));
        x0 = -m; x1 = m;
      }
      if (!(x1 >= x0 && z1 >= z0)) return null;
      const k0 = Math.ceil(x0 / cell - 1e-9), m0 = Math.ceil(z0 / cell - 1e-9);
      const nx = Math.floor(x1 / cell + 1e-9) - k0 + 1, nz = Math.floor(z1 / cell + 1e-9) - m0 + 1;
      if (nx <= 0 || nz <= 0) return null;
      const ok = new Uint8Array(nx * nz), y = new Float32Array(nx * nz);
      // the obstacles grown by R, as boxes, to sort out per row which can be in the way
      const ob = a.obs.map((o) => {
        if (o.kind === 'circle') return [o, o.z - o.r - R - 0.02, o.z + o.r + R + 0.02];
        if (o.kind === 'box') return [o, o.z0 - R - 0.02, o.z1 + R + 0.02];
        return [o, o.H.zA - R - 0.02, o.H.zB + R + 0.02];
      });
      let ylo = Infinity, yhi = -Infinity;
      for (let m = 0; m < nz; m++) {
        const z = (m0 + m) * cell, h = a.box ? (a.clip ? a.clip(z) : Infinity) : a.halfAt(z);
        if (!(h > 0)) continue;
        const row = ob.filter(([, lo, hi]) => z > lo && z < hi).map(([o]) => o);
        for (let k = 0; k < nx; k++) {
          const x = (k0 + k) * cell;
          if (Math.abs(x) > h) continue;
          let blocked = false;
          // (a little more than a walker's radius: no passage the width of a knife's edge between two things)
          for (const o of row) if (hit(o, x, z, 0.02)) { blocked = true; break; }
          if (blocked) continue;
          const q = m * nx + k, yy = a.y(x, z);
          ok[q] = 1; y[q] = yy;
          if (yy < ylo) ylo = yy;
          if (yy > yhi) yhi = yy;
        }
      }
      return { ai, k0, m0, nx, nz, ok, y, ylo, yhi };
    }
    // pieces of each area (flood by 4-neighbours, a step's height apart: made with the grid, piecesOf), numbered
    // across the areas
    const parent = [], owner = [], base = new Map();
    for (const g of G) {
      if (!g) continue;
      base.set(g.ai, parent.length);
      for (let c = 0; c < g.nc; c++) { parent.push(parent.length); owner.push(g.ai); }
    }
    const find = (c) => { while (parent[c] !== c) { parent[c] = parent[parent[c]]; c = parent[c]; } return c; };
    const unite = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); };
    // pieces of two areas meet where their cells come within a step moved back into an area (TOL), a step's height
    // apart (which pieces of two grids meet is kept with them: joinsOf)
    const live = G.filter(Boolean);
    for (let ia = 0; ia < live.length; ia++) for (let ib = ia + 1; ib < live.length; ib++) {
      const A = live[ia], B = live[ib];
      if (A.ylo > B.yhi + STEP || B.ylo > A.yhi + STEP) continue;
      const pairs = joinsOf(A, B, cell);
      const bA = base.get(A.ai), bB = base.get(B.ai);
      for (let k = 0; k < pairs.length; k += 2) unite(bA + pairs[k], bB + pairs[k + 1]);
    }
    // the piece one stands in, and every area whose pieces join it
    const rooms = new Set(), houses = new Set(), got = new Set();
    // what a cell of an area is: 0 in the way (or outside it), 1 free, 2 free and joined to where one started
    let rootOf = -1;
    const cellOf = (ai, x, z) => {
      const g = G[ai];
      if (!g) return 0;
      const k = Math.round(x / cell) - g.k0, m = Math.round(z / cell) - g.m0;
      if (k < 0 || m < 0 || k >= g.nx || m >= g.nz) return 0;
      const q = m * g.nx + k;
      return !g.ok[q] ? 0 : rootOf >= 0 && find(base.get(ai) + g.lc[q]) === rootOf ? 2 : 1;
    };
    const b = land(start[0], start[2], start[1]);
    if (!b) return { rooms, houses, areas: got, cell: cellOf };
    let root = -1, best = Infinity;
    for (const g of live) {
      const k = Math.round(b.x / cell) - g.k0, m = Math.round(b.z / cell) - g.m0;
      for (let dm = -3; dm <= 3; dm++) for (let dk = -3; dk <= 3; dk++) {
        const kk = k + dk, mm = m + dm;
        if (kk < 0 || mm < 0 || kk >= g.nx || mm >= g.nz) continue;
        const q = mm * g.nx + kk;
        if (!g.ok[q] || Math.abs(g.y[q] - b.y) > STEP) continue;
        const d = dk * dk + dm * dm + (areas[g.ai] === b.area ? 0 : 0.5);
        if (d < best) { best = d; root = base.get(g.ai) + g.lc[q]; }
      }
    }
    if (root < 0) return { rooms, houses, areas: got, cell: cellOf };
    root = find(root);
    rootOf = root;
    for (let c = 0; c < parent.length; c++) if (find(c) === root) got.add(owner[c]);
    for (const ai of got) {
      const a = areas[ai];
      if (a.kind === 'room') rooms.add(a.room.id);
      else if (a.kind === 'house') houses.add(a.house.id);
    }
    return { rooms, houses, areas: got, cell: cellOf };
  }
  return {
    step: (prev, next) => step(prev, next), inside, areas, plan, lines: L, reach, radius: R, headroom, eyeRoom,
    stand: (x, z, y) => land(x, z, y)?.y ?? null,
    land: (x, z, y) => land(x, z, y),
    // (stand and land say where one would end up near (x, z): pushed out of what is in the way. clear says whether
    // a walker's middle may be exactly there, nothing pushed: what to ask before putting the feet somewhere by hand)
    clear: (x, z, y) => { const b = land(x, z, y); return !!b && Math.hypot(b.x - x, b.z - z) < 0.02; },
    // every piece of furniture below deck one cannot step over, in the ship's frame (for a camera kept out of it)
    furniture: plan.rooms.filter((q) => !q.void).flatMap((q) => q.furniture.filter((f) => !f.flat).map((f) => ({ kind: f.kind, room: q.id, x0: f.x0, x1: f.x1, z0: f.z0, z1: f.z1, y0: f.y0, y1: f.y1 }))),
  };
}
