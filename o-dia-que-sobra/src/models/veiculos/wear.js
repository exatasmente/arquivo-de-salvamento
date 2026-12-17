// How a car or a bike wears its model in the new picture (stage 4, part 3; the table is models/veiculos/index.js).
//
// models/car.js and models/moto.js build every vehicle as they always did (the 1998 mode draws those very meshes, pixel for pixel)
// and hand it here with the groups the game moves: the chassis on its spring, each wheel's spinning group, the door's hinge, the
// fuel flap's pivot and the tank cap. While the new picture is on and the models are in, the vehicle shows its style's model on
// those same groups and hides the procedural meshes they replace; the lamps' glow planes, the beams on the ground, the fuel sticker
// and the driver stay the game's own. All the state of the motion (the wheels' turn, the steering, the spring, the door, the flap)
// lives in the groups, so a vehicle built before the models arrived takes them on where it stands, with no jump, at the same moment
// the posto does; and gives them back in the 1998 mode.
//
// Shared: the model's geometry and texture (one per style, loaded once by models/swap.js) and the materials (one per style and
// colour, a few dirt levels, the glass and the trim): no file, geometry or texture per vehicle. Owned: what car.js and moto.js made
// for this one vehicle (its merged meshes, wheels, lamps, beams, sticker, driver); disposed when the vehicle leaves the scene.
//
//   dressVehicle(r, rig) -> rig        rig: { model, root, body, wheels: [{ group, right, inner }], door?: { piv, z }, flap?, cap?, capRight,
//                                             legacy: [meshes], paint, tint, dark, abandoned, seed, onSwap?(on) }
//   vehiclesOn() -> number             (how many live vehicles wear a model now; for the checks)
import { loadModels, modelsReady, modelsHeld } from '../swap.js';
import { PAINTED, GLASS, DOOR_HINGE } from './index.js';

const live = new Set();          // WeakRef of the rigs
const hooked = new WeakSet();    // the renders whose change of mode we follow
const EDITOR = typeof location !== 'undefined' && new URLSearchParams(location.search).has('editor');
let asked = false;

/** The new picture is on, its models are in and the film mode did not freeze the procedural props. */
const wanted = (r) => !EDITOR && typeof r.setMode === 'function' && r.mode === 'novo' && Boolean(modelsReady()) && !modelsHeld();

function refresh() { for (const w of live) { const e = w.deref(); if (e) apply(e); else live.delete(w); } }
/** In the new picture without the models yet: fetch them (once; models/swap.js keeps the promise) and dress everyone when they come. */
function ask(r) {
  if (asked || EDITOR || modelsReady() || modelsHeld() || typeof r.setMode !== 'function' || r.mode !== 'novo') return;
  asked = true; loadModels().then(() => { asked = false; refresh(); });
}

// ---- materials, shared by every vehicle of a render
const cache = new WeakMap();
function mat(r, key, color, map) {
  let m = cache.get(r); if (!m) cache.set(r, (m = new Map()));
  if (!m.has(key)) m.set(key, r.mat(color, { map }));
  return m.get(key);
}
const hex2 = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
/** The body's colour in the new picture: the game's colour, a little dirt by the seed (three levels; the abandoned the most), the tint. */
function paintOf(r, rig) {
  const T = r.THREE, c = new T.Color(rig.paint);
  const h = Math.imul((rig.seed | 0) ^ 0x5bd1e995, 2654435761) >>> 0;
  const dirt = rig.abandoned ? 2.5 : (h >>> 7) % 3;
  c.lerp(new T.Color('#d6d2c8'), 0.14);          // (a little lighter than the game's colour: the body reads at night under the canopy's lamps)
  c.lerp(new T.Color('#5c5040'), dirt * 0.07);
  c.multiplyScalar((1 - dirt * 0.04) * (rig.tint ?? 1));
  return '#' + hex2(c.r) + hex2(c.g) + hex2(c.b);
}

