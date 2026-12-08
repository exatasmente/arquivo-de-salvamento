// The settlements in the world: everything around and between a town's houses (the houses themselves are the BUILD
// builder's, fed by the game). A square at the town's middle, packed earth in a pouso and paving from a vila, with a
// well (a fountain from a cidade), lamps that light at dusk, benches and a tree; streets worn from each door to the
// square and down to the landing; a quay at the landing with crates and barrels, bollards, a crane from level 3 and
// nets drying at a fishing place; the freight board at the square's quay end; the market's stall (from level 2; a
// trader's table by the warehouse at level 1). Its people walk among them (townplan.js, drawn by folk.js). Seen from
// the sea it reads by its lights (more as it grows), its chimneys' smoke and, at level 5, a lighthouse turning.
//
//   const towns = createTowns(kit, scene, walker, { quality, seed, folk });
//   towns.set([{ ...townOf(state, id), name, people, sells, buys }]);   // when a town changes
//   towns.update(t, clock, eye, { lamps, look, ships, wind });          // each frame
//   towns.points(id) → { board, market, post, quay }
//   towns.board(id) → { slots, set(i, paper | null) };  towns.market(id) → { sells, buys, scales, set(side, i, good | null) }
// The board's papers, the market's tags and the landing's sign are written with writing.js.
import { terrainY, columnOf, CELL as CELLW } from '../world/island.js';
import { ITEMS } from '../world/craft.js';
import { planSteps, folkAt, boardSlots, marketSlots, landingSign, BOARD_SLOTS, MARKET_SLOTS, PAPER } from './townplan.js';
import { createWriting } from './writing.js';
import { stream, glowSprite } from './places.js';
import { yardSteps } from './yardworks.js';
import { shortTime } from './sea.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const C = {
  earth: ['#b88e64', '#d4b088'], earthD: ['#a07a54', '#c49e76'], pave: ['#b8a8b8', '#d4cce0'], paveD: ['#a090a8', '#bcb4d0'], paveL: ['#ccbcc4', '#e4dcec'],
  stone: ['#b9a7c9', '#a8b8ff'], stoneD: ['#9a8aaa', '#8a9ae0'], wood: ['#a8765a', '#c89a72'], woodL: ['#d8b48a', '#e8c49a'], woodD: ['#6e4a3a', '#8a6252'],
  iron: ['#3a3846', '#4a4c66'], rope: ['#d8c8a0', '#efe6d0'], paper: ['#f4ecd8', '#ffffff'], paper2: ['#f0d890', '#ffe8a0'], red: ['#c0564a', '#e05a4a'],
  leaf: ['#4a8a4a', '#5aa84a'], leafD: ['#3a7040', '#4a9440'], bark: ['#7a5a44', '#946a50'], water: ['#3a9ab0', '#5ac8e0'], net: ['#4a5a5a', '#5a6e70'],
  quay: ['#c2b6a4', '#b8b0b8'], quayD: ['#a89a88', '#9c96a4'], quayL: ['#d4cab8', '#ccc4cc'],
  awn1: ['#c0564a', '#ff6f61'], awn2: ['#f0e6d0', '#fffaf2'], glass: ['#3a3a52', '#46507a'], crate: ['#b98b5a', '#d2a878'], barrel: ['#946650', '#b4886a'],
};
/** What the goods on a stall look like: a colour for each thing traded (trade.js VALUE's keys). */
const GOODS = {
  wood: '#a8765a', fiber: '#d8c890', stone: '#a8a0b0', clay: '#c06a4a', sand: '#f0dca8', shell: '#ffe4dc', coconut: '#7a5a3a', berry: '#d84a6a',
  fish: '#9ab8c8', resin: '#e0a040', ore: '#7a6a6a', plank: '#d8b48a', rope: '#d8c8a0', charcoal: '#3a3438', brick: '#c0604a', glass: '#9ad8e8',
  lime: '#f0f0e8', pitch: '#2a2420', cloth: '#4a7ac0', meal: '#f0e0b8', iron: '#5a5c70',
};

