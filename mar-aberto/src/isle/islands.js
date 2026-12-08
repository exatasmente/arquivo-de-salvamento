// The islands as the eye sees them, kept alive only near the eye. The world is a globe of some three hundred lands;
// the eye sees a few dozen. Round it, by the sea's blocks (islandsNear), three rings:
//   - near (about a block): the island in full, built a piece at a time within a few milliseconds a frame, nearest
//     first: ground, plants and the gatherable nodes, rocks, the pier, the wash; on the home island the lighthouse;
//   - far (out to where the camera stops seeing): a cheap silhouette (far.js), made a few a frame, nearest first;
//   - beyond: nothing, and what was there is freed (geometries disposed), so sailing round the world never grows.
// The great lands (a continent's islands and every island over 330 m) have no ground of their own here: lands.js
// draws them all as one tiled ground; near, they get their nodes, plants and pier like any island.
// The island the eye stands on is never waited for: `ensure` builds it at once. Across the seam (x = ±20480) each
// island is drawn the shorter way round from the eye.
import { islandsNear, wrapDx, BLOCK } from '../world/island.js';
import { nodesOf } from '../world/nodes.js';
import { layoutIsland, edgesOf } from './layout.js';
import { groundOf } from './ground.js';
import { floraOf } from './flora.js';
import { createPier, createLighthouse } from './places.js';
import { createFar } from './far.js';
import { createWash } from './shore.js';
import { createLands, tiled } from './lands.js';

const FLAGS = { prado: ['#ff6f61', '#ff5a6a'], mata: ['#ffc23f', '#ffd84a'], rocha: ['#5b8fd0', '#4a8af0'], areia: ['#3fd49a', '#2fd8a0'], serra: ['#ff8f3f', '#ff9a4a'] };
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const NOTHING = { mesh: null, pts: [], rock: false, press() {}, dispose() {} };

