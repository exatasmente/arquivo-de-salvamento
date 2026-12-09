// What grows and lies on an island, instanced (one draw per shape, plus its ink). The things one gathers are the sea's
// nodes (world/nodes.js), each drawn at its spot with its size and variant, whole or gathered: the trees of the island's
// kind (the meadow's round and pointed ones, the forest's tall dark ones, the range's pines, the rock's wind-bent ones),
// the palms, bushes, fruit bushes, boulders, clay pits, sand banks, shells and ore veins; a gathered one shows as a
// stump, a bare bush, rubble, a dug pit or nothing, and comes back with a small pop. Round them, the decoration: the
// shore rocks, the stepping stones, the grass and the flowers. Every crown and frond leans with the wind and stirs in the gusts (the kit's sway); each shape's
// geometry stands on its foot, so the lean grows with the height above the ground — and so does the low cover, the grass, the flowers, the reeds and the dune
// grass, which are short and so are given some height to lean with. Each thing that stands on a column
// one may build on can be hidden when a building takes it (`hideWhere`).
import { columnOf, CELL, groundY } from '../world/island.js';
import { LOOKS, mixHex } from './looks.js';

const F = 3.2; // the videos' island is a model; this is how much bigger the islands of the game draw their trees

const P = LOOKS.golden, D = LOOKS.day;
const pair = (k) => [P[k], D[k]];
const shade = ([a, b], k) => [mixHex(a, '#000000', k), mixHex(b, '#000000', k)];
const tint = ([a, b], c, k) => [mixHex(a, c, k), mixHex(b, c, k)];

/** The leaves by name: the meadow's three, the forest's, the range's pines, the rock's, the palms'. */
export const LEAVES = {
  A: pair('leafA'), B: pair('leafB'), C: pair('leafC'),
  M1: ['#2f9a5a', '#22a462'], M2: ['#1f7650', '#178658'], M3: ['#4aa84a', '#3ab858'],
  S1: ['#2c8866', '#209272'], S2: ['#3a9e70', '#2eaa7a'],
  R1: ['#6c9e7a', '#5aa688'], R2: ['#8aa66a', '#7aae78'],
  P1: ['#5ccf72', '#46d884'],
};
const TRUNKS = { prado: pair('trunk'), mata: ['#6a4a3a', '#8a5a44'], serra: ['#7a4a3a', '#9a6048'], rocha: ['#7a6458', '#8a7468'], areia: ['#b48c5c', '#cca474'] };
const TUFTS = {
  prado: [[mixHex(P.grass, P.grassHill, 0.85), mixHex(D.grass, D.grassHill, 0.85)], [mixHex(P.grass, P.grassHill, 0.55), mixHex(D.grass, D.grassHill, 0.55)]],
  mata: [['#2e8a4e', '#24965a'], ['#4aa858', '#3cb464']],
  rocha: [['#8aa080', '#7aa890'], ['#a0a890', '#90b09c']],
  areia: [['#d6cc86', '#e0e4a0'], ['#c4d080', '#b8dc90']],
  serra: [['#7cd06a', '#6cd47a'], ['#a6d872', '#96dc80']],
};
const ROCKS = { rocha: ['#a49cb4', '#9ca6c8'] };
const STONE = [mixHex(P.rock, P.wall, 0.35), mixHex(D.rock, D.wall, 0.35)];
const FLOWERS = { A: pair('leafA'), C: pair('leafC'), W: pair('wall') };

