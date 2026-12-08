// The houses' lab (build-lab.html without ?ship). ?town: a settlement's houses (townOf of a test sea's port),
// level 1 to 5, in either architecture, with a few of the two's rooms beside it; lab.town({ level, arch }).
import * as T from '../vendor/three/three.module.js';
import { createBuildings, createGhost, pick, PALETTES } from '../src/build/index.js';
import { groundY, buildable, baseLevel, columnGround, STARTERS, CELL, LEVEL, floorY, keyOf, useSea } from '../src/world/island.js';
import { canBuild, prune, createIsland } from '../src/world/rules.js';
import { townOf, portIds } from '../src/world/trade.js';
import { faceFrame, flight, spiral, PIECES, liftOf } from '../src/build/plan.js';
import { DIRS } from '../src/build/rules.js';

const LOOKS = {
  golden: { label: 'hora dourada (passado)', toon: false, sky: ['#5b4fd0', '#ff7fb0', '#ffc27a'], sun: '#ffd9a8', skyLight: '#ffd6e8', groundLight: '#6a5a8a', hemi: 1.1, key: 3.2, fog: '#ffb890', grass: '#7fe08a', earth: '#ff9a62', sea: '#22d3c8', tone: T.NeutralToneMapping },
  cel: { label: 'cel com tinta (futuro)', toon: true, sky: ['#4fb6f0', '#9fe0ff', '#e9fbff'], sun: '#ffffff', skyLight: '#e0f6ff', groundLight: '#7a8ad0', hemi: 1.4, key: 2.6, fog: '#c9f0ff', grass: '#6fe08a', earth: '#ffb36b', sea: '#38d4e8', outline: '#1f2954', tone: T.NoToneMapping },
};

const canvas = document.getElementById('c');
const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.outputColorSpace = T.SRGBColorSpace;
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(42, 1, 0.1, 600);
const hemi = new T.HemisphereLight(0xffffff, 0x666666, 1);
const sun = new T.DirectionalLight(0xffffff, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 200 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(hemi, sun, sun.target);

// era: the architecture the lab's lookouts read (and of the next room put by hand: 'v' or 's').
const state = { era: 'past', next: 'v', look: 'golden', seed: 7, built: {}, shape: 'starters', center: [0, 0] };
// The town shown (town mode): its test sea, port, level, architecture and lots.
const town = { on: false, st: null, id: null, level: 3, arch: 'v', lots: [], keys: new Set(), square: null };
useSea(state.seed);
const target = new T.Vector3(18, 3, 14);
let yaw = 0.7, pitch = 0.42, dist = 26;

// ---- the stand-in kit -------------------------------------------------------------------------------------------
function makeKit(look) {
  const L = LOOKS[look];
  const ramp = new T.DataTexture(new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]), 3, 1);
  ramp.minFilter = ramp.magFilter = T.NearestFilter; ramp.needsUpdate = true;
  const cache = new Map();
  const ink = L.toon ? new T.ShaderMaterial({
    side: T.BackSide,
    uniforms: { uColor: { value: new T.Color(L.outline) }, uWidth: { value: 0.0022 } },
    vertexShader: 'uniform float uWidth; attribute vec3 smoothNormal; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * smoothNormal); mv.xyz += n * uWidth * -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uColor; void main() { gl_FragColor = vec4(uColor, 1.0);\n#include <colorspace_fragment>\n}',
  }) : null;
  return {
    smoothNormals: true,
    mat(color, o = {}) {
      const k = color + JSON.stringify(o);
      if (cache.has(k)) return cache.get(k);
      const lamp = o.emissive && new T.Color(o.emissive).getHSL({}).l > 0.6;
      const em = o.emissive ? { emissive: new T.Color(o.emissive), emissiveIntensity: lamp ? (L.toon ? 0.6 : 1.2) : 1 } : {};
      const glass = o.glass ? { transparent: true, opacity: L.toon ? 0.45 : 0.4, depthWrite: false } : {};
      const m = L.toon ? new T.MeshToonMaterial({ color, gradientMap: ramp, ...em, ...glass })
        : new T.MeshStandardMaterial({ color, roughness: o.rough ?? 0.88, metalness: 0, flatShading: true, ...em, ...glass });
      cache.set(k, m);
      return m;
    },
    shadow(mesh) { mesh.castShadow = true; mesh.receiveShadow = true; },
    outline(mesh) {
      if (!ink) return;
      const g = mesh.geometry;
      if (!g.attributes.smoothNormal) g.setAttribute('smoothNormal', g.attributes.normal);
      const o = new T.Mesh(g, ink); o.raycast = () => {}; mesh.add(o);
    },
  };
}

