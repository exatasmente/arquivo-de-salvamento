// The stations of a sea (rules.js `state.stations`): the fire ring with its logs (station 1 is the home fire), a
// carpenter's bench, a beehive kiln, a loom, a forge with its bellows, a shipyard's slip and a trading post, each modelled in the videos' manner (chamfered
// boxes, faceted rounds, the two palettes of the day) and set on the ground where the state puts it, turned by its yaw.
// What burns (the fire, the kiln's mouth, the forge's coals) glows, more at night, and lends the world a lamp.
//
//   const st = createStations(kit, scene, walker);  st.set(state.stations);  st.at(origin, dir, reach) → id | null
import { groundY, terrainY } from '../world/island.js';
import { nodesNear } from '../world/nodes.js';
import { parts, glowSprite, createFire } from './places.js';
import { yardWorks } from './yardworks.js';

const C = {
  wood: ['#a8765a', '#c89a72'], woodL: ['#d8b48a', '#e8c49a'], woodD: ['#6e4a3a', '#8a6252'], iron: ['#3a3846', '#4a4c66'],
  steel: ['#8a8ea0', '#aab0c8'], brick: ['#c0604a', '#d8785a'], brickD: ['#a04a3a', '#b8604a'], stone: ['#b9a7c9', '#a8b8ff'],
  stoneD: ['#9a8aaa', '#8a9ae0'], leather: ['#8a4a32', '#a85e40'], soot: ['#3a3038', '#4a4250'], clay: ['#d8906a', '#e8a07a'],
  warp: ['#f4ecd8', '#ffffff'], weave: ['#3f8fd0', '#4aa0f0'], weave2: ['#ff6f61', '#ff7a6a'], straw: ['#e8cc84', '#f4d898'],
};
/** How far a look finds each kind (a sphere round its middle) and how high that middle is. */
const SHAPE = { fire: [1.3, 0.4], bench: [1.15, 0.6], kiln: [1.45, 0.9], loom: [1.1, 1.0], forge: [1.3, 0.7], yard: [1.3, 0.8], post: [1.5, 1.0] };

function bench(kit) {
  const B = parts(kit), T = kit.T, H = 0.86;
  B.box(1.9, 0.12, 0.62, 0, H - 0.12, 0, C.woodL);
  B.box(1.9, 0.04, 0.08, 0, H - 0.16, 0.27, C.wood);
  for (const [x, z] of [[-0.8, -0.22], [0.8, -0.22], [-0.8, 0.22], [0.8, 0.22]]) B.add(B.bevelBox(0.1, H - 0.12, 0.1, 0.02), B.m4(x, (H - 0.12) / 2, z, 0, z * 0.25, x * -0.04), C.wood);
  B.box(1.5, 0.08, 0.06, 0, 0.18, -0.22, C.wood); B.box(1.5, 0.08, 0.06, 0, 0.18, 0.22, C.wood);
  B.box(0.06, 0.08, 0.44, -0.8, 0.18, 0, C.wood); B.box(0.06, 0.08, 0.44, 0.8, 0.18, 0, C.wood);
  // a shelf of boards under it
  for (let i = 0; i < 4; i++) B.box(1.3, 0.04, 0.12, 0, 0.23, -0.18 + i * 0.12, i % 2 ? C.woodL : C.wood);
  // the vise at one end: two jaws and a screw
  B.box(0.08, 0.22, 0.24, 0.98, H - 0.2, 0.18, C.wood); B.cyl(0.02, 0.02, 0.36, 6, 1.06, H - 0.12, 0.18, C.iron, 0, Math.PI / 2);
  B.add(new T.CylinderGeometry(0.018, 0.018, 0.28, 5).rotateX(Math.PI / 2), B.m4(1.24, H - 0.12, 0.18), C.wood);
  // a saw, a plane and a mallet on the top; a board clamped; shavings
  B.box(0.55, 0.012, 0.14, -0.35, H, -0.12, C.steel, 0.25); B.box(0.12, 0.05, 0.05, -0.62, H + 0.01, -0.2, C.woodD, 0.25);
  B.box(0.24, 0.07, 0.08, 0.25, H, 0.1, C.woodD, -0.3); B.cyl(0.015, 0.015, 0.06, 5, 0.25, H + 0.07, 0.1, C.wood);
  B.cyl(0.05, 0.05, 0.14, 7, 0.55, H + 0.05, -0.16, C.woodD, 0, Math.PI / 2); B.cyl(0.015, 0.015, 0.26, 5, 0.55, H + 0.05, -0.04, C.wood, Math.PI / 2);
  B.box(0.9, 0.035, 0.2, 0.3, H, 0.2, C.woodL, 0.05);
  for (let i = 0; i < 9; i++) { const g = new T.TorusGeometry(0.05, 0.012, 3, 6, 4); B.add(g, B.m4(-0.4 + (i % 5) * 0.2 + (i > 4 ? 0.1 : 0), 0.02, 0.4 + (i % 3) * 0.08, i, Math.PI / 2), C.straw); }
  return { mesh: B.mesh('bench'), circles: [[0, 0, 0.75], [0.7, 0, 0.4], [-0.7, 0, 0.4]] };
}

