// The customers of the new picture (stage 4, part 4): a modelled, skinned body under every customer of models/customer.js, painted
// for the job from the seed. Made in Blender by script (tools/clientes/bake.py): two base bodies (a man and a woman, adults of
// ordinary build, both at 1.75 m) made with the engine's body API (engine/v1/models/body.py, version 2), each one GLB with its
// skeleton, the API's parameters as shape keys (peso, musculo, idade, the proportions and the eleven of the face, each way, plus the
// mouth opening for speech), the eyes, the brows, the hairstyles and the hem flaps, plus the maps the paint is laid by (paint.js).
// A named type of the cast has its body in readable numbers (clientes.json `corpos`); an ordinary customer, numbers from its seed.
//
// The procedural figure stays the one that moves: every pose, the walk by distance, the seat in the car, the hand that pays and
// whatever a cutscene does to a joint go on turning the joints of models/human.js, exactly as before. The model rides them: its
// bones take the joints' rotations every frame, just before the scene's matrices are made (no mixer, no clip, so nothing can
// drift from the mechanics), and its pelvis follows the hips' height. The 1998 mode draws the procedural figure, pixel for pixel;
// the new picture draws the model and hides the procedural meshes (the same root, the same joints).
//
// What each customer owns: its clone of the base's scene (bones, skinned meshes sharing the base's geometry), its painted texture,
// its materials (the camera's ghosts write into them) and the few meshes fitted to its head and trunk (cap, glasses, hood, badge,
// bag, backpack); the hem flap of a coat, a jaleco, a jacket or a dress is one of the base's meshes (the cast builder's, made in the bake). The hand-held things (the banknote, the briefcase, the bottle, the helmet) are the
// procedural ones, carried over to the model's hands while the new picture is on. `dispose()` lets it all go.
//
// The files load in the background, all or nothing (`loadClientes`); a customer made before they are in stays procedural until it
// leaves the scene (a body that changes under the player's eyes would read as one more strange thing in a game where strange things
// are clues). The film mode holds them out when they do not come in time, as it does with the store's models.
//
//   loadClientes() -> Promise<data | null>      clientesReady() -> data | null      holdClientes(), clientesHeld()
//   preloadClientes(r)                          (the game: start loading in the new picture, and when the player turns it on)
//   dressCustomer(r, ctx) -> dress | null       (models/customer.js; null: stays procedural)
//     dress = { on, speak(t | null), sync(), dispose(), model, base }
import * as THREE from 'three';
import { decodeMaps, paintBody } from './paint.js';

const EDITOR = typeof location !== 'undefined' && new URLSearchParams(location.search).has('editor');
const FILES = ['clientes.json', 'corpo-m.glb', 'corpo-f.glb', 'mapas-m.png', 'mapas-f.png'];
const url = (f) => new URL(`../../../assets/clientes/${f}`, import.meta.url).href;
/** Random customers (a `roupa` the outfits do not name: 'civil') wear the colours of their seed in the new picture; the 1998 mode
 *  keeps the plain polo it always had. */
export const VARY_CIVIL = true;

let loading = null, done = null, held = false;

async function bitmapOf(f) {
  const res = await fetch(url(f));
  if (!res.ok) throw new Error(`${f}: ${res.status}`);
  return createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

function prepare(g, bitmap, info) {
  const scene = g.scene;
  scene.updateMatrixWorld(true);
  const bones = {}, rest = {};
  scene.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  const q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  for (const [n, b] of Object.entries(bones)) {
    b.matrixWorld.decompose(p, q, s);
    const pp = new THREE.Vector3(), pq = new THREE.Quaternion(), ps = new THREE.Vector3();
    b.parent.matrixWorld.decompose(pp, pq, ps);
    rest[n] = { wq: q.clone(), wp: p.clone(), pq: pq.clone(), pqi: pq.clone().invert(), ps: ps.x, lp: b.position.clone(), lq: b.quaternion.clone() };
  }
  // the bodies are made in the T pose (as the cast builder's are); the procedural figure's neutral has the arms hanging: the rest the
  // joints are read against is the T pose with each arm let down 90 degrees about the front axis through its shoulder
  for (const [sd, sg] of [['l', 1], ['r', -1]]) {
    const down = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -sg * Math.PI / 2), sh = rest['upperarm_' + sd].wp.clone();
    let parentQ = null;
    for (const n of ['upperarm_', 'lowerarm_', 'hand_'].map((x) => x + sd)) {
      const R = rest[n];
      R.wq.premultiply(down);
      R.wp.sub(sh).applyQuaternion(down).add(sh);
      if (parentQ) { R.pq.copy(parentQ); R.pqi.copy(parentQ).invert(); }
      parentQ = R.wq;
    }
  }
  const tex = {};
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const map = o.material?.map;
    if (map) { map.colorSpace = THREE.NoColorSpace; map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.anisotropy = 4; map.needsUpdate = true; }
    if (o.name === 'olhos') tex.eyes = map;
    else if (o.name.startsWith('cabelo_')) tex[o.name] = map;
  });
  const maps = decodeMaps(bitmap);
  bitmap.close?.();
  return { scene, bones, rest, tex, maps, info };
}