/** The shapes, built once per kit and shared by every island (geometries are never disposed with an island). */
function shapes(T) {
  const tr = (g, y) => { g.translate(0, y, 0); return g; };
  const trunk = tr(new T.CylinderGeometry(0.09 * F, 0.15 * F, 1.0 * F, 6), 0.5 * F);
  const round = tr(new T.IcosahedronGeometry(0.78 * F, 0), 1.4 * F);
  const cone = tr(new T.ConeGeometry(0.62 * F, 1.75 * F, 7), 1.62 * F);
  const tall = tr(new T.IcosahedronGeometry(0.85 * F, 0).scale(1, 1.15, 1), 2.55 * F);
  const tallTrunk = tr(new T.CylinderGeometry(0.05 * F, 0.1 * F, 2.3 * F, 6), 1.15 * F);
  // the pine: three cones stacked on a tall trunk
  const pine = (() => {
    const parts = [[0.7, 1.3, 1.25], [0.56, 1.15, 1.95], [0.4, 1.0, 2.6]].map(([r, h, y]) => tr(new T.ConeGeometry(r * F, h * F, 7), y * F).toNonIndexed());
    return mergeAll(T, parts);
  })();
  const pineTrunk = tr(new T.CylinderGeometry(0.06 * F, 0.12 * F, 1.6 * F, 6), 0.8 * F);
  // the wind-bent tree: a trunk leaning one way (+x), a flat crown blown out past it
  const bentTrunk = (() => { const g = new T.CylinderGeometry(0.07 * F, 0.14 * F, 1.05 * F, 6); g.translate(0, 0.52 * F, 0); g.applyMatrix4(new T.Matrix4().makeShear(0, 0, 0.55, 0, 0, 0)); return g; })();
  const bent = (() => { const g = new T.IcosahedronGeometry(0.75 * F, 0); g.scale(1.45, 0.55, 1.0); g.translate(0.78 * F, 1.1 * F, 0); return g; })();
  // the palm: a curved, ringed trunk and a crown of drooping fronds
  const palmTrunk = (() => {
    const H = 2.1 * F, bend = 0.5 * F, segs = 9, sides = 6, pos = [];
    const at = (t) => [bend * t * t, H * t];
    const rad = (t) => (0.085 - 0.035 * t) * F * (1 + 0.12 * ((Math.round(t * segs) % 2)));
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs, [x0, y0] = at(t0), [x1, y1] = at(t1), r0 = rad(t0), r1 = rad(t1) * 0.92;
      for (let j = 0; j < sides; j++) {
        const a0 = (j / sides) * Math.PI * 2, a1 = ((j + 1) / sides) * Math.PI * 2;
        const p = (x, y, r, a) => [x + Math.cos(a) * r, y, Math.sin(a) * r];
        const A = p(x0, y0, r0, a0), B = p(x0, y0, r0, a1), C = p(x1, y1, r1, a1), Dd = p(x1, y1, r1, a0);
        pos.push(...A, ...Dd, ...C, ...A, ...C, ...B);
      }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const [tx, ty] = at(1);
    const nuts = [0, 2.1, 4.2].map((a) => { const n = new T.IcosahedronGeometry(0.075 * F, 0); n.translate(tx + Math.cos(a) * 0.1 * F, ty - 0.08 * F, Math.sin(a) * 0.1 * F); return n; });
    return mergeAll(T, [g, ...nuts]);
  })();
  const palmFronds = (() => {
    const H = 2.1 * F, bend = 0.5 * F, pos = [];
    const n = 9, L = 1.05 * F, segs = 5;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + (k % 2) * 0.2, lift = k % 2 ? 0.55 : 0.3;
      const ca = Math.cos(a), sa = Math.sin(a);
      const pt = (u, side) => {
        const along = L * u, up = (lift * Math.sin(Math.PI * u * 0.7) - 0.75 * u * u) * F * 0.5;
        const w = 0.2 * F * Math.sin(Math.PI * Math.min(1, u * 1.15)) * side;
        const droop = -Math.abs(side) * 0.06 * F * u;
        return [bend + ca * along - sa * w, H + up + droop, sa * along + ca * w];
      };
      for (let i = 0; i < segs; i++) {
        const u0 = i / segs, u1 = (i + 1) / segs;
        const m0 = pt(u0, 0), m1 = pt(u1, 0), l0 = pt(u0, -1), l1 = pt(u1, -1), r0 = pt(u0, 1), r1 = pt(u1, 1);
        // both faces: the frond is a leaf seen from above and below
        pos.push(...m0, ...l0, ...l1, ...m0, ...l1, ...m1, ...m0, ...m1, ...r1, ...m0, ...r1, ...r0);
        pos.push(...m0, ...l1, ...l0, ...m0, ...m1, ...l1, ...m0, ...r1, ...m1, ...m0, ...r0, ...r1);
      }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    return g;
  })();
  const rock = new T.DodecahedronGeometry(1, 0);
  const stone = new T.CylinderGeometry(0.42, 0.48, 0.14, 7);
  const tuft = tr(new T.ConeGeometry(0.07, 0.3, 3), 0.12);
  const blade = tr(new T.ConeGeometry(0.05, 0.55, 3), 0.24);
  const flower = tr(new T.IcosahedronGeometry(0.11, 0), 0.3);
  // ---- what a node looks like when it is new to this phase, and what it leaves when gathered ----------------------
  const R = (() => { let a = 7; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
  const at = (g, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) => g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz)));
  // a stump: the trunk cut low, and its pale cut face
  const stump = tr(new T.CylinderGeometry(0.13 * F, 0.16 * F, 0.16 * F, 7), 0.08 * F);
  const stumpTop = tr(new T.CylinderGeometry(0.125 * F, 0.125 * F, 0.012 * F, 7), 0.165 * F);
  // a bush: three faceted balls, low and wide
  const bush = mergeAll(T, [[0, 0.42, 0, 0.5], [0.38, 0.32, 0.12, 0.38], [-0.3, 0.3, -0.22, 0.36], [0.05, 0.3, 0.38, 0.33]].map(([x, y, z, r]) => at(new T.IcosahedronGeometry(r, 0), x, y, z, R() * 3, 1, 0.82, 1)));
  // berries on the bush's outside
  const berries = mergeAll(T, Array.from({ length: 14 }, (_, i) => {
    const a = i * 2.39, h = 0.25 + (i % 5) * 0.09, r = 0.47 - Math.abs(h - 0.45) * 0.4;
    return at(new T.IcosahedronGeometry(0.065, 0), Math.cos(a) * r, h, Math.sin(a) * r);
  }));
  // a bare bush: twigs from a low knot
  const twigs = mergeAll(T, [at(new T.IcosahedronGeometry(0.12, 0), 0, 0.06, 0), ...Array.from({ length: 7 }, (_, i) => {
    const a = i * 0.9, l = 0.35 + (i % 3) * 0.12;
    return at(new T.CylinderGeometry(0.008, 0.022, l, 4).translate(0, l / 2, 0), 0, 0.05, 0, a, 1, 1, 1, 0.55 + (i % 2) * 0.25, 0);
  })]);
  // rubble: what is left of a boulder
  const rubble = mergeAll(T, [[0, 0.12, 0, 0.26], [0.35, 0.08, 0.2, 0.18], [-0.28, 0.07, 0.25, 0.15], [0.1, 0.06, -0.35, 0.14], [-0.3, 0.05, -0.2, 0.1]].map(([x, y, z, r]) => at(new T.DodecahedronGeometry(r, 0), x, y, z, R() * 3, 1, 0.7, 1, R(), R())));
  // the flecks of an ore vein: bright crystals pressed into the rock's surface (the rock is `rock`, darker)
  const flecks = mergeAll(T, Array.from({ length: 16 }, (_, i) => {
    const y = 0.15 + 0.7 * ((i * 0.618) % 1), a = i * 2.4, rr = Math.sqrt(1 - y * y) * 0.93;
    return at(new T.OctahedronGeometry(0.09 + (i % 3) * 0.03, 0), Math.cos(a) * rr, y * 0.72, Math.sin(a) * rr * 0.9, a, 1, 1.4, 1);
  }));
  // a clay pit: a reddish wet patch, a few lumps on it; dug, a darker hollow with its spoil heaped by it
  const clayPatch = (() => { const g = new T.CylinderGeometry(1, 1.06, 0.06, 11); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.16 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 5); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } return tr(g, 0.02); })();
  const clayLumps = mergeAll(T, [[0.25, 0.1, 0.1, 0.17], [-0.3, 0.08, -0.15, 0.14], [0.05, 0.07, -0.4, 0.12], [-0.1, 0.09, 0.35, 0.13]].map(([x, y, z, r]) => at(new T.IcosahedronGeometry(r, 0), x, y, z, R() * 3, 1.2, 0.75, 1)));
  const pit = (() => { const g = new T.CylinderGeometry(0.85, 0.6, 0.05, 11); return tr(g, 0.005); })();
  const spoil = mergeAll(T, [[1.05, 0.12, 0.3, 0.3], [1.0, 0.1, -0.25, 0.24], [0.75, 0.08, 0.7, 0.18]].map(([x, y, z, r]) => at(new T.IcosahedronGeometry(r, 0), x, y, z, R() * 3, 1, 0.55, 1)));
  // a sand bank: a pale rippled mound; dug, a flatter one with a scoop out of it
  const mound = (() => { const g = new T.IcosahedronGeometry(1, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setY(i, y < 0 ? -0.05 : y * 0.42); } return g; })();
  const ripples = mergeAll(T, [-0.45, -0.15, 0.15, 0.45].map((z, i) => at(new T.CylinderGeometry(0.035, 0.035, 1.3 - Math.abs(z) * 1.1, 4).rotateZ(Math.PI / 2), 0, 0.36 - Math.abs(z) * 0.32, z, 0.1 * (i - 1.5), 1, 1, 1)));
  const dug = (() => { const g = new T.IcosahedronGeometry(1, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), x = p.getX(i); p.setY(i, y < 0 ? -0.05 : Math.max(0, y * 0.18 - (x > 0.2 ? 0.08 : 0))); } return g; })();
  // shells: a small scatter of cockles and a cone shell
  const shells = mergeAll(T, Array.from({ length: 7 }, (_, i) => {
    const a = i * 2.2, d = 0.15 + (i % 4) * 0.14;
    const g = i % 3 === 2 ? new T.ConeGeometry(0.035, 0.12, 6).rotateZ(Math.PI / 2) : new T.SphereGeometry(0.07, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.45, 1.1);
    return at(g, Math.cos(a) * d, 0.012, Math.sin(a) * d, a);
  }));
  return { trunk, round, cone, tall, tallTrunk, pine, pineTrunk, bentTrunk, bent, palmTrunk, palmFronds, rock, stone, tuft, blade, flower, stump, stumpTop, bush, berries, twigs, rubble, flecks, clayPatch, clayLumps, pit, spoil, mound, ripples, dug, shells };
}
const prepared = (kit) => { const S = shapes(kit.T); for (const g of Object.values(S)) { if (!g.attributes.normal) g.computeVertexNormals(); kit.smoothNormals(g); } return S; };
function mergeAll(T, list) {
  const arrays = list.map((g) => (g.index ? g.toNonIndexed() : g).attributes.position.array);
  let n = 0; for (const a of arrays) n += a.length;
  const pos = new Float32Array(n); let o = 0;
  for (const a of arrays) { pos.set(a, o); o += a.length; }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}
