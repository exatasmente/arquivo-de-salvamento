// The sailing boat: a wooden hull of nine metres by three with a real sheer (the deck edge sweeps up to the bow and a
// little to the stern), a rounded bow, painted strakes, a boot-top and red antifouling; a deck of planks inside the
// bulwarks one walks on, a cap rail, a small cabin trunk with portholes and a hatch, a mast with spreaders, shrouds and
// stays, a boom with its sheet, a mainsail and a jib of cloth that fill by the wind's side and luff when the boat
// points too high, a ship's wheel on a pedestal turning the rudder, oars shipped along the rails (out in the oarlocks while one
// rows), fenders, a pennant at the masthead, a lantern on the backstay, and a wake.
//
// The boat's own frame: +x to starboard (right), +y up, +z aft; the bow is at -z, as a look with yaw 0 looks to -z,
// so a boat with heading h is turned by h about y. Its waterline is y = 0 of that frame.
//
//   const b = createBoat(kit, sea);  scene.add(b.group, b.wake);
//   b.set({ x, z, h, heel, boom, sail, v, rudder?, oars?, beta? }, t);   // each frame
//   b.deck([x, z]) → y | null;  b.toWorld([x, z] | [x, y, z]) → [x, y, z];  b.toLocal([x, y, z]) → [x, y, z]
import { windAt } from '../world/island.js';
import { meet, NO_GO, BOAT, wing } from '../world/sail.js';
import { parts, glowSprite, createFlag } from './places.js';
import { createCloth } from './cloth.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- the lines -----------------------------------------------------------------------------------------------
const LEN = BOAT.length, BOW = -LEN / 2, BEAM = BOAT.beam / 2;
const tOf = (z) => (z - BOW) / LEN;                 // 0 at the stem, 1 at the transom
const zOf = (t) => BOW + t * LEN;
/** Half the beam at the sheer, at t: an elliptic, rounded entry, the widest just aft of the middle, a broad transom. */
export function halfBeam(t) {
  if (t <= 0) return 0;
  const fwd = t < 0.5 ? Math.pow(1 - Math.pow(1 - t / 0.5, 2.3), 0.55) : 1;
  const aft = t > 0.58 ? 1 - 0.24 * Math.pow((t - 0.58) / 0.42, 2) : 1;
  return BEAM * fwd * aft;
}
/** The sheer: the height of the deck edge over the waterline. */
export const sheer = (t) => 0.92 + 0.5 * Math.pow(Math.max(0, 0.58 - t) / 0.58, 2) + 0.16 * Math.pow(Math.max(0, t - 0.58) / 0.42, 2);
/** The keel line: the bottom at the centreline (the forefoot rounds up into the stem; the run rises to the transom). */
const keel = (t) => -0.78 * Math.pow(Math.sin(Math.PI * 0.5 * Math.min(1, t / 0.32)), 0.8) + 0.42 * Math.pow(Math.max(0, t - 0.7) / 0.3, 2);
const BULWARK = 0.3, RAIL = 0.12;
/** The deck's height at t (the middle of the deck; it is cambered a little). */
const deckY = (t) => sheer(t) - BULWARK;
const T_DECK0 = 0.045, T_DECK1 = 0.99;

// the cabin trunk and the mast, in the boat's frame
const CABIN = { z0: -1.15, z1: 0.95, half: 0.72, h: 0.58 };
const MAST = { z: -1.75, h: 9.2 };
const BOOM = { y: 1.8, len: 3.7 };
const STERN = zOf(1);
const WHEEL = { z: 2.92, y: 1.08, r: 0.42 };

export const HELM_AT = [0, 3.5];
/** Where one steps aboard from a pier: on each side deck, just inside the rail, every metre or so. */
export const BOARD_AT = [-2.6, -1.5, -0.4, 0.7, 1.8, 2.9].flatMap((z) => {
  const x = +(halfBeam(tOf(z)) - RAIL - 0.26).toFixed(2);
  return [[-x, z], [x, z]];
});

/** The walkable height over a point of the deck in the boat's frame ([x, z]), or null off the deck. */
export function deckAt(x, z) {
  const t = tOf(z);
  if (t < T_DECK0 || t > T_DECK1) return null;
  const hb = halfBeam(t) - RAIL - 0.02;
  if (hb <= 0.05 || Math.abs(x) > hb) return null;
  let y = deckY(t) + 0.04 * (1 - (x / hb) ** 2);
  if (z > CABIN.z0 && z < CABIN.z1 && Math.abs(x) < CABIN.half) y = deckY(tOf(CABIN.z0)) + CABIN.h + 0.06 * (1 - (x / CABIN.half) ** 2);
  return y;
}

/** The hull: stations along the length, each a section from the starboard sheer round the bilge to the keel and up. */
function hullGeometry(T) {
  const NS = 30, NH = 9;
  const ts = [];
  for (let i = 0; i <= NS; i++) { const u = i / NS; ts.push(0.002 + 0.998 * (u < 0.3 ? 0.3 * Math.pow(u / 0.3, 1.7) : u)); }
  const sec = (t) => {
    const hb = halfBeam(t), top = sheer(t), bot = keel(t);
    const pts = [];
    for (let k = 0; k <= NH; k++) {
      const phi = (k / NH) * Math.PI / 2;
      const x = hb * Math.pow(Math.cos(phi), 0.55) * (1 - 0.06 * Math.sin(phi));
      const y = top - (top - bot) * Math.pow(Math.sin(phi), 1.15);
      pts.push([x, y, phi]);
    }
    return pts;
  };
  const S = ts.map(sec);
  const pos = [], strake = [];
  const quad = (a, b, c, d, s) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); strake.push(s, s); };
  for (let i = 0; i < NS; i++) {
    const t0 = ts[i], t1 = ts[i + 1], z0 = zOf(t0), z1 = zOf(t1);
    for (let k = 0; k < NH; k++) {
      for (const side of [1, -1]) {
        const p = (sx, k2, z) => [side * sx[k2][0], sx[k2][1], z];
        const a = p(S[i], k, z0), b = p(S[i + 1], k, z1), c = p(S[i + 1], k + 1, z1), d = p(S[i], k + 1, z0);
        if (side > 0) quad(a, b, c, d, k); else quad(a, d, c, b, k);
      }
    }
  }
  // the transom: a flat face closing the stern
  const last = S[NS], zt = zOf(ts[NS]);
  for (let k = 0; k < NH; k++) {
    const a = [last[k][0], last[k][1], zt], b = [last[k + 1][0], last[k + 1][1], zt];
    const am = [-a[0], a[1], zt], bm = [-b[0], b[1], zt];
    pos.push(...a, ...am, ...bm, ...a, ...bm, ...b); strake.push(-1, -1);
  }
  // the stem: the very bow is a narrow rounded post up to the sheer
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return { g, strake };
}