// ---- the island, a sea and a sky ---------------------------------------------------------------------------------
let land = null, sea = null, sky = null;
function buildIsland(look) {
  const L = LOOKS[look];
  for (const o of [land, sea, sky]) if (o) { scene.remove(o); o.geometry.dispose(); }
  const N = 220, S = 180, pos = [], col = [], [CX, CZ] = state.center;
  const cg = new T.Color(L.grass), ce = new T.Color(L.earth), cs = new T.Color('#e8d7a8');
  // Under a building the ground is pressed below its floor (as the island must do where a column is taken).
  const h = (x, z) => {
    const g = groundY(x, z) ?? -2.2, gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    for (const [dx, dz] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) { const b = baseLevel(gx + (x % CELL === 0 ? dx : 0), gz + (z % CELL === 0 ? dz : 0)); const k = `${gx + (x % CELL === 0 ? dx : 0)},${b},${gz + (z % CELL === 0 ? dz : 0)}`; if (b !== null && (state.built[k] || town.keys.has(k))) return Math.min(g, floorY(b) - 0.08); }
    return g;
  };
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x0 = CX - S / 2 + (S * i) / N, z0 = CZ - S / 2 + (S * j) / N, x1 = x0 + S / N, z1 = z0 + S / N;
    const q = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => [x, h(x, z), z]);
    for (const tri of [[0, 2, 1], [0, 3, 2]]) {
      const ys = tri.map((k) => q[k][1]), y = (ys[0] + ys[1] + ys[2]) / 3;
      const c = y < 0.4 ? cs : y < -0.5 ? ce : cg;
      for (const k of tri) { pos.push(...q[k]); col.push(c.r, c.g, c.b); }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  land = new T.Mesh(g, L.toon ? new T.MeshToonMaterial({ vertexColors: true }) : new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
  land.receiveShadow = true;
  sea = new T.Mesh(new T.CircleGeometry(260, 48).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: L.sea, transparent: true, opacity: 0.82, roughness: 0.4 }));
  sea.position.set(CX, -0.5, CZ);
  sea.receiveShadow = true;
  sky = new T.Mesh(new T.SphereGeometry(400, 32, 16), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    uniforms: { uTop: { value: new T.Color(L.sky[0]) }, uMid: { value: new T.Color(L.sky[1]) }, uLow: { value: new T.Color(L.sky[2]) } },
    vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uTop, uMid, uLow; varying vec3 vP; void main() { float y = normalize(vP).y; vec3 c = y > 0.2 ? mix(uMid, uTop, smoothstep(0.2, 0.8, y)) : mix(uLow, uMid, smoothstep(-0.05, 0.2, y)); gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}',
  }));
  sky.position.set(CX, 0, CZ);
  scene.add(land, sea, sky);
  hemi.color.set(L.skyLight); hemi.groundColor.set(L.groundLight); hemi.intensity = L.hemi;
  sun.color.set(L.sun); sun.intensity = L.key;
  renderer.toneMapping = L.tone;
  scene.fog = new T.Fog(L.fog, 140, 380);
}

// ---- the buildings ------------------------------------------------------------------------------------------------
let buildings = null, ghost = null, kit = null;
function rebuild() {
  if (buildings) { scene.remove(buildings.group); buildings.group.traverse((o) => o.geometry?.dispose()); }
  if (ghost) scene.remove(ghost.group);
  kit = makeKit(state.look);
  buildings = createBuildings(T, kit, { seed: state.seed, detail: new URLSearchParams(location.search).get('q') === 'celular' ? 'low' : 'high', worker: new URLSearchParams(location.search).has('noworker') ? false : 'auto', farRadius: Number(new URLSearchParams(location.search).get('far')) || null });
  ghost = createGhost(T, kit, { seed: state.seed });
  scene.add(buildings.group, ghost.group);
  buildings.set(state.built, { now: true, lots: town.on ? town.lots : null });
  showStats();
}
const eyeOf = () => [camera.position.x, camera.position.y, camera.position.z];
/** Puts the cells and finishes the work at once (shapes, screenshots); a click in the lab uses `click`. */
function setCells(obj) { state.built = obj; buildIsland(state.look); buildings.set(state.built, { lots: town.on ? town.lots : null }); const s = buildings.flush({ eye: eyeOf() }); showStats(s); }
/** As the game does: the click only books the work; the frames do it. */
function click(obj) {
  state.built = obj;
  // In a town, the town gives way to what the two build (townOf reads their rooms).
  if (town.on) { town.st.built = obj; layTown(); }
  const t0 = performance.now(); buildings.set(state.built, { lots: town.on ? town.lots : null }); return performance.now() - t0;
}
function showStats() {
  const s = buildings.stats;
  document.getElementById('stats').textContent = `células ${Object.keys(state.built).length} · prédios ${s.buildings}\nrefeitos ${s.rebuilt} · resolver ${s.solveMs?.toFixed(1)} ms · desenhar ${s.drawMs?.toFixed(1)} ms · juntar ${s.mergeMs?.toFixed(1)} ms\ntriângulos ${s.triangles} · malhas ${s.draws} · draw calls ${renderer.info.render.calls}`;
}

