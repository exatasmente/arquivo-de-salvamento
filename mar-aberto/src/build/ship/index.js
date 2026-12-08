// A ship drawn from its design, by the same idea as the houses: the two put volume and a few parts, the collapse
// decides everything else, and the hull is one lofted surface.
//
//   const ship = createShip(T, kit, { seed, detail })
//   ship.set(design)                        // books the work (cheap); a worker solves and draws when it can
//   ship.update(t, { eye, state, budget })   // every frame: eye in the ship's frame, state the boat's (sail.js)
//   ship.flush({ eye })                      // all at once (a first load, a test, a photograph)
//   ship.group                               // the ship's frame: origin amidships on the waterline, +z aft, bow -z
//   ship.nav.step(prev, next, { t })         // walking in the ship's frame; ship.nav.inside(feet)
//   ship.anchors                             // { helm, masts, davit, funnel, boarding, bow, stern, lantern, sprit }
//   ship.fittings                            // [{ id, kind, pos, yaw, box, stand }] what one goes to and uses (fittings.js)
//   ship.solution(), ship.bounds, ship.busy(), ship.stats, ship.insideBusy() (the inside being drawn on the worker)
//   ship.boomOf(n) the boom's pivot of mast n (anchors.masts[n]), or null; each boom's group has userData.mast = n
//   (the movers keep their order: the gear's, then the booms in mast order)
//   (with a worker, the inside is drawn there too when one comes near, and the outline's smoothed normals made there:
//   coming near a ship costs the main thread only the meshes)
import { solveShip } from './settle.js';
import { drawShip, shipPalette } from './draw.js';
import { shipNav } from './walk.js';
import { smoothNormals } from '../smooth.js';
import { seedOf } from '../hash.js';

export { reached, collapseChain, readDesign } from './solve.js';
export { solveShip, shipIssues } from './settle.js';
export { linesOf } from './lines.js';
export { drawShip, shipPalette } from './draw.js';
export { shipNav } from './walk.js';
export { createShipGhost, shipCellBox } from './ghost.js';

const NO_OUTLINE = new Set(['glassD', 'glassW', 'glassIn', 'lamp', 'lampIn', 'wire', 'rope', 'inner', 'ceil', 'sole', 'frame', 'bulk', 'roofU', 'deck', 'deckB']);
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const keyOfDesign = (d) => JSON.stringify([Object.keys(d.cells).sort().map((k) => k + d.cells[k]), (d.parts ?? []).map((p) => p.kind + p.at.join(',')).sort()]);

/** Meshes of the arrays of a drawn part, through the kit, in a group. */
export function meshesOf(T, kit, arrays, palette, name) {
  const g = new T.Group();
  g.name = name;
  for (const [m, a] of arrays) {
    if (!a.position.length) continue;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(a.position, 3));
    geo.setAttribute('normal', new T.BufferAttribute(a.normal, 3));
    if (kit.smoothNormals) geo.setAttribute('smoothNormal', new T.BufferAttribute(a.smooth ?? smoothNormals(a.position, a.normal), 3));
    geo.computeBoundingSphere();
    const [color, opts] = palette[m] ?? ['#ff00ff'];
    const mesh = new T.Mesh(geo, kit.mat(color, opts ?? {}));
    mesh.name = m;
    kit.shadow?.(mesh);
    if (!NO_OUTLINE.has(m)) kit.outline?.(mesh);
    g.add(mesh);
  }
  return g;
}
const arraysOf = (geo) => [...geo.arrays()].map(([m, a]) => [m, { position: a.position.slice(), normal: a.normal.slice() }]);