async function loadAll() {
  const [{ GLTFLoader }, SU] = await Promise.all([import('../../../vendor/three/GLTFLoader.js'), import('../../../vendor/three/SkeletonUtils.js')]);
  const res = await fetch(url('clientes.json'));
  if (!res.ok) throw new Error(`clientes.json: ${res.status}`);
  const info = await res.json();
  const loader = new GLTFLoader();
  const bases = {};
  await Promise.all(['m', 'f'].map(async (t) => {
    const [g, bmp] = await Promise.all([loader.loadAsync(url(`corpo-${t}.glb`)), bitmapOf(`mapas-${t}.png`)]);
    bases[t] = prepare(g, bmp, info.bases[t]);
  }));
  return { info, bases, clone: SU.clone };
}

/** Loads the customers' files once; resolves to them when all arrived, null when one did not (every customer stays procedural). */
export function loadClientes() {
  return (loading ??= loadAll().then((d) => (done = d), (e) => { console.info(`clientes: os modelos não carregaram (${e?.message ?? e}); os clientes ficam como eram (${FILES.join(', ')})`); return null; }));
}
export const clientesReady = () => done;
/** The film mode, when the models did not come in time: every customer stays procedural, even if they arrive later. */
export const holdClientes = () => { held = true; };
export const clientesHeld = () => held;

const hooked = new WeakSet();
/** The game's render: start loading in the new picture, and as soon as the player turns it on (never in the 1998 mode or the editor). */
export function preloadClientes(r) {
  if (EDITOR || typeof r?.setMode !== 'function') return;
  if (r.mode === 'novo') loadClientes();
  if (!hooked.has(r) && r.onMode) { hooked.add(r); r.onMode((m) => { if (m === 'novo' && !held) loadClientes(); }); }
}

// ---- the skinning of the engine's materials: the look's vertex shader with three's skinning and morph chunks around the position
const SKIN_KEY = 'clientes-skin-v1';
function skinned(m) {
  if (m.userData.clientesSkin) return m;
  m.userData.clientesSkin = true;
  m.onBeforeCompile = (sh) => {
    let v = sh.vertexShader;
    if (!v.includes('vec4 world = model * vec4(position, 1.0);')) return;
    v = v.replace('void main() {', '#include <skinning_pars_vertex>\n#include <morphtarget_pars_vertex>\nvoid main() {\n  vec3 objectNormal = vec3(normal);\n  vec3 transformed = vec3(position);\n  #include <morphinstance_vertex>\n  #include <morphnormal_vertex>\n  #include <skinbase_vertex>\n  #include <skinnormal_vertex>\n  #include <morphtarget_vertex>\n  #include <skinning_vertex>');
    v = v.replace('vec4 world = model * vec4(position, 1.0);', 'vec4 world = model * vec4(transformed, 1.0);');
    v = v.replace('vNormal = mat3(model) * normal;', 'vNormal = mat3(model) * objectNormal;');
    sh.vertexShader = v;
  };
  m.customProgramCacheKey = () => SKIN_KEY;
  m.needsUpdate = true;
  return m;
}