// ---- shapes -------------------------------------------------------------------------------------------------------
/** Boxes [dx, dz, w, d, h, lift, style] to rooms, anchored at (ax, az); each column from its own base (as STARTERS). */
function boxes(list, ax = 0, az = 0, out = {}, style = null) {
  for (const [gx, gz, w, d, h, lift = 0, st = null] of list) for (let x = gx; x < gx + w; x++) for (let z = gz; z < gz + d; z++) {
    const b = baseLevel(ax + x, az + z);
    if (b === null) continue;
    for (let l = b + lift; l < b + lift + h; l++) out[keyOf([ax + x, l, az + z])] = st ?? style ?? (state.era === 'future' ? 's' : 'v');
  }
  return out;
}
const SHAPES = {
  L: { label: 'L', boxes: [[0, 0, 4, 1, 2], [0, 1, 1, 3, 2]] },
  tower: { label: 'torre redonda', boxes: [[0, 0, 1, 1, 4]] },
  turret: { label: 'casa com torreão', boxes: [[0, 0, 3, 2, 2], [2, 1, 1, 1, 2, 2]] },
  row: { label: 'casario', boxes: [[0, 0, 7, 1, 2], [2, 0, 2, 1, 1, 2], [5, 1, 2, 1, 1]] },
  court: { label: 'pátio com arcada', boxes: [[0, 0, 4, 1, 2], [0, 3, 4, 1, 2], [0, 1, 1, 2, 2], [3, 1, 1, 2, 2]] },
  slope: { label: 'na encosta', boxes: [[0, 0, 4, 2, 2]], slope: true },
  jut: { label: 'quarto em balanço', boxes: [[0, 0, 2, 2, 2], [2, 0, 1, 1, 1, 1], [2, 1, 1, 1, 1, 1]] },
  passage: { label: 'passagem', boxes: [[0, 0, 1, 2, 2], [2, 0, 1, 2, 2], [1, 0, 1, 2, 1, 1]] },
  bridge: { label: 'ponte entre torres', boxes: [[0, 0, 1, 1, 3], [4, 0, 1, 1, 3], [1, 0, 3, 1, 1, 2]] },
  water: { label: 'palafitas', boxes: [[0, 0, 1, 1, 1], [2, 0, 1, 1, 1], [4, 0, 1, 1, 1], [0, 1, 5, 1, 1]], wet: true },
  tall: { label: 'casa alta (elevador)', boxes: [[0, 0, 3, 2, 4]] },
  street: { label: 'rua das duas arquiteturas', boxes: [[0, 0, 3, 2, 2, 0, 'v'], [3, 0, 2, 2, 3, 0, 's'], [5, 0, 3, 2, 2, 0, 'v'], [8, 0, 2, 2, 4, 0, 's'], [10, 0, 2, 2, 2, 0, 'v']] },
};
/** A place for a shape: all its columns buildable, on level ground (or on a slope, or over the water). */
function spot(shape, near = [10, 12]) {
  const cols = new Set(), [cx, cz] = near;
  for (const [gx, gz, w, d] of shape.boxes) for (let x = gx; x < gx + w; x++) for (let z = gz; z < gz + d; z++) cols.add(`${x},${z}`);
  const list = [...cols].map((k) => k.split(',').map(Number));
  for (let r = 0; r < 40; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
    const ax = cx + i, az = cz + j;
    if (!list.every(([x, z]) => buildable(ax + x, az + z))) continue;
    const wets = list.map(([x, z]) => columnGround(ax + x, az + z).wet);
    const bases = new Set(list.map(([x, z]) => baseLevel(ax + x, az + z)));
    if (shape.wet ? !wets.every(Boolean) : wets.some(Boolean)) continue;
    if (shape.slope ? bases.size < 2 : !shape.wet && bases.size > 1) continue;
    return [ax, az];
  }
  return [cx, cz];
}
function load(name) {
  if (town.on) { town.on = false; town.lots = []; town.keys = new Set(); state.center = [0, 0]; if (state.seed !== 7) { state.seed = 7; useSea(7); rebuild(); } }
  state.shape = name;
  if (name === 'starters') {
    setCells(boxes(STARTERS));
  } else if (name === 'all') {
    const out = {};
    const places = { L: [6, 10], tower: [-6, 12], turret: [14, -6], row: [-14, -12], court: [12, 12], slope: [-30, 2], jut: [-12, 8], passage: [4, -14], bridge: [-4, 16], water: [-34, -20] };
    for (const [k, s] of Object.entries(SHAPES)) { const [ax, az] = spot(s, places[k]); boxes(s.boxes, ax, az, out); }
    setCells(out);
  } else if (name === 'full') {
    // As many houses as the island takes, up to 700 cells: how heavy a full island is.
    const out = {}, kinds = Object.values(SHAPES).filter((s) => !s.slope && !s.wet);
    let i = 0;
    for (let gx = -30; gx < 30 && Object.keys(out).length < 690; gx += 6) for (let gz = -30; gz < 30 && Object.keys(out).length < 690; gz += 6) {
      const s = kinds[i++ % kinds.length];
      const cols = [];
      for (const [x, z, w, d] of s.boxes) for (let a = x; a < x + w; a++) for (let b = z; b < z + d; b++) cols.push([gx + a, gz + b]);
      if (!cols.every(([x, z]) => buildable(x, z) && !columnGround(x, z).wet)) continue;
      const add = boxes(s.boxes, gx, gz);
      if (Object.keys(out).length + Object.keys(add).length > 700) continue;
      Object.assign(out, add);
    }
    setCells(out);
  } else if (name === 'clear') setCells({});
  else {
    const s = SHAPES[name], near = s.wet ? [-34, -20] : s.slope ? [-30, 2] : [10, 12];
    const [ax, az] = spot(s, near);
    setCells(boxes(s.boxes, ax, az));
  }
  frame();
  for (const b of document.querySelectorAll('#shapes button')) b.classList.toggle('on', b.dataset.k === name);
}
function frame() {
  const ks = [...Object.keys(state.built), ...town.keys];
  if (!ks.length) return;
  const box = new T.Box3();
  for (const k of ks) { const [x, l, z] = k.split(',').map(Number); box.expandByPoint(new T.Vector3(x * CELL, floorY(l), z * CELL)); box.expandByPoint(new T.Vector3((x + 1) * CELL, floorY(l + 1) + 2, (z + 1) * CELL)); }
  box.getCenter(target);
  const size = box.getSize(new T.Vector3());
  dist = Math.max(9, Math.hypot(size.x, size.y, size.z) * 1.25);
}