const SHAPES = new WeakMap();

/**
 * Instanced mesh from a list, as a generator (it yields every 1500 items): `fn(item, i, m4)` sets the matrix, or
 * `place(item) -> [x, y, z, s, sy, ry]` gives an upright one quickly; colours per instance from `colour(item) ->
 * [golden, day]`.
 */
function* instanced(kit, geo, items, fn, colour, { ink = true, cast = true, sway, place } = {}) {
  const T = kit.T;
  const n = Math.max(1, items.length);
  const mesh = new T.InstancedMesh(geo.clone(), kit.dual({ instanced: true, sway }), n);
  mesh.count = items.length;
  const m4 = new T.Matrix4(), ca = new Float32Array(n * 3), cb = new Float32Array(n * 3), c = new T.Color();
  const M = mesh.instanceMatrix.array;
  const cache = new Map();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (place) {
      const [x, y, z, sc, sy, ry] = place(it, i), cs = Math.cos(ry) * sc, sn = Math.sin(ry) * sc, o = i * 16;
      M[o] = cs; M[o + 1] = 0; M[o + 2] = -sn; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = sy; M[o + 6] = 0; M[o + 7] = 0;
      M[o + 8] = sn; M[o + 9] = 0; M[o + 10] = cs; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
    } else { fn(it, i, m4); m4.toArray(M, i * 16); }
    const pair = colour(it, i);
    let rgb = cache.get(pair);
    if (!rgb) { c.set(pair[0]); const a = [c.r, c.g, c.b]; c.set(pair[1]); rgb = [...a, c.r, c.g, c.b]; cache.set(pair, rgb); }
    ca[i * 3] = rgb[0]; ca[i * 3 + 1] = rgb[1]; ca[i * 3 + 2] = rgb[2];
    cb[i * 3] = rgb[3]; cb[i * 3 + 1] = rgb[4]; cb[i * 3 + 2] = rgb[5];
    if (i % 1500 === 1499) yield 'flora:inst';
  }
  mesh.geometry.setAttribute('iColA', new T.InstancedBufferAttribute(ca, 3));
  mesh.geometry.setAttribute('iColB', new T.InstancedBufferAttribute(cb, 3));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.castShadow = cast; mesh.receiveShadow = true;
  if (cast && mesh.material.userData.depth) mesh.customDepthMaterial = mesh.material.userData.depth;
  if (ink) kit.outline(mesh, sway !== undefined ? { sway } : {});
  return mesh;
}

