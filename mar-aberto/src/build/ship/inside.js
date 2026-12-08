// The ship's inside, drawn near the eye: each hold and cabin as a room one can stand in (a planked floor, the deck's
// underside on its beams, the hull's inner skin on its frames with the portholes in it, a bulkhead at each end with
// its door), the furniture the plan put there, the lamps, the companionways and ladders; and inside each deckhouse,
// its floor, its walls round the windows and the door. Everything comes from the same plan the walking reads, so
// one never walks through a bunk or stands in a wall. Also here, for the outside: the ladders up the breaks in the
// deck (drawDeckLadders).
//   drawInside(g, L, sol, houses, holes, { low, anchors }) → movers ([])
import { shipPlan } from './plan.js';
import { rigOf } from './rig.js';
import { drawPorts } from './ports.js';
import { outlineOf, glazingOf, frontLights, edgePieces, DOOR_H } from './house.js';
import { BEAMS } from './lines.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DOOR_HALF = 0.4;

/** Upward quads over z0..z1 between x = -half(z) and half(z), cut round holes [{ x0, x1, z0, z1 }]; down: facing down. */
function floorStrip(g, mat, y, z0, z1, half, holes, down = false) {
  const cuts = new Set([z0, z1]);
  for (let z = z0; z < z1; z += 0.3) cuts.add(z);
  for (const h of holes) { if (h.z0 > z0 && h.z0 < z1) cuts.add(h.z0); if (h.z1 > z0 && h.z1 < z1) cuts.add(h.z1); }
  const zs = [...cuts].sort((a, b) => a - b);
  for (let k = 0; k + 1 < zs.length; k++) {
    const a = zs[k], b = zs[k + 1];
    if (b - a < 1e-3) continue;
    const ha = half(a), hb = half(b), zm = (a + b) / 2;
    if (ha <= 0.02 && hb <= 0.02) continue;
    // the pieces across: from the hull's side to the first hole, between holes, to the other side
    const inHole = holes.filter((h) => zm > h.z0 && zm < h.z1).map((h) => [h.x0, h.x1]).sort((p, q) => p[0] - q[0]);
    let left = null;   // null: the hull's side
    const pieces = [];
    for (const [x0, x1] of inHole) { pieces.push([left, x0]); left = x1; }
    pieces.push([left, null]);
    for (const [l, r] of pieces) {
      const la = l === null ? -ha : clamp(l, -ha, ha), lb = l === null ? -hb : clamp(l, -hb, hb);
      const ra = r === null ? ha : clamp(r, -ha, ha), rb = r === null ? hb : clamp(r, -hb, hb);
      if (ra - la < 1e-3 && rb - lb < 1e-3) continue;
      const q = [[la, y, a], [lb, y, b], [rb, y, b], [ra, y, a]];
      g.poly(mat, down ? q.reverse() : q);
    }
  }
}

/** A wall across the ship at z, facing `face` (+1: toward +z), from y0 up to y1, its half width w(y), with a door. */
function bulkhead(g, z, face, y0, y1, w, door, { low = false } = {}) {
  const hasDoor = door !== null && door !== undefined;
  const rows = [y0];
  for (const y of [y0 + 0.6, y0 + 1.25, y0 + DOOR_H]) if (y < y1 - 0.02) rows.push(y);
  rows.push(y1);
  for (let k = 0; k + 1 < rows.length; k++) {
    const ya = rows[k], yb = rows[k + 1], wa = w(ya), wb = w(yb);
    const pieces = hasDoor && yb <= y0 + DOOR_H + 1e-6 ? [[-1e9, door - DOOR_HALF], [door + DOOR_HALF, 1e9]] : [[-1e9, 1e9]];
    for (const [l, r] of pieces) {
      const la = Math.max(-wa, l), lb = Math.max(-wb, l), ra = Math.min(wa, r), rb = Math.min(wb, r);
      if (ra - la < 0.01 && rb - lb < 0.01) continue;
      const q = [[la, ya, z], [ra, ya, z], [rb, yb, z], [lb, yb, z]];
      g.poly('bulk', face > 0 ? q : q.reverse());
    }
  }
  if (hasDoor && !low) {
    // the door's frame, on this face
    const c0 = Math.min(z, z + face * 0.05), c1 = Math.max(z, z + face * 0.05), top = Math.min(y0 + DOOR_H, y1 - 0.02);
    g.identity();
    for (const s of [-1, 1]) g.box('frame', door + s * DOOR_HALF - 0.05, y0, c0, door + s * DOOR_HALF + 0.05, top + 0.06, c1);
    g.box('frame', door - DOOR_HALF - 0.05, top - 0.02, c0, door + DOOR_HALF + 0.05, top + 0.06, c1);
  }
}