/** The soft dots the town's lights are from near and far: a size in metres, never under a few pixels, lit by the lamps. */
function lightsMaterial(T) {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { uColor: { value: new T.Color('#ffc070') }, uLamps: { value: 0 }, uScale: { value: 400 }, uMin: { value: 2.5 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aSize; attribute float aSeed; varying float vA; uniform float uScale, uMin, uLamps, uTime;
      void main() {
        vec4 mv = modelViewMatrix * vec4( position, 1.0 );
        float d = max( 0.5, -mv.z );
        gl_PointSize = max( uMin, aSize * uScale / d );
        // a window lights a while after the lamps start, each at its own moment; a little flicker
        float on = smoothstep( aSeed * 0.5, aSeed * 0.5 + 0.25, uLamps );
        vA = on * ( 0.85 + 0.15 * sin( uTime * ( 2.0 + aSeed * 5.0 ) + aSeed * 40.0 ) ) * ( 0.55 + 0.45 * smoothstep( 1500.0, 200.0, d ) );
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; varying float vA;
      void main() { vec2 c = gl_PointCoord - 0.5; float r = length( c ); if ( r > 0.5 ) discard; float a = vA * smoothstep( 0.5, 0.0, r );
        gl_FragColor = vec4( uColor * a, 1.0 );
        #include <colorspace_fragment>
      }`,
  });
}
/** Chimney smoke: puffs rising from each chimney and leaning downwind, on the GPU (no CPU per puff). */
function smokeMaterial(T) {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uColor: { value: new T.Color('#d8d4dc') }, uScale: { value: 400 }, uTime: { value: 0 }, uWind: { value: new T.Vector2(1, 0) }, uAlpha: { value: 0.5 } },
    vertexShader: /* glsl */ `
      attribute float aSeed; attribute float aDark; varying float vA; varying float vD; uniform float uScale, uTime, uAlpha; uniform vec2 uWind;
      void main() {
        float age = fract( uTime * 0.06 + aSeed );
        vec3 p = position + vec3( uWind.x * age * 7.0, age * 7.0, uWind.y * age * 7.0 );
        vec4 mv = modelViewMatrix * vec4( p, 1.0 );
        gl_PointSize = max( 1.5, ( 0.5 + 3.2 * age ) * uScale / max( 0.5, -mv.z ) );
        vA = uAlpha * smoothstep( 0.0, 0.08, age ) * pow( 1.0 - age, 1.4 ) * ( 0.6 + 0.4 * smoothstep( 1800.0, 300.0, -mv.z ) );
        vD = aDark;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; varying float vA; varying float vD;
      void main() { vec2 c = gl_PointCoord - 0.5; float r = length( c ); if ( r > 0.5 ) discard;
        gl_FragColor = vec4( mix( uColor, uColor * 0.45, vD ), vA * smoothstep( 0.5, 0.12, r ) );
        #include <colorspace_fragment>
      }`,
  });
}

export function createTowns(kit, scene, walker, { quality = 'alta', seed = 0, folk = null, anisotropy = 4, writing: givenWriting = null, items = null } = {}) {
  const T = kit.T;
  const phone = quality === 'celular';
  const WRIT = phone ? 28 : 45, BUDGET = phone ? 3 : 4, NEAR = phone ? 260 : 380, DROP = NEAR + 120, FOLK = phone ? 85 : 140, MAXFOLK = phone ? 30 : 48;
  const group = new T.Group(); group.name = 'towns';
  scene.add(group);
  const recs = new Map();   // id → { town, sig, plan, far, near }
  const lightMat = lightsMaterial(T), smokeMat = smokeMaterial(T);
  const groundMat = kit.make({ dual: true, flat: true });
  groundMat.polygonOffset = true; groundMat.polygonOffsetFactor = -2; groundMat.polygonOffsetUnits = -2;
  const glassMat = kit.make({ dual: true, lamp: true, flat: true });
  let lamps = 0, look = null;
  const g = (x, z) => terrainY(x, z);
  const writing = givenWriting ?? createWriting(kit, { anisotropy });

  // ---- the ground: the square and the streets, draped on the terrain ------------------------------------------------
  function* groundSteps(plan) {
    const pos = [], ca = [], cb = [];
    const A = new T.Color(), Bc = new T.Color();
    const tri = (p, q, r, c) => { pos.push(...p, ...q, ...r); A.set(c[0]); Bc.set(c[1]); for (let k = 0; k < 3; k++) { ca.push(A.r, A.g, A.b); cb.push(Bc.r, Bc.g, Bc.b); } };
    const lift = 0.07, L = plan.level, paved = L >= 3, cob = (i, j) => (paved ? ((i + j) % 3 === 0 ? C.paveD : (i * 7 + j * 3) % 5 === 0 ? C.paveL : C.pave) : ((i * 5 + j * 3) % 4 === 0 ? C.earthD : C.earth));
    // the square: rings round its middle, a little ragged at the edge where it is packed earth
    const [cx, cz] = plan.centre, R = plan.sqR + 0.9, NR = 7, NA = 28;
    const ptAt = (i, j) => {
      const a = (j / NA) * Math.PI * 2, f = i / NR, edge = paved ? 1 : 1 + 0.08 * Math.sin(a * 5 + plan.key % 7) * f;
      const x = cx + Math.cos(a) * R * f * edge, z = cz + Math.sin(a) * R * f * edge;
      return [x, g(x, z) + lift, z];
    };
    for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) {
      const p00 = ptAt(i, j), p01 = ptAt(i, j + 1), p10 = ptAt(i + 1, j), p11 = ptAt(i + 1, j + 1), c = cob(i, j);
      if (i === 0) tri(p00, p11, p10, c);
      else { tri(p00, p11, p10, c); tri(p00, p01, p11, cob(i + 3, j + 1)); }
    }
    yield;
    // the streets: ribbons along the walk, packed earth (paved from a cidade, the main street from a vila)
    let nst = 0;
    for (const s of plan.streets) {
      const pts = s.pts, w = s.w * (s.main ? 1 : 0.9) / 2, col = (s.main && L >= 3) || L >= 4 ? [C.pave, C.paveD] : [C.earth, C.earthD];
      const samples = [];
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i], d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 0.8));
        for (let k = i === 1 ? 0 : 1; k <= n; k++) samples.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
      }
      for (let i = 0; i + 1 < samples.length; i++) {
        const [ax, az] = samples[i], [bx, bz] = samples[i + 1], d = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / d * w, nz = (bx - ax) / d * w;
        const q = (x, z) => [x, g(x, z) + lift + 0.01, z];
        const a0 = q(ax + nx, az + nz), a1 = q(ax - nx, az - nz), b0 = q(bx + nx, bz + nz), b1 = q(bx - nx, bz - nz);
        const c = col[(i * 3) % 7 === 0 ? 1 : 0];
        tri(a0, b0, b1, c); tri(a0, b1, a1, c);
      }
      if (++nst % 6 === 0) yield;
    }
    yield;
    // the stone quay: a paved apron along its top and a stone face down into the water, laid over the beach
    const Q = plan.quayLine ?? [], o = plan.out;
    const up = (p, q, r, c) => (((q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2])) >= 0 ? tri(p, q, r, c) : tri(p, r, q, c));
    if (Q.length > 1) {
      const D = 7, NI = 5, qy = plan.quayY;
      const top = (p, d) => { const x = p.x - o[0] * d, z = p.z - o[1] * d; return [x, Math.max(g(x, z), qy) + lift + 0.02, z]; };
      for (let i = 0; i + 1 < Q.length; i++) for (let j = 0; j < NI; j++) {
        const d0 = (j * D) / NI - 0.2, d1 = ((j + 1) * D) / NI - 0.2, a0 = top(Q[i], d0), a1 = top(Q[i + 1], d0), b0 = top(Q[i], d1), b1 = top(Q[i + 1], d1);
        const c = j === 0 ? C.quayL : (i * 5 + j * 3) % 7 === 0 ? C.quayD : (i * 7 + j) % 5 === 0 ? C.quayL : C.quay;
        up(a0, a1, b1, c); up(a0, b1, b0, c);
      }
      // the face: courses of stone from the edge down over the beach to below the low water
      const face = (p, k) => {
        const [fx, fz] = p.foot, t = [0, 0.34, 0.67, 1, 1.6][k];
        const x = p.x + (fx - p.x) * Math.min(1, t) + o[0] * Math.max(0, t - 1) * 3, z = p.z + (fz - p.z) * Math.min(1, t) + o[1] * Math.max(0, t - 1) * 3;
        return [x, k === 4 ? -1.6 : Math.max(g(x, z), -0.3) + 0.1 + (k === 0 ? 0.08 : 0), z];
      };
      for (let i = 0; i + 1 < Q.length; i++) for (let k = 0; k < 4; k++) {
        const a0 = face(Q[i], k), a1 = face(Q[i + 1], k), b0 = face(Q[i], k + 1), b1 = face(Q[i + 1], k + 1);
        const c = k === 3 ? C.quayD : (Math.floor(i / 2) + k) % 2 ? C.quay : C.quayD;
        up(a0, a1, b1, c); up(a0, b1, b0, c);
      }
    }
    yield;
    // the planks at the landing where the town has no stone quay yet
    if (L >= 2 && Q.length < 2) {
      const d = plan.dock, ac = [-d.s, d.c], w = L >= 4 ? 7 : 5, len = 5;
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
        const at = (u, v) => { const x = plan.land.x + ac[0] * (u - 0.5) * 2 * w + d.c * (v - 0.7) * len, z = plan.land.z + ac[1] * (u - 0.5) * 2 * w + d.s * (v - 0.7) * len; return [x, Math.max(g(x, z), 0.3) + lift + 0.02, z]; };
        const p00 = at(i / 6, j / 4), p10 = at((i + 1) / 6, j / 4), p01 = at(i / 6, (j + 1) / 4), p11 = at((i + 1) / 6, (j + 1) / 4);
        const c = (i + j) % 2 ? C.wood : C.woodL;
        tri(p00, p10, p11, c); tri(p00, p11, p01, c);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('colA', new T.Float32BufferAttribute(ca, 3));
    geo.setAttribute('colB', new T.Float32BufferAttribute(cb, 3));
    geo.computeVertexNormals();
    const m = new T.Mesh(geo, groundMat); m.name = 'town-ground'; m.receiveShadow = true; m.renderOrder = 1;
    return m;
  }

  // ---- the things that stand: well or fountain, lamps, benches, tree, board, stall, crates, crane, nets ------------
  function* propsSteps(plan) {
    const B = stream(kit), G = stream(kit), circles = [], lampsAt = [], glows = [];
    const L = plan.level, [cx, cz] = plan.centre, y0 = g(cx, cz);
    // the well, or from a cidade a fountain
    if (L <= 3) {
      B.cyl(0.75, 0.8, 0.8, 12, cx, y0 - 0.1, cz, C.stone); B.cyl(0.62, 0.62, 0.02, 12, cx, y0 + 0.66, cz, C.water);
      for (const s of [-1, 1]) B.box(0.12, 1.9, 0.12, cx + s * 0.7, y0 + 0.5, cz, C.wood);
      for (const s of [-1, 1]) B.add(B.bevelBox(1.0, 0.06, 1.3, 0.02), B.m4(cx + s * 0.38, y0 + 2.55, cz, 0, 0, s * -0.6), C.woodD);
      B.cyl(0.05, 0.05, 1.4, 6, cx - 0.7, y0 + 1.9, cz, C.woodL, 0, Math.PI / 2);
      B.cyl(0.13, 0.11, 0.2, 8, cx + 0.15, y0 + 1.1, cz, C.woodD);
      B.cyl(0.008, 0.008, 0.7, 3, cx + 0.15, y0 + 1.3, cz, C.rope);
      circles.push([cx, cz, 0.85]);
    } else {
      B.cyl(1.7, 1.8, 0.5, 8, cx, y0 - 0.05, cz, C.stone); B.cyl(1.5, 1.5, 0.02, 8, cx, y0 + 0.4, cz, C.water);
      B.cyl(0.22, 0.3, 1.4, 8, cx, y0, cz, C.stoneD); B.cyl(0.6, 0.3, 0.2, 8, cx, y0 + 1.4, cz, C.stone); B.cyl(0.5, 0.5, 0.02, 8, cx, y0 + 1.56, cz, C.water);
      B.add(new T.SphereGeometry(0.18, 8, 6), B.m4(cx, y0 + 1.8, cz), C.stoneD);
      circles.push([cx, cz, 1.85]);
    }
    // the lamps: a post, an arm and a lantern whose glass glows
    for (const [x, z] of plan.lamps) {
      const y = g(x, z);
      B.cyl(0.07, 0.09, 2.7, 6, x, y - 0.1, z, C.iron); B.box(0.5, 0.05, 0.05, x + 0.22, y + 2.55, z, C.iron);
      B.cyl(0.13, 0.1, 0.06, 6, x + 0.45, y + 2.6, z, C.iron); B.add(new T.ConeGeometry(0.17, 0.14, 6), B.m4(x + 0.45, y + 2.62, z), C.iron);
      G.box(0.2, 0.28, 0.2, x + 0.45, y + 2.27, z, C.glass);
      circles.push([x, z, 0.15]);
      lampsAt.push([x + 0.45, y + 2.4, z]);
    }
    // benches round the square, facing in
    for (const b of plan.benches) {
      const y = g(b.x, b.z), c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      B.box(1.5, 0.07, 0.42, b.x, y + 0.42, b.z, C.woodL, b.yaw);
      B.box(1.5, 0.3, 0.06, b.x + s * 0.2, y + 0.5, b.z + c * 0.2, C.wood, b.yaw);
      for (const k of [-0.6, 0.6]) B.box(0.08, 0.42, 0.36, b.x + c * k, y, b.z - s * k, C.woodD, b.yaw);
    }
    // the tree: a trunk and a round crown, at a corner of the square
    if (plan.tree) {
      const { x, z, s } = plan.tree, y = g(x, z);
      B.cyl(0.16 * s, 0.24 * s, 2.6 * s, 7, x, y - 0.1, z, C.bark);
      B.add(new T.IcosahedronGeometry(1.7 * s, 1), B.m4(x, y + 3.4 * s, z, 0.3, 0.2, 0, 1, 0.85, 1), C.leaf);
      B.add(new T.IcosahedronGeometry(1.1 * s, 1), B.m4(x + 0.9 * s, y + 2.9 * s, z + 0.4 * s, 0.5, 0, 0.2), C.leafD);
      B.cyl(0.9, 0.95, 0.25, 10, x, y - 0.05, z, C.stone);
      circles.push([x, z, 0.4]);
    }
    yield;
    // the freight board: two posts, a board with papers, a small roof, a lantern
    {
      const { x, z, yaw } = plan.board, y = g(x, z), c = Math.cos(yaw), s = Math.sin(yaw);
      // the board's face looks along -z of its frame turned by yaw (towards the square)
      const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
      for (const k of [-0.85, 0.85]) { const [px, pz] = at(k, 0); B.box(0.12, 2.3, 0.12, px, y - 0.1, pz, C.woodD, yaw); }
      { const [px, pz] = at(0, 0); B.box(1.9, 1.05, 0.08, px, y + 0.85, pz, C.wood, yaw); B.box(2.0, 0.08, 0.14, px, y + 1.92, pz, C.woodD, yaw); }
      for (const k of [-1, 1]) { const [px, pz] = at(0, k * 0.22); B.add(B.bevelBox(2.3, 0.05, 0.5, 0.02), B.m4(px, y + 2.28 - 0.06, pz, yaw, k * 0.45), C.woodD); }
      // the papers are written and hung by the writing layer (board(id).set), each on its slot
      { const [px, pz] = at(1.05, -0.2); B.box(0.04, 0.3, 0.04, px, y + 1.85, pz, C.iron, yaw); G.box(0.14, 0.2, 0.14, px, y + 1.65, pz, C.glass); lampsAt.push([px, y + 1.75, pz]); }
      for (const k of [-0.85, 0.85]) { const [px, pz] = at(k, 0); circles.push([px, pz, 0.15]); }
      plan.boardTop = [x, y + 1.2, z];
    }
    yield;
    // the market: a stall with a striped awning and the goods on its counter, or a trader's table
    {
      const M = plan.market, y = g(M.x, M.z), c = Math.cos(M.yaw), s = Math.sin(M.yaw);
      const at = (lx, lz) => [M.x + lx * c + lz * s, M.z - lx * s + lz * c];
      // the goods and their tags are put by the writing layer (market(id).set); here the stall, its shelf and the scales
      const S = marketSlots(plan, g), sc = S.scales;
      // the scales: a balance standing on the ground, a post on three feet, a beam and two pans at counter height
      { const fy = sc.foot[1], top = sc.pos[1] - 0.06, fc = Math.cos(M.yaw), fs = Math.sin(M.yaw);
        B.cyl(0.035, 0.045, top + 0.4 - fy, 6, sc.foot[0], fy - 0.02, sc.foot[2], C.iron);
        for (let k = 0; k < 3; k++) { const a = M.yaw + k * 2.094; B.box(0.05, 0.04, 0.36, sc.foot[0] + Math.sin(a) * 0.14, fy, sc.foot[2] + Math.cos(a) * 0.14, C.iron, a); }
        B.box(0.56, 0.03, 0.035, sc.foot[0], top + 0.38, sc.foot[2], C.iron, M.yaw);
        for (const k of [-0.25, 0.25]) { const px = sc.foot[0] + k * fc, pz = sc.foot[2] - k * fs; B.cyl(0.006, 0.006, 0.34, 3, px, top + 0.05, pz, C.rope); B.cyl(0.12, 0.085, 0.035, 10, px, top, pz, C.iron); }
        circles.push([sc.foot[0], sc.foot[2], 0.3]); }
      if (M.kind === 'stall') {
        for (const [lx, lz] of [[-1.1, -0.5], [1.1, -0.5], [-1.1, 0.6], [1.1, 0.6]]) { const [px, pz] = at(lx, lz); B.box(0.1, lz < 0 ? 2.2 : 2.5, 0.1, px, y - 0.05, pz, C.woodD, M.yaw); }
        { const [px, pz] = at(0, -0.45); B.box(2.4, 0.9, 0.6, px, y, pz, C.wood, M.yaw); B.box(2.5, 0.06, 0.7, px, y + 0.9, pz, C.woodL, M.yaw); }
        for (let k = 0; k < 8; k++) { const [px, pz] = at(-1.05 + k * 0.3, 0.05); B.add(B.bevelBox(0.3, 0.05, 1.5, 0.01), B.m4(px, y + 2.4, pz, M.yaw, 0.28), k % 2 ? C.awn1 : C.awn2); }
        // the shelf above the counter, hung from the front posts: what the stall buys sits there
        { const [px, pz] = at(0, -0.52); B.box(2.3, 0.04, 0.3, px, y + 1.56, pz, C.woodL, M.yaw); }
        for (const k of [-1, 1]) { const [px, pz] = at(k * 1.05, -0.52); B.box(0.04, 0.12, 0.26, px, y + 1.46, pz, C.woodD, M.yaw); }
        { const [px, pz] = at(1.25, 0.2); B.box(0.5, 0.45, 0.5, px, y, pz, C.crate, M.yaw + 0.2); }
        circles.push([...at(0, -0.45), 1.2]);
      } else {
        { const [px, pz] = at(0, -0.2); B.box(2.1, 0.75, 0.8, px, y, pz, C.wood, M.yaw); B.box(2.2, 0.04, 0.9, px, y + 0.75, pz, C.awn2, M.yaw); }
        // a riser at the table's back: what it buys sits up there
        { const [px, pz] = at(0, 0.05); B.box(2.0, 0.18, 0.42, px, y + 0.79, pz, C.woodL, M.yaw); }
        circles.push([...at(-0.5, -0.2), 0.6], [...at(0.5, -0.2), 0.6]);
      }
      plan.marketTop = [M.x, y + 1.0, M.z];
    }
    yield;
    // the quay: crates and barrels, bollards at the water, the crane, the nets
    for (const cr of plan.crates) {
      const y = Math.max(g(cr.x, cr.z), 0.2);
      for (let k = 0; k < cr.stack; k++) {
        if (cr.kind === 'barrel') { B.cyl(0.3, 0.3, 0.8, 9, cr.x, y + k * 0.8, cr.z, C.barrel); B.cyl(0.31, 0.31, 0.05, 9, cr.x, y + k * 0.8 + 0.18, cr.z, C.iron); B.cyl(0.31, 0.31, 0.05, 9, cr.x, y + k * 0.8 + 0.58, cr.z, C.iron); }
        else B.box(0.75, 0.6, 0.75, cr.x, y + k * 0.6, cr.z, C.crate, cr.yaw + k * 0.3);
      }
      circles.push([cr.x, cr.z, 0.45]);
    }
    {
      const d = plan.dock, ac = [-d.s, d.c];
      for (const o of [-5, -3, 3, 5]) { const x = plan.land.x + ac[0] * o + d.c * 2.4, z = plan.land.z + ac[1] * o + d.s * 2.4, y = Math.max(g(x, z), 0.25); B.cyl(0.14, 0.17, 0.55, 8, x, y - 0.05, z, C.iron); B.cyl(0.2, 0.2, 0.06, 8, x, y + 0.45, z, C.iron); }
    }
    // the landing's sign: two posts; the board with the name is written by the writing layer
    {
      const ls = landingSign(plan, g);
      for (const [px, pz] of ls.posts) { B.box(0.12, ls.pos[1] - ls.foot + ls.h / 2 + 0.15, 0.12, px, ls.foot - 0.1, pz, C.woodD, ls.yaw); circles.push([px, pz, 0.12]); }
    }
    if (plan.crane) {
      const { x, z, yaw } = plan.crane, y = Math.max(g(x, z), 0.3), fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      B.box(1.4, 0.4, 1.4, x, y - 0.1, z, C.stoneD, yaw);
      B.cyl(0.16, 0.22, 5.2, 8, x, y + 0.3, z, C.wood);
      const tip = new T.Vector3(x + fx * 5.2, y + 5.8, z + fz * 5.2), foot = new T.Vector3(x, y + 1.6, z);
      const jl = tip.distanceTo(foot);
      B.add(new T.CylinderGeometry(0.09, 0.13, jl, 6), new T.Matrix4().compose(tip.clone().add(foot).multiplyScalar(0.5), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), tip.clone().sub(foot).normalize()), new T.Vector3(1, 1, 1)), C.woodD);
      const top = new T.Vector3(x, y + 5.5, z), sl = tip.distanceTo(top);
      B.add(new T.CylinderGeometry(0.02, 0.02, sl, 3), new T.Matrix4().compose(tip.clone().add(top).multiplyScalar(0.5), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), tip.clone().sub(top).normalize()), new T.Vector3(1, 1, 1)), C.rope);
      B.cyl(0.015, 0.015, 3.4, 3, tip.x, tip.y - 3.4, tip.z, C.rope);
      B.add(new T.TorusGeometry(0.12, 0.03, 4, 8, Math.PI * 1.5), B.m4(tip.x, tip.y - 3.5, tip.z), C.iron);
      B.box(0.5, 0.5, 0.5, tip.x, tip.y - 4.2, tip.z, C.crate);
      B.cyl(0.25, 0.25, 0.7, 10, x - fz * 0.5, y + 0.9, z + fx * 0.5, C.woodL, 0, Math.PI / 2);
      circles.push([x, z, 0.8]);
    }
    if (plan.nets) {
      const { x, z, yaw } = plan.nets, y = g(x, z), c = Math.cos(yaw), s = Math.sin(yaw);
      const at = (lx) => [x + lx * c, z - lx * s];
      for (const k of [-1.8, 0, 1.8]) { const [px, pz] = at(k); B.box(0.1, 1.9, 0.1, px, y - 0.1, pz, C.woodD, yaw); circles.push([px, pz, 0.12]); }
      { const [px, pz] = at(0); B.box(3.7, 0.04, 0.04, px, y + 1.75, pz, C.rope, yaw); }
      // the net hangs in a sag: a lattice of cords
      for (let i = 0; i <= 12; i++) { const lx = -1.75 + i * 0.29, sag = 0.18 * Math.sin(Math.PI * ((lx + 1.8) % 1.8) / 1.8), [px, pz] = at(lx); B.box(0.015, 1.15 - sag, 0.015, px, y + 0.55 + sag, pz, C.net, yaw); }
      for (let j = 0; j < 6; j++) { const [px, pz] = at(0); B.box(3.6, 0.015, 0.015, px, y + 0.6 + j * 0.2, pz, C.net, yaw); }
      for (let k = 0; k < 4; k++) B.add(new T.TorusGeometry(0.09, 0.03, 4, 8), B.m4(...((p) => [p[0], y + 0.6, p[1]])(at(-1.5 + k)), 0, Math.PI / 2), ['#e8c050', '#ffd860']);
    }
    // the smithy's anvil before its door
    for (const l of plan.byUse('smithy')) {
      const [fx, fz] = l.front ?? [0, 1], x = l.door[0] + fx * 1.1 - fz * 1.2, z = l.door[1] + fz * 1.1 + fx * 1.2, y = g(x, z);
      B.cyl(0.24, 0.27, 0.55, 9, x, y, z, C.woodD); B.box(0.42, 0.12, 0.18, x, y + 0.57, z, C.iron); B.box(0.32, 0.16, 0.2, x, y + 0.69, z, C.iron);
      circles.push([x, z, 0.35]);
    }
    yield;
    // a lantern by every door: the windows' warmth the game need not tell (a bracket on the wall and its glass)
    for (const l of plan.lots) {
      const [fx, fz] = l.front ?? [0, 1], sx = -fz, sz = fx;
      const x = l.door[0] - fx * 0.5 + sx * 0.75, z = l.door[1] - fz * 0.5 + sz * 0.75, y = Math.max(l.floor, g(l.door[0], l.door[1])) + 2.0;
      B.box(0.05, 0.05, 0.3, x + fx * 0.12, y + 0.2, z + fz * 0.12, C.iron, Math.atan2(fx, fz));
      G.box(0.16, 0.24, 0.16, x + fx * 0.25, y - 0.05, z + fz * 0.25, C.glass);
      glows.push([x + fx * 0.25, y + 0.05, z + fz * 0.25]);
      if (l.li % 12 === 11) yield;
    }
    yield;
    const mesh = B.mesh('town-props', { flat: true });
    const glass = new T.Mesh(G.geometry(), glassMat); glass.name = 'town-glass';
    return { mesh, glass, circles, lampsAt, glows };
  }

  // ---- the port as a port: the quay's edge, its cranes and freight, the stalls, boats on the beach, washing, a bell ----
  // `day` holds the stalls set out (awnings, goods), `night` the same stalls shuttered; the rest stands always.
  function* portSteps(plan) {
    let B = stream(kit);
    const Dy = stream(kit), Nt = stream(kit), circles = [], lampsAt = [], meshes = [];
    // each piece of the port a mesh of its own, so no one merge is long
    const flush = (name) => { if (B.list.length) meshes.push(B.mesh(name, { flat: true })); B = stream(kit); };
    const L = plan.level, Q = plan.quayLine ?? [], o = plan.out, d = plan.dock;
    const up = new T.Vector3(0, 1, 0), qq = new T.Quaternion(), one = new T.Vector3(1, 1, 1);
    const rod = (P, a, b, r, col, n = 6) => { const l = a.distanceTo(b); if (l < 1e-3) return; qq.setFromUnitVectors(up, b.clone().sub(a).normalize()); P.add(new T.CylinderGeometry(r * 0.9, r, l, n), new T.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), qq, one), col); };
    const box = (P, w, h, dd, x, y, z, col, ry = 0) => (Math.min(w, h, dd) >= 0.3 ? P.box(w, h, dd, x, y, z, col, ry) : P.add(new T.BoxGeometry(w, h, dd), P.m4(x, y + h / 2, z, ry), col));
    // the pier's root stays open: nothing on the edge within reach of its axis
    const px0 = d.x + d.c * (d.d0 - 4), pz0 = d.z + d.s * (d.d0 - 4), px1 = d.x + d.c * d.d1, pz1 = d.z + d.s * d.d1;
    const byPier = (x, z, m) => { const sx = px1 - px0, sz = pz1 - pz0, t = clamp(((x - px0) * sx + (z - pz0) * sz) / (sx * sx + sz * sz), 0, 1); return Math.hypot(x - px0 - sx * t, z - pz0 - sz * t) < (d.half ?? 1.6) + m; };
    if (Q.length > 1) {
      // the coping along the edge, stone steps down every twenty metres, bollards, and the edge kept (circles) between
      const len = Q.length - 1, steps = new Set();
      for (let i = 5; i < len - 2; i += 10) steps.add(i);
      for (let i = 0; i < len; i++) {
        const a = Q[i], b = Q[i + 1], mxp = (a.x + b.x) / 2, mzp = (a.z + b.z) / 2, l = Math.hypot(b.x - a.x, b.z - a.z), yaw = Math.atan2(b.x - a.x, b.z - a.z);
        if (i % 5 === 4) yield;
        if (byPier(mxp, mzp, 1.4)) continue;
        const y = Math.max(g(mxp, mzp), plan.quayY);
        if (steps.has(i)) {
          const [fx, fz] = a.foot, dl = Math.hypot(fx - a.x, fz - a.z) + 1.5;
          for (let k = 0; k < 7; k++) { const t = (k + 0.5) / 7, x = mxp + o[0] * dl * t, z = mzp + o[1] * dl * t; box(B, 1.5, 0.22, dl / 7 + 0.05, x, Math.max(g(x, z), -0.6) + 0.02, z, k % 2 ? C.quay : C.quayD, yaw + Math.PI / 2); }
          continue;
        }
        box(B, 0.5, 0.22, l + 0.04, mxp + o[0] * 0.1, y + 0.02, mzp + o[1] * 0.1, i % 2 ? C.quayL : C.quay, yaw);
        for (let k = 0; k < 3; k++) { const t = (k + 0.5) / 3; circles.push([a.x + (b.x - a.x) * t + o[0] * 0.15, a.z + (b.z - a.z) * t + o[1] * 0.15, 0.36]); }
        if (i % 4 === 2) {
          const x = mxp - o[0] * 0.35, z = mzp - o[1] * 0.35, yb = Math.max(g(x, z), plan.quayY);
          B.cyl(0.16, 0.2, 0.62, 8, x, yb - 0.05, z, C.iron); B.cyl(0.24, 0.24, 0.08, 8, x, yb + 0.5, z, C.iron);
          // a fender hung over the edge beside it: a rope and a woven bumper
          if (i % 8 === 2) { rod(B, new T.Vector3(x, yb + 0.35, z), new T.Vector3(mxp + o[0] * 0.5, y - 0.2, mzp + o[1] * 0.5), 0.02, C.rope, 3); B.add(new T.CylinderGeometry(0.22, 0.22, 0.7, 8).rotateZ(Math.PI / 2), B.m4(mxp + o[0] * 0.6, y - 0.45, mzp + o[1] * 0.6, yaw + Math.PI / 2), C.rope); }
        }
      }
      yield;
      // the cranes: a stone plinth, a mast, a long jib out over the water, its fall, a drum and a load in the air
      for (const cr of plan.cranes ?? []) {
        const { x, z, yaw } = cr, y = Math.max(g(x, z), plan.quayY), fx = -Math.sin(yaw), fz = -Math.cos(yaw), sx = -fz, sz = fx;
        B.box(2.4, 0.6, 2.4, x, y - 0.15, z, C.quayD, yaw);
        rod(B, new T.Vector3(x, y + 0.4, z), new T.Vector3(x, y + 8.2, z), 0.28, C.woodD, 8);
        for (const k of [-1, 1]) rod(B, new T.Vector3(x - fx * 1.0 + sx * k * 0.9, y + 0.4, z - fz * 1.0 + sz * k * 0.9), new T.Vector3(x, y + 4.5, z), 0.09, C.wood, 5);
        const foot = new T.Vector3(x, y + 2.2, z), tip = new T.Vector3(x + fx * 9.5, y + 9.8, z + fz * 9.5), head = new T.Vector3(x, y + 8.2, z);
        rod(B, foot, tip, 0.18, C.wood, 6); rod(B, head, tip, 0.035, C.rope, 3);
        rod(B, head, new T.Vector3(x - fx * 3.4, y + 0.4, z - fz * 3.4), 0.035, C.rope, 3);
        B.box(0.6, 0.6, 0.6, x - fx * 3.4, y - 0.05, z - fz * 3.4, C.stoneD, yaw);
        const hang = 4.2 + (plan.key % 3);
        B.cyl(0.02, 0.02, hang, 3, tip.x, tip.y - hang, tip.z, C.rope);
        B.add(new T.TorusGeometry(0.16, 0.04, 4, 8, Math.PI * 1.5), B.m4(tip.x, tip.y - hang - 0.1, tip.z), C.iron);
        B.box(0.9, 0.7, 0.9, tip.x, tip.y - hang - 0.95, tip.z, C.crate, yaw + 0.3);
        B.add(new T.CylinderGeometry(0.45, 0.45, 1.4, 12).rotateZ(Math.PI / 2), B.m4(x - fx * 1.3, y + 1.0, z - fz * 1.3, yaw + Math.PI / 2), C.woodL);
        for (const k of [-0.8, 0.8]) box(B, 0.14, 1.4, 0.9, x - fx * 1.3 + sx * k, y, z - fz * 1.3 + sz * k, C.wood, yaw);
        circles.push([x, z, 1.35], [x - fx * 1.3, z - fz * 1.3, 0.9], [x - fx * 3.4, z - fz * 3.4, 0.4]);
        yield;
      }
      yield;
    }
    // the freight piled on the apron
    let npile = 0;
    for (const p of plan.piles ?? []) {
      const y = Math.max(g(p.x, p.z), plan.quayY ?? 0.2) - 0.02, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      if (p.kind === 'barrel') {
        for (let k = 0; k < 3; k++) { const ox = (k - 1) * 0.66 * c, oz = -(k - 1) * 0.66 * s; B.cyl(0.3, 0.3, 0.8, 9, p.x + ox, y, p.z + oz, C.barrel); B.cyl(0.31, 0.31, 0.05, 9, p.x + ox, y + 0.6, p.z + oz, C.iron); }
        if (p.stack > 1) B.add(new T.CylinderGeometry(0.3, 0.3, 0.8, 9).rotateZ(Math.PI / 2), B.m4(p.x, y + 1.08, p.z, p.yaw), C.barrel);
      } else if (p.kind === 'sacks') {
        for (let k = 0; k < 2 + p.stack * 2; k++) B.shape('sack', () => new T.SphereGeometry(0.34, 7, 5).scale(1.2, 0.6, 0.8), B.m4(p.x + ((k % 3) - 1) * 0.5 * c, y + 0.18 + Math.floor(k / 3) * 0.36, p.z - ((k % 3) - 1) * 0.5 * s, p.yaw + k), C.rope);
      } else {
        for (let k = 0; k < p.stack; k++) for (let j = 0; j < (k ? 1 : 2); j++) B.box(0.9, 0.75, 0.9, p.x + (j - (k ? 0 : 0.5)) * 0.95 * c, y + k * 0.75, p.z - (j - (k ? 0 : 0.5)) * 0.95 * s, (k + j) % 2 ? C.crate : C.woodL, p.yaw + k * 0.15);
      }
      circles.push([p.x, p.z, 1.0]);
      if (++npile % 4 === 0) yield;
    }
    yield;
    // the square's stalls: by day an awning and goods on the counter, by night the counter boarded and the awning furled
    const AWN = [[C.awn1, C.awn2], [['#3f8fd0', '#4aa0f0'], C.awn2], [['#e8b040', '#f8c858'], C.awn2], [['#4a8a4a', '#5aa84a'], C.awn2]];
    const goodsCol = Object.values(GOODS);
    for (const st of plan.stalls ?? []) {
      const y = g(st.x, st.z), c = Math.cos(st.yaw), s = Math.sin(st.yaw), at = (lx, lz) => [st.x + lx * c + lz * s, st.z - lx * s + lz * c];
      for (const [lx, lz, h] of [[-0.95, -0.4, 2.1], [0.95, -0.4, 2.1], [-0.95, 0.5, 2.3], [0.95, 0.5, 2.3]]) { const [px, pz] = at(lx, lz); box(B, 0.09, h, 0.09, px, y - 0.05, pz, C.woodD, st.yaw); }
      { const [px, pz] = at(0, -0.4); B.box(2.0, 0.85, 0.55, px, y, pz, C.wood, st.yaw); }
      const [a1, a2] = AWN[st.k % AWN.length];
      for (let k = 0; k < 7; k++) { const [px, pz] = at(-0.9 + k * 0.3, 0.05); Dy.shape('awning', () => Dy.bevelBox(0.3, 0.05, 1.3, 0.01), Dy.m4(px, y + 2.25, pz, st.yaw, 0.26), k % 2 ? a1 : a2); }
      for (let k = 0; k < 6; k++) { const [px, pz] = at(-0.75 + k * 0.3, -0.42), gc = goodsCol[(st.k * 5 + k) % goodsCol.length]; Dy.shape('good', () => new T.IcosahedronGeometry(0.11, 0), Dy.m4(px, y + 0.94, pz, k), [gc, gc]); }
      { const [px, pz] = at(0, -0.12); box(Nt, 2.0, 0.85, 0.05, px, y + 0.85, pz, C.woodD, st.yaw); }
      { const [px, pz] = at(0, 0.5); Nt.add(new T.CylinderGeometry(0.12, 0.12, 2.0, 7).rotateZ(Math.PI / 2), Nt.m4(px, y + 2.2, pz, st.yaw), a1); }
      circles.push([...at(0, -0.1), 1.0]);
      yield;
    }
    yield;
    // boats pulled up on the beach: a hull heeled a little, a thwart, oars along it
    for (const bt of plan.beached ?? []) {
      const y = g(bt.x, bt.z), col = bt.tint < 0.33 ? ['#3f6f9a', '#4a80b0'] : bt.tint < 0.66 ? ['#a04a3a', '#c0604a'] : ['#e8dcc4', '#f4ecd8'];
      B.add(new T.SphereGeometry(1, 10, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.75, 0.5, bt.len / 2), B.m4(bt.x, y + 0.42, bt.z, bt.yaw, 0, 0.12), col);
      B.add(new T.BoxGeometry(1.3, 0.05, 0.22), B.m4(bt.x, y + 0.35, bt.z, bt.yaw), C.woodL);
      for (const k of [-0.15, 0.15]) B.add(new T.BoxGeometry(0.06, 0.04, bt.len * 0.8), B.m4(bt.x + Math.cos(bt.yaw) * k, y + 0.45, bt.z - Math.sin(bt.yaw) * k, bt.yaw + 0.08), C.wood);
      circles.push([bt.x, bt.z, 0.8], [bt.x + Math.sin(bt.yaw) * bt.len * 0.3, bt.z + Math.cos(bt.yaw) * bt.len * 0.3, 0.6], [bt.x - Math.sin(bt.yaw) * bt.len * 0.3, bt.z - Math.cos(bt.yaw) * bt.len * 0.3, 0.6]);
    }
    yield;
    // washing lines by the houses: two posts, the line, a few cloths hung
    const CLOTH = [C.paper, ['#3f8fd0', '#4aa0f0'], C.awn1, ['#e8b040', '#f8c858'], C.awn2];
    for (const w of plan.washing ?? []) {
      const [ax, az] = w.a, [bx, bz] = w.b, ya = g(ax, az), yb = g(bx, bz), yaw = Math.atan2(bx - ax, bz - az), l = Math.hypot(bx - ax, bz - az);
      box(B, 0.08, 1.9, 0.08, ax, ya - 0.1, az, C.woodD); box(B, 0.08, 1.9, 0.08, bx, yb - 0.1, bz, C.woodD);
      rod(B, new T.Vector3(ax, ya + 1.75, az), new T.Vector3(bx, yb + 1.75, bz), 0.01, C.rope, 3);
      const n = Math.max(2, Math.floor(l / 0.7));
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ya + (yb - ya) * t + 1.75 - 0.12 * Math.sin(Math.PI * t), h = 0.4 + (Math.floor(w.seed * 7 + k) % 3) * 0.12; B.add(new T.BoxGeometry(0.02, h, 0.42), B.m4(x, y - h / 2, z, yaw + Math.PI / 2), CLOTH[Math.floor(w.seed * 10 + k) % CLOTH.length]); }
      circles.push([ax, az, 0.12], [bx, bz, 0.12]);
      yield;
    }
    // more trees about the square of a bigger town
    for (const t of plan.moreTrees ?? []) {
      const y = g(t.x, t.z), sc = t.s;
      B.cyl(0.14 * sc, 0.22 * sc, 2.6 * sc, 7, t.x, y - 0.1, t.z, C.bark);
      B.add(new T.IcosahedronGeometry(1.6 * sc, 1), B.m4(t.x, y + 3.3 * sc, t.z, 0.7, 0.2, 0, 1, 0.85, 1), C.leaf);
      B.add(new T.IcosahedronGeometry(1.0 * sc, 1), B.m4(t.x - 0.8 * sc, y + 2.8 * sc, t.z + 0.3 * sc, 0.2), C.leafD);
      circles.push([t.x, t.z, 0.35]);
    }
    // the bell: in a frame of two posts by the chapel's door (by the harbour office where there is no chapel)
    const bl = plan.byUse('chapel')[0] ?? plan.byUse('office')[0];
    if (bl && L >= 3) {
      const [fx, fz] = bl.front ?? [0, 1], sx = -fz, sz = fx, x = bl.door[0] + fx * 1.4 + sx * 1.8, z = bl.door[1] + fz * 1.4 + sz * 1.8, y = g(x, z);
      for (const k of [-0.6, 0.6]) box(B, 0.14, 2.7, 0.14, x + sx * k, y - 0.1, z + sz * k, C.woodD);
      box(B, 1.5, 0.16, 0.18, x, y + 2.6, z, C.woodD, Math.atan2(sx, sz) + Math.PI / 2);
      B.add(new T.CylinderGeometry(0.16, 0.32, 0.46, 12, 1, true), B.m4(x, y + 2.12, z), ['#b08a3a', '#d8b050']);
      B.add(new T.SphereGeometry(0.16, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), B.m4(x, y + 2.35, z), ['#b08a3a', '#d8b050']);
      B.cyl(0.006, 0.006, 1.6, 3, x + sx * 0.5, y + 0.6, z + sz * 0.5, C.rope);
      circles.push([x + sx * 0.6, z + sz * 0.6, 0.12], [x - sx * 0.6, z - sz * 0.6, 0.12]);
    }
    flush('town-port');
    const day = Dy.list.length ? Dy.mesh('town-stalls-day', { flat: true }) : null;
    const night = Nt.list.length ? Nt.mesh('town-stalls-night', { flat: true }) : null;
    return { meshes, day, night, circles, lampsAt };
  }

  // ---- the port's own yard (trade.js portYard): drawn like the yard the two build, with a winch of its own ------------
  function* yardOf(plan) {
    const Y = plan.yard; if (!Y) return null;
    const y0 = g(Y.x, Y.z);
    const w = yield* yardSteps(kit, Y, y0, { winch: true });
    const grp = new T.Group(); grp.name = `town-yard-${plan.id}`;
    grp.position.set(Y.x, y0, Y.z); grp.rotation.y = Y.yaw ?? 0; grp.add(w.mesh); grp.updateMatrixWorld(true);
    const v = new T.Vector3(), circles = w.circles.map(([lx, lz, r]) => { v.set(lx, 0, lz).applyMatrix4(grp.matrixWorld); return [v.x, v.z, r]; });
    const glowAt = w.glowAt ? new T.Vector3(...w.glowAt).applyMatrix4(grp.matrixWorld) : null;
    return { group: grp, circles, glowAt };
  }

  // ---- what reads from afar: the lights, the smoke, the lighthouse ------------------------------------------------
  function farOf(plan) {
    const grp = new T.Group(); grp.name = `town-far-${plan.id}`;
    const P = [], S = [], Sd = [];
    const L = plan.level;
    // a window light at every house's front, a door lantern, the square's lamps, and a lamp at the pier's root
    for (const l of plan.lots) {
      const [fx, fz] = l.front ?? [0, 1], sx = -fz, sz = fx, base = Math.max(l.floor, g(l.door[0], l.door[1]));
      P.push([l.door[0] - fx * 0.45 + sx * 0.75 + fx * 0.25, base + 2.05, l.door[1] - fz * 0.45 + sz * 0.75 + fz * 0.25, 0.9, (l.li * 0.37) % 1]);
      // a window or two on each storey of the front, more on a wide house: a port reads from the sea by them at night
      const wide = Math.abs(sx) > 0.5 ? l.box[2] - l.box[0] : l.box[3] - l.box[1], per = Math.max(1, Math.min(3, Math.floor(wide / 2.6)));
      for (let k = 0; k <= Math.max(0, l.top - l.base); k++) for (let j = 0; j < per; j++) {
        if (k === 0 && j === 0 && per > 1) continue;
        const o = per === 1 ? -(0.6 + 0.3 * k) : (j - (per - 1) / 2) * (wide / per), wx = l.door[0] - fx * 0.5 + sx * o, wz = l.door[1] - fz * 0.5 + sz * o;
        P.push([wx, base + 1.3 + k * 2.4, wz, 0.75, (l.li * 0.61 + k * 0.3 + j * 0.17) % 1]);
      }
    }
    for (const [x, z] of plan.lamps) P.push([x + 0.45, g(x, z) + 2.4, z, 1.1, 0.05]);
    const pg = new T.BufferGeometry();
    pg.setAttribute('position', new T.Float32BufferAttribute(P.flatMap((p) => p.slice(0, 3)), 3));
    pg.setAttribute('aSize', new T.Float32BufferAttribute(P.map((p) => p[3]), 1));
    pg.setAttribute('aSeed', new T.Float32BufferAttribute(P.map((p) => p[4]), 1));
    const pts = new T.Points(pg, lightMat); pts.frustumCulled = false; pts.renderOrder = 5; pts.name = 'town-lights';
    grp.add(pts);
    // chimneys: every other house, the tavern and the smithy (darker), from level 2 more of them
    for (const l of plan.lots) {
      const smithy = l.use === 'smithy', burns = smithy || l.use === 'tavern' || (l.use === 'house' && (l.li % (L >= 3 ? 2 : 3) === 0));
      if (!burns) continue;
      const x = l.mid[0] + (l.box[2] - l.box[0]) * 0.22, z = l.mid[1] + (l.box[3] - l.box[1]) * 0.18, y = (l.top) * 2.4 + 1.0;
      for (let k = 0; k < 7; k++) { S.push(x, y, z); Sd.push((l.li * 0.13 + k / 7) % 1, smithy ? 1 : 0.15); }
    }
    let smoke = null;
    if (S.length) {
      const sg = new T.BufferGeometry();
      sg.setAttribute('position', new T.Float32BufferAttribute(S, 3));
      sg.setAttribute('aSeed', new T.Float32BufferAttribute(Sd.filter((_, i) => i % 2 === 0), 1));
      sg.setAttribute('aDark', new T.Float32BufferAttribute(Sd.filter((_, i) => i % 2 === 1), 1));
      smoke = new T.Points(sg, smokeMat); smoke.frustumCulled = false; smoke.renderOrder = 4; smoke.name = 'town-smoke';
      grp.add(smoke);
    }
    // the lighthouse of a porto grande: its lamp and its beam turning, over the lighthouse lot's top
    let beam = null, beamGlow = null, lampAt = null;
    const lh = plan.byUse('lighthouse')[0];
    if (lh) {
      lampAt = new T.Vector3(lh.mid[0], lh.top * 2.4 + 0.9, lh.mid[1]);
      const S3 = 3.2, bg = new T.ConeGeometry(1.5 * S3, 11 * S3, 18, 1, true);
      bg.translate(0, -5.5 * S3, 0); bg.rotateZ(Math.PI / 2);
      const bm = new T.ShaderMaterial({
        transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
        uniforms: { uColor: { value: new T.Color('#ffd27a') }, uOpacity: { value: 0 }, uLen: { value: 11 * S3 } },
        vertexShader: 'uniform float uLen; varying float vX; varying vec3 vN, vV; void main() { vX = position.x / uLen; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = mv.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform vec3 uColor; uniform float uOpacity; varying float vX; varying vec3 vN, vV; void main() { float f = abs(dot(normalize(vN), normalize(-vV))); gl_FragColor = vec4(uColor * uOpacity * pow(f, 1.5) * pow(1.0 - clamp(vX, 0.0, 1.0), 1.6), 1.0);\n#include <colorspace_fragment>\n}',
      });
      beam = new T.Group(); beam.position.copy(lampAt);
      for (const turn of [0, Math.PI]) { const b = new T.Mesh(bg, bm); b.rotation.y = turn; b.frustumCulled = false; beam.add(b); }
      beamGlow = glowSprite(T, '#ffd27a', 6, 0, { fog: false }); beamGlow.position.copy(lampAt);
      grp.add(beam, beamGlow);
      beam.userData.mat = bm;
    }
    // the houses as plain blocks, one per column of a lot (a little inside the real walls), one draw for the town:
    // what stands there from afar while the houses themselves need not be drawn (a phone gives the houses' solver
    // only the near towns: `townDrawn(id)`)
    const BK = stream(kit), WALLS = [['#e8dcc4', '#f4ecd8'], ['#d8c8b0', '#ece0cc'], ['#c8d4dc', '#dce6ec'], ['#e4ccc0', '#f2dcd0']], ROOF = ['#9a5a44', '#b06a50'];
    for (const l of plan.lots) {
      const cols = new Map();
      for (const c of l.cells) { const k = `${c[0]},${c[2]}`; const v = cols.get(k); cols.set(k, v ? [Math.min(v[0], c[1]), Math.max(v[1], c[1])] : [c[1], c[1]]); }
      const wall = WALLS[l.li % WALLS.length];
      for (const [k, [lo, hi]] of cols) {
        const [gx, gz] = k.split(',').map(Number), y0 = lo * 2.4, y1 = (hi + 1) * 2.4 - 0.2;
        BK.shape('wall', () => new T.BoxGeometry(CELLW - 0.3, 1, CELLW - 0.3), BK.m4((gx + 0.5) * CELLW, (y0 + y1) / 2, (gz + 0.5) * CELLW, 0, 0, 0, 1, y1 - y0, 1), wall);
        BK.shape('roof', () => new T.BoxGeometry(CELLW - 0.2, 0.2, CELLW - 0.2), BK.m4((gx + 0.5) * CELLW, y1 + 0.1, (gz + 0.5) * CELLW), ROOF);
      }
    }
    let blocks = null;
    if (BK.list.length) { blocks = BK.mesh('town-blocks', { ink: false }); blocks.castShadow = false; grp.add(blocks); }
    group.add(grp);
    return { group: grp, pts, smoke, beam, beamGlow, lampAt, blocks };
  }

  // ---- the life of the towns -----------------------------------------------------------------------------------------
  const sigOf = (t) => JSON.stringify([t.id, t.level, t.style, t.square, t.lots.map((l) => [l.id, l.use, l.cells.length, l.front]), t.people, t.name ?? '', (t.sells ?? []).map((s) => s.item ?? s), t.post ?? null, t.quay?.length ?? 0, t.yard ? [t.yard.x, t.yard.z, t.yard.yaw] : null, t.routes ?? 0]);
  function set(list = []) {
    const keep = new Set();
    for (const town of list) {
      if (!town || !Array.isArray(town.lots)) continue;
      keep.add(town.id);
      const sig = sigOf(town), cur = recs.get(town.id);
      if (cur && cur.sig === sig) continue;
      if (cur) drop(town.id);
      recs.set(town.id, { town, sig, plan: null, far: null, near: null, dirty: true, papers: cur?.papers ?? null, goods: cur?.goods ?? null });
    }
    for (const id of [...recs.keys()]) if (!keep.has(id)) drop(id);
    clearSig = '';
  }
  // ---- the writing layer: the board's papers, the market's goods and tags, the landing's sign ---------------------
  const nameOf = (item) => ITEMS[item]?.name ?? String(item ?? '');
  /** A freight paper's words: { thing, count, to, pay } (or a written spec of its own: { title, lines }). */
  function paperSpec(p) {
    if (p.title || p.lines) return p;
    const lines = [];
    if (p.count != null) lines.push(`× ${p.count}`);
    if (p.to) lines.push(`para ${p.to}`);
    if (p.pay != null) lines.push({ text: `paga ${p.pay} moedas`, bold: true, size: 0.14 });
    return { title: nameOf(p.thing ?? p.item), lines };
  }
  /** What a market place shows when the game has not said: the town's own goods and their price of one. */
  function defaultGood(plan, side, i) {
    const l = (side === 'sells' ? plan.sells : plan.buys)[i];
    if (!l) return null;
    return typeof l === 'string' ? { item: l } : { item: l.item, price: l.one, n: l.stock };
  }
  function place(obj, pos, yaw, tilt = 0, lean = 0) {
    obj.position.set(pos[0], pos[1], pos[2]); obj.rotation.set(0, yaw, 0, 'YXZ');
    if (lean) obj.rotateX(lean);
    if (tilt) obj.rotateZ(tilt);
  }
  function dropWrit(rec) {
    const w = rec.near?.writ; if (!w) return;
    for (const it of w.items) it.dispose();
    if (w.piles) { w.group.remove(w.piles); w.piles.geometry.dispose(); }
    w.group.removeFromParent();
    rec.near.writ = null;
  }
  function buildWrit(rec) {
    if (!rec.near) return;
    dropWrit(rec);
    const plan = planOf(rec), grp = new T.Group(); grp.name = `town-writing-${plan.id}`;
    const items_ = [], B = stream(kit);
    let piled = 0;
    // the board: the game's papers, or (until it says) a few blank notes pinned up
    const slots = boardSlots(plan, g), owned = rec.papers != null;
    for (const sl of slots) {
      const p = owned ? rec.papers[sl.i] : (sl.i < 2 + plan.level ? {} : null);
      if (!p) continue;
      const it = writing.written('paper', owned ? paperSpec(p) : {}, { seed: plan.key + sl.i });
      place(it.object, sl.pos, sl.yaw, sl.tilt); it.object.userData.mark = `board:${sl.i}`; grp.add(it.object); items_.push(it);
    }
    // the market: a good in each place and its tag
    const M = marketSlots(plan, g);
    for (const side of ['sells', 'buys']) {
      for (const a of M[side]) {
        const set = rec.goods?.[side]?.[a.i];
        const v = set === undefined ? defaultGood(plan, side, a.i) : set;
        if (!v) continue;
        // the good: the thing itself (items.js), a pile as big as the stock says, on a shallow tray
        const [x, y, z] = a.pos;
        B.box(0.36, 0.03, 0.32, x, y, z, C.crate, a.yaw); piled++;
        if (items) {
          const it = items.item(v.item).set(Math.max(1, Math.min(v.n ?? 4, 40)));
          it.object.position.set(x, y + 0.03, z); it.object.rotation.y = a.yaw; it.object.userData.mark = `market:${side}:${a.i}`; grp.add(it.object); items_.push(it);
        } else { const col = GOODS[v.item] ?? '#c8b080'; B.add(new T.IcosahedronGeometry(0.12, 0).scale(1, 0.6, 1), B.m4(x, y + 0.14, z), [col, col]); }
        if (v.price != null || v.label) {
          const label = v.label ?? nameOf(v.item);
          const price = v.price != null ? (side === 'buys' ? `paga ${v.price}` : `${v.price} moedas`) : '';
          const it = writing.written('tag', { title: label, lines: price ? [price] : [] }, { seed: plan.key + a.i * 7 + (side === 'buys' ? 50 : 0) });
          place(it.object, a.tag.pos, a.tag.yaw, 0, a.tag.lean); it.object.userData.mark = `market:${side}:${a.i}`; grp.add(it.object); items_.push(it);
        }
      }
    }
    let piles = null;
    if (piled) { piles = B.mesh('town-goods', { flat: true }); grp.add(piles); }
    // the landing's sign: the settlement's name, on both faces
    if (plan.name) {
      const ls = landingSign(plan, g);
      for (const back of [0, 1]) {
        const it = writing.written('sign', { title: plan.name }, { w: ls.w, h: ls.h, seed: plan.key });
        const off = back ? -0.026 : 0.026;
        place(it.object, [ls.pos[0] + Math.sin(ls.yaw) * off, ls.pos[1], ls.pos[2] + Math.cos(ls.yaw) * off], ls.yaw + (back ? Math.PI : 0));
        it.object.userData.mark = 'sign'; grp.add(it.object); items_.push(it);
      }
    }
    rec.near.group.add(grp);
    rec.near.writ = { group: grp, items: items_, piles };
    rec.writDirty = false;
  }

  function dropNear(rec) {
    if (rec.job) { rec.job.return?.(); rec.job = null; }
    if (rec.pending) { rec.pending.traverse((o) => o.geometry?.dispose()); rec.pending = null; }
    if (!rec.near) return;
    dropWrit(rec);
    group.remove(rec.near.group);
    rec.near.group.traverse((o) => { if (o.geometry && o.geometry !== undefined) o.geometry.dispose(); });
    for (const k of ['', ':port', ':yard']) walker.removeCircles(`town${rec.town.id}${k}`);
    rec.near = null;
  }
  function drop(id) {
    const rec = recs.get(id); if (!rec) return;
    dropNear(rec);
    if (rec.far) { group.remove(rec.far.group); rec.far.group.traverse((o) => o.geometry?.dispose()); }
    recs.delete(id);
  }
  /** Lays out town `rec` for up to `until` (performance.now()), carrying on next time; true when laid out. */
  function planStep(rec, until = Infinity) {
    if (!rec.plan) {
      rec.planJob ??= planSteps(rec.town, { seed, solid: walker.solid, heightAt: (x, z) => walker.heightAt(x, z) });
      let r;
      do { const a = performance.now(); r = rec.planJob.next(); slow('plan', performance.now() - a); } while (!r.done && performance.now() < until);
      if (!r.done) return false;
      rec.plan = r.value; rec.planJob = null;
      clearSig = '';
      if (performance.now() >= until) return true;
    }
    if (!rec.far) { const a = performance.now(); rec.far = farOf(rec.plan); slow('far', performance.now() - a); }
    return true;
  }
  /** The plan of town `rec`, laid out now if it was not. */
  function planOf(rec) { planStep(rec); return rec.plan; }
  /**
   * The near town, built a piece a frame (the ground, the props, the port, its yard, then the writing) so a porto
   * grande coming into view never stops the frame; shown when the last piece is in.
   */
  function* nearSteps(rec) {
    const plan = planOf(rec), grp = new T.Group(); grp.name = `town-${plan.id}`;
    rec.pending = grp;
    rec.stage = 'ground'; grp.add(yield* groundSteps(plan));
    yield;
    rec.stage = 'props'; const P = yield* propsSteps(plan);
    grp.add(P.mesh, P.glass);
    yield;
    rec.stage = 'port'; const port = yield* portSteps(plan);
    for (const m of [...port.meshes, port.day, port.night]) if (m) grp.add(m);
    yield;
    rec.stage = 'yard'; const yd = yield* yardOf(plan);
    if (yd) grp.add(yd.group);
    yield;
    rec.stage = 'writing';
    const gl = P.glows.map((p) => { const s = glowSprite(T, '#ffc070', 0.9, 0, { fog: true }); s.position.set(...p); grp.add(s); return s; });
    const lampGl = P.lampsAt.map((p) => { const s = glowSprite(T, '#ffc070', 1.4, 0, { fog: true }); s.position.set(...p); grp.add(s); return s; });
    rec.pending = null;
    group.add(grp);
    walker.addCircles(`town${plan.id}`, P.circles);
    walker.addCircles(`town${plan.id}:port`, port.circles);
    if (yd) walker.addCircles(`town${plan.id}:yard`, yd.circles);
    rec.near = { group: grp, glows: [...gl, ...lampGl], lampsAt: P.lampsAt.map((p) => new T.Vector3(...p)), writ: null, day: port.day, night: port.night, forge: yd?.glowAt ?? null };
    buildWrit(rec);
    paintNear(rec);
  }
  /** The near town at once (the tests, a jump): the same pieces in one go. */
  function buildNear(rec) { const job = nearSteps(rec); while (!job.next().done); }
  function paintNear(rec) {
    if (!rec.near) return;
    for (const s of rec.near.glows) { s.material.opacity = 0.85 * lamps; s.scale.setScalar((s.userData.base ??= s.scale.x) * (0.6 + 0.8 * lamps)); }
    // the stalls are set out by day and shuttered when the lamps are lit
    const shut = lamps > 0.5;
    if (rec.near.day) rec.near.day.visible = !shut;
    if (rec.near.night) rec.near.night.visible = shut;
  }

  let clearSig = '', clearCols = new Set();
  // the longest single piece of work of each kind (ms), for a tool to read
  const slowest = {};
  const slow = (k, ms) => { if (!(ms <= (slowest[k] ?? 0))) slowest[k] = +ms.toFixed(2); };
  const lastFolk = [];
  /**
   * Each frame: the near towns built (a few milliseconds a frame, the nearest first) and dropped, the lights and the smoke, the people placed by the
   * clock and drawn. `ctx`: { lamps, look, wind: [wx, wz], ships(id, t) → a ship lies at that town's pier, crew: [] }.
   */
  function update(t, clock, eye, ctx = {}) {
    const ts = shortTime(t);
    lamps = ctx.lamps ?? 0; look = ctx.look ?? look;
    lightMat.uniforms.uLamps.value = lamps; lightMat.uniforms.uTime.value = ts;
    if (look) lightMat.uniforms.uColor.value.set(look.lamp ?? '#ffc070');
    smokeMat.uniforms.uTime.value = ts;
    if (ctx.wind) { const l = Math.hypot(ctx.wind[0], ctx.wind[1]) || 1, k = clamp(l / 8, 0.2, 1.2); smokeMat.uniforms.uWind.value.set(ctx.wind[0] / l * k, ctx.wind[1] / l * k); }
    if (look?.fog) smokeMat.uniforms.uColor.value.set('#e4e0e8').lerp(new T.Color(look.fog), 0.35);
    smokeMat.uniforms.uAlpha.value = 0.45 - 0.2 * (ctx.night ?? 0);
    const until = performance.now() + BUDGET;
    // the near town to build next: the nearest one not built
    let nearest = null, nd = NEAR;
    for (const rec of recs.values()) if (rec.plan && !rec.near) { const c = rec.plan.centre, dd = Math.hypot(c[0] - eye[0], c[1] - eye[2]); if (dd < nd) { nd = dd; nearest = rec; } }
    const folkList = lastFolk; folkList.length = 0;
    for (const rec of recs.values()) {
      const [cx, cz] = rec.plan ? rec.plan.centre : [rec.town.square.x, rec.town.square.z];
      const d = Math.hypot(cx - eye[0], cz - eye[2]);
      // the layout and the near build share a few milliseconds a frame, the town nearest done first
      if (!rec.far) { if (performance.now() >= until || !planStep(rec, until) || !rec.far) continue; }
      if (d < NEAR && !rec.near) {
        if (rec === nearest && performance.now() < until) { rec.job ??= nearSteps(rec); let r; do { const a = performance.now(); r = rec.job.next(); slow(rec.stage, performance.now() - a); } while (!r.done && performance.now() < until); if (r.done) rec.job = null; }
      } else if (d > DROP && (rec.near || rec.job)) dropNear(rec);
      if (rec.near) {
        paintNear(rec); if (rec.writDirty) buildWrit(rec);
        // the papers, the goods and their tags are drawn only within reading distance of the square or the landing
        const w = rec.near.writ;
        if (w) { const P = rec.plan, dl = Math.hypot(P.land.x - eye[0], P.land.z - eye[2]); w.group.visible = d < WRIT + P.sqR || dl < WRIT; }
      }
      const far = rec.far;
      if (far.blocks) far.blocks.visible = !rec.near;
      if (far.beam) {
        far.beam.rotation.y = ts * 0.5;
        far.beam.userData.mat.uniforms.uOpacity.value = (look?.beam ?? 0.08 * lamps) + 0.06 * lamps;
        far.beam.visible = lamps > 0.05;
        far.beamGlow.material.opacity = 0.2 + 0.7 * lamps; far.beamGlow.scale.setScalar(6 + 18 * lamps);
      }
      // the people of the towns near the eye
      if (folk && d < FOLK + rec.plan.sqR * 3 && folkList.length < MAXFOLK) {
        const plan = rec.plan, ships = ctx.ships ? (tt) => ctx.ships(plan.id, tt) : null;
        for (let i = 0; i < plan.roles.length && folkList.length < MAXFOLK; i++) {
          const f = folkAt(plan, i, clock, { ships });
          if (f.inside) continue;
          if (Math.hypot(f.x - eye[0], f.z - eye[2]) > FOLK) continue;
          const R = plan.roles[i];
          folkList.push({ key: `${plan.id}:${i}`, ...f, height: R.height, girth: R.girth, body: R.body, dress: R.dress, apron: R.apron, coat: R.coat, legs: R.legs, skin: R.skin, hair: R.hair, hat: R.hat });
        }
      }
    }
    if (folk) {
      for (const c of ctx.crew ?? []) if (folkList.length < MAXFOLK + 8) folkList.push(c);
      folk.draw(folkList, ts, eye);
    }
  }

  return {
    group, set, update,
    get people() { return lastFolk; },
    /** The plan of a town (townplan.js), laid out now if it was not. */
    plan: (id) => { const r = recs.get(id); return r ? planOf(r) : null; },
    /** The things one walks up to in town `id`: { board, market, quay, square } as [x, y, z], or null. */
    points(id) {
      const r = recs.get(id); if (!r) return null;
      const p = planOf(r), M = p.market, gy = (x, z) => terrainY(x, z);
      return {
        board: [p.board.x, gy(p.board.x, p.board.z) + 1.3, p.board.z],
        market: [M.x, gy(M.x, M.z) + 0.95, M.z],
        quay: [p.land.x, Math.max(gy(p.land.x, p.land.z), 0.3), p.land.z],
        square: [p.centre[0], gy(...p.centre), p.centre[1]],
      };
    },
    /**
     * The freight board of town `id`: its seven places for a paper ({ i, pos, yaw, normal, tilt, w, h }, the paper's
     * middle and the turn that faces it out) and `set(i, paper | null)` to hang a paper there or take it down. A paper is
     * { thing (an ITEMS key or words), count, to (the port's name), pay } or a written spec { title, lines }. Until the
     * first set, the board shows a few blank notes.
     */
    board(id) {
      const r = recs.get(id); if (!r) return null;
      const plan = planOf(r);
      return {
        slots: boardSlots(plan, g),
        set(i, paper) { if (i < 0 || i >= BOARD_SLOTS) return; r.papers ??= Array(BOARD_SLOTS).fill(null); r.papers[i] = paper ?? null; r.writDirty = true; },
        clear() { r.papers = Array(BOARD_SLOTS).fill(null); r.writDirty = true; },
      };
    },
    /**
     * The market of town `id`: `sells` and `buys`, five places each ({ i, pos (the good's foot), yaw, tag: { pos, yaw,
     * lean, w, h } }), the `scales` ({ pos: the pan's top, yaw, foot }) and `set(side, i, good | null)` with side
     * 'sells' | 'buys' and good { item, price, label? } (label defaults to the item's name). Until set, each place
     * shows the town's own goods (its sells and buys lines) at their price of one.
     */
    market(id) {
      const r = recs.get(id); if (!r) return null;
      const plan = planOf(r), M = marketSlots(plan, g);
      return {
        ...M,
        set(side, i, good) {
          if ((side !== 'sells' && side !== 'buys') || i < 0 || i >= MARKET_SLOTS) return;
          r.goods ??= { sells: Array(MARKET_SLOTS).fill(undefined), buys: Array(MARKET_SLOTS).fill(undefined) };
          r.goods[side][i] = good ?? null; r.writDirty = true;
        },
      };
    },
    /**
     * What the highlight goes on for `what` of town `id` ('board' | 'market' | 'sign'; `i` one paper, or one place of
     * the market: 0..4 what it sells, 5..9 what it buys): { key, parts } for marks.outline, or null (not near, nothing
     * there). The board, the stall and the sign's posts are cut out of the town's merged props by a box.
     */
    target(id, what, i) {
      const r = recs.get(id); if (!r?.near) return null;
      if (r.writDirty) buildWrit(r);
      const plan = planOf(r), grp = r.near.group;
      const props = grp.getObjectByName('town-props'), writ = r.near.writ?.group;
      const marked = (m) => (writ ? writ.children.filter((o) => o.userData.mark === m) : []);
      const box = (x, y, z, yaw, hx, hy, hz) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), yaw), new T.Vector3(hx, hy, hz));
      let parts = [];
      if (what === 'board') {
        const b = plan.board, y = g(b.x, b.z);
        if (Number.isInteger(i)) parts = marked(`board:${i}`).map((object) => ({ object }));
        else parts = [{ object: props, box: box(b.x, y + 1.15, b.z, b.yaw, 1.25, 1.35, 0.45) }, ...(writ ? writ.children.filter((o) => String(o.userData.mark).startsWith('board:')).map((object) => ({ object })) : [])];
      } else if (what === 'market') {
        const M = plan.market, y = g(M.x, M.z), c = Math.cos(M.yaw), s = Math.sin(M.yaw);
        if (Number.isInteger(i)) parts = marked(`market:${i < MARKET_SLOTS ? 'sells' : 'buys'}:${i % MARKET_SLOTS}`).map((object) => ({ object }));
        else {
          const goods = grp.getObjectByName('town-goods');
          const b = box(M.x - 0.25 * c, y + 1.35, M.z + 0.25 * s, M.yaw, 1.75, 1.45, 1.05);
          parts = [{ object: props, box: b }, ...(goods ? [{ object: goods }] : []), ...(writ ? writ.children.filter((o) => String(o.userData.mark).startsWith('market:')).map((object) => ({ object })) : [])];
        }
      } else if (what === 'sign') {
        const ls = landingSign(plan, g);
        parts = [{ object: props, box: box(ls.pos[0], (ls.foot + ls.pos[1] + 0.35) / 2, ls.pos[2], ls.yaw, ls.w / 2 + 0.12, (ls.pos[1] + 0.35 - ls.foot) / 2 + 0.1, 0.18) }, ...marked('sign').map((object) => ({ object }))];
      }
      parts = parts.filter((p) => p.object);
      return parts.length ? { key: `town:${id}:${what}:${i ?? ''}`, parts } : null;
    },
    /** The writing (writing.js) the towns draw with, for the world's `written`. */
    writing,
    /** The columns kept clear of plants: every town's lots, squares and streets. */
    clearCols() {
      const sig = [...recs.values()].map((r) => r.sig.length + ':' + r.town.id).join('|');
      if (sig !== clearSig) { clearSig = sig; clearCols = new Set(); for (const r of recs.values()) for (const k of planOf(r).clearCols()) clearCols.add(k); }
      return clearCols;
    },
    /** The lamps of the near towns, for the world's pool of lights. */
    lights() { const out = []; for (const r of recs.values()) if (r.near) { for (const p of r.near.lampsAt) out.push({ pos: p, power: 7, range: 11, color: '#ffc070' }); if (r.near.forge) out.push({ pos: r.near.forge, power: 8, range: 12, color: '#ff8a40' }); } for (const r of recs.values()) if (r.far?.lampAt) out.push({ pos: r.far.lampAt, power: 40, range: 50, color: '#ffd27a' }); return out; },
    get ids() { return [...recs.keys()]; },
    /** How town `id` is drawn now: 'near' (in full: props, people, writing), 'far' (lights and blocks), or null (not laid out yet). */
    /** The longest single piece of the towns' work so far, by kind (plan, far, ground, props, port, yard, writing), in ms. */
    get slowest() { return { ...slowest }; },
    drawn(id) { const r = recs.get(id); return r?.far ? (r.near ? 'near' : 'far') : null; },
    dispose() { for (const id of [...recs.keys()]) drop(id); writing.dispose(); },
  };
}
export { columnOf };
