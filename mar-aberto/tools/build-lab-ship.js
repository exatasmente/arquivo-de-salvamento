// The ships' lab (build-lab.html?ship): a ship from a design on calm water, the designs of the brief, the volume
// shown as cells one adds to and takes from by clicking, parts placed the same way, the boom and the wheel moved by
// hand, a walk aboard (V) and window.shipLab for the screenshot tools.
import * as T from '../vendor/three/three.module.js';
import { createShip, createShipGhost, linesOf, shipCellBox } from '../src/build/ship/index.js';
import { PARTS, flaw, shipOf } from '../src/world/ship.js';
import { DESIGNS } from './build-ship-designs.js';
import { useSea } from '../src/world/island.js';

const LOOKS = {
  golden: { label: 'hora dourada', toon: false, sky: ['#5b4fd0', '#ff7fb0', '#ffc27a'], sun: '#ffd9a8', skyLight: '#ffd6e8', groundLight: '#6a5a8a', hemi: 1.1, key: 3.2, fog: '#ffb890', sea: '#22b8c0', tone: T.NeutralToneMapping },
  cel: { label: 'dia (cel com tinta)', toon: true, sky: ['#4fb6f0', '#9fe0ff', '#e9fbff'], sun: '#ffffff', skyLight: '#e0f6ff', groundLight: '#7a8ad0', hemi: 1.4, key: 2.6, fog: '#c9f0ff', sea: '#38c4e0', outline: '#1f2954', tone: T.NoToneMapping },
};

// ---- the designs of the brief --------------------------------------------------------------------------------------
/** A design from stations stern → bow: [width, levels], cabins [[i, l, width]], parts [[kind, i, l, j]]. */
// (the designs, and the great ships, live in build-ship-designs.js so the tests can load them)

// ---- page --------------------------------------------------------------------------------------------------------
const ui = document.getElementById('ui');
ui.innerHTML = `
  <div><b>Navios</b> · <a href="?" style="color:#e9a23b">← casas</a> · clique num bloco: põe · direito/shift: tira · arrastar: gira</div>
  <div id="designs"></div><div id="tools"></div><div id="looks"></div>
  <div><button id="walkb">andar (V)</button> <button id="cellsb">volume</button> <span id="walkinfo"></span></div>
  <div>G: fantasma do estaleiro (a mudança aparece antes; Enter constrói)</div>
  <label>retranca <input id="boom" type="range" min="-90" max="90" value="0"></label>
  <label>leme <input id="rud" type="range" min="-100" max="100" value="0"></label>
  <label>vela <input id="sail" type="range" min="0" max="100" value="100"></label>
  <label>semente <input id="seed" type="number" value="7" style="width: 6em"></label>
  <div id="stats"></div>`;
const canvas = document.getElementById('c');
const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.outputColorSpace = T.SRGBColorSpace;
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(42, 1, 0.05, 900);
const hemi = new T.HemisphereLight(0xffffff, 0x666666, 1);
const sun = new T.DirectionalLight(0xffffff, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 220 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(hemi, sun, sun.target);

const state = { look: 'golden', seed: 7, name: 'starter', design: null, tool: 'h', boom: 0, rudder: 0, sail: 1, cells: false, t: 0 };
useSea(state.seed);
let yaw = 2.35, pitch = 0.32, dist = 22;
const target = new T.Vector3(0, 2.5, 0);

function makeKit(look) {
  const L = LOOKS[look];
  const ramp = new T.DataTexture(new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]), 3, 1);
  ramp.minFilter = ramp.magFilter = T.NearestFilter; ramp.needsUpdate = true;
  const cache = new Map();
  const ink = L.toon ? new T.ShaderMaterial({
    side: T.BackSide,
    uniforms: { uColor: { value: new T.Color(L.outline) }, uWidth: { value: 0.0018 } },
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
      const glass = o.glass ? { transparent: true, opacity: 0.7, depthWrite: true } : {};
      const m = L.toon ? new T.MeshToonMaterial({ color, gradientMap: ramp, ...em, ...glass })
        : new T.MeshStandardMaterial({ color, roughness: o.glass ? 0.25 : 0.82, metalness: 0, ...em, ...glass });
      cache.set(k, m);
      return m;
    },
    shadow(mesh) { mesh.castShadow = true; mesh.receiveShadow = true; },
    outline(mesh) {
      if (!ink) return;
      const g = mesh.geometry;
      if (!g.attributes.smoothNormal) g.setAttribute('smoothNormal', g.attributes.normal);
      const o = new T.Mesh(g, ink); o.raycast = () => {}; o.castShadow = false; mesh.add(o);
    },
  };
}

