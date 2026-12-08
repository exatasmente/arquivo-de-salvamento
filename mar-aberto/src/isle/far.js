// The islands seen from afar: each a cheap low poly silhouette in its kind's colours (a coarse top from the island's own
// ground, its skirt into the sea, a few big blobs of its trees, its pier as a stub and, on the home island, the
// lighthouse), so the far ones stand on the horizon through the haze and one can steer for them. Each pier's lamp is a
// small glow that shows at dusk and at night from across the sea. The world hides a silhouette while the island is
// drawn in full.
import { shoreOf, groundY, rng } from '../world/island.js';
import { GROUNDS } from './ground.js';
import { LEAVES } from './flora.js';
import { parts, glowSprite } from './places.js';
import { lighthouseOf } from './layout.js';
import { waterEdgeOut } from './coast.js';

const CANOPY = {
  prado: { leaves: ['B', 'A', 'C'], n: 0.004, r: [3.2, 2], h: 4.6, shape: 'ball' },
  mata: { leaves: ['M1', 'M2', 'M3'], n: 0.009, r: [4.2, 2], h: 7.4, shape: 'ball' },
  rocha: { leaves: ['R1'], n: 0.0008, r: [2.4, 1], h: 3.6, shape: 'flat' },
  areia: { leaves: ['P1'], n: 0.0018, r: [2.4, 0.8], h: 6.2, shape: 'palm' },
  serra: { leaves: ['S1', 'S2'], n: 0.006, r: [2.4, 1], h: 6.5, shape: 'cone' },
};

// Unit shapes for the canopy, as flat lists of triangles (non-indexed positions), made once.
let UNIT = null;
function unitShapes(T) {
  if (UNIT) return UNIT;
  const flat = (g) => { const n = g.index ? g.toNonIndexed() : g; const a = Array.from(n.attributes.position.array); g.dispose(); if (n !== g) n.dispose(); return a; };
  UNIT = { ball: flat(new T.IcosahedronGeometry(1, 0)), cone: flat(new T.ConeGeometry(1, 1, 6)), trunk: flat(new T.CylinderGeometry(0.7, 1, 1, 4)) };
  return UNIT;
}

/**
 * The silhouette of island `isl`: { group, mesh, glow, setLook(L, lamps), dispose() }. Its geometry is in the
 * island's own frame (the group stands at the island's middle), written straight into one buffer: a few hundred
 * blobs at most however big the island, so a far shape costs a millisecond or two to make.
 */