export function createIslands(kit, scene, walker, { quality = 'alta' } = {}) {
  const T = kit.T;
  const phone = quality === 'celular';
  // how far from its shore an island is drawn in full (and dropped), and given a far shape (and freed), in metres
  const NEAR = phone ? 0.55 * BLOCK : 1.1 * BLOCK, NEAR_OFF = NEAR + 160;
  const FAR = phone ? 4000 : 5000, FAR_OFF = FAR + 400;
  const BUDGET = phone ? 3 : 4.5, LANDS_BUDGET = phone ? 2 : 3;
  const farGroup = new T.Group(); farGroup.name = 'far-islands';
  const nearGroup = new T.Group(); nearGroup.name = 'near-islands';
  scene.add(farGroup, nearGroup);
  const lands = createLands(kit, scene, { quality });
  const fars = new Map();      // id -> silhouette
  const built = new Map();     // id -> the island in full
  const jobs = new Map();      // id -> { gen, isl }
  let look = null, lamps = 0, goneFn = null, onBuilt = null;
  let wantFar = [];            // [gap, island] that want a silhouette, nearest first

  function* buildJob(isl) {
    if (tiled(isl)) {
      // a great land: its ground is the tiles'; here its nodes (the trees one cuts, the rocks one breaks) and its pier
      const L = { nodes: nodesOf(isl.id), rocks: [], stones: [], tufts: [], flowers: [], reeds: [], dunes: [], kind: isl.kind, bend: 0 };
      yield 'islands:land';
      const flora = yield* floraOf(kit, L, { quality });
      const pier = createPier(kit, isl, { flagColor: FLAGS[isl.kind] });
      yield 'islands:2';
      const group = new T.Group(); group.name = `island-${isl.id}`;
      group.add(flora.group, pier.group, pier.flag.group);
      return { isl, group, ground: NOTHING, flora, pier, wash: NOTHING, extras: [], circles: [...flora.colliders, ...pier.circles], L, takenSig: '', land: true };
    }
    const L = yield* layoutIsland(isl, quality);
    Object.assign(L, yield* edgesOf(isl, quality));
    const ground = yield* groundOf(kit, isl, { quality });
    yield 'islands:1';
    const flora = yield* floraOf(kit, L, { quality });
    const pier = createPier(kit, isl, { flagColor: FLAGS[isl.kind] });
    yield 'islands:2';
    const wash = yield* createWash(T, isl);
    yield 'islands:wash';
    const group = new T.Group(); group.name = `island-${isl.id}`;
    group.add(ground.mesh, flora.group, pier.group, pier.flag.group, wash.mesh);
    const extras = [];
    if (isl.id === 0) { extras.push(createLighthouse(kit, isl)); yield 'islands:3'; }
    for (const e of extras) group.add(e.group);
    const circles = [...flora.colliders, ...pier.circles];
    for (const e of extras) { if (e.circle) circles.push(e.circle); if (e.logs) circles.push(...e.logs); }
    return { isl, group, ground, flora, pier, wash, extras, circles, L, takenSig: '' };
  }

  let eyeX = 0;
  /** How far the drawing of an island moves along x so that it stands the shorter way round from the eye. */
  const shift = (isl) => wrapDx(isl.x - eyeX) - (isl.x - eyeX);
  /** How far the eye is from an island's shore (roughly: from its reach), the shorter way round. */
  const gap = (isl, x, z) => Math.hypot(wrapDx(isl.x - x), isl.z - z) - isl.reach;

  function finish(id, res) {
    jobs.delete(id);
    built.set(id, res);
    // gathered nodes show gathered from the first frame, and the taken columns pressed (no pop on arrival)
    if (goneFn) res.flora.setGone(goneFn, { pop: false });
    if (onBuilt) onBuilt(res);
    nearGroup.add(res.group);
    walker.addCircles(`isl${id}`, res.circles);
    const f = fars.get(id); if (f) f.group.visible = false;
    if (look) paint(res);
    res.group.position.x = shift(res.isl);
    res.group.updateMatrixWorld(true);
  }
  function drop(id) {
    const b = built.get(id);
    if (!b) { jobs.delete(id); return; }
    nearGroup.remove(b.group);
    walker.removeCircles(`isl${id}`);
    b.ground.dispose(); b.flora.dispose(); b.pier.dispose(); b.wash.dispose();
    for (const e of b.extras) e.dispose?.();
    built.delete(id);
    const f = fars.get(id); if (f) f.group.visible = true;
    if (onBuilt) onBuilt(null);
  }
  function makeFar(isl) {
    const f = createFar(kit, isl);
    fars.set(isl.id, f); farGroup.add(f.group);
    if (look) f.setLook(look, lamps);
    f.group.visible = !built.has(isl.id);
    f.group.position.x = isl.x + shift(isl);
    return f;
  }
  function dropFar(id) { const f = fars.get(id); if (!f) return; farGroup.remove(f.group); f.dispose(); fars.delete(id); }
  const paint = (b) => { b.pier.setLook(look, lamps); for (const e of b.extras) e.setLook?.(look, lamps); };

  /** Builds at once, in full, every island within `r` metres of (x, z) (the one under the eye, at the start). */
  function ensure(x, z, r = 40) {
    for (const isl of islandsNear(x, z, Math.max(1, r))) {
      if (built.has(isl.id) || gap(isl, x, z) > r) continue;
      const j = jobs.get(isl.id) ?? { gen: buildJob(isl) };
      jobs.delete(isl.id);
      for (;;) { const s = j.gen.next(); if (s.done) { finish(isl.id, s.value); break; } }
    }
    lands.ensure(x, z);
  }

  let lastEye = null;
  /** Each frame: what the eye needs, nearest first, within the budget; what it left is freed. Returns the ms spent. */
  function update(eye) {
    const t0 = now();
    eyeX = eye.x;
    if (!lastEye || Math.hypot(wrapDx(eye.x - lastEye[0]), eye.z - lastEye[1]) > 24) {
      lastEye = [eye.x, eye.z];
      const keepNear = new Set(), keepFar = new Set();
      wantFar = [];
      for (const isl of islandsNear(eye.x, eye.z, FAR_OFF)) {
        const d = gap(isl, eye.x, eye.z);
        if (d < NEAR_OFF) keepNear.add(isl.id);
        if (d < NEAR && !built.has(isl.id) && !jobs.has(isl.id)) jobs.set(isl.id, { gen: buildJob(isl), isl });
        if (!tiled(isl) && d < FAR_OFF) { keepFar.add(isl.id); if (d < FAR && !fars.has(isl.id)) wantFar.push([d, isl]); }
      }
      for (const id of [...built.keys(), ...jobs.keys()]) if (!keepNear.has(id)) drop(id);
      for (const id of [...fars.keys()]) if (!keepFar.has(id)) dropFar(id);
      wantFar.sort((a, b) => a[0] - b[0]);
    }
    // the small island under the eye first, at once
    for (const j of jobs.values()) if (!tiled(j.isl) && gap(j.isl, eye.x, eye.z) < 0) { ensure(eye.x, eye.z, 0); break; }
    const order = [...jobs.values()].sort((a, b) => gap(a.isl, eye.x, eye.z) - gap(b.isl, eye.x, eye.z));
    for (const j of order) {
      while (now() - t0 < BUDGET) {
        const a = now(), s = j.gen.next();
        if (api.profile) api.profile.push([j.isl.id, s.done ? 'done' : s.value, +(now() - a).toFixed(2)]);
        if (s.done) { finish(j.isl.id, s.value); break; }
      }
      if (now() - t0 >= BUDGET) break;
    }
    // the silhouettes: a few a frame, the nearest first (one at least, so the horizon fills even on a slow frame)
    let made = 0;
    while (wantFar.length && (made === 0 || now() - t0 < BUDGET + 1.5)) {
      const [, isl] = wantFar.shift();
      if (!fars.has(isl.id)) { makeFar(isl); made++; }
    }
    // the great lands' tiles
    const v = lands.version;
    lands.update(eye, LANDS_BUDGET);
    if (lands.version !== v && onBuilt) onBuilt(null);
    // across the seam: everything the shorter way round
    for (const b of built.values()) b.group.position.x = shift(b.isl);
    for (const f of fars.values()) f.group.position.x = f.isl.x + shift(f.isl);
    return now() - t0;
  }

  const api = {
    /** Set to an array to record each build step: [island, where it stopped, ms]. */
    profile: null,
    update, ensure, built, fars, farGroup, nearGroup, lands,
    get pending() { return jobs.size + wantFar.length + lands.pending; },
    /** How much is alive now: { near, far, tiles } (islands in full, silhouettes, tiles of the great lands). */
    get alive() { return { near: built.size, far: fars.size, tiles: lands.count }; },
    /** The light: each pier's lamp and flag, the far lamps, the lighthouse and the fire. */
    setLook(L, k) {
      look = L; lamps = k;
      for (const f of fars.values()) f.setLook(L, k);
      for (const b of built.values()) paint(b);
    },
    /** The moving parts of the built islands (flags, the lighthouse's beam, the nodes popping and shaking). */
    animate(t, dt = 1 / 60) { for (const b of built.values()) { b.pier.update(t); b.flora.animate(dt); for (const e of b.extras) e.update?.(t); } },
    /** Which nodes are gathered: `fn(node)` true when gone. Applied to the built islands now and to each one built later. */
    setGone(fn) { goneFn = fn; for (const b of built.values()) b.flora.setGone(fn); },
    /** Called with each island as it is built (the world presses its taken columns then). */
    set onBuilt(fn) { onBuilt = fn; },
    /** The drawn record of a node (null when its island is not built). */
    nodeRec(id) { const isl = +String(id).split('.')[0]; return built.get(isl)?.flora.nodes.get(id) ?? null; },
    /** Someone works on node `id` (progress 0..1, null to stop): it shakes. */
    fx(id, progress) { const isl = +String(id).split('.')[0]; return built.get(isl)?.flora.fx(id, progress) ?? false; },
    /** Every lamp of the built islands that may light its surroundings: { pos, power, range, color }. */
    lights() { const out = []; for (const b of built.values()) { out.push(b.pier.light); for (const e of b.extras) if (e.light) out.push(e.light); } return out; },
    dispose() { for (const id of [...built.keys()]) drop(id); for (const id of [...fars.keys()]) dropFar(id); lands.dispose(); },
  };
  return api;
}
