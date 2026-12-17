// The Sol in the new picture (stage 4, part 6): Valdir wears the modelled body of the customers (models/clientes, the man's base,
// tall and thin by the body API's numbers and the figure's scale), the old attendant's uniform painted over it, and on his head the
// mascot head of the 1998 promotion, hung on the head's bone: worn foam under dyed cloth, the ad's face on its front.
//
//  - The head is a round shape a little bigger than his own (about a quarter more each way), made on the spot round the head it
//    covers: rays from its centre find the skin, the eyes, the brows and the shaven hair of the dressed body (its shape keys in), and
//    the foam's inside stays at least ROOM off every one of them (headField). Its bottom is open round the neck. Two shells: the cloth
//    outside, the dark foam inside (seen through the holes and from under the rim), and the lip of foam between them at the rim.
//  - Its face (models/sol/paint.js): a brighter disc sewn on the front, felt cheeks, the ad's black eyes and its smile. The eyes and the
//    smile are holes through the foam, closed from inside by dark mesh (the wearer looks out through the mouth, as in any such head).
//  - The mesh of the mouth tears by the week, never wider than a mouth (8 cm at most); through the tear, his own teeth, human and
//    irregular (an upper arch, crowded, crooked, of different heights, a few gone by week 3 and 4, a little gum showing, a few lower
//    ones in week 4), pressed close behind the mesh, a lighter ivory than anything round them, in front of the dark of the mouth.
//  - The mesh of the figure's left eye tears in week 3, both in week 4: his own modelled eye behind it.
//  - The trunk under the painted shirt has its relief taken down (smoothTrunk: his own normals; the customers' are not touched).
//  - Round it, the ad's rays in foam (the person's call): nine short, thick triangles with round tips, limp and sagging, more broken
//    each week. No crown, no collar, no cap, no long thin spikes. No blood anywhere.
//
//   dressSol(r, dress, { seed }) -> { setStage(n), mask: { mesh, back, texture, canvas, net }, cap: null, layout, mouth, clearance, ... }
//   prepaintSol(info, { seed, size, stages })   paints weeks' sheets ahead, in the background      sizeOf(r) -> 512 | 256
//   VALDIR_BODY                     the body's numbers (engine body API: idade in years, the rest -1..1)
import { maskLayout, headShape, smileOf, eyeHole, wearOf, maskPainter } from './paint.js';

/** Valdir's body: a thin man near sixty, long-limbed, narrow in the shoulders and the hips (the height is the figure's: 2.02 m). */
export const VALDIR_BODY = { sexo: 'masculino', idade: 58, peso: -0.85, musculo: -0.45, ombros: -0.2, quadril: -0.35, busto: -0.2, barriga: 0, maxilar: 0.5, queixo: 0.25, macas: 0.55, testa: 0.3, nariz_comprimento: 0.35, orelhas: 0.2 };

// ---- the sheets of the weeks, painted ahead: a 512 px pair takes a good part of a second at once, and it is wanted in the frame the
// figure appears. The game starts painting this week's and the next one's a few rows at a time as soon as the customers' files are in
// (prepaintSol), and setStage takes the finished pair; one not finished yet is finished there. Same pixels either way.
const PAINTED = new Map();                    // `${seed}:${size}:${stage}` -> { front, back } (canvases, never painted again)
const JOBS = new Map();                       // the same key -> a painter on its way
const keyOf = (seed, size, stage) => `${seed}:${size}:${stage}`;
function store(key, front, back) { PAINTED.set(key, { front, back }); while (PAINTED.size > 6) PAINTED.delete(PAINTED.keys().next().value); }
function painted(seed, size, stage, lay) {
  const key = keyOf(seed, size, stage);
  if (PAINTED.has(key)) return PAINTED.get(key);
  const p = JOBS.get(key)?.painter ?? maskPainter(size, stage, seed, lay);
  JOBS.delete(key);
  const front = document.createElement('canvas'), back = document.createElement('canvas'); front.width = front.height = back.width = back.height = size;
  p.finish(front, back); store(key, front, back);
  return PAINTED.get(key);
}
/** The replica's sheets (painted once, never cached with the weeks'). */
function replicaSheet(size, seed, lay) {
  const front = document.createElement('canvas'), back = document.createElement('canvas'); front.width = front.height = back.width = back.height = size;
  maskPainter(size, 1, seed, lay, { replica: true }).finish(front, back);
  return { front, back };
}
/** Starts painting the sheets of these weeks in the background (a few rows per slice of the event loop). */
export function prepaintSol(info, { seed = 1998, size = 512, stages = [1] } = {}) {
  const lay = maskLayout(info);
  for (const st of stages) {
    const s = Math.max(1, Math.min(4, Math.round(st))), key = keyOf(seed, size, s);
    if (PAINTED.has(key) || JOBS.has(key)) continue;
    const job = { painter: maskPainter(size, s, seed, lay) };
    JOBS.set(key, job);
    const slice = () => {
      if (JOBS.get(key) !== job) return;                         // (finished at once by setStage meanwhile)
      if (!job.painter.step(12)) { setTimeout(slice, 0); return; }
      JOBS.delete(key);
      const front = document.createElement('canvas'), back = document.createElement('canvas'); front.width = front.height = back.width = back.height = size;
      job.painter.finish(front, back); store(key, front, back);
    };
    setTimeout(slice, 0);
  }
}

const NT = 96, NP = 72;                       // the field of radii round the head's centre (theta x phi)
const NA = 64, NL = 40;                       // the head's grid (round x down)
const ROOM = 0.007;                           // the least room between the real head and the foam's inside (m)
const MESH = 0.005;                           // how deep the mesh is glued behind the face of the cloth (m, along the view from the front)
const DARK = 0.0115;                          // and the dark of the mouth behind the teeth

/**
 * The trunk under the painted shirt with the body's relief taken down: the base's normals carry its muscles (the chest, the shoulder
 * blades, the spine), and under a shirt that reads as a bare back. The body's geometry is shared by every customer, so the Sol gets
 * his own, with every attribute shared but a new normal: on the trunk (by the skin weights of the spine and the clavicles) the normals
 * are smoothed over the mesh's neighbours (the uv seams welded by position), the arms, legs and head left as they were.
 */
