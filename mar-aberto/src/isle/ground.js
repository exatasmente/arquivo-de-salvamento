// An island's body, as the videos draw the island at 72 m: a rolling low poly top whose rim follows the wandering coast
// (shoreOf), with its rivers cut into it, and past the rim the beach going on under the water (terrainY) out over the
// shelf, with any restinga standing up out of it: dry sand, wet sand, the bottom. One mesh, colours per
// face for the golden hour and the day (lighter on the hills and the rises, a little jitter per facet), one draw. Each
// kind has its ground: the meadow's greens, the forest's darker ones, the grey stone of a rock, the pale sand of a
// sandbank with grass in its middle, the high green hills of a range with stone on their tops.
//
// `groundOf` is a generator (it yields between rings, so building a big island is spread over frames); its mesh can
// be pressed down under the columns a building takes (`press`), so grass never shows through a ground-floor room.
import { shoreOf, groundY, terrainY, SEA_LEVEL, rng, CELL, baseLevel, floorY } from '../world/island.js';
import { shelterOf } from './coast.js';

const sm = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The ground's colours per kind: [golden, day] for the low ground, the high ground, patches, and the skirt. */
export const GROUNDS = {
  prado: { low: ['#7fe08a', '#6fe08a'], high: ['#d4f27a', '#b8f27a'], band: ['#c0566a', '#e07a5a'], base: ['#ff9a62', '#ffb36b'] },
  mata: { low: ['#3aa86a', '#2db472'], high: ['#6cc47a', '#5cce7e'], band: ['#a0506a', '#c86a5a'], base: ['#e08a5a', '#f0a064'] },
  rocha: { low: ['#b0a4c2', '#a6b0d6'], high: ['#d2c6de', '#c6cef0'], patch: ['#8cc68a', '#7ccc8c'], band: ['#8a7a9a', '#8a94b8'], base: ['#a090b0', '#9aa4c8'] },
  areia: { low: ['#ffe2aa', '#fbe9bb'], high: ['#fff2cc', '#fff6da'], patch: ['#b6dc8a', '#a4dc90'], band: ['#f0c890', '#f2d6a6'], base: ['#f8d8a0', '#fce4b4'], lip: true },
  serra: { low: ['#5ccc80', '#4cd486'], high: ['#a6dc7a', '#96dc7c'], peak: ['#c9b8cf', '#b8c4ff'], band: ['#c0566a', '#e07a5a'], base: ['#ff9a62', '#ffb36b'] },
};

function stitch(idx, A, aAng, B, bAng) {
  let i = 0, j = 0;
  const nA = A.length, nB = B.length;
  const angA = (k) => aAng[k % nA] + (k >= nA ? Math.PI * 2 : 0);
  const angB = (k) => bAng[k % nB] + (k >= nB ? Math.PI * 2 : 0);
  while (i < nA || j < nB) {
    if (j >= nB || (i < nA && angA(i + 1) < angB(j + 1))) { idx.push(A[i % nA], B[j % nB], A[(i + 1) % nA]); i++; }
    else { idx.push(A[i % nA], B[j % nB], B[(j + 1) % nB]); j++; }
  }
}

