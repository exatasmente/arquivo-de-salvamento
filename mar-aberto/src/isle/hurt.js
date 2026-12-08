// A ship hurt, disabled, sinking, and the wreck on the bottom. Any ship drawn by ship.js can be hurt (the two's,
// the pirates'): holes punched in its topsides with splintered edges where it was hit (more as the hull falls, patched
// planks where it was mended), the rail broken, the sails torn (rents cut in the cloth), a thread of smoke, and lower in
// the water with a list as it gets worse. The two's ship reads FIGHT's `shipState`: disabled it lies low and lists
// with its sails in rags; sunk it goes down by the bow over SINK_TIME seconds, the masts last, leaving bubbles and
// debris; then the wreck lies on the bottom at `state.wreck`, seen from the surface as a dark shape and, in the
// shallows, the stump of a mast and a few things afloat over it.
//
//   const hurt = createHurt(kit, scene, { fx, sea, quality });
//   hurt.set({ state, hull, tow, wreck, t });   // the two's ship, when it changes
//   hurt.look(worldShip, { hull, low, list, sinkU, seed, t, dt });   // any ship, each frame after its frame()
//   hurt.update(boat, t, dt) → { hidden, sinking }   // the two's ship, each frame after boat.frame()
import { SINK_TIME } from './foes-tells.js';
import { painted, M, clamp, ease, seg, hrand, rnd } from './foes-rig.js';
import { shipOf, STARTER } from '../world/ship.js';