// ---- sea and sky ---------------------------------------------------------------------------------------------------
let sea = null, sky = null, kit = null, ship = null, ghost = null;
function buildWorld() {
  const L = LOOKS[state.look];
  for (const o of [sea, sky]) if (o) { scene.remove(o); o.geometry.dispose(); }
  const g = new T.PlaneGeometry(700, 700, 140, 140).rotateX(-Math.PI / 2);
  sea = new T.Mesh(g, new T.MeshStandardMaterial({ color: L.sea, transparent: true, opacity: 0.78, roughness: 0.35, metalness: 0 }));
  sea.receiveShadow = true;
  sea.renderOrder = 1;
  sky = new T.Mesh(new T.SphereGeometry(500, 32, 16), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    uniforms: { uTop: { value: new T.Color(L.sky[0]) }, uMid: { value: new T.Color(L.sky[1]) }, uLow: { value: new T.Color(L.sky[2]) } },
    vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uTop, uMid, uLow; varying vec3 vP; void main() { float y = normalize(vP).y; vec3 c = y > 0.2 ? mix(uMid, uTop, smoothstep(0.2, 0.8, y)) : mix(uLow, uMid, smoothstep(-0.05, 0.2, y)); gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}',
  }));
  scene.add(sea, sky);
  hemi.color.set(L.skyLight); hemi.groundColor.set(L.groundLight); hemi.intensity = L.hemi;
  sun.color.set(L.sun); sun.intensity = L.key;
  scene.fog = new T.Fog(L.fog, 120, 600);
  renderer.toneMapping = L.tone;
}
function placeSun() {
  const a = 3.75, e = 0.55;
  sun.position.set(target.x + Math.cos(a) * Math.cos(e) * 80, Math.sin(e) * 80, target.z + Math.sin(a) * Math.cos(e) * 80);
  sun.target.position.copy(target);
}

