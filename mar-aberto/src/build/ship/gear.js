// What stands on the deck by the solution (windlass, capstan, hatches, skylights, companionways, fife rails, the
// wheel and its binnacle, the funnel), and what hangs off the hull (rudder, propeller, davits, cleats, lantern).
// Moving parts are movers: { kind, pivot, geo } drawn in the pivot's frame, turned each frame by createShip.
import { Geo } from '../geo.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hsh = (a, b, c = 0) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c + 7, 0x27d4eb2f); h ^= h >>> 15; return h >>> 0; };

/** A ring of rods (a life ring, a wheel's rim): centre c, in the plane of axes u and v. */
function ring(g, mat, c, u, v, r, t, n = 12) {
  let prev = null;
  for (let k = 0; k <= n; k++) {
    const a = (k / n) * Math.PI * 2, p = [c[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * r, c[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * r, c[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * r];
    if (prev) g.rod(mat, prev, p, t, 5);
    prev = p;
  }
}

/** The openings in the deck: companionways down from it, a house's stair, a trunk's whole floor. */
/** Where a room of the solution has floor between the hull's sides: → { z0, z1, widest, void }. A room the hull's
 *  shape leaves no floor in (the lowest level at a fine end, a one-station room in the bow) is bilge, not a room. */
/** The half width of a fife rail at a mast where the deck is `half` wide each side: 0 where there is no room for one. */
export const fifeOf = (half) => { const w = Math.min(0.42, half - 0.9); return w < 0.22 ? 0 : w; };

export function roomFloor(L, r) {
  const y = L.soleY(r.level), w = L.innerTable(y + 0.3);
  let z0 = L.zOf(r.i1) - 0.9, z1 = L.zOf(r.i0) + 0.9;
  while (z0 < z1 - 0.3 && w(z0) < 0.45) z0 += 0.05;
  while (z1 > z0 + 0.3 && w(z1) < 0.45) z1 -= 0.05;
  let widest = 0;
  for (let z = z0; z <= z1; z += 0.1) widest = Math.max(widest, w(z));
  return { y, z0, z1, widest, half: w, void: widest < 0.55 || z1 - z0 < 1.1 };
}

/**
 * Where the wheel and its instrument panel stand: on deck aft (slid forward where a fine stern leaves no room to stand
 * behind it), or in a wheelhouse or the command bridge, the panel against its front under the glass. → null without a
 * wheel, else { H (the house or null), floor, wz (the wheel's pedestal), wheelZ, wy (the hub's height), r (the rim),
 * standZ, panel: { z0 (its front), z1 (its face, aft), cw (half its width), body (half the width a walker goes round),
 * y0, y1 (its board) } }. The eye stands 1.6 m over the feet: the board and the rim stay under it, so one sees ahead.
 */
export function helmPlace(L, sol, houses) {
  if (!sol.helm) return null;
  const H = sol.helm.house !== null ? houses[sol.helm.house] : null;
  const z = L.zOf(sol.helm.i) - 0.05;
  if (H) {
    // the panel against the front, the wheel just aft of it, room behind to stand
    const z0 = H.zA + 0.1, deep = H.zB - H.zA >= 1.7 ? 0.3 : 0.22, z1 = z0 + deep, wz = z1 + (deep > 0.25 ? 0.22 : 0.16);
    const floor = H.floor + 0.02, r = 0.32, half = H.half(z1);
    const cw = clamp(half - 0.14, 0.33, 0.62);
    return { H, floor, wz, wheelZ: wz + 0.04, wy: floor + 1.02, r, standZ: wz + 0.62, panel: { z0, z1, cw, body: cw, y0: floor + boardFoot(cw), y1: null } };
  }
  const floor = L.deckY(z) + L.camber;
  let wz = z;
  while (wz > z - 1.4 && (L.deckHalf(wz + 0.62) < 0.62 || wz + 0.62 > L.zStern - 0.45)) wz -= 0.05;
  const big = L.decks > 1, r = big ? 0.5 : 0.4;
  const z1 = wz - 0.22, z0 = z1 - 0.36, half = Math.min(L.deckHalf(z0), L.deckHalf(z1));
  // (a walker goes round it either side where the deck is wide enough; on a narrow deck one squeezes by)
  const cw = clamp(half - 0.95, 0.33, 0.55), body = half - cw >= 0.95 ? cw : 0;
  return { H: null, floor, wz, wheelZ: wz + 0.04, wy: floor + 1.02, r, standZ: wz + 0.62, panel: { z0, z1, cw, body, y0: floor + boardFoot(cw), y1: null } };
}
/**
 * How many faces a row of a board of half width cw takes, and the board's foot over the floor: low, so its top stays
 * near a bridge's sills and one sees the bow over it (three rows sit lower).
 */
const perRow = (cw) => clamp(Math.floor((2 * cw - 0.08 + 0.02) / 0.19), 4, 5);
const boardFoot = (cw) => (perRow(cw) >= 5 ? 0.64 : 0.58);

/**
 * The console: a cabinet (half width `body`; 0: only a post, one squeezes by it), the desk, the board standing up at
 * its front with a brass bezel and a dark card at each face, the telegraph a slot for its lever. P: the helm anchor's
 * panel.
 */
export function drawPanel(g, P, body, { low = false } = {}) {
  const cw = P.cw, bw = body > 0 ? body : 0.07, floor = P.floor, top = P.y1;
  g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  g.bevel('woodD', -bw, floor - 0.02, P.z0 + 0.04, bw, P.y0 - 0.06, body > 0 ? P.z1 : P.z0 + 0.2, 0.02);
  g.bevel('wood', -cw - 0.02, P.y0 - 0.08, P.z0, cw + 0.02, P.y0, P.z1 + 0.04, 0.02);   // the desk
  g.bevel('woodD', -cw, P.y0 - 0.02, P.z0, cw, top + 0.03, P.z0 + 0.09, 0.02);           // the board
  g.box('brass', -cw - 0.02, top + 0.03, P.z0 - 0.01, cw + 0.02, top + 0.06, P.z0 + 0.11);
  for (const f of P.faces) {
    const zf = P.z0 + 0.09;
    if (f.kind === 'telegraph') { g.box('iron', f.x - 0.025, f.y - f.r, zf, f.x + 0.025, f.y + f.r, zf + 0.02); continue; }
    g.frame([f.x, f.y, zf], [1, 0, 0], [0, 0, 1], [0, -1, 0]);
    g.cyl('brass', 0, 0, f.r + 0.015, 0, 0.025, low ? 8 : 14);
    g.cyl('glassD', 0, 0, f.r, 0.025, 0.03, low ? 8 : 14);
  }
  g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
}

/** The instruments' faces on the panel's board, two or three rows facing aft: [{ kind, x, y, r }], the board's top. */
const FACES = ['wind', 'compass', 'speed', 'depth', 'rudder', 'sails', 'anchor', 'fuel', 'glass', 'telegraph'];
export function panelFaces(P) {
  const bw = 2 * P.cw - 0.08, n = perRow(P.cw), rows = Math.ceil(FACES.length / n);
  const r = clamp(bw / n / 2 - 0.016, 0.07, 0.1), rowH = 2 * r + 0.028, out = [];
  const y1 = P.y0 + 0.03 + rows * rowH;
  FACES.forEach((kind, k) => {
    const row = Math.floor(k / n), col = k % n, inRow = Math.min(n, FACES.length - row * n);
    const x = (col - (inRow - 1) / 2) * (bw / n), y = y1 - 0.02 - rowH * (row + 0.5);
    out.push({ kind, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000, r: Math.round((kind === 'compass' ? Math.min(0.11, r * 1.12) : r) * 1000) / 1000 });
  });
  return { faces: out, y1 };
}

export function holesOf(L, sol, houses) {
  const holes = [];
  // what stands on the deck along the middle (as the walking plan sees it, with its half width), the houses on deck and
  // their doors, so a companion's opening and the deck before its top keep clear of them
  const busy = [];
  for (let i = sol.i0; i <= sol.i1; i++) {
    const z = L.zOf(i), m = sol.deck[i], half = L.deckHalf(z);
    if (m === 'hatch') busy.push([z - 0.66, z + 0.66, clamp(half * 0.6, 0.35, 0.85) + 0.04]);
    else if (m === 'skylight') busy.push([z - 0.5, z + 0.5, clamp(half * 0.45, 0.3, 0.6)]);
    else if (m === 'capstan') busy.push([z - 0.32, z + 0.32, 0.32]);
    else if (m === 'mast') busy.push([z - 0.2, z + 0.48, fifeOf(half) ? fifeOf(half) + 0.06 : 0.2]);
  }
  // the wheel on deck and the place behind it where one stands (as drawGear puts them)
  let helmAt = null;
  const HP = sol.helm && sol.helm.house === null ? helmPlace(L, sol, houses) : null;
  if (HP) {
    const wz = HP.wz;
    busy.push([HP.panel.z0 - 0.05, wz + 0.9, Math.max(0.3, HP.panel.cw)]);
    helmAt = [HP.panel.z0, wz + 0.95];
  }
  const onDeck = houses.filter((H) => H.under === null);
  const doors = onDeck.filter((H) => H.door && H.door.face !== 'side').map((H) => (H.door.face === 'aft' ? H.zB : H.zA));
  const R = 0.22, HW = 0.46;
  const minDeck = (z0, z1) => { let m = Infinity; for (let k = 0; k <= 6; k++) m = Math.min(m, L.deckHalf(z0 + (z1 - z0) * k / 6)); return m; };
  const houseHalf = (H, z0, z1) => { let m = 0; for (let k = 0; k <= 4; k++) { const z = z0 + (z1 - z0) * k / 4; if (z >= H.zA && z <= H.zB) m = Math.max(m, H.half(z)); } return m; };
  // can a companion's opening stand at z0..z1, x, with its top's step-on space beyond `top` toward `dir`?
  const fits = (z0, z1, x, top, dir) => {
    const ax = Math.abs(x), s0 = Math.min(top + dir * 0.05, top + dir * 0.55), s1 = Math.max(top + dir * 0.05, top + dir * 0.55);
    if (minDeck(z0, z1) < ax + HW + 0.1 || minDeck(s0, s1) < ax + R + 0.12) return false;
    for (const [u, v, hw] of busy) {
      if (z1 > u - 0.06 && z0 < v + 0.06 && ax - HW < hw + 0.04) return false;              // on top of the gear
      if (s1 > u - R && s0 < v + R && Math.abs(ax - 0) < hw + R + 0.02) return false;           // the way onto it blocked
    }
    for (const H of onDeck) {
      if (z1 > H.zA - 0.08 && z0 < H.zB + 0.08 && ax - HW < houseHalf(H, Math.max(z0, H.zA), Math.min(z1, H.zB)) + 0.1) return false;
      if (s1 > H.zA - R && s0 < H.zB + R && ax < houseHalf(H, Math.max(s0, H.zA), Math.min(s1, H.zB)) + R + 0.02) return false;
    }
    for (const dz of doors) if (z1 > dz - 0.9 && z0 < dz + 0.9 && ax - HW < 0.4 + 2 * R) return false;   // a door's way out
    return true;
  };
  for (const s of sol.stairs) {
    if (s.kind === 'companion' && s.at) {
      // put where the mending (settle.js) found room for it
      holes.push({ z0: s.at.z0, z1: s.at.z1, dir: s.at.dir, half: s.at.half ?? 0.4, x: s.at.x, coaming: 0.22, stair: s, i: s.i, steep: s.at.z1 - s.at.z0 < 1.1 });
    }
    else if (s.kind === 'companion') {
      // where the hull leaves floor in the room below, so the foot of the steps lands on it with room to step off,
      // and the top stays on the deck with room to step on and clear of what stands there: slid along its station,
      // turned the other way, or moved out to one side
      const fl = roomFloor(L, sol.rooms[s.room]);
      if (fl.void) continue;   // no way down into the bilge: the hatch is not drawn
      const f0 = fl.z0, f1 = fl.z1;
      // the bulkheads of that room with a door in them: the steps' high end keeps away, or the way through is under them
      const walls = sol.doors.filter((d) => d.bulkhead && d.between.includes(s.room) && d.between.every((o) => !roomFloor(L, sol.rooms[o]).void)).map((d) => L.zOf(d.i) + 0.9);
      const d0 = L.zBow + 0.9, d1 = L.zStern - 0.55, zc = L.zOf(s.i);
      // (in a room too narrow to walk past the steps, the floor beyond their top is cut off: the top at its end)
      const narrow = fl.widest < 1.1, behind = (c) => Math.max(0, c.dir > 0 ? f1 - c.z1 : c.z0 - f0);
      let best = null, loose = null;
      const fitting = [];
      for (const side of s.side ? [s.side, -s.side, 0] : [0, 1, -1]) {
        for (const dz of [0, -0.2, 0.2, -0.4, 0.4, -0.6, 0.6]) {
          for (const dir of [1, -1]) {
            const z0 = zc + dz - 0.62, z1 = zc + dz + 0.62, foot = dir > 0 ? z0 : z1, top = dir > 0 ? z1 : z0;
            const fz = foot + dir * 0.12;
            if (fz < f0 + 0.38 || fz > f1 - 0.38 || foot - dir * 0.55 < f0 + 0.25 || foot - dir * 0.55 > f1 - 0.25 || top + dir * 0.5 > d1 || top + dir * 0.5 < d0) continue;
            if (z0 < zc - 0.9 - 0.4 || z1 > zc + 0.9 + 0.4) continue;
            const x = side * Math.max(0, minDeck(z0, z1) - 0.62);
            if (side && x === 0) continue;
            if (Math.min(fl.half(fz), fl.half((z0 + z1) / 2)) < Math.abs(x) + HW) continue;   // the foot in the room
            if (Math.abs(x) < 0.75 && walls.some((zb) => Math.abs(top - zb) < 0.85)) continue;
            // (never over the place one stands at the wheel, not even where nothing else fits)
            if (helmAt && z1 > helmAt[0] && z0 < helmAt[1] && Math.abs(x) < 0.4 + 0.3) continue;
            if (!fits(z0, z1, x, top, dir)) { loose ??= { z0, z1, dir, x }; continue; }
            best = { z0, z1, dir, x };
            if (!narrow) break;
            fitting.push(best);
          }
          if (best && !narrow) break;
        }
        if (best && !narrow) break;
      }
      if (narrow && fitting.length) best = fitting.reduce((a, c) => (behind(c) < behind(a) - 1e-6 ? c : a));
      best ??= loose;
      if (!best) continue;   // nowhere it fits: the room is reached through its bulkhead door instead
      holes.push({ z0: best.z0, z1: best.z1, dir: best.dir, half: 0.4, x: best.x, coaming: 0.22, stair: s, i: s.i });
    }
    else if (s.kind === 'trunk') { const H = houses[s.house]; holes.push({ z0: H.zA + 0.05, z1: H.zB - 0.05, half: Math.max(0.3, Math.min(H.half((H.zA + H.zB) / 2), H.half(H.zA + 0.3), H.half(H.zB - 0.2)) - 0.05), coaming: 0, trunk: H, stair: s, i: s.i }); }
    else if (s.kind === 'house' && s.room !== undefined && s.at) {
      holes.push({ z0: s.at.z0, z1: s.at.z1, half: 0.36, x: s.at.x, coaming: 0, inHouse: houses[s.house], stair: s, i: s.i, top: s.at.top, steep: true });
    }
    else if (s.kind === 'house' && s.room !== undefined) {
      // its top toward the house's door, with room to step onto it
      const H = houses[s.house], fore = H.door?.face === 'fore';
      // its foot on the floor below with room to step off, and room to step onto its top inside the house
      const fl = roomFloor(L, sol.rooms[s.room]);
      if (fl.void) continue;   // the bilge under it: no way down
      const ok = ([z0, z1, top]) => {
        const foot = top === 'z0' ? z1 : z0, off = top === 'z0' ? foot + 0.55 : foot - 0.55;
        return z1 - z0 > 0.55 && foot > fl.z0 + 0.3 && foot < fl.z1 - 0.3 && off > fl.z0 + 0.25 && off < fl.z1 - 0.25;
      };
      // a long house: a stair down the middle, its top toward the door (or the other way, where its foot would miss the floor)
      const long = [];
      if (H.zB - H.zA >= 2.5) {
        const a = fore ? H.zA + 0.7 : Math.max(H.zA + 0.3, H.zB - 0.7 - 1.25), b = fore ? Math.min(H.zB - 0.3, a + 1.25) : H.zB - 0.7;
        long.push([a, b, fore ? 'z0' : 'z1']);
        if (fore) long.push([Math.max(H.zA + 0.3, H.zB - 0.7 - 1.25), H.zB - 0.7, 'z1']); else long.push([H.zA + 0.7, Math.min(H.zB - 0.3, H.zA + 0.7 + 1.25), 'z0']);
        for (let z = H.zA + 0.3; z + 1.25 <= H.zB - 0.3 + 1e-6; z += 0.1) { if (z >= H.zA + 0.7) long.push([z, z + 1.25, 'z0']); if (z + 1.25 <= H.zB - 0.7 + 1e-6) long.push([z, z + 1.25, 'z1']); }
      }
      // a steep ladder down one side, its top just inside the door, or at the far end (one walks past it), the wheel left free
      const steep = [];
      if (fore) steep.push([H.zA + 0.68, Math.min(H.zB - 0.1, H.zA + 1.68), 'z0'], [Math.max(H.zA + 0.1, H.zB - 1.25), H.zB - 0.25, 'z1']);
      else steep.push([Math.max(H.zA + 0.1, H.zB - 1.68), H.zB - 0.68, 'z1'], [H.zA + 0.25, Math.min(H.zB - 0.1, H.zA + 1.25), 'z0']);
      // (or anywhere along the house over a short room, clear of the door's end)
      for (const n of [1.0, 0.85]) for (let z = H.zA + 0.25; z + n <= H.zB - 0.68 + 1e-6; z += 0.05) { if (z >= H.zA + 0.68) steep.push([z, z + n, 'z0']); steep.push([z, z + n, 'z1']); }
      const sideX = ([z0, z1]) => (hsh(s.i, s.room) % 2 ? 1 : -1) * Math.max(0, Math.min(H.half(z0 + 0.05), H.half(z1 - 0.05)) - 0.08 - 0.42);
      // the wheel's place in a wheelhouse (as drawGear puts it): one stands behind it, so no hole there
      const hp = sol.helm && sol.helm.house === H.id ? helmPlace(L, sol, houses) : null, hz = hp ? hp.wz : null;
      // and a side door's way in kept clear
      const zd = H.door?.face === 'side' ? (H.zA + H.zB) / 2 : null;
      const byHelm = ([z0, z1], x, half) => hz !== null && z1 > hp.panel.z0 - 0.05 && z0 < hz + 0.95 && Math.abs(x) - half < Math.max(0.45, hp.panel.cw);
      const byDoor = ([z0, z1], x, half) => zd !== null && z1 > zd - 0.65 && z0 < zd + 0.65 && Math.abs(x) - half < 0.9;
      // (where nothing leaves both free, at least the spot behind the wheel stays out of the hole)
      const onStand = ([z0, z1], x, half) => hz !== null && z1 > hz + 0.62 - 0.3 && z0 < hz + 0.62 + 0.3 && Math.abs(x) - half < 0.25;
      // one steps onto the top from the floor beyond it (or the door there), or from beside it where the house leaves
      // room to stand
      const topOk = ([z0, z1, top], x, half) => (top === 'z0' ? fore || z0 - 0.35 > H.zA + 0.3 : H.door?.face === 'aft' || z1 + 0.35 < H.zB - 0.3)
        || (() => { const hh = Math.min(H.half(z0), H.half(z1)) - 0.08; return Math.max(x - half - 0.06 + hh, hh - x - half - 0.06) >= 2 * 0.22 + 0.05; })();
      const all = [...long.map((o) => [o, 0, 0.4]), ...steep.map((o) => [o, sideX(o), 0.36])].filter(([o, x, h]) => ok(o) && topOk(o, x, h));
      const pick = (all.find(([o, x, h]) => !byHelm(o, x, h) && !byDoor(o, x, h)) ?? all.find(([o, x, h]) => !byHelm(o, x, h))
        ?? all.find(([o, x, h]) => !onStand(o, x, h)) ?? all[0])?.[0] ?? long[0] ?? steep[0];
      const [z0, z1, top] = pick;
      if (long.includes(pick)) holes.push({ z0, z1, half: 0.4, x: 0, coaming: 0, inHouse: H, stair: s, i: s.i, top });
      else holes.push({ z0, z1, half: 0.36, x: sideX(pick), coaming: 0, inHouse: H, stair: s, i: s.i, top, steep: true });
    }
  }
  return holes;
}

export function drawGear(g, L, sol, houses, holes, { low = false } = {}) {
  const movers = [];
  const S = sol.stations;
  const A = { helm: null, davit: null, funnel: null, lantern: null, exhaust: null };
  g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  for (let i = sol.i0; i <= sol.i1; i++) {
    const mod = sol.deck[i], z = L.zOf(i), y = L.deckY(z) + L.camber;
    const half = L.deckHalf(z);
    if (mod === 'windlass') {
      const zc = Math.min(z + 0.25, L.zBow + Math.max(0.9, 0.5 * (z - L.zBow) + 0.5));
      const w = clamp(half * 0.9, 0.35, 0.9);
      g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
      for (const sd of [1, -1]) g.bevel('woodD', sd * w - 0.06, y - 0.02, zc - 0.18, sd * w + 0.06, y + 0.5, zc + 0.18, 0.03);
      g.frame([-w, y + 0.32, zc], [0, 0, 1], [1, 0, 0], [0, 1, 0]);
      g.cyl('iron', 0, 0, 0.13, 0, 2 * w, 10);
      for (const sd of [1, -1]) { g.frame([sd * w * 0.55 - 0.08, y + 0.32, zc], [0, 0, 1], [1, 0, 0], [0, 1, 0]); g.cyl('iron', 0, 0, 0.2, 0, 0.16, 10); }
      // the anchor on the foredeck, its chain going down the hawse
      g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
      const az = Math.max(L.zBow + 0.45, zc - 0.7), ax = clamp(half * 0.5, 0.15, 0.6);
      g.rod('iron', [ax, y + 0.06, az - 0.45], [ax, y + 0.06, az + 0.35], 0.035, 5);
      g.rod('iron', [ax - 0.32, y + 0.06, az - 0.4], [ax + 0.32, y + 0.06, az - 0.4], 0.03, 5);
      for (const sd of [1, -1]) g.rod('iron', [ax + sd * 0.32, y + 0.06, az - 0.4], [ax + sd * 0.4, y + 0.06, az - 0.18], 0.03, 4);
    } else if (mod === 'capstan') {
      g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
      g.cyl('woodD', 0, z, 0.32, y - 0.02, y + 0.1, 10);
      g.cyl('wood', 0, z, 0.22, y + 0.1, y + 0.75, 10, 0.18);
      g.cyl('woodD', 0, z, 0.3, y + 0.75, y + 0.9, 10);
    } else if (mod === 'hatch') {
      const w = clamp(half * 0.6, 0.35, 0.85), d = 0.62;
      g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
      g.bevel('trim', -w, y - 0.03, z - d, w, y + 0.3, z + d, 0.03);
      g.bevel('hatchTop', -w - 0.04, y + 0.3, z - d - 0.04, w + 0.04, y + 0.38, z + d + 0.04, 0.03);
      if (!low) for (let k = -1; k <= 1; k++) g.box('woodD', -w - 0.05, y + 0.38, z + k * d * 0.6 - 0.03, w + 0.05, y + 0.41, z + k * d * 0.6 + 0.03);
    } else if (mod === 'skylight') {
      const w = clamp(half * 0.45, 0.3, 0.6), d = 0.5;
      g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
      g.bevel('trim', -w, y - 0.03, z - d, w, y + 0.28, z + d, 0.03);
      for (const sd of [1, -1]) {
        g.poly('glassD', sd > 0 ? [[w, y + 0.28, z - d], [w, y + 0.28, z + d], [0.03, y + 0.5, z + d], [0.03, y + 0.5, z - d]].reverse() : [[-w, y + 0.28, z - d], [-w, y + 0.28, z + d], [-0.03, y + 0.5, z + d], [-0.03, y + 0.5, z - d]]);
        if (!low) for (let k = -2; k <= 2; k++) g.rod('brass', [sd * w, y + 0.3, z + k * d * 0.4], [sd * 0.04, y + 0.52, z + k * d * 0.4], 0.012, 3);
      }
      g.rod('trim', [0, y + 0.5, z - d - 0.02], [0, y + 0.5, z + d + 0.02], 0.04, 5);
    } else if (mod === 'mast' && !low && fifeOf(half) > 0) {
      // a fife rail round the mast with belaying pins (where the deck is wide enough to walk round it)
      const w = fifeOf(half), zf = z + 0.42;
      g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
      for (const sd of [1, -1]) g.rod('woodD', [sd * w, y, zf], [sd * w, y + 0.55, zf], 0.035, 5);
      g.box('wood', -w - 0.06, y + 0.52, zf - 0.06, w + 0.06, y + 0.6, zf + 0.06);
      for (let k = -3; k <= 3; k++) g.rod('woodD', [k * w / 3.2, y + 0.5, zf], [k * w / 3.2, y + 0.75, zf], 0.015, 4);
    }
  }
  // ---- each companionway's hood (also one put beside a mast or the wheel where nothing else fitted) -------------------
  for (const h of holes) {
    if (h.stair?.kind !== 'companion') continue;
    const zm = (h.z0 + h.z1) / 2, y = L.deckY(zm) + L.camber, hx = h.x ?? 0, yt = y + 0.62;
    g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    const a0 = h.dir < 0 ? h.z1 - 0.5 : h.z0 - 0.06, a1 = h.dir < 0 ? h.z1 + 0.06 : h.z0 + 0.5;
    g.bevel('house', hx - h.half - 0.06, y + 0.15, a0, hx + h.half + 0.06, yt, a1, 0.04);
    g.bevel('woodD', hx - h.half - 0.1, yt, a0 - 0.04, hx + h.half + 0.1, yt + 0.08, a1 + 0.12, 0.03);
  }
  // ---- the helm: the wheel (a mover) before its instrument panel -------------------------------------------------------
  const HP = helmPlace(L, sol, houses);
  if (HP) {
    const { floor, wz, wy, r } = HP, P = HP.panel, F = panelFaces(P), top = F.y1;
    // (the console itself is drawn with the fittings: fittings.js drawPanel)
    g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    // the wheel's shaft out of the board, and the wheel
    g.rod('brass', [0, wy, P.z0 + 0.09], [0, wy, wz + 0.02], 0.03, 6);
    const w = new Geo();
    ring(w, 'wood', [0, 0, 0], [1, 0, 0], [0, 1, 0], r, 0.03, 16);
    w.frame([0, 0, -0.06], [1, 0, 0], [0, 0, 1], [0, -1, 0]);
    w.cyl('woodD', 0, 0, 0.07, 0, 0.11, 10);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), hl = HP.H ? 0.12 : 0.15;
      w.rod('woodD', [c * 0.06, s * 0.06, 0], [c * (r + hl - 0.02), s * (r + hl - 0.02), 0], 0.018, 4);
      w.rod(k === 0 ? 'brass' : 'wood', [c * (r + 0.04), s * (r + 0.04), 0], [c * (r + hl), s * (r + hl), 0], 0.024, 5);
    }
    movers.push({ kind: 'wheel', pivot: [0, wy, wz + 0.04], geo: w });
    A.helm = { at: [0, floor, HP.standZ], wheel: [0, wy, wz + 0.04], radius: r, house: HP.H ? HP.H.id : null, bridge: !!sol.helm.bridge,
      panel: { z0: P.z0, z1: P.z1, cw: P.cw, body: P.body, floor, y0: P.y0, y1: top, face: P.z0 + 0.09, faces: F.faces } };
  }
  // ---- rudder and propeller ---------------------------------------------------------------------------------------------------
  {
    const zr = L.zRud, top = Math.max(L.bot(zr) + 0.1, -0.1), bottom = L.keel.bottom + 0.14;
    const chord = clamp(0.06 * L.length, 0.5, 1.8);
    const r = new Geo();
    // a blade with a rounded heel, hung on the post
    const prof = [[0, top - 0], [chord * 0.85, top - 0.05], [chord, top - (top - bottom) * 0.35], [chord * 0.92, bottom + 0.1], [chord * 0.6, bottom], [0.05, bottom]];
    const th = 0.05 + 0.012 * L.decks;
    r.solid('bottom', [prof.map(([u, v]) => [th, v - top, u]), prof.map(([u, v]) => [-th, v - top, u]), ...prof.map((p, k) => { const q = prof[(k + 1) % prof.length]; return [[th, p[1] - top, p[0]], [th, q[1] - top, q[0]], [-th, q[1] - top, q[0]], [-th, p[1] - top, p[0]]]; })]);
    r.rod('iron', [0, 0.25, 0], [0, bottom - top, 0], 0.035, 6);
    movers.push({ kind: 'rudder', pivot: [0, top, zr + 0.03], geo: r });
    if (sol.engines.length) {
      // one screw on the centreline before the rudder; two engines turn two screws, one each side of the keel
      const twin = sol.engines.length > 1;
      const pz = zr - (twin ? 0.9 : 0.32), R = clamp(0.18 + 0.12 * L.decks, 0.25, 0.7) * (twin ? 0.8 : 1);
      const xs = twin ? [1, -1].map((s) => s * clamp(L.halfAt(pz, L.bot(pz) + 1.2 * R) * 0.55, R + 0.15, 2.2)) : [0];
      for (const px of xs) {
        // (a wing screw hangs under the hull where it is at that breadth: found by climbing the section)
        let yh = L.bot(pz);
        if (twin) while (yh < 0 && L.halfAt(pz, yh) < Math.abs(px) + R * 0.6) yh += 0.05;
        const py = twin ? Math.max(L.keel.bottom + R * 0.6, yh - R - 0.08) : L.keel.bottom * 0.55 + L.bot(pz) * 0.45;
        const hull = L.bot(pz - 1.4) + 0.1;
        g.rod('iron', [px, Math.max(py, hull - 0.05), pz - 1.4], [px, py, pz], 0.045, 6);
        if (twin) g.rod('iron', [px, py, pz - 0.35], [px * 0.4, L.bot(pz - 0.35) + 0.12, pz - 0.35], 0.03, 4);   // the shaft's bracket
        const p = new Geo();
        p.frame([0, 0, -0.08], [1, 0, 0], [0, 0, 1], [0, -1, 0]);
        p.cyl('brass', 0, 0, 0.09, 0, 0.18, 8, 0.05);
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), c2 = Math.cos(a + 0.9), s2 = Math.sin(a + 0.9);
          p.poly2('brass', [[c * 0.06, s * 0.06, -0.06], [c * R, s * R, -0.02], [c2 * R * 0.85, s2 * R * 0.85, 0.05], [c2 * 0.06, s2 * 0.06, 0.06]]);
        }
        movers.push({ kind: 'propeller', pivot: [px, py, pz], geo: p });
      }
    }
  }
  // ---- funnel or exhaust -------------------------------------------------------------------------------------------------------
  if (sol.funnel?.kind === 'funnel') {
    const z = L.zOf(sol.funnel.i), H = sol.funnel.onHouse !== null ? houses.find((h) => h.id === sol.funnel.onHouse) : null;
    const base = H ? H.top + 0.05 : L.deckY(z) + L.camber, R = 0.22 + 0.09 * L.decks, h = 1.6 + 0.55 * L.decks;
    const rake = 0.12;
    const segs = [[0, 'funnel'], [0.72, 'trim'], [0.84, 'funnel'], [0.92, 'soot']];
    for (let k = 0; k < segs.length; k++) {
      const f0 = segs[k][0], f1 = k + 1 < segs.length ? segs[k + 1][0] : 1;
      g.frame([0, base + h * f0, z + rake * h * f0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
      g.cyl(segs[k][1], 0, 0, R, 0, h * (f1 - f0), 12);
    }
    g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    g.cyl('trim', 0, z, R * 1.3, base - 0.05, base + 0.12, 12);
    A.funnel = { at: [0, base, z], top: [0, base + h, z + rake * h], radius: R, kind: 'funnel' };
  } else if (sol.funnel?.kind === 'exhaust') {
    const z = L.zStern - 0.02, y = Math.max(0.3, L.yT + 0.3), x = 0.35;
    g.rod('iron', [x, y, z - 0.25], [x, y, z + 0.08], 0.045, 6);
    A.funnel = { at: [x, y, z + 0.08], top: [x, y, z + 0.1], radius: 0.045, kind: 'exhaust' };
  }
  // ---- davits with the dinghy's hang ----------------------------------------------------------------------------------------
  if (sol.davit) {
    const i = sol.davit.i;
    if (i === sol.i0 || L.zOf(i) > L.zStern - 1.6) {
      const z = L.zStern - 0.25, w = clamp(L.hb(z) - 0.25, 0.45, 1.3), base = L.deckY(z);
      for (const sd of [1, -1]) {
        const pts = [[sd * w, base, z], [sd * w, base + 1.0, z + 0.1], [sd * w * 0.95, base + 1.45, z + 0.55], [sd * w * 0.9, base + 1.4, z + 1.05]];
        for (let k = 0; k + 1 < pts.length; k++) g.rod('iron', pts[k], pts[k + 1], 0.045, 6);
        g.rod('rope', pts[3], [sd * w * 0.9, base + 0.95, z + 1.05], 0.012, 3);
      }
      A.davit = { at: [0, base, z], hang: [0, base + 0.75, z + 1.05], heading: 'across', length: 2 * w * 0.9 + 0.6 };
    } else {
      const zc = L.zOf(i), sd = sol.davit.at[2] * 2 >= (S[i].mid ?? 0) ? 1 : -1, w = L.hb(zc);
      for (const dz of [-0.85, 0.85]) {
        const z = zc + dz, base = L.sheerY(z) - 0.3, x0 = sd * (L.hb(z) - 0.05);
        const pts = [[x0, base, z], [x0, base + 1.2, z], [x0 + sd * 0.45, base + 1.65, z], [x0 + sd * 0.85, base + 1.55, z]];
        for (let k = 0; k + 1 < pts.length; k++) g.rod('iron', pts[k], pts[k + 1], 0.045, 6);
        g.rod('rope', pts[3], [pts[3][0], base + 1.1, z], 0.012, 3);
      }
      A.davit = { at: [sd * w, L.deckY(zc), zc], hang: [sd * (w + 0.8), L.sheerY(zc) + 0.75, zc], heading: 'along', length: 3.2 };
    }
  }
  // ---- cleats, the stern lantern, a life ring -------------------------------------------------------------------------------
  {
    g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    const zb = L.zBow + 0.55, zs = L.zStern - 0.35;
    for (const [x, z] of [[0, zb], [-(L.deckHalf(zs) - 0.25), zs], [L.deckHalf(zs) - 0.25, zs]]) { if (!(L.deckHalf(z) > 0.1)) continue; const y = L.deckY(z) + L.camberAt(z, x); g.box('iron', x - 0.14, y, z - 0.04, x + 0.14, y + 0.07, z + 0.04); }
    const lz = L.zStern - 0.15, ly = L.sheerY(lz) + (sol.rail === 'bulwark' ? 0.15 : L.railH * 0.3);
    g.rod('woodD', [0, L.deckY(lz), lz], [0, ly + 1.2, lz], 0.035, 5);
    g.frame([0, ly + 1.2, lz], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    g.cyl('iron', 0, 0, 0.1, 0, 0.04, 6);
    g.cyl('lamp', 0, 0, 0.075, 0.04, 0.24, 6);
    g.cyl('iron', 0, 0, 0.1, 0.24, 0.3, 6, 0.04);
    A.lantern = [0, ly + 1.33, lz];
    if (!low) {
      const rz = L.zStern - 0.9, x = L.hb(rz) - L.BW_T - 0.02, y = L.sheerY(rz) - (sol.rail === 'bulwark' ? 0.2 : -0.3);
      ring(g, 'ring', [x, y, rz], [0, 1, 0], [0, 0, 1], 0.2, 0.05, 10);
    }
  }
  return { movers, anchors: A };
}