// ---- small helpers
const rgb = (c) => new THREE.Color(c[0] / 255, c[1] / 255, c[2] / 255);
const hexRgb = (h) => { const n = parseInt(String(h).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mixRgb = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const hashOf = (s, k) => { let h = Math.imul((s | 0) ^ (k * 0x9e3779b1), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

/** The trunk's girth at height y (model frame): { half, front, back } (back as a distance behind), with the shape keys mixed in. */
function girthOf(info, w) {
  const G = info.girth;
  const at = (rows, y) => {
    if (y <= rows[0][0]) return rows[0];
    for (let i = 0; i < rows.length - 1; i++) {
      const a = rows[i], b = rows[i + 1];
      if (y <= b[0]) { const t = (y - a[0]) / (b[0] - a[0]); return a.map((v, k) => v + (b[k] - v) * t); }
    }
    return rows[rows.length - 1];
  };
  return (y) => {
    const b = at(G.base, y), out = [b[1], b[2], b[3]];
    for (const k of Object.keys(G)) {
      if (k === 'base' || !w[k]) continue;
      const r = at(G[k], y);
      for (let i = 0; i < 3; i++) out[i] += (r[i + 1] - b[i + 1]) * w[k];
    }
    return { half: out[0], front: out[1], back: out[2] };
  };
}

const KEEP = ['root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r'];
// which joint of models/human.js turns each bone (the trunk is rigid from the waist up, as the procedural figure's is)
const JOINT_OF = {
  pelvis: 'hips', spine_01: 'spine', spine_02: 'spine', spine_03: 'spine', clavicle_l: 'spine', clavicle_r: 'spine', neck_01: 'neck', Head: 'head',
  upperarm_l: 'shoulderL', lowerarm_l: 'elbowL', hand_l: 'wristL', upperarm_r: 'shoulderR', lowerarm_r: 'elbowR', hand_r: 'wristR',
  thigh_l: 'hipL', calf_l: 'kneeL', foot_l: 'ankleL', ball_l: 'ankleL', thigh_r: 'hipR', calf_r: 'kneeR', foot_r: 'ankleR', ball_r: 'ankleR',
};
const PARENT_J = { hips: null, spine: 'hips', neck: 'spine', head: 'neck', shoulderL: 'spine', elbowL: 'shoulderL', wristL: 'elbowL', shoulderR: 'spine', elbowR: 'shoulderR', wristR: 'elbowR', hipL: 'hips', kneeL: 'hipL', ankleL: 'kneeL', hipR: 'hips', kneeR: 'hipR', ankleR: 'kneeR' };
const J_ORDER = Object.keys(PARENT_J);
const HAND_ACC = new Set(['pasta', 'garrafa', 'capacete-mao']);
// the arms' lift off the body, degrees (round 2: tools/clientes/check.mjs measures the arms against the trunk and the flap in every pose)
const ABDUCT = 12, ABDUCT_FLAP = 2, ABDUCT_BUILD = 4;
const HEAD_HIDES_HAIR = new Set(['bone', 'bone-visor', 'capuz']);

const FACE = ['maxilar', 'queixo', 'macas', 'nariz_largura', 'nariz_comprimento', 'olhos_distancia', 'olhos_tamanho', 'testa', 'boca_largura', 'labios', 'orelhas'];
/** A customer's body in the API's numbers (engine/v1/models/body.py: idade in years, the rest -1..1): the type's row as it is, or from
 *  the seed (the build the procedural look already gives, heavy / lean / mid, and the age it reads as), never past the API's range. */
export function bodyNumbers(row, L, seed, accs = []) {
  const h = (k) => hashOf(seed, 40 + k), tri = (k) => h(k) + h(k + 50) - 1;
  let n;
  if (row) n = { ...row };
  else {
    const peso = L.build === 'heavy' ? 0.45 + 0.5 * h(1) : L.build === 'lean' ? -0.85 + 0.5 * h(1) : 0.45 * tri(1);
    const grey = Math.max(...L.hair) - Math.min(...L.hair) < 20 && L.hair[0] > 100;
    n = {
      sexo: L.female ? 'feminino' : 'masculino', idade: Math.round(Math.max(grey ? 60 : 22, 22 + (L.age ?? 0.3) * 48)), peso,
      musculo: 0.6 * tri(2), ombros: 0.6 * tri(3), quadril: 0.6 * tri(4) + (L.female ? 0.15 : 0), busto: L.female ? -0.6 + 0.4 * tri(5) : 0.4 * tri(5),
      barriga: Math.max(0, peso) * 0.8 + 0.2 * h(6),
    };
    FACE.forEach((c, i) => { n[c] = +(0.85 * tri(10 + i)).toFixed(2); });
  }
  // a bare or shaven scalp shows where the forehead's key ends: little of it there (the hairstyles and caps hide the rest)
  if ((L.style === 'bald' || L.style === 'buzz') && !accs.some((a) => HEAD_HIDES_HAIR.has(a)) && n.testa) n.testa = Math.max(-0.2, Math.min(0.2, n.testa));
  for (const k of Object.keys(n)) if (typeof n[k] === 'number' && k !== 'idade') n[k] = Math.max(-1, Math.min(1, n[k]));
  return n;
}

// the shoes of the new picture (the procedural palette's dark red read as a fault on most of them): by the type, else by the seed
const SHOE_OF = { caminhoneiro: [70, 50, 34], enfermeira: [214, 214, 206], 'terno-gasto': [26, 24, 24], 'festa-ele': [22, 20, 22], 'festa-ela': [40, 22, 30],
  morador: [70, 64, 56], 'frentista-antigo': [58, 40, 26], 'jaqueta-escura': [20, 20, 22], entregador: [52, 52, 58], 'taxista-dona': [60, 44, 36] };
const SHOES = [[28, 26, 28], [52, 38, 28], [74, 54, 38], [88, 88, 92], [196, 192, 182], [40, 44, 58], [96, 76, 56]];
function shoeOf(roupa, seed) { return SHOE_OF[roupa] ?? SHOES[Math.floor(hashOf(seed, 31) * SHOES.length)]; }

/** The flap's texture (64 px): its uv layout is the cast builder's (build_flap, in Blender's v: the outside from 0.62 at the top to 0.03
 *  at the hem, round from the front's left edge to its right; the lining 0.66 to 0.97; glTF turns v over, so here the hem is at the
 *  bottom row and the lining at the top). The cloth's colour with soft folds, a deeper hem,
 *  the fronts' facing, the lining darker; the dress keeps the procedural dress's dots. */
function flapTexture(O, T, L, seed, owned) {
  const c1 = hexRgb(O.sleeveColor ?? T?.c1 ?? '#606060'), c2 = T?.c2 ? hexRgb(T.c2) : c1;
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d'), img = g.createImageData(64, 64), d = img.data;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const v = (y + 0.5) / 64, u = (x + 0.5) / 64, o = (y * 64 + x) * 4;
    let c = c1, k = 1;
    if (v < 0.36) k = 0.42;                                                     // the lining
    else {
      k = 0.9 + 0.08 * Math.cos(u * Math.PI * 2 * 7 + Math.sin(u * 23) * 0.6);    // folds
      if (v > 0.925) k *= 0.74;                                                 // the hem
      if (u < 0.035 || u > 0.965) k *= 0.8;                                     // the fronts' facing
      if (T?.kind === 'vestido' && hashOf(seed + x * 64 + y, 77) < 0.1) c = mixRgb(c1, c2, 0.8);
    }
    const n = 1 + (hashOf(seed * 131 + o, 5) - 0.5) * 0.05;
    d[o] = c[0] * k * n; d[o + 1] = c[1] * k * n; d[o + 2] = c[2] * k * n; d[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.flipY = false; tex.colorSpace = THREE.NoColorSpace; tex.magFilter = THREE.LinearFilter;
  owned.tex.push(tex);
  return tex;
}

/** The hairstyle mesh of a look (null: bald). */
function hairOf(L, accs, base) {
  const f = L.female;
  if (accs.some((a) => HEAD_HIDES_HAIR.has(a))) return L.style === 'bald' ? null : f ? 'raspado_f' : 'raspado';
  if (f && accs.includes('coque')) return 'curto';            // (with a bun at the back: the base's two-bun style reads as a costume)
  switch (L.style) {
    case 'bald': return null;
    case 'buzz': return f ? 'raspado_f' : 'raspado';
    case 'long': return 'longo';
    default: return base.info.hairs.includes('curto') ? 'curto' : null;
  }
}

/**
 * Dresses one customer with the model, or returns null (the files are not in, the film held them out, the editor, a render without
 * the two modes). ctx = { fig, body, J, L, O, spec, roupa, accs, seed, hipsY0, castsShadow, shadow, torsoCanvas, repaintTorso(c1),
 *   keep: [meshes carried to the model's hands, with the joint they hang from],
 *   and, optionally, numbers (the body API's numbers instead of the outfit's row), hair (a hairstyle's name, or null), beard ('none' | 'stubble' | 'full'), neck ({ drop, r }: the collar's opening, paint.js), shirt (the shirt's marks, paint.js), abduct (the arms' lift, degrees) }
 */
export function dressCustomer(r, ctx) {
  const data = done;
  if (!data || held || EDITOR || typeof r.setMode !== 'function') return null;
  const { fig, body, J, L, O, spec, seed } = ctx;
  const B = data.bases[L.female ? 'f' : 'm'], info = B.info;
  const owned = { tex: [], mats: [], geos: [] };
  const mat = (color, opts) => { const m = r.mat(color, opts); owned.mats.push(m); return m; };

  // ---- the clone and its place: under the figure (its turn, its scale), at the procedural body's scale
  const inst = data.clone(B.scene);
  const model = new THREE.Group(); model.name = 'cliente-modelo'; model.scale.setScalar(L.scale);
  model.add(inst); fig.add(model);
  const bones = {}; inst.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  const meshes = []; inst.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });

  // ---- the body: the API's readable numbers (assets/clientes/clientes.json `corpos`, by the outfit that names a type of the cast) or,
  // for the ordinary customers, numbers from the seed in the same ranges; each key of the base takes its share of them
  const numbers = bodyNumbers(ctx.numbers ?? data.info.corpos?.[ctx.roupa], L, seed, ctx.accs);
  const w = {};
  for (const [k, ki] of Object.entries(info.keyInfo ?? {})) {
    const v = numbers[ki.param];
    w[k] = v == null ? 0 : clamp01((v - ki.from) / (ki.to - ki.from));
  }
  const girth = girthOf(info, w);

  // ---- the paint
  const varied = VARY_CIVIL && ctx.roupa === 'civil-random' && ctx.base;
  const shirt = varied ? hexRgb(ctx.base.shirt) : L.shirt, pantsC = varied ? hexRgb(ctx.base.pants) : L.pants;
  const T = O.torso;
  let torsoCanvas = ctx.torsoCanvas;
  if (varied && ctx.repaintTorso) torsoCanvas = ctx.repaintTorso('#' + shirt.map((x) => Math.round(x).toString(16).padStart(2, '0')).join(''));
  let td = null;
  if (torsoCanvas) { const g = torsoCanvas.getContext('2d', { willReadFrequently: true }); td = g.getImageData(0, 0, 64, 64).data; }
  // the hem flap of the outfit (the cast builder's, made in the bake): the coat's, the jaleco's, the jacket's, the dress's
  const flapName = { jaleco: 'aba_jaleco', sobretudo: 'aba_sobretudo', vestido: 'aba_vestido', jacket: 'aba_jaqueta' }[O.hem] ?? null;
  // (an untucked shirt is painted down over the hips; under a flap the trousers and the shirt are what the coat's opening shows)
  const lowHem = ['bebado', 'belt-solto'].includes(O.hem);
  const sleeveCol = O.sleeves === 'long' ? hexRgb(O.sleeveColor ?? T?.c1 ?? '#808080') : varied ? shirt : T?.c1 ? hexRgb(T.c1) : shirt;
  const sleeve = O.sleeves === 'long' ? { color: sleeveCol, to: 0.925, cuff: true } : T?.kind === 'vestido' ? { color: sleeveCol, to: 1.3 } : { color: sleeveCol, to: O.sleeves === 'short' ? 1.25 : 1.23 };
  const hair = ctx.hair !== undefined ? ctx.hair : hairOf(L, ctx.accs, B);
  const beard = ctx.beard ?? (L.female ? 'none' : L.beard);
  const scalp = L.style === 'bald' ? 'skin' : L.style === 'buzz' ? 'half' : 'hair';
  const size = r.tier === 'leve' ? 256 : 512;
  const P = {
    seed, skin: L.skin, hair: L.hair, scalp, beard,
    torso: td ? { data: td, top: 1.465, bottom: lowHem ? 0.9 : 1.0,
      // the blouse under a cardigan: the same colours as a fine regular print (the 64 px canvas's dots, spread over a whole chest, read as stains)
      // (round 2: a blouse of the cardigan's light beige read as skin, or lace, in the opening; a muted print of its colours, up to the neck)
      print: T?.kind === 'cardigan' ? { half: 7 / 64, from: 1.47, ground: mixRgb(mixRgb(hexRgb(T.c2), hexRgb(T.c1), 0.5), [0, 0, 0], 0.2), dot: mixRgb(hexRgb(T.c3), hexRgb(T.c1), 0.35) } : null } : null,
    sleeve, pants: L.skirt ? null : pantsC, pelvis: L.skirt ? (T?.c1 ? hexRgb(T.c1) : pantsC) : pantsC,
    face: { mouth: info.landmarks.mouth[1], nose: info.landmarks.nose[1] },
    belt: O.hem === 'belt' ? [36, 28, 20] : O.hem === 'belt-solto' ? [58, 50, 40] : null, shoe: shoeOf(ctx.roupa, seed), lift: 1.08,
    legs: info.legs ?? null, flapped: Boolean(flapName), neck: ctx.neck ?? null, shirt: ctx.shirt ?? null,
  };
  const img = paintBody(B.maps, P, { size });
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  cv.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.flipY = false; tex.colorSpace = THREE.NoColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 4;
  owned.tex.push(tex);

  // ---- the meshes: the body, the eyes, the brows, one hairstyle (the others leave the clone)
  const hairRgb = L.style === 'buzz' ? mixRgb(L.hair, L.skin, 0.25) : L.hair;
  const browRgb = L.style === 'bald' && L.beard === 'none' ? L.hair : L.hair.map((x) => x * 0.75);
  const live = [];
  const flapTex = flapName ? flapTexture(O, T, L, seed, owned) : null;
  for (const m of meshes) {
    const n = m.name;
    if (n.startsWith('aba_')) {
      if (n !== flapName) { m.parent.remove(m); continue; }
      m.material = skinned(mat('#ffffff', { map: flapTex }));
    } else if (n.startsWith('cabelo_')) {
      const id = n.slice(7);
      const keepIt = id === hair || (id === 'barba' && beard === 'full');
      if (!keepIt) { m.parent.remove(m); continue; }
      m.material = skinned(mat(rgb(id === 'barba' ? L.hair.map((x) => x * 0.9) : hairRgb), { map: B.tex[n] ?? null }));
    } else if (n === 'olhos') m.material = skinned(mat('#ffffff', { map: B.tex.eyes ?? null }));
    else if (n === 'sobrancelhas') m.material = skinned(mat(rgb(browRgb)));
    else {
      m.material = skinned(mat('#ffffff', { map: tex }));
      m.userData.boca = m.morphTargetDictionary?.boca;
    }
    // the body's numbers on every mesh that has the keys (the body, the eyes and brows for the face, the flap for the hips)
    const dict = m.morphTargetDictionary ?? {};
    for (const [k, v] of Object.entries(w)) if (dict[k] !== undefined) m.morphTargetInfluences[dict[k]] = v;
    // the box the camera culls with: the whole standing figure (a skinned mesh would otherwise measure its first pose once)
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.3);
    live.push(m);
  }
  const bodyMesh = live.find((m) => m.userData.boca !== undefined) ?? null;

  // ---- sockets: groups on the bones with the procedural joint's frame, at the bone's head
  const socket = (bn) => {
    const b = bones[bn], s = new THREE.Group(); s.name = 'encaixe:' + bn;
    s.quaternion.copy(B.rest[bn].wq).invert(); b.add(s);
    // (a bone of the clone may carry a scale from the export: the socket undoes it so its contents are in metres of the body)
    const sc = B.rest[bn].ps; if (Math.abs(sc - 1) > 1e-3) s.scale.setScalar(1 / sc);
    return s;
  };
  const at = (bn, x, y, z) => { const p = B.rest[bn].wp; return [x - p.x, y - p.y, z - p.z]; };
  const fitted = [];
  const put = (geo, m, parent, pos, rot) => { const o = new THREE.Mesh(geo, m); o.position.set(...pos); if (rot) o.rotation.set(...rot); parent.add(o); owned.geos.push(geo); fitted.push(o); return o; };
  const cloth = (hex, o = {}) => mat(new THREE.Color(hex), { map: 'cloth', ...o });
  const flat = (hex, o = {}) => mat(new THREE.Color(hex), o);

  // the head: cap, glasses, hood, the bun of a man (a woman's is a hairstyle)
  const HB = info.headBox, LM = info.landmarks;
  const head = socket('Head');
  const eye = LM.eye, eyeL = LM.eyeL ?? [0.034, eye[1], eye[2]], top = LM.headTop[1];
  const cz = (HB.front + HB.back) / 2, dz = (HB.front - HB.back) / 2;
  for (const a of ctx.accs) {
    if (a === 'bone' || a === 'bone-visor') {
      const col = spec.bone ?? O.bone ?? '#3d4a3a';
      const cy = HB.crownY - 0.024, ry = top - cy + 0.018;
      const dome = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5); dome.scale(HB.halfW + 0.02, ry, dz + 0.02);
      put(dome, cloth(col), head, at('Head', 0, cy, cz));
      put(new THREE.BoxGeometry((HB.halfW + 0.02) * 1.4, 0.008, 0.085), cloth(col), head, at('Head', 0, cy + 0.004, HB.front + 0.05), [0.2, 0, 0]);
    } else if (a === 'oculos' || a === 'oculos-escuros') {
      const dark = a === 'oculos-escuros', fr = flat(dark ? '#08080a' : '#3a2c20');
      const lz = eye[2] + 0.03, lw = Math.max(0.042, eyeL[0] * 1.35), lh = 0.03, tx = HB.temple + 0.006;
      for (const sx of [-1, 1]) {
        const cx = sx * eyeL[0];
        if (dark) put(new THREE.BoxGeometry(lw, lh * 0.9, 0.008), fr, head, at('Head', cx, eye[1], lz));
        else {
          put(new THREE.BoxGeometry(lw, 0.004, 0.006), fr, head, at('Head', cx, eye[1] + lh / 2, lz)); put(new THREE.BoxGeometry(lw, 0.004, 0.006), fr, head, at('Head', cx, eye[1] - lh / 2, lz));
          put(new THREE.BoxGeometry(0.004, lh, 0.006), fr, head, at('Head', cx - lw / 2, eye[1], lz)); put(new THREE.BoxGeometry(0.004, lh, 0.006), fr, head, at('Head', cx + lw / 2, eye[1], lz));
        }
        const len = lz - (cz - 0.01);
        put(new THREE.BoxGeometry(0.004, 0.004, len), fr, head, at('Head', sx * tx, eye[1] + 0.01, lz - len / 2));
        put(new THREE.BoxGeometry(Math.max(0.002, tx - (eyeL[0] + lw / 2)), 0.004, 0.006), fr, head, at('Head', sx * (tx + eyeL[0] + lw / 2) / 2, eye[1] + 0.01, lz));
      }
      put(new THREE.BoxGeometry(eyeL[0] * 2 - lw, 0.004, 0.006), fr, head, at('Head', 0, eye[1] + 0.008, lz));
    } else if (a === 'coque') {
      const hc = mixRgb(L.hair, [0, 0, 0], 0);
      put(new THREE.SphereGeometry(0.045, 8, 6), cloth('#' + hc.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')), head, at('Head', 0, HB.crownY + 0.02, HB.back - 0.03));
    } else if (a === 'capuz') {
      const hood = new THREE.SphereGeometry(1, 12, 8, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, Math.PI * 0.72);
      hood.scale(HB.halfW + 0.03, top - eye[1] + 0.035, dz + 0.03);
      put(hood, cloth(O.look.shirt, { side: THREE.DoubleSide }), head, at('Head', 0, eye[1] - 0.005, cz - 0.006));
    }
  }
  // the trunk: badge, shoulder bag, the delivery backpack
  const chest = socket('spine_01');
  for (const a of ctx.accs) {
    if (a === 'cracha') {
      const g = girth(1.27);
      put(new THREE.BoxGeometry(0.05, 0.065, 0.006), flat('#d6d6da'), chest, at('spine_01', 0.07, 1.27, g.front + 0.006));
      put(new THREE.BoxGeometry(0.05, 0.016, 0.007), flat('#3a6a8a'), chest, at('spine_01', 0.07, 1.292, g.front + 0.008));
    } else if (a === 'bolsa') {
      const g0 = girth(0.99), g1 = girth(1.19), x = g0.half + 0.04;
      put(new THREE.BoxGeometry(0.07, 0.15, 0.2), cloth('#5a3a2a'), chest, at('spine_01', x, 0.99, (g0.front - g0.back) / 2));
      put(new THREE.BoxGeometry(0.07, 0.03, 0.2), flat('#3a2418'), chest, at('spine_01', x, 1.07, (g0.front - g0.back) / 2));
      put(new THREE.BoxGeometry(0.022, 0.6, 0.006), flat('#3a2418'), chest, at('spine_01', 0.03, 1.19, g1.front + 0.008), [0, 0, 0.68]);
      put(new THREE.BoxGeometry(0.022, 0.6, 0.006), flat('#3a2418'), chest, at('spine_01', 0.03, 1.19, -g1.back - 0.008), [0, 0, -0.68]);
    } else if (a === 'mochila-entrega') {
      const g = girth(1.25);
      put(new THREE.BoxGeometry(0.34, 0.34, 0.26), cloth(spec.mochila ?? '#4a4a3c'), chest, at('spine_01', 0, 1.25, -g.back - 0.11));
    }
  }
  // the hands: the procedural hand-held things are carried over while the new picture is on
  const hands = { L: socket('hand_l'), R: socket('hand_r') };

  // ---- what each frame does
  const legacy = [];
  const keepSet = new Set(ctx.keep.map((k) => k.obj));
  body.traverse((o) => { if (o.isMesh && !keepSet.has(o) && ![...keepSet].some((k) => isUnder(o, k))) legacy.push(o); });
  const D = Object.fromEntries(J_ORDER.map((k) => [k, new THREE.Quaternion()]));
  const E = new THREE.Quaternion(), tq = new THREE.Quaternion(), dv = new THREE.Vector3();
  const order = KEEP.filter((n) => bones[n] && n !== 'root');
  let on = null, noShadow = null, mouth = 0;
  // the arms held a little off the body (round 2): the procedural pose lets them hang against the hips, where the model's fuller
  // trunk, the trousers and a coat's flap are; a few degrees out at the shoulder, only while the upper arm hangs (a raised or
  // reaching arm, the one that pays, is the procedural one), never in the 1998 picture (the procedural joints are not touched)
  const abd = (ctx.abduct ?? ABDUCT + (flapName ? ABDUCT_FLAP : 0) + ABDUCT_BUILD * Math.max(0, (w.peso_mais ?? 0) + 0.5 * ((w.barriga_mais ?? 0) + (w.quadril_mais ?? 0) + (w.musculo_mais ?? 0) + (w.ombros_mais ?? 0)))) * Math.PI / 180;
  const AZ = new THREE.Vector3(0, 0, 1), down = new THREE.Vector3(), aq = new THREE.Quaternion();
  function retarget() {
    for (const k of J_ORDER) {
      const p = PARENT_J[k];
      if (!p) { D[k].copy(J[k].quaternion); continue; }
      D[k].multiplyQuaternions(D[p], J[k].quaternion);
      if (k === 'shoulderL' || k === 'shoulderR') {
        down.set(0, -1, 0).applyQuaternion(J[k].quaternion);
        const hang = clamp01((-down.y - 0.55) / 0.3);
        if (hang > 0) D[k].copy(D[p]).multiply(aq.setFromAxisAngle(AZ, (k === 'shoulderL' ? 1 : -1) * abd * hang)).multiply(J[k].quaternion);
      }
    }
    for (const n of order) {
      const b = bones[n], R = B.rest[n], j = JOINT_OF[n];
      const pj = JOINT_OF[b.parent?.name];
      // E: how the bone's joint turned relative to the parent bone's joint; the bone's local turn = parent's rest^-1 · E · own rest (world)
      if (pj && pj !== j) E.copy(D[pj]).invert().multiply(D[j]);
      else if (!pj) E.copy(D[j]);
      else E.identity();
      tq.copy(R.pqi).multiply(E).multiply(R.wq);
      b.quaternion.copy(tq);
    }
    // the pelvis follows the hips' height (sitting, the walk's bob), in its parent's frame
    const pr = B.rest.pelvis;
    dv.set(J.hips.position.x, J.hips.position.y - ctx.hipsY0, J.hips.position.z).applyQuaternion(pr.pqi).divideScalar(pr.ps || 1);
    bones.pelvis.position.copy(pr.lp).add(dv);
  }
  function setOn(v) {
    on = v;
    model.visible = v;
    for (const o of legacy) o.visible = !v;
    for (const k of ctx.keep) { const to = v ? hands[k.side] : k.joint; if (k.obj.parent !== to) to.add(k.obj); }
  }
  const dress = {
    model, base: L.female ? 'f' : 'm', weights: w, body: numbers, flap: flapName, hair, paint: cv,
    // for whoever hangs its own pieces on the model (models/entity.js): the base's numbers, a socket on a bone (the procedural joint's
    // frame, at the bone's head; `at` turns a point of the base's frame into the socket's), the skinned body, and `own` to let a
    // geometry, material or texture go with the rest in dispose()
    info, socket, at, bodyMesh,
    own(x) { (x.isTexture ? owned.tex : x.isMaterial ? owned.mats : owned.geos).push(x); return x; },
    get on() { return Boolean(on); },
    /** The mouth for speech: t (the time) while the customer talks, null when quiet. */
    speak(t) { mouth = t == null ? 0 : clamp01(0.3 + 0.45 * Math.sin(t * 13.1) + 0.3 * Math.sin(t * 7.7 + 1.3)); },
    sync() {
      const want = r.mode === 'novo';
      if (want !== on) setOn(want);
      if (!want) return;
      // the shadow: none for whoever has none (the "no shadow" customer, or the patch the nonexistent-customer system took away)
      const ns = !ctx.castsShadow || (ctx.shadow && !ctx.shadow.visible) || false;
      if (ns !== noShadow) { noShadow = ns; model.traverse((o) => { if (o.isMesh) o.userData.noShadow = ns; }); }
      for (const m of live) if (!m.material.userData?.clientesSkin && m.material.isShaderMaterial) skinned(m.material);   // (a silhouette that swapped the material)
      if (bodyMesh) bodyMesh.morphTargetInfluences[bodyMesh.userData.boca] = mouth;
      retarget();
    },
    dispose() {
      for (const m of live) m.skeleton?.dispose();
      for (const t of owned.tex) t.dispose();
      for (const m of owned.mats) m.dispose();
      for (const g of owned.geos) g.dispose();
      if (on) setOn(false);
      model.parent?.remove(model);
    },
  };
  dress.sync();
  return dress;
}

function isUnder(o, k) { for (let p = o.parent; p; p = p.parent) if (p === k) return true; return false; }