function kiln(kit) {
  const B = parts(kit), T = kit.T;
  // the dome: courses of brick, each a ring a little smaller, faceted; an arched mouth to the front (+z)
  const courses = 7, R0 = 1.05;
  for (let i = 0; i < courses; i++) {
    const a0 = (i / courses) * Math.PI / 2, a1 = ((i + 1) / courses) * Math.PI / 2;
    const r0 = R0 * Math.cos(a0), r1 = R0 * Math.cos(a1), y0 = 0.15 + R0 * 1.15 * Math.sin(a0), y1 = 0.15 + R0 * 1.15 * Math.sin(a1);
    const g = new T.CylinderGeometry(r1, r0, y1 - y0, 12, 1, true, Math.PI * 0.12, Math.PI * 2 - (i < 3 ? Math.PI * 0.24 : 0));
    B.add(g, B.m4(0, (y0 + y1) / 2, 0, i < 3 ? 0 : i * 0.13), i % 2 ? C.brick : C.brickD);
  }
  B.cyl(R0 + 0.12, R0 + 0.18, 0.18, 12, 0, 0, 0, C.stoneD);
  // the inside, dark, so the mouth reads as a hollow
  B.add(new T.SphereGeometry(R0 * 0.92, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.1, 1), B.m4(0, 0.15, 0), C.soot);
  // the mouth's arch of bricks and its sill
  for (let k = 0; k <= 6; k++) { const a = Math.PI * (k / 6); B.add(B.bevelBox(0.16, 0.12, 0.2, 0.02), B.m4(Math.cos(a) * 0.36, 0.5 + Math.sin(a) * 0.3, R0 * 0.97, 0, 0, a - Math.PI / 2), C.brickD); }
  B.box(0.86, 0.1, 0.3, 0, 0.12, R0 + 0.05, C.stone);
  // the chimney on the crown, and a stack of split wood beside
  B.cyl(0.16, 0.2, 0.42, 8, 0, 0.15 + R0 * 1.15 - 0.05, 0, C.brickD); B.cyl(0.2, 0.2, 0.06, 8, 0, 0.15 + R0 * 1.15 + 0.36, 0, C.stoneD);
  for (let i = 0; i < 7; i++) B.add(new T.CylinderGeometry(0.07, 0.07, 0.6, 6).rotateX(Math.PI / 2), B.m4(1.45 + (i % 3) * 0.15 - (i > 4 ? -0.07 : 0), 0.08 + Math.floor(i / 3) * 0.13, 0.3, i * 0.6), i % 2 ? C.wood : C.woodD);
  const mesh = B.mesh('kiln', { flat: true });
  // the glow in the mouth: a disc of embers, brighter at night
  const ember = new T.MeshBasicMaterial({ color: new T.Color('#ff6a2a') });
  const mouth = new T.Mesh(new T.CircleGeometry(0.3, 12, 0, Math.PI), ember);
  mouth.position.set(0, 0.48, R0 * 0.99);
  const mouthLow = new T.Mesh(new T.PlaneGeometry(0.6, 0.3), ember); mouthLow.position.set(0, 0.33, R0 * 0.99);
  const glow = glowSprite(T, '#ff8a3a', 2.4, 0.4, { fog: false }); glow.position.set(0, 0.5, R0 * 1.15);
  return { mesh, extra: [mouth, mouthLow, glow], ember, glow, glowAt: [0, 0.6, R0 * 1.3], power: 16, circles: [[0, 0, R0 + 0.15], [1.5, 0.3, 0.45]] };
}

