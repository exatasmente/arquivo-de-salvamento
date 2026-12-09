// What every place is built with: its frame on the land (a place faces `yaw`, the rules' local x to its right and z
// ahead; here three's local frame of the place's group, x right and −z ahead), the ground under each point, the
// static mesh merged as it goes, the parts that move (each its own mesh, so the highlight takes it alone), the floors,
// walls and posts the walker keeps to, the things one acts on, and the pieces every place shares: cut-stone walls and
// arches, rough rocks, a terrace on a slope with its steps, signs, chests, fires and smoke, flames and glows.
import { terrainY } from '../world/island.js';
import { stream, parts, glowSprite } from './places.js';

const TAU = Math.PI * 2;
export const hashOf = (s) => { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
export const rngOf = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Ease in and out (0..1). */
export const ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
/** Moves `v` toward `to` at `rate` a second, eased by the distance (no snap, no overshoot). */
export const approach = (v, to, dt, rate = 3) => v + (to - v) * (1 - Math.exp(-dt * rate));

// colours as [golden hour, day] (kit.paint): the places' own palette, in the world's
export const PAL = {
  stone: ['#e6cdb0', '#dcd4f0'], stone2: ['#d2b294', '#c8c0ea'], stone3: ['#bc9a80', '#b0a8dc'], stoneD: ['#8e7066', '#8480b8'],
  pave: ['#d8bea0', '#d0cceb'], moss: ['#86b85e', '#5ccc7a'], moss2: ['#62a04c', '#44b468'], vine: ['#4a8a40', '#3aa058'],
  earth: ['#a8805a', '#c49a72'], earthD: ['#7a5a40', '#9a7658'], sand: ['#f0d8a0', '#f6e2b0'], sandD: ['#d8b880', '#e8c890'],
  rock: ['#b9a7c9', '#a8b8ff'], rock2: ['#a896ba', '#98a8f0'], rockD: ['#8a7a9a', '#7a8ad8'], cave: ['#3a3048', '#2c3058'],
  wood: ['#9a6a4c', '#c08a5e'], woodD: ['#6e4a3a', '#8a6252'], woodL: ['#c49a6c', '#dcb888'], woodG: ['#8a8070', '#a09888'],
  bone: ['#f0e6cc', '#fff6e0'], boneD: ['#d0c4a4', '#e0d4b4'], cloth: ['#e8d8b0', '#f4ead0'], clothD: ['#c8b48a', '#d8c8a0'],
  red: ['#c84a3a', '#e8504c'], black: ['#2e2836', '#302c44'], iron: ['#3a3846', '#4a4c66'], gold: ['#f0c050', '#ffd860'],
  bronze: ['#c08a40', '#dca050'], lacquer: ['#c0443a', '#ea5a4c'], tile: ['#4a5a7a', '#4a64c8'], ash: ['#4a4048', '#5a5464'],
  frond: ['#7aa84a', '#5ccc6a'], frondD: ['#5a8a3a', '#40aa58'], sail: ['#e8dcc0', '#f4ecd8'], hull: ['#6a4a3a', '#7a5a4a'],
  weed: ['#4a7a4a', '#3a9a6a'], water: ['#4ad8d0', '#5ae0f0'], copper: ['#5aa890', '#60c8b0'],
};

/** The frame of a place and the bag its builders fill. */
export function placeKit(kit, site, { quality = 'alta' } = {}) {
  const T = kit.T, c = Math.cos(site.yaw), s = Math.sin(site.yaw), phone = quality === 'celular';
  /** Three's local (tx, tz) of the place → the world's [x, z]. */
  const W = (tx, tz) => [site.x + tx * c + tz * s, site.z - tx * s + tz * c];
  const gy = (tx, tz) => { const [x, z] = W(tx, tz); return terrainY(x, z); };
  /** A three-local direction (ux, uz) → the world's. */
  const Wd = (ux, uz) => [ux * c + uz * s, -ux * s + uz * c];
  const S = stream(kit);
  const group = new T.Group(); group.name = `site-${site.id}`;
  group.position.set(site.x, 0, site.z); group.rotation.y = site.yaw;
  const K = {
    T, kit, site, phone, quality, W, Wd, gy, S, group,
    rnd: rngOf(hashOf(`${site.id}:look`)),
    floors: [], walls: [], slows: [], circles: [], things: [], targets: new Map(), geos: [], mats: [], textures: [], disposers: [], lights: [],
    anims: [], appliers: [], smokes: [], glows: [],
    /** The lowest and highest ground under a rectangle (tx0..tx1, tz0..tz1), sampled. */
    groundRange(tx0, tz0, tx1, tz1, n = 5) {
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const y = gy(tx0 + (tx1 - tx0) * i / n, tz0 + (tz1 - tz0) * j / n); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      return [lo, hi];
    },
    /** A floor one walks on: centred at (tx, tz), its length along the three-local way (ux, uz), heights y0 → y1 along it. */
    floor(tx, tz, ux, uz, hw, hd, y0, y1 = y0, dy = null) {
      const [x, z] = W(tx, tz), [ax, az] = Wd(ux, uz), l = Math.hypot(ax, az) || 1;
      K.floors.push({ cx: x, cz: z, ax: ax / l, az: az / l, hw, hd, y0, y1, ...(dy ? { dy } : {}) });
    },
    /** A wall that stops the walker from yb to yt (`on`: only while it returns true). */
    wall(tx0, tz0, tx1, tz1, r, yb, yt, on = null) {
      const [x0, z0] = W(tx0, tz0), [x1, z1] = W(tx1, tz1);
      K.walls.push({ x0, z0, x1, z1, r, yb, yt, ...(on ? { on } : {}) });
    },
    /** A patch of slow ground (a dungeon's flood, knee-deep water on a floor): the walker crosses it at k of the pace. */
    slow(tx, tz, ux, uz, hw, hd, k) {
      const [x, z] = W(tx, tz), [ax, az] = Wd(ux, uz), l = Math.hypot(ax, az) || 1;
      K.slows.push({ cx: x, cz: z, ax: ax / l, az: az / l, hw, hd, k });
    },
    /** A post or a rock that stops the walker (a circle). */
    post(tx, tz, r) { const [x, z] = W(tx, tz); K.circles.push([x, z, r]); },
    /** A thing one acts on (sites.js's `siteThings`): `at` is three-local [tx, y, tz]. */
    thing(o) { K.things.push(o); },
    /** Something the highlight can take by name ({ site, what } / { site, part }). */
    target(name, object) { K.targets.set(name, object); },
    /** A mesh of its own from a parts() builder (moving parts), with the kit's ink and shadow. */
    mesh(B, name, { ink = true } = {}) { const m = B.mesh(name, { ink }); K.geos.push(m.geometry); return m; },
    /** A mesh of a shared geometry (made once per place), its own object. */
    meshOf(geo, name, { ink = true, flat = true } = {}) { const m = new T.Mesh(geo, kit.dual({ flat })); m.name = name; kit.shadow(m); if (ink) kit.outline(m); return m; },
    add(o) { group.add(o); return o; },
  };
  return K;
}

/** The static mesh of a place: what was streamed so far, as one mesh in the place's group. */
export function finishStatic(K, name = 'static') {
  if (!K.S.list.length) return null;
  const m = K.S.mesh(`${K.site.id}:${name}`);
  K.geos.push(m.geometry);
  K.group.add(m);
  return m;
}

// ---- stone ----------------------------------------------------------------------------------------------------------

/** A shade of a [golden, day] pair: k > 0 lighter, k < 0 darker. */
export function shade(pair, k) {
  const f = (hex) => { const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255; const t = k > 0 ? 255 : 0, a = Math.abs(k); r += (t - r) * a; g += (t - g) * a; b += (t - b) * a; return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`; };
  return [f(pair[0]), f(pair[1])];
}

/**
 * A wall of cut stone from (x0, z0) to (x1, z1) (three-local), its foot at y0 (each block keeps to the ground or the
 * floor given), `h` high, `t` thick, in courses; its top broken by `broken` (0 whole … 1 ruined); `gaps` are [a, b]
 * metres along it left open (a door). Moss on some tops. Returns the lowest top along it (for the walker).
 */
export function stoneWall(K, x0, z0, x1, z1, y0, h, t, { cols = [PAL.stone, PAL.stone2, PAL.stone3], broken = 0.35, gaps = [], course, moss = 0.3, lintel = true } = {}) {
  const { S, rnd } = K, L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, ry = Math.atan2(-uz, ux);
  const ch = course ?? (K.phone ? 0.9 : 0.6), rows = Math.max(1, Math.round(h / ch)), hh = h / rows;
  let lowTop = h;
  // the height of the wall at each metre along it: a broken top is a slow wave with notches
  const seed = rnd() * 10, topAt = (a) => {
    if (broken <= 0) return h;
    const w = 0.5 + 0.5 * Math.sin(a * 0.45 + seed) * Math.sin(a * 0.17 + seed * 2.3);
    return Math.max(hh, h * (1 - broken * w * 1.15));
  };
  const inGap = (a0, a1) => gaps.some(([g0, g1]) => a1 > g0 + 0.02 && a0 < g1 - 0.02);
  for (let r = 0; r < rows; r++) {
    let a = r % 2 ? -0.55 : 0;
    while (a < L - 0.01) {
      const len = Math.min(L - Math.max(0, a), (K.phone ? 1.7 : 1.05) + rnd() * 0.6), a0 = Math.max(0, a), a1 = Math.min(L, a + len);
      a += len;
      if (a1 - a0 < 0.15) continue;
      const mid = (a0 + a1) / 2, top = topAt(mid);
      if ((r + 1) * hh > top + 0.01) continue;
      if (inGap(a0, a1)) {
        // a lintel over a door: the courses above the door's height span it
        if (!(lintel && r * hh >= 2.3 && gaps.every(([g0, g1]) => a0 >= g0 - 1.2 && a1 <= g1 + 1.2))) continue;
      }
      const x = x0 + ux * mid, z = z0 + uz * mid, d = t * (0.94 + rnd() * 0.08);
      S.box(a1 - a0 - 0.03, hh - 0.02, d, x, y0 + r * hh, z, cols[Math.floor(rnd() * cols.length)], ry);
      if (moss > 0 && (r + 2) * hh > top && rnd() < moss) S.box(a1 - a0 - 0.1, 0.08, d * 0.8, x, y0 + (r + 1) * hh - 0.04, z, rnd() < 0.5 ? PAL.moss : PAL.moss2, ry);
    }
  }
  for (let m = 0; m <= Math.ceil(L); m++) if (!inGap(m - 0.3, m + 0.3)) lowTop = Math.min(lowTop, Math.floor(topAt(m) / hh) * hh);
  return lowTop;
}

/** A wall for the walker along the same line (from y0 to y0 + top), with its doors left open. */
export function wallFor(K, x0, z0, x1, z1, y0, top, t, gaps = []) {
  const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L;
  let a = 0;
  for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (g0 > a + 0.05) K.wall(x0 + ux * a, z0 + uz * a, x0 + ux * g0, z0 + uz * g0, t / 2, y0 - 0.5, y0 + Math.max(top, 1.0));
    a = Math.max(a, g1);
  }
  if (a < L - 0.05) K.wall(x0 + ux * a, z0 + uz * a, x1, z1, t / 2, y0 - 0.5, y0 + Math.max(top, 1.0));
}

/** A column of stacked drums with a base and a capital; `broken` leaves it short with its top drum gone. */
export function column(K, x, z, y0, h, r, { broken = false, cols = [PAL.stone, PAL.stone2], fluted = true } = {}) {
  const { S, T, rnd } = K, seg = K.phone ? 6 : 10;
  S.box(r * 2.6, 0.28, r * 2.6, x, y0, z, PAL.stone3);
  const drums = Math.max(1, Math.round(h / 0.9)), hh = (h - 0.56) / drums, upto = broken ? Math.max(1, Math.floor(drums * (0.3 + rnd() * 0.5))) : drums;
  for (let k = 0; k < upto; k++) S.add(new T.CylinderGeometry(r * (0.96 - k * 0.01), r * (0.98 - k * 0.01), hh - 0.03, seg), S.m4(x, y0 + 0.28 + (k + 0.5) * hh, z, rnd() * 0.3), cols[k % cols.length]);
  if (!broken) S.box(r * 2.5, 0.28, r * 2.5, x, y0 + h - 0.28, z, PAL.stone3, rnd() * 0.1);
  else S.add(new T.DodecahedronGeometry(r * 0.9, 0), S.m4(x + r * 1.6, gyLocal(K, x + r * 1.6, z) + r * 0.5, z, rnd(), 0.4, 0, 1.2, 0.7, 1), cols[0]);
  if (fluted && !K.phone) for (let k = 0; k < 3; k++) S.box(0.06, 0.05, r * 2.3, x, y0 + 0.28 + upto * hh - 0.02, z, PAL.moss, k * 1.05);
  K.post(x, z, r + 0.05);
  return broken ? 0.28 + upto * hh : h;
}
const gyLocal = (K, tx, tz) => K.gy(tx, tz);

/** A round arch of voussoirs between two piers at (x0, z0) and (x1, z1) (the opening between them), springing at ys. */
export function arch(K, x0, z0, x1, z1, y0, ys, t, { cols = [PAL.stone, PAL.stone2], keystone = PAL.stone3 } = {}) {
  const { S, T } = K, L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, ry = Math.atan2(-uz, ux), R = L / 2, n = K.phone ? 5 : 9;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  for (const s of [-1, 1]) {
    const px = cx + ux * s * (R + 0.35), pz = cz + uz * s * (R + 0.35);
    S.box(0.7, ys - y0, t, px, y0, pz, cols[0], ry);
    K.post(px, pz, 0.4);
  }
  for (let k = 0; k < n; k++) {
    const a0 = Math.PI * k / n, a1 = Math.PI * (k + 1) / n, am = (a0 + a1) / 2, rr = R + 0.32;
    const px = cx + ux * Math.cos(am) * rr, pz = cz + uz * Math.cos(am) * rr, py = ys + Math.sin(am) * rr;
    const g = new T.BoxGeometry(Math.PI * rr / n * 1.02, 0.64, t);
    const m = S.m4(px, py, pz, ry).multiply(new T.Matrix4().makeRotationZ(am - Math.PI / 2));
    S.add(g, m, k === Math.floor(n / 2) ? keystone : cols[k % cols.length]);
  }
}

/** A rough rock (a squashed dodecahedron) at three-local (x, y, z). */
export function rock(K, x, y, z, s, { col = PAL.rock, squash = 0.75, rot } = {}) {
  const { S, T, rnd } = K;
  S.add(new T.DodecahedronGeometry(s, 0), S.m4(x, y, z, rot ?? rnd() * TAU, rnd() * 0.4, rnd() * 0.3, 1 + rnd() * 0.25, squash + rnd() * 0.2, 1 + rnd() * 0.2), rnd() < 0.35 ? shade(col, -0.08) : col);
}

/**
 * A terrace for a floor over a slope: the floor at `fy` covering tx0..tx1 × tz0..tz1, its sides stone down into the
 * ground, paving on top, and steps down to the ground at its front (−z) between sx0 and sx1. The walker gets the
 * floor, the steps' ramp and the terrace's edges. Returns { fy }.
 */
export function terrace(K, tx0, tz0, tx1, tz1, fy, { sx0 = -1.2, sx1 = 1.2, pave = PAL.pave, side = PAL.stone2, steps = true, edges = true, paveTiles = true } = {}) {
  const { S, rnd } = K, w = tx1 - tx0, d = tz1 - tz0, cx = (tx0 + tx1) / 2, cz = (tz0 + tz1) / 2;
  const [lo] = K.groundRange(tx0, tz0, tx1, tz1, 6);
  const base = lo - 0.6, h = fy - base;
  // the body: courses of big blocks round its sides, a fill inside
  S.box(w - 0.1, h - 0.06, d - 0.1, cx, base, cz, PAL.stoneD);
  for (const [ax0, az0, ax1, az1] of [[tx0, tz0, tx1, tz0], [tx1, tz0, tx1, tz1], [tx1, tz1, tx0, tz1], [tx0, tz1, tx0, tz0]]) {
    stoneWall(K, ax0, az0, ax1, az1, base, h - 0.12, 0.5, { cols: [side, shade(side, -0.06)], broken: 0, moss: 0, course: K.phone ? 1.2 : 0.7 });
  }
  // the paving: slabs, a few tilted or missing (grass shows), a kerb round
  if (paveTiles && !K.phone) {
    const n = Math.max(2, Math.round(w / 1.7)), m = Math.max(2, Math.round(d / 1.7)), sw = w / n, sd = d / m;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const r = rnd();
      if (r < 0.06) { S.box(sw - 0.1, 0.06, sd - 0.1, tx0 + (i + 0.5) * sw, fy - 0.1, tz0 + (j + 0.5) * sd, PAL.moss); continue; }
      S.box(sw - 0.06, 0.12, sd - 0.06, tx0 + (i + 0.5) * sw, fy - 0.12 + (r < 0.12 ? 0.03 : 0), tz0 + (j + 0.5) * sd, r < 0.4 ? pave : shade(pave, r < 0.7 ? -0.05 : 0.05), r < 0.1 ? (r - 0.05) * 0.6 : 0);
    }
  } else S.box(w - 0.04, 0.12, d - 0.04, cx, fy - 0.12, cz, pave);
  K.floor(cx, cz, 0, 1, w / 2, d / 2, fy);
  // the steps at the front
  const front = K.gy((sx0 + sx1) / 2, tz0 - 0.3), rise = fy - front;
  let gaps = [];
  if (steps && rise > 0.18) {
    const n = Math.max(1, Math.ceil(rise / 0.22)), run = 0.36, sw = sx1 - sx0, smid = (sx0 + sx1) / 2;
    for (let k = 0; k < n; k++) {
      const top = fy - (k + 1) * (rise / n) + rise / n, zz = tz0 - (k + 0.5) * run;
      S.box(sw, Math.max(0.1, top - (front - 0.3)), run + 0.02, smid, front - 0.3, zz, k % 2 ? PAL.stone : PAL.stone2);
    }
    for (const sx of [sx0 - 0.25, sx1 + 0.25]) S.box(0.5, rise + 0.3, n * run + 0.1, sx, front - 0.3, tz0 - n * run / 2, PAL.stone3);
    K.floor(smid, tz0 - n * run / 2, 0, -1, sw / 2, n * run / 2 + 0.05, fy, front);
    gaps = [[sx0 - tx0, sx1 - tx0]];
  }
  // the edges stop one from walking off (or into) the terrace where it stands above a step
  if (edges && h > 0.5) {
    const y0 = base, top = fy - y0 + 0.9;
    for (const [ax0, az0, ax1, az1, g] of [[tx0, tz0, tx1, tz0, gaps], [tx1, tz0, tx1, tz1, []], [tx1, tz1, tx0, tz1, []], [tx0, tz1, tx0, tz0, []]]) wallFor(K, ax0, az0, ax1, az1, y0, top, 0.1, g);
  }
  return { fy, rise, front };
}

// ---- wood and cloth -------------------------------------------------------------------------------------------------

/** A pole from (x, y0, z) up `h`, leaning by (lx, lz) radians. */
export function pole(K, x, y0, z, h, r, col = PAL.wood, lx = 0, lz = 0) {
  const { S, T } = K;
  const m = S.m4(x, y0, z, 0, lx, lz).multiply(new T.Matrix4().makeTranslation(0, h / 2, 0));
  S.add(new T.CylinderGeometry(r * 0.85, r, h, K.phone ? 5 : 7), m, col);
}

/** A sloped cloth or frond sheet between four corners (three-local [x, y, z] each), a little sagging. */
export function sheetQuad(K, a, b, c2, d, col, { sag = 0.12, n = 4, both = true } = {}) {
  const { S, T } = K, pos = [];
  const P = (u, v) => { const x = a[0] * (1 - u) * (1 - v) + b[0] * u * (1 - v) + c2[0] * u * v + d[0] * (1 - u) * v, y = a[1] * (1 - u) * (1 - v) + b[1] * u * (1 - v) + c2[1] * u * v + d[1] * (1 - u) * v - Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * sag, z = a[2] * (1 - u) * (1 - v) + b[2] * u * (1 - v) + c2[2] * u * v + d[2] * (1 - u) * v; return [x, y, z]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const p00 = P(i / n, j / n), p10 = P((i + 1) / n, j / n), p11 = P((i + 1) / n, (j + 1) / n), p01 = P(i / n, (j + 1) / n);
    pos.push(...p00, ...p10, ...p11, ...p00, ...p11, ...p01);
    if (both) pos.push(...p00, ...p11, ...p10, ...p00, ...p01, ...p11);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  S.add(g, new T.Matrix4(), col);
}

/** A crate (three-local, foot at y). */
export function crate(K, x, y, z, s = 0.8, ry = 0) {
  const { S } = K;
  S.box(s, s, s, x, y, z, PAL.woodL, ry);
  for (const k of [-1, 1]) S.box(s + 0.03, 0.07, 0.07, x + Math.cos(ry) * 0, y + s / 2 + k * s * 0.35, z, PAL.woodD, ry);
}
/** A barrel (three-local, foot at y). */
export function barrel(K, x, y, z, r = 0.32, h = 0.85, tip = 0) {
  const { S, T } = K;
  const m = S.m4(x, y + (tip ? r : h / 2), z, K.rnd() * TAU, 0, tip ? Math.PI / 2 : 0);
  S.add(new T.CylinderGeometry(r * 0.88, r * 0.88, h, K.phone ? 7 : 10), m.clone().multiply(new T.Matrix4().makeScale(1, 1, 1)), PAL.wood);
  S.add(new T.CylinderGeometry(r * 0.96, r * 0.96, h * 0.6, K.phone ? 7 : 10), m, PAL.woodD);
  for (const k of [-0.42, 0.42]) S.add(new T.CylinderGeometry(r * 0.92, r * 0.92, 0.05, K.phone ? 7 : 10), m.clone().multiply(new T.Matrix4().makeTranslation(0, h * k, 0)), PAL.iron);
}

/** A bone (three-local) lying on the ground: a shaft and its knobs. */
export function bone(K, x, y, z, l = 0.5, ry = 0) {
  const { S, T } = K;
  S.add(new T.CylinderGeometry(0.035, 0.04, l, 5), S.m4(x, y + 0.04, z, ry, 0, Math.PI / 2), PAL.bone);
  for (const s of [-1, 1]) S.add(new T.IcosahedronGeometry(0.06, 0), S.m4(x + Math.cos(ry) * s * l / 2, y + 0.05, z - Math.sin(ry) * s * l / 2), PAL.bone);
}

// ---- things that move ------------------------------------------------------------------------------------------------

/**
 * A chest (its own meshes: body and lid on a hinge), foot at (x, y, z) three-local facing −z (the way one comes).
 * `set(open 0..1, { full })` eases the lid; gold glints inside while `full`. Returns { object, set, update(dt) }.
 */
export function chest(K, x, y, z, ry = 0, { w = 0.9, h = 0.52, d = 0.58, wood = PAL.wood, band = PAL.iron } = {}) {
  const { T } = K;
  const object = new T.Group(); object.name = 'chest'; object.position.set(x, y, z); object.rotation.y = ry;
  const B = parts(K.kit);
  B.box(w, h * 0.62, d, 0, 0, 0, wood);
  for (const bx of [-w * 0.36, w * 0.36]) B.box(0.07, h * 0.63, d + 0.02, bx, 0, 0, band);
  B.box(0.12, 0.14, 0.04, 0, h * 0.4, -d / 2 - 0.01, PAL.gold);
  B.box(w - 0.1, 0.04, d - 0.1, 0, h * 0.5, 0, PAL.woodD);
  const body = K.mesh(B, 'chest-body');
  object.add(body);
  const L = parts(K.kit);
  const lid = new T.Group(); lid.position.set(0, h * 0.62, d / 2);
  // the lid's barrel top, hinged at the back
  const sh = new T.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h * 0.16); sh.quadraticCurveTo(w / 2, h * 0.38, 0, h * 0.4); sh.quadraticCurveTo(-w / 2, h * 0.38, -w / 2, h * 0.16); sh.closePath();
  // extruded along +z, moved to span the depth from the hinge (z = 0) to the front (z = −d)
  L.add(new T.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: K.phone ? 3 : 6 }).translate(0, 0, -d), new T.Matrix4(), wood);
  for (const bx of [-w * 0.36, w * 0.36]) L.box(0.075, h * 0.42, d + 0.02, bx, 0, -d / 2, band);
  lid.add(K.mesh(L, 'chest-lid'));
  object.add(lid);
  // what glints inside: a heap of coins and a glow
  const G = parts(K.kit);
  G.add(new T.SphereGeometry(w * 0.38, 8, 4, 0, TAU, 0, Math.PI / 2), G.m4(0, h * 0.42, 0, 0, 0, 0, 1, 0.35, 0.65), PAL.gold);
  for (let k = 0; k < 5; k++) G.cyl(0.05, 0.05, 0.012, 8, (k - 2) * 0.12, h * 0.52, (k % 2 - 0.5) * 0.12, PAL.gold, 0.3, (k - 2) * 0.3);
  const gold = K.mesh(G, 'chest-gold', { ink: false });
  object.add(gold);
  const glint = glowSprite(T, '#ffd870', 1.1, 0); glint.position.set(0, h * 0.7, 0); object.add(glint);
  K.glows.push(glint);
  let cur = 0, want = 0, full = false;
  const api = {
    object, lid, body,
    set(open, o = {}) { want = clamp(open, 0, 1); if (o.full !== undefined) full = !!o.full; },
    snap() { cur = want; },
    update(dt) {
      cur = approach(cur, want, dt, 2.2);
      lid.rotation.x = ease(cur) * 1.9;
      gold.visible = full && cur > 0.05;
      glint.material.opacity = full ? 0.55 * cur : 0;
    },
  };
  api.update(0);
  return api;
}

/** Flames (cones of the fire's colours), a glow and a pool light, at three-local (x, y, z): set(lit 0..1), update(t). */
export function flames(K, x, y, z, s = 1, { light = true } = {}) {
  const { T } = K;
  const object = new T.Group(); object.position.set(x, y, z);
  const fm = flameMats(T);
  const list = [];
  [[0.3, 0.75, 0], [0.22, 0.6, 1], [0.12, 0.42, 2]].forEach(([r, h, k], i) => {
    const f = new T.Mesh(coneOf(T, r * s, h * s), fm[k]);
    f.position.set((i - 1) * 0.05 * s, h * s / 2, (i % 2) * 0.05 * s);
    object.add(f); list.push([f, h * s, i]);
  });
  const glow = glowSprite(T, '#ff9a40', 3.2 * s, 0.6, { fog: false }); glow.position.set(0, 0.5 * s, 0); object.add(glow);
  K.glows.push(glow);
  const L = { pos: null, power: 16 * s, range: 12 * s, color: '#ff9a50', on: 1, obj: object };
  if (light) K.lights.push(L);
  let lit = 1;
  K.group.add(object);
  return {
    object, light: L,
    set(v) { lit = v; object.visible = v > 0.02; L.on = v; },
    update(t, lamps = 0) {
      if (!object.visible) return;
      for (const [f, h, i] of list) {
        const k = (0.85 + 0.18 * Math.sin(t * (9 + i * 3) + i) + 0.08 * Math.sin(t * 23 + i * 2)) * lit;
        f.scale.set(1 + 0.08 * Math.sin(t * 7 + i), Math.max(0.01, k), 1 + 0.08 * Math.cos(t * 6 + i));
        f.position.y = (h * k) / 2;
        f.rotation.y = t * (0.6 + i * 0.3);
      }
      glow.material.opacity = (0.3 + 0.55 * lamps) * lit * (0.9 + 0.1 * Math.sin(t * 13));
      glow.scale.setScalar(s * (2.4 + 4 * lamps));
    },
  };
}
let FLAME = null;
function flameMats(T) { return (FLAME ??= ['#ff7a2a', '#ffb02e', '#fff0a0'].map((c) => new T.MeshBasicMaterial({ color: new T.Color(c) }))); }
const CONES = new Map();
function coneOf(T, r, h) { const k = `${r.toFixed(3)},${h.toFixed(3)}`; let g = CONES.get(k); if (!g) { g = new T.ConeGeometry(r, h, 6); CONES.set(k, g); } return g; }