/** The hull's inner skin on one side, from y0(z) up to y1(z), and its frames (ribs) every 0.6 m. */
function skin(g, L, sd, z0, z1, y0, y1, { low = false } = {}) {
  const zs = [];
  for (let z = z0; z < z1 - 0.01; z += 0.3) zs.push(z);
  zs.push(z1);
  const rows = 4;
  const at = (z, k) => { const a = y0(z), b = y1(z), y = a + ((b - a) * k) / rows; return [sd * L.innerAt(z, y), y, z]; };
  for (let s = 0; s + 1 < zs.length; s++) for (let k = 0; k < rows; k++) {
    const p = at(zs[s], k), q = at(zs[s + 1], k), r = at(zs[s + 1], k + 1), t = at(zs[s], k + 1);
    g.poly('inner', sd > 0 ? [p, q, r, t] : [p, t, r, q]);
  }
  if (low) return;
  for (let z = Math.ceil(z0 / 0.6) * 0.6; z < z1 - 0.1; z += 0.6) {
    if (z < z0 + 0.1) continue;
    for (let k = 0; k < rows; k++) {
      const p = at(z, k), t = at(z, k + 1);
      g.rod('frame', [p[0] - sd * 0.03, p[1], p[2]], [t[0] - sd * 0.03, t[1], t[2]], 0.045, 4);
    }
  }
}

/** Steps or a ladder from (x, yBot, zBot) up to (x, yTop, zTop). */
function steps(g, r, { low = false, rails = false } = {}) {
  const x = r.x ?? 0, rise = r.yTop - r.yBot, run = r.zTop - r.zBot;
  const n = Math.max(2, Math.round(rise / 0.25)), hw = r.half - 0.04;
  const depth = clamp(Math.abs(run) / n + 0.05, 0.1, 0.28);
  g.identity();
  for (let k = 1; k < n; k++) {
    const y = r.yBot + (rise * k) / n, z = r.zBot + (run * k) / n;
    g.box('tread', x - hw, y - 0.045, z - depth / 2, x + hw, y, z + depth / 2);
  }
  for (const s of [-1, 1]) g.rod('woodD', [x + s * (hw + 0.03), r.yBot, r.zBot - Math.sign(run) * 0.05], [x + s * (hw + 0.03), r.yTop + 0.04, r.zTop], 0.04, 4);
  if (rails && !low) for (const s of [-1, 1]) g.rod('brass', [x + s * (hw + 0.07), r.yBot + 0.9, r.zBot], [x + s * (hw + 0.07), r.yTop + 0.7, r.zTop], 0.02, 4);
}

