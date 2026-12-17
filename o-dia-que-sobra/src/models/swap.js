// The models of the new picture (stage 4): one registry for every area that has them (the store, part 1: models/loja; the apron and
// the pumps, part 2: models/patio; the house, part 5: models/casa), one loader and one swap. Made and painted in Blender by script (tools/models/, tools/<area>/,
// assets/<area>/*.glb).
// The vehicles (part 3: models/veiculos) load with them, all or nothing, and each car or bike the game builds wears its style's
// model (models/veiculos/wear.js). The house (scenes/casa.js) is another scene with a swap of its own: its files load with these,
// and it places them itself (its items carry the tint of their area: `tint`, a number or a function of the node).
//
// Only the new picture (`render.mode === 'novo'`) draws them. The 1998 mode keeps the procedural props as they always were:
// the posto's builder merges each bucket that has a replaced part twice (scenes/paint.js, `userData.swap`): the whole bucket
// ('full', the 1998 mode's very meshes) and the bucket without the replaced parts ('rest'). The switch only flips visibility.
// What the game moves keeps moving: a node of a model rides the group the game moves (the register's drawer, the shop door's
// leaf, the pumps' valve wheels, the breaker board's door), the old parts hidden beside it. A nozzle (on its pump, in the hand,
// in a car's tank) keeps its mesh and only takes the model's shape and paint (`dressNozzle`). The hoses get a finer tube.
// Mechanics, anchors, colliders and hit boxes are not touched.
//
// The files load in the background (never in the way of the game opening, of the film mode or of a saved night): until they
// are all in, and if any of them fails, the new picture keeps the procedural props everywhere. All or nothing, so nothing mixes
// (a merged bucket may hold parts of two areas, so the areas switch together).
//
//   modelOf(type, params, area) -> 'area/name' | null           (which entities a model replaces: where, at its size)
//   loadModels() -> Promise<Map | null>                          (once per page)
//   modelsReady() -> Map | null
//   holdModels(), modelsHeld()                                   (the film mode: late models never come in mid-shot)
//   createModelSwap(r, { group, items, hoses, editor, onApply, world }) -> { setMode(mode), ready(map), mode, active }
//   dressNozzle(mesh, fuel)                                      (every nozzle mesh, wherever it is built: models/props.js)
import * as THREE from 'three';
import { LOJA } from './loja/index.js';
import { PATIO } from './patio/index.js';
import { VEICULOS } from './veiculos/index.js';
import { CASA } from './casa/index.js';
// (the glTF loader comes with the first model asked for: whoever plays in 1998 never downloads it)

/** The areas, each { dir (assets/<dir>/), models (placed on entities), world (placed in the world's frame), parts (only read by
 *  the code, never placed), noShadow (nodes out of the shadow passes), modelOf(type, params, area), riders }. */
export const SETS = [LOJA, PATIO, VEICULOS, CASA];
const keyOf = (set, name) => `${set.dir}/${name}`;
export const MODEL_FILES = SETS.flatMap((s) => [...s.models, ...s.world, ...(s.parts ?? [])].map((n) => keyOf(s, n)));

/** The model that draws an entity in the new picture ('area/name'), or null. */
export function modelOf(type, p = {}, area) {
  for (const s of SETS) { const m = s.modelOf(type, p, area); if (m) return keyOf(s, m); }
  return null;
}

let loading = null, done = null;
const parts = new Map();

/** One file: its meshes as { node, geo, map }. The texture is read as it is (no colour management, like the game's own). */
async function one(key) {
  const url = new URL(`../../assets/${key}.glb`, import.meta.url).href;
  const { GLTFLoader } = await import('../../vendor/three/GLTFLoader.js');
  const g = await new GLTFLoader().loadAsync(url);
  g.scene.updateMatrixWorld(true);
  const out = [];
  g.scene.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) geo.deleteAttribute(k);
    const col = geo.attributes.color;
    if (col) { // the engine's shader takes a vec3 colour: drop the alpha and read it as floats
      const c3 = new Float32Array(col.count * 3);
      for (let i = 0; i < col.count; i++) { c3[i * 3] = col.getX(i); c3[i * 3 + 1] = col.getY(i); c3[i * 3 + 2] = col.getZ(i); }
      geo.setAttribute('color', new THREE.BufferAttribute(c3, 3));
    }
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const map = o.material?.map ?? null;
    if (map) {
      map.colorSpace = THREE.NoColorSpace; map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter;
      map.anisotropy = 4; map.needsUpdate = true;
    }
    out.push({ node: o.name, geo, map, colors: Boolean(col) });
  });
  if (!out.length) throw new Error('no mesh');
  parts.set(key, out);
}

/** Loads every model once; resolves to the map when all arrived, null when one did not (the procedural props stay). */
export function loadModels() {
  return (loading ??= Promise.all(MODEL_FILES.map((k) => one(k).then(() => true, (e) => { console.info(`modelos: ${k} não carregou (${e?.message ?? e}); o posto fica com os modelos de antes`); return false; })))
    .then((ok) => (done = ok.every(Boolean) ? parts : null)));
}
/** The models when they are all in (null before, or when one failed). */
export const modelsReady = () => done;
let held = false;
/** The film mode, when the models did not come in time: the stage stays with the procedural props, even if they arrive later. */
export const holdModels = () => { held = true; };
export const modelsHeld = () => held;