function loom(kit) {
  const B = parts(kit), T = kit.T, W = 1.3, H = 1.7;
  // two uprights on feet, the top beam and the cloth beam, a cross bar
  for (const s of [-1, 1]) {
    B.box(0.1, H, 0.1, s * W / 2, 0, 0, C.wood);
    B.box(0.12, 0.08, 0.8, s * W / 2, 0, 0, C.woodD);
  }
  B.cyl(0.06, 0.06, W + 0.2, 8, -(W + 0.2) / 2, H - 0.12, 0, C.woodD, 0, Math.PI / 2);
  B.cyl(0.07, 0.07, W + 0.1, 8, -(W + 0.1) / 2, 0.55, 0.06, C.woodD, 0, Math.PI / 2);
  B.box(W, 0.05, 0.05, 0, 0.3, -0.2, C.wood);
  // the warp: threads from the top beam to the cloth beam
  for (let i = 0; i < 22; i++) { const x = -W / 2 + 0.1 + (i / 21) * (W - 0.2); B.box(0.008, H - 0.75, 0.008, x, 0.6, 0.02, C.warp); }
  // the cloth woven so far, in stripes, rolled on the beam
  for (let k = 0; k < 6; k++) B.box(W - 0.2, 0.07, 0.015, 0, 0.6 + k * 0.07, 0.035, k % 3 === 2 ? C.weave2 : k % 2 ? C.weave : C.warp);
  B.cyl(0.1, 0.1, W - 0.2, 10, -(W - 0.2) / 2, 0.55, 0.06, C.weave, 0, Math.PI / 2);
  // the heddle bar and the shuttle, a stool in front
  B.box(W - 0.1, 0.04, 0.04, 0, 1.12, 0.06, C.wood);
  B.add(new T.ConeGeometry(0.035, 0.42, 6).rotateZ(Math.PI / 2), B.m4(0.2, 0.98, 0.08), C.woodL);
  B.cyl(0.18, 0.2, 0.05, 8, 0, 0.42, 0.65, C.woodL);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; B.cyl(0.025, 0.03, 0.42, 5, Math.cos(a) * 0.12, 0, 0.65 + Math.sin(a) * 0.12, C.wood); }
  return { mesh: B.mesh('loom'), circles: [[0, 0, 0.75], [0, 0.65, 0.25]] };
}

