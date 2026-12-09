// The places in the world: the wave-2 kinds (and the wave-3 dungeons they now carry) drawn as the eye comes near and
// freed as it goes, over the same kit as the islands' plants and the towns. This is the wiring the play side already
// feature-detects (`world.sites`, `world.siteThings`, `world.siteAt`, `world.siteDig`, `world.sitePos`
// `world.siteFloor`, `world.sitesSeen`): `buildPlace` (sites-kinds.js) makes each place's meshes, floors, walls and
// the things one acts on; here they are built a few yields a frame, added to the scene and to the walker, and kept up
// with the sea's state (what was seen, taken, drunk, cleared, and each puzzle's parts).
import { siteById, sitesOf, toWorld, toLocal, distTo } from '../world/sites.js';
import { startOf } from '../world/puzzles.js';
import { guarded } from '../world/explore.js';
import { islandsNear, terrainY, groundY, CELL } from '../world/island.js';
import { shortTime } from './sea.js';
import { buildPlace } from './sites-kinds.js';

const DRAW_R = 80, DROP_R = 140, STEP_YIELDS = 6, DIG_TTL = 600;

/** The places drawn and kept as the eye sails: the `sites` API world.js returns. */
export function createSites(kit, scene, walker, { quality, seed, writing }) {
  const T = kit.T;
  const places = new Map();   // site id -> the record being built or built
  let sitesState = {};
  let seaState = null;        // the whole sea, kept so a dungeon can ask whether its guard is beaten, live
  const digs = [];
  const digGroup = new T.Group(); digGroup.name = 'site-digs'; scene.add(digGroup);

  const stateOf = (id) => sitesState[id] ?? {};

  function start(id) {
    if (places.has(id)) return;
    const site = siteById(id);
    if (!site) return;
    places.set(id, { site, gen: buildPlace(kit, site, { quality }), rec: null, fresh: true, signObject: null });
  }
  function finish(rec) {
    scene.add(rec.rec.group);
    walker.addCircles(rec.site.id, rec.rec.circles);
    walker.addPlace(rec.site.id, { floors: rec.rec.floors, walls: rec.rec.walls, slows: rec.rec.slows ?? [] });
    // A puzzle never touched has no `puz` in the sea yet; its room still asks every frame whether it is solved, so
    // the place keeps the untouched state to hand in (the same `puzOf` fallback the play side reads).
    rec.puz0 = rec.rec.plan ? startOf(rec.rec.plan) : null;
  }
  function drop(id) {
    const rec = places.get(id); if (!rec) return;
    if (rec.rec) {
      scene.remove(rec.rec.group);
      walker.removePlace(id); walker.removeCircles(id);
      rec.rec.dispose();
    }
    places.delete(id);
  }

  /** The world's `world.sites(state)`: called on every change; it holds what a place reads each frame. */
  function set(state) { sitesState = state?.sites ?? {}; seaState = state ?? null; }

  /** The world's per-frame step: build near places, drop the far, and apply what the two did there. */
  function update(eye, clock, dt, { lamps, wind }) {
    const ts = shortTime(clock);
    const ex = eye[0], ez = eye[2];
    // what to build and what to drop this frame
    for (const isl of islandsNear(ex, ez, DRAW_R + 90)) {
      for (const site of sitesOf(isl.id)) {
        const d = distTo(site, ex, ez);
        if (d <= DRAW_R && !places.has(site.id)) start(site.id);
        else if (d > DROP_R) drop(site.id);
      }
    }
    // advance the generators a little; finish the ones that are done
    for (const rec of places.values()) {
      if (rec.rec) continue;
      let n = 0;
      while (n++ < STEP_YIELDS) {
        const r = rec.gen.next();
        if (r.done) { rec.rec = r.value ?? {}; finish(rec); break; }
      }
    }
    // apply the sea's state to what is built
    for (const [id, rec] of [...places]) {
      if (!rec.rec) continue;
      const st = stateOf(id);
      // A dungeon's guard door reads whether a guard still stands there, live — so it opens once the guard is beaten
      // (or when no guard ever stood), and shuts again if the guard comes back. Only dungeons ask (the check costs a foe).
      // Its mouth and cache doors read the same state, with the caches taken, in `env.dungeon`.
      const env = { st, taken: st.taken !== undefined, puz: st.puz ?? rec.puz0 ?? undefined, solvedAt: st.puz?.solved, beaten: rec.rec.dungeon && seaState ? !guarded(seaState, siteById(id), clock) : undefined, dungeon: rec.rec.dungeon && seaState ? { beaten: !guarded(seaState, siteById(id), clock), caches: st.cache ?? {} } : undefined, t: clock, ts, eye, lamps, wind, fresh: rec.fresh };
      rec.rec.apply(env, dt);
      if (rec.fresh) rec.fresh = false;
      // the sign gains the place's name once it is seen
      if (st.seen && rec.rec.sign && !rec.signObject) {
        try {
          const o = writing?.written?.('sign', { title: rec.site.name }, { w: rec.rec.sign.w, h: rec.rec.sign.h, pin: rec.rec.sign.stone });
          if (o?.object) {
            o.object.position.set(rec.rec.sign.pos[0], rec.rec.sign.pos[1], rec.rec.sign.pos[2]);
            o.object.rotation.y = rec.rec.sign.ry ?? Math.PI;
            rec.rec.group.add(o.object);
            rec.signObject = o;
          }
        } catch { /* a sign without a name is still the place's sign */ }
      }
    }
    // digs fade and are forgotten after a while of the clock
    for (let i = digs.length - 1; i >= 0; i--) {
      const d = digs[i];
      const seen = clock - d.t0 < DIG_TTL;
      d.group.visible = seen;
      if (!seen) { digGroup.remove(d.group); digs.splice(i, 1); }
    }
  }

  /** The things one acts on near (x, z): the place, its puzzle parts, its chest — in world points. */
  function things(x, z, radius = 14) {
    const out = [];
    for (const rec of places.values()) {
      if (!rec.rec) continue;
      const site = rec.site;
      for (let i = 0; i < rec.rec.things.length; i++) {
        const o = rec.rec.things[i];
        if (!o || !Array.isArray(o.at)) continue;
        const w = toWorld(site, o.at[0], -o.at[2]);
        const at = [w.x, o.at[1], w.z];
        if (Math.hypot(at[0] - x, at[2] - z) > radius) continue;
        out.push({ ...o, id: `${site.id}:${o.kind ?? 'thing'}:${o.part ?? i}`, site: site.id, at });
      }
    }
    return out;
  }

  /** Where a person stands on a place: its top (a tower, a lookout) or inside one of its rooms. */
  function at(x, z, y) {
    let best = null, bd = Infinity;
    for (const rec of places.values()) {
      if (!rec.rec) continue;
      const site = rec.site, l = toLocal(site, x, z);
      const half = 0.55 * site.r, span = (rec.rec.clearR ?? site.r) * 0.5;
      if (Math.abs(l.x) > half || Math.abs(l.z) > span) continue;
      const d = Math.hypot(l.x, l.z);
      if (d < bd) { bd = d; best = rec; }
    }
    if (!best) return null;
    const topLocal = best.rec.top, top = topLocal ? toWorld(best.site, topLocal[0], -topLocal[2]) : null;
    const onTop = top && Math.abs(y - top[1]) < 1.6;
    return { site: best.site.id, top: top ? onTop : false, inside: onTop ? null : 'room' };
  }

  /** The ground of a place, its top and its room, for a quest's arrow or a camera. */
  function pos(id) {
    const site = siteById(id); if (!site) return null;
    const rec = places.get(id);
    const fy = rec?.rec?.fy ?? site.y;
    const top = rec?.rec?.top ? toWorld(site, rec.rec.top[0], -rec.rec.top[2]) : null;
    const out = { x: site.x, y: site.y, z: site.z, room: site.puzzle ? { y: fy, toWorld: (lx, lz) => { const w = toWorld(site, lx, lz); return [w.x, fy, w.z]; } } : null };
    if (top) out.top = [top.x, top.y, top.z];
    return out;
  }

  /** The height one stands at on a place's own floors (a room, a stair), or null. */
  const floor = (x, z, y) => walker.floorAt(x, z, y);

  /** The ids of the places drawn now within `from` metres of the eye (for `site { act: 'sight' }`). */
  function seen(eye, { from = 300 } = {}) {
    return [...places.keys()].filter((id) => { const r = places.get(id); return r?.rec && distTo(r.site, eye[0], eye[2]) <= from; });
  }

  /** A dig's hole and heap at (x, z), kept for a while; the found chest itself rises where the place is drawn. */
  function dig([x, z], { found } = {}, clock = 0) {
    void found;
    while (digs.length >= 12) { const old = digs.shift(); digGroup.remove(old.group); }
    const y = Math.max(terrainY(x, z) ?? 0, groundY(x, z) ?? 0);
    const g = new T.Group();
    const hole = new T.Mesh(new T.CylinderGeometry(0.8, 0.62, 0.06, 10), new T.MeshBasicMaterial({ color: '#3a2c3c' }));
    hole.position.set(x, y + 0.02, z); g.add(hole);
    const heap = new T.Mesh(new T.SphereGeometry(0.78, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2), new T.MeshBasicMaterial({ color: '#a8805a' }));
    heap.position.set(x - 1.1, y - 0.05, z + 0.4); heap.scale.set(1, 0.42, 1); g.add(heap);
    digGroup.add(g);
    digs.push({ group: g, t0: clock });
  }

  /** The drawn thing for an outline or a word (`{ site, part }` / `{ site, what }` / `{ site }`). */
  function target(id, part, what) {
    const rec = places.get(id); if (!rec?.rec) return null;
    if (part != null) return rec.rec.targets.get(`part:${part}`) ?? null;
    if (what != null) return rec.rec.targets.get(what) ?? null;
    return rec.rec.group;
  }

  /** The lit fires and lamps of the places, for the world's lamp pool. */
  function lights() {
    const out = [];
    for (const rec of places.values()) {
      if (!rec.rec) continue;
      for (const l of rec.rec.lights) {
        if (!l || (l.on !== undefined && l.on <= 0.01)) continue;
        const p = l.pos ?? (l.obj ? l.obj.getWorldPosition(new T.Vector3()) : null);
        if (p) out.push({ pos: p, power: l.power ?? 10, range: l.range ?? 12, color: l.color ?? '#ffc070' });
      }
    }
    return out;
  }

  /** The columns a place's ground clears, so the place is not buried in its own trees and rocks. */
  function clearCols() {
    const set = new Set();
    for (const rec of places.values()) {
      if (!rec.rec) continue;
      const s = rec.site, r = rec.rec.clearR ?? s.r;
      const gx0 = Math.floor((s.x - r) / CELL), gx1 = Math.floor((s.x + r) / CELL);
      const gz0 = Math.floor((s.z - r) / CELL), gz1 = Math.floor((s.z + r) / CELL);
      for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
        if (Math.hypot((gx + 0.5) * CELL - s.x, (gz + 0.5) * CELL - s.z) <= r) set.add(`${gx},${gz}`);
      }
    }
    return set;
  }

  function dispose() { for (const id of [...places.keys()]) drop(id); digGroup.removeFromParent(); }

  return { set, update, things, at, pos, floor, seen, dig, target, lights, clearCols, dispose, get places() { return places; } };
}
