// Valdir's car as it was new (the liminal expansion, part 6): the clean variant of the car styles, for the new picture only.
// Where it is seen: in the promotion of 1998 (the liminal space A, bay 12: scenes/liminar/era1998.js) and in the last row of ending 5
// by the S6 way (cutscenes/final5.js, `variant.farol`: the old coin paid the 1998 drawer, and the car of the last row is the new one,
// headlamps lit before the cut).
//
// The files are assets/liminar-farol/<style>-limpo.glb (baked by tools/liminar-farol/models.py on tools/models/bake.py): the very
// shapes of the vehicles' models (assets/veiculos/), the same nodes in the same frame, without the moss, the dust and the chipped
// edges; the lamps' lenses are nodes of their own ('farol-esq', 'farol-dir', 'lanterna-esq', 'lanterna-dir') with an emissive
// material switched with the headlamps.
//
// It goes on a car the game already built (models/car.js), over the model that car wears in the new picture (models/veiculos/wear.js):
// the clean meshes ride the same groups (the chassis on its spring, the wheels, the door's hinge, the flap and the cap), the car's
// own model is hidden while the clean one shows, and given back after. The routes, the anchors, the colliders, the lamps' glow planes,
// the beams and the driver stay the game's. The flat tyre of the abandoned car is pumped up while the clean car shows (it turns with
// the other front wheel), and goes flat again after. The 1998 mode never sees any of this: the car stays as car.js drew it.
// Until the file is in, or if it fails, the car keeps the model it had: the game never waits for it (the film mode loads it in
// `setup`, or holds it out for the whole film, so the frames stay a function of time).
//
//   loadCleanCars(files = CLEAN_FILES) -> Promise<Map | null>   (each file once per page; null if one failed or the film mode held it out)
//   cleanCarsReady() -> Map | null  (the files in so far) ·  holdCleanCars()
//   (the game fetches only the style of the car it dresses; the film mode fetches the three in `setup`, before the first frame)
//   wearClean(r, car, { faded }) -> { set(on), setLights(on), update(), load(), sync(), get shown, dispose() }
//     faded: the car was built abandoned (its colour faded by car.js): the clean car takes the colour back.
// (models/swap.js and three are reached only when a file is fetched: the node tests import this module without an import map.)

export const CLEAN_DIR = 'liminar-farol';
export const CLEAN_STYLES = ['sedan', 'hatch', 'perua'];
export const CLEAN_FILES = CLEAN_STYLES.map((s) => `${CLEAN_DIR}/${s}-limpo`);
const LENSES = { 'farol-esq': 'farol', 'farol-dir': 'farol', 'lanterna-esq': 'lanterna', 'lanterna-dir': 'lanterna' };
const PAINTED = new Set(['carroceria', 'porta', 'tampa']);
const GLASS = new Set(['vidro', 'porta-vidro']);
const EDITOR = typeof location !== 'undefined' && new URLSearchParams(location.search).has('editor');
const WAXED = 1.55;
const FADE_TO = [0x8a / 255, 0x82 / 255, 0x6e / 255], FADE_K = 0.45;    // (car.js: an abandoned car's colour, 45 % toward #8a826e)

const files = new Map();      // key -> Promise<parts | null>
let done = null, held = false;

async function one(key) {
  const THREE = await import('three');
  const { GLTFLoader } = await import('../../../vendor/three/GLTFLoader.js');
  const g = await new GLTFLoader().loadAsync(new URL(`../../../assets/${key}.glb`, import.meta.url).href);
  g.scene.updateMatrixWorld(true);
  const out = [];
  g.scene.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const map = o.material?.map ?? null;
    if (map) {
      map.colorSpace = THREE.NoColorSpace; map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter;
      map.anisotropy = 4; map.needsUpdate = true;
    }
    out.push({ node: o.name, geo, map });
  });
  if (!out.length) throw new Error('no mesh');
  return out;
}

/** Fetches clean cars (each file once); resolves to the map of the files in when all asked for came, null when one failed or was held out. */
export function loadCleanCars(keys = CLEAN_FILES) {
  const want = keys.map((key) => {
    if (!files.has(key)) {
      if (held) return Promise.resolve(null);
      files.set(key, one(key).then(
        (parts) => { if (held) return null; (done ??= new Map()).set(key, parts); return parts; },
        (e) => { console.info(`modelos: ${key} não carregou (${e?.message ?? e}); o carro fica com o modelo de antes`); return null; },
      ));
    }
    return files.get(key);
  });
  return Promise.all(want).then((list) => (list.every(Boolean) ? done : null));
}
export const cleanCarsReady = () => done;
/** The film mode: whatever did not come in by now never comes in mid-shot. */
export const holdCleanCars = () => { held = true; };

const hex2 = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');

/** Puts the clean variant on a car of models/car.js (see above). A car with no model in the new picture (the truck), or a render
 *  without the new picture, gets a handle that does nothing. */