// ---- a town -----------------------------------------------------------------------------------------------------
/** The lots of the town as it stands (townOf), in the lab's architecture. */
function layTown() {
  const st = town.st;
  st.ports = { [town.id]: { wealth: 0, level: town.level, stock: {}, at: null } };
  const t = townOf(st, town.id);
  town.square = t.square;
  town.lots = t.lots.map((l) => ({ ...l, style: town.arch }));
  town.keys = new Set(town.lots.flatMap((l) => l.cells.map((c) => c.join(','))));
  return t;
}
/**
 * Shows a town: the first port of the test sea (or `port`), at `level` (1 to 5), every house in `arch` ('v' the
 * fishing village, 's' solar), with a few rooms of the two's beside its square (`rooms: false` leaves them out).
 */
function showTown({ level = town.level, arch = town.arch, port = town.id, rooms = true } = {}) {
  if (!town.st) town.st = createIsland('lab-town');
  const st = town.st, seedChanged = state.seed !== st.seed;
  state.seed = st.seed; useSea(st.seed);
  town.on = true; town.level = level; town.arch = arch; town.id = port ?? portIds(st)[0];
  state.era = arch === 's' ? 'future' : 'past'; state.next = arch;
  // The two's rooms: a little house of each architecture a few columns off the square (the town keeps clear).
  st.built = {};
  st.ports = { [town.id]: { wealth: 0, level: 1, stock: {}, at: null } };
  const sq = townOf(st, town.id).square, cx = Math.floor(sq.x / CELL), cz = Math.floor(sq.z / CELL);
  if (rooms) for (const [ox, oz, w, d, h, style] of [[-10, -1, 2, 2, 2, 'v'], [10, 1, 2, 1, 3, 's'], [1, 10, 3, 1, 1, 'v']]) {
    for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) {
      const gx = cx + ox + x, gz = cz + oz + z;
      if (!buildable(gx, gz) || columnGround(gx, gz)?.wet) continue;
      const b = baseLevel(gx, gz);
      for (let l = b; l < b + h; l++) st.built[keyOf([gx, l, gz])] = style;
    }
  }
  layTown();
  state.built = { ...st.built };
  state.center = [sq.x, sq.z];
  state.shape = 'town';
  buildIsland(state.look);
  if (seedChanged || !buildings) rebuild(); else buildings.set(state.built, { lots: town.lots });
  const s = buildings.flush({ eye: eyeOf() });
  showStats(s);
  target.set(sq.x, groundY(sq.x, sq.z) ?? 2, sq.z);
  frame();
  target.set(sq.x, (groundY(sq.x, sq.z) ?? 2) + 2, sq.z);
  return { port: town.id, level, arch, lots: town.lots.length, cells: town.keys.size, square: sq, rooms: Object.keys(state.built).length };
}
/** Only the level changes (the town grows or shrinks; the two's rooms stay as they are). */
function growTown(level) {
  town.level = level;
  // Level 0: no town at all (to time a whole town coming in).
  if (level > 0) layTown(); else { town.lots = []; town.keys = new Set(); }
  const t0 = performance.now();
  buildings.set(state.built, { lots: town.lots });
  const setMs = performance.now() - t0;
  showStats();
  return { level, lots: town.lots.length, setMs: +setMs.toFixed(1) };
}
/** Where to stand to look at a town house of a use: 'front' (out on its square or street) or 'inside' (in the doorway). */
function townSpot(use, kind = 'front', n = 0) {
  const bs = buildings.solution().filter((b) => b.town?.use === use);
  const b = bs[n % Math.max(1, bs.length)];
  if (!b) return null;
  const [x, l, z, d] = b.door.split(','), F = faceFrame(+x, +l, +z, d);
  const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
  // The middle of the house's front, and how wide it is: stand back far enough to see all of it.
  const cols = b.cells.map((k) => k.split(',').map(Number));
  const span = Math.max(...cols.map((c) => c[0])) - Math.min(...cols.map((c) => c[0])) + Math.max(...cols.map((c) => c[2])) - Math.min(...cols.map((c) => c[2])) + 2;
  const top = Math.max(...cols.map((c) => c[1]));
  if (kind === 'front') {
    const back = 5 + span * 1.1 + (top - +l) * 1.4, p = F.at(1, back), g = groundY(p[0], p[1]) ?? floorY(+l);
    return { pos: [p[0], g, p[1]], yaw: yawTo(-F.n[0], -F.n[2]), pitch: 0.12 + Math.min(0.25, (top - +l) * 0.05), fov: 62, lot: b.town.lot };
  }
  // In the doorway, a step back on the threshold, looking in and a little down: the whole room in sight.
  const p = F.at(1, 0.05);
  return { pos: [p[0], floorY(+l) + 0.15, p[1]], yaw: yawTo(-F.n[0], -F.n[2]), pitch: -0.3, fov: 100, lot: b.town.lot };
}
/** The pier of the town's island: where one comes ashore, looking up at the town. */
function pierSpot() {
  const isl = useSea(state.seed)[town.id], p = isl.dock, sq = town.square;
  const at = [p.x + p.c * (p.d1 - 3), p.z + p.s * (p.d1 - 3)];
  return { pos: [at[0], 1.0, at[1]], yaw: Math.atan2(-(sq.x - at[0]), -(sq.z - at[1])), pitch: 0.06, fov: 60 };
}

