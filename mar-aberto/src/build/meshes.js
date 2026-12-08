// The meshes of one time's buildings, built without a hitch.
//
// set(cells) only books the work: it finds which buildings the change touched (those within a column of a cell
// that came or went), keeps every other building as it is, and queues the touched ones. update(t, { eye }) does
// the queued work a little at a time, within a budget of milliseconds a frame:
//   1. solve the building (a few tries of the stair planner; a hard plan is finished later, in its own step);
//   2. draw its outside, a group of faces per step, into its own meshes, which then replace the old building;
//   3. when nothing waits, merge the chunk's buildings into one mesh per material (fewer draws);
//   4. near the eye (`interiorRadius`), draw the inside and the furniture; far again, drop them.
// flush() does it all at once (tests, the first load, a photograph). A building may show its old form for a
// frame or two after a click; nav follows each building as soon as it is solved.
import { solveBuilding, components, signature, columnsOf, makeWorld, toKeySet } from './solve.js';
import { drawSteps } from './draw.js';
import { PALETTES } from './palette.js';
import { Geo } from './geo.js';
import { seedOf } from './hash.js';
import { navOf, createNav } from './walk.js';
import { columnGround, CELL } from '../world/island.js';
import { smoothNormals } from './smooth.js';
import { drawPlatform, drawCounterweight } from './lift.js';
import { liftOf } from './plan.js';

const CHUNK = 16;
// Far away (beyond `farRadius`) a chunk shows a cheaper form of its merged mesh: only the materials that make its
// shape from afar (walls, roofs, stone, timber, the windows' dark glass), without the small things drawn in their own
// materials (iron, rope, flowers and leaves, lamps, metal fittings, the panes' highlights), without the ink contour
// (thinner than a pixel there), with the dark window backings merged in, and no lift platforms.
const FAR_DROP = new Set(['iron', 'rope', 'buoy', 'leaf', 'flower', 'pot', 'lamp', 'metal', 'glassHi', 'leafA', 'leafB', 'leafC', 'trunk', 'grass', 'panel']);
const NO_OUTLINE = new Set(['glass', 'glassHi', 'glassIn', 'lamp', 'plaster', 'floorP', 'ceilP', 'inner', 'floorF', 'ceilF', 'shell']);
const chunkOf = (key) => { const [x, , z] = key.split(',').map(Number); return `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`; };
const colOf = (k) => { const i = k.indexOf(','), j = k.lastIndexOf(','); return `${k.slice(0, i)},${k.slice(j + 1)}`; };
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** The materials of a time, through the kit. */
export function materials(kit, style) {
  const out = {};
  for (const [k, [color, opts]] of Object.entries(PALETTES[style])) out[k] = kit.mat(color, opts ?? {});
  return out;
}

export { smoothNormals };

/** A spinner's rotor, drawn once at the origin. */
function rotorGeometry(T) {
  const g = new Geo();
  for (let i = 0; i < 3; i++) {
    const t = (i / 3) * Math.PI * 2;
    for (let k = 0; k < 4; k++) {
      const y0 = k * 0.25, y1 = y0 + 0.25, a0 = t + k * 0.22, a1 = t + (k + 1) * 0.22;
      const P = (a, y, r) => [Math.cos(a) * r, y, Math.sin(a) * r];
      g.loft('wall', [P(a0, y0, 0.08), P(a0, y0, 0.42), P(a0 + 0.12, y0, 0.42), P(a0 + 0.12, y0, 0.08)], [P(a1, y1, 0.08), P(a1, y1, 0.42), P(a1 + 0.12, y1, 0.42), P(a1 + 0.12, y1, 0.08)]);
    }
  }
  g.cyl('wall', 0, 0, 0.1, -0.04, 1.04, 8);
  const a = g.arrays().get('wall');
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(a.position.slice(), 3));
  geo.setAttribute('normal', new T.BufferAttribute(a.normal.slice(), 3));
  return geo;
}