function forge(kit) {
  const B = parts(kit), T = kit.T;
  // the hearth: a stone block with a firepot of coals, a hood and chimney over it
  B.box(1.3, 0.78, 0.95, 0, 0, 0, C.stone);
  for (let i = 0; i < 4; i++) B.box(1.34, 0.04, 0.99, 0, 0.18 + i * 0.18, 0, C.stoneD);
  B.cyl(0.32, 0.26, 0.1, 10, 0, 0.75, 0.05, C.soot);
  B.box(1.1, 0.06, 0.06, 0, 1.5, 0.4, C.iron);
  B.add(new T.CylinderGeometry(0.22, 0.62, 0.55, 4, 1, true).rotateY(Math.PI / 4), B.m4(0, 1.78, 0.05), C.soot);
  B.cyl(0.16, 0.18, 1.1, 8, 0, 2.02, 0.05, C.brickD);
  for (const s of [-1, 1]) B.box(0.06, 0.72, 0.06, s * 0.55, 0.78, 0.4, C.iron);
  // the bellows: two boards and a leather fold, its nozzle into the hearth's side, a handle
  const bel = new T.Group();
  {
    const P = parts(kit);
    P.add(new T.CylinderGeometry(0.02, 0.32, 0.9, 3, 1).rotateZ(Math.PI / 2).scale(1, 0.25, 1), P.m4(0, 0.06, 0), C.wood);
    P.add(new T.CylinderGeometry(0.02, 0.3, 0.86, 3, 1).rotateZ(Math.PI / 2).scale(1, 0.6, 0.95), P.m4(0, 0.17, 0), C.leather);
    P.add(new T.CylinderGeometry(0.02, 0.32, 0.9, 3, 1).rotateZ(Math.PI / 2).scale(1, 0.25, 1), P.m4(0, 0.29, 0), C.wood);
    P.cyl(0.04, 0.05, 0.34, 6, -0.6, 0.17, 0, C.iron, 0, Math.PI / 2);
    P.box(0.05, 0.05, 0.3, 0.55, 0.32, 0, C.woodD);
    bel.add(P.mesh('bellows'));
  }
  bel.position.set(-1.15, 0.52, 0.05);
  // the anvil on a stump, a hammer and tongs, a quench bucket
  B.cyl(0.24, 0.27, 0.55, 9, 1.25, 0, 0.6, C.woodD); B.cyl(0.22, 0.22, 0.02, 9, 1.25, 0.55, 0.6, C.woodL);
  B.box(0.42, 0.12, 0.18, 1.25, 0.57, 0.6, C.iron); B.box(0.24, 0.1, 0.12, 1.25, 0.69, 0.6, C.iron);
  B.add(new T.ConeGeometry(0.07, 0.24, 6).rotateZ(-Math.PI / 2), B.m4(1.58, 0.79, 0.6), C.iron);
  B.box(0.32, 0.16, 0.2, 1.24, 0.79, 0.6, C.iron);
  B.cyl(0.015, 0.015, 0.3, 5, 1.1, 0.8, 0.45, C.wood, 0, Math.PI / 2 - 0.2); B.box(0.1, 0.05, 0.05, 1.32, 0.86, 0.43, C.iron);
  B.cyl(0.2, 0.17, 0.36, 10, 1.1, 0, -0.4, C.wood); B.cyl(0.18, 0.18, 0.01, 10, 1.1, 0.3, -0.4, ['#2a5a7a', '#3a7aa8']);
  const mesh = B.mesh('forge', { flat: true });
  // the coals
  const ember = new T.MeshBasicMaterial({ color: new T.Color('#ff5a1a') });
  const coals = new T.Mesh(new T.IcosahedronGeometry(0.24, 0).scale(1, 0.3, 1), ember); coals.position.set(0, 0.86, 0.05);
  const glow = glowSprite(T, '#ff7a2a', 2.2, 0.4, { fog: false }); glow.position.set(0, 1.0, 0.05);
  return { mesh, extra: [bel, coals, glow], ember, glow, bellows: bel, glowAt: [0, 1.1, 0.2], power: 14, circles: [[0, 0, 0.8], [1.25, 0.6, 0.35], [-1.15, 0.05, 0.4], [1.1, -0.4, 0.25]] };
}

/**
 * A shipyard as a works (yardworks.js): the slip down into deep water with its staging, the shed with the mould loft,
 * the sawpit and the smith's corner, sheer legs, timber. The station's frame looks along -z down the slip; the shed
 * and the logs step round any tree that stands there.
 */
function yard(kit, st, y0) {
  const avoid = nodesNear(st.x, st.z, 40).filter((n) => n.kind === 'tree' || n.kind === 'palm' || n.kind === 'boulder').map((n) => [n.x, n.z, n.kind === 'boulder' ? 1.2 : 0.9]);
  return yardWorks(kit, st, y0, { avoid });
}

/**
 * The trading post (entreposto) that founds a settlement: a kiosk under a lean-to roof, a counter with a pair of
 * scales and a ledger, a sign board over it, crates and sacks of what comes in, a pole with a pennant. Its counter
 * looks along +z.
 */