export function createShip(T, kit, { seed = 0, detail = 'high', interiorRadius = 14, farRadius = null, worker = 'auto' } = {}) {
  const seaSeed = seed;
  seed = seedOf(seed);
  const low = detail === 'low';
  const group = new T.Group();
  group.name = 'ship';
  let design = null, key = null, sol = null, drawn = null, inside = null, insideFor = null, pal = null;
  let outer = null, movers = [], pending = null, insidePending = null, sync = false, covers = null, far = null, farOn = false;
  // (beyond this the far shape stands in for the outside: the hull, deck, houses, masts; the booms and sails stay)
  const farR = () => farRadius ?? Math.max(low ? 70 : 130, (api.bounds?.length ?? 0) * (low ? 2.2 : 3.5));
  const stats = { solveMs: 0, drawMs: 0, insideMs: 0, triangles: 0, setMs: 0, showMs: 0 };
  let nav = shipNav(null, null);
  const api = { group, stats, anchors: null, bounds: null, fittings: [] };

  // the worker: solving and drawing off the main thread (a browser); else here
  let pool = null, nextId = 1;
  const waiting = new Map();
  if (worker !== false && typeof Worker !== 'undefined') {
    try {
      pool = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      pool.onmessage = (ev) => { const cb = waiting.get(ev.data.id); waiting.delete(ev.data.id); cb?.(ev.data); };
      pool.onerror = () => { pool = null; for (const cb of waiting.values()) cb(null); waiting.clear(); };
    } catch { pool = null; }
  }

  function clearOuter() {
    for (const o of [outer, covers, far, ...movers.map((m) => m.group)]) if (o) { group.remove(o); o.traverse((c) => c.geometry?.dispose()); }
    outer = null; movers = []; covers = null; far = null; farOn = false;
    dropInside();
  }
  function dropInside() { if (inside) { group.remove(inside); inside.traverse((c) => c.geometry?.dispose()); inside = null; insideFor = null; } }

  /**
   * Puts a drawn ship up: its outside, its movers, its nav and anchors. A generator, one mesh (or the nav) a step, so
   * a ship that comes back from the worker is put together over a few frames (update's `budget`) while the one before
   * stays up; it swaps in whole at the last step. show(result) runs it to the end at once.
   */
  function* assemble(result) {
    const t0 = now();
    let spent = 0, mark = now();
    const tick = () => { spent += now() - mark; };
    const p = shipPalette(result.sol);
    const groupOf = (arrays, name) => { const g = new T.Group(); g.name = name; return [g, arrays]; };
    const parts = [groupOf(result.arrays, 'ship-outside')];
    if (result.covers) parts.push(groupOf(result.covers, 'ship-covers'));
    if (result.far) parts.push(groupOf(result.far, 'ship-far'));
    for (const [g, arrays] of parts) for (const one of arrays) { g.add(...meshesOf(T, kit, [one], p, g.name).children); tick(); yield; mark = now(); }
    const mv = [];
    for (const m of result.movers) {
      const pivot = new T.Group();
      pivot.name = m.kind;
      // (a boom says whose it is: userData.mast, the index into anchors.masts, so nothing hangs on the movers' order)
      if (m.mast !== undefined) pivot.userData.mast = m.mast;
      pivot.position.set(...m.pivot);
      pivot.add(meshesOf(T, kit, m.arrays, p, m.kind));
      let furl = null;
      if (m.furl) { furl = meshesOf(T, kit, m.furl, p, 'furl'); pivot.add(furl); }
      mv.push({ ...m, group: pivot, furlMesh: furl });
      tick(); yield; mark = now();
    }
    const nv = shipNav(design, result.sol, { lines: result.lines ?? null, anchors: result.anchors });
    tick(); yield; mark = now();
    // the swap: all at once
    clearOuter();
    sol = result.sol;
    pal = p;
    [outer, covers, far] = [parts[0][0], parts.find((q) => q[0].name === 'ship-covers')?.[0] ?? null, parts.find((q) => q[0].name === 'ship-far')?.[0] ?? null];
    group.add(outer);
    if (covers) group.add(covers);
    if (far) { far.visible = false; group.add(far); }
    for (const m of mv) group.add(m.group);
    movers = mv;
    api.anchors = result.anchors;
    api.fittings = result.fittings ?? [];
    api.bounds = result.bounds;
    nav = nv;
    api.nav = nav;
    stats.triangles = result.triangles;
    tick();
    stats.showMs = spent;
    stats.showSpan = now() - t0;
  }
  let staging = null;
  function show(result) { staging = null; for (const _ of assemble(result)); }
  /** Goes on with a ship being put together, for about `budget` ms. */
  function stage(budget) {
    if (!staging) return;
    const t0 = now();
    do { if (staging.next().done) { staging = null; break; } } while (now() - t0 < budget);
  }

  /** Solves and draws here (no worker), → what show() takes. */
  function work(d) {
    const t0 = now();
    const s = solveShip(d, { seed });
    const t1 = now();
    const r = drawShip(d, s, { low, part: 'exterior' });
    stats.solveMs = t1 - t0; stats.drawMs = now() - t1;
    return pack(s, r);
  }
  function pack(s, r) {
    const L = r.lines;
    return {
      sol: s, arrays: arraysOf(r.geo), triangles: r.geo.triangles(), anchors: r.anchors, lines: L, fittings: r.fittings, covers: arraysOf(r.covers), far: arraysOf(r.far),
      movers: r.movers.map((m) => ({ kind: m.kind, mast: m.mast, pivot: m.pivot, arrays: arraysOf(m.geo), furl: m.furl ? arraysOf(m.furl) : null })),
      bounds: { min: [-L.beam / 2 - 0.2, -L.draft, L.zBow - (r.anchors.sprit?.len ?? 0) - 0.2], max: [L.beam / 2 + 0.2, Math.max(...r.anchors.masts.map((m) => m.top[1]), L.sheerY(0) + 3), L.zStern + 0.8], length: L.length, beam: L.beam, draft: L.draft },
    };
  }

  api.set = (d, { now: sync = false } = {}) => {
    const t0 = now();
    const k = keyOfDesign(d);
    if (k === key) return api;
    design = structuredClone(d); key = k;
    if (sync || !pool) { pending = null; show(work(design)); }
    else {
      const id = nextId++, want = k;
      pending = id;
      waiting.set(id, (res) => { if (!res || pending !== id) { if (!res && key === want) show(work(design)); return; } pending = null; if (key === want) staging = assemble({ ...res, sol: res.sol }); });
      pool.postMessage({ type: 'ship', id, seed, sea: seaSeed, design, low, smooth: !!kit.smoothNormals });
    }
    stats.setMs = now() - t0;
    return api;
  };
  api.flush = ({ eye } = {}) => {
    if (pending !== null && design) { pending = null; show(work(design)); }
    if (staging) stage(Infinity);
    if (eye) { sync = true; api.update(lastT, { eye }); sync = false; }
    return api;
  };
  api.busy = () => pending !== null || staging !== null;
  /** The boom's pivot group of mast n (n: the index into anchors.masts), or null where that mast has no boom. */
  api.boomOf = (n) => movers.find((m) => m.kind === 'boom' && m.mast === n)?.group ?? null;
  api.insideBusy = () => insidePending !== null;
  api.solution = () => sol;
  api.design = () => design;

  let lastT = 0, spin = 0;
  api.update = (t, { eye = null, state = null, budget = 6 } = {}) => {
    const dt = Math.max(0, Math.min(0.2, t - lastT));
    lastT = t;
    if (staging) stage(budget);
    if (!sol) return api;
    const st = state ?? {};
    for (const m of movers) {
      if (m.kind === 'boom') {
        m.group.rotation.y = st.boom ?? 0;
        if (m.furlMesh) m.furlMesh.visible = (st.sail ?? 0) < 0.98;
      } else if (m.kind === 'wheel') m.group.rotation.z = -(st.rudder ?? 0) * Math.PI * 1.5;
      else if (m.kind === 'rudder') m.group.rotation.y = (st.rudder ?? 0) * 0.6;
      else if (m.kind === 'propeller') { spin += (st.throttle ?? 0) * dt * 30; m.group.rotation.z = spin; }
    }
    api.smoke = Math.max(0, st.throttle ?? 0);
    // the inside near the eye
    if (eye && api.bounds) {
      const b = api.bounds, d = Math.max(b.min[0] - eye[0], eye[0] - b.max[0], b.min[2] - eye[2], eye[2] - b.max[2], 0);
      if (d < interiorRadius && insideFor !== key && !staging && !(pool && !sync && insidePending?.key === key)) {
        const putInside = (arrays, t0) => { dropInside(); inside = meshesOf(T, kit, arrays, pal, 'ship-inside'); group.add(inside); insideFor = key; stats.insideMs = now() - t0; };
        if (pool && !sync && !pending) {
          // drawn on the worker; the meshes made here when it comes back, if the ship is still the same
          const id = nextId++, want = key;
          insidePending = { id, key };
          waiting.set(id, (res) => {
            if (insidePending?.id === id) insidePending = null;
            if (key !== want) return;
            if (!res) { const t0 = now(); putInside(arraysOf(drawShip(design, sol, { low, part: 'interior', anchors: api.anchors }).geo), t0); return; }
            putInside(res.arrays, now());
          });
          pool.postMessage({ type: 'inside', id, sea: seaSeed, design, sol, anchors: api.anchors, low, smooth: !!kit.smoothNormals });
        } else if (!pool || sync) {
          const t0 = now();
          putInside(arraysOf(drawShip(design, sol, { low, part: 'interior', anchors: api.anchors }).geo), t0);
        }
      } else if (d > interiorRadius + 6 && inside) dropInside();
      // the far shape beyond farR() (a little hysteresis so it does not flicker at the edge)
      const fr = farR(), want = farOn ? d > fr - 8 : d > fr;
      if (far && want !== farOn) { farOn = want; far.visible = farOn; if (outer) outer.visible = !farOn; }
    }
    if (covers) covers.visible = !inside;
    return api;
  };
  api.nav = nav;
  api.dispose = () => { clearOuter(); pool?.terminate(); };
  return api;
}
