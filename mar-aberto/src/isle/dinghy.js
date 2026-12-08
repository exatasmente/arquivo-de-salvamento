// The dinghy: a small clinker rowing boat, 3.2 m by 1.3 m, its strakes overlapping (each a little proud of the one
// below, alternately shaded), a transom, three thwarts, floorboards, rowlocks, two oars that row, a painter at the
// bow. Carried upside down on the cabin's roof (`on: 'boat'`), afloat when launched, sitting on the sand when drawn up.
//
// The dinghy's frame is the boat's: +x starboard, +y up, +z aft (the bow at -z), its waterline at y = 0.
//   const d = createDinghy(kit, sea);  d.set({ x, z, h, u, w, r, on, oars, rowing }, t, boat);
import { terrainY } from '../world/island.js';
import { DINGHY } from '../world/sail.js';
import { parts } from './places.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const LEN = DINGHY.length, BEAM = DINGHY.beam / 2, BOW = -LEN / 2;
const tOf = (z) => (z - BOW) / LEN, zOf = (t) => BOW + t * LEN;
const halfBeam = (t) => BEAM * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, t * 0.82 + 0.02) * 0.92 + 0.12)), 0.6) * (t > 0.9 ? 1 - (t - 0.9) * 1.6 : 1);
const sheer = (t) => 0.42 + 0.16 * Math.pow(1 - t, 2.5) + 0.05 * t * t;
const keel = (t) => -0.2 + 0.18 * Math.pow(1 - Math.min(1, t / 0.25), 2) + 0.06 * Math.pow(Math.max(0, t - 0.8) / 0.2, 2);
const FLOOR = -0.08;

export const SEAT_AT = [0, 0.15];
export const BOARD_AT = [[-0.35, -0.7], [0.35, -0.7], [-0.35, 0.8], [0.35, 0.8]];