function build(r, rig, parts) {
  const T = r.THREE, made = [];
  const map = parts[0]?.map ?? null, file = 'veiculos/' + rig.model;
  const t = rig.tint ?? 1, grey = '#' + hex2(t).repeat(3);
  const paint = paintOf(r, rig);
  const matOf = (n) => {
    if (PAINTED.has(n)) return mat(r, `${file}|p|${paint}`, paint, map);
    if (GLASS.has(n)) return rig.dark ? mat(r, `${file}|g|dark`, '#2c2e32', map) : mat(r, `${file}|g|${grey}`, grey, map);
    if (rig.abandoned) return mat(r, `${file}|r|old|${grey}`, '#' + hex2(0.74 * t) + hex2(0.71 * t) + hex2(0.64 * t), map);
    return mat(r, `${file}|r|${grey}`, grey, map);
  };
  const put = (p, parent, setup) => {
    const m = new T.Mesh(p.geo, matOf(p.node)); m.name = file + '/' + p.node; m.userData.vehicleModel = true; m.visible = false;
    setup?.(m); parent.add(m); made.push(m); return m;
  };
  for (const p of parts) {
    const n = p.node;
    if (n === 'roda') for (const w of rig.wheels) put(p, w.group, (m) => {
      if (w.right) m.rotation.y = Math.PI;
      if (w.inner) m.position.x = w.right ? 0.31 : -0.31;   // (the truck's last axle stands 0.6 m behind the other: its wheels sit inside, as duals, not through them)
    });
    else if (n === 'porta' || n === 'porta-resto' || n === 'porta-vidro') { if (rig.door) put(p, rig.door.piv); }
    else if (n === 'tampa') { if (rig.flap) put(p, rig.flap, (m) => { if (rig.capRight) m.rotation.z = Math.PI; }); }
    else if (n === 'bocal') { if (rig.cap) put(p, rig.cap, (m) => { if (rig.capRight) m.rotation.z = Math.PI; }); }
    else if (n === 'musgo') { if (rig.abandoned) put(p, rig.body); }
    else put(p, rig.body);
  }
  return made;
}

function apply(rig) {
  const on = wanted(rig.r);
  if (on && !rig.made) { const parts = modelsReady()?.get('veiculos/' + rig.model); if (!parts) return; rig.made = build(rig.r, rig, parts); }
  if (!rig.made || rig.on === on) return;
  rig.on = on;
  for (const m of rig.made) m.visible = on;
  for (const m of rig.legacy) m.visible = !on;
  if (rig.door) rig.door.piv.position.z = on ? DOOR_HINGE[rig.model] ?? rig.door.z : rig.door.z;
  rig.onSwap?.(on);
}

/** Hands a vehicle to the new picture's models (see above). Returns the rig: { on, made } say whether it wears its model now. */
export function dressVehicle(r, rig) {
  rig.r = r; rig.on = false; rig.made = null;
  // what this vehicle made for itself, disposed when it leaves the scene (a vehicle put back later uploads its meshes again)
  const owned = [];
  rig.root.traverse((o) => { if (o.isMesh) owned.push(o); });
  rig.root.addEventListener('removed', () => setTimeout(() => {
    if (rig.root.parent) return;
    for (const o of owned) { o.geometry?.dispose(); for (const m of [].concat(o.material ?? [])) m.dispose?.(); }
  }, 0));
  Object.defineProperty(rig.root, 'vehicleRig', { value: rig, configurable: true });   // (the root keeps its rig alive; not in userData, which clone() copies)
  if (!r || typeof r.setMode !== 'function') return rig;   // (a render without the new picture: a preview, a tool)
  live.add(new WeakRef(rig));
  if (live.size > 256) for (const w of live) if (!w.deref()) live.delete(w);
  if (typeof r.onMode === 'function' && !hooked.has(r)) { hooked.add(r); r.onMode(() => { ask(r); refresh(); }); }
  apply(rig); ask(r);
  return rig;
}

/** How many live vehicles wear their model now. */
export function vehiclesOn() { let n = 0; for (const w of live) if (w.deref()?.on) n++; return n; }