function smoothTrunk(THREE, dress) {
  const mesh = dress.bodyMesh, g0 = mesh.geometry, bones = mesh.skeleton.bones.map((b) => b.name);
  const T = new Set(['spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r', 'pelvis'].map((n) => bones.indexOf(n)));
  const P = g0.attributes.position, N0 = g0.attributes.normal, SI = g0.attributes.skinIndex, SW = g0.attributes.skinWeight, n = P.count;
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) { let t = 0; for (let c = 0; c < 4; c++) if (T.has(SI.getComponent(i, c))) t += SW.getComponent(i, c); w[i] = t; }
  // the pelvis also holds the hips and the tops of the thighs: only above the belt
  const yb = dress.info.legs ? Math.max(dress.info.legs.l.top[1], dress.info.legs.r.top[1]) + 0.04 : 1.0;
  for (let i = 0; i < n; i++) if (P.getY(i) < yb) w[i] *= Math.max(0, Math.min(1, (P.getY(i) - (yb - 0.06)) / 0.06));
  // neighbours through the triangles, and the copies of a vertex at a seam
  const idx = g0.index.array, nb = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; nb[a].add(b).add(c); nb[b].add(a).add(c); nb[c].add(a).add(b); }
  const weld = new Map(), grp = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = `${Math.round(P.getX(i) * 2e4)},${Math.round(P.getY(i) * 2e4)},${Math.round(P.getZ(i) * 2e4)}`; if (!weld.has(k)) weld.set(k, weld.size); grp[i] = weld.get(k); }
  let A = Float32Array.from(N0.array), B = new Float32Array(A.length);
  const G = new Float32Array(weld.size * 3);
  for (let it = 0; it < 60; it++) {
    for (let i = 0; i < n; i++) {
      const k = Math.min(1, w[i] * 1.4) * 0.85;
      if (k <= 0) { B[i * 3] = A[i * 3]; B[i * 3 + 1] = A[i * 3 + 1]; B[i * 3 + 2] = A[i * 3 + 2]; continue; }
      let x = 0, y = 0, z = 0; for (const j of nb[i]) { x += A[j * 3]; y += A[j * 3 + 1]; z += A[j * 3 + 2]; }
      const c = nb[i].size || 1;
      B[i * 3] = A[i * 3] + (x / c - A[i * 3]) * k; B[i * 3 + 1] = A[i * 3 + 1] + (y / c - A[i * 3 + 1]) * k; B[i * 3 + 2] = A[i * 3 + 2] + (z / c - A[i * 3 + 2]) * k;
    }
    G.fill(0);
    for (let i = 0; i < n; i++) { const q = grp[i] * 3; G[q] += B[i * 3]; G[q + 1] += B[i * 3 + 1]; G[q + 2] += B[i * 3 + 2]; }
    for (let i = 0; i < n; i++) { const q = grp[i] * 3, l = Math.hypot(G[q], G[q + 1], G[q + 2]) || 1; B[i * 3] = G[q] / l; B[i * 3 + 1] = G[q + 1] / l; B[i * 3 + 2] = G[q + 2] / l; }
    [A, B] = [B, A];
  }
  const g = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries(g0.attributes)) if (k !== 'normal') g.setAttribute(k, v);
  g.setAttribute('normal', new THREE.BufferAttribute(A, 3));
  g.setIndex(g0.index); g.morphAttributes = g0.morphAttributes; g.morphTargetsRelative = g0.morphTargetsRelative;
  g.boundingBox = g0.boundingBox; g.boundingSphere = g0.boundingSphere; g.groups = g0.groups;
  // (only the new normal is his: disposing it must not take the shared buffers with it, so it is not handed to dress.own)
  mesh.geometry = g;
  return g;
}

/** The rim's plane: the head is open under it (lower under the chin than at the nape). */
const rimY = (lay, z) => lay.rim.y - lay.rim.k * (z - lay.C[2]);

/**
 * What the head has to hold, in the base's frame (shape keys in): every vertex of the body above the rim's plane (the skin of the head,
 * the top of the neck), and the eyes, the brows and the hair. head[i] = 1 for the real head (the head bone's skin, the eyes, the brows,
 * the hair), 0 for the neck.
 */
function headPoints(THREE, dress, lay) {
  const meshes = [];
  dress.model.traverse((o) => { if (o.isSkinnedMesh && (o === dress.bodyMesh || o.name === 'olhos' || o.name === 'sobrancelhas' || (o.name.startsWith('cabelo_') && o.name !== 'cabelo_barba'))) meshes.push(o); });
  const H = dress.bodyMesh.skeleton.bones.findIndex((b) => b.name === 'Head');
  const pts = [], head = [], eyes = { 1: [0, 0, 0], [-1]: [0, 0, 0] };
  const v = new THREE.Vector3();
  for (const m of meshes) {
    const g = m.geometry, P = g.attributes.position, morph = g.morphAttributes.position ?? [], w = m.morphTargetInfluences ?? [];
    const SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, body = m === dress.bodyMesh;
    for (let i = 0; i < P.count; i++) {
      const y0 = P.getY(i); if (y0 < lay.rim.y - 0.06) continue;
      let x = P.getX(i), y = y0, z = P.getZ(i);
      for (let k = 0; k < morph.length; k++) if (w[k]) { x += morph[k].getX(i) * w[k]; y += morph[k].getY(i) * w[k]; z += morph[k].getZ(i) * w[k]; }
      v.set(x, y, z).applyMatrix4(m.bindMatrix);
      if (v.y < rimY(lay, v.z)) continue;
      let hw = 1;
      if (body) { hw = 0; for (let c = 0; c < 4; c++) if (SI.getComponent(i, c) === H) hw += SW.getComponent(i, c); }
      pts.push(v.x, v.y, v.z); head.push(hw >= 0.5 ? 1 : 0);
      if (m.name === 'olhos') { const e = eyes[v.x > 0 ? 1 : -1]; e[0] += v.x; e[1] += v.y; e[2]++; }
    }
  }
  // (the middle of each eye: where the holes have to be)
  for (const k of [1, -1]) { const e = eyes[k]; if (e[2]) { e[0] /= e[2]; e[1] /= e[2]; } }
  return { pts: Float32Array.from(pts), head: Uint8Array.from(head), eyes };
}

/**
 * The radius of the head round its centre, by direction (theta round, 0 at the front; phi down from the crown): the base shape, pushed
 * out wherever something inside comes nearer than the foam's thickness and ROOM (each point lifts its cell and the ones round it), then
 * softened a few times (never back in), the front a little flatter (the face's disc), and dented here and there, as old foam is.
 * Returns the lookup R(theta, phi), bilinear, theta wrapping.
 */