const NODE_COL = {
  berry: [['#ff4a6a', '#ff5a80'], ['#8a4ad0', '#9a5af0'], ['#ffb02e', '#ffc040'], ['#ff6f3f', '#ff7f4a']],
  bush: { prado: pair('leafB'), mata: ['#2a8a52', '#1f9a5a'], rocha: ['#7aa07a', '#6aa88a'], areia: ['#7cc86a', '#6cd07a'], serra: ['#4aa868', '#3cb070'] },
  twigs: ['#8a6a4a', '#9a7a5a'], cut: ['#e8c890', '#f4d8a0'],
  boulder: { def: pair('rock'), rocha: ['#a49cb4', '#9ca6c8'] }, ore: ['#4a4458', '#56506a'], fleck: [['#ffd84a', '#ffe060'], ['#e8ecf4', '#f0f4ff'], ['#ff9a5a', '#ffb070']],
  clay: ['#b4583e', '#c8684a'], lump: ['#9a4632', '#b05a40'], pit: ['#5a2c24', '#6a3a30'],
  sand: ['#f4d49a', '#f8dca4'], ripple: ['#d8b070', '#e0bc80'], dug: ['#d8b47c', '#e4c088'],
  shell: [['#ff9ab4', '#ffa8c0'], ['#ffd27a', '#ffe08a'], ['#d0a8ff', '#dcb8ff']],
};