// ---- stand-in sails and a dinghy (the WORLD builder's cloth and boat hang on the same anchors in the game) -----------
const sailMat = new T.MeshStandardMaterial({ color: '#fbf3e4', side: T.DoubleSide, roughness: 0.9 });
let sailGroup = null;
function sailMesh(s) {
  // a sail as a gently bellied patch over its corners (a triangle, or a gaff sail's four)
  const pts = s.throat ? [s.tack, s.throat, s.peak, s.clew] : [s.tack, s.head, s.clew];
  const quad = pts.length === 4, N = 10, pos = [], idx = [];
  const P = (u, v) => {
    // u along the foot (0 luff → 1 leech), v up
    let p;
    if (quad) { const a = lerp(pts[0], pts[3], u), b = lerp(pts[1], pts[2], u); p = lerp(a, b, v); }
    else { const a = lerp(pts[0], pts[2], u), b = pts[1]; p = lerp(a, b, v); }
    const belly = 0.09 * Math.sin(Math.PI * u) * (1 - 0.6 * v) * dist3(pts[0], pts[pts.length - 1]);
    return [p[0] + belly, p[1], p[2]];
  };
  for (let a = 0; a <= N; a++) for (let b = 0; b <= N; b++) pos.push(...P(a / N, b / N));
  for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { const k = a * (N + 1) + b; idx.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2); }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new T.Mesh(g, sailMat); m.castShadow = true;
  return m;
}
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function hangSails() {
  if (sailGroup) { sailGroup.parent?.remove(sailGroup); }
  sailGroup = new T.Group();
  if (!ship?.anchors || state.sail < 0.05) return;
  for (const m of ship.anchors.masts) for (const s of m.sails) {
    const mesh = sailMesh(s);
    if (s.frame === 'boom') { const pivot = ship.group.children.filter((c) => c.name === 'boom')[ship.anchors.masts.indexOf(m)]; pivot?.add(mesh); sailGroup.add(new T.Object3D()); mesh.userData.sail = true; }
    else sailGroup.add(mesh);
  }
  ship.group.add(sailGroup);
}
function clearBoomSails() { for (const c of ship?.group.children ?? []) if (c.name === 'boom') for (const k of [...c.children]) if (k.userData.sail) c.remove(k); }
function dinghy() {
  // a small clinker boat hung in the davits (in the game the WORLD builder's dinghy hangs on the same anchor)
  const g = new T.Group(), A = ship?.anchors?.davit;
  if (!A) return g;
  const LEN = Math.min(3.0, Math.max(2.2, A.length ?? 2.8)), NS = 14, NK = 6, pos = [], idx = [];
  for (let s = 0; s <= NS; s++) {
    const t = s / NS, z = -LEN / 2 + t * LEN;
    const w = 0.62 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.04)), 0.55) * (t > 0.85 ? 1 - (t - 0.85) * 1.2 : 1);
    const top = 0.18 + 0.12 * (1 - t) ** 2, bot = -0.3 + 0.12 * (1 - Math.sin(Math.PI * t));
    for (let k = 0; k <= NK; k++) { const a = (k / NK) * Math.PI; pos.push(Math.cos(a) * w * (k === 0 || k === NK ? 1 : 1), top - (top - bot) * Math.sin(a) ** 0.8 * (k > 0 && k < NK ? 1 : 0), z); }
  }
  for (let s = 0; s < NS; s++) for (let k = 0; k < NK; k++) { const a = s * (NK + 1) + k, b = a + NK + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const hull = new T.Mesh(geo, kit.mat('#f4efe4')); hull.material.side = T.DoubleSide; hull.castShadow = true; g.add(hull);
  const seat = new T.Mesh(new T.BoxGeometry(1.1, 0.05, 0.22), kit.mat('#c89a6a')); seat.position.set(0, 0.05, 0.1); g.add(seat);
  g.position.set(...A.hang);
  if (A.heading === 'across') g.rotation.y = Math.PI / 2;
  return g;
}

// ---- the volume: the design's cells as boxes one clicks on -------------------------------------------------------------
let cellsGroup = null;
const cellMat = { h: new T.MeshBasicMaterial({ color: '#ffcc66', transparent: true, opacity: 0.18, depthWrite: false }), c: new T.MeshBasicMaterial({ color: '#66ccff', transparent: true, opacity: 0.22, depthWrite: false }) };
const edgeMat = new T.LineBasicMaterial({ color: '#1b1420', transparent: true, opacity: 0.5 });
function cellBox(i, l, j) {
  // where a cell of the design shows: the lofted ship's stations along, levels up from the floor of the hold
  return shipCellBox(state.design, ship.solution(), [i, l, j]);
}
function showCells() {
  if (cellsGroup) { scene.remove(cellsGroup); cellsGroup.traverse((o) => o.geometry?.dispose()); cellsGroup = null; }
  if (!state.cells || !ship?.solution()) return;
  cellsGroup = new T.Group();
  for (const [k, v] of Object.entries(state.design.cells)) {
    const [i, l, j] = k.split(',').map(Number), b = cellBox(i, l, j);
    const geo = new T.BoxGeometry(1.48, b.y1 - b.y0 - 0.02, 1.78);
    const m = new T.Mesh(geo, cellMat[v]);
    m.position.set(b.x, (b.y0 + b.y1) / 2, b.z);
    m.userData.cell = [i, l, j];
    const e = new T.LineSegments(new T.EdgesGeometry(geo), edgeMat); m.add(e);
    cellsGroup.add(m);
  }
  scene.add(cellsGroup);
}