/** A room's architecture: 'v' the fishing village (drawn by past.js), 's' solar (future.js). */
export const STYLE_OF = { v: 'past', s: 'future' };
/** Cells as a Map key → 'v' | 's': from { key: style }, or from a Set / an array of keys or cells (all `fallback`). */
export function styledCells(cells, fallback = 'v') {
  const out = new Map();
  if (!cells) return out;
  if (cells instanceof Map) { for (const [k, v] of cells) out.set(k, v === 's' || v === 'future' ? 's' : 'v'); return out; }
  if (cells instanceof Set || Array.isArray(cells)) { for (const c of cells) out.set(typeof c === 'string' ? c : c.join(','), fallback); return out; }
  for (const [k, v] of Object.entries(cells)) if (v) out.set(k, v === 's' || v === 'future' ? 's' : 'v');
  return out;
}

/**
 * createBuildings(T, kit, { seed, ground, detail, budget, interiorRadius }) → { group, set(cells, { now, lots }),
 * update(t, { eye, budget }), flush({ eye }), busy(), walkable(gx, gz), taken(gx, gz), nav, solution(), places(),
 * stats }. `lots`: a town's houses (townOf(state, id).lots, of one or more towns): their cells join the cells, in
 * the lot's architecture, and a building whose cells all lie in one lot is solved with what it is for (town.js).
 * detail 'low' leaves out the small things (stones one by one, louvres, pots, nets, small furniture). If
 * kit.smoothNormals is true, each mesh also gets a `smoothNormal` attribute.
 */
