// The ice at the ends of the world. Past z = ±9300 the sea bottom rises (the rules' ICE_FROM) and past ±9900 nothing
// sails (ICE). Drawn round the eye only: loose floes from where the bottom starts rising, more of them and bigger
// and thicker towards the ice's edge, packed into a field there, and behind it a wall of ice standing out of the sea,
// its top jagged, running all along the edge as far as the camera sees. In the world's look: flat faces, the ink.
// The floes are one instanced mesh whose places are rewritten when the eye has moved a few dozen metres; each floe
// belongs to a fixed cell of the world (20 m, round the seam too), so they never shuffle as the eye moves.
//
//   const ice = createIce(kit, scene, { quality });
//   ice.update(eye, level)    // each frame (cheap unless the eye has moved)
import { ICE, wrapDx, WORLD } from '../world/island.js';

const ICE_FROM = 9300, CELL = 20, NX = WORLD.w / CELL;
const sm = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// a fixed random number per world cell and salt
const hash = (i, j, s) => { let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(j + 0x27d4eb2f, 0xc2b2ae35) ^ Math.imul(s, 0x165667b1); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296; };
const WHITE = [['#eef7ff', '#f6fbff'], ['#dcefff', '#e8f5ff'], ['#e6f2fa', '#f0f8ff']];
const SIDE = ['#a8d0ec', '#bfe2fa'];

/** How much of the sea is ice at |z| (0 open water, 1 the pack): the floes' cover. */
export const iceCover = (z) => sm(ICE_FROM, ICE + 60, Math.abs(z));