export function createDinghy(kit, sea, { quality = 'alta' } = {}) {
  const T = kit.T;
  const root = new T.Group(); root.name = 'dinghy'; root.rotation.order = 'YXZ';
  const C = { a: ['#c8865a', '#d89a6a'], b: ['#b4744c', '#c8885e'], top: ['#3a8fd8', '#3a8fd8'], in: ['#d8b48a', '#e8c49a'], wood: ['#a8765a', '#c89a72'], dark: ['#6e4a3a', '#8a6252'], iron: ['#4a4856', '#5a5c76'], rope: ['#e8dcc0', '#f4ecd8'] };
  // the hull: strakes from the sheer down to the keel, each a band of faces a little proud of the one below
  const NS = 16, NK = 6, pos = [], kinds = [];
  const sec = (t) => Array.from({ length: NK + 1 }, (_, k) => {
    const ph = (k / NK) * Math.PI / 2, hb = halfBeam(t), top = sheer(t), bot = keel(t);
    const lap = k < NK ? 1 + 0.025 * (k % 2) : 1;
    return [hb * Math.pow(Math.cos(ph), 0.7) * lap, top - (top - bot) * Math.pow(Math.sin(ph), 1.1)];
  });
  const ts = Array.from({ length: NS + 1 }, (_, i) => 0.01 + 0.98 * (i / NS));
  const S = ts.map(sec);
  for (let i = 0; i < NS; i++) for (let k = 0; k < NK; k++) for (const sd of [1, -1]) {
    const z0 = zOf(ts[i]), z1 = zOf(ts[i + 1]), p = (s, kk, z) => [sd * s[kk][0], s[kk][1], z];
    const a = p(S[i], k, z0), b = p(S[i + 1], k, z1), c = p(S[i + 1], k + 1, z1), d = p(S[i], k + 1, z0);
    if (sd > 0) pos.push(...a, ...b, ...c, ...a, ...c, ...d); else pos.push(...a, ...c, ...b, ...a, ...d, ...c);
    kinds.push(k, k);
    // the inside of the planking, seen from aboard
    if (sd > 0) pos.push(...a, ...c, ...b, ...a, ...d, ...c); else pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    kinds.push(-2, -2);
  }
  const last = S[NS], zt = zOf(ts[NS]);
  for (let k = 0; k < NK; k++) {
    const a = [last[k][0], last[k][1], zt], b = [last[k + 1][0], last[k + 1][1], zt];
    pos.push(...a, -a[0], a[1], zt, -b[0], b[1], zt, ...a, -b[0], b[1], zt, ...b); kinds.push(-1, -1);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const ca = new Float32Array(pos.length), cb = new Float32Array(pos.length), c0 = new T.Color(), c1 = new T.Color();
  kinds.forEach((k, f) => {
    const pr = k === -2 ? C.in : k === -1 ? C.wood : k === 0 ? C.top : k % 2 ? C.a : C.b;
    c0.set(pr[0]); c1.set(pr[1]);
    for (let v = 0; v < 3; v++) { ca.set([c0.r, c0.g, c0.b], (f * 3 + v) * 3); cb.set([c1.r, c1.g, c1.b], (f * 3 + v) * 3); }
  });
  g.setAttribute('colA', new T.BufferAttribute(ca, 3)); g.setAttribute('colB', new T.BufferAttribute(cb, 3));
  const B = parts(kit);
  B.list.push([g, null]);
  // the gunwale, the floorboards, three thwarts, the stem post, rowlocks, a painter
  for (let i = 0; i < NS; i++) for (const sd of [-1, 1]) {
    const t0 = ts[i], t1 = ts[i + 1], za = zOf(t0), zb = zOf(t1), x0 = sd * halfBeam(t0), x1 = sd * halfBeam(t1);
    const l = Math.hypot(x1 - x0, zb - za), gg = new T.BoxGeometry(0.06, 0.04, l + 0.01);
    gg.applyMatrix4(new T.Matrix4().compose(new T.Vector3((x0 + x1) / 2, (sheer(t0) + sheer(t1)) / 2 + 0.01, (za + zb) / 2), new T.Quaternion().setFromEuler(new T.Euler(0, Math.atan2(x1 - x0, zb - za), 0)), new T.Vector3(1, 1, 1)));
    B.add(gg, null, C.wood);
  }
  for (let k = -2; k <= 2; k++) B.box(0.1, 0.02, LEN * 0.62, k * 0.13, FLOOR, 0.05, k % 2 ? C.wood : C.in);
  for (const [z, w] of [[-0.75, 0.82], [SEAT_AT[1], 1.05], [1.05, 0.95]]) B.box(w * halfBeam(tOf(z)) * 2 - 0.06, 0.04, 0.24, 0, sheer(tOf(z)) - 0.16, z, C.wood);
  B.add(new T.CylinderGeometry(0.03, 0.04, sheer(0) - keel(0) + 0.05, 5), B.m4(0, (sheer(0) + keel(0)) / 2, BOW + 0.03, 0, -0.25), C.dark);
  const lockZ = SEAT_AT[1] + 0.32, lockT = tOf(lockZ);
  for (const sd of [-1, 1]) B.add(new T.TorusGeometry(0.035, 0.008, 4, 8, Math.PI), B.m4(sd * halfBeam(lockT), sheer(lockT) + 0.06, lockZ, Math.PI / 2), C.iron);
  B.add(new T.TorusGeometry(0.07, 0.015, 4, 10), B.m4(0, sheer(0.04) + 0.02, BOW + 0.18, 0, Math.PI / 2), C.rope);
  const hull = B.mesh('dinghy', { flat: false });
  { const gg = hull.geometry; gg.attributes.normal.array.set(gg.attributes.aSmooth.array); gg.attributes.normal.needsUpdate = true; }
  root.add(hull);
  // the oars: shipped along the thwarts, or out in the rowlocks pulling
  const oarG = (() => {
    const P = parts(kit);
    P.add(new T.CylinderGeometry(0.022, 0.022, 2.2, 6).rotateX(Math.PI / 2), P.m4(0, 0, 0), C.wood);
    P.add(P.bevelBox(0.02, 0.13, 0.5, 0.01), P.m4(0, 0, 1.2), C.wood);
    P.add(new T.CylinderGeometry(0.03, 0.03, 0.22, 6).rotateX(Math.PI / 2), P.m4(0, 0, -1.0), C.dark);
    return P.geometry();
  })();
  const oars = [-1, 1].map((s) => {
    const pv = new T.Group(); pv.position.set(s * halfBeam(lockT), sheer(lockT) + 0.07, lockZ);
    const m = new T.Mesh(oarG, kit.dual({ flat: true })); m.castShadow = true; m.rotation.order = 'YXZ'; kit.outline(m);
    pv.add(m); root.add(pv);
    return { pv, m, s };
  });

  const st = { x: 0, z: 0, h: 0, u: 0, w: 0, r: 0, on: 'water', oars: null, rowing: false };
  const M = { y: 0, p: 0, ro: 0, last: null };
  const tmpV = new T.Vector3(), inv = new T.Matrix4(), toArr = (v) => [v.x, v.y, v.z];
  /**
   * Places the dinghy: { x, z, h, u, w, r, on: 'boat' | 'water', oars (who rows, or null), rowing } at the sea's time t.
   * On the boat it hangs in the davits (`boat` is the world's boat()); afloat it rides the waves, and
   * where the bottom comes up to its keel it sits on the sand, tilted as the beach is.
   */
  function set(s, t, boat) {
    Object.assign(st, { u: 0, w: 0, r: 0, oars: null, rowing: false }, s);
    if (st.on === 'boat' && boat) {
      // hung in the davits, upright, its gunwale just under the falls; a ship with no davit carries it upside down on
      // the deck aft (the old boat: on its cabin's roof)
      const dv = boat.davit, roof = boat.dims.cabin;
      let at, rot;
      if (dv) { at = new T.Vector3(dv.hang[0], dv.hang[1] - 0.75, dv.hang[2]); rot = new T.Euler(0, dv.heading === 'across' ? Math.PI / 2 : 0, 0); }
      else if (roof) { at = new T.Vector3(0, boat.dims.deck + 0.3 + roof.h + 0.5, (roof.z0 + roof.z1) / 2); rot = new T.Euler(0, 0, Math.PI); }
      else { at = new T.Vector3(0, boat.dims.deck + 0.55, (boat.dims.zStern ?? 4) - 2.2); rot = new T.Euler(0, 0, Math.PI); }
      boat.group.updateMatrixWorld(true);
      root.matrixAutoUpdate = false;
      // a tender for a small ship is carried a little smaller than the one that rows (the davit's span says how much)
      const k = dv ? Math.max(0.72, Math.min(1, (dv.length ?? LEN) / LEN)) : 1;
      root.matrix.copy(boat.group.matrixWorld).multiply(new T.Matrix4().compose(at, new T.Quaternion().setFromEuler(rot), new T.Vector3(k, k, k)));
      root.matrixWorld.copy(root.matrix); root.updateMatrixWorld(true);
      for (const o of oars) { o.m.position.set(-o.s * 0.15, -0.12, 0.1); o.m.rotation.set(0, 0, 0); }
      M.last = null;
      return api;
    }
    root.matrixAutoUpdate = true;
    const { x, z, h } = st, bx = -Math.sin(h), bz = -Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
    const at = (f, r) => sea.height(x + bx * f + rx * r, z + bz * f + rz * r, t);
    const hb = at(1.3, 0), hs = at(-1.3, 0), hp = at(0, -0.55), hr = at(0, 0.55);
    let yT = (hb + hs + hp + hr) / 4, pT = Math.atan2(hb - hs, 2.6) * 0.9, rT = Math.atan2(hr - hp, 1.1) * 0.7;
    // on the bottom: where the sand comes up to its keel it sits on it, tilted as the beach is
    const gb = terrainY(x + bx * 1.2, z + bz * 1.2), gs = terrainY(x - bx * 1.2, z - bz * 1.2), gc = terrainY(x, z);
    const ground = Math.max(gb, gs, gc) + 0.2;
    if (ground > yT) { yT = ground; pT = Math.atan2(gb - gs, 2.4) * 0.8; rT = 0.04; }
    const dt = M.last == null || t - M.last > 1 || t < M.last ? null : t - M.last;
    M.last = t;
    if (dt == null) Object.assign(M, { y: yT, p: pT, ro: rT });
    else { const k = 1 - Math.exp(-dt / 0.18); M.y += (yT - M.y) * k; M.p += (pT - M.p) * k; M.ro += (rT - M.ro) * (1 - Math.exp(-dt / 0.35)); }
    root.position.set(x, M.y, z);
    root.rotation.set(M.p, h, M.ro);
    root.updateMatrixWorld(true);
    // the oars: shipped, or out and pulling (a long stroke, the blades dipping)
    const row = !!st.oars && (st.rowing || Math.abs(st.u) > 0.05);
    for (const o of oars) {
      if (row) {
        const ph = t * 2.3 * (st.u < -0.05 ? -1 : 1), sweep = Math.sin(ph) * 0.5, dip = Math.cos(ph);
        o.m.position.set(0, 0, 0);
        o.m.rotation.set(0.28 + 0.1 * dip, o.s * (Math.PI / 2 + sweep), 0);
      } else if (st.oars) { o.m.position.set(0, 0, 0); o.m.rotation.set(0.12, o.s * (Math.PI / 2 - 0.15), 0); }
      else { o.m.position.set(-o.s * (halfBeam(lockT) - 0.18), FLOOR + 0.1 - (sheer(lockT) + 0.07), 0.1); o.m.rotation.set(0, 0, 0); }
    }
    return api;
  }
  const api = {
    group: root, set,
    /** The floorboards' height over local [x, z] (the thwarts are sat on, not stood on), or null off them. */
    deck(l) { const t = tOf(l[1]); if (t < 0.12 || t > 0.95 || Math.abs(l[0]) > halfBeam(t) - 0.12) return null; return FLOOR + 0.02; },
    toWorld(l) { tmpV.set(l[0], l.length === 2 ? (api.deck(l) ?? FLOOR) : l[1], l.length === 2 ? l[1] : l[2]).applyMatrix4(root.matrixWorld); return toArr(tmpV); },
    toLocal(w) { inv.copy(root.matrixWorld).invert(); tmpV.set(w[0], w[1], w[2]).applyMatrix4(inv); return toArr(tmpV); },
    /** Where the rower sits (on the middle thwart, facing aft), local [x, z]; the seat's height is `seatY`. */
    seatAt: SEAT_AT, seatY: sheer(tOf(SEAT_AT[1])) - 0.12,
    boardAt: BOARD_AT,
    dims: { length: LEN, beam: BEAM * 2 },
    get state() { return { ...st }; },
  };
  return api;
}