/** The ground of island `isl`: a generator giving { mesh, press(taken) } at its end. */
export function* groundOf(kit, isl, { quality = 'alta' } = {}) {
  const T = kit.T;
  const R = rng(isl.id * 131 + 11);
  const phone = quality === 'celular';
  const STEP = (phone ? 3.0 : 2.2) * (isl.r > 90 ? 1.2 : 1);
  const C = GROUNDS[isl.kind] ?? GROUNDS.prado;
  const shore = (a) => shoreOf(isl, a);
  const pos = [], ringIds = [], ringAng = [];
  const vert = (x, y, z) => { pos.push(x, y, z); return pos.length / 3 - 1; };
  const centre = vert(isl.x, terrainY(isl.x, isl.z), isl.z);
  ringIds.push([centre]); ringAng.push([0]);
  const n = Math.max(3, Math.round(isl.r / STEP));
  for (let ri = 1; ri <= n; ri++) {
    const f = ri / n, rim = ri === n;
    const meanR = f * isl.r;
    const m = Math.max(6, Math.round((2 * Math.PI * meanR) / (rim ? STEP * 0.75 : STEP)));
    const ids = [], angs = [];
    for (let j = 0; j < m; j++) {
      let a = (j / m) * Math.PI * 2;
      if (!rim) a += (R() - 0.5) * (Math.PI * 2 / m) * 0.55;
      let r = f * shore(a);
      if (!rim) r += (R() - 0.5) * STEP * 0.45;
      const x = isl.x + Math.cos(a) * r, z = isl.z + Math.sin(a) * r;
      const y = terrainY(x, z);
      ids.push(vert(x, y, z)); angs.push(((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
    }
    const order = ids.map((id, k) => k).sort((p, q) => angs[p] - angs[q]);
    ringIds.push(order.map((k) => ids[k])); ringAng.push(order.map((k) => angs[k]));
    if (ri % 6 === 0) yield 'ground:1';
  }
  // the apron: the beach going on under the water, out over the shelf, fine enough to hold a restinga
  {
    const rimA = ringAng[ringAng.length - 1], APRON = isl.spits.length
      ? [0.6, 1.5, 2.6, 4, 5.5, 7, 9, 11, 13, 15, 17, 19.5, 22, 24.5, 27, 29, 31, 33, 35, 37, 39, 41, 43, 45, 47, 49, 51, 53, 55, 57.5, 60, 66, 76]
      : [0.6, 1.5, 2.6, 4, 5.5, 7, 9, 11, 13.5, 16, 19, 22.5, 26, 30, 35, 41, 48, 56, 66, 76];
    let k = 0;
    for (const o of APRON) {
      const ids = [];
      for (const a of rimA) { const r = shore(a) + o, x = isl.x + Math.cos(a) * r, z = isl.z + Math.sin(a) * r; ids.push(vert(x, terrainY(x, z), z)); }
      ringIds.push(ids); ringAng.push(rimA);
      if (++k % 2 === 0) yield 'ground:apron';
    }
  }
  const top = [];
  for (let r = 0; r < ringIds.length - 1; r++) {
    if (r === 0) { const B = ringIds[1]; for (let j = 0; j < B.length; j++) top.push(centre, B[(j + 1) % B.length], B[j]); continue; }
    stitch(top, ringIds[r], ringAng[r], ringIds[r + 1], ringAng[r + 1]);
  }
  for (let t = 0; t < top.length; t += 3) {
    const [a, b, c] = [top[t], top[t + 1], top[t + 2]];
    const ux = pos[b * 3] - pos[a * 3], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const vx = pos[c * 3] - pos[a * 3], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
    if (uz * vx - ux * vz < 0) { top[t + 1] = c; top[t + 2] = b; }
  }
  yield 'ground:2';
  const topGeo = new T.BufferGeometry();
  topGeo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  topGeo.setIndex(top);
  topGeo.computeVertexNormals();
  yield 'ground:3';

  // the lip, the earth band and the base: bands of rings round the rim, each [outward offset, height] to the next
  const RIM = ringAng[ringAng.length - 1], m = RIM.length;
  const SK = [
    [0, 0.25, C.low], [0.2, 0.21, C.low], [0.34, 0.1, C.low], [0.4, -0.04, C.low], [0.42, -0.12, C.low],
    [0.42, -0.2, C.band], [0.3, -0.95, C.band], [0.2, -1.02, C.base], [-1.6, -3.2, C.base], [-6, -7, C.base],
  ];
  // the old skirt (a lip and an earth band dropping into the water) is the apron now
  const bands = [];
  // one geometry, written straight into its arrays: the top's faces, then the bands'
  const nTop = top.length, nAll = nTop + bands.length * m * 6;
  const GP = new Float32Array(nAll * 3), GN = new Float32Array(nAll * 3), CA = new Float32Array(nAll * 3), CB = new Float32Array(nAll * 3);
  const tp = topGeo.attributes.position.array, tn = topGeo.attributes.normal.array;
  for (let i = 0; i < nTop; i++) {
    const v = top[i];
    GP[i * 3] = tp[v * 3]; GP[i * 3 + 1] = tp[v * 3 + 1]; GP[i * 3 + 2] = tp[v * 3 + 2];
    GN[i * 3] = tn[v * 3]; GN[i * 3 + 1] = tn[v * 3 + 1]; GN[i * 3 + 2] = tn[v * 3 + 2];
  }
  // colours per face: lighter on the hills and the rises, a jitter per facet, and the kind's own patches
  const col = (pair) => [new T.Color(pair[0]), new T.Color(pair[1])];
  const [lowA, lowB] = col(C.low), [hiA, hiB] = col(C.high);
  const patch = C.patch ? col(C.patch) : null, peak = C.peak ? col(C.peak) : null;
  const tA = new T.Color(), tB = new T.Color();
  const SAND = isl.kind === 'rocha' ? [['#a49cb4', '#9ca6c8'], ['#857c96', '#7c86a8']] : isl.kind === 'areia' ? [['#ffe8b4', '#fff0c4'], ['#e8c890', '#efd29e']] : [['#f4dca4', '#f8e4b2'], ['#d8bc88', '#e0c694']];
  const [dryA, dryB] = col(SAND[0]), [wetA, wetB] = col(SAND[1]), bedA = new T.Color('#9a8a70'), bedB = new T.Color('#a8987c');
  const nf = nTop / 3;
  for (let f = 0; f < nf; f++) {
    const o = f * 9;
    const x = (GP[o] + GP[o + 3] + GP[o + 6]) / 3, y = (GP[o + 1] + GP[o + 4] + GP[o + 7]) / 3, z = (GP[o + 2] + GP[o + 5] + GP[o + 8]) / 3;
    let hill = 0;
    for (const h of isl.hills) hill = Math.max(hill, sm(h.r * 0.9, h.r * 0.25, Math.hypot(x - h.x, z - h.z)));
    const wave = 0.5 + 0.5 * Math.sin(x * 0.11 + 2.0 + isl.id) * Math.sin(z * 0.13 - 1.0);
    const k = Math.min(1, hill * 0.85 + sm(0.55, 1, wave) * 0.45 + sm(isl.plateau + 0.4, isl.plateau + 2.5, y) * 0.3);
    const j = (R() - 0.5);
    tA.copy(lowA).lerp(hiA, k); tB.copy(lowB).lerp(hiB, k);
    const d = Math.hypot(x - isl.x, z - isl.z) / isl.r;
    if (patch && isl.kind === 'areia') { const g = sm(0.55, 0.3, d) * sm(0.35, 0.7, wave + 0.2); tA.lerp(patch[0], g); tB.lerp(patch[1], g); }
    if (patch && isl.kind === 'rocha') { const g = sm(0.62, 0.85, wave) * sm(0.85, 0.5, d); tA.lerp(patch[0], g); tB.lerp(patch[1], g); }
    if (peak) { const g = sm(9, 14, y); tA.lerp(peak[0], g); tB.lerp(peak[1], g); }
    // past the dry shore, and down a river's banks: the beach, dry then wet, then the bottom
    const inland = shore(Math.atan2(z - isl.z, x - isl.x)) - Math.hypot(x - isl.x, z - isl.z);
    if (inland < 0.3 || y < 0.12) {
      const wet = sm(SEA_LEVEL + 0.5, SEA_LEVEL + 0.05, y), deep = sm(SEA_LEVEL - 0.3, SEA_LEVEL - 4, y);
      const sandy = inland < 0.3 ? 1 : sm(0.12, -0.05, y);
      tA.lerp(dryA, sandy).lerp(wetA, wet * sandy).lerp(bedA, deep * 0.6); tB.lerp(dryB, sandy).lerp(wetB, wet * sandy).lerp(bedB, deep * 0.6);
    }
    tA.multiplyScalar(1 + j * 0.12); tB.multiplyScalar(1 + j * 0.035);
    for (let v = 0; v < 9; v += 3) {
      CA[o + v] = tA.r; CA[o + v + 1] = tA.g; CA[o + v + 2] = tA.b; CB[o + v] = tB.r; CB[o + v + 1] = tB.g; CB[o + v + 2] = tB.b;
    }
    if (f % 400 === 399) yield 'ground:4';
  }
  yield 'ground:5';
  // the bands: their normals in the plane of each radius (outward, tilted by the band's slope), smooth round the rim
  const ring = (o, y) => RIM.map((a) => { const r = shore(a) + o + (y < -0.5 ? Math.sin(a * 13.0) * 0.25 : 0); return [isl.x + Math.cos(a) * r, y, isl.z + Math.sin(a) * r]; });
  let w = nTop;
  const put = (p, nx, ny, nz, c) => {
    GP[w * 3] = p[0]; GP[w * 3 + 1] = p[1]; GP[w * 3 + 2] = p[2];
    GN[w * 3] = nx; GN[w * 3 + 1] = ny; GN[w * 3 + 2] = nz;
    CA[w * 3] = c[0].r; CA[w * 3 + 1] = c[0].g; CA[w * 3 + 2] = c[0].b; CB[w * 3] = c[1].r; CB[w * 3 + 1] = c[1].g; CB[w * 3 + 2] = c[1].b;
    w++;
  };
  for (const b of bands) {
    const [o0, y0, c0] = SK[b], [o1, y1] = SK[b + 1];
    const A = ring(o0, y0), Bv = ring(o1, y1), c = col(c0);
    const dr = o1 - o0, dy = y1 - y0, l = Math.hypot(dr, dy) || 1, nr = -dy / l, ny = dr / l;
    const nrm = (j) => [Math.cos(RIM[j]) * nr, ny, Math.sin(RIM[j]) * nr];
    for (let j = 0; j < m; j++) {
      const k = (j + 1) % m, na = nrm(j), nb = nrm(k);
      // two faces, counter-clockwise seen from outside
      put(A[j], ...na, c); put(A[k], ...nb, c); put(Bv[k], ...nb, c);
      put(A[j], ...na, c); put(Bv[k], ...nb, c); put(Bv[j], ...na, c);
    }
    yield 'ground:5b';
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(GP, 3));
  geo.setAttribute('normal', new T.BufferAttribute(GN, 3));
  geo.setAttribute('colA', new T.BufferAttribute(CA, 3));
  geo.setAttribute('colB', new T.BufferAttribute(CB, 3));
  // the normals are smooth already: they are the ink's too
  geo.setAttribute('aSmooth', new T.BufferAttribute(GN.slice(), 3));
  // behind a restinga: the lagoon (the height map carries it, so no surf breaks there)
  const SH = new Float32Array(nAll);
  if (isl.spits.length) for (let i = 0; i < nAll; i++) { SH[i] = shelterOf(isl, GP[i * 3], GP[i * 3 + 2]); if (i % 600 === 599) yield 'ground:shelter'; }
  geo.setAttribute('aShelter', new T.BufferAttribute(SH, 1));
  geo.computeBoundingSphere();
  yield 'ground:6';
  const mesh = new T.Mesh(geo, kit.dual());
  mesh.name = `ground-${isl.id}`;
  mesh.layers.enable(2);   // the sea's height map is drawn from layer 2
  kit.shadow(mesh);
  kit.outline(mesh);

  // pressing: the top's vertices, by their index in the shared (smooth) geometry
  const topIndex = top.slice();
  yield 'ground:7';
  const orig = Float32Array.from(topGeo.attributes.position.array);
  let pressed = false;
  /**
   * Lowers the ground under (and just round) the columns in `cols` (a Set of "gx,gz") to a little under each one's first
   * floor; an empty set puts it back. Returns true when anything moved.
   */
  function press(cols) {
    const tp = topGeo.attributes.position, arr = tp.array;
    if (!cols || cols.size === 0) {
      if (!pressed) return false;
      arr.set(orig); pressed = false;
    } else {
      const floors = new Map();
      const floorOf = (gx, gz) => {
        const k = `${gx},${gz}`;
        if (!floors.has(k)) { const b = baseLevel(gx, gz); floors.set(k, b === null ? null : floorY(b)); }
        return floors.get(k);
      };
      arr.set(orig);
      for (let v = 0; v < tp.count; v++) {
        const x = arr[v * 3], z = arr[v * 3 + 2];
        let y = orig[v * 3 + 1];
        const gx0 = Math.floor((x - 2.6) / CELL), gx1 = Math.floor((x + 2.6) / CELL), gz0 = Math.floor((z - 2.6) / CELL), gz1 = Math.floor((z + 2.6) / CELL);
        for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
          if (!cols.has(`${gx},${gz}`)) continue;
          const fl = floorOf(gx, gz); if (fl === null) continue;
          const qx = Math.max(gx * CELL, Math.min((gx + 1) * CELL, x)), qz = Math.max(gz * CELL, Math.min((gz + 1) * CELL, z));
          const d = Math.hypot(x - qx, z - qz);
          y = Math.min(y, fl - 0.08 + Math.max(0, d - 0.9) * 0.6);
        }
        arr[v * 3 + 1] = y;
      }
      pressed = true;
    }
    tp.needsUpdate = true;
    topGeo.computeVertexNormals();
    // copy the top into the drawn geometry (its first vertices, in the same order as toNonIndexed made them)
    const gp = geo.attributes.position.array, gn = geo.attributes.normal.array, tn = topGeo.attributes.normal.array;
    for (let i = 0; i < nTop; i++) {
      const v = topIndex[i];
      gp[i * 3 + 1] = arr[v * 3 + 1];
      gn[i * 3] = tn[v * 3]; gn[i * 3 + 1] = tn[v * 3 + 1]; gn[i * 3 + 2] = tn[v * 3 + 2];
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
    return true;
  }
  return { mesh, press, dispose() { geo.dispose(); topGeo.dispose(); } };
}