// ---- controls -----------------------------------------------------------------------------------------------------
function buttons(id, items, onClick, isOn) {
  const el = document.getElementById(id);
  el.innerHTML = '';
  for (const [k, label] of items) {
    const b = document.createElement('button');
    b.textContent = label; b.dataset.k = k;
    if (isOn?.(k)) b.classList.add('on');
    b.onclick = () => { onClick(k); for (const o of el.children) o.classList.toggle('on', isOn ? isOn(o.dataset.k) : false); };
    el.appendChild(b);
  }
}
function setEra(e) { state.era = e; state.next = e === 'future' ? 's' : 'v'; if (town.on) { showTown({ arch: state.next }); return; } if (state.shape !== 'starters' && state.shape !== 'street') load(state.shape); }
function setLook(l) { state.look = l; buildIsland(l); rebuild(); }
buttons('eras', [['past', 'próxima sala: vila'], ['future', 'próxima sala: solar']], setEra, (k) => k === state.era);
buttons('looks', Object.entries(LOOKS).map(([k, v]) => [k, v.label]), setLook, (k) => k === state.look);
buttons('shapes', [['starters', 'iniciais (as duas)'], ...Object.entries(SHAPES).map(([k, v]) => [k, v.label]), ['all', 'todas'], ['full', 'ilha cheia'], ['clear', 'limpar']], load, (k) => k === state.shape);
buttons('towns', [1, 2, 3, 4, 5].map((n) => [n, `vila nível ${n}`]), (n) => (town.on ? growTown(+n) : showTown({ level: +n })), (k) => town.on && +k === town.level);
document.getElementById('seed').onchange = (e) => { state.seed = Number(e.target.value) | 0; rebuild(); };

let drag = null, moved = 0;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; moved = 0; });
canvas.addEventListener('pointermove', (e) => {
  if (drag) {
    const dx = e.clientX - drag[0], dy = e.clientY - drag[1];
    moved += Math.abs(dx) + Math.abs(dy);
    yaw -= dx * 0.006; pitch = Math.min(1.45, Math.max(0.02, pitch + dy * 0.005));
    drag = [e.clientX, e.clientY];
  } else hover(e);
});
canvas.addEventListener('pointerup', (e) => {
  drag = null;
  if (moved > 6) return;
  const p = aim(e);
  if (!p) return;
  const remove = e.button === 2 || e.shiftKey;
  const built = { ...state.built };
  if (remove && p.remove) { delete built[keyOf(p.remove)]; prune(built); click(built); }
  else if (!remove && p.add && !canBuild({ built }, p.add)) { built[keyOf(p.add)] = state.next; click(built); }
  hover(e);
});
canvas.addEventListener('wheel', (e) => { dist = Math.min(160, Math.max(5, dist * (1 + Math.sign(e.deltaY) * 0.1))); e.preventDefault(); }, { passive: false });
const ray = new T.Raycaster();
function aim(e) {
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  return pick([o.x, o.y, o.z], [d.x, d.y, d.z], { has: (x, l, z) => !!state.built[`${x},${l},${z}`], ground: groundY, reach: 400 });
}
function hover(e) {
  const p = aim(e);
  if (!p || !p.add || e.shiftKey) { ghost.hide(); return; }
  const why = canBuild({ built: state.built }, p.add);
  ghost.show([p.add], !why, { around: state.built, style: state.next });
}