// ---- loading -------------------------------------------------------------------------------------------------------------
let dinghyObj = null;
function rebuild() {
  kit = makeKit(state.look);
  ship?.dispose(); if (ship) scene.remove(ship.group);
  ship = createShip(T, kit, { seed: state.seed, worker: new URLSearchParams(location.search).has('worker') ? 'auto' : false, detail: new URLSearchParams(location.search).has('low') ? 'low' : 'high' });
  scene.add(ship.group);
  if (ghost) { scene.remove(ghost.group); ghost.dispose(); }
  ghost = createShipGhost(T, kit, { seed: state.seed });
  if (ghost.group) scene.add(ghost.group);
  // (after a frame, once the scene's look is in place: the ghost's shaders are made for it)
  if (!new URLSearchParams(location.search).has('cold')) { const g = ghost; requestAnimationFrame(() => requestAnimationFrame(() => g.warm(renderer, camera))); }
  setDesign(state.design);
}
function setDesign(d) {
  state.design = d;
  const t0 = performance.now();
  ship.set(d, { now: true });
  ship.lines = linesOf(d, ship.solution());
  const ms = performance.now() - t0;
  clearBoomSails(); hangSails();
  if (dinghyObj) ship.group.remove(dinghyObj);
  dinghyObj = dinghy(); ship.group.add(dinghyObj);
  showCells();
  const s = ship.solution(), why = flaw(d), info = shipOf(d);
  document.getElementById('stats').textContent = [
    `${state.name} · ${info.length.toFixed(1)} m × ${info.beam.toFixed(1)} m · calado ${info.draft} m · ${s.decks} conv.`,
    `proa ${s.bow} · popa ${s.stern} · ${s.rig.kind}${s.rig.cut ? ' ' + s.rig.cut : ''}${s.rig.sprit ? ' + gurupés' : ''} · amurada ${s.rail}`,
    `${s.rooms.length} compartimentos · ${s.houses.length} casarias · defeito: ${why ?? 'nenhum'}`,
    `set ${ms.toFixed(1)} ms (resolver ${ship.stats.solveMs.toFixed(1)} · desenhar ${ship.stats.drawMs.toFixed(1)}) · ${ship.stats.triangles} triângulos`,
  ].join('\n');
  ship.update(state.t, { eye: [camera.position.x, camera.position.y, camera.position.z], state: shipState() });
}
function load(name) { state.name = name; state.design = DESIGNS[name].d(); setDesign(state.design); frameShip(); }
function frameShip() { const b = ship.bounds; dist = Math.max(14, b.length * 1.7); target.set(0, Math.min(6, b.max[1] * 0.3), 0); }
const shipState = () => ({ boom: state.boom, rudder: state.rudder, sail: state.sail, throttle: 0.5 });

// ---- ui -------------------------------------------------------------------------------------------------------------------
function buttons(id, items, onClick, isOn) {
  const el = document.getElementById(id); el.innerHTML = '';
  for (const [k, label] of items) { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { onClick(k); buttons(id, items, onClick, isOn); }; if (isOn(k)) b.classList.add('on'); el.appendChild(b); }
}
const refreshUi = () => {
  buttons('designs', Object.entries(DESIGNS).map(([k, v]) => [k, v.label]), load, (k) => state.name === k);
  buttons('tools', [['h', 'casco'], ['c', 'cabine'], ...Object.entries(PARTS).map(([k, v]) => [k, v.name])], (k) => { state.tool = k; if (!state.cells) { state.cells = true; showCells(); } }, (k) => state.tool === k);
  buttons('looks', Object.entries(LOOKS).map(([k, v]) => [k, v.label]), (k) => { state.look = k; buildWorld(); rebuild(); }, (k) => state.look === k);
};
for (const [id, f] of [['boom', (v) => { state.boom = (v * Math.PI) / 180; }], ['rud', (v) => { state.rudder = v / 100; }], ['sail', (v) => { state.sail = v / 100; clearBoomSails(); hangSails(); }]]) document.getElementById(id).oninput = (e) => f(+e.target.value);
document.getElementById('seed').onchange = (e) => { state.seed = +e.target.value; useSea(state.seed); rebuild(); };
document.getElementById('cellsb').onclick = () => { state.cells = !state.cells; document.getElementById('cellsb').classList.toggle('on', state.cells); showCells(); };