function post(kit) {
  const B = parts(kit), T = kit.T;
  // four posts and the roof, higher at the front
  for (const [x, z, h] of [[-1.3, -0.9, 2.3], [1.3, -0.9, 2.3], [-1.3, 0.9, 2.7], [1.3, 0.9, 2.7]]) B.box(0.14, h, 0.14, x, 0, z, C.woodD);
  B.add(B.bevelBox(3.1, 0.08, 2.4, 0.03), B.m4(0, 2.62, 0, 0, 0.17), C.straw);
  // the back and the sides of boards
  B.box(2.6, 2.1, 0.08, 0, 0, -0.9, C.wood); for (const s of [-1, 1]) B.box(0.08, 1.2, 1.7, s * 1.3, 0, 0, C.woodL);
  // the counter and its top, the scales, a ledger, a lamp on the post
  B.box(2.5, 1.0, 0.5, 0, 0, 0.75, C.wood); B.box(2.6, 0.06, 0.62, 0, 1.0, 0.75, C.woodL);
  B.cyl(0.03, 0.03, 0.45, 6, -0.6, 1.06, 0.7, C.iron); B.box(0.5, 0.03, 0.03, -0.6, 1.5, 0.7, C.iron);
  for (const s of [-1, 1]) { B.cyl(0.005, 0.005, 0.25, 3, -0.6 + s * 0.24, 1.27, 0.7, C.iron); B.cyl(0.1, 0.08, 0.03, 8, -0.6 + s * 0.24, 1.25, 0.7, C.iron); }
  B.box(0.4, 0.04, 0.3, 0.4, 1.06, 0.72, ['#8a3a3a', '#a84848'], 0.15); B.box(0.36, 0.01, 0.26, 0.4, 1.1, 0.72, C.warp, 0.15);
  // the sign over the counter: a board with a painted anchor and scales
  B.box(1.8, 0.5, 0.06, 0, 2.0, 0.95, C.woodL);
  B.cyl(0.03, 0.03, 0.34, 6, -0.35, 1.95, 0.99, C.weave); B.add(new T.TorusGeometry(0.1, 0.025, 4, 10, Math.PI), B.m4(-0.35, 2.05, 0.99, 0, 0, Math.PI), C.weave);
  B.box(0.36, 0.03, 0.02, 0.35, 2.2, 0.99, C.weave2); B.box(0.03, 0.26, 0.02, 0.35, 2.06, 0.99, C.weave2);
  // crates and sacks beside it, a barrel
  B.box(0.6, 0.5, 0.6, 1.9, 0, 0.3, C.wood, 0.3); B.box(0.5, 0.4, 0.5, 1.95, 0.5, 0.3, C.woodL, -0.2);
  for (let i = 0; i < 3; i++) B.add(new T.SphereGeometry(0.28, 8, 6).scale(1, 0.75, 0.8), B.m4(-1.9 + i * 0.1, 0.2 + (i === 2 ? 0.35 : 0), 0.2 + i * 0.35 - (i === 2 ? 0.3 : 0)), C.straw);
  B.cyl(0.3, 0.3, 0.8, 9, 1.8, 0, -0.6, C.woodD);
  // the pole and its pennant (still: the flags of the piers are the ones that stream)
  B.cyl(0.05, 0.06, 4.2, 6, -1.75, 0, -1.1, C.woodD);
  B.add(new T.ConeGeometry(0.3, 1.2, 3).rotateZ(-Math.PI / 2).scale(1, 1, 0.08), B.m4(-1.15, 3.85, -1.1), C.weave2);
  return { mesh: B.mesh('post', { flat: true }), circles: [[0, 0, 1.4], [1.9, 0.3, 0.45], [-1.9, 0.4, 0.45], [1.8, -0.6, 0.35], [-1.75, -1.1, 0.12]] };
}

const MAKE = { bench, kiln, loom, forge, yard, post };