export function wearClean(r, car, { faded = false } = {}) {
  const rig = car?.root?.vehicleRig ?? null;
  const key = `${CLEAN_DIR}/${car?.style}-limpo`;
  const ok = Boolean(rig) && CLEAN_FILES.includes(key) && typeof r?.setMode === 'function' && !EDITOR;
  const noop = { set() {}, setLights() {}, update() {}, sync() { return false; }, load() { return Promise.resolve(null); }, get shown() { return false; }, dispose() {} };
  if (!ok) return noop;
  const T = r.THREE;
  let active = false, made = null, shown = false, lit = false;
  const mats = [];
  // the flat tyre (car.js: the front wheel on -x, its steering group lowered and squashed) and the other front wheel it turns with
  const steers = rig.wheels.map((w) => w.group.parent);
  const flat = steers.find((s) => s && s.scale.y < 0.99) ?? null;
  const flatHome = flat && { y: flat.position.y, s: flat.scale.clone() };
  const front = flat && steers.find((s) => s !== flat && Math.abs(s.position.z - flat.position.z) < 0.01);
  const flatSpin = flat?.children[0] ?? null, frontSpin = front?.children[0] ?? null;

  function colour() {
    const c = new T.Color(rig.paint);
    if (faded) {
      const v = [c.r, c.g, c.b].map((x, i) => (x - FADE_TO[i] * FADE_K) / (1 - FADE_K));
      c.setRGB(...v.map((x) => Math.max(0, Math.min(1, x))));
    }
    c.lerp(new T.Color('#d6d2c8'), 0.14);          // (the same lightening as every car of the new picture: wear.js)
    c.multiplyScalar(Math.pow(rig.tint ?? 1, 0.75));   // (the waxed paint gives back more of the area's dim light than a dusty one)
    if (faded) c.multiplyScalar(WAXED);                // (the car of the last row of ending 5 stands in the dark of the lot: the wax has to read there next to the dull paint it replaces)
    return '#' + hex2(c.r) + hex2(c.g) + hex2(c.b);
  }
  function build(parts) {
    const map = parts[0]?.map ?? null, t = rig.tint ?? 1, grey = '#' + hex2(t).repeat(3);
    const mk = (color, o = {}) => { const m = r.mat(color, { map, ...o }); mats.push(m); return m; };
    const paint = mk(colour()), glass = rig.dark ? mk('#2c2e32') : mk(grey), rest = mk(grey);
    const on = { farol: mk('#fff4c8', { emissive: 1 }), lanterna: mk('#ffb4a0', { emissive: 1 }) };
    const out = [];
    const put = (p, parent, setup) => {
      const lamp = LENSES[p.node];
      const m = new T.Mesh(p.geo, PAINTED.has(p.node) ? paint : GLASS.has(p.node) ? glass : rest);
      m.name = `${key}/${p.node}`; m.userData.vehicleModel = true; m.userData.cleanCar = true; m.visible = false;
      if (lamp) m.userData.lamp = { off: rest, on: on[lamp] };
      setup?.(m); parent.add(m); out.push(m); return m;
    };
    for (const p of parts) {
      const n = p.node;
      if (n === 'roda') for (const w of rig.wheels) put(p, w.group, (m) => { if (w.right) m.rotation.y = Math.PI; });
      else if (n === 'porta' || n === 'porta-resto' || n === 'porta-vidro') { if (rig.door) put(p, rig.door.piv); }
      else if (n === 'tampa') { if (rig.flap) put(p, rig.flap, (m) => { if (rig.capRight) m.rotation.z = Math.PI; }); }
      else if (n === 'bocal') { if (rig.cap) put(p, rig.cap, (m) => { if (rig.capRight) m.rotation.z = Math.PI; }); }
      else put(p, rig.body);
    }
    return out;
  }
  function paintLamps() { for (const m of made ?? []) if (m.userData.lamp) m.material = lit ? m.userData.lamp.on : m.userData.lamp.off; }
  /** Shows the clean car when it is wanted, the car wears its model (the new picture, the vehicles' models in) and the file is in. */
  function sync() {
    const want = active && rig.on && r.mode === 'novo' && Boolean(done?.get(key));
    if (want && !made) { made = build(done.get(key)); paintLamps(); }
    if (want) for (const m of rig.made ?? []) m.visible = false;      // (wear.js shows its meshes again at a change of mode)
    if (want === shown) return shown;
    shown = want;
    for (const m of made ?? []) m.visible = want;
    if (!want) for (const m of rig.made ?? []) m.visible = rig.on;
    if (flat) {
      if (want) { flat.scale.set(1, 1, 1); flat.position.y = 0.3; } else { flat.scale.copy(flatHome.s); flat.position.y = flatHome.y; if (flatSpin) flatSpin.rotation.x = 0; flat.rotation.y = 0; }
    }
    return shown;
  }
  const offMode = typeof r.onMode === 'function' ? r.onMode(() => { if (active && r.mode === 'novo') load(); sync(); }) : null;
  function load() { return loadCleanCars([key]).then((m) => { sync(); return m; }); }
  return {
    /** The clean car on (when it can show) or off (the car's own model back). Does not fetch the file: `load()` does. */
    set(on) { active = Boolean(on); sync(); },
    /** The lenses lit or dark, with the game's headlamps (car.setLights). */
    setLights(on) { lit = Boolean(on); paintLamps(); },
    /** Each frame the car moves: keeps the clean car shown, the pumped-up tyre turning and steering with the other front wheel. */
    update() {
      sync();
      if (shown && flatSpin && frontSpin) { flatSpin.rotation.x = frontSpin.rotation.x; flat.rotation.y = front.rotation.y; }
    },
    /** Fetches the file (the new picture only), then shows the clean car if it is on. */
    load() { return r.mode === 'novo' ? load() : Promise.resolve(done); },
    sync,
    get shown() { return shown; },
    dispose() {
      active = false; sync(); offMode?.();
      for (const m of made ?? []) m.parent?.remove(m);
      for (const m of mats) m.dispose?.();
      made = null;
    },
  };
}