// ---- the loop -----------------------------------------------------------------------------------------------------
function placeSun() {
  const el = Number(document.getElementById('sun').value) * Math.PI / 180, az = Number(document.getElementById('az').value) * Math.PI / 180;
  document.getElementById('sunv').textContent = `${document.getElementById('sun').value}°`;
  const d = new T.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
  sun.position.copy(target).addScaledVector(d, 90);
  sun.target.position.copy(target);
  const r = Math.min(60, Math.max(18, dist * 0.9));
  Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, far: 220 });
  sun.shadow.camera.updateProjectionMatrix();
}
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);
const clock = new T.Clock();
let labTime = null;   // a fixed moment of the sea's clock (screenshots), or null to run
// ---- walking: first person, WASD and mouse, through the buildings' nav ---------------------------------------
const walker = { on: false, feet: [0, 0, 0], yaw: 0, pitch: 0, keys: new Set(), last: 0 };
const EYE = 1.6;
function startWalk(spec) {
  walker.on = true;
  if (spec) { walker.feet = spec.pos.slice(); walker.yaw = spec.yaw; walker.pitch = spec.pitch ?? 0; }
  camera.fov = spec?.fov ?? 70; camera.near = 0.05; camera.updateProjectionMatrix();
  document.getElementById('walkb').classList.add('on');
}
function stopWalk() { walker.on = false; camera.fov = 42; camera.near = 0.1; camera.updateProjectionMatrix(); document.getElementById('walkb').classList.remove('on'); document.exitPointerLock?.(); }
document.getElementById('walkb').onclick = () => (walker.on ? stopWalk() : startWalk(lookout('outside')));
addEventListener('keydown', (e) => { if (e.key === 'v' || e.key === 'V') { walker.on ? stopWalk() : startWalk(lookout('outside')); return; } walker.keys.add(e.key.toLowerCase()); });
addEventListener('keyup', (e) => walker.keys.delete(e.key.toLowerCase()));
document.addEventListener('mousemove', (e) => { if (!walker.on || document.pointerLockElement !== canvas) return; walker.yaw -= e.movementX * 0.0025; walker.pitch = Math.max(-1.3, Math.min(1.3, walker.pitch - e.movementY * 0.0025)); });
canvas.addEventListener('click', () => { if (walker.on) canvas.requestPointerLock?.(); });
function stepWalker(dt) {
  const k = walker.keys, f = [-Math.sin(walker.yaw), -Math.cos(walker.yaw)], r = [Math.cos(walker.yaw), -Math.sin(walker.yaw)];
  let mx = 0, mz = 0;
  if (k.has('w')) { mx += f[0]; mz += f[1]; } if (k.has('s')) { mx -= f[0]; mz -= f[1]; }
  if (k.has('d')) { mx += r[0]; mz += r[1]; } if (k.has('a')) { mx -= r[0]; mz -= r[1]; }
  const l = Math.hypot(mx, mz);
  const t = labTime ?? clock.getElapsedTime();
  // Standing still still rides a lift.
  if (!l) { walker.feet = buildings.nav.step(walker.feet, walker.feet, { ground: groundY, t }); return; }
  const speed = k.has('shift') ? 3.2 : 1.8, n = Math.max(1, Math.ceil((speed * dt) / 0.05));
  for (let i = 0; i < n; i++) {
    const next = [walker.feet[0] + (mx / l) * speed * dt / n, walker.feet[1], walker.feet[2] + (mz / l) * speed * dt / n];
    const g = groundY(next[0], next[2]);
    if (g !== null) next[1] = g;
    walker.feet = buildings.nav.step(walker.feet, next, { ground: groundY, t });
  }
  const at = buildings.nav.inside(walker.feet);
  document.getElementById('walkinfo').textContent = at ? `dentro · andar ${at.level}` : 'fora';
}
/** Where to stand to look at something, from the buildings standing now. */
function lookout(kind) {
  const bs = buildings.solution().filter((b) => b.style === state.era || kind === 'any');
  const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
  for (const b of bs) {
    const [x, l, z, d] = (b.door ?? '').split(','), X = +x, L = +l, Z = +z;
    if (kind === 'outside' && b.door) { const F = faceFrame(X, L, Z, d), p = F.at(1, 2.5); return { pos: [p[0], groundY(p[0], p[1]) ?? floorY(L), p[1]], yaw: yawTo(-F.n[0], -F.n[2]), pitch: 0 }; }
    if (kind === 'door' && b.door && b.support[`${X},${L},${Z}`] === 'ground') {
      const F = faceFrame(X, L, Z, d), p = F.at(1.0, -1.45);
      return { pos: [p[0], floorY(L), p[1]], yaw: yawTo(F.n[0], F.n[2]) + 0.35, pitch: -0.05 };
    }
    for (const st of b.stairs ?? []) {
      if (st.kind !== 'flight' || st.roof) continue;
      const f = flight(st, b.style), dd = DIRS[st.dir].d;
      if (kind === 'stairBelow') { const p = f.at(0.15, f.w1 + 0.55); return { pos: [p[0], f.y0, p[1]], yaw: yawTo(dd[0], dd[1]) + 0.3, pitch: 0.42 }; }
      if (kind === 'stairTop') { const p = f.at(2.55, (f.w0 + f.w1) / 2 + 0.1); return { pos: [p[0], f.y1, p[1]], yaw: yawTo(-dd[0], -dd[1]), pitch: -0.55 }; }
    }
    if (kind === 'terrace') for (const st of b.stairs ?? []) {
      if (!st.roof || st.kind === 'spiral') continue;
      const f = flight(st, b.style), dd = DIRS[st.dir].d, sd = DIRS[st.side].d;
      const p = st.kind === 'flight' ? [(st.cell[0] + dd[0] + 0.5) * CELL - dd[0] * 0.75, (st.cell[2] + dd[1] + 0.5) * CELL - dd[1] * 0.75] : [(st.cell[0] + 0.5) * CELL - sd[0] * 0.55, (st.cell[2] + 0.5) * CELL - sd[1] * 0.55];
      const [rx0, rl, rz0] = st.cell, rx = st.kind === 'flight' ? rx0 + dd[0] : rx0, rz = st.kind === 'flight' ? rz0 + dd[1] : rz0; let best = [dd[0], dd[1]];
      for (const dn of ['n', 'e', 's', 'w']) { const v = DIRS[dn].d; if (!b.cells.includes(`${rx + v[0]},${rl},${rz + v[1]}`)) { best = v; break; } }
      return { pos: [p[0], f.y1, p[1]], yaw: yawTo(best[0], best[1]) + 0.25, pitch: -0.18 };
    }
    if (kind === 'passage') for (const [k, u] of Object.entries(b.under)) {
      if (u.kind !== 'arch') continue;
      const [cx, cl, cz] = k.split(',').map(Number);
      const along = u.axis === 'x' ? [1, 0] : [0, 1];
      return { pos: [(cx + 0.5) * CELL - along[0] * 0.6, floorY(cl), (cz + 0.5) * CELL - along[1] * 0.6], yaw: yawTo(along[1], along[0]) , pitch: -0.1 };
    }
    if (kind === 'hut') for (const [fk, m] of Object.entries(b.faces)) {
      const [hx, hl, hz, hd] = fk.split(','), k = `${hx},${hl},${hz}`;
      if (b.support[k] !== 'stilts' || (m !== 'window' && m !== 'door' && m !== 'glass' && m !== 'band')) continue;
      const F = faceFrame(+hx, +hl, +hz, hd), p = F.at(0.9, -1.35);
      return { pos: [p[0], floorY(+hl), p[1]], yaw: yawTo(F.n[0], F.n[2]), pitch: -0.08 };
    }
  }
  // Walk back from a point (by the buildings' own walking, so the eye never ends inside a wall or a piece).
  const backOff = (pos, dx, dz, dist) => { let f = pos.slice(); for (let i = 0; i < Math.round(dist / 0.05); i++) f = buildings.nav.step(f, [f[0] + dx * 0.05, f[1], f[2] + dz * 0.05], { ground: groundY }); return f; };
  // Furnished rooms: stand back from a piece, looking at it.
  const wantUpper = kind === 'upper', wantRound = kind === 'tower';
  if (kind === 'furnished' || wantUpper || wantRound) {
    const prefer = ['hearth', 'sofa', 'bed', 'table', 'bench', 'plants', 'shelves', 'desk', 'chest', 'nets', 'lamp', 'planter', 'rack'];
    let best = null;
    for (const b of bs) for (const p of b.furniture ?? []) {
      const [x, l, z] = p.cell, k = `${x},${l},${z}`, base = b.columns.find((c) => c.gx === x && c.gz === z)?.base ?? l;
      const isRound = b.round.includes(k);
      if (wantRound !== isRound || wantUpper !== (l > base)) continue;
      const room = (b.rooms ?? []).find((r) => r.cells.includes(k));
      // The farthest cell of the room: from there the piece is seen whole.
      let far = [x, z], fd = -1;
      for (const c of room?.cells ?? [k]) { const [cx, , cz] = c.split(',').map(Number); const dd = Math.abs(cx - x) + Math.abs(cz - z); if (dd > fd) { fd = dd; far = [cx, cz]; } }
      const score = prefer.indexOf(p.kind) - Math.min(fd, 3) * 4;
      if (!best || score < best.score) best = { score, p, far, l, style: b.style };
    }
    if (best) {
      const { p, far, l } = best;
      const target = PIECES[best.style][p.kind].at === 'middle' ? [(p.cell[0] + 0.5) * CELL, (p.cell[2] + 0.5) * CELL] : [(p.cell[0] + 0.5 + DIRS[p.side].d[0] * 0.55) * CELL, (p.cell[2] + 0.5 + DIRS[p.side].d[1] * 0.55) * CELL];
      let start = [(far[0] + 0.5) * CELL, floorY(l), (far[1] + 0.5) * CELL];
      let dx = start[0] - target[0], dz = start[2] - target[1], dl = Math.hypot(dx, dz);
      if (dl < 0.5) { const v = p.side ? DIRS[p.side].d : [1, 0]; dx = -v[0]; dz = -v[1]; dl = 1; }
      const f = backOff(start, dx / dl, dz / dl, 1.5);
      const tx = target[0] - f[0], tz = target[1] - f[2], dist = Math.hypot(tx, tz);
      return { pos: f, yaw: yawTo(tx, tz), pitch: -Math.atan2(1.0, Math.max(0.8, dist)) * 0.8, fov: 84 };
    }
  }
  // A lift: riding it (half-way up a climb) or arriving at its top stop; the lab's clock is set to that moment.
  if (kind === 'liftRide' || kind === 'liftTop') for (const b of bs) for (const st of b.stairs ?? []) {
    if (st.kind !== 'lift') continue;
    const L = liftOf(st, b.style);
    let t = 0;
    if (kind === 'liftRide') { while (t < L.period && !(L.at(t).moving && L.at(t + 0.1).y > L.at(t).y && L.at(t).y > L.stops[1].y)) t += 0.1; }
    else { const top = L.stops[L.stops.length - 1]; while (t < L.period && !(L.at(t).stop === top)) t += 0.1; }
    labTime = t + (kind === 'liftTop' ? 1 : 0);
    const stop = kind === 'liftTop' ? L.stops[L.stops.length - 1] : L.stops[1];
    const [dx, dz] = DIRS[stop.dir].d;
    return { pos: [L.cx - dx * 0.2, L.at(labTime).y, L.cz - dz * 0.2], yaw: yawTo(dx, dz) + (kind === 'liftRide' ? 0.9 : 0.15), pitch: kind === 'liftRide' ? -0.1 : -0.12, fov: 80 };
  }
  if (kind === 'gentle') for (const b of bs) for (const st of b.stairs ?? []) {
    if (!st.long) continue;
    const f = flight(st, b.style), dd = DIRS[st.dir].d, sd = DIRS[st.side].d, p = f.at(0.25, (f.w0 + f.w1) / 2);
    // From the far side of the room, across from the flight, looking at it climb.
    const feet = backOff([p[0], f.y0, p[1]], -sd[0], -sd[1], 2.5);
    const m = f.at(2, (f.w0 + f.w1) / 2), tx = m[0] - feet[0], tz = m[1] - feet[2];
    return { pos: feet, yaw: yawTo(tx, tz), pitch: 0.15, fov: 84 };
  }
  return null;
}
function draw() {
  const t = labTime ?? clock.getElapsedTime();
  const dt = Math.min(0.1, t - walker.last); walker.last = t;
  if (walker.on) {
    stepWalker(dt);
    camera.position.set(walker.feet[0], walker.feet[1] + EYE, walker.feet[2]);
    camera.rotation.set(walker.pitch, walker.yaw, 0, 'YXZ');
  } else {
    camera.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * dist, target.y + Math.sin(pitch) * dist, target.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt(target);
  }
  placeSun();
  buildings?.update(t, { eye: eyeOf() });
  renderer.render(scene, camera);
}
function loop() { draw(); requestAnimationFrame(loop); }