// ---- the nozzles: every nozzle mesh is registered when it is built; while a swap is on, it wears the model's shape and paint
const dressed = new Set();       // WeakRef of { mesh, fuel }
let nozzleLook = null;           // fuel -> { geo, mat } while the new picture's models are on
function wear(e) {
  const m = e.mesh, look = nozzleLook?.[e.fuel];
  if (look) {
    if (!e.legacy) e.legacy = { geo: m.geometry, mat: m.material };
    m.geometry = look.geo; m.material = look.mat;
  } else if (e.legacy) { m.geometry = e.legacy.geo; m.material = e.legacy.mat; e.legacy = null; }
}
/** A nozzle mesh (models/props.js): it takes the model's shape while the models are on, and gives it back in the 1998 mode. */
export function dressNozzle(mesh, fuel) {
  const e = { mesh, fuel };
  dressed.add(new WeakRef(e)); Object.defineProperty(mesh, 'nozzleDress', { value: e, configurable: true });   // (the mesh keeps its entry alive; a nozzle thrown away goes with it)
  if (dressed.size > 96) for (const w of dressed) if (!w.deref()) dressed.delete(w);
  if (nozzleLook) wear(e);
}
function dressAll(look) {
  nozzleLook = look;
  for (const w of dressed) { const e = w.deref(); if (e) wear(e); else dressed.delete(w); }
}

/**
 * The swap of one posto. items: [{ id, model: 'area/name', entity: { pos, rot, scale }, ph, tint? }] (the entities a model replaces)
 * plus the world models; hoses: the pumps' hoses ({ setFine(bool) }). In the editor mode nothing is swapped (each entity is its own
 * group there, rebuilt as the person edits). `tint` (the house): the grey its material is multiplied by, a number or node -> number.
 * `onApply(on)`: after every change (the house puts back what its own picture moves). `world: false` (the house): only the items,
 * neither the posto's world models nor its nozzles (those stay the posto's swap's).
 */
export function createModelSwap(r, { group, items = [], hoses = [], editor = false, onApply = null, world = true } = {}) {
  const modern = new THREE.Group(); modern.name = 'modelos-novos'; modern.visible = false; group.add(modern);
  const riders = [];
  let mode = '1998', map = null, nozzles = null;
  const mats = new Map();
  const matOf = (key, p, tint = 1) => {
    const k = key + '/' + p.node + (tint === 1 ? '' : '@' + tint);
    if (!mats.has(k)) mats.set(k, r.mat(tint === 1 ? '#ffffff' : new THREE.Color(tint, tint, tint), { map: p.map, vertexColors: p.colors }));
    return mats.get(k);
  };
  const tintOf = (it, node) => (typeof it.tint === 'function' ? it.tint(node) : it.tint ?? 1);
  const setOf = (key) => SETS.find((s) => key.startsWith(s.dir + '/'));
  function build(m) {
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
    if (world) for (const set of SETS) for (const name of set.world) {
      const key = keyOf(set, name);
      for (const p of m.get(key)) {
        const mesh = new THREE.Mesh(p.geo, matOf(key, p)); mesh.name = name + (p.node && p.node !== name ? '/' + p.node : ''); mesh.userData.entityId = name; mesh.userData.storeModel = true;
        if (set.noShadow?.has(p.node) || set.noShadow?.has(name)) mesh.userData.noShadow = true;
        modern.add(mesh);
      }
    }
    for (const it of items) {
      const ps = m.get(it.model), set = setOf(it.model); if (!ps || !set) continue;
      const en = it.entity, rot = en.rot ?? [0, 0, 0];
      mtx.compose(v.set(...(en.pos ?? [0, 0, 0])), q.setFromEuler(e.set(rot[0] ?? 0, rot[1] ?? 0, rot[2] ?? 0)), s.set(...(en.scale ?? [1, 1, 1])));
      for (const p of ps) {
        const ride = set.riders?.[p.node];
        if (ride) {   // a node on a part the game moves: one mesh on each group it rides (a pump has a valve on each face)
          for (const rd of ride(it.ph) ?? []) {
            const mesh = new THREE.Mesh(p.geo, matOf(it.model, p, tintOf(it, p.node))); mesh.name = it.model + '/' + p.node; mesh.userData.entityId = it.id; mesh.userData.storeModel = true;
            mesh.visible = false; rd.parent.add(mesh); riders.push({ mesh, hide: rd.hide });
          }
          continue;
        }
        const mesh = new THREE.Mesh(p.geo, matOf(it.model, p, tintOf(it, p.node))); mesh.name = it.model; mesh.userData.entityId = it.id; mesh.userData.storeModel = true;
        if (set.noShadow?.has(p.node)) mesh.userData.noShadow = true;
        mesh.matrixAutoUpdate = false; mesh.matrix.copy(mtx); modern.add(mesh);
      }
    }
    // the nozzles' looks: one node per fuel ('bico-comum'...), in the frame of the nozzle mesh
    const nz = world ? m.get('patio/bico') : null;
    if (nz) { nozzles = {}; for (const p of nz) nozzles[p.node.replace(/^bico-/, '')] = { geo: p.geo, mat: matOf('patio/bico', p) }; }
  }
  function apply() {
    const on = mode === 'novo' && Boolean(map);
    group.traverse((o) => { if (o.userData.swap === 'full') o.visible = !on; else if (o.userData.swap === 'rest') o.visible = on; });
    modern.visible = on;
    for (const rd of riders) { rd.mesh.visible = on; for (const h of rd.hide) h.visible = !on; }
    for (const h of hoses) h.setFine?.(on);
    if (world) dressAll(on ? nozzles : null);
    api.active = on;
    onApply?.(on);
  }
  const api = {
    active: false,
    get mode() { return mode; },
    /** '1998' or 'novo': which props draw the posto. */
    setMode(m) { mode = m === 'novo' ? 'novo' : '1998'; apply(); return mode; },
    /** The loaded models (modelsReady()); the swap builds its meshes once and applies the mode. */
    ready(m) { if (!m || map || editor) return; map = m; build(m); apply(); },
  };
  return api;
}