/**
 * An island's nodes and decoration from a layout (layout.js), as a generator (it yields between shapes). Gives
 * { group, colliders, hideWhere(cols), setGone(isGone), animate(dt), fx(id, progress), nodes, counts, dispose }.
 * `colliders` are circles [x, z, r] that stop a walker (trunks, boulders, ore, the rocks on land); a node that is
 * hidden or gone has its radius at -1.
 */
export function* floraOf(kit, L, { quality = 'alta' } = {}) {
  const T = kit.T;
  if (!SHAPES.has(kit)) SHAPES.set(kit, prepared(kit));
  const S = SHAPES.get(kit);
  const group = new T.Group(); group.name = 'flora';
  const e = new T.Euler(), q = new T.Quaternion(), s3 = new T.Vector3(), p3 = new T.Vector3();
  const compose = (m4, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => { e.set(rx, ry, rz); q.setFromEuler(e); m4.compose(p3.set(x, y, z), q, s3.set(sx, sy, sz)); };
  const kind = L.kind ?? 'prado';
  const trunkCol = TRUNKS[kind] ?? TRUNKS.prado;
  const SW = 0;   // every shape stands on its foot
  const SWAY_LOW = 0.6; // the low cover is short, so it is given some height to lean with

  // ---- the nodes: each a record with its parts (an instance in a shape's mesh, shown whole, gone or both) ----------
  const lists = {};
  const recs = [];
  const part = (rec, shape, m, c, when = 'whole') => { (lists[shape] ??= []).push({ rec, m, c, when }); };
  const leafOf = (n) => {
    const v = n.v;
    if (kind === 'mata') return LEAVES[['M1', 'M2', 'M3', 'M1', 'M2', 'M2', 'M1', 'M3'][v]];
    if (kind === 'serra') return LEAVES[v < 6 ? (v % 2 ? 'S2' : 'S1') : 'B'];
    if (kind === 'rocha') return LEAVES[v % 3 ? 'R1' : 'R2'];
    if (kind === 'areia') return LEAVES.P1;
    return LEAVES[['A', 'B', 'A', 'B', 'C', 'B', 'A', 'B'][v]];
  };
  for (const n of L.nodes) {
    const y = groundY(n.x, n.z) ?? 0, s = n.s, rot = n.v * 0.785 + n.x * 0.37, rec = { node: n, y, parts: [], gone: false, taken: false, pop: 0, shake: 0, col: null };
    recs.push(rec);
    const leaf = leafOf(n), yy = y - 0.12;
    const stump = (k) => { part(rec, 'stump', [n.x, yy, n.z, s * k, s, s * k, 0, rot, 0], trunkCol, 'gone'); part(rec, 'stumpTop', [n.x, yy, n.z, s * k, s, s * k, 0, rot, 0], NODE_COL.cut, 'gone'); };
    switch (n.kind) {
      case 'tree': {
        if (kind === 'mata' && n.v < 5) {
          part(rec, 'tallTrunk', [n.x, yy, n.z, s, s, s, 0, rot, 0], trunkCol); part(rec, 'tall', [n.x, yy, n.z, s * 1.1, s, s * 1.1, 0, rot, 0], leaf);
          part(rec, 'round', [n.x + Math.cos(rot) * 0.5 * F * s, yy + 0.55 * F * s, n.z + Math.sin(rot) * 0.5 * F * s, s * 0.6, s * 0.6, s * 0.6, 0.3, rot * 2, 0], shade(leaf, 0.12));
          stump(0.75);
        } else if (kind === 'serra' && n.v < 6) {
          part(rec, 'pineTrunk', [n.x, yy, n.z, s, s, s, 0, rot, 0], trunkCol); part(rec, 'pine', [n.x, yy, n.z, s, s * (1 + (n.v % 3) * 0.08), s, 0, rot, 0], leaf); stump(0.85);
        } else if (kind === 'rocha') {
          part(rec, 'bentTrunk', [n.x, yy, n.z, s, s, s, 0, -(L.bend + (n.v - 3.5) * 0.08), 0], trunkCol); part(rec, 'bent', [n.x, yy, n.z, s, s, s, 0, -(L.bend + (n.v - 3.5) * 0.08), 0], leaf); stump(0.9);
        } else if ((kind === 'mata' && n.v >= 5) || (kind === 'prado' && n.v % 4 === 1)) {
          part(rec, 'trunk', [n.x, yy, n.z, s, s, s, 0, rot, 0], trunkCol); part(rec, 'cone', [n.x, yy, n.z, s, s, s, 0, rot, 0], leaf); stump(1);
        } else {
          const big = kind === 'prado' && n.v === 7, k = big ? 1.55 : 1;
          part(rec, 'trunk', [n.x, yy, n.z, s * k * 1.15, s * k, s * k * 1.15, 0, rot, 0], trunkCol); part(rec, 'round', [n.x, yy, n.z, s * k, s * k * 0.95, s * k, 0, rot, 0], leaf);
          if (n.v === 2 || n.v === 6) { const d = 0.55 * F * s; part(rec, 'round', [n.x + Math.cos(rot) * d, yy + 0.2 * F * s, n.z + Math.sin(rot) * d, s * 0.62, s * 0.6, s * 0.62, 0.4, rot * 2, 0], shade(leaf, 0.06)); }
          stump(k * 1.1);
        }
        rec.col = [n.x, n.z, 0.15 * F * s + 0.1];
        break;
      }
      case 'palm': {
        const sy = s * (0.9 + (n.v % 4) * 0.08);
        part(rec, 'palmTrunk', [n.x, yy, n.z, s, sy, s, 0, rot, 0], trunkCol); part(rec, 'palmFronds', [n.x, yy, n.z, s, sy, s, 0, rot, 0], LEAVES.P1); stump(0.6);
        rec.col = [n.x, n.z, 0.28 * s + 0.08];
        break;
      }
      case 'bush': case 'berry': {
        const bc = NODE_COL.bush[kind] ?? NODE_COL.bush.prado, k = n.kind === 'berry' ? 1.15 : 1;
        if (n.kind === 'berry') {
          part(rec, 'bush', [n.x, y - 0.05, n.z, s * k, s * k, s * k, 0, rot, 0], shade(bc, 0.08), 'both');
          part(rec, 'berries', [n.x, y - 0.05, n.z, s * k, s * k, s * k, 0, rot, 0], NODE_COL.berry[n.v % 4]);
        } else {
          part(rec, 'bush', [n.x, y - 0.05, n.z, s * 1.05, s * 1.1, s * 1.05, 0, rot, 0], bc);
          part(rec, 'twigs', [n.x, y - 0.02, n.z, s, s, s, 0, rot, 0], NODE_COL.twigs, 'gone');
        }
        break;
      }
      case 'boulder': case 'ore': {
        const ore = n.kind === 'ore', bc = ore ? NODE_COL.ore : NODE_COL.boulder[kind] ?? NODE_COL.boulder.def, r = s * (ore ? 1.05 : 1.15);
        const rx = n.v * 0.4, ry = rot, rz = n.v * 0.23;
        part(rec, 'rock', [n.x, y - r * 0.12, n.z, r, r * 0.78, r * 0.92, rx * 0.15, ry, rz * 0.15], n.v % 3 ? bc : shade(bc, 0.08));
        if (ore) part(rec, 'flecks', [n.x, y - r * 0.12, n.z, r, r, r, rx * 0.15, ry, rz * 0.15], NODE_COL.fleck[n.v % 3]);
        part(rec, 'rubble', [n.x, y - 0.03, n.z, s * 1.3, s, s * 1.3, 0, rot, 0], bc, 'gone');
        rec.col = [n.x, n.z, r * 0.85];
        rec.whole = true;
        break;
      }
      case 'clay':
        part(rec, 'clayPatch', [n.x, y - 0.02, n.z, s * 1.1, 1, s * 1.1, 0, rot, 0], NODE_COL.clay);
        part(rec, 'clayLumps', [n.x, y, n.z, s, s, s, 0, rot, 0], NODE_COL.lump);
        part(rec, 'pit', [n.x, y - 0.02, n.z, s * 1.1, 1, s * 1.1, 0, rot, 0], NODE_COL.pit, 'gone');
        part(rec, 'spoil', [n.x, y - 0.03, n.z, s, s, s, 0, rot, 0], NODE_COL.lump, 'gone');
        break;
      case 'sand':
        part(rec, 'mound', [n.x, y - 0.05, n.z, s * 1.5, s, s * 1.15, 0, rot, 0], NODE_COL.sand);
        part(rec, 'ripples', [n.x, y - 0.05, n.z, s * 1.5, s, s * 1.15, 0, rot, 0], NODE_COL.ripple);
        part(rec, 'dug', [n.x, y - 0.05, n.z, s * 1.5, s, s * 1.15, 0, rot, 0], NODE_COL.dug, 'gone');
        break;
      case 'shell':
        part(rec, 'shells', [n.x, y, n.z, s * 3.2, s * 3.2, s * 3.2, 0, rot, 0], NODE_COL.shell[n.v % 3]);
        break;
    }
  }
  yield 'flora:nodes';
  const meshes = {};
  const NO_INK = new Set(['palmFronds', 'berries', 'flecks', 'stumpTop', 'twigs', 'clayPatch', 'pit', 'ripples', 'shells', 'mound', 'dug', 'spoil', 'clayLumps']);
  const NO_SWAY = new Set(['rock', 'rubble', 'flecks', 'clayPatch', 'clayLumps', 'pit', 'spoil', 'mound', 'ripples', 'dug', 'shells', 'stump', 'stumpTop', 'twigs']);
  const FLAT = new Set(['clayPatch', 'pit', 'mound', 'ripples', 'dug', 'shells', 'spoil', 'clayLumps']);
  for (const [k, list] of Object.entries(lists)) {
    meshes[k] = yield* instanced(kit, S[k], list, (it, i, m4) => compose(m4, ...it.m), (it) => it.c,
      { sway: NO_SWAY.has(k) ? undefined : SW, ink: !NO_INK.has(k), cast: !FLAT.has(k) });
    meshes[k].name = k;
    list.forEach((it, i) => { const m = new T.Matrix4(); meshes[k].getMatrixAt(i, m); it.rec.parts.push({ mesh: meshes[k], i, m, when: it.when }); });
    group.add(meshes[k]);
    yield 'flora:shape';
  }

  // ---- the decoration: shore rocks, stepping stones, tufts, flowers ----------------------------------------------
  const rockCol = ROCKS[kind] ?? pair('rock');
  const rockCols = [shade(rockCol, 0.1), tint(rockCol, '#ffffff', 0.08), rockCol];
  if (L.rocks.length) meshes.shoreRock = yield* instanced(kit, S.rock, L.rocks, (r, i, m4) => compose(m4, r.x, r.y, r.z, r.s, r.s * (r.h ?? 0.72), r.s * 0.9, r.rx, r.ry, r.rz),
    (r, i) => rockCols[i % 3]);
  if (L.stones.length) meshes.stone = yield* instanced(kit, S.stone, L.stones, null,
    () => STONE, { cast: false, place: (s) => [s.x, s.y + 0.02, s.z, s.s, 1, s.r] });
  yield 'flora:4';
  const tc = TUFTS[kind] ?? TUFTS.prado;
  const tuftGeo = kind === 'areia' || kind === 'mata' ? S.blade : S.tuft;
  if (L.tufts.length) meshes.tuft = yield* instanced(kit, tuftGeo, L.tufts, null,
    (t, i) => (i % 4 === 0 ? tc[0] : tc[1]), { ink: false, cast: false, sway: SWAY_LOW, place: (t) => [t.x, t.y, t.z, t.s, t.s, t.r] });
  yield 'flora:4b';
  if (L.flowers.length) meshes.flower = yield* instanced(kit, S.flower, L.flowers, null,
    (f) => FLOWERS[f.leaf] ?? FLOWERS.W, { ink: false, cast: false, sway: SWAY_LOW, place: (f, i) => [f.x, f.y, f.z, f.s, f.s, i] });
  // reeds on a river's banks, dune grass on a restinga
  if (L.reeds?.length) meshes.reed = yield* instanced(kit, S.blade, L.reeds, null, (r, i) => (i % 3 ? ['#9ab060', '#a8c070'] : ['#c8b870', '#d4c880']), { ink: false, cast: false, sway: SWAY_LOW, place: (r) => [r[0], r[1], r[2], r[3] * 0.9, r[3] * 3.2, r[4]] });
  if (L.dunes?.length) meshes.dune = yield* instanced(kit, S.blade, L.dunes, null, (r, i) => (i % 2 ? ['#d6cc86', '#e0e4a0'] : ['#c4d080', '#b8dc90']), { ink: false, cast: false, sway: SWAY_LOW, place: (r) => [r[0], r[1], r[2], r[3], r[3] * 1.6, r[4]] });
  for (const k of ['shoreRock', 'stone', 'tuft', 'flower', 'reed', 'dune']) if (meshes[k]) { meshes[k].name = k; group.add(meshes[k]); }
  yield 'flora:5';

  // ---- what stops a walker; what hides under a building ------------------------------------------------------------
  const colliders = [];
  for (const r of recs) if (r.col) colliders.push(r.col);
  const colR = new Map(recs.filter((r) => r.col).map((r) => [r, r.col[2]]));
  for (const r of L.rocks) if (r.y + r.s * (r.h ?? 0.72) * 0.6 > -0.2) colliders.push([r.x, r.z, r.s * 0.85]);
  const reach = (x, z, r) => {
    const out = [];
    for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++)
      for (let gz = Math.floor((z - r) / CELL); gz <= Math.floor((z + r) / CELL); gz++) out.push(`${gx},${gz}`);
    return out;
  };
  for (const r of recs) r.cols = reach(r.node.x, r.node.z, r.node.kind === 'tree' ? 0.5 * F * r.node.s : 0.8 * r.node.s);
  yield 'flora:6';
  const deco = [];
  const addHide = (mesh, list, cols) => { if (mesh) list.forEach((it, i) => deco.push({ mesh, i, cols: cols(it), m: null, hidden: false })); };
  addHide(meshes.shoreRock, L.rocks, (r) => reach(r.x, r.z, r.s * 0.6));
  addHide(meshes.stone, L.stones, (s) => [columnOf(s.x, s.z).join(',')]);
  addHide(meshes.flower, L.flowers, (f) => [columnOf(f.x, f.z).join(',')]);
  yield 'flora:7';
  addHide(meshes.tuft, L.tufts, (t) => [`${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`]);
  const zero = new T.Matrix4().makeScale(0, 0, 0), tmp = new T.Matrix4(), tmp2 = new T.Matrix4(), dirty = new Set();
  const byId = new Map(recs.map((r) => [r.node.id, r]));

  /** Puts a node's instances as its state says (whole, gone, hidden), popping or shaking about its foot. */
  function apply(r) {
    const n = r.node;
    let k = 1, wob = 0;
    if (r.pop > 0) { const u = 1 - r.pop; k = u < 0.6 ? 0.25 + 1.1 * (u / 0.6) : 1.1 - 0.1 * ((u - 0.6) / 0.4); }
    if (r.shake > 0) wob = r.shake;
    for (const p of r.parts) {
      const show = !r.taken && (p.when === 'both' || (p.when === 'gone') === r.gone);
      if (!show) { p.mesh.setMatrixAt(p.i, zero); dirty.add(p.mesh); continue; }
      if (k === 1 && wob === 0) p.mesh.setMatrixAt(p.i, p.m);
      else {
        // about the foot: T(foot) · R(wobble) · S(k) · T(-foot) · M
        tmp.makeTranslation(-n.x, -r.y, -n.z).premultiply(tmp2.makeScale(k, k, k));
        if (wob) tmp.premultiply(tmp2.makeRotationFromEuler(e.set(Math.sin(wob * 47) * 0.05, 0, Math.cos(wob * 39) * 0.05)));
        tmp.premultiply(tmp2.makeTranslation(n.x, r.y, n.z)).multiply(p.m);
        p.mesh.setMatrixAt(p.i, tmp);
      }
      dirty.add(p.mesh);
    }
    if (r.col) r.col[2] = r.taken || (r.whole && r.gone) ? -1 : r.gone ? colR.get(r) * 0.8 : colR.get(r);
  }
  const flush = () => { for (const m of dirty) m.instanceMatrix.needsUpdate = true; dirty.clear(); };
  const active = new Set();

  return {
    group, colliders, meshes, nodes: byId,
    counts: { nodes: recs.length, rocks: L.rocks.length, stones: L.stones.length, tufts: L.tufts.length, flowers: L.flowers.length },
    /** Hides what stands on the columns in `cols` (a Set of "gx,gz"), and shows it again when they are free. */
    hideWhere(cols) {
      let changed = 0;
      for (const h of deco) {
        const hide = !!cols && cols.size > 0 && h.cols.some((c) => cols.has(c));
        if (hide === h.hidden) continue;
        if (!h.m) { h.m = new T.Matrix4(); h.mesh.getMatrixAt(h.i, h.m); }
        h.mesh.setMatrixAt(h.i, hide ? zero : h.m); h.hidden = hide; dirty.add(h.mesh); changed++;
      }
      for (const r of recs) {
        const hide = !!cols && cols.size > 0 && r.cols.some((c) => cols.has(c));
        if (hide !== r.taken) { r.taken = hide; apply(r); changed++; }
      }
      flush();
      return changed;
    },
    /** Each node gone or whole by `isGone(node)`; one that comes back pops up. Returns how many changed. */
    setGone(isGone, { pop = true } = {}) {
      let changed = 0;
      for (const r of recs) {
        const g = !!isGone(r.node);
        if (g === r.gone) continue;
        r.gone = g; changed++;
        if (!g && pop) { r.pop = 1; active.add(r); }
        apply(r);
      }
      flush();
      return changed;
    },
    /** Someone works on node `id`: it shakes while `progress` grows (call each frame; null stops it). */
    fx(id, progress) {
      const r = byId.get(id); if (!r) return false;
      if (progress == null || progress >= 1) { r.shake = 0; apply(r); flush(); return true; }
      r.shake = 0.0001 + progress; r.fxAt = 0; active.add(r);
      return true;
    },
    /** The pops and shakes, each frame. */
    animate(dt) {
      if (!active.size) return;
      for (const r of active) {
        if (r.pop > 0) r.pop = Math.max(0, r.pop - dt / 0.45);
        if (r.shake > 0) { r.fxAt = (r.fxAt ?? 0) + dt; r.shake += dt * 3; if (r.fxAt > 0.25) r.shake = 0; }
        apply(r);
        if (r.pop <= 0 && r.shake <= 0) active.delete(r);
      }
      flush();
    },
    dispose() { for (const m of Object.values(meshes)) m.geometry.dispose(); },
  };
}