// clicking the volume
const ray = new T.Raycaster();
function edit(e, remove) {
  if (!cellsGroup) return;
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const hit = ray.intersectObjects(cellsGroup.children, false)[0];
  if (!hit) return;
  const [i, l, j] = hit.object.userData.cell, d = structuredClone(state.design), k = `${i},${l},${j}`;
  if (remove) { delete d.cells[k]; d.parts = d.parts.filter((p) => p.at.join(',') !== k); }
  else if (state.tool === 'h' || state.tool === 'c') {
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    const a = Math.abs(n.x) > 0.5 ? [0, 0, Math.sign(n.x)] : Math.abs(n.y) > 0.5 ? [0, Math.sign(n.y), 0] : [-Math.sign(n.z), 0, 0];
    d.cells[`${i + a[0]},${l + a[1]},${j + a[2]}`] = state.tool;
  } else {
    d.parts = d.parts.filter((p) => p.at.join(',') !== k && !(PARTS[state.tool].many === 1 && p.kind === state.tool));
    d.parts.push({ kind: state.tool, at: [i, l, j] });
  }
  if (flaw(d) === 'apart' || flaw(d) === 'empty' || flaw(d) === 'small' || flaw(d) === 'big') return;
  applyOrGhost(d, [k]);
}
// with G on, a change shows first as the shipyard's ghost (green: it can be built; red: not), Enter builds it
function applyOrGhost(d, changed) {
  if (state.ghostMode) { state.pending = d; ghost.group.position.copy(ship.group.position); ghost.show(d, !flaw(d), { changed }); ship.group.visible = true; return; }
  ghost?.hide(); setDesign(d);
}