/** A flat strip following the sheer (the cap rail), the bulwark's inner face, and the deck between. */
function deckGeometry(T) {
  const N = 34, pos = [], kind = [];
  const ts = Array.from({ length: N + 1 }, (_, i) => T_DECK0 + (T_DECK1 - T_DECK0) * (i / N));
  const tri = (a, b, c, k) => { pos.push(...a, ...b, ...c); kind.push(k); };
  for (let i = 0; i < N; i++) {
    const t0 = ts[i], t1 = ts[i + 1], z0 = zOf(t0), z1 = zOf(t1);
    const h0 = halfBeam(t0), h1 = halfBeam(t1);
    for (const s of [1, -1]) {
      // cap rail: from outside the sheer to inside it, a little proud
      const o0 = [s * (h0 + 0.03), sheer(t0) + 0.05, z0], o1 = [s * (h1 + 0.03), sheer(t1) + 0.05, z1];
      const in0 = [s * (h0 - RAIL), sheer(t0) + 0.05, z0], in1 = [s * (h1 - RAIL), sheer(t1) + 0.05, z1];
      const d0 = [s * (h0 - RAIL), deckY(t0), z0], d1 = [s * (h1 - RAIL), deckY(t1), z1];
      const lo0 = [s * (h0 + 0.03), sheer(t0) - 0.04, z0], lo1 = [s * (h1 + 0.03), sheer(t1) - 0.04, z1];
      if (s > 0) {
        tri(o0, in0, in1, 0); tri(o0, in1, o1, 0);
        tri(in0, d0, d1, 1); tri(in0, d1, in1, 1);
        tri(lo0, o0, o1, 0); tri(lo0, o1, lo1, 0);
      } else {
        tri(o0, in1, in0, 0); tri(o0, o1, in1, 0);
        tri(in0, d1, d0, 1); tri(in0, in1, d1, 1);
        tri(lo0, o1, o0, 0); tri(lo0, lo1, o1, 0);
      }
    }
    // the deck: planks across, in strips along the length
    const P = 7;
    for (let j = 0; j < P; j++) {
      const u0 = -1 + (2 * j) / P, u1 = -1 + (2 * (j + 1)) / P;
      const w0 = h0 - RAIL, w1 = h1 - RAIL;
      const y = (t, u) => deckY(t) + 0.04 * (1 - u * u);
      const a = [u0 * w0, y(t0, u0), z0], b = [u1 * w0, y(t0, u1), z0], c = [u1 * w1, y(t1, u1), z1], d = [u0 * w1, y(t1, u0), z1];
      tri(a, c, b, 2 + (j % 2)); tri(a, d, c, 2 + (j % 2));
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return { g, kind };
}

/** A sail: a grid over a triangle (luff from tack to head, foot from tack to clew), CPU shaped every frame. */
function sailGrid(T, nu, nv) {
  const n = (nu + 1) * (nv + 1);
  const pos = new Float32Array(n * 3), idx = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j, b = (i + 1) * (nv + 1) + j;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export function createBoat(kit, sea, { quality = 'alta' } = {}) {
  const T = kit.T;
  const root = new T.Group(); root.name = 'boat';
  root.rotation.order = 'YXZ';
  const C = {
    sheer: ['#2f7f9a', '#3a8fd8'], top: ['#fff1e0', '#ffffff'], topB: ['#f4e4d2', '#f2f4fa'], boot: ['#ff6f61', '#ff6f61'], bottom: ['#c0566a', '#e07a5a'],
    rail: ['#a8765a', '#c89a72'], bulwark: ['#f4e4d2', '#f4f6fb'], deckA: ['#d8b48a', '#e8c49a'], deckB: ['#c8a47a', '#dcb88e'],
    wood: ['#c08a5e', '#d8a878'], woodD: ['#8a5a44', '#a8724e'], cabin: ['#fff1e0', '#ffffff'], cabinTop: ['#d8b48a', '#e8c49a'],
    port: ['#2a3046', '#34405e'], iron: ['#4a4856', '#5a5c76'], rope: ['#e8dcc0', '#f4ecd8'], fender: ['#f4f0e6', '#ffffff'], ring: ['#ff6f61', '#ff5a5a'],
  };
  // ---- the hull and the deck -------------------------------------------------------------------------------------
  const H = parts(kit);
  {
    const { g, strake } = hullGeometry(T);
    const P = g.attributes.position, ca = new Float32Array(P.count * 3), cb = new Float32Array(P.count * 3);
    const c0 = new T.Color(), c1 = new T.Color();
    for (let f = 0; f < P.count / 3; f++) {
      const s = strake[Math.floor(f / 1)] ?? 0;
      const y = (P.getY(f * 3) + P.getY(f * 3 + 1) + P.getY(f * 3 + 2)) / 3;
      let pair;
      if (s < 0) pair = C.top;
      else if (s === 0) pair = C.sheer;
      else if (y > 0.2) pair = s % 2 ? C.top : C.topB;
      else if (y > 0.02) pair = C.boot;
      else pair = C.bottom;
      c0.set(pair[0]); c1.set(pair[1]);
      for (let v = 0; v < 3; v++) { ca.set([c0.r, c0.g, c0.b], (f * 3 + v) * 3); cb.set([c1.r, c1.g, c1.b], (f * 3 + v) * 3); }
    }
    g.setAttribute('colA', new T.BufferAttribute(ca, 3)); g.setAttribute('colB', new T.BufferAttribute(cb, 3));
    H.list.push([g, null]);
  }
  const D = parts(kit);
  {
    const { g, kind } = deckGeometry(T);
    const P = g.attributes.position, ca = new Float32Array(P.count * 3), cb = new Float32Array(P.count * 3);
    const c0 = new T.Color(), c1 = new T.Color();
    for (let f = 0; f < P.count / 3; f++) {
      const pair = [C.rail, C.bulwark, C.deckA, C.deckB][kind[f]];
      c0.set(pair[0]); c1.set(pair[1]);
      for (let v = 0; v < 3; v++) { ca.set([c0.r, c0.g, c0.b], (f * 3 + v) * 3); cb.set([c1.r, c1.g, c1.b], (f * 3 + v) * 3); }
    }
    g.setAttribute('colA', new T.BufferAttribute(ca, 3)); g.setAttribute('colB', new T.BufferAttribute(cb, 3));
    D.list.push([g, null]);
  }
  // the stem post and the stem head
  {
    const tS = 0.004, top = sheer(tS);
    const stem = new T.CylinderGeometry(0.07, 0.09, top - keel(0.02) + 0.1, 6);
    H.add(stem, H.m4(0, (top + keel(0.02)) / 2, BOW + 0.03, 0, -0.12), C.rail);
  }
  // the cabin trunk: rounded walls, a cambered roof, portholes, a sliding hatch, grab rails
  const cy = deckY(tOf(CABIN.z0));
  const cabinLen = CABIN.z1 - CABIN.z0, cmz = (CABIN.z0 + CABIN.z1) / 2;
  D.add(D.bevelBox(CABIN.half * 2, CABIN.h + 0.25, cabinLen, 0.18), D.m4(0, cy - 0.25 + (CABIN.h + 0.25) / 2, cmz), C.cabin);
  {
    const roof = new T.CylinderGeometry(1, 1, cabinLen + 0.12, 14, 1, true, Math.PI - 0.62, 1.24);
    roof.rotateX(Math.PI / 2);
    D.add(roof, D.m4(0, cy + CABIN.h - 0.4, cmz, 0, 0, 0, CABIN.half * 1.05 / Math.sin(0.62), 0.5, 1), C.cabinTop);
  }
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const pz = CABIN.z0 + 0.45 + k * 0.6;
    const ph = new T.CylinderGeometry(0.11, 0.11, 0.06, 10); ph.rotateZ(Math.PI / 2);
    D.add(ph, D.m4(s * (CABIN.half + 0.005), cy + CABIN.h * 0.55, pz), C.port);
    const rim = new T.TorusGeometry(0.12, 0.022, 4, 12); rim.rotateY(Math.PI / 2);
    D.add(rim, D.m4(s * (CABIN.half + 0.03), cy + CABIN.h * 0.55, pz), C.iron);
  }
  // hatch and grab rails on the roof; the companionway at the aft end
  D.box(0.7, 0.12, 0.8, 0, cy + CABIN.h + 0.02, CABIN.z1 - 0.55, C.wood);
  for (const s of [-1, 1]) D.box(0.05, 0.08, 1.3, s * 0.55, cy + CABIN.h + 0.04, cmz - 0.15, C.wood);
  D.box(0.62, CABIN.h * 0.8, 0.04, 0, cy, CABIN.z1 + 0.005, C.woodD);
  // a life ring on the cabin side, fenders hung over the rails
  { const r = new T.TorusGeometry(0.22, 0.06, 6, 14); r.rotateY(Math.PI / 2); D.add(r, D.m4(-(CABIN.half + 0.06), cy + CABIN.h * 0.5, CABIN.z0 + 0.25), C.ring); }
  for (const s of [-1, 1]) for (const z of [-0.6, 1.6]) {
    const t = tOf(z), x = s * (halfBeam(t) + 0.12);
    D.cyl(0.1, 0.1, 0.5, 8, x, sheer(t) - 0.75, z, C.fender);
    D.add(new T.CylinderGeometry(0.008, 0.008, 0.28, 3), D.m4(x, sheer(t) - 0.13, z), C.rope);
  }
  // a cleat at the bow and two at the stern quarters, a small anchor on the foredeck
  for (const [x, z] of [[0, BOW + 0.6], [-1.0, STERN - 0.35], [1.0, STERN - 0.35]]) D.box(0.26, 0.06, 0.08, x, deckY(tOf(z)) + 0.02, z, C.iron);
  D.box(0.4, 0.06, 0.12, 0.25, deckY(tOf(BOW + 1.2)) + 0.02, BOW + 1.2, C.iron);
  // the rudder hung on the transom
  H.add(new T.CylinderGeometry(0.05, 0.05, 0.5, 6), H.m4(0, sheer(1) + 0.1, STERN + 0.1), C.iron);
  // the mast, the spreaders, the shrouds and the stays
  const md = deckY(tOf(MAST.z)), mastTop = md + MAST.h;
  D.add(new T.CylinderGeometry(0.06, 0.1, MAST.h + 0.4, 8), D.m4(0, md - 0.4 + (MAST.h + 0.4) / 2, MAST.z), C.wood);
  D.add(new T.CylinderGeometry(0.11, 0.11, 0.18, 8), D.m4(0, md + 0.06, MAST.z), C.woodD);
  const spr = md + MAST.h * 0.58;
  D.add(new T.CylinderGeometry(0.035, 0.045, 2.2, 5), D.m4(0, spr, MAST.z, 0, 0, Math.PI / 2), C.wood);
  const line = (a, b, r, c) => {
    const va = new T.Vector3(...a), vb = new T.Vector3(...b), l = va.distanceTo(vb);
    const g = new T.CylinderGeometry(r, r, l, 4);
    const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
    D.add(g, new T.Matrix4().compose(va.clone().add(vb).multiplyScalar(0.5), q, new T.Vector3(1, 1, 1)), c);
  };
  const chainT = tOf(MAST.z + 0.15), chainX = halfBeam(chainT);
  for (const s of [-1, 1]) {
    line([s * 1.1, spr, MAST.z], [s * chainX, sheer(chainT), MAST.z + 0.15], 0.012, C.iron);
    line([0, mastTop - 0.1, MAST.z], [s * 1.1, spr, MAST.z], 0.012, C.iron);
    line([0, md + MAST.h * 0.5, MAST.z], [s * chainX, sheer(chainT), MAST.z + 0.35], 0.01, C.iron);
  }
  const stemHead = [0, sheer(0.012) + 0.08, BOW + 0.12];
  line([0, mastTop - 0.15, MAST.z], stemHead, 0.012, C.iron);
  line([0, mastTop - 0.05, MAST.z], [0, sheer(1) + 0.15, STERN - 0.05], 0.012, C.iron);
  const hull = H.mesh('hull', { flat: false });
  // the hull reads round in the toon day: its normals smoothed over the faces that meet
  { const g = hull.geometry; g.attributes.normal.array.set(g.attributes.aSmooth.array); g.attributes.normal.needsUpdate = true; }
  const deck = D.mesh('deck');
  root.add(hull, deck);

  // ---- the wheel: a spoked wheel on a pedestal with its binnacle, and the rudder it moves ---------------------------
  const wd = deckY(tOf(WHEEL.z));
  {
    const B = parts(kit);
    B.cyl(0.1, 0.14, WHEEL.y - 0.05, 8, 0, wd, WHEEL.z - 0.2, C.wood);
    B.cyl(0.16, 0.16, 0.05, 10, 0, wd, WHEEL.z - 0.2, C.woodD);
    // the binnacle: a brass dome with a glass top over the compass
    B.cyl(0.15, 0.13, 0.12, 10, 0, wd + WHEEL.y - 0.05, WHEEL.z - 0.2, ['#c8a050', '#e0b860']);
    B.add(new T.SphereGeometry(0.13, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), B.m4(0, wd + WHEEL.y + 0.07, WHEEL.z - 0.2), ['#c8a050', '#e0b860']);
    B.cyl(0.03, 0.03, 0.22, 6, 0, wd + WHEEL.y, WHEEL.z - 0.1, ['#c8a050', '#e0b860'], Math.PI / 2);
    root.add(B.mesh('pedestal'));
  }
  const wheel = new T.Group();
  wheel.position.set(0, wd + WHEEL.y, WHEEL.z);
  {
    const B = parts(kit);
    B.add(new T.TorusGeometry(WHEEL.r, 0.032, 6, 24), B.m4(0, 0, 0), C.wood);
    B.cyl(0.07, 0.07, 0.1, 10, 0, 0, -0.05, C.woodD, Math.PI / 2);
    B.cyl(0.03, 0.03, 0.02, 8, 0, 0, 0.05, ['#c8a050', '#e0b860'], Math.PI / 2);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2, g = new T.CylinderGeometry(0.016, 0.022, WHEEL.r + 0.12, 5);
      g.translate(0, (WHEEL.r + 0.12) / 2, 0);
      B.add(g, B.m4(0, 0, 0, 0, 0, a), C.woodD);
      // the handles past the rim, turned
      const h = new T.CylinderGeometry(0.025, 0.02, 0.12, 6); h.translate(0, WHEEL.r + 0.16, 0);
      B.add(h, B.m4(0, 0, 0, 0, 0, a), k === 0 ? ['#c8a050', '#e0b860'] : C.wood);
    }
    wheel.add(B.mesh('wheel'));
  }
  root.add(wheel);
  const rudderPivot = new T.Group();
  rudderPivot.position.set(0, 0, STERN + 0.04);
  {
    const B = parts(kit);
    B.add(B.bevelBox(0.07, 1.55, 0.55), B.m4(0, -0.25, 0.27), C.rail);
    B.cyl(0.04, 0.04, 1.2, 6, 0, -0.5, 0.02, C.iron);
    rudderPivot.add(B.mesh('rudder'));
  }
  root.add(rudderPivot);

  // ---- the boom and the mainsail -----------------------------------------------------------------------------
  const boomPivot = new T.Group();
  boomPivot.position.set(0, md + BOOM.y, MAST.z);
  root.add(boomPivot);
  {
    const B = parts(kit);
    const g = new T.CylinderGeometry(0.055, 0.065, BOOM.len, 7); g.rotateX(Math.PI / 2);
    B.add(g, B.m4(0, 0, BOOM.len / 2), C.wood);
    B.add(new T.SphereGeometry(0.07, 6, 5), B.m4(0, 0, BOOM.len), C.woodD);
    boomPivot.add(B.mesh('boom'));
  }
  const sailMat = kit.make({ dual: true, side: T.DoubleSide });
  // the cloth: a grid over each sail (finer on a computer), seams every few rows, a row of reef points, a coloured band
  const NU = quality === 'celular' ? 7 : 11, NV = quality === 'celular' ? 9 : 15;
  const HEAD = md + MAST.h - 0.35 - (md + BOOM.y), CLEWZ = BOOM.len - 0.12;
  const sailCol = (stripe) => (u, v) => {
    const seam = Math.abs(((v * 7) % 1) - 0.5) > 0.44, reef = Math.abs(v - 0.2) < 0.02 && Math.round(u * 10) % 2 === 0;
    void stripe;
    if (reef) return ['#d8c4a8', '#d8d8dc'];
    return seam ? ['#ecd9c0', '#f2f1ea'] : ['#f6e6d0', '#fffaf2'];
  };
  // the mainsail, in the boom's frame: luff up the mast, foot along the boom, a belly cut into it, the roach curved
  // (a headboard of a third of a metre at the top, so the cloth there has a width and lies smooth)
  const mainRest = (u, v) => {
    const chord = (1 - v) * CLEWZ + v * 0.32 + Math.sin(Math.PI * v) * 0.35;
    return [0.1 * chord * Math.sin(Math.PI * u) * (1 - 0.3 * v), 0.06 + v * HEAD, 0.08 + u * chord];
  };
  const mainCloth = createCloth(T, { nu: NU, nv: NV, rest: mainRest, pinned: (i, j) => i === 0 || j === 0 || j === NV, colour: sailCol(true), iterations: quality === 'celular' ? 4 : 6 });
  const main = new T.Mesh(mainCloth.geometry, sailMat);
  main.castShadow = true; main.receiveShadow = false; main.frustumCulled = false;
  boomPivot.add(main);
  // the main furled on the boom when it is down
  const furl = new T.Mesh(new T.CylinderGeometry(0.13, 0.1, BOOM.len * 0.92, 7).rotateX(Math.PI / 2).translate(0, 0.14, BOOM.len * 0.48), kit.mat('#f0dcc4'));
  furl.castShadow = true;
  kit.outline(furl);
  boomPivot.add(furl);
  // the mainsheet: from the boom's end down to the deck
  const sheetG = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]);
  const sheetLine = new T.Line(sheetG, new T.LineBasicMaterial({ color: '#5a4a40' }));
  sheetLine.frustumCulled = false;
  root.add(sheetLine);

  // ---- the jib's stay ------------------------------------------------------------------
  const stayTop = new T.Vector3(0, mastTop - 1.3, MAST.z + (stemHead[2] - MAST.z) * (1.3 / (mastTop - stemHead[1] + 1.3)) * 0);
  const tack = new T.Vector3(...stemHead);
  const headJ = new T.Vector3(0, md + MAST.h * 0.78, MAST.z - 0.15);
  const stayDir = headJ.clone().sub(tack).normalize();
  const jibPivot = new T.Group();
  jibPivot.position.copy(tack);
  jibPivot.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), stayDir);
  const jibSwing = new T.Group();
  jibPivot.add(jibSwing);
  root.add(jibPivot);
  const jibLen = headJ.distanceTo(tack);
  // the clew, at rest on the centreline, in the pivot's frame
  const clewBoat = new T.Vector3(0, deckY(tOf(MAST.z + 0.9)) + 0.75, MAST.z + 0.9);
  const inv = jibPivot.quaternion.clone().invert();
  const clewJ = clewBoat.clone().sub(tack).applyQuaternion(inv);
  // the jib, in the boat's frame: luff along the stay, its clew held by the sheet where the boom's angle puts it
  const JNU = NU - 2, JNV = NV - 3;
  const jibRest = (u, v) => {
    const c = clewBoat.clone().sub(tack), hd = headJ.clone().sub(tack), chord = (1 - v) * c.length();
    const k = (1 - v) + v * 0.06;
    return [tack.x + v * hd.x + u * k * c.x + 0.1 * chord * Math.sin(Math.PI * u), tack.y + v * hd.y + u * k * c.y, tack.z + v * hd.z + u * k * c.z];
  };
  const jibCloth = createCloth(T, { nu: JNU, nv: JNV, rest: jibRest, pinned: (i, j) => i === 0 || (i === 0 && j === JNV) || (i === JNU && j === 0), colour: sailCol(false), iterations: quality === 'celular' ? 4 : 6 });
  const jib = new T.Mesh(jibCloth.geometry, sailMat);
  jib.castShadow = true; jib.receiveShadow = false; jib.frustumCulled = false;
  root.add(jib);
  const jibFurl = new T.Mesh(new T.CylinderGeometry(0.07, 0.05, jibLen, 6).translate(0, jibLen / 2, 0), kit.mat('#f0dcc4'));
  jibPivot.add(jibFurl);

  // ---- the pennant, the lantern, the oars -------------------------------------------------------------------
  const pennant = createFlag(kit, { w: 1.2, h: 0.28, pennant: true, color: ['#ff6f61', '#ff3f5a'], nu: 10, nv: 1 });
  pennant.group.position.set(0, mastTop + 0.12, MAST.z);
  root.add(pennant.group);
  {
    const B = parts(kit);
    B.cyl(0.015, 0.015, 0.5, 4, 0, mastTop - 0.2, MAST.z, C.iron);
    B.add(new T.SphereGeometry(0.06, 6, 5), B.m4(0, mastTop + 0.32, MAST.z), C.iron);
    root.add(B.mesh('masthead'));
  }
  // telltales: short yarns on the lower shrouds at eye height, streaming in the wind across the deck (read from the helm)
  const tells = [-1, 1].map((s) => {
    const f = createFlag(kit, { w: 0.42, h: 0.07, pennant: true, color: s > 0 ? ['#3fd49a', '#2fd08a'] : ['#ff6f61', '#ff5a5a'], nu: 5, nv: 1 });
    const k = 0.24;   // a quarter of the way up the lower shroud
    const top = [s * 1.1, md + MAST.h * 0.58, MAST.z], foot = [s * chainX, sheer(chainT), MAST.z + 0.15];
    f.group.position.set(foot[0] + (top[0] - foot[0]) * k, foot[1] + (top[1] - foot[1]) * k, foot[2] + (top[2] - foot[2]) * k);
    root.add(f.group);
    return f;
  });
  const lanternAt = new T.Vector3(0, sheer(1) + 1.6, STERN - 0.35);
  const lanternBody = new T.Group();
  lanternBody.position.copy(lanternAt);
  {
    const B = parts(kit);
    B.cyl(0.11, 0.1, 0.05, 6, 0, -0.17, 0, C.iron);
    B.cyl(0.05, 0.11, 0.08, 6, 0, 0.13, 0, C.iron);
    for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + 0.4; B.cyl(0.01, 0.01, 0.26, 3, Math.cos(a) * 0.09, -0.13, Math.sin(a) * 0.09, C.iron); }
    B.add(new T.TorusGeometry(0.04, 0.01, 3, 8), B.m4(0, 0.26, 0), C.iron);
    lanternBody.add(B.mesh('lantern', { ink: false }));
  }
  const lanternGlass = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 0.22, 6), new T.MeshBasicMaterial({ color: new T.Color('#ffd27a') }));
  lanternGlass.position.y = -0.02;
  lanternBody.add(lanternGlass);
  const lanternHalo = glowSprite(T, '#ffc46a', 1.6, 0, { fog: false });
  lanternBody.add(lanternHalo);
  root.add(lanternBody);
  // the lantern hangs from the backstay on a short post at the stern
  {
    const B = parts(kit);
    B.cyl(0.03, 0.035, 1.75, 6, 0, sheer(1) - 0.05, STERN - 0.35, C.wood);
    B.box(0.06, 0.05, 0.3, 0, sheer(1) + 1.68, STERN - 0.35, C.wood);
    root.add(B.mesh('lantern-post'));
  }
  // the oars: a loom, a grip and a blade; shipped along the rails, out in the oarlocks while one rows
  const oarG = (() => {
    const B = parts(kit);
    const loom = new T.CylinderGeometry(0.035, 0.035, 3.2, 6); loom.rotateX(Math.PI / 2);
    B.add(loom, B.m4(0, 0, 0), C.wood);
    B.add(B.bevelBox(0.03, 0.18, 0.7, 0.02), B.m4(0, 0, 1.75), C.wood);
    B.add(new T.CylinderGeometry(0.045, 0.045, 0.3, 6).rotateX(Math.PI / 2), B.m4(0, 0, -1.55), C.woodD);
    return B.geometry();
  })();
  const oarMat = kit.dual({ flat: true });
  const oarLock = tOf(0.3);
  const oars = [-1, 1].map((s) => {
    const pivot = new T.Group();
    pivot.position.set(s * (halfBeam(oarLock) - 0.02), sheer(oarLock) + 0.1, 0.3);
    const m = new T.Mesh(oarG, oarMat); m.castShadow = true; m.rotation.order = 'YXZ';
    kit.outline(m);
    pivot.add(m);
    root.add(pivot);
    return { pivot, m, s };
  });

  // ---- the wake: a churned strip right behind the stern and the two arms of the V that spread from it --------
  const WN = 48, RIB = 3;
  const wPos = new Float32Array(RIB * WN * 2 * 3), wCol = new Float32Array(RIB * WN * 2 * 4), wIdx = [];
  for (let r = 0; r < RIB; r++) for (let i = 0; i < WN - 1; i++) { const a = (r * WN + i) * 2, b = a + 1, c = a + 2, d = a + 3; wIdx.push(a, c, b, b, c, d); }
  const wakeG = new T.BufferGeometry();
  wakeG.setAttribute('position', new T.BufferAttribute(wPos, 3));
  wakeG.setAttribute('color', new T.BufferAttribute(wCol, 4));
  wakeG.setIndex(wIdx);
  const wakeMat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const wake = new T.Mesh(wakeG, wakeMat);
  wake.frustumCulled = false; wake.name = 'wake'; wake.renderOrder = 2;
  const trail = [];   // { x, z, t, v, dx, dz }

  // ---- the water round the hull: the bow wave, foam along the lee rail, the lee deck awash, and spray ------------
  const foamMat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const strip = (n) => {
    const g = new T.BufferGeometry(), idx = [];
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 2 * 3), 3));
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 2 * 4), 4));
    for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    g.setIndex(idx);
    const m = new T.Mesh(g, foamMat); m.frustumCulled = false; m.renderOrder = 3;
    return m;
  };
  const BWN = 12;
  const bowWaves = [strip(BWN), strip(BWN)], leeFoam = strip(16), awash = strip(14);
  awash.material = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide });
  for (const m of [...bowWaves, leeFoam, awash]) root.add(m);
  const SPN = quality === 'celular' ? 80 : 180;
  const spP = new Float32Array(SPN * 3), spV = new Float32Array(SPN * 3), spL = new Float32Array(SPN);
  const spG = new T.BufferGeometry(); spG.setAttribute('position', new T.BufferAttribute(spP, 3));
  const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,0.7)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; })();
  const spray = new T.Points(spG, new T.PointsMaterial({ color: '#ffffff', map: dotTex, size: 0.8, transparent: true, opacity: 0.9, depthWrite: false }));
  spray.frustumCulled = false; spray.name = 'spray';
  for (let i = 0; i < SPN; i++) spP[i * 3 + 1] = -1e4;
  let spNext = 0;
  const putStrip = (m, pts, col) => {
    const P = m.geometry.attributes.position.array, Cc = m.geometry.attributes.color.array;
    pts.forEach(([a, b, alpha, c], i) => { P.set([...a, ...b], i * 6); const k = c ?? foam; Cc.set([k.r, k.g, k.b, alpha, k.r, k.g, k.b, alpha * (col ?? 1)], i * 8); });
    m.geometry.attributes.position.needsUpdate = true; m.geometry.attributes.color.needsUpdate = true;
  };

  // ---- the frame each moment ----------------------------------------------------------------------------------
  const st = { x: 0, z: 0, h: 0, heel: 0, boom: 0.2, sail: 0, u: 0, w: 0, r: 0, v: 0, t: 0, rudder: 0, oars: 0 };
  const tmpV = new T.Vector3(), inverse = new T.Matrix4();
  let foam = new T.Color('#ffffff');
  // the hull's motion on the waves: heave, pitch and roll follow the sea through springs, so the bow rises late to
  // a wave and falls through its back; a slam throws it up and sends spray off
  const M = { y: 0, vy: 0, p: 0, vp: 0, ro: 0, vr: 0, last: null, depth: 0, spray: 0, boom: 0.2, swell: 1 };
  const jq = new T.Quaternion(), jc = new T.Vector3(), lw = [0, 0, 0];
  let jibAng = 0;

  function emitSpray(k, wx, wz) {
    const n = Math.round(k * (quality === 'celular' ? 30 : 80));
    for (let j = 0; j < n; j++) {
      const i = spNext; spNext = (spNext + 1) % SPN;
      const side = j % 2 ? 1 : -1, along = -3.6 + Math.random() * 1.2;
      tmpV.set(side * (halfBeam(tOf(along)) + 0.1), 0.3 + Math.random() * 0.4, along).applyMatrix4(root.matrixWorld);
      spP.set([tmpV.x, tmpV.y, tmpV.z], i * 3);
      const [bx, bz] = [-Math.sin(st.h), -Math.cos(st.h)], [sx, sz] = [Math.cos(st.h), -Math.sin(st.h)];
      const out = 1.5 + Math.random() * 2.5 * k, up = 2.5 + Math.random() * 4 * k;
      spV.set([sx * side * out + bx * st.u * 0.5, up, sz * side * out + bz * st.u * 0.5], i * 3);
      spL[i] = 0.7 + Math.random() * 0.6;
    }
  }

  /**
   * Places the boat at the sea's time t: { x, z, h, u, w, r, heel, rudder, sail, sheet, boom, beta, attack, v } as
   * sail.js gives it (an older caller's `v` stands for `u`). Optional `oars` (-1..1) puts the oars out and rows.
   */
  function set(s, t) {
    Object.assign(st, { heel: 0, boom: 0.2, sail: 0, u: 0, w: 0, r: 0, v: 0, rudder: 0, oars: 0 }, s, { t });
    if (s.u == null && s.v != null) st.u = s.v;
    const { x, z, h } = st;
    const dt = M.last == null || t - M.last > 1 || t < M.last ? null : t - M.last;
    M.last = t;
    const bx = -Math.sin(h), bz = -Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);   // the bow, and starboard
    const at = (f, r) => sea.height(x + bx * f + rx * r, z + bz * f + rz * r, t);
    const hb = at(3.6, 0), hs = at(-3.6, 0), hp = at(0, -1.3), hr = at(0, 1.3), hc = at(0, 0);
    const yT = (hb + hs + hp + hr + 2 * hc) / 6, pT = Math.atan2(hb - hs, 7.2), rT = Math.atan2(hr - hp, 2.6) * 0.6;
    if (dt == null) { Object.assign(M, { y: yT, vy: 0, p: pT, vp: 0, ro: rT, vr: 0, depth: 0 }); mainCloth.reset(mainPin); jibCloth.reset(jibPin); }
    else {
      const n = Math.max(1, Math.ceil(dt / 0.02)), d = dt / n;
      for (let i = 0; i < n; i++) {
        M.vy += (7 * (yT - M.y) - 3.2 * M.vy) * d; M.y += M.vy * d;
        M.vp += (5 * (pT - M.p) - 2.4 * M.vp) * d; M.p += M.vp * d;
        M.vr += (3 * (rT - M.ro) - 1.3 * M.vr) * d; M.ro += M.vr * d;
      }
      // the bow driving into a steep wave at speed: a slam, the bow thrown up and spray off
      const depth = hb - (M.y + Math.sin(M.p) * 3.6), rate = (depth - M.depth) / Math.max(dt, 1e-3);
      M.depth = depth;
      const slam = st.u > 1.2 && depth > 0.04 && rate > 0.3 ? clamp((rate - 0.2) * 0.8 * (st.u / 3.5) * (0.5 + 0.5 * M.swell), 0, 1) : 0;
      if (slam > 0.05 && M.spray < slam) { M.vp += slam * 0.5; emitSpray(slam); }
      // a steady dusting of spray off the bow at speed in a blow
      const dust = clamp((st.u - 2.5) / 4, 0, 1) * clamp((M.swell - 1.2) / 1.5, 0, 1);
      if (dust > 0 && Math.random() < dust * dt * 6) emitSpray(dust * 0.35);
      M.spray = Math.max(M.spray * Math.exp(-dt / 0.6), slam, dust * 0.4);
    }
    // a slow roll when she lies still or rows
    const idle = 1 - clamp(Math.abs(st.u) / 1.5, 0, 1);
    const roll = M.ro - (st.heel ?? 0) + 0.025 * idle * Math.sin(t * 0.55 + 1) + 0.008 * Math.sin(t * 0.9);
    root.position.set(x, M.y + 0.02 - 0.08 * Math.min(1, Math.abs(st.heel ?? 0) * 2.5), z);
    root.rotation.set(M.p + 0.01 * idle * Math.sin(t * 0.43), h, roll);
    root.updateMatrixWorld(true);

    // the wind the boat feels, in its own frame
    const w = windAt(x, z, t);
    const ax = w[0] - (bx * st.u + rx * st.w), az = w[1] - (bz * st.u + rz * st.w);
    const c = Math.cos(h), sn = Math.sin(h);
    const local = [ax * c - az * sn, ax * sn + az * c];
    const felt = Math.hypot(ax, az);
    const hoist = clamp(st.sail ?? 0, 0, 1);
    // the sail's pull and how much it shakes, by its angle to the felt wind
    const attack = st.attack ?? Math.max(0, (st.beta ?? meet(st, w).beta) - Math.abs(st.boom));
    // it shakes from the luff when let fly (no angle to the wind) or pointed higher than a sail can draw
    const betaNow = st.beta ?? meet(st, w).beta;
    const luff = Math.max(clamp(1 - attack / 0.12, 0, 1), clamp((NO_GO - betaNow) / 0.25, 0, 1));
    const lift = Math.min(1, wing(attack)[0] / 1.35) * (1 - 0.8 * luff);
    // the boom swings over through its arc in a tack, not in a frame
    const want = (st.boom ?? 0) * (0.35 + 0.65 * hoist);
    M.boom += clamp(want - M.boom, -(dt ?? 1) * 1.6, (dt ?? 1) * 1.6);
    const boomAng = M.boom;
    boomPivot.rotation.y = boomAng;
    jibAng += clamp(boomAng * 0.8 - jibAng, -(dt ?? 1) * 1.8, (dt ?? 1) * 1.8);
    // the cloth, stepped: the main in the boom's frame, the jib in the boat's
    main.visible = jib.visible = hoist > 0.02;
    if (main.visible && dt != null) {
      const cb = Math.cos(-boomAng), sb = Math.sin(-boomAng);
      lw[0] = local[0] * cb + local[1] * sb; lw[1] = 0; lw[2] = -local[0] * sb + local[1] * cb;
      mainCloth.step(dt, { wind: [lw[0], 0, lw[2]], lift: lift * hoist, luff: luff * hoist, t, floor: 0.03 }, mainPin);
      jibCloth.step(dt, { wind: [local[0], 0, local[1]], lift: lift * hoist, luff: luff * hoist, t }, jibPin);
    }
    furl.visible = hoist < 0.98;
    furl.scale.setScalar(Math.max(0.35, 1 - hoist * 0.6));
    jibFurl.visible = hoist < 0.98;
    jibFurl.scale.set(1 - hoist * 0.5, 1, 1 - hoist * 0.5);
    {
      const p = sheetG.attributes.position.array;
      const bx2 = Math.sin(boomAng) * (BOOM.len - 0.2), bz2 = MAST.z + Math.cos(boomAng) * (BOOM.len - 0.2);
      p.set([bx2, md + BOOM.y, bz2, bx2 * 0.35, deckY(tOf(bz2)) + 0.05, bz2], 0);
      sheetG.attributes.position.needsUpdate = true;
    }
    // the wheel, about one and a half turns from hard over to hard over, and the rudder blade under the stern
    const rud = clamp(st.rudder ?? 0, -1, 1);
    wheel.rotation.z = -rud * Math.PI * 1.5;
    rudderPivot.rotation.y = rud * 0.6;
    pennant.update(t, local);
    for (const f of tells) f.update(t, local);
    // the oars: shipped along the rails, or out and pulling
    const row = Math.abs(st.oars ?? 0) > 0.05;
    for (const o of oars) {
      if (row) {
        const ph = t * 1.8 * Math.sign(st.oars), sweep = Math.sin(ph) * 0.42, dip = Math.cos(ph);
        o.m.position.set(0, 0, 0);
        o.m.rotation.set(0.4 + 0.12 * dip, o.s * (Math.PI / 2 + sweep), 0);
      } else {
        o.m.rotation.set(0, 0, 0);
        o.m.position.set(-o.s * 0.3, deckY(tOf(0.3)) + 0.06 - (sheer(tOf(0.3)) + 0.1), -0.2);
      }
    }
    // the wake: where the stern has been
    const sx = x - bx * 4.6, sz = z - bz * 4.6, last = trail[trail.length - 1];
    if (!last || Math.hypot(sx - last.x, sz - last.z) > 0.9 || t - last.t > 1.5) trail.push({ x: sx, z: sz, t, v: Math.abs(st.u), dx: rx, dz: rz });
    while (trail.length > WN || (trail.length && t - trail[0].t > 16) || (trail.length && trail[0].t > t)) trail.shift();
    void felt;
    return api;
  }
  // where each sail is held, lowered as `sail` comes down (the cloth slides down and gathers, it is not scaled)
  function mainPin(i, j, out) {
    const hoist = clamp(st.sail ?? 0, 0, 1), u = i / NU, v = j / NV, drop = (1 - hoist) * HEAD;
    if (j === NV) { out[0] = 0; out[1] = 0.06 + Math.max(0.04, HEAD - drop); out[2] = 0.08 + u * 0.32; return out; }
    if (j === 0) { out[0] = 0; out[1] = 0.06; out[2] = 0.08 + u * CLEWZ; return out; }
    out[0] = 0; out[1] = 0.06 + Math.max(0, v * HEAD - drop); out[2] = 0.08; return out;
  }
  function jibPin(i, j, out) {
    const hoist = clamp(st.sail ?? 0, 0, 1), v = j / JNV, L = jibLen, along = j === JNV ? Math.max(0.1, hoist * L) : Math.max(0, v * L - (1 - hoist) * L);
    if (i === JNU && j === 0) {
      // the clew, swung about the stay by the sheet
      jq.setFromAxisAngle(stayDir, jibAng);
      jc.copy(clewBoat).sub(tack).applyQuaternion(jq).add(tack);
      out[0] = jc.x; out[1] = jc.y; out[2] = jc.z; return out;
    }
    out[0] = tack.x + stayDir.x * along; out[1] = tack.y + stayDir.y * along; out[2] = tack.z + stayDir.z * along; return out;
  }

  function frame(t, lamps, L, wx = {}) {
    if (wx.swell) M.swell = wx.swell;
    // the wake's ribbons, laid again each frame on the sea's surface
    const n = trail.length;
    if (L) foam.set(L.foam);
    for (let i = 0; i < WN; i++) {
      const p = trail[Math.max(0, n - 1 - i)] ?? { x: st.x, z: st.z, t, v: 0, dx: 1, dz: 0 };
      const age = Math.max(0, t - p.t), on = i < n ? 1 : 0, sp = clamp(p.v / 2.2, 0, 1);
      const spread = 0.9 + age * p.v * 0.34;
      const R = [
        [0, 0.45 + age * 0.12, on * sp * 0.5 * Math.max(0, 1 - age / 5)],
        [spread, 0.16 + age * 0.03, on * sp * 0.75 * Math.max(0, 1 - age / 11)],
        [-spread, 0.16 + age * 0.03, on * sp * 0.75 * Math.max(0, 1 - age / 11)],
      ];
      R.forEach(([o, w, a], r) => {
        const x0 = p.x + p.dx * (o + w), z0 = p.z + p.dz * (o + w), x1 = p.x + p.dx * (o - w), z1 = p.z + p.dz * (o - w);
        const k = (r * WN + i) * 2;
        wPos.set([x0, sea.height(x0, z0, t) + 0.05, z0, x1, sea.height(x1, z1, t) + 0.05, z1], k * 3);
        const edge = i === 0 || i === WN - 1 ? 0 : a;
        wCol.set([foam.r, foam.g, foam.b, edge, foam.r, foam.g, foam.b, edge], k * 4);
      });
    }
    wakeG.attributes.position.needsUpdate = true; wakeG.attributes.color.needsUpdate = true;
    // the bow wave: a curl from the stem along each side, taller and further aft the faster she goes
    const k = clamp(Math.abs(st.u) / 4.5, 0, 1), heel = st.heel ?? 0;
    bowWaves.forEach((m, si) => {
      const side = si ? 1 : -1, pts = [];
      for (let i = 0; i < BWN; i++) {
        const f = i / (BWN - 1), zz = BOW + 0.15 + f * (1.2 + 3.2 * k), hb = halfBeam(tOf(zz)) + 0.02;
        const yW = side * hb * Math.tan(heel) * 0.9;   // the water stands higher on the lee side
        const curl = (0.08 + 0.3 * k) * Math.sin(Math.PI * Math.min(1, f * 1.4)) , out = 0.25 + 1.1 * k * f;
        const a = k * (1 - f) ** 0.7 * 0.9;
        pts.push([[side * hb, yW + 0.16, zz], [side * (hb + out), yW + 0.1 + curl, zz + 0.2 * f], a]);
      }
      putStrip(m, pts);
    });
    // foam along the lee rail when she leans hard, and the lee deck awash past about 30°
    const lee = heel >= 0 ? 1 : -1, ah = Math.abs(heel), lf = clamp((ah - 0.22) / 0.2, 0, 1) * clamp(k * 2 + 0.3, 0, 1);
    {
      const pts = [];
      for (let i = 0; i < 16; i++) {
        const zz = -3.2 + (i / 15) * 7, hb = halfBeam(tOf(zz)) + 0.03, yW = lee * hb * Math.tan(heel) * 0.95;
        pts.push([[lee * hb, yW + 0.12, zz], [lee * (hb + 0.35 + 0.4 * k), yW + 0.1, zz], lf * Math.sin(Math.PI * i / 15) * 0.9]);
      }
      putStrip(leeFoam, pts);
    }
    {
      const aw = clamp((ah - 0.5) / 0.12, 0, 1), pts = [], green = new T.Color(L?.sea ?? '#38d4e8').lerp(foam, 0.25);
      for (let i = 0; i < 14; i++) {
        const zz = -2.6 + (i / 13) * 5.6, t0 = tOf(zz), hb = halfBeam(t0) - RAIL - 0.02, dy = deckY(t0);
        // the water's level across the deck, in the boat's frame: where it is above the deck, the deck is awash
        const xIn = Math.max(0.2, dy / Math.max(0.05, Math.tan(ah) * 0.95));
        const y0 = hb * Math.tan(ah) * 0.95;
        pts.push([[lee * hb, Math.max(dy + 0.02, y0), zz], [lee * Math.min(hb, xIn), dy + 0.02, zz], aw * 0.75 * Math.sin(Math.PI * (i + 0.5) / 14), green]);
      }
      putStrip(awash, pts, 0.6);
    }
    // the spray: blown downwind as it falls
    const dtf = M.lastF == null ? 1 / 60 : clamp(t - M.lastF, 0, 0.1);
    M.lastF = t;
    const wnd = windAt(st.x, st.z, t);
    let any = false;
    for (let i = 0; i < SPN; i++) {
      if (spL[i] <= 0) continue;
      spL[i] -= dtf; any = true;
      if (spL[i] <= 0) { spP[i * 3 + 1] = -1e4; continue; }
      spV[i * 3] += (wnd[0] - spV[i * 3]) * 0.9 * dtf; spV[i * 3 + 2] += (wnd[1] - spV[i * 3 + 2]) * 0.9 * dtf; spV[i * 3 + 1] -= 9.8 * dtf;
      spP[i * 3] += spV[i * 3] * dtf; spP[i * 3 + 1] += spV[i * 3 + 1] * dtf; spP[i * 3 + 2] += spV[i * 3 + 2] * dtf;
    }
    if (any) spG.attributes.position.needsUpdate = true;
    spray.material.color.copy(foam);
    // the lantern
    lanternGlass.material.color.set(L?.lamp ?? '#ffd27a').multiplyScalar(0.55 + 1.1 * lamps);
    lanternHalo.material.opacity = 0.9 * lamps;
    lanternHalo.scale.setScalar(1.2 + 2.2 * lamps);
    lanternBody.rotation.z = -root.rotation.z * 0.8;
    lanternBody.rotation.x = -root.rotation.x * 0.8;
  }

  const toArr = (v) => [v.x, v.y, v.z];
  const api = {
    group: root, wake, sprayMesh: spray, set, frame,
    /** How much spray is flying off the bow now, 0..1 (for the game's sound). */
    get spray() { return M.spray; },
    /** The walkable height of the deck (or the cabin's roof) over local [x, z], or null off the deck. */
    deck: (l) => deckAt(l[0], l[1]),
    /** A local point ([x, z] on the deck, or [x, y, z]) in the world, where the boat is now. */
    toWorld(l) {
      const y = l.length === 2 ? (deckAt(l[0], l[1]) ?? deckY(0.5)) : l[1];
      tmpV.set(l[0], y, l.length === 2 ? l[1] : l[2]).applyMatrix4(root.matrixWorld);
      return toArr(tmpV);
    },
    /** A world point in the boat's frame, [x, y, z]. */
    toLocal(w) { inverse.copy(root.matrixWorld).invert(); tmpV.set(w[0], w[1], w[2]).applyMatrix4(inverse); return toArr(tmpV); },
    helmAt: HELM_AT, boardAt: BOARD_AT,
    /**
     * Walking on the deck, in the boat's frame: where the feet end trying to step by (dx, dz) from local [x, z] (the
     * rails, the mast and the cabin trunk stop them; the roof of the cabin is not climbed this way). Gives [x, y, z].
     */
    move(l, dx, dz) {
      let x = l[0], z = l[1];
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.1));
      const zMin = zOf(T_DECK0 + 0.03), zMax = zOf(T_DECK1 - 0.01), cz0 = CABIN.z0 - 0.25, cz1 = CABIN.z1 + 0.22, cx = CABIN.half + 0.22;
      for (let i = 0; i < steps; i++) {
        x += dx / steps; z += dz / steps;
        // the feet slide: along the rails, round the cabin trunk (out by the shorter way) and round the mast
        z = clamp(z, zMin, zMax);
        if (z > cz0 && z < cz1 && Math.abs(x) < cx) {
          // a walker brushing the trunk's side is eased round it onto the side deck
          const out = cx - Math.abs(x) < 0.16 ? [0, 'x'] : [[cx - Math.abs(x), 'x'], [z - cz0, 'z0'], [cz1 - z, 'z1']].sort((a, b) => a[0] - b[0])[0];
          if (out[1] === 'x') x = Math.sign(x || 1) * cx; else z = out[1] === 'z0' ? cz0 : cz1;
        }
        const mx = x, mz = z - MAST.z, md2 = Math.hypot(mx, mz);
        if (md2 < 0.4) { x = (md2 > 1e-4 ? mx / md2 : 1) * 0.4; z = MAST.z + (md2 > 1e-4 ? mz / md2 : 0) * 0.4; }
        const lim = Math.max(0, halfBeam(tOf(z)) - RAIL - 0.22);
        x = clamp(x, -lim, lim);
      }
      return [x, deckAt(x, z) ?? deckY(tOf(z)), z];
    },
    get state() { return { ...st }; },
    /** Where the lantern is in the world (a light the world may hang a lamp on at night). */
    lanternWorld: () => lanternBody.getWorldPosition(new T.Vector3()),
    dims: { length: LEN, beam: BEAM * 2, mastTop, deck: deckY(0.5), cabin: CABIN, mast: MAST },
  };
  set({ x: 0, z: 0, h: 0 }, 0);
  return api;
}