export function createStations(kit, scene, walker) {
  const T = kit.T;
  const group = new T.Group(); group.name = 'stations';
  scene.add(group);
  const shown = new Map();   // id -> { st, obj, key }
  let look = null, lamps = 0;
  const tmpV = new T.Vector3();

  function make(st) {
    const y = groundY(st.x, st.z) ?? 0;
    if (st.kind === 'fire') {
      const f = createFire(kit, [st.x, st.z]);
      const circles = [f.circle, ...f.logs];
      return { group: f.group, y, fire: f, circles, light: f.light, update: f.update, setLook: f.setLook, dispose: f.dispose };
    }
    const m = (MAKE[st.kind] ?? bench)(kit, st, y);
    const g = new T.Group(); g.name = `station-${st.id}`;
    g.position.set(st.x, y, st.z); g.rotation.y = st.yaw ?? 0;
    g.add(m.mesh); for (const e of m.extra ?? []) g.add(e);
    g.updateMatrixWorld(true);
    const world = (lx, lz) => { tmpV.set(lx, 0, lz).applyMatrix4(g.matrixWorld); return [tmpV.x, tmpV.z]; };
    const circles = (m.circles ?? []).map(([lx, lz, r]) => [...world(lx, lz), r]);
    let light = null;
    if (m.glowAt) { const p = new T.Vector3(...m.glowAt).applyMatrix4(g.matrixWorld); light = { pos: p, power: m.power, range: 12, color: '#ff8a40' }; }
    return {
      group: g, y, circles, light,
      update(t) {
        if (m.ember) m.ember.color.setRGB(1, 0.32 + 0.08 * Math.sin(t * 5 + st.id), 0.1).multiplyScalar(0.8 + 0.3 * lamps + 0.08 * Math.sin(t * 13));
        if (m.glow) m.glow.material.opacity = (0.3 + 0.6 * lamps) * (0.92 + 0.08 * Math.sin(t * 9));
        if (m.bellows) m.bellows.scale.y = 1 + 0.12 * Math.sin(t * 1.6);
      },
      setLook(L, k) { if (m.glow) m.glow.scale.setScalar(1.6 + 3 * k); },
      dispose() { g.traverse((o) => { if (o.isMesh || o.isSprite) { o.geometry?.dispose(); if (o.material !== kit.ink) o.material.dispose?.(); } }); },
    };
  }

  /** The stations of the state: [{ id, kind, x, z, yaw }]; adds, moves and removes to match. */
  function set(list = []) {
    const keep = new Set();
    for (const st of list) {
      const key = `${st.kind}:${st.x}:${st.z}:${st.yaw ?? 0}`;
      keep.add(st.id);
      const cur = shown.get(st.id);
      if (cur && cur.key === key) continue;
      if (cur) remove(st.id);
      const obj = make(st);
      group.add(obj.group);
      walker.addCircles(`station${st.id}`, obj.circles);
      if (look) obj.setLook?.(look, lamps);
      shown.set(st.id, { st: { ...st }, obj, key });
    }
    for (const id of [...shown.keys()]) if (!keep.has(id)) remove(id);
  }
  function remove(id) {
    const s = shown.get(id); if (!s) return;
    group.remove(s.obj.group); walker.removeCircles(`station${id}`); s.obj.dispose?.(); shown.delete(id);
  }
  /** The id of the station a look from `origin` along `dir` meets within `reach` metres, or null. */
  function at(origin, dir, reach = 3) {
    let best = null, bt = Infinity;
    const [ox, oy, oz] = origin, l = Math.hypot(...dir) || 1, [dx, dy, dz] = dir.map((v) => v / l);
    for (const { st, obj } of shown.values()) {
      const [r, h] = SHAPE[st.kind] ?? [1.2, 0.6];
      const cx = st.x - ox, cy = obj.y + h - oy, cz = st.z - oz;
      const tc = cx * dx + cy * dy + cz * dz;
      const d2 = cx * cx + cy * cy + cz * cz - tc * tc;
      if (d2 > r * r) continue;
      const t = tc - Math.sqrt(r * r - d2);
      if (t > reach || tc < 0) continue;
      if (Math.max(0, t) < bt) { bt = Math.max(0, t); best = st.id; }
    }
    return best;
  }
  return {
    group, set, at,
    /** The drawn group of station `id`, or null. */
    objectOf: (id) => shown.get(id)?.obj.group ?? null,
    get list() { return [...shown.values()].map((s) => s.st); },
    lights() { const out = []; for (const { obj } of shown.values()) if (obj.light) out.push(obj.light); return out; },
    setLook(L, k) { look = L; lamps = k; for (const { obj } of shown.values()) obj.setLook?.(L, k); },
    update(t) { for (const { obj } of shown.values()) obj.update?.(t); },
  };
}