function headField(lay, P, seed) {
  const shape = headShape(lay), C = lay.C, W = NT, Hn = NP + 1;
  const base = new Float32Array(W * Hn), req = new Float32Array(W * Hn);
  const thOf = (i) => -Math.PI + (2 * Math.PI * i) / W, phOf = (j) => (lay.PHI * j) / NP;
  for (let j = 0; j < Hn; j++) for (let i = 0; i < W; i++) {
    const th = thOf(i), ph = phOf(j), dx = Math.sin(ph) * Math.sin(th), dy = Math.cos(ph), dz = Math.sin(ph) * Math.cos(th);
    // (the face's disc: up to 3 % flatter round the front, where nothing is in the way)
    const flat = 1 - 0.03 * Math.max(0, (dz - 0.75) / 0.25) * Math.max(0, 1 - Math.abs(dy) * 2.5);
    base[j * W + i] = shape.r(dx, dy, dz) * flat;
  }
  const n = P.pts.length / 3;
  for (let k = 0; k < n; k++) {
    const x = P.pts[k * 3] - C[0], y = P.pts[k * 3 + 1] - C[1], z = P.pts[k * 3 + 2] - C[2], r = Math.hypot(x, y, z);
    const th = Math.atan2(x, z), ph = Math.acos(Math.max(-1, Math.min(1, y / r)));
    if (ph > lay.PHI + 0.05) continue;
    const ci = Math.round(((th + Math.PI) / (2 * Math.PI)) * W), cj = Math.round((ph / lay.PHI) * NP), need = r + lay.T + ROOM;
    for (let dj = -1; dj <= 1; dj++) { const j = cj + dj; if (j < 0 || j >= Hn) continue; for (let di = -1; di <= 1; di++) { const i = (((ci + di) % W) + W) % W; if (need > req[j * W + i]) req[j * W + i] = need; } }
  }
  let R = new Float32Array(W * Hn);
  for (let q = 0; q < R.length; q++) R[q] = Math.max(base[q], req[q]);
  for (let pass = 0; pass < 4; pass++) {
    const B = new Float32Array(R.length);
    for (let j = 0; j < Hn; j++) for (let i = 0; i < W; i++) {
      let s = R[j * W + i] * 4, c = 4;
      for (const [a, b] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const jj = j + a; if (jj < 0 || jj >= Hn) continue; s += R[jj * W + (((i + b) % W) + W) % W]; c++; }
      B[j * W + i] = Math.max(s / c, req[j * W + i]);
    }
    R = B;
  }
  // old foam: soft dents and a sag, never into the room kept for the head
  for (let j = 0; j < Hn; j++) for (let i = 0; i < W; i++) {
    const th = thOf(i), ph = phOf(j), q = j * W + i;
    const dent = 0.0028 * Math.max(0, Math.sin(th * 3 + seed * 0.7) * Math.sin(ph * 4 + 1.3 + seed * 0.11)) + 0.0018 * Math.max(0, Math.sin(th * 5 + 2 + seed) * Math.sin(ph * 3 + seed * 0.3));
    R[q] = Math.max(R[q] - dent, req[q]);
  }
  const look = (th, ph) => {
    const fi = ((th + Math.PI) / (2 * Math.PI)) * W, fj = Math.max(0, Math.min(NP - 1e-4, (ph / lay.PHI) * NP));
    const i0 = Math.floor(fi), u = fi - i0, j = Math.floor(fj), v = fj - j, a = ((i0 % W) + W) % W, b = (a + 1) % W;
    return R[j * W + a] * (1 - u) * (1 - v) + R[j * W + b] * u * (1 - v) + R[(j + 1) * W + a] * (1 - u) * v + R[(j + 1) * W + b] * u * v;
  };
  return look;
}