function furniture(g, f, room, { low = false }) {
  const { x0, x1, z0, z1, y0, y1 } = f;
  const s = f.side, out = s > 0 ? x1 : x0, inn = s > 0 ? x0 : x1;
  g.identity();
  switch (f.kind) {
    case 'bunk': {
      g.bevel('bunk', x0, y0, z0, x1, y0 + 0.32, z1, 0.03);
      g.box('cushion', x0 + 0.04, y0 + 0.32, z0 + 0.04, x1 - 0.04, y0 + 0.42, z1 - 0.04);
      if (!low) g.box('cushionB', x0 + 0.08, y0 + 0.42, z0 + 0.06, x1 - 0.08, y0 + 0.5, z0 + 0.4);   // a pillow
      // a lee board along its edge; an upper bunk where the room is tall enough
      g.box('bunk', Math.min(inn, inn + s * 0.04), y0 + 0.32, z0, Math.max(inn, inn + s * 0.04), y0 + 0.55, z1);
      if (room.ceil((z0 + z1) / 2) - y0 > 2.0) {
        const yb = y0 + 1.05;
        g.bevel('bunk', x0, yb, z0, x1, yb + 0.12, z1, 0.02);
        g.box('cushion', x0 + 0.04, yb + 0.12, z0 + 0.04, x1 - 0.04, yb + 0.22, z1 - 0.04);
        g.box('bunk', Math.min(inn, inn + s * 0.04), yb + 0.12, z0, Math.max(inn, inn + s * 0.04), yb + 0.36, z1);
      }
      break;
    }
    case 'settee': {
      g.bevel('bunk', x0, y0, z0, x1, y0 + 0.3, z1, 0.03);
      g.box('cushionB', x0 + 0.03, y0 + 0.3, z0 + 0.03, x1 - 0.03, y0 + 0.42, z1 - 0.03);
      g.box('cushionB', s > 0 ? out - 0.14 : out, y0 + 0.42, z0 + 0.05, s > 0 ? out : out + 0.14, y0 + 0.82, z1 - 0.05);   // its back
      break;
    }
    case 'galley': {
      g.bevel('woodL', x0, y0, z0, x1, y1 - 0.05, z1, 0.02);
      g.box('trim', x0 - 0.02, y1 - 0.05, z0 - 0.02, x1 + 0.02, y1, z1 + 0.02);
      const zc = z0 + (z1 - z0) * 0.3;
      g.box('stove', x0 + 0.06, y1, zc - 0.25, x1 - 0.06, y1 + 0.12, zc + 0.25);
      if (!low) {
        g.cyl('copper', (x0 + x1) / 2, zc, 0.12, y1 + 0.12, y1 + 0.3, 8);
        g.box('metal', x0 + 0.1, y1 - 0.01, z1 - 0.55, x1 - 0.1, y1 + 0.01, z1 - 0.2);   // the sink
        const m = 3;
        for (let k = 0; k < m; k++) g.box('door', inn - 0.012, y0 + 0.1, z0 + 0.1 + (k * (z1 - z0 - 0.2)) / m, inn + 0.012, y1 - 0.15, z0 + 0.06 + ((k + 1) * (z1 - z0 - 0.2)) / m);
      }
      break;
    }
    case 'locker': {
      g.bevel('wood', x0, y0, z0, x1, y1, z1, 0.02);
      if (!low) {
        const m = Math.max(1, Math.round((z1 - z0) / 0.55));
        for (let k = 0; k < m; k++) {
          const za = z0 + 0.05 + (k * (z1 - z0 - 0.1)) / m, zb = z0 + 0.05 + ((k + 1) * (z1 - z0 - 0.1)) / m - 0.04;
          g.box('door', inn - 0.012, y0 + 0.08, za, inn + 0.012, y1 - 0.08, zb);
          g.box('brass', inn - s * 0.02 - 0.012, (y0 + y1) / 2, zb - 0.08, inn - s * 0.02 + 0.012, (y0 + y1) / 2 + 0.04, zb - 0.04);
        }
      }
      break;
    }
    case 'chart': {
      g.bevel('wood', x0, y0, z0, x1, y1 - 0.04, z1, 0.02);
      g.box('woodL', x0 - 0.03, y1 - 0.04, z0 - 0.03, x1 + 0.03, y1, z1 + 0.03);
      if (!low) {
        g.box('canvas', x0 + 0.06, y1, z0 + 0.15, x1 - 0.06, y1 + 0.006, z0 + 0.15 + Math.min(0.7, z1 - z0 - 0.3));   // the chart
        g.box('brass', out - s * 0.1 - 0.08, y1 + 0.35, z0 + 0.3, out - s * 0.1 + 0.08, y1 + 0.5, z0 + 0.33);    // a barometer
      }
      break;
    }
    case 'table': {
      g.bevel('woodL', x0, y1 - 0.05, z0, x1, y1, z1, 0.02);
      g.cyl('woodD', (x0 + x1) / 2, (z0 + z1) / 2, 0.06, y0, y1 - 0.05, 6);
      break;
    }
    case 'cargo': {
      // crates, barrels and sacks against the hull, to the plan's height
      const len = z1 - z0, m = Math.max(1, Math.round(len / 0.55));
      for (let k = 0; k < m; k++) {
        const za = z0 + (k * len) / m + 0.02, zb = z0 + ((k + 1) * len) / m - 0.02, kind = (k + Math.round(Math.abs(z0) * 3)) % 3;
        if (kind === 0) {
          g.bevel('cargo', x0, y0, za, x1, y0 + 0.5, zb, 0.02);
          if (y1 - y0 > 0.9) g.bevel('cargoB', x0 + 0.05, y0 + 0.5, za + 0.05, x1 - 0.05, Math.min(y1, y0 + 1.0), zb - 0.05, 0.02);
        } else if (kind === 1) {
          const r = Math.min(0.26, (x1 - x0) / 2, (zb - za) / 2);
          g.cyl('cargoB', (x0 + x1) / 2, (za + zb) / 2, r, y0, y0 + 0.75, low ? 6 : 8, r * 0.92);
          if (!low) for (const yy of [0.12, 0.6]) g.cyl('iron', (x0 + x1) / 2, (za + zb) / 2, r + 0.01, y0 + yy, y0 + yy + 0.04, 8);
        } else {
          g.blob('sack', (x0 + x1) / 2, y0 + 0.2, (za + zb) / 2, Math.min(0.3, (x1 - x0) / 2), Math.round(Math.abs(za) * 10), 0.2, 0.7);
          if (y1 - y0 > 0.9) g.blob('sack', (x0 + x1) / 2, y0 + 0.5, (za + zb) / 2 + 0.05, Math.min(0.26, (x1 - x0) / 2), Math.round(Math.abs(zb) * 10), 0.2, 0.7);
        }
      }
      break;
    }
    case 'sails': {
      g.blob('canvas', (x0 + x1) / 2, y0 + 0.25, z0 + (z1 - z0) * 0.35, Math.min(0.35, (x1 - x0) / 2 + 0.05), Math.round(Math.abs(z0) * 7), 0.15, 0.7);
      if (!low) g.cyl('rope', (x0 + x1) / 2, z0 + (z1 - z0) * 0.75, 0.2, y0, y0 + 0.14, 10);
      break;
    }
    case 'engine': {
      // a steam engine: a boiler lying fore and aft on its bed (its firebox door at one end: fittings.js), the
      // cylinders standing on its back with their valve chests, a gauge, the uptake to the funnel
      const xc = (x0 + x1) / 2, hw = (x1 - x0) / 2, len = z1 - z0, zc = (z0 + z1) / 2;
      const rr = Math.min(hw + 0.04, (y1 - y0 - 0.15) * (f.small ? 0.42 : 0.36)), yc = y0 + 0.16 + rr;
      g.bevel('engineB', x0 - 0.06, y0, z0, x1 + 0.06, y0 + 0.16, z1, 0.02);   // its bed
      for (const zz of [z0 + 0.25, z1 - 0.25]) g.box('engineB', xc - rr * 0.8, y0 + 0.12, zz - 0.06, xc + rr * 0.8, yc - rr * 0.4, zz + 0.06);   // the saddles
      g.frame([xc, yc, z0 + 0.02], [1, 0, 0], [0, 0, 1], [0, -1, 0]);
      g.cyl('engine', 0, 0, rr, 0, len - 0.04, low ? 8 : 14);   // the boiler
      if (!low) for (const t of [0.12, 0.5, 0.88]) g.cyl('brass', 0, 0, rr + 0.012, len * t - 0.02, len * t + 0.02, 14);   // its bands
      g.identity();
      // the cylinders on its back, aft of the middle, and the steam dome forward
      const top = yc + rr * 0.85, yTop = Math.max(top + 0.25, y1);
      const cz = [zc + len * 0.12, zc + len * 0.3].filter((z) => z < z1 - 0.12);
      for (const z of cz) {
        g.cyl('engineB', xc, z, 0.13, top - 0.05, yTop - 0.08, low ? 6 : 10);
        g.cyl('metal', xc, z, 0.15, yTop - 0.08, yTop, low ? 6 : 10);
      }
      if (!low) {
        g.box('engineB', xc + 0.1, top, cz[0] - 0.12, xc + 0.22, yTop - 0.15, (cz[cz.length - 1] ?? cz[0]) + 0.12);   // the valve chest
        g.cyl('brass', xc, zc - len * 0.22, 0.12, top - 0.04, top + 0.18, 10, 0.09);   // the steam dome
        g.frame([xc - rr * 0.7, yc + rr * 0.5, zc - len * 0.05], [0, 0, 1], [-1, 0, 0], [0, 1, 0]);
        g.cyl('brass', 0, 0, 0.07, 0, 0.04, 10); g.cyl('glassIn', 0, 0, 0.055, 0.04, 0.045, 10);   // a pressure gauge
        g.identity();
        // the uptake: from the boiler's back up through the deck, toward the funnel
        const uz = zc - len * 0.36;
        g.rod('iron', [xc, top - 0.05, uz], [xc, room.ceil(uz) + 0.1, uz], 0.11, 8);
        g.cyl('engineB', xc, uz, 0.15, room.ceil(uz) - 0.12, room.ceil(uz) + 0.02, 8);
      }
      break;
    }
    case 'engineLow': {
      g.box('iron', x0, y0 - 0.005, z0, x1, y0 + 0.02, z1);   // the hatch of an engine under the floor
      if (!low) g.box('brass', (x0 + x1) / 2 - 0.08, y0 + 0.02, z0 + 0.05, (x0 + x1) / 2 + 0.08, y0 + 0.04, z0 + 0.12);
      break;
    }
    default: break;
  }
}