resize();
buildIsland(state.look);
rebuild();
if (new URLSearchParams(location.search).has('town')) showTown({ level: Number(new URLSearchParams(location.search).get('town')) || 3 }); else load('starters');
loop();

/** For tools/build-shots.mjs and for looking by hand from the console. */
window.lab = {
  load, setEra, setLook,
  view(y, p, d, at) { yaw = y; pitch = p; if (d) dist = d; if (at) target.set(...at); draw(); },
  frame() { frame(); draw(); },
  sun(el, az) { document.getElementById('sun').value = el; if (az !== undefined) document.getElementById('az').value = az; draw(); },
  ui(on) { document.getElementById('ui').classList.toggle('hide', !on); },
  ghostAt(cells) { ghost.show(cells, true, { around: state.built }); draw(); },
  hideGhost() { ghost.hide(); },
  stats: () => ({ ...buildings.stats, calls: renderer.info.render.calls, cells: Object.keys(state.built).length }),
  cells: () => state.built,
  setCells, click,
  /** Frames until the work is done: their count and the longest frame's work. */
  frames(budget = 6, max = 600) { let n = 0, worst = 0, total = 0; while (buildings.busy() && n < max) { const t0 = performance.now(); buildings.update(n / 60, { eye: eyeOf(), budget }); const dt = performance.now() - t0; worst = Math.max(worst, dt); total += dt; n++; } return { frames: n, worstMs: +worst.toFixed(1), totalMs: +total.toFixed(1) }; },
  flush: () => buildings.flush({ eye: eyeOf() }),
  /** As frames go by (the worker answering between them): frames until done, the longest frame's work, the time. */
  async framesLive(budget = 6, max = 600) {
    const t0 = performance.now(); let n = 0, worst = 0;
    while (buildings.busy() && n < max) { await new Promise((r) => requestAnimationFrame(r)); const a = performance.now(); buildings.update(performance.now() / 1000, { eye: eyeOf(), budget }); worst = Math.max(worst, performance.now() - a); n++; }
    return { frames: n, worstMs: +worst.toFixed(1), totalMs: +(performance.now() - t0).toFixed(0) };
  },
  worker: () => buildings.worker(),
  solution: () => buildings.solution(),
  target: () => target.toArray(),
  draw,
  walk(spec) { if (!spec) { stopWalk(); draw(); return null; } startWalk(spec); draw(); return spec; },
  spot: lookout,
  walkFrom(kind) { const sp = lookout(kind); if (sp) { startWalk(sp); draw(); } return sp; },
  stepWalk(keys, seconds) { for (const k of keys) walker.keys.add(k); for (let i = 0; i < Math.round(seconds * 30); i++) stepWalker(1 / 30); walker.keys.clear(); draw(); return { feet: walker.feet, inside: buildings.nav.inside(walker.feet) }; },
  setTime(t) { labTime = t; draw(); },
  /** Town mode: show a town (level, arch 'v' | 's', port, rooms), grow it, look at its houses. */
  town: (o) => { const r = showTown(o); draw(); return r; },
  grow: (level) => { const r = growTown(level); return r; },
  townSpot, pierSpot,
  places: () => buildings.places(),
  townInfo: () => ({ ...town, st: undefined, keys: town.keys.size, lots: town.lots.map((l) => ({ id: l.id, use: l.use, beside: l.beside, cells: l.cells.length, front: l.front })) }),
  /** What the frame costs from where the camera is: draw calls and triangles (with and without the shadow pass),
   *  and the visible meshes of the houses by kind (a merged chunk, a house of its own, an inside, a mover). */
  census() {
    const kinds = {};
    buildings.group.traverse((o) => { if (!o.isMesh || !o.visible) return; let p = o, v = true; while (p) { if (!p.visible) v = false; p = p.parent; } if (!v) return; const k = (o.parent?.name ?? '').split(' ')[0] || o.name; kinds[k] = (kinds[k] ?? 0) + 1; });
    draw();
    const withShadow = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    renderer.shadowMap.enabled = false; draw();
    const noShadow = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    renderer.shadowMap.enabled = true; draw();
    return { withShadow, noShadow, kinds };
  },
  ready: true,
};