/** The size of a sheet for a render: 256 on the light tier, 512 else. */
export const sizeOf = (r) => (r.tier === 'leve' ? 256 : 512);

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Hangs the mascot head on a dressed model (models/clientes dressCustomer, with the entity's figure). The pieces own their geometry,
 * materials and textures through dress.own (they go with dispose()); none of them casts a shadow (he has none).
 * `replica`: the costume's head in the old storeroom (tools/sol/fantasia.mjs takes its pieces into a model): whole, dusty, empty.
 */
export function dressSol(r, dress, { seed = 1998, replica = false } = {}) {
  const THREE = r.THREE, info = dress.info;
  const lay = maskLayout(info), C = lay.C, shape = headShape(lay);
  smoothTrunk(THREE, dress);
  const head = dress.socket('Head');
  const hw = dress.at('Head', 0, 0, 0);                         // the head bone's place, as an offset
  const local = (x, y, z) => [x + hw[0], y + hw[1], z + hw[2]];

  // ---- the shells: the field of radii round the real head, a grid on it down to the rim's plane, the cloth outside and the foam inside
  const P = headPoints(THREE, dress, lay);
  const Rf = headField(lay, P, seed);
  const dirOf = (th, ph) => [Math.sin(ph) * Math.sin(th), Math.cos(ph), Math.sin(ph) * Math.cos(th)];
  const pointOf = (th, ph, dr = 0) => { const d = dirOf(th, ph), R = Rf(th, ph) - dr; return [C[0] + d[0] * R, C[1] + d[1] * R, C[2] + d[2] * R]; };
  // where each line down the head meets the rim's plane
  const thI = (i) => -Math.PI + (2 * Math.PI * i) / NA;
  const cut = new Float32Array(NA + 1);
  for (let i = 0; i <= NA; i++) {
    const th = thI(i); let lo = 1.0, hi = lay.PHI;
    const above = (ph) => { const p = pointOf(th, ph); return p[1] > rimY(lay, p[2]); };
    if (above(hi)) cut[i] = hi;
    else { for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (above(m)) lo = m; else hi = m; } cut[i] = (lo + hi) / 2; }
  }
  const phIJ = (i, j) => (cut[i] * j) / NL;
  const W = NA + 1, nv = W * (NL + 1);
  const Rv = new Float32Array(nv);                              // the cloth's radius at each node (the clearance is measured on it)
  const opos = new Float32Array(nv * 3), ipos = new Float32Array(nv * 3), onrm = new Float32Array(nv * 3), inrm = new Float32Array(nv * 3);
  const ouv = new Float32Array(nv * 2), iuv = new Float32Array(nv * 2);
  const uvOf = (th, ph) => [0.5 + th / (2 * Math.PI), 1 - ph / lay.PHI];
  for (let j = 0; j <= NL; j++) for (let i = 0; i <= NA; i++) {
    const k = j * W + i, th = thI(i), ph = phIJ(i, j), d = dirOf(th, ph), R = Rf(th, ph);
    Rv[k] = R;
    const po = local(C[0] + d[0] * R, C[1] + d[1] * R, C[2] + d[2] * R), pi = local(C[0] + d[0] * (R - lay.T), C[1] + d[1] * (R - lay.T), C[2] + d[2] * (R - lay.T));
    opos.set(po, k * 3); ipos.set(pi, k * 3);
    // the normal from the field round the node (no seam at the back, none at the crown)
    let nx, ny, nz;
    if (ph < 0.03) { nx = 0; ny = 1; nz = 0; } else {
      const e = 0.02, a = pointOf(th + e, ph), b = pointOf(th - e, ph), c = pointOf(th, ph + e), dd = pointOf(th, Math.max(0, ph - e));
      const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = c[0] - dd[0], vy = c[1] - dd[1], vz = c[2] - dd[2];
      nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
      if (nx * d[0] + ny * d[1] + nz * d[2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    }
    onrm.set([nx, ny, nz], k * 3); inrm.set([-nx, -ny, -nz], k * 3);
    const [u, v] = uvOf(th, ph); ouv[k * 2] = u; ouv[k * 2 + 1] = v;
    // the inside takes the sheet where the cloth in front of it (seen from the front) is: its holes then line up with the outside's
    // along the view, not along the radius (the eye holes would close in a little)
    let iu = u, iv = v;
    const wf = smooth(0.1, 0.45, d[2]);
    if (wf > 0) {
      const tx = C[0] + d[0] * (R - lay.T), ty = C[1] + d[1] * (R - lay.T);
      let dd = d;
      for (let it = 0; it < 6; it++) {
        const t2 = Math.atan2(dd[0], dd[2]), p2 = Math.acos(Math.max(-1, Math.min(1, dd[1]))), q = pointOf(t2, p2);
        const x = tx - C[0], y = ty - C[1], z = q[2] - C[2], l = Math.hypot(x, y, z) || 1; dd = [x / l, y / l, z / l];
      }
      const [u2, v2] = uvOf(Math.atan2(dd[0], dd[2]), Math.acos(Math.max(-1, Math.min(1, dd[1]))));
      iu = u + (u2 - u) * wf; iv = v + (v2 - v) * wf;
    }
    iuv[k * 2] = iu; iuv[k * 2 + 1] = iv;
  }
  const oidx = [], iidx = [];
  for (let j = 0; j < NL; j++) for (let i = 0; i < NA; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    // (the outside looks out: theta grows to the figure's left, phi down)
    oidx.push(a, c, b, b, c, d); iidx.push(a, b, c, b, d, c);
  }
  const geoOf = (pos, nrm, uv, idx) => { const g = dress.own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere(); return g; };
  const size = sizeOf(r);
  const cvF = document.createElement('canvas'), cvN = document.createElement('canvas'); cvF.width = cvF.height = cvN.width = cvN.height = 4;
  const texOf = (cv) => {
    const t = dress.own(new THREE.CanvasTexture(cv));
    t.colorSpace = THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4;
    return t;
  };
  const texF = texOf(cvF), texN = texOf(cvN); texN.wrapS = THREE.ClampToEdgeWrapping;
  const mesh = new THREE.Mesh(geoOf(opos, onrm, ouv, oidx), dress.own(r.mat(0xffffff, { map: texF }))); mesh.name = 'cabeca-mascote';
  const back = new THREE.Mesh(geoOf(ipos, inrm, iuv, iidx), dress.own(r.mat(new THREE.Color('#40362a'), { map: texF }))); back.name = 'cabeca-mascote-espuma';
  head.add(mesh, back);
  // the lip of foam at the rim, from the cloth to the inside
  {
    const pos = [], col = [];
    for (let i = 0; i < NA; i++) {
      const a = NL * W + i, b = a + 1, A = [...opos.slice(a * 3, a * 3 + 3)], B = [...opos.slice(b * 3, b * 3 + 3)], Ai = [...ipos.slice(a * 3, a * 3 + 3)], Bi = [...ipos.slice(b * 3, b * 3 + 3)];
      pos.push(...A, ...B, ...Bi, ...A, ...Bi, ...Ai);
      const lo = [0.3, 0.25, 0.17], hi = [0.46, 0.4, 0.27];
      col.push(...hi, ...hi, ...lo, ...hi, ...lo, ...lo);
    }
    const g = dress.own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, dress.own(r.mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide }))); m.name = 'cabeca-mascote-borda'; head.add(m);
  }

  // ---- the cloth seen from the front: a point of the base shape's front at (x, y) (where the paint put the face), on the head as it is
  // built (the grid's own radius, bilinear), and dr behind it along the view
  const Rmesh = (th, ph) => {
    const fi = Math.max(0, Math.min(NA - 1e-6, ((th + Math.PI) / (2 * Math.PI)) * NA)), i = Math.floor(fi), u = fi - i;
    const col = (ii) => { const fj = Math.max(0, Math.min(NL - 1e-6, (ph / cut[ii]) * NL)), j = Math.floor(fj), v = fj - j; return Rv[j * W + ii] * (1 - v) + Rv[(j + 1) * W + ii] * v; };
    return col(i) * (1 - u) + col(i + 1) * u;
  };
  const surf = (x, y) => {
    const f = shape.front(x, y); if (!f) return null;
    const dx = f[0] - C[0], dy = f[1] - C[1], dz = f[2] - C[2], l = Math.hypot(dx, dy, dz), d = [dx / l, dy / l, dz / l];
    const R = Rmesh(Math.atan2(d[0], d[2]), Math.acos(d[1]));
    return [C[0] + d[0] * R, C[1] + d[1] * R, C[2] + d[2] * R];
  };
  const at = (x, y, dr) => { const p = surf(x, y); return local(p[0], p[1], p[2] - dr); };

  // ---- the walls of the holes (the cloth folded in), the mesh behind the eyes and the mouth, and the dark of the mouth
  const sm4 = smileOf(lay, 4, seed);
  const outlineMouth = [];
  for (let n = 0; n <= 24; n++) { const x = -sm4.hwM + (2 * sm4.hwM * n) / 24; outlineMouth.push([x, sm4.cl(x) + sm4.hh(x)]); }
  for (let n = 23; n >= 1; n--) { const x = -sm4.hwM + (2 * sm4.hwM * n) / 24; outlineMouth.push([x, sm4.cl(x) - sm4.hh(x)]); }
  const outlineEye = (sd) => Array.from({ length: 28 }, (_, n) => { const a = (2 * Math.PI * n) / 28; return [sd * lay.eyeX + Math.cos(a) * lay.erx, lay.eyeY + Math.sin(a) * lay.ery]; });
  {
    const pos = [], col = [], nrm = [];
    const wall = (line, depth, cx, cy) => {
      for (let n = 0; n < line.length; n++) {
        const [x0, y0] = line[n], [x1, y1] = line[(n + 1) % line.length];
        const A = at(x0, y0, -0.0004), B = at(x1, y1, -0.0004), Ad = at(x0, y0, depth), Bd = at(x1, y1, depth);
        pos.push(...A, ...B, ...Bd, ...A, ...Bd, ...Ad);
        const lip = [0.34, 0.24, 0.1], deep = [0.12, 0.09, 0.06];
        col.push(...lip, ...lip, ...deep, ...lip, ...deep, ...deep);
        // facing into the hole
        const nA = [cx - x0, cy - y0], nB = [cx - x1, cy - y1], la = Math.hypot(...nA) || 1, lb = Math.hypot(...nB) || 1;
        const NA_ = [nA[0] / la, nA[1] / la, 0.15], NB_ = [nB[0] / lb, nB[1] / lb, 0.15];
        nrm.push(...NA_, ...NB_, ...NB_, ...NA_, ...NB_, ...NA_);
      }
    };
    wall(outlineMouth, DARK + 0.001, 0, sm4.cl(0) + 0.004);
    for (const sd of [-1, 1]) wall(outlineEye(sd), lay.T * 1.2, sd * lay.eyeX, lay.eyeY);
    const g = dress.own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    const m = new THREE.Mesh(g, dress.own(r.mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide }))); m.name = 'cabeca-mascote-furos'; head.add(m);
  }
  // a patch of the surface seen from the front, dr behind the cloth: [x0, x1] x [y0, y1], nx by ny cells, with the net's uv
  const patch = (x0, x1, y0, y1, nx, ny, dr) => {
    const pos = [], uv = [], idx = [];
    for (let b = 0; b <= ny; b++) for (let a = 0; a <= nx; a++) {
      const x = x0 + ((x1 - x0) * a) / nx, y = y0 + ((y1 - y0) * b) / ny;
      pos.push(...at(x, y, dr)); uv.push((x - lay.X0) / lay.SPAN, (y - lay.N0) / lay.SPAN);
    }
    for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) { const k = b * (nx + 1) + a; idx.push(k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1); }
    const g = dress.own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  const mouthBox = [-sm4.hwM - 0.004, sm4.hwM + 0.004, sm4.cl(0) - sm4.hh(0) - 0.004, sm4.cl(sm4.hwM) + 0.012];
  const netMat = dress.own(r.mat(0xffffff, { map: texN }));
  const netMouth = new THREE.Mesh(patch(...mouthBox, 32, 12, MESH), netMat); netMouth.name = 'tela-boca';
  const netEyes = [-1, 1].map((sd) => { const m = new THREE.Mesh(patch(sd * lay.eyeX - lay.erx - 0.004, sd * lay.eyeX + lay.erx + 0.004, lay.eyeY - lay.ery - 0.004, lay.eyeY + lay.ery + 0.004, 10, 14, MESH), netMat); m.name = 'tela-olho'; return m; });
  const hollow = new THREE.Mesh(patch(...mouthBox, 20, 8, DARK), dress.own(r.mat(new THREE.Color('#0b0806')))); hollow.name = 'boca-fundo';
  head.add(netMouth, ...netEyes, hollow);
  // (every patch faces the front: the patch's triangles are laid so)

  // ---- the rays: the ad's flat triangles made in foam under the same cloth, sewn round the head a little behind the face's disc. Short,
  // thick, round at the tip, wide along the ring and flat across it, standing out round the head's outline as the ad's do; soft foam gone
  // limp, so they sag under their own weight (the side ones more) and lean back a little, each a little different. Week 2: one bent over at the middle, one patched at the root with tape;
  // week 3: one torn off (a stub, the foam showing); week 4: another one broken and hanging. Rebuilt each week (a few hundred triangles).
  const rayMat = dress.own(r.mat(0xffffff, { vertexColors: true, map: 'cloth', repeat: 1 }));
  const rays = new THREE.Group(); rays.name = 'raios'; head.add(rays);
  const RAYS = 9;
  const rayHash = (k, n) => { let h = Math.imul((seed | 0) ^ ((k * 31 + n + 7) * 0x9e3779b1), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  let rayMesh = null, rayBox = null;
  function buildRays(stage) {
    if (rayMesh) { rays.remove(rayMesh); rayMesh.geometry.dispose(); rayMesh = null; }
    const pos = [], col = [], uv = [], idx = [];
    const torn = new Set(replica ? [] : [stage >= 3 ? 6 : -1, stage >= 4 ? 1 : -1]), broken = !replica && stage >= 4 ? 7 : -1, bent = !replica && stage >= 2 ? 3 : -1, taped = !replica && stage >= 2 ? 2 : -1;
    const fade = replica ? 0.16 : 0.07 * (stage - 1);
    const droop = replica ? 1.3 : 1 + 0.2 * (stage - 1);         // (the replica: years on a stand, every ray gone limp, none torn)
    const box = [9, -9, 9, -9];
    for (let k = 0; k < RAYS; k++) {
      const al = ((-112 + (224 * k) / (RAYS - 1) + (rayHash(k, 1) - 0.5) * 8) * Math.PI) / 180;   // round the ring, from the top; none under the chin
      // where it is sewn: on the cloth a little behind the disc, its root 5 mm into the foam
      let d = [Math.sin(al), Math.cos(al), -0.1]; { const l = Math.hypot(...d); d = d.map((x) => x / l); }
      const R0 = Rmesh(Math.atan2(d[0], d[2]), Math.acos(d[1])) - 0.005;
      let p = [C[0] + d[0] * R0, C[1] + d[1] * R0, C[2] + d[2] * R0];
      // its axis: out from the head, a little back; its width along the ring
      const tg = [Math.cos(al), -Math.sin(al), 0];
      // (each leans a little to one side: sewn by hand, squashed in a box)
      const lean = (rayHash(k, 8) - 0.5) * 0.55;
      let dir = [d[0] + tg[0] * lean, d[1] + tg[1] * lean, d[2] - 0.12]; { const l = Math.hypot(...dir); dir = dir.map((x) => x / l); }
      const stub = torn.has(k);
      const L = stub ? 0.016 : 0.048 + 0.02 * rayHash(k, 2), Wb = 0.06 + 0.01 * rayHash(k, 3), Tb = 0.022 + 0.005 * rayHash(k, 4);
      const sag = (k === broken ? 2.6 : (0.12 + 0.3 * Math.abs(Math.sin(al)) + 0.18 * rayHash(k, 5)) * droop);
      const twist = (rayHash(k, 6) - 0.5) * 0.45;
      const cloth = [0.85, 0.57, 0.18].map((c) => c * (0.9 + 0.12 * rayHash(k, 7)));
      const NS = 6, NR = 10, v0 = pos.length / 3;
      for (let si = 0; si <= NS; si++) {
        const s = si / NS;
        if (si > 0) {
          // soft foam: the axis bends down a little more at each step, more toward the tip; the bent one folds over past its middle
          const g = (sag * (k === bent && s > 0.5 ? 3.2 : 1)) / NS;
          dir = [dir[0], dir[1] - g * (0.35 + s), dir[2] - g * 0.08]; const l = Math.hypot(...dir); dir = dir.map((x) => x / l);
          p = [p[0] + (dir[0] * L) / NS, p[1] + (dir[1] * L) / NS, p[2] + (dir[2] * L) / NS];
        }
        // the section: a flat oval, wide along the ring, thin across, narrowing to a round tip (never a point)
        const w = (Wb / 2) * Math.pow(1 - s, 0.8) + (stub ? 0.016 : 0.012), h = (Tb / 2) * (1 - 0.4 * s) + 0.0035;
        const dt = tg[0] * dir[0] + tg[1] * dir[1] + tg[2] * dir[2];
        let t1 = [tg[0] - dir[0] * dt, tg[1] - dir[1] * dt, tg[2] - dir[2] * dt]; { const l = Math.hypot(...t1) || 1; t1 = t1.map((x) => x / l); }
        let t2 = [dir[1] * t1[2] - dir[2] * t1[1], dir[2] * t1[0] - dir[0] * t1[2], dir[0] * t1[1] - dir[1] * t1[0]];
        const tw = twist * s, c = Math.cos(tw), sn = Math.sin(tw);
        [t1, t2] = [t1.map((x, q) => x * c + t2[q] * sn), t2.map((x, q) => -t1[q] * sn + x * c)];
        for (let ri = 0; ri < NR; ri++) {
          const a = (2 * Math.PI * ri) / NR, ca = Math.cos(a), sa = Math.sin(a);
          const lump = 1 + (rayHash(k * 13 + si, ri) - 0.5) * 0.1;      // (cut by hand, a little lumpy)
          const q = [p[0] + (t1[0] * ca * w + t2[0] * sa * h) * lump, p[1] + (t1[1] * ca * w + t2[1] * sa * h) * lump, p[2] + (t1[2] * ca * w + t2[2] * sa * h) * lump];
          pos.push(...local(...q));
          box[0] = Math.min(box[0], q[0]); box[1] = Math.max(box[1], q[0]); box[2] = Math.min(box[2], q[1]); box[3] = Math.max(box[3], q[1]);
          // the cloth: darker at the root and along the seam at its two edges, grime and fading by the week; tape round one root
          const kk = (0.66 + 0.34 * smooth(0, 0.35, s)) * (Math.abs(ca) > 0.9 ? 0.74 : 1) * (1 - 0.6 * fade) * (0.92 + 0.1 * rayHash(k * 7 + si, ri + 3));
          let cc = cloth.map((x) => x * kk);
          if (k === taped && s > 0.08 && s < 0.38) cc = [0.55, 0.55, 0.52].map((x) => x * (0.88 + 0.12 * rayHash(si, ri)));
          if (fade > 0) { const lm = (cc[0] + cc[1] + cc[2]) / 3; cc = cc.map((x, n) => x + (lm * [1.02, 0.98, 0.84][n] - x) * fade); }
          if (stub && si === NS) cc = [0.84, 0.77, 0.52].map((x) => x * (0.8 + 0.3 * rayHash(si, ri + 9)));   // the torn foam
          if (replica) { const up = Math.max(0, t2[1] * sa + t1[1] * ca * 0.3), a = Math.min(0.7, 0.12 + 0.5 * up) * (0.7 + 0.5 * rayHash(k * 5 + si, ri + 11)); cc = cc.map((x, n) => x + ([0.62, 0.58, 0.5][n] - x) * a); }   // (dust on top)
          col.push(...cc); uv.push(ri / NR, s * 1.2 + k * 0.37);
        }
      }
      for (let si = 0; si < NS; si++) for (let ri = 0; ri < NR; ri++) {
        const a = v0 + si * NR + ri, b = v0 + si * NR + ((ri + 1) % NR);
        idx.push(a, b, a + NR, b, b + NR, a + NR);
      }
      // the tip: a fan to a point just past the last section (rounded by the section's width); a torn one ends flat, the foam's face
      const tipI = pos.length / 3, last = v0 + NS * NR, out = stub ? 0.0008 : 0.004;
      pos.push(...local(p[0] + dir[0] * out, p[1] + dir[1] * out, p[2] + dir[2] * out));
      col.push(...col.slice(last * 3, last * 3 + 3)); uv.push(0.5, 1.2);
      for (let ri = 0; ri < NR; ri++) idx.push(last + ri, last + ((ri + 1) % NR), tipI);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    g.computeVertexNormals();
    rayMesh = new THREE.Mesh(g, rayMat); rayMesh.name = 'raios'; rayMesh.userData.noShadow = true; rays.add(rayMesh);
    rayBox = box;
  }

  // ---- behind the tear: his teeth and a little gum, pressed close behind the mesh (rebuilt each week, as the tear grows)
  const toothMat = dress.own(r.mat(0xffffff, { vertexColors: true }));
  const inside = new THREE.Group(); inside.name = 'boca-dentes'; head.add(inside);
  const hashOf = (k) => { let h = Math.imul((seed | 0) ^ (k * 0x9e3779b1), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  // the upper arch from the middle out (central, lateral, canine, two premolars: crown width and height, m), and how much of each
  // the curve of the jaw turns away from the eye
  const ARCH = [[0.0086, 0.0098], [0.0067, 0.0086], [0.0077, 0.0094], [0.0071, 0.008], [0.0068, 0.0074]], TURN = [1, 0.92, 0.8, 0.66, 0.54];
  const FRONT = 0.0064, THICK = 0.0022;                         // the teeth's faces behind the cloth (the mesh is at MESH), and their depth
  let made = [], teethNow = 0;
  function buildInside(stage) {
    for (const o of made) { inside.remove(o); o.geometry.dispose(); }
    made = []; teethNow = 0;
    const sm = smileOf(lay, stage, seed);
    const [s0, s1] = sm.span;
    const P = [], Cc = [], NR = [];
    // a triangle turned to face away from a point (the inside of the tooth, or behind the gum); its normal its own, or (sheet: +1 out,
    // -1 in) the head's at that place, so a crown's face reads smooth and round at its edges instead of cut into facets
    const outAt = (p) => { const x = (p[0] - hw[0]) * 0.5, l = Math.hypot(x, 0.42, 1); return [x / l, 0.42 / l, 1 / l]; };   // (tilted up a little: the light at night is overhead)
    const tri = (a, b, c, ca, cb, cc, away, sheet = 0) => {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const flip = nx * (a[0] - away[0]) + ny * (a[1] - away[1]) + nz * (a[2] - away[2]) < 0;
      if (flip) { [b, c] = [c, b]; [cb, cc] = [cc, cb]; nx = -nx; ny = -ny; nz = -nz; }
      P.push(...a, ...b, ...c); Cc.push(...ca, ...cb, ...cc);
      const l = Math.hypot(nx, ny, nz) || 1;
      for (const p of [a, b, c]) {
        if (!sheet) { NR.push(nx / l, ny / l, nz / l); continue; }
        const o = outAt(p), k = sheet > 0 ? 1 : -1, q = [o[0] * k + (p[0] - away[0]) * 40, o[1] * k + (p[1] - away[1]) * 40, o[2] * k + (p[2] - away[2]) * 40];
        const m = Math.hypot(...q) || 1; NR.push(q[0] / m, q[1] / m, q[2] / m);
      }
    };
    // the gum: a band over the upper teeth, coming down a little between them, a couple of millimetres of it showing under the torn edge
    const gumY = sm.yc + sm.hu * 0.5;
    const toothS = [];
    // one tooth: a crown with rounded corners (a canine a little pointed), from its root under the gum to its edge; turned a little
    // on itself (dL, dR: how far back each side sits), tilted, maybe chipped
    const tooth = (sc, w, yRoot, h, o) => {
      const dn = o.lower ? 1 : -1, tipDrop = o.kind === 'k' ? 0.0014 : 0.0003;
      const out = [[-0.5, 0], [0.5, 0], [0.5, 0.55], [0.46, 0.86], [0.31, 1], [0, 1 + tipDrop / h], [-0.31, 1], [-0.46, 0.86], [-0.5, 0.55]];
      if (o.chip) for (const p of out) if (p[0] * o.chip > 0.1 && p[1] > 0.7) p[1] = Math.min(p[1], 0.7 + (0.5 - Math.abs(p[0])) * 0.3);
      const pt = (u, v, bk) => {
        const ls = u * w, lv = dn * v * h, c = Math.cos(o.tilt), sn = Math.sin(o.tilt);
        const x = sc + ls * c - lv * sn, y = yRoot + ls * sn + lv * c;
        const df = FRONT + o.push + (u + 0.5) * o.dR + (0.5 - u) * o.dL;
        return at(x, y, bk ? df + THICK : df);
      };
      const c0 = pt(0, 0.5, false), mid = pt(0, 0.5, true), centre = [(c0[0] + mid[0]) / 2, (c0[1] + mid[1]) / 2, (c0[2] + mid[2]) / 2];
      // (the edge a little brighter than the neck: what is lit at night is the biting edge)
      const colAt = (v, bk) => { const k = (bk ? 0.6 : 1) * (0.74 + 0.26 * Math.min(1, v * 1.5)); return o.col.map((x) => x * k); };
      const F = out.map(([u, v]) => pt(u, v, false)), B = out.map(([u, v]) => pt(u, v, true)), n = out.length;
      const fc = pt(0, 0.55, false), bc = pt(0, 0.55, true);
      for (let q = 0; q < n; q++) {
        const a = q, b = (q + 1) % n;
        tri(fc, F[a], F[b], colAt(0.6, false), colAt(out[a][1], false), colAt(out[b][1], false), centre, 1);
        tri(bc, B[b], B[a], colAt(0.6, true), colAt(out[b][1], true), colAt(out[a][1], true), centre, -1);
        tri(F[a], B[a], B[b], colAt(out[a][1], false), colAt(out[a][1], true), colAt(out[b][1], true), centre);
        tri(F[a], B[b], F[b], colAt(out[a][1], false), colAt(out[b][1], true), colAt(out[b][1], false), centre);
      }
      teethNow++;
    };
    // a light ivory, lighter than the cloth round the mouth and far lighter than the mesh and the dark (what reads them at night)
    const ivory = (k) => { const tone = 0.9 + 0.12 * hashOf(k * 11 + 5), yel = hashOf(k * 13 + 1); return [244 * tone, (234 - 18 * yel) * tone, (204 - 40 * yel) * tone].map((x) => Math.min(255, x) / 255); };
    // which teeth are gone, by the week (the same ones each week, more later): a lateral in week 3, a premolar in week 4
    const goneL = hashOf(901) < 0.5 ? -1 : 1;
    const gone = (side, n) => (stage >= 3 && side === goneL && n === 1) || (stage >= 4 && side === -goneL && n === 3);
    for (const side of [-1, 1]) {
      let cum = 0;
      for (let n = 0; n < ARCH.length; n++) {
        const id = (side > 0 ? 0 : 10) + n;
        const [w0, h0] = ARCH[n], pw = w0 * TURN[n] * (0.93 + 0.14 * hashOf(id * 3 + 1));
        // crowding: a lateral pushed back and squeezed between its neighbours, a canine standing out and up
        const crowd = n === 1 && hashOf(id * 7 + 2) < 0.6, prom = n === 2 && hashOf(id * 7 + 4) < 0.55;
        const lap = crowd ? 0.0014 : 0.0003 * hashOf(id * 5 + 3);
        const sc = side * (cum + pw / 2 - (n ? lap : -0.0003));
        cum += pw - lap;
        if (Math.abs(sc) - pw / 2 > sm.tw + 0.001 || sc + pw / 2 < s0 - 0.001 || sc - pw / 2 > s1 + 0.001) continue;
        toothS.push([sc, pw]);
        if (gone(side, n)) continue;
        const h = h0 * TURN[n] ** 0.3 * (0.82 + 0.3 * hashOf(id * 9 + 5)) * (prom ? 0.86 : 1);
        const stagger = (hashOf(id * 37 + 8) - 0.5) * 0.0018;      // (the edges do not line up: one sits higher, one lower)
        const col = ivory(id); if (stage >= 3 && hashOf(id * 17 + 9) < 0.14) col.forEach((_, c) => { col[c] *= 0.7; });   // a dead one, grey
        const chip = stage >= 3 && n === 0 && side === -goneL ? (hashOf(id) < 0.5 ? 1 : -1) : stage >= 4 && n === 2 && hashOf(id * 19 + 1) < 0.5 ? side : 0;
        tooth(sc, pw * (0.86 + 0.12 * hashOf(id * 41 + 7)), gumY + sm.lift(sc) + 0.0008 + (prom ? 0.0014 : 0) + stagger, h + 0.0008, {
          kind: n === 2 ? 'k' : 'i', tilt: (hashOf(id * 19 + 4) - 0.5) * (n === 1 ? 0.7 : 0.4), chip,
          push: crowd ? 0.0013 : prom ? -0.0004 : (hashOf(id * 23 + 6) - 0.5) * 0.0008,
          dL: (hashOf(id * 29 + 1) - 0.5) * 0.001, dR: (hashOf(id * 31 + 2) - 0.5) * 0.001, col,
        });
      }
    }
    // a few lower teeth in week 4, short, at the bottom of the tear (one of them gone)
    if (stage >= 4) {
      const yb = sm.yc - sm.hd * 0.78 - 0.0024;
      for (let n = 0; n < 4; n++) {
        if (n === Math.floor(hashOf(77) * 4)) continue;
        const sc = (n - 1.5) * 0.0058 + (hashOf(n * 31 + 2) - 0.5) * 0.0016, w = 0.0052 * (0.9 + 0.2 * hashOf(n * 41 + 3));
        const col = ivory(40 + n).map((x) => x * 0.86);
        tooth(sc, w, yb + sm.lift(sc), 0.0062 * (0.85 + 0.3 * hashOf(n * 43 + 5)), { kind: 'i', lower: true, tilt: (hashOf(n * 53 + 9) - 0.5) * 0.3, chip: 0, push: (hashOf(n * 59) - 0.5) * 0.0008, dL: 0, dR: 0, col });
      }
    }
    // the gum (only if a tooth is there to hang from it), a dark rose, in front of the teeth's necks
    if (toothS.length) {
      const NS = 26, a0 = s0 - 0.004, a1 = s1 + 0.004, gum = [0.4, 0.22, 0.2], gumDark = [0.2, 0.1, 0.09];
      const scallop = (s) => { let d = 1; for (const [c, w] of toothS) d = Math.min(d, Math.abs(s - c) / (w / 2)); return Math.max(0, 1 - d) ** 0.6; };
      const GUM = FRONT - 0.0008;
      for (let a = 0; a < NS; a++) {
        const sa = a0 + ((a1 - a0) * a) / NS, sb = a0 + ((a1 - a0) * (a + 1)) / NS;
        const ya = gumY + sm.lift(sa) - 0.0013 * (1 - scallop(sa)) + 0.0004, yb2 = gumY + sm.lift(sb) - 0.0013 * (1 - scallop(sb)) + 0.0004;
        const A = at(sa, ya, GUM), Bq = at(sb, yb2, GUM), Cq = at(sb, gumY + sm.lift(sb) + 0.0075, GUM), D = at(sa, gumY + sm.lift(sa) + 0.0075, GUM);
        const away = at((sa + sb) / 2, gumY + sm.lift(sa), 0.03);
        tri(A, Bq, Cq, gum, gum, gumDark, away); tri(A, Cq, D, gum, gumDark, gumDark, away);
      }
    }
    if (P.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(NR, 3));
      const m = new THREE.Mesh(g, toothMat); m.name = 'boca-dentes'; m.userData.teeth = teethNow; inside.add(m); made.push(m);
    }
    for (const m of made) m.userData.noShadow = true;
  }

  // ---- what the check measures: the least room between the real head and the foam's inside (on the grid as built, less what a flat
  // triangle cuts off a curve), how many points of his face are under the open rim, and the head's size against his
  let clearance = Infinity, under = 0;
  const rb = [9, -9, 9, -9, 9, -9];
  for (let k = 0; k < P.pts.length / 3; k++) {
    const x = P.pts[k * 3] - C[0], y = P.pts[k * 3 + 1] - C[1], z = P.pts[k * 3 + 2] - C[2], rr = Math.hypot(x, y, z);
    const th = Math.atan2(x, z), ph = Math.acos(y / rr), i = Math.max(0, Math.min(NA, Math.round(((th + Math.PI) / (2 * Math.PI)) * NA)));
    if (P.head[k]) { rb[0] = Math.min(rb[0], x); rb[1] = Math.max(rb[1], x); rb[2] = Math.min(rb[2], y); rb[3] = Math.max(rb[3], y); rb[4] = Math.min(rb[4], z); rb[5] = Math.max(rb[5], z); }
    if (ph > cut[i] - 0.02) { if (P.head[k] && z > 0) under++; continue; }
    clearance = Math.min(clearance, Rmesh(th, ph) - lay.T - rr - 0.0003);
  }
  const ob = [9, -9, 9, -9, 9, -9];
  for (let k = 0; k < nv; k++) { const x = opos[k * 3] - hw[0] - C[0], y = opos[k * 3 + 1] - hw[1] - C[1], z = opos[k * 3 + 2] - hw[2] - C[2]; ob[0] = Math.min(ob[0], x); ob[1] = Math.max(ob[1], x); ob[2] = Math.min(ob[2], y); ob[3] = Math.max(ob[3], y); ob[4] = Math.min(ob[4], z); ob[5] = Math.max(ob[5], z); }
  // the eye holes against his eyes (how far the middle of each hole is from the middle of the eye, seen from the front)
  const eyeOff = Math.max(...[1, -1].map((sd) => (P.eyes[sd][2] ? Math.hypot(P.eyes[sd][0] - sd * lay.eyeX, P.eyes[sd][1] - lay.eyeY) : 1)));
  const sizeRatio = { w: (ob[1] - ob[0]) / (rb[1] - rb[0]), h: (ob[3] - ob[2]) / (rb[3] - rb[2]), d: (ob[5] - ob[4]) / (rb[5] - rb[4]) };
  const sizeM = { head: [rb[1] - rb[0], rb[3] - rb[2], rb[5] - rb[4]], foam: [ob[1] - ob[0], ob[3] - ob[2], ob[5] - ob[4]] };
  // the teeth behind the mesh: from each corner of a tooth (and of the gum) straight out to the front, how far the mesh of the mouth is
  const behindMesh = () => {
    const tm = made.find((m) => m.name === 'boca-dentes'); if (!tm) return null;
    const gp = netMouth.geometry.attributes.position, gi = netMouth.geometry.index.array, tp = tm.geometry.attributes.position, hp = hollow.geometry.attributes.position, hi = hollow.geometry.index.array;
    const hit = (pos, idx, x, y) => {
      for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t], b = idx[t + 1], c = idx[t + 2];
        const ax = pos.getX(a), ay = pos.getY(a), bx = pos.getX(b), by = pos.getY(b), cx = pos.getX(c), cy = pos.getY(c);
        const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(det) < 1e-14) continue;
        const l1 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / det, l2 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / det, l3 = 1 - l1 - l2;
        if (l1 >= -1e-6 && l2 >= -1e-6 && l3 >= -1e-6) return l1 * pos.getZ(a) + l2 * pos.getZ(b) + l3 * pos.getZ(c);
      }
      return null;
    };
    let front = Infinity, rear = Infinity, miss = 0;
    for (let v = 0; v < tp.count; v++) {
      const x = tp.getX(v), y = tp.getY(v), z = tp.getZ(v), zm = hit(gp, gi, x, y), zh = hit(hp, hi, x, y);
      if (zm == null || zh == null) { miss++; continue; }
      front = Math.min(front, zm - z); rear = Math.min(rear, z - zh);
    }
    return { mesh: front, dark: rear, miss };
  };

  let stage = 0;
  function setStage(n) {
    const s = Math.max(1, Math.min(4, Math.round(n)));
    if (s === stage) return s;
    stage = s;
    const sheet = replica ? replicaSheet(size, seed, lay) : painted(seed, size, s, lay);
    texF.image = sheet.front; texN.image = sheet.back; texF.needsUpdate = true; texN.needsUpdate = true;
    if (!replica && s < 4) prepaintSol(info, { seed, size, stages: [s + 1] });
    if (!replica) buildInside(s);                               // (the replica is empty: nobody's teeth behind its mesh)
    buildRays(s);
    return s;
  }
  for (const o of [mesh, back, netMouth, ...netEyes, hollow]) o.userData.noShadow = true;
  head.traverse((o) => { if (o.isMesh && (o.parent === head || o.parent === inside)) o.userData.noShadow = true; });
  const self = {
    setStage, cap: null, layout: lay,
    mask: { mesh, back, texture: texF, get canvas() { return texF.image; }, net: { meshes: [netMouth, ...netEyes], texture: texN, get canvas() { return texN.image; } } },
    /** This week's mouth: the tear's width (m) and how many teeth show through it. */
    get mouth() { const sm = smileOf(lay, stage, seed); return { width: sm.span[1] - sm.span[0], teeth: teethNow }; },
    /** The least room between the real head and the foam's inside (m), and the points of his face left under the open rim. */
    get clearance() { return clearance; },
    /** Points of his head in the open bottom (the underside of the jaw over the neck: seen only from under the rim). */
    get under() { return under; },
    /** How far the eye holes are from the middle of his eyes, seen from the front (m). */
    eyeOff,
    /** The foam head against his own, each way (width, height, depth), and the sizes (m). */
    size: { ...sizeRatio, m: sizeM },
    /** The whole head with its rays seen from the front this week: width and height (m), and how many rays are on it. */
    get overall() {
      if (!rayBox) return null;
      const x0 = Math.min(rayBox[0], C[0] + ob[0]), x1 = Math.max(rayBox[1], C[0] + ob[1]), y0 = Math.min(rayBox[2], C[1] + ob[2]), y1 = Math.max(rayBox[3], C[1] + ob[3]);
      return { w: x1 - x0, h: y1 - y0, rays: RAYS - (replica ? 0 : stage >= 4 ? 2 : stage >= 3 ? 1 : 0) };
    },
    /** The teeth behind the mesh: the least gap to the mesh in front (m), to the dark behind, and corners with no mesh in front of them. */
    get teethBehind() { return behindMesh(); },
    /** The worn things this week: the cloth's tears to the foam, the tapes, the eyes' mesh torn [right, left]. */
    get wear() { return { ...wearOf(seed, stage), eyes: [stage >= 4, stage >= 3] }; },
    get stage() { return stage; },
  };
  return self;
}