function drawRoom(g, L, sol, plan, room, holes, { low }) {
  const S = sol.stations, y = room.y;
  const stOf = (z) => clamp(L.iOf(z), sol.i0, sol.i1);
  // the deck (or the floor of the level above) over it, without the raised part of a trunk
  const over = (z) => (S[stOf(z)].top > room.level ? L.soleY(room.level + 1) : L.deckY(z)) - 0.08;
  const z0 = room.z0, z1 = room.z1;
  // the floor, open where a ladder comes up through it from below
  const fHoles = plan.ramps.filter((r) => r.kind === 'ladder' && plan.rooms[r.upper]?.level === room.level && Math.max(r.zTop, r.zBot) > z0 && Math.min(r.zTop, r.zBot) < z1)
    .map((r) => ({ x0: r.x - r.half - 0.04, x1: r.x + r.half + 0.04, z0: Math.min(r.zTop, r.zBot), z1: Math.max(r.zTop, r.zBot) }));
  floorStrip(g, 'sole', y, z0, z1, (z) => L.innerAt(z, y + 0.02), fHoles);
  // the ceiling, open over every way up out of the room, and over a trunk
  const cHoles = [];
  for (const r of plan.ramps) if (r.room === room.id && r.kind === 'ladder') cHoles.push({ x0: r.x - r.half - 0.04, x1: r.x + r.half + 0.04, z0: Math.min(r.zTop, r.zBot), z1: Math.max(r.zTop, r.zBot) });
  const trunks = [];
  for (const h of holes) {
    if (h.stair?.room !== room.id) continue;
    if (h.trunk) { trunks.push(h); cHoles.push({ x0: -h.half, x1: h.half, z0: Math.max(z0, h.z0), z1: Math.min(z1, h.z1), trunk: h.trunk }); }
    else cHoles.push({ x0: (h.x ?? 0) - h.half, x1: (h.x ?? 0) + h.half, z0: h.z0, z1: h.z1 });
  }
  {
    const cuts = new Set([z0, z1]);
    for (let z = z0; z < z1; z += 0.3) cuts.add(z);
    for (const h of cHoles) for (const v of [h.z0, h.z1]) if (v > z0 && v < z1) cuts.add(v);
    const zs = [...cuts].sort((a, b) => a - b);
    for (let k = 0; k + 1 < zs.length; k++) {
      const a = zs[k], b = zs[k + 1];
      if (b - a < 1e-3) continue;
      const yc = (over(a) + over(b)) / 2;
      floorStrip(g, 'ceil', yc, a, b, (z) => L.innerAt(z, yc + 0.03) + 0.03, cHoles, true);   // (into the skin: no seam of sky at the side)
    }
  }
  // a trunk's inside: its walls from the deck up, its portholes, its own ceiling
  for (const h of trunks) {
    const H = h.trunk, za = Math.max(z0, h.z0), zb = Math.min(z1, h.z1), x = h.half;
    const yb = Math.min(over(za), over(zb)), yt = H.top - 0.06;
    for (const sd of [1, -1]) {
      const q = [[sd * x, yb, za], [sd * x, yb, zb], [sd * x, yt, zb], [sd * x, yt, za]];
      g.poly('bulk', sd > 0 ? q : q.reverse());
      if (!low) for (let z = H.zA + 0.45; z < H.zB - 0.3; z += 0.58) {
        g.frame([sd * (x - 0.005), yb + (yt - yb) * 0.55, z], [0, 0, -sd], [-sd, 0, 0], [0, 1, 0]);
        g.cyl('brass', 0, 0, 0.13, -0.01, 0.03, 10);
        g.cyl('glassIn', 0, 0, 0.095, 0.03, 0.04, 10);
        g.identity();
      }
    }
    for (const [zz, f] of [[za, 1], [zb, -1]]) { const q = [[-x, yb, zz], [x, yb, zz], [x, yt, zz], [-x, yt, zz]]; g.poly('bulk', f > 0 ? q : q.reverse()); }
    g.poly('ceil', [[-x, yt, za], [x, yt, za], [x, yt, zb], [-x, yt, zb]]);
  }
  // beams under the deck
  if (!low) for (let z = Math.ceil(z0 / 0.6) * 0.6 + 0.3; z < z1 - 0.1; z += 0.6) {
    if (cHoles.some((h) => z > h.z0 - 0.06 && z < h.z1 + 0.06)) continue;
    const yc = over(z), w = L.innerAt(z, yc - 0.1);
    g.identity();
    g.box('frame', -w, yc - BEAMS, z - 0.05, w, yc, z + 0.05);
  }
  // the hull's inner skin and its frames, the bulkheads at both ends with their doors
  for (const sd of [1, -1]) skin(g, L, sd, z0, z1, () => y, (z) => over(z) + 0.05, { low });
  bulkhead(g, z0, 1, y, over(z0), (yy) => L.innerAt(z0, yy), room.ends.fore?.door ?? null, { low });
  bulkhead(g, z1, -1, y, over(z1), (yy) => L.innerAt(z1, yy), room.ends.aft?.door ?? null, { low });
  // furniture, lamps, a mast coming down through to its step
  for (const f of room.furniture) furniture(g, f, room, { low });
  for (const [lx, ly, lz] of room.lamps) {
    g.identity();
    g.rod('brass', [lx, over(lz), lz], [lx, ly + 0.12, lz], 0.012, 4);
    g.box('brass', lx - 0.1, ly + 0.1, lz - 0.1, lx + 0.1, ly + 0.14, lz + 0.1);
    g.box('lampIn', lx - 0.07, ly - 0.08, lz - 0.07, lx + 0.07, ly + 0.1, lz + 0.07);
  }
  for (const m of room.masts ?? []) { g.identity(); g.cyl('spar', m.x, m.z, m.r, y - 0.05, over(m.z) + 0.02, low ? 6 : 8); }
}