export function createFar(kit, isl) {
  const T = kit.T, U = unitShapes(T);
  const R = rng(isl.id * 977 + 5);
  const C = GROUNDS[isl.kind] ?? GROUNDS.prado;
  const X0 = isl.x, Z0 = isl.z;
  const RINGS = [0, 0.35, 0.65, 0.88, 1], ANG = isl.r > 300 ? 48 : isl.r > 80 ? 28 : 20;
  const ring = (f) => {
    const out = [];
    for (let j = 0; j < ANG; j++) {
      const a = (j / ANG) * Math.PI * 2, r = shoreOf(isl, a) * f;
      const x = isl.x + Math.cos(a) * r, z = isl.z + Math.sin(a) * r;
      out.push([x - X0, f === 1 ? 0.25 : (groundY(x, z) ?? 0.25) + 0.05, z - Z0]);
    }
    return out;
  };
  const pos = [], cA = [], cB = [];
  const ca = new T.Color(), cb = new T.Color();
  const lowA = new T.Color(C.low[0]), lowB = new T.Color(C.low[1]), hiA = new T.Color(C.high[0]), hiB = new T.Color(C.high[1]);
  const colN = (a, b, n) => { for (let i = 0; i < n; i++) { cA.push(a.r, a.g, a.b); cB.push(b.r, b.g, b.b); } };
  const tri = (p, q, r, k) => {
    pos.push(...p, ...q, ...r);
    ca.copy(lowA).lerp(hiA, k); cb.copy(lowB).lerp(hiB, k);
    colN(ca, cb, 3);
  };
  const top = groundY(isl.x, isl.z) ?? 0.25;
  const rings = RINGS.slice(1).map(ring);
  const hk = (y) => Math.max(0, Math.min(1, (y - 0.5) / 8));
  for (let j = 0; j < ANG; j++) { const a = rings[0][j], b = rings[0][(j + 1) % ANG]; tri([0, top, 0], b, a, hk(top)); }
  for (let r = 0; r < rings.length - 1; r++) for (let j = 0; j < ANG; j++) {
    const a = rings[r][j], b = rings[r][(j + 1) % ANG], c = rings[r + 1][(j + 1) % ANG], d = rings[r + 1][j];
    tri(a, b, c, hk((a[1] + b[1] + c[1]) / 3)); tri(a, c, d, hk((a[1] + c[1] + d[1]) / 3));
  }
  // the skirt: the beach out to the still water's edge, sand; then the bottom dropping away
  const rim = rings.at(-1);
  const base = [new T.Color(C.base[0]), new T.Color(C.base[1])];
  const sand = isl.kind === 'rocha' ? [new T.Color('#a49cb4'), new T.Color('#9ca6c8')] : [new T.Color('#f4dca4'), new T.Color('#f8e4b2')];
  const edgeOut = Array.from({ length: ANG }, (_, j) => waterEdgeOut(isl, (j / ANG) * Math.PI * 2));
  for (let j = 0; j < ANG; j++) {
    const k = (j + 1) % ANG, a = rim[j], b = rim[k];
    const out = (p, o, y) => { const l = Math.hypot(p[0], p[2]) || 1; return [p[0] + (p[0] / l) * o, y, p[2] + (p[2] / l) * o]; };
    const a1 = out(a, edgeOut[j] + 1, -0.62), b1 = out(b, edgeOut[k] + 1, -0.62), a2 = out(a, edgeOut[j] + 12, -6), b2 = out(b, edgeOut[k] + 12, -6);
    for (const [p, q, r, c] of [[a, a1, b1, sand], [a, b1, b, sand], [a1, a2, b2, base], [a1, b2, b1, base]]) { pos.push(...p, ...q, ...r); colN(c[0], c[1], 3); }
  }
  // faces must look outward/up: flip the lot when the first face looks down
  {
    const ux = pos[3] - pos[0], uy = pos[4] - pos[1], uz = pos[5] - pos[2], vx = pos[6] - pos[0], vy = pos[7] - pos[1], vz = pos[8] - pos[2];
    if (uz * vx - ux * vz < 0) for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) { const t = pos[i + 3 + k]; pos[i + 3 + k] = pos[i + 6 + k]; pos[i + 6 + k] = t; }
    void uy; void vy;
  }
  // a unit shape put down: scaled, turned about y, moved
  const put = (shape, x, y, z, sx, sy, sz, ry, col) => {
    const c = Math.cos(ry), s = Math.sin(ry);
    for (let i = 0; i < shape.length; i += 3) {
      const px = shape[i] * sx, py = shape[i + 1] * sy, pz = shape[i + 2] * sz;
      pos.push(x + px * c + pz * s, y + py, z - px * s + pz * c);
    }
    colN(new T.Color(col[0]), new T.Color(col[1]), shape.length / 3);
  };
  // the canopy: big blobs standing for the groves (at most a few hundred, however big the island)
  const cp = CANOPY[isl.kind] ?? CANOPY.prado;
  const n = Math.min(Math.max(4, Math.round(Math.PI * isl.r * isl.r * cp.n)), Math.round(90 + isl.r * 0.2));
  // a big island's blobs are bigger, so its groves still read from afar
  const big = Math.max(1, Math.sqrt(isl.r / 120));
  for (let k = 0, tries = 0; k < n && tries < n * 8; tries++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * isl.r * 0.92;
    const x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d;
    const y = groundY(x, z); if (y === null || shoreOf(isl, a) - d < 3) continue;
    const leaf = LEAVES[cp.leaves[k % cp.leaves.length]], r = (cp.r[0] + R() * cp.r[1]) * big, lx = x - X0, lz = z - Z0;
    if (cp.shape === 'cone') { const h = cp.h * (0.9 + R() * 0.4) * big; put(U.cone, lx, y + cp.h * 0.55 * big, lz, r, h, r, 0, leaf); }
    else if (cp.shape === 'palm') { put(U.trunk, lx, y + cp.h * 0.5, lz, 0.3, cp.h, 0.3, 0, ['#b48c5c', '#cca474']); put(U.ball, lx, y + cp.h, lz, r * 1.2, r * 0.45, r * 1.2, R() * 3, leaf); }
    else if (cp.shape === 'flat') put(U.ball, lx, y + cp.h, lz, r * 1.4, r * 0.6, r, R() * 3, leaf);
    else put(U.ball, lx, y + cp.h * (0.85 + R() * 0.3) * big, lz, r, r, r, R() * 3, leaf);
    k++;
  }
  // rocha: a few crags on its rim
  if (isl.kind === 'rocha') for (let k = 0; k < 10; k++) {
    const a = R() * Math.PI * 2, d = shoreOf(isl, a) - 1, s2 = 2 + R() * 2.5;
    put(U.ball, Math.cos(a) * d, 0.6, Math.sin(a) * d, s2, s2 * 1.3, s2, R() * 3, ['#a49cb4', '#9ca6c8']);
  }
  const body = new T.BufferGeometry();
  body.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  body.setAttribute('colA', new T.Float32BufferAttribute(cA, 3));
  body.setAttribute('colB', new T.Float32BufferAttribute(cB, 3));
  body.computeVertexNormals();
  // the pier as a stub, and the lighthouse on the home island (few parts: the kit's way)
  const B = parts(kit);
  const p = isl.dock, mid = (p.d0 + p.d1) / 2;
  B.add(B.bevelBox(p.d1 - p.d0, 0.4, p.half * 2), B.m4(p.x - X0 + p.c * mid, p.y - 0.2, p.z - Z0 + p.s * mid, -p.a), ['#a8765a', '#c89a72']);
  if (isl.id === 0) {
    const { at: [lx, lz] } = lighthouseOf(isl), g = groundY(lx, lz) ?? 8;
    B.cyl(1.7, 2.6, 12.2, 8, lx - X0, g, lz - Z0, ['#fff1e0', '#ffffff']);
    B.add(new T.ConeGeometry(2.4, 2.6, 8), B.m4(lx - X0, g + 16.6, lz - Z0), ['#ff6f61', '#6a7cff']);
    B.cyl(1.2, 1.2, 3, 8, lx - X0, g + 12.2, lz - Z0, ['#ffd27a', '#fff3a0']);
  }
  B.list.push([body, null]);
  const geo = B.geometry();
  body.dispose();
  const mesh = new T.Mesh(geo, kit.dual({ flat: true }));
  mesh.name = `far-${isl.id}`;
  kit.outline(mesh);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  const group = new T.Group(); group.name = `far-${isl.id}`;
  group.position.set(X0, 0, Z0);
  group.add(mesh);
  // the pier's lamp, seen from across the water
  const glow = glowSprite(T, '#ffc46a', 6, 0, { fog: false });
  glow.position.set(p.x - X0 + p.c * (p.d1 - 0.5), p.y + 2.3, p.z - Z0 + p.s * (p.d1 - 0.5));
  glow.material.sizeAttenuation = false;
  glow.scale.setScalar(0.018);
  group.add(glow);
  return {
    group, mesh, glow, isl,
    setLook(L, lamps) { glow.material.opacity = 0.9 * lamps; glow.visible = lamps > 0.02; },
    dispose() { geo.dispose(); glow.material.dispose(); },
  };
}