export function createBuildings(T, kit, { style: oneStyle = null, seed = 0, ground = columnGround, detail = 'high', budget = 6, interiorRadius = null, farRadius = null, worker = 'auto' } = {}) {
  // (a phone draws the insides only of the houses close by, and the cheap far form from nearer)
  interiorRadius ??= detail === 'low' ? 14 : 26;
  farRadius ??= detail === 'low' ? 60 : 110;
  // `style` (old form): every room of that architecture when `set` is given plain keys.
  const fallback = oneStyle === 'future' || oneStyle === 's' ? 's' : 'v';
  const seaSeed = seed;
  seed = seedOf(seed);
  const low = detail === 'low';
  const group = new T.Group();
  group.name = 'buildings';
  const mats = { past: materials(kit, 'past'), future: materials(kit, 'future') };
  const cache = new Map();          // signature → entry no longer standing (undo, the ghost going back and forth)
  let current = new Map();          // signature → entry standing (or being built) now
  const chunks = new Map();         // chunk key → { group, dirty }
  let set = new Set(), styles = new Map(), world = makeWorld(set, ground), byCol = new Map();
  let lotAt = new Map(), lotTag = new Map();   // cell key → lot (a town's house), and → what of it the solver reads
  let walking = createNav([]);
  const jobs = [];                  // { kind, entry?, chunk?, it? }
  const stats = { buildings: 0, setMs: 0, jobs: 0, built: 0, triangles: 0, draws: 0 };
  let walkingDirty = false, moversDirty = false;

  // The worker (a browser with the island's own ground): solving and drawing happen there; else here, in steps.
  let pool = null, nextId = 1, setSent = false;
  const waiting = new Map();   // request id → job
  if (worker !== false && ground === columnGround && typeof Worker !== 'undefined') {
    try {
      pool = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      pool.onmessage = (ev) => { const job = waiting.get(ev.data.id); waiting.delete(ev.data.id); if (job) { job.result = ev.data; job.waiting = false; } };
      pool.onerror = () => { pool = null; for (const job of waiting.values()) { job.waiting = false; job.it = null; } waiting.clear(); };
    } catch { pool = null; }
  }
  const ask = (job, msg) => {
    if (!setSent) { pool.postMessage({ type: 'set', seed, sea: seaSeed, cells: [...set] }); setSent = true; }
    const id = nextId++;
    waiting.set(id, job);
    job.waiting = true;
    pool.postMessage({ ...msg, id, low, smooth: !!kit.smoothNormals });
  };
  const unpack = (arrays, st) => new Map(arrays.map(([m, position, normal, smooth]) => [`${st}:${m}`, { position, normal, smooth: smooth ?? undefined }]));

  const rotor = rotorGeometry(T);
  let spinners = null;
  const lampBase = mats.past.lamp?.emissiveIntensity ?? 1;

  // ---- meshes ----
  function meshesOf(arrays, name, { ink = true, cast = true } = {}) {
    const g = new T.Group();
    g.name = name;
    for (const [m, a] of arrays) {
      if (!a.position.length) continue;
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(a.position, 3));
      geo.setAttribute('normal', new T.BufferAttribute(a.normal, 3));
      if (kit.smoothNormals) geo.setAttribute('smoothNormal', new T.BufferAttribute(a.smooth ?? smoothNormals(a.position, a.normal), 3));
      geo.computeBoundingSphere();
      const [st, key] = m.split(':');
      const mesh = new T.Mesh(geo, mats[st][key]);
      mesh.name = m;
      kit.shadow?.(mesh);
      // (on a phone the small things cast no shadow: a pass less for each of their materials)
      if (!cast || (low && FAR_DROP.has(key))) mesh.castShadow = false;
      if (ink && !NO_OUTLINE.has(key)) kit.outline?.(mesh);
      g.add(mesh);
    }
    return g;
  }
  function drop(obj) { if (!obj) return; group.remove(obj); obj.traverse((o) => { if (o.geometry && o.geometry !== rotor) o.geometry.dispose(); }); }
  const arraysOf = (geo, st) => {
    const out = new Map();
    for (const [k, a] of geo.arrays()) { const b = { position: a.position.slice(), normal: a.normal.slice() }; if (kit.smoothNormals) b.smooth = smoothNormals(b.position, b.normal); out.set(`${st}:${k}`, b); }
    return out;
  };

  // An entry shows: its own meshes (fresh, until its chunk is merged) or its part of the chunk mesh; its shell
  // (dark backings behind the windows) unless its inside is built; and its inside near the eye.
  /** The moving parts of a building's lifts: a platform (and a counterweight), placed each frame. */
  function liftMeshes(e) {
    const out = [];
    for (const m of e.movers ?? []) {
      if (m.kind !== 'lift') continue;
      const L = liftOf(m.st, e.style);
      const gp = new Geo(); drawPlatform(gp, e.style, m.acc);
      const platform = meshesOf(arraysOf(gp, e.style), 'lift platform');
      platform.position.set(L.cx, L.bottom, L.cz);
      let weight = null;
      if (e.style === 'past') { const gw = new Geo(); drawCounterweight(gw); weight = meshesOf(arraysOf(gw, e.style), 'lift weight'); weight.position.set(L.cx + 0.55, L.topY, L.cz + 0.55); }
      out.push({ L, platform, weight });
    }
    return out;
  }
  function show(e) {
    for (const lf of e.lifts ?? []) { group.add(lf.platform); if (lf.weight) group.add(lf.weight); }
    if (e.fresh) group.add(e.fresh);
    if (e.shell) { e.shell.visible = !e.inside; group.add(e.shell); }
    if (e.inside) group.add(e.inside);
  }
  function hide(e) {
    for (const lf of e.lifts ?? []) { group.remove(lf.platform); if (lf.weight) group.remove(lf.weight); }
    if (e.fresh) group.remove(e.fresh);
    if (e.shell) group.remove(e.shell);
    if (e.inside) { drop(e.inside); e.inside = null; }
    if (e.inChunk) { e.inChunk = false; e.fresh = e.fresh ?? null; markChunk(e.chunk); }
  }
  function markChunk(ck) {
    const c = chunks.get(ck) ?? { group: null, dirty: false };
    chunks.set(ck, c);
    if (!c.dirty) { c.dirty = true; jobs.push({ kind: 'merge', chunk: ck }); }
  }

  // ---- the work ----
  function* build(e, job) {
    if (pool) {
      ask(job, { type: 'build', comp: e.comp, style: e.style, lot: e.lot ?? null });
      while (job.waiting) yield;
      if (job.result) {
        const r = job.result;
        e.b = r.b;
        e.nav = navOf(e.b, e.style, world);
        walkingDirty = true;
        yield;
        finishOutside(e, unpack(r.arrays, e.style), r.movers, r.triangles);
        return;
      }
    }
    const t0 = now();
    e.b = solveBuilding(e.comp, world, { style: e.style, seed, salts: 3, lot: e.lot ?? null });
    e.solveMs = now() - t0;
    e.nav = navOf(e.b, e.style, world);
    if (e.b.stats.hurried) jobs.push({ kind: 'refine', entry: e });
    walkingDirty = true;
    yield;
    yield* drawOutside(e);
  }
  function* drawOutside(e) {
    const it = drawSteps(e.b, e.style, world, seed, { low, part: 'exterior' });
    let r;
    while (!(r = it.next()).done) yield;
    finishOutside(e, arraysOf(r.value.geo, e.style), r.value.movers, r.value.geo.triangles());
  }
  function finishOutside(e, arrays, movers, triangles) {
    e.movers = movers;
    const shellKey = `${e.style}:shell`, shell = arrays.get(shellKey);
    arrays.delete(shellKey);
    e.arrays = arrays;
    e.triangles = triangles;
    e.shellArrays = shell ?? null;
    e.shell = shell ? meshesOf(new Map([[shellKey, shell]]), 'shell', { cast: false }) : null;
    e.fresh = meshesOf(arrays, `building ${e.comp[0]}`);
    e.lifts = liftMeshes(e);
    e.ready = true;
    stats.built++;
    // It replaces what stood there before.
    for (const old of e.replaces) if (current.get(old.sig) !== old) hide(old);
    e.replaces = [];
    if (current.get(e.sig) === e) { show(e); markChunk(e.chunk); moversDirty = true; } else for (const lf of e.lifts) { drop(lf.platform); drop(lf.weight); }
  }
  function* refine(e) {
    // The stair plan with every try; drawn again only if it came out different.
    const b = solveBuilding(e.comp, world, { style: e.style, seed, lot: e.lot ?? null });
    if (JSON.stringify(b.stairs) === JSON.stringify(e.b.stairs) && JSON.stringify(b.furniture) === JSON.stringify(e.b.furniture)) { e.b = b; return; }
    yield;
    if (current.get(e.sig) !== e) return;
    e.b = b;
    e.nav = navOf(b, e.style, world);
    walkingDirty = true;
    const old = { ...e };
    e.replaces = [old];
    e.ready = false;
    e.inside = null;
    if (e.inChunk) { e.inChunk = false; markChunk(e.chunk); }
    yield* drawOutside(e);
    if (old.fresh) drop(old.fresh);
    if (old.shell) drop(old.shell);
    if (old.inside) drop(old.inside);
  }
  function* buildInside(e, job) {
    let arrays;
    if (pool) {
      ask(job, { type: 'inside', b: e.b, style: e.style });
      while (job.waiting) yield;
      if (!job.result) return;
      arrays = unpack(job.result.arrays, e.style);
    } else {
      const it = drawSteps(e.b, e.style, world, seed, { low, part: 'interior' });
      let r;
      while (!(r = it.next()).done) yield;
      arrays = arraysOf(r.value.geo, e.style);
    }
    if (!e.near || current.get(e.sig) !== e || e.inside) return;
    e.inside = meshesOf(arrays, `inside ${e.comp[0]}`, { cast: !low });
    group.add(e.inside);
    if (e.shell) e.shell.visible = false;
  }
  function* merge(ck) {
    const c = chunks.get(ck);
    c.dirty = false;
    const list = [...current.values()].filter((e) => e.chunk === ck && e.ready && e.arrays);
    const byMat = new Map();
    for (const e of list) for (const [m, a] of e.arrays) { if (!byMat.has(m)) byMat.set(m, []); byMat.get(m).push(a); }
    const merged = new Map();
    for (const [m, arrs] of byMat) {
      let n = 0;
      for (const a of arrs) n += a.position.length;
      const pos = new Float32Array(n), nor = new Float32Array(n), sm = kit.smoothNormals ? new Float32Array(n) : null;
      let o = 0;
      for (const a of arrs) { pos.set(a.position, o); nor.set(a.normal, o); if (sm) sm.set(a.smooth, o); o += a.position.length; }
      merged.set(m, { position: pos, normal: nor, smooth: sm });
      yield;
    }
    if (c.dirty) return;   // changed again meanwhile: a newer merge is queued
    const mesh = meshesOf(merged, `chunk ${ck}`);
    // The far form: the same arrays (no copy) of the materials kept, and the shells merged.
    const far = new Map([...merged].filter(([m]) => !FAR_DROP.has(m.split(':')[1])));
    const shells = new Map();
    for (const e of list) if (e.shellArrays) { const k = `${e.style}:shell`; if (!shells.has(k)) shells.set(k, []); shells.get(k).push(e.shellArrays); }
    for (const [k, arrs] of shells) {
      let n = 0;
      for (const a of arrs) n += a.position.length;
      const pos = new Float32Array(n), nor = new Float32Array(n), sm = kit.smoothNormals ? new Float32Array(n) : null;
      let o = 0;
      for (const a of arrs) { pos.set(a.position, o); nor.set(a.normal, o); if (sm) sm.set(a.smooth ?? smoothNormals(a.position, a.normal), o); o += a.position.length; }
      far.set(k, { position: pos, normal: nor, smooth: sm });
    }
    const farMesh = meshesOf(far, `far ${ck}`, { ink: false });
    if (c.group) drop(c.group);
    if (c.far) drop(c.far);
    c.group = mesh;
    c.far = farMesh;
    group.add(mesh, farMesh);
    applyFar(ck);
    for (const e of list) { if (current.get(e.sig) !== e) continue; if (e.fresh) drop(e.fresh); e.fresh = null; e.inChunk = true; }
  }

  function step(job) {
    if (!job.it) job.it = job.kind === 'build' ? build(job.entry, job) : job.kind === 'refine' ? refine(job.entry) : job.kind === 'inside' ? buildInside(job.entry, job) : merge(job.chunk);
    return job.it.next().done;
  }
  const ORDER = ['build', 'refine', 'inside', 'merge'];
  function run(limitMs) {
    const t0 = now();
    while (jobs.length && limitMs >= 0 && now() - t0 <= limitMs) {
      // What was put first, then the finished plans, then the insides, then the merging.
      let i = -1;
      for (const k of ORDER) { i = jobs.findIndex((j) => j.kind === k && !j.waiting); if (i >= 0) break; }
      if (i < 0) break;   // all waiting on the worker
      const job = jobs[i];
      if ((job.kind === 'build' || job.kind === 'inside') && current.get(job.entry.sig) !== job.entry) { jobs.splice(i, 1); continue; }
      if (step(job)) jobs.splice(i, 1);
    }
    if (walkingDirty) {
      walkingDirty = false;
      const navs = [];
      for (const e of current.values()) { if (e.nav) navs.push(e.nav); else for (const o of e.replaces) if (o.nav) navs.push(o.nav); }
      walking = createNav(navs);
    }
    if (moversDirty) { moversDirty = false; rebuildMovers(); }
    let tris = 0;
    for (const e of current.values()) tris += e.triangles ?? 0;
    Object.assign(stats, { buildings: current.size, jobs: jobs.length, triangles: tris });
  }

  function rebuildMovers() {
    const list = [];
    for (const e of current.values()) for (const m of e.movers ?? []) if (m.kind === 'spinner') list.push(m);
    if (spinners) { group.remove(spinners); spinners.dispose?.(); spinners = null; }
    if (list.length) {
      spinners = new T.InstancedMesh(rotor, mats.future.wall, list.length);
      spinners.name = 'spinners';
      spinners.userData.list = list;
      kit.shadow?.(spinners);
      group.add(spinners);
    }
  }

  // ---- the click ----
  function set_(cells, { now: sync = false, lots = null } = {}) {
    const t0 = now();
    const nextStyles = styledCells(cells, fallback);
    // A town's houses: their cells, in the lot's architecture (a cell the two built wins over a lot's).
    const nextLotAt = new Map(), nextTag = new Map();
    for (const lot of (lots instanceof Map ? [...lots.values()] : lots ?? [])) {
      const st = lot.style === 's' || lot.style === 'future' ? 's' : 'v';
      const ctx = { id: lot.id, use: lot.use ?? 'house', front: lot.front ?? null, beside: lot.beside ?? 'street' };
      const tag = `${ctx.id}:${ctx.use}:${ctx.front}:${ctx.beside}`;
      for (const c of lot.cells ?? []) {
        const k = typeof c === 'string' ? c : c.join(',');
        if (nextStyles.has(k) && !nextLotAt.has(k)) continue;
        nextStyles.set(k, st); nextLotAt.set(k, ctx); nextTag.set(k, tag);
      }
    }
    const next = new Set(nextStyles.keys());
    const changed = [];
    for (const [k, st] of nextStyles) if (styles.get(k) !== st || lotTag.get(k) !== nextTag.get(k)) changed.push(k);
    for (const k of set) if (!next.has(k)) changed.push(k);
    set = next;
    styles = nextStyles;
    lotAt = nextLotAt; lotTag = nextTag;
    world = makeWorld(set, ground);
    byCol = columnsOf(set);
    setSent = false;
    // The touched: buildings with a cell within a column of a change (their look may depend on it).
    const near = new Set();
    for (const k of changed) { const [x, , z] = k.split(',').map(Number); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) near.add(`${x + i},${z + j}`); }
    const full = current.size === 0 || changed.length > set.size / 2;
    const touched = [...current.values()].filter((e) => full || e.cols.some((c) => near.has(c)));
    const seeds = changed.filter((k) => set.has(k));
    for (const e of touched) for (const k of e.comp) if (set.has(k)) seeds.push(k);
    // A building is rooms of one architecture joined face to face.
    const comps = [];
    for (const st of ['v', 's']) {
      const sub = new Set([...set].filter((k) => styles.get(k) === st));
      if (!sub.size) continue;
      for (const comp of full ? components(sub) : components(sub, seeds.filter((k) => sub.has(k)))) comps.push([st, comp]);
    }
    const keep = new Map(current);
    for (const e of touched) keep.delete(e.sig);
    const fresh = [];
    for (const [st, comp] of comps) {
      // A building wholly in one lot is that town house; any other is the two's (as before).
      const t0k = lotTag.get(comp[0]), lot = t0k && comp.every((k) => lotTag.get(k) === t0k) ? lotAt.get(comp[0]) : null;
      const sig = `${st}|${lot ? `${t0k}|` : ''}${signature(comp, set, byCol)}`;
      let e = current.get(sig) ?? cache.get(sig);
      if (e && (e.ready || current.has(sig))) {
        keep.set(sig, e);
        if (!current.has(sig)) { cache.delete(sig); if (!e.inChunk) show(e); else { e.inChunk = false; if (e.fresh) show(e); else e.fresh = meshesOf(e.arrays, `building ${e.comp[0]}`), show(e); } markChunk(e.chunk); }
        continue;
      }
      e = { sig, comp, style: STYLE_OF[st], lot, cols: [...new Set(comp.map(colOf))], chunk: chunkOf(comp[0]), ready: false, replaces: [], inChunk: false };
      keep.set(sig, e);
      fresh.push(e);
    }
    // What goes: hidden now, unless a new building takes its place (it stays until that one is drawn).
    for (const e of touched) {
      if (keep.get(e.sig) === e) continue;
      const heir = fresh.find((f) => f.cols.some((c) => e.cols.includes(c)));
      if (heir) heir.replaces.push(e); else hide(e);
      if (e.ready) cache.set(e.sig, e);
    }
    while (cache.size > 96) {
      const [k, e] = cache.entries().next().value;
      cache.delete(k);
      if (![...keep.values()].includes(e)) { if (e.fresh) drop(e.fresh); if (e.shell) drop(e.shell); if (e.inside) drop(e.inside); }
    }
    current = keep;
    for (const e of fresh) jobs.push({ kind: 'build', entry: e });
    walkingDirty = true;
    if (sync) flush(); else run(-1);
    stats.setMs = now() - t0;
    return stats;
  }

  // ---- each frame ----
  const m4 = new T.Matrix4(), q = new T.Quaternion(), p = new T.Vector3(), s = new T.Vector3(1, 1, 1), up = new T.Vector3(0, 1, 0);
  let lastNear = -1;
  function update(t, { eye, budget: ms = budget } = {}) {
    if (eye && (t - lastNear > 0.25 || t < lastNear)) { lastNear = t; nearEye(eye); }
    run(ms);
    // The lifts: where the sea's clock says their platforms are (the same t gives the same place for both people).
    for (const e of current.values()) for (const lf of e.lifts ?? []) {
      const y = lf.L.at(t).y;
      lf.platform.position.y = y;
      if (lf.weight) lf.weight.position.y = lf.L.topY + lf.L.bottom - y;
    }
    if (spinners) {
      spinners.userData.list.forEach((m, i) => {
        q.setFromAxisAngle(up, t * 1.6 + m.h * 6.28);
        p.set(m.at[0], m.at[1], m.at[2]);
        m4.compose(p, q, s);
        spinners.setMatrixAt(i, m4);
      });
      spinners.instanceMatrix.needsUpdate = true;
    }
    if (mats.past.lamp && 'emissiveIntensity' in mats.past.lamp) mats.past.lamp.emissiveIntensity = lampBase * (0.86 + 0.08 * Math.sin(t * 7.3) + 0.06 * Math.sin(t * 13.1 + 1.7));
  }
  /** Shows a chunk near or far, and its buildings' shells and lifts with it. */
  function applyFar(ck) {
    const c = chunks.get(ck);
    if (!c) return;
    const isFar = !!c.isFar && !!c.far;
    if (c.group) c.group.visible = !isFar;
    if (c.far) c.far.visible = isFar;
    for (const e of current.values()) {
      if (e.chunk !== ck) continue;
      if (e.shell) e.shell.visible = !isFar && !e.inside;
      for (const lf of e.lifts ?? []) { lf.platform.visible = !isFar; if (lf.weight) lf.weight.visible = !isFar; }
    }
  }
  /** Insides near the eye are queued (nearest first); far ones are dropped. Chunks far from it show their far form. */
  function nearEye(eye) {
    for (const [ck, c] of chunks) {
      const [cx, cz] = ck.split(',').map(Number), S = CHUNK * CELL;
      const dx = Math.max(cx * S - eye[0], 0, eye[0] - (cx + 1) * S), dz = Math.max(cz * S - eye[2], 0, eye[2] - (cz + 1) * S);
      const isFar = Math.hypot(dx, dz) > farRadius;
      if (isFar !== !!c.isFar) { c.isFar = isFar; applyFar(ck); }
    }
    const ds = [];
    for (const e of current.values()) {
      if (!e.ready) continue;
      let d = Infinity;
      for (const c of e.cols) { const [x, z] = c.split(',').map(Number); d = Math.min(d, Math.hypot((x + 0.5) * CELL - eye[0], (z + 0.5) * CELL - eye[2])); }
      e.near = d < interiorRadius;
      if (e.near && !e.inside && !jobs.some((j) => j.kind === 'inside' && j.entry === e)) ds.push([d, e]);
      if (d > interiorRadius * 1.5 && e.inside) { drop(e.inside); e.inside = null; if (e.shell) e.shell.visible = true; }
    }
    ds.sort((a, b) => a[0] - b[0]);
    for (const [, e] of ds) jobs.push({ kind: 'inside', entry: e });
  }
  /** All the queued work, now (and the insides near `eye`, if given). */
  function flush({ eye } = {}) {
    // Synchronous: what waits on the worker is done again here.
    const usePool = pool;
    pool = null;
    for (const job of jobs) if (job.waiting) { job.waiting = false; job.it = null; for (const [id, j] of waiting) if (j === job) waiting.delete(id); }
    try { run(Infinity); if (eye) { nearEye(eye); run(Infinity); } } finally { pool = usePool; }
    let draws = 0;
    group.traverseVisible((o) => { if (o.isMesh) draws++; });
    stats.draws = draws;
    return stats;
  }
  function walkable(gx, gz) {
    const c = world.column(gx, gz);
    if (!c) return false;
    const gr = world.ground(gx, gz);
    if (gr?.wet) return true;
    const base = world.base(gx, gz) ?? c.low;
    const k = `${gx},${base},${gz}`;
    if (!set.has(k)) return true;
    for (const e of current.values()) if (e.b?.open.includes(k)) return true;
    return false;
  }
  const taken = (gx, gz) => !!world.column(gx, gz);
  /**
   * Walking with the buildings: nav.step(prev, next, { ground }) → the feet after the buildings had their say;
   * nav.inside(feet) → { building, level } | null.
   */
  const nav = { step: (prev, next, opts) => walking.step(prev, next, opts), inside: (feet) => walking.inside(feet) };

  return {
    group, set: set_, update, flush, walkable, taken, stats, nav,
    /** True while work is queued (a building still showing its old form, an inside not yet drawn). */
    busy: () => jobs.length > 0,
    /** Whether the solving and drawing run in a worker. */
    worker: () => !!pool,
    /** The solved buildings standing now (for tests and the lab). */
    solution: () => [...current.values()].filter((e) => e.b).map((e) => ({ ...e.b, style: e.style })),
    /**
     * The anchors of the town houses standing now, in world metres: [{ lot, use, front, beside, door, sign,
     * chimney, lantern: { at, height }, stalls, flag }] (town.js). A house not yet solved is not in it.
     */
    places: () => [...current.values()].filter((e) => e.b?.town).map((e) => e.b.town.places),
  };
}