// ---- the camera and the walk ----------------------------------------------------------------------------------------------
let drag = null, moved = 0;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; moved = 0; });
canvas.addEventListener('pointermove', (e) => { if (!drag || walker.on) return; const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; moved += Math.abs(dx) + Math.abs(dy); yaw -= dx * 0.006; pitch = Math.max(-0.4, Math.min(1.45, pitch + dy * 0.006)); drag = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => { if (moved < 5 && !walker.on) edit(e, e.button === 2 || e.shiftKey); drag = null; });
canvas.addEventListener('wheel', (e) => { dist = Math.min(220, Math.max(3, dist * (1 + Math.sign(e.deltaY) * 0.1))); e.preventDefault(); }, { passive: false });
const walker = { on: false, feet: [0, 1, 0], yaw: 0, pitch: 0, keys: new Set() };
function startWalk(at, yawW = 0) { walker.on = true; walker.feet = at.slice(); walker.yaw = yawW; walker.pitch = -0.08; camera.fov = 70; camera.updateProjectionMatrix(); document.getElementById('walkb').classList.add('on'); }
function stopWalk() { walker.on = false; camera.fov = 42; camera.updateProjectionMatrix(); document.getElementById('walkb').classList.remove('on'); document.exitPointerLock?.(); }
document.getElementById('walkb').onclick = () => (walker.on ? stopWalk() : startWalk(ship.anchors.helm?.at ?? [0, 1, 0]));
addEventListener('keydown', (e) => {
  if (e.key === 'g' || e.key === 'G') { state.ghostMode = !state.ghostMode; if (!state.ghostMode) { ghost.hide(); state.pending = null; } return; }
  if (e.key === 'Enter' && state.pending) { const d = state.pending; state.pending = null; ghost.hide(); setDesign(d); return; }
  if (e.key === 'v' || e.key === 'V') { walker.on ? stopWalk() : startWalk(ship.anchors.helm?.at ?? [0, 1, 0]); return; } walker.keys.add(e.key.toLowerCase()); });
addEventListener('keyup', (e) => walker.keys.delete(e.key.toLowerCase()));
document.addEventListener('mousemove', (e) => { if (!walker.on || document.pointerLockElement !== canvas) return; walker.yaw -= e.movementX * 0.0025; walker.pitch = Math.max(-1.3, Math.min(1.3, walker.pitch - e.movementY * 0.0025)); });
canvas.addEventListener('click', () => { if (walker.on) canvas.requestPointerLock?.(); });
function stepWalker(dt) {
  const k = walker.keys, f = (k.has('w') ? 1 : 0) - (k.has('s') ? 1 : 0), s = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0);
  const sp = 2.2 * dt, fx = -Math.sin(walker.yaw), fz = -Math.cos(walker.yaw);
  const next = [walker.feet[0] + (fx * f + Math.cos(walker.yaw) * s) * sp, walker.feet[1], walker.feet[2] + (fz * f - Math.sin(walker.yaw) * s) * sp];
  walker.feet = ship.nav.step(walker.feet, next, { t: state.t });
  const info = ship.nav.inside(walker.feet);
  document.getElementById('walkinfo').textContent = `${walker.feet.map((v) => v.toFixed(2)).join(' ')} ${info ? info.use + ' ' + info.level : walker.feet.off ? 'fora' : 'convés'}`;
}

function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);
let last = performance.now();
function draw() {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  state.t += dt;
  if (walker.on) {
    stepWalker(dt);
    camera.position.set(walker.feet[0], walker.feet[1] + 1.62, walker.feet[2]);
    camera.rotation.set(walker.pitch, walker.yaw, 0, 'YXZ');
    // below the waterline the sea's plane would cut through the room: the game must hide it there too
    if (sea) sea.visible = !(ship.nav.inside(walker.feet)?.room !== undefined && walker.feet[1] < 0.6);
  } else {
    if (sea) sea.visible = true;
    camera.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * dist, target.y + Math.sin(pitch) * dist, target.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt(target);
  }
  placeSun();
  ship?.update(state.t, { eye: [camera.position.x, camera.position.y, camera.position.z], state: shipState() });
  renderer.render(scene, camera);
}
function loop() { draw(); requestAnimationFrame(loop); }

buildWorld();
resize();
refreshUi();
state.design = DESIGNS.starter.d();
rebuild();
frameShip();
loop();