/** Inside a deckhouse: its floor (open where a stair goes down or a ladder comes up), its walls round the windows. */
function drawHouseInside(g, L, plan, f, holes, { low }) {
  const H = f.H, y = f.y, top = H.top - 0.07, inset = 0.05;
  const fh = [];
  for (const h of holes) if (h.inHouse === H) fh.push({ x0: (h.x ?? 0) - h.half - 0.02, x1: (h.x ?? 0) + h.half + 0.02, z0: h.z0, z1: h.z1 });
  for (const r of plan.ramps) if (r.kind === 'up' && r.upHouse === H.id) fh.push({ x0: r.x - r.half - 0.04, x1: r.x + r.half + 0.04, z0: Math.min(r.zTop, r.zBot), z1: Math.max(r.zTop, r.zBot) });
  const half = (z) => Math.max(0, H.half(clamp(z, H.zA, H.zB)) - inset);
  floorStrip(g, 'sole', y + 0.01, H.zA + inset, H.zB - inset, half, fh);
  // the sides: each short edge of the outline, its inside face, open round the windows (and a side door)
  const wheel = H.style === 'wheel', G = glazingOf(H), wh = G.h;
  const pts = outlineOf(H, 0.12), n = pts.length, zc = (H.zA + H.zB) / 2;
  for (let k = 0; k < n; k++) {
    const [xa, za] = pts[k], [xb, zb] = pts[(k + 1) % n];
    if (Math.abs(za - zb) < 0.02) continue;   // the ends, below
    const sd = Math.sign(xa + xb) || 1;
    const A = [xa - sd * inset, za], B = [xb - sd * inset, zb];
    const zm = (za + zb) / 2, sill = H.floor + G.sill - 0.02;
    const sideDoor = H.door?.face === 'side' && sd > 0 && Math.abs(zm - zc) < 0.4;
    // (open where the outside's lights are: the same cuts)
    for (const p of sideDoor ? [{ a: A, b: B, open: false }] : edgePieces(H, A, B, sd, { side: true })) {
      const bands = sideDoor ? [[Math.min(top, y + DOOR_H), top]] : p.open ? [[y, sill], [sill + wh + 0.04, top]] : [[y, top]];
      for (const [ya, yb] of bands) {
        if (yb - ya < 0.01) continue;
        const q = [[p.a[0], ya, p.a[1]], [p.b[0], ya, p.b[1]], [p.b[0], yb, p.b[1]], [p.a[0], yb, p.a[1]]];
        // wound so its normal (∝ (-dz, 0, dx)) points to the middle
        g.poly('inner', -(B[1] - A[1]) * -sd >= 0 ? q : q.reverse());
      }
    }
  }
  // the ends: the front with its windows (a wheelhouse's row), the back; a door where it has one
  const face = H.door?.face, lights = frontLights(H);
  const y0w = H.floor + G.sill, wH = G.h;
  for (const [zz, f2] of [[H.zA + inset, 1], [H.zB - inset, -1]]) {
    const w = half(zz), door = (f2 > 0 && face === 'fore') || (f2 < 0 && face === 'aft'), front = f2 > 0;
    // (cut where a light or the door's edge falls, so the lining's openings match the outside's)
    const cuts = [-w, w];
    if (door) cuts.push(-0.39, 0.39);
    else if (front) for (const l of lights) cuts.push(l.x - l.w / 2, l.x + l.w / 2);
    const xsCut = [...new Set(cuts.filter((c) => c >= -w && c <= w).map((c) => Math.round(c * 1000) / 1000))].sort((a, b) => a - b);
    for (let c = 0; c + 1 < xsCut.length; c++) {
      const x = xsCut[c], xb = xsCut[c + 1], xm = (x + xb) / 2;
      if (xb - x < 1e-3) continue;
      let bands = [[y, top]];
      if (door && Math.abs(xm) < 0.39) bands = [[Math.min(top, y + DOOR_H), top]];
      else if (front && lights.some((l) => Math.abs(xm - l.x) < l.w / 2)) bands = [[y, y0w], [y0w + wH, top]];
      for (const [ya, yb] of bands) {
        if (yb - ya < 0.01) continue;
        const q = [[x, ya, zz], [xb, ya, zz], [xb, yb, zz], [x, yb, zz]];
        g.poly('inner', f2 > 0 ? q : q.reverse());
      }
    }
  }
  // a lamp; in a wheelhouse, a shelf under the windows
  g.identity();
  g.box('lampIn', -0.08, top - 0.18, zc - 0.08, 0.08, top - 0.02, zc + 0.08);
  if (wheel && !low) g.box('woodL', -half(H.zA + 0.3) + 0.05, y0w - 0.12, H.zA + inset, half(H.zA + 0.3) - 0.05, y0w - 0.08, H.zA + 0.35);
}

/** Everything inside, for the part drawn near the eye. anchors: the outside's (for the masts), or worked out here. */
export function drawInside(g, L, sol, houses, holes, { low = false, anchors = null } = {}) {
  const anc = anchors ?? { masts: rigOf(L, sol, houses).masts };
  const plan = shipPlan(L, sol, houses, holes, anc);
  for (const room of plan.rooms) if (!room.void) drawRoom(g, L, sol, plan, room, holes, { low });
  for (const f of plan.houseFloors) drawHouseInside(g, L, plan, f, holes, { low });
  for (const r of plan.ramps) if (r.kind !== 'break') steps(g, r, { low, rails: r.kind === 'companion' || r.kind === 'trunk' || r.kind === 'house' });
  drawPorts(g, L, sol, { inside: true, low });
  g.identity();
  return [];
}

/** The ladders up the breaks in the deck (outside, always drawn). */
export function drawDeckLadders(g, L, sol, houses, holes, { low = false } = {}) {
  if (!sol.stairs.some((s) => s.kind === 'break')) return;
  const plan = shipPlan(L, sol, houses, holes, null);
  for (const r of plan.ramps) if (r.kind === 'break') steps(g, r, { low, rails: !low });
  g.identity();
}