export function createIce(kit, scene, { quality = 'alta' } = {}) {
  const T = kit.T, phone = quality === 'celular';
  const R = phone ? 700 : 1100, WALL = phone ? 3600 : 5000, CAP = phone ? 2600 : 6000;
  const group = new T.Group(); group.name = 'ice';
  scene.add(group);
  // a floe: a flat six-sided slab, its top white and its sides the blue of old ice
  const slab = new T.CylinderGeometry(1, 0.86, 1, 6, 1).toNonIndexed();
  {
    const p = slab.attributes.position, n = p.count, a = new Float32Array(n * 3);
    const top = new T.Color('#ffffff'), side = new T.Color('#c4e4f8');
    for (let i = 0; i < n; i++) { const c = p.getY(i) > 0.49 && slab.attributes.normal.getY(i) > 0.9 ? top : side; a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    slab.setAttribute('colA', new T.BufferAttribute(a, 3)); slab.setAttribute('colB', new T.BufferAttribute(a.slice(), 3));
  }
  const floes = new T.InstancedMesh(slab, kit.dual({ instanced: true, flat: true, vertex: true }), CAP);
  floes.name = 'floes'; floes.count = 0; floes.frustumCulled = false;
  const ia = new Float32Array(CAP * 3), ib = new Float32Array(CAP * 3);
  floes.geometry.setAttribute('iColA', new T.InstancedBufferAttribute(ia, 3));
  floes.geometry.setAttribute('iColB', new T.InstancedBufferAttribute(ib, 3));
  kit.outline(floes);
  group.add(floes);
  const cols = WHITE.map(([a, b]) => [new T.Color(a), new T.Color(b)]);
  let at = null, wallAt = null, wall = null;

  function placeFloes(e) {
    const M = floes.instanceMatrix.array, ci = Math.floor(e.x / CELL);
    let n = 0;
    const r = Math.ceil(R / CELL);
    for (const side of [-1, 1]) {
      // the rows of the band on this side within reach of the eye
      const z0 = Math.max(ICE_FROM - 20, side < 0 ? -(e.z + R) : e.z - R), z1 = Math.min(ICE + 160, side < 0 ? -(e.z - R) : e.z + R);
      if (z1 <= z0) continue;
      for (let jz = Math.floor(z0 / CELL); jz <= Math.floor(z1 / CELL) && n < CAP; jz++) {
        const az = (jz + 0.5) * CELL, z = side * az, cover = iceCover(az), pack = sm(ICE - 120, ICE + 60, az);
        for (let di = -r; di <= r && n < CAP; di++) {
          const i = ci + di, wi = ((i % NX) + NX) % NX, j = side * jz;
          const dx = (i + 0.5) * CELL - e.x, dz = z - e.z;
          if (dx * dx + dz * dz > R * R) continue;
          if (hash(wi, j, 1) > cover * 0.92 + 0.02) continue;
          const s = CELL * (0.18 + 0.32 * cover + 0.2 * pack) * (0.7 + 0.6 * hash(wi, j, 2));
          const h = 0.35 + 0.9 * cover + 2.2 * pack * hash(wi, j, 3);
          const x = (i + 0.5) * CELL + (hash(wi, j, 4) - 0.5) * CELL * (1 - pack) * 0.6, zz = z + (hash(wi, j, 5) - 0.5) * CELL * (1 - pack) * 0.6;
          const ry = hash(wi, j, 6) * 6.28, c = Math.cos(ry), sn = Math.sin(ry), sz = s * (0.6 + 0.5 * hash(wi, j, 7)), o = n * 16;
          M[o] = c * s; M[o + 1] = 0; M[o + 2] = -sn * s; M[o + 3] = 0;
          M[o + 4] = 0; M[o + 5] = h; M[o + 6] = 0; M[o + 7] = 0;
          M[o + 8] = sn * sz; M[o + 9] = 0; M[o + 10] = c * sz; M[o + 11] = 0;
          // most of a floe is under the water; its top stands clear of the waves
          M[o + 12] = x; M[o + 13] = 0.45 + 0.25 * h - 0.5 * h; M[o + 14] = zz; M[o + 15] = 1;
          const k = cols[Math.floor(hash(wi, j, 8) * cols.length)];
          ia[n * 3] = k[0].r; ia[n * 3 + 1] = k[0].g; ia[n * 3 + 2] = k[0].b; ib[n * 3] = k[1].r; ib[n * 3 + 1] = k[1].g; ib[n * 3 + 2] = k[1].b;
          n++;
        }
      }
    }
    floes.count = n; floes.children[0] && (floes.children[0].count = n);
    floes.instanceMatrix.needsUpdate = true;
    floes.geometry.attributes.iColA.needsUpdate = true; floes.geometry.attributes.iColB.needsUpdate = true;
  }

  /** The wall along each edge in sight: a strip of jagged ice from the eye's x - WALL to x + WALL. */
  function buildWall(e) {
    if (wall) { group.remove(wall); wall.geometry.dispose(); wall = null; }
    const STEP = 24, n = Math.ceil((2 * WALL) / STEP), x0 = Math.floor((e.x - WALL) / STEP) * STEP;
    const pos = [], ca = [], cb = [];
    const W0 = new T.Color(WHITE[0][0]), W1 = new T.Color(WHITE[0][1]), S0 = new T.Color(SIDE[0]), S1 = new T.Color(SIDE[1]);
    const quad = (p, q, r, s, a, b) => { pos.push(...p, ...q, ...r, ...p, ...r, ...s); for (let k = 0; k < 6; k++) { ca.push(a.r, a.g, a.b); cb.push(b.r, b.g, b.b); } };
    for (const side of [-1, 1]) {
      if (Math.abs(side * ICE - e.z) > WALL + 400) continue;
      const face = side * (ICE + 140), back = side * (WORLD.h / 2 + 600);
      // the top's height and the face's in-and-out at each step, fixed per world x (so the wall never changes as one sails)
      const top = [], out = [];
      for (let k = 0; k <= n; k++) {
        const x = x0 + k * STEP, wi = ((Math.round(x / STEP) % (WORLD.w / STEP)) + WORLD.w / STEP) % (WORLD.w / STEP);
        top.push(15 + 9 * hash(wi, side, 11) + 7 * Math.sin(x * 0.004 + side) * Math.sin(x * 0.0011));
        out.push((hash(wi, side, 12) - 0.5) * 14);
      }
      for (let k = 0; k < n; k++) {
        const xa = x0 + k * STEP, xb = xa + STEP, za = face - side * out[k], zb = face - side * out[k + 1];
        const ya = top[k], yb = top[k + 1];
        // the face, from under the water to the top; then the top running back to the world's end
        const f = side < 0 ? [[xa, -4, za], [xb, -4, zb], [xb, yb, zb], [xa, ya, za]] : [[xb, -4, zb], [xa, -4, za], [xa, ya, za], [xb, yb, zb]];
        quad(...f, S0, S1);
        const t = side < 0 ? [[xa, ya, za], [xb, yb, zb], [xb, yb + 2, back], [xa, ya + 2, back]] : [[xb, yb, zb], [xa, ya, za], [xa, ya + 2, back], [xb, yb + 2, back]];
        quad(...t, W0, W1);
      }
    }
    if (!pos.length) return;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('colA', new T.Float32BufferAttribute(ca, 3));
    g.setAttribute('colB', new T.Float32BufferAttribute(cb, 3));
    g.computeVertexNormals();
    // faces must look out to the sea and up: flip any that look the other way
    {
      const p = g.attributes.position.array, nn = g.attributes.normal.array;
      for (let i = 0; i < p.length; i += 9) {
        const ny = nn[i + 1], nz = nn[i + 2], mz = (p[i + 2] + p[i + 5] + p[i + 8]) / 3, want = -Math.sign(mz);
        if (ny < -0.2 || (Math.abs(ny) < 0.5 && Math.sign(nz) !== want)) for (let k = 0; k < 3; k++) { const a = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = a; }
      }
      g.computeVertexNormals();
    }
    wall = new T.Mesh(g, kit.dual({ flat: true }));
    wall.name = 'ice-wall';
    kit.outline(wall);
    group.add(wall);
  }

  return {
    group,
    get count() { return floes.count; },
    /** Each frame: the floes and the wall round the eye (rewritten only when it has moved), riding the tide. */
    update(e, level = 0) {
      group.position.y = level;
      const near = Math.abs(e.z) > ICE_FROM - R - 50;
      floes.visible = near;
      if (near && (!at || Math.hypot(wrapDx(e.x - at[0]), e.z - at[1]) > 40)) { at = [e.x, e.z]; placeFloes(e); }
      const sees = Math.abs(e.z) > ICE - WALL - 300;
      if (sees && (!wallAt || Math.abs(e.x - wallAt[0]) > WALL * 0.3 || Math.abs(e.z - wallAt[1]) > 600)) { wallAt = [e.x, e.z]; buildWall(e); }
      if (!sees && wall) { group.remove(wall); wall.geometry.dispose(); wall = null; wallAt = null; }
      if (wall) wall.visible = sees;
    },
    dispose() { if (wall) wall.geometry.dispose(); slab.dispose(); scene.remove(group); },
  };
}