const VIEWS = {
  quarter: () => { stopWalk(); yaw = 2.45; pitch = 0.2; },
  beam: () => { stopWalk(); yaw = Math.PI / 2; pitch = 0.06; },
  bow: () => { stopWalk(); yaw = Math.PI - 0.3; pitch = 0.12; },   // the bow is at -z
  stern: () => { stopWalk(); yaw = 0.3; pitch = 0.14; },
  above: () => { stopWalk(); yaw = 2.0; pitch = 1.2; },
};
window.shipLab = {
  ready: true,
  DESIGNS, state, load, setDesign,
  view(name, k = 1) { VIEWS[name](); frameShip(); dist *= k; draw(); },
  look(l) { state.look = l; buildWorld(); rebuild(); refreshUi(); },
  set(o) { Object.assign(state, o); clearBoomSails(); hangSails(); draw(); },
  walk(at, yawW = 0, pitchW = -0.08) { startWalk(at, yawW); walker.pitch = pitchW; draw(); },
  move(dx, dz, n = 30) { const out = []; for (let i = 0; i < n; i++) { const next = [walker.feet[0] + dx / n, walker.feet[1], walker.feet[2] + dz / n]; walker.feet = ship.nav.step(walker.feet, next, { t: state.t }); out.push(walker.feet.slice()); } draw(); return out; },
  feet: () => walker.feet.slice(),
  /** Where to stand to look along a cabin ('cabin') or a hold ('hold'): its aft end, facing forward. */
  inside(kind) {
    // ('wheel': where one stands at the wheel, looking ahead)
    // ('wheel:<yaw>:<pitch>:<back>': the same, turned, tilted and stepped back that far)
    if (kind.startsWith('wheel')) {
      const w = ship.fittings.find((f) => f.kind === 'wheel'), [, yaw = 0, pitch = -0.05, back = 0] = kind.split(':').map(Number);
      if (!w) return null;
      const at = back ? ship.nav.step(w.stand, [w.stand[0], w.stand[1], w.stand[2] + back]) : w.stand;
      return { at, yaw, pitch };
    }
    const plan = ship.nav.plan, uses = kind === 'hold' ? ['hold', 'engine'] : kind === 'engine' ? ['engine'] : ['living', 'aft', 'fore'];
    const rooms = plan.rooms.filter((r) => !r.void && uses.includes(r.use)).sort((a, b) => (b.z1 - b.z0) - (a.z1 - a.z0) || b.furniture.length - a.furniture.length);
    for (const r of rooms) for (const dz of [0.35, 0.6, 0.9, 1.2]) for (const x of [0, 0.3, -0.3, 0.6, -0.6]) {
      const b = ship.nav.land(x, r.z1 - dz, r.y);
      if (b && b.area.kind === 'room' && b.area.room.id === r.id && Math.abs(b.x - x) < 0.01) return { at: [b.x, b.y, b.z], yaw: 0, pitch: -0.12, room: r.id };
    }
    return null;
  },
  /** What the last frame cost the renderer: draw calls and triangles (shadow passes included). */
  info() { draw(); const r = renderer.info.render; return { calls: r.calls, triangles: r.triangles }; },
  /** The frames' worst gap (ms) while fn runs and until the ship is no longer busy (the worker's solve, then its meshes). */
  async frameWorst(fn, settle = 300) {
    let worst = 0, prev = performance.now(), on = true;
    const tick = () => { const t = performance.now(); worst = Math.max(worst, t - prev); prev = t; if (on) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const t0 = performance.now(), callMs = await fn();
    while (ship.busy() || ship.insideBusy()) await new Promise((r) => setTimeout(r, 5));
    const doneMs = performance.now() - t0;
    await new Promise((r) => setTimeout(r, settle));
    on = false;
    return { callMs, doneMs, worst };
  },
  ship: () => ship, solution: () => ship.solution(), anchors: () => ship.anchors, stats: () => ({ ...ship.stats }),
  cells(on) { state.cells = on; showCells(); draw(); },
  draw,
  /** The ghost of a whole design (its unreachable cells in red); → the main thread's ms for show(). */
  ghostOf(d, ok = true) { const t0 = performance.now(); ghost.show(d, ok, { changed: [] }); const ms = performance.now() - t0; draw(); return ms; },
  ghostBusy: () => ghost.busy(), ghostIssues: () => ghost.issues(),
  ghostOff() { ghost.hide(); draw(); },
  ghost(cells, on = true) { const d = structuredClone(state.design); for (const c of cells) d.cells[c] = 'h'; const t0 = performance.now(); ghost.show(d, !flaw(d), { changed: cells }); const ms = performance.now() - t0; if (!on) ghost.hide(); draw(); return ms; },
  click(cell, tool = 'h', remove = false) { const d = structuredClone(state.design); const k = cell.join(','); if (remove) delete d.cells[k]; else if (tool === 'h' || tool === 'c') d.cells[k] = tool; else d.parts.push({ kind: tool, at: cell }); const t0 = performance.now(); ship.set(d); const ms = performance.now() - t0; state.design = d; return ms; },
};