export function createHurt(kit, scene, { fx, sea, quality = 'alta', shades = null, depth = null } = {}) {
  const T = kit.T, phone = quality === 'celular';
  // ---- the hole: a dark ragged opening with a ring of pale splinters ----------------------------------------------
  const holeG = (() => {
    const R = rnd(0.71), parts = [];
    const n = 9, pts = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, r = 0.22 + R() * 0.16; pts.push(new T.Vector2(Math.cos(a) * r, Math.sin(a) * r * 0.8)); }
    parts.push([new T.ShapeGeometry(new T.Shape(pts)).translate(0, 0, 0.015), '#14100e', '#1e1814']);
    for (let i = 0; i < 7; i++) { const a = R() * Math.PI * 2, r = 0.24 + R() * 0.1; parts.push([new T.BoxGeometry(0.22 + R() * 0.15, 0.035, 0.03), '#d8b888', '#eccca0', M(T, Math.cos(a) * r, Math.sin(a) * r * 0.8, 0.03, 0, 0, a + (R() - 0.5) * 0.8)]); }
    return painted(kit, parts);
  })();
  const patchG = painted(kit, [[new T.BoxGeometry(0.62, 0.16, 0.03).translate(0, 0.1, 0.02), '#a07a50', '#b88c5e'], [new T.BoxGeometry(0.58, 0.15, 0.03).translate(0.03, -0.07, 0.02), '#94704a', '#ac8458']]);
  const railG = painted(kit, [[new T.BoxGeometry(0.06, 0.4, 0.05).translate(0, 0.2, 0), '#d8b888', '#eccca0', M(T, 0, 0, 0, 0.3, 0, 0.5)], [new T.BoxGeometry(0.05, 0.3, 0.05).translate(0, 0.15, 0), '#c8a878', '#e0bc90', M(T, 0.18, 0, 0, -0.2, 0, -0.6)]]);
  const holeMat = kit.dual({ side: T.DoubleSide });
  const per = new WeakMap();

  /** The hurt look of one ship: hull 1..0, `low` (0..1: how far it lies in the water), `list` (radians), `sinkU` (0..1 of a sinking). */
  function look(ws, { hull = 1, mended = 0, low = 0, list = 0, sinkU = 0, seed = 1, t = 0, dt = 0, sails = true, smoke = true } = {}) {
    let H = per.get(ws);
    if (!H) { H = { n: -1, holes: null, patches: null, rails: null, tear: -1, lines: null, smokeAt: 0 }; per.set(ws, H); }
    const L = ws.ship.nav?.lines;
    // the holes: one more for each tenth below 0.9, from the seed; the mended ones are patched planks instead
    const want = hull >= 0.95 ? 0 : Math.min(9, Math.ceil((1 - hull) * 10));
    const patched = Math.min(want, Math.max(0, Math.round(mended * 10)));
    if (L && (want !== H.n || patched !== H.np || H.lines !== L)) {
      H.n = want; H.np = patched; H.lines = L;
      for (const k of ['holes', 'patches', 'rails']) if (H[k]) { H[k].parent?.remove(H[k]); H[k].geometry.dispose(); H[k] = null; }
      const R = rnd(hrand(`holes:${seed}`)), hp = [], pp = [], rp = [];
      for (let i = 0; i < want; i++) {
        const u = 0.12 + R() * 0.76, z = L.zBow + u * (L.zStern - L.zBow), side = R() < 0.5 ? -1 : 1;
        const top = L.sheerY(z), y = 0.25 + R() * Math.max(0.2, top - 0.55);
        const half = L.halfAt(z, Math.min(y, 0.6)) + 0.03;
        const m = new T.Matrix4().compose(new T.Vector3(side * half, y, z), new T.Quaternion().setFromEuler(new T.Euler(0, side * Math.PI / 2, R() * 3)), new T.Vector3(1 + R() * 0.6, 1 + R() * 0.4, 1));
        (i < patched ? pp : hp).push([i < patched ? patchG : holeG, m]);
        if (i % 2 === 0 && i >= patched) rp.push([railG, new T.Matrix4().makeTranslation(side * (L.halfAt(z, top) - 0.05), top, z + 0.3)]);
      }
      const mk = (list, name) => { if (!list.length) return null; const g = kit.merge(list.map(([g0, m]) => [g0, m])); const mesh = new T.Mesh(g, holeMat); mesh.name = name; kit.outline(mesh); ws.ship.group.add(mesh); return mesh; };
      H.holes = mk(hp, 'hurt-holes'); H.patches = mk(pp, 'hurt-patches'); H.rails = mk(rp, 'hurt-rails');
    }
    // the sails: rents cut in the cloth below 0.6 (more as it falls), all of them in rags when disabled
    if (sails) {
      const tear = hull >= 0.6 ? 0 : Math.min(1, (0.6 - hull) / 0.4);
      const q = Math.round(tear * 8);
      if (q !== H.tear) { H.tear = q; ws.ship.group.traverse((o) => { if (o.isMesh && /^sail-/.test(o.name)) tearCloth(o.geometry, q / 8, seed); }); }
      else ws.ship.group.traverse((o) => { if (o.isMesh && /^sail-/.test(o.name) && o.geometry.userData.tornQ !== q / 8) tearCloth(o.geometry, q / 8, seed); });
    }
    // smoke from the worst hole below 0.4
    if (smoke && hull < 0.4 && H.holes && t > H.smokeAt) {
      H.smokeAt = t + (phone ? 0.35 : 0.2);
      const v = new T.Vector3(0, (L?.sheerY(0) ?? 1) + 0.3, 0).applyMatrix4(ws.group.matrixWorld);
      fx.puff(hull < 0.25 ? 'soot' : 'smoke', v.x + (Math.random() - 0.5), v.y, v.z + (Math.random() - 0.5), { vy: 1, size: 1.2 });
    }
    // lower in the water, and listing: the ship's root is moved after its own frame()
    if (low || list || sinkU) applySink(ws, L, low, list, sinkU);
  }
  /** Cuts rents in a sail's cloth (its quads made empty), by `k` 0..1; 0 mends them. */
  function tearCloth(geo, k, seed) {
    const idx = geo.index; if (!idx) return;
    if (!geo.userData.idx0) geo.userData.idx0 = idx.array.slice();
    const a0 = geo.userData.idx0, a = idx.array, nq = a0.length / 6;
    a.set(a0);
    if (k > 0) {
      const R = rnd(hrand(`tear:${seed}:${nq}`)), holes = Math.ceil(k * 5);
      for (let h = 0; h < holes; h++) {
        const c = Math.floor(R() * nq), r = 1 + Math.floor(k * 3 * R());
        for (let d = -r; d <= r; d++) for (let e = -r * 2; e <= r * 2; e++) {
          const q = c + d * 15 + e;  // (rows of up to 15 quads: close enough to a patch of the cloth)
          if (q >= 0 && q < nq && R() < 0.8) for (let j = 0; j < 6; j++) a[q * 6 + j] = a[q * 6];
        }
      }
    }
    idx.needsUpdate = true; geo.userData.tornQ = k;
  }
  const e3 = new T.Euler(0, 0, 0, 'YXZ');
  function applySink(ws, L, low, list, sinkU) {
    const root = ws.group, dims = ws.dims;
    const deck = dims.deck ?? 1, len = dims.length ?? 8, mast = dims.mastTop ?? 0;
    // by the bow: the bow goes down first, the stern lifts, then all of it slides under, the masts last
    const pitchDown = ease(sinkU / 0.55) * Math.min(0.55, 9 / len);
    const drop = low * deck * 0.45 + ease(clamp((sinkU - 0.15) / 0.85, 0, 1)) * (deck + mast + len * Math.sin(pitchDown) * 0.5 + 3);
    root.position.y -= drop;
    e3.copy(root.rotation);
    root.rotation.set(e3.x - pitchDown, e3.y, e3.z + list);
    root.updateMatrixWorld(true);
  }

  // ---- the two's ship: its state, a sinking, the wreck ------------------------------------------------------------
  const st = { state: 'sound', hull: 1, wreck: null, tow: null, sinkT: null, at: null, prev: null };
  let wreckObj = null;
  function set(spec = {}) {
    const s = spec.state ?? 'sound';
    if (s === 'sunk' && st.state !== 'sunk' && st.prev !== null && st.state !== 'sunk') st.sinkT = spec.t ?? st.lastT ?? 0;
    if (s !== 'sunk') st.sinkT = null;
    st.prev = st.state; st.state = s; st.hull = Number.isFinite(spec.hull) ? spec.hull : 1; st.tow = spec.tow ?? null;
    st.mended = Number.isFinite(spec.mended) ? spec.mended : st.mended ?? 0;
    const wk = spec.wreck ?? null, key = wk ? `${wk.x},${wk.z},${wk.h},${wk.deep ? 1 : 0},${Object.keys(wk.design?.cells ?? {}).length}` : '';
    if (key !== st.wreckKey) { st.wreckKey = key; st.wreck = wk; buildWreck(wk); }
  }
  function update(boat, t, dt) {
    st.lastT = t;
    if (!boat) return { hidden: false, sinking: false };
    const s = st.state;
    let sinkU = 0, hidden = false;
    if (s === 'sunk') {
      if (st.sinkT == null) hidden = true;
      else {
        sinkU = clamp((t - st.sinkT) / SINK_TIME, 0, 1);
        if (!st.at) st.at = { ...boat.placed };
        // bubbles, and what floats off the deck
        if (Math.random() < dt * (sinkU < 1 ? 14 : 4)) { const r = boat.dims.length / 2; fx.puff('bubble', st.at.x + (Math.random() - 0.5) * r, 0, st.at.z + (Math.random() - 0.5) * r, { size: 0.3 + Math.random() * 0.3 }); }
        if (sinkU > 0.1 && sinkU < 0.9 && Math.random() < dt * 3) fx.chunk(Math.random() < 0.2 ? 'barrel' : Math.random() < 0.3 ? 'rag' : 'plank', st.at.x + (Math.random() - 0.5) * 4, sea.height(st.at.x, st.at.z, t) + 0.5, st.at.z + (Math.random() - 0.5) * 4, { vy: 1, life: 90 });
        if (sinkU > 0.05 && Math.random() < dt * 6) fx.splash(st.at.x + (Math.random() - 0.5) * 3, sea.height(st.at.x, st.at.z, t), st.at.z + (Math.random() - 0.5) * 3, 0.5);
        if (sinkU >= 1) hidden = t - st.sinkT > SINK_TIME + 0.5;
      }
    } else st.at = null;
    const disabled = s === 'disabled' || s === 'towed';
    look(boat, { hull: s === 'sunk' ? 0.05 : st.hull, mended: st.mended ?? 0, low: disabled ? 1 : s === 'sunk' ? 1 : st.hull < 0.4 ? (0.4 - st.hull) : 0, list: disabled || s === 'sunk' ? 0.16 : st.hull < 0.5 ? (0.5 - st.hull) * 0.2 : 0, sinkU, seed: 7, t, dt });
    for (const o of [boat.group, boat.wake, boat.sprayMesh, boat.smokeMesh]) if (o) o.visible = !hidden && (o !== boat.wake || s !== 'sunk');
    updateWreck(t, dt);
    return { hidden, sinking: s === 'sunk' };
  }

  // the wreck: a broken hull of the design's size on the bottom, a mast fallen across it, weed; over it on the water a
  // dark shape, the stump of a mast where the water is shallow, a few planks afloat
  function buildWreck(wk) {
    if (wreckObj) { scene.remove(wreckObj.group); wreckObj.group.traverse((o) => o.geometry?.dispose?.()); wreckObj = null; }
    if (!wk) return;
    const sh = shipOf(wk.design ?? STARTER), len = sh.length ?? 9, beam = sh.beam ?? 3;
    const R = rnd(hrand(`wreck:${wk.x}:${wk.z}`)), parts = [];
    const ribs = Math.round(len / 1.1);
    for (let i = 0; i <= ribs; i++) {
      const u = i / ribs, z = -len / 2 + u * len, half = (beam / 2) * Math.sqrt(Math.max(0, 1 - Math.pow(2 * u - 1, 4)));
      if (half < 0.15) continue;
      const broken = R() < 0.35;
      for (const sd of [-1, 1]) parts.push([new T.BoxGeometry(0.14, (broken ? 0.6 : 1.4) + R() * 0.4, 0.16), '#4a3a2c', '#5a483a', M(T, sd * half * 0.92, 0.6, z, 0, 0, sd * 0.25)]);
      if (i % 2 === 0 && R() < 0.7) parts.push([new T.BoxGeometry(half * 2, 0.1, 0.9), '#5a4632', '#6a543c', M(T, 0, 0.05, z)]);
      if (R() < 0.4) parts.push([new T.BoxGeometry(0.4 + R() * 0.5, 0.3, 0.4), '#4a7a4a', '#5a9a5a', M(T, (R() - 0.5) * beam, 0.1, z)]);
    }
    for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) if (R() < 0.75) parts.push([new T.BoxGeometry(0.06, 0.25, len * (0.25 + R() * 0.2)), '#5a4632', '#6a543c', M(T, sd * beam * 0.42, 0.5 + k * 0.3, (R() - 0.5) * len * 0.5, 0, 0, sd * 0.3)]);
    parts.push([new T.BoxGeometry(beam * 0.5, 0.12, len * 0.95), '#3a2e24', '#4a3a2e', M(T, 0, -0.05, 0)]);
    parts.push([new T.CylinderGeometry(0.12, 0.16, Math.max(5, len * 0.6), 6).rotateZ(Math.PI / 2 - 0.25), '#6a5640', '#7a6650', M(T, beam * 0.2, 0.5, -len * 0.1, 0, 0.7, 0)]);
    const group = new T.Group(); group.name = 'wreck';
    const mesh = new T.Mesh(painted(kit, parts), kit.dual({ flat: true })); kit.outline(mesh); mesh.receiveShadow = true;
    group.add(mesh);
    const floor = sea.level - (wk.deep ? 30 : Math.max(2.5, Math.min(28, depthAt(wk))));
    group.position.set(wk.x, floor, wk.z); group.rotation.set(0.04, wk.h ?? 0, 0.32);
    // the stump that breaks the surface where it is shallow enough
    const depth = sea.level - floor;
    let stump = null;
    if (depth < 7) {
      stump = new T.Mesh(painted(kit, [[new T.CylinderGeometry(0.11, 0.14, depth + 1.6, 6).translate(0, (depth + 1.6) / 2, 0), '#6a5640', '#7a6650'], [new T.BoxGeometry(1.2, 0.08, 0.08).translate(0, depth + 0.9, 0), '#6a5640', '#7a6650', M(T, 0, 0, 0, 0, 0, 0.2)]]), kit.dual({ flat: true }));
      kit.outline(stump); stump.position.set(wk.x + Math.sin(wk.h ?? 0) * 1.5, floor, wk.z + Math.cos(wk.h ?? 0) * 1.5); stump.rotation.set(0.15, 0, 0.32);
      scene.add(stump);
    }
    scene.add(group);
    wreckObj = { group, stump, wk, depth, len, beam, floatAt: 0 };
  }
  const depthAt = (wk) => depth?.(wk.x, wk.z) ?? 12;
  function updateWreck(t, dt) {
    if (!wreckObj) return;
    const W = wreckObj;
    if (shades) {
      const a = clamp(0.55 - W.depth * 0.018, 0.08, 0.5), h = W.wk.h ?? 0;
      for (let k = -2; k <= 2; k++) shades.put(W.wk.x - Math.sin(h) * k * W.len * 0.18, W.wk.z - Math.cos(h) * k * W.len * 0.18, W.beam * 0.55, W.len * 0.16, h, a);
    }
    if (W.stump && t > W.floatAt) { W.floatAt = t + 2.5; fx.ring(W.stump.position.x, 0, W.stump.position.z, 1.6, 2.2, 0.3); }
  }
  return { look, set, update, tearCloth, get state() { return { ...st }; }, get wreck() { return wreckObj; } };
}
