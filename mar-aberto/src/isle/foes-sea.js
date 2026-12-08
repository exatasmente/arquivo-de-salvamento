// The foes of the sea, each a silhouette one knows at once and a way of moving that sells it:
//   tubarão  — the fin cutting the water with a white furrow; the tell: it sinks and turns square to you; the lunge out
//              of the water with the jaws open, and the fall back in a burst of spray.
//   raia     — a dark diamond gliding under the surface, the wings rippling; the tell: the tail curls up out of the
//              water over its back; the blow: the tail whips forward.
//   água-viva — a drifting bloom of bells, pulsing, trailing threads, glowing at night; the tell: the bells clench and
//              brighten and the threads rise to the surface; the blow: the threads lash out.
//   serpente — arcs through the waves (the humps of one long body), the head riding ahead; the tell: it rears high and
//              draws back in an S; the blow: it strikes down.
//   lula     — a vast pale shape under the water with an eye; the tell: the arms come up out of the sea round the hull;
//              the blow: they close on it.
//   leviatã  — something one mostly sees parts of: a back rolling up like a reef, a blow of spray, a ridge of plates, a
//              wake; the tell: the tail rises out of the sea; the blow: it comes down.
// Each `make…(kit, C)` → { group, update(S, t, dt), info } where S is the foe's drawn state (foes.js) and `info` is
// { body, weak, top, r, seen, spheres: [[x, y, z, r] …] } after update (world points, for aiming, the outline and a pick).
import { createTube, createChain, frameMatrix, painted, M, clamp, ease, seg, ang, rnd } from './foes-rig.js';

const TAU = Math.PI * 2;
const fwdOf = (h) => [-Math.sin(h), 0, -Math.cos(h)];
const rightOf = (h) => [Math.cos(h), 0, -Math.sin(h)];
/** Where a strike is: 'tell' | 'blow' | 'recover' | null, and how far through it (0..1). */
export function strikePhase(S, K) {
  if (S.strikeT == null) return { ph: null, u: 0 };
  const s = S.strikeT;
  if (s < K.tell) return { ph: 'tell', u: s / K.tell };
  if (s < K.tell + K.blow) return { ph: 'blow', u: (s - K.tell) / K.blow };
  if (s < K.tell + K.blow + K.recover) return { ph: 'recover', u: (s - K.tell - K.blow) / K.recover };
  return { ph: null, u: 0 };
}
function info() { return { body: [0, 0, 0], weak: [0, 0, 0], top: [0, 0, 0], r: 1, seen: false, spheres: [] }; }
const set3 = (o, x, y, z) => { o[0] = x; o[1] = y; o[2] = z; return o; };

// ---- the shark ---------------------------------------------------------------------------------------------------------

export function makeShark(kit, C, K) {
  const T = kit.T, L = K.size, R = 0.42;
  const group = new T.Group(); group.name = 'foe-tubarao';
  const tube = createTube(kit, {
    rings: 14, seg: 9, name: 'shark-body',
    profile: (s) => { const b = Math.pow(Math.sin(Math.PI * clamp(s * 0.9 + 0.08, 0, 1)), 0.7) * (1 - 0.6 * s); return [R * b * 1.0, R * b * 1.12]; },
    paint: (s, a) => (Math.sin(a) < -0.25 ? ['#d8dcd4', '#eef2f0'] : s < 0.04 ? ['#4a5866', '#5a6e80'] : ['#5a6a78', '#6a8296']),
  });
  group.add(tube.mesh);
  // the dorsal fin (it is what one sees first), the tail, the pectorals: thin wedges made solid enough to take the ink
  const dorsalG = painted(kit, [[new T.CylinderGeometry(0.02, 0.2, 0.75, 3, 1).applyMatrix4(M(T, 0, 0.38, 0, 0, 0, 0, 1, 1, 2.2)).applyMatrix4(M(T, 0, 0, 0, -0.35)), '#4e5e6c', '#5e7488']]);
  const dorsal = new T.Mesh(dorsalG, kit.dual({ flat: true })); kit.outline(dorsal); group.add(dorsal);
  const tailG = painted(kit, [
    [new T.CylinderGeometry(0.02, 0.12, 0.9, 3).applyMatrix4(M(T, 0, 0.42, 0.18, -0.65, 0, 0, 1, 1, 2)), '#4e5e6c', '#5e7488'],
    [new T.CylinderGeometry(0.02, 0.1, 0.6, 3).applyMatrix4(M(T, 0, -0.28, 0.12, 0.7 + Math.PI, 0, 0, 1, 1, 2)), '#4e5e6c', '#5e7488'],
  ]);
  const tail = new T.Mesh(tailG, kit.dual({ flat: true })); kit.outline(tail); group.add(tail);
  const pecG = painted(kit, [[new T.CylinderGeometry(0.02, 0.12, 0.7, 3).applyMatrix4(M(T, 0.4, -0.05, 0.1, 0, 0, -1.25, 1, 1, 1.8)), '#5a6a78', '#6a8296'], [new T.CylinderGeometry(0.02, 0.12, 0.7, 3).applyMatrix4(M(T, -0.4, -0.05, 0.1, 0, 0, 1.25, 1, 1, 1.8)), '#5a6a78', '#6a8296']]);
  const pec = new T.Mesh(pecG, kit.dual({ flat: true })); kit.outline(pec); group.add(pec);
  // the head's eyes and the jaw that opens (with its teeth)
  const eyeG = painted(kit, [[new T.SphereGeometry(0.05, 6, 4), '#101018', '#101018', M(T, 0.22, 0.08, -0.05)], [new T.SphereGeometry(0.05, 6, 4), '#101018', '#101018', M(T, -0.22, 0.08, -0.05)]]);
  const eyes = new T.Mesh(eyeG, kit.dual()); group.add(eyes);
  const jawParts = [[new T.BoxGeometry(0.42, 0.1, 0.55).translate(0, 0, -0.27), '#c8ccc4', '#e4e8e4']];
  for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 2.2, x = Math.sin(a) * 0.18, z = -0.5 + Math.abs(Math.sin(a)) * 0.25; jawParts.push([new T.ConeGeometry(0.03, 0.09, 4), '#ffffff', '#ffffff', M(T, x, 0.08, z)]); }
  const jaw = new T.Mesh(painted(kit, jawParts), kit.dual({ flat: true })); kit.outline(jaw); group.add(jaw);
  const mouthG = painted(kit, [[new T.BoxGeometry(0.36, 0.05, 0.4).translate(0, 0, -0.2), '#6a2230', '#8a2a3a']]);
  const mouth = new T.Mesh(mouthG, kit.dual()); group.add(mouth);
  const chain = createChain(10, L / 9);
  const ups = Array.from({ length: 10 }, () => [0, 1, 0]);
  const I = info();
  const m4 = new T.Matrix4(), mJ = new T.Matrix4(), mx = new T.Matrix4();
  let phase = Math.random() * TAU, lift = 0, roll = 0, open = 0, lunge = 0, depth = 0.4, foamAt = 0;
  function update(S, t, dt) {
    const sp = strikePhase(S, K), f = fwdOf(S.h), r = rightOf(S.h);
    const speed = S.u ?? 0;
    phase += dt * (2.5 + speed * 1.4 + (S.act === 'chase' ? 2 : 0) + (S.act === 'hurt' ? 9 : 0));
    // how deep the back rides: the fin out while it cruises, lower in the tell, out of the sea in the lunge
    let want = S.act === 'flee' ? 2.2 : S.act === 'idle' ? 0.55 : S.act === 'dying' ? -0.1 : 0.42, wantLift = 0, wantOpen = 0, wantLunge = 0;
    if (sp.ph === 'tell') { want = 0.85; wantOpen = 0.15 * sp.u; }
    else if (sp.ph === 'blow') { wantLift = Math.sin(Math.PI * Math.min(1, sp.u * 1.1)) * 1.9; wantOpen = 1; wantLunge = sp.u * 2.5; }
    else if (sp.ph === 'recover') { wantLift = Math.max(0, 1 - sp.u * 3) * 0.8; wantOpen = Math.max(0, 1 - sp.u * 2); wantLunge = 2.5 * (1 - ease(sp.u)); }
    if (S.act === 'notice') want = 0.5 + 0.15 * Math.sin(t * 3);
    depth += (want - depth) * Math.min(1, dt * 2.2);
    lift += (wantLift - lift) * Math.min(1, dt * (sp.ph === 'blow' ? 18 : 6));
    open += (wantOpen - open) * Math.min(1, dt * 10);
    lunge += (wantLunge - lunge) * Math.min(1, dt * 8);
    const dying = S.act === 'dying' || S.act === 'dead';
    roll += ((dying ? Math.PI : S.act === 'hurt' ? 0.6 * Math.sin(t * 20) : 0) - roll) * Math.min(1, dt * 1.5);
    const hx = S.x + f[0] * (L * 0.45 + lunge), hz = S.z + f[2] * (L * 0.45 + lunge);
    const sea = C.surface(hx, hz);
    const sink = dying ? S.dieU * 4 : 0;
    const hy = sea - depth + lift - sink;
    const back = [-f[0], 0, -f[2]];
    const pts = chain.move([hx, hy, hz], back);
    // the swim: a wave that grows toward the tail; the body rises with the lunge from the head
    for (let i = 1; i < pts.length; i++) {
      const k = i / (pts.length - 1), w = Math.sin(phase - i * 0.7) * 0.28 * k * k * (S.act === 'hurt' ? 2 : 1);
      pts[i][0] += r[0] * w; pts[i][2] += r[2] * w;
      const s2 = C.surface(pts[i][0], pts[i][2]);
      pts[i][1] = Math.min(pts[i][1], s2 - depth * 0.9 + lift * (1 - k) * 0.9 - sink - 0.05 * k);
    }
    for (let i = 0; i < ups.length; i++) { const a = roll * (0.6 + 0.4 * i / ups.length); ups[i][0] = r[0] * Math.sin(a); ups[i][1] = Math.cos(a); ups[i][2] = r[2] * Math.sin(a); }
    tube.update(pts, ups);
    const F = tube.frames;
    frameMatrix(T, F[5], m4); dorsal.matrixAutoUpdate = false; dorsal.matrix.copy(m4).multiply(mx.makeTranslation(0, R * 0.9, 0)); dorsal.matrixWorldNeedsUpdate = true;
    tail.matrixAutoUpdate = false; frameMatrix(T, F[13], tail.matrix); tail.matrix.multiply(mx.makeRotationY(Math.sin(phase) * 0.25)); tail.matrixWorldNeedsUpdate = true;
    pec.matrixAutoUpdate = false; frameMatrix(T, F[4], pec.matrix); pec.matrixWorldNeedsUpdate = true;
    eyes.matrixAutoUpdate = false; frameMatrix(T, F[1], eyes.matrix); eyes.matrixWorldNeedsUpdate = true;
    frameMatrix(T, F[1], mJ);
    jaw.matrixAutoUpdate = false; jaw.matrix.copy(mJ).multiply(mx.makeTranslation(0, -0.2, 0.25)).multiply(m4.makeRotationX(-0.75 * open)); jaw.matrixWorldNeedsUpdate = true;
    mouth.matrixAutoUpdate = false; mouth.matrix.copy(mJ).multiply(mx.makeTranslation(0, -0.12, 0.2)).multiply(m4.makeRotationX(-0.3 * open)); mouth.matrixWorldNeedsUpdate = true;
    mouth.visible = open > 0.1;
    // the fin's furrow: foam peeled off where the fin cuts the surface, spray at speed
    const finTop = F[5].p[1] + R * 0.9 + 0.7;
    if (finTop > sea && !dying && speed > 0.4 && t > foamAt) {
      foamAt = t + 0.07;
      C.fx.puff('foam', F[5].p[0], sea, F[5].p[2], { size: 0.5 + speed * 0.12, life: 1.6 });
      if (speed > 3) C.fx.puff('spray', F[4].p[0], sea + 0.2, F[4].p[2], { vx: r[0] * 1.5, vy: 1.5, vz: r[2] * 1.5, size: 0.25 });
    }
    if (sp.ph === 'blow' && !S.burst) { S.burst = true; C.fx.splash(hx, sea, hz, 1.1); }
    if (sp.ph === 'recover' && S.burst && !S.burst2 && sp.u > 0.2) { S.burst2 = true; C.fx.splash(hx, sea, hz, 1.3); }
    if (sp.ph === null) { S.burst = false; S.burst2 = false; }
    // the shade under the water
    for (let i = 0; i < pts.length; i += 2) C.shades.put(pts[i][0], pts[i][2], R * 1.6, L / 7, S.h, clamp(0.55 - (sea - pts[i][1]) * 0.12, 0.05, 0.5) * S.fade);
    set3(I.body, F[6].p[0], F[6].p[1], F[6].p[2]); set3(I.weak, F[2].p[0], F[2].p[1] + 0.1, F[2].p[2]); set3(I.top, F[5].p[0], Math.max(sea, F[5].p[1]) + 1.2, F[5].p[2]);
    I.r = L / 2; I.seen = finTop > sea || lift > 0.3;
    I.spheres.length = 0; for (const i of [1, 4, 7, 10, 13]) I.spheres.push([F[i].p[0], F[i].p[1], F[i].p[2], R * 1.4]);
  }
  return { group, update, info: I, dispose() { tube.dispose(); } };
}

// ---- the ray -------------------------------------------------------------------------------------------------------------

export function makeRay(kit, C, K) {
  const T = kit.T, W = K.size;
  const group = new T.Group(); group.name = 'foe-raia';
  // a diamond of 11 × 9 points: x across the wings, z along; the wings ripple, the middle stays
  const NX = 11, NZ = 9, rest = [];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const u = (i / (NX - 1)) * 2 - 1, v = j / (NZ - 1);   // u -1..1 across, v 0 nose .. 1 back
    const half = W / 2 * Math.pow(Math.sin(Math.PI * clamp(v * 0.95 + 0.02, 0, 1)), 0.9) * (1 - 0.35 * v);
    rest.push([u * half, 0, -W * 0.45 + v * W * 0.8, u]);
  }
  const top = new Float32Array(NX * NZ * 3 * 2), idx = [];
  const N = NX * NZ;
  for (let j = 0; j + 1 < NZ; j++) for (let i = 0; i + 1 < NX; i++) {
    const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
    idx.push(a, c, b, b, c, d);            // the back (up)
    idx.push(N + a, N + b, N + c, N + b, N + d, N + c);   // the belly (down)
  }
  // the rim joins the back and the belly
  const rim = [];
  for (let i = 0; i + 1 < NX; i++) rim.push([i, i + 1]);
  for (let j = 0; j + 1 < NZ; j++) rim.push([j * NX + NX - 1, (j + 1) * NX + NX - 1]);
  for (let i = NX - 1; i > 0; i--) rim.push([(NZ - 1) * NX + i, (NZ - 1) * NX + i - 1]);
  for (let j = NZ - 1; j > 0; j--) rim.push([j * NX, (j - 1) * NX]);
  for (const [a, b] of rim) idx.push(a, b, N + a, b, N + b, N + a);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(top, 3).setUsage(T.DynamicDrawUsage));
  const ca = new Float32Array(N * 2 * 3), cb = new Float32Array(N * 2 * 3), c = new T.Color();
  for (let k = 0; k < N * 2; k++) {
    const p = rest[k % N], under = k >= N, spot = !under && Math.sin(p[0] * 5.1) * Math.sin(p[2] * 4.3) > 0.55;
    c.set(under ? '#e8e2d4' : spot ? '#3e3a44' : '#6a5e58'); ca.set([c.r, c.g, c.b], k * 3);
    c.set(under ? '#f4f0e6' : spot ? '#4e4a5c' : '#7e7068'); cb.set([c.r, c.g, c.b], k * 3);
  }
  geo.setAttribute('colA', new T.BufferAttribute(ca, 3)); geo.setAttribute('colB', new T.BufferAttribute(cb, 3));
  geo.setIndex(idx);
  geo.boundingSphere = new T.Sphere(new T.Vector3(), 1e6);
  const body = new T.Mesh(geo, kit.dual()); body.frustumCulled = false; body.castShadow = true; body.name = 'ray-body';
  group.add(body);
  const tailTube = createTube(kit, { rings: 9, seg: 5, name: 'ray-tail', profile: (s) => [0.09 * (1 - 0.8 * s), 0.07 * (1 - 0.8 * s)], paint: () => ['#5a4e4a', '#6e6058'] });
  group.add(tailTube.mesh);
  const sting = new T.Mesh(painted(kit, [[new T.ConeGeometry(0.06, 0.45, 4).rotateX(-Math.PI / 2), '#d8d0b8', '#efe6cc']]), kit.dual({ flat: true }));
  kit.outline(sting); group.add(sting);
  const eyes = new T.Mesh(painted(kit, [[new T.SphereGeometry(0.06, 6, 4), '#1a1418', '#1a1418', M(T, 0.25, 0.1, -W * 0.25)], [new T.SphereGeometry(0.06, 6, 4), '#1a1418', '#1a1418', M(T, -0.25, 0.1, -W * 0.25)]]), kit.dual());
  group.add(eyes);
  const I = info();
  const tailPts = Array.from({ length: 6 }, () => [0, 0, 0]);
  let phase = Math.random() * TAU, depth = 1.5, curl = 0, whip = 0, flip = 0, foamAt = 0;
  const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(0, 0, 0, 'YXZ'), v = new T.Vector3(), one = new T.Vector3(1, 1, 1), pv = new T.Vector3();
  function update(S, t, dt) {
    const sp = strikePhase(S, K), speed = S.u ?? 0, dying = S.act === 'dying' || S.act === 'dead';
    phase += dt * (1.6 + speed * 0.5 + (sp.ph ? 1.5 : 0));
    let want = S.act === 'flee' ? 3 : S.act === 'idle' || S.act === 'roam' ? 1.5 : S.act === 'notice' ? 0.8 : 0.6;
    let wantCurl = 0, wantWhip = 0;
    if (sp.ph === 'tell') { want = 0.35; wantCurl = ease(sp.u); }
    else if (sp.ph === 'blow') { want = 0.3; wantCurl = 1 - sp.u; wantWhip = Math.sin(Math.PI * sp.u); }
    else if (sp.ph === 'recover') { want = 0.5 + sp.u; wantCurl = 0; }
    depth += (want - depth) * Math.min(1, dt * 1.6);
    curl += (wantCurl - curl) * Math.min(1, dt * 8); whip += (wantWhip - whip) * Math.min(1, dt * 16);
    flip += ((dying ? Math.PI : 0) - flip) * Math.min(1, dt * 1.2);
    const sea = C.surface(S.x, S.z), sink = dying ? S.dieU * 3 : 0;
    const y = sea - depth - sink;
    e.set(Math.sin(phase * 0.5) * 0.05 + (S.act === 'notice' ? -0.12 : 0), S.h, Math.sin(phase * 0.37) * 0.06 + flip);
    q.setFromEuler(e); v.set(S.x, y, S.z);
    body.matrixAutoUpdate = false; body.matrix.compose(v, q, one); body.matrixWorldNeedsUpdate = true;
    eyes.matrixAutoUpdate = false; eyes.matrix.copy(body.matrix); eyes.matrixWorldNeedsUpdate = true;
    // the wings: a wave from the nose to the tip, bigger outward; flapping harder when it is roused
    const amp = 0.25 + 0.2 * Math.min(1, speed / 3) + (S.act === 'hurt' ? 0.4 : 0);
    let wingTop = -99;
    for (let k = 0; k < N; k++) {
      const [x, , z, u] = rest[k], a = Math.abs(u), w = amp * Math.pow(a, 1.4) * Math.sin(phase * 2.2 - z * 0.9 - a * 1.2);
      const bump = 0.12 * (1 - a) * Math.sin(Math.PI * clamp((z + W * 0.45) / (W * 0.8), 0, 1));
      top[k * 3] = x; top[k * 3 + 1] = w + bump; top[k * 3 + 2] = z;
      top[(N + k) * 3] = x; top[(N + k) * 3 + 1] = w - bump * 0.6; top[(N + k) * 3 + 2] = z;
      if (a > 0.9) wingTop = Math.max(wingTop, y + w);
    }
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
    // the tail: from the back of the body, trailing, or curled up over the back out of the water (the tell)
    const f = fwdOf(S.h), bx = S.x - f[0] * W * 0.35, bz = S.z - f[2] * W * 0.35;
    for (let i = 0; i < tailPts.length; i++) {
      const k = i / (tailPts.length - 1), a = curl * k * 2.4 - whip * k * 3.4;   // the arc up and over, then the whip forward
      const along = Math.cos(a) * k * 2.4, up = Math.sin(a) * k * 2.4 * (1 + curl * 0.3);
      tailPts[i][0] = bx - f[0] * along + Math.sin(phase * 1.3 - k * 3) * 0.12 * k; tailPts[i][1] = y + up * (dying ? 0 : 1) + 0.05; tailPts[i][2] = bz - f[2] * along;
    }
    tailTube.update(tailPts);
    const TF = tailTube.frames[tailTube.rings - 1];
    sting.matrixAutoUpdate = false; frameMatrix(T, TF, sting.matrix); sting.matrix.multiply(m4.makeTranslation(0, 0, 0.12)); sting.matrixWorldNeedsUpdate = true;
    const tailTop = tailPts[tailPts.length - 1][1];
    if ((wingTop > sea - 0.05 || tailTop > sea) && t > foamAt && !dying) { foamAt = t + 0.12; pv.set(S.x + Math.cos(S.h) * W * 0.45 * (Math.random() < 0.5 ? 1 : -1), 0, S.z - Math.sin(S.h) * W * 0.45); C.fx.puff('foam', pv.x, sea, pv.z, { size: 0.6, life: 1.2 }); }
    if (sp.ph === 'blow' && !S.burst) { S.burst = true; const p = tailPts[tailPts.length - 1]; C.fx.splash(p[0], sea, p[2], 0.7); }
    if (sp.ph === null) S.burst = false;
    C.shades.put(S.x, S.z, W * 0.5, W * 0.42, S.h, clamp(0.6 - depth * 0.12, 0.08, 0.55) * S.fade);
    set3(I.body, S.x, y, S.z); set3(I.weak, S.x - f[0] * W * 0.15, y + 0.15, S.z - f[2] * W * 0.15); set3(I.top, S.x, Math.max(sea, y) + 1.2, S.z);
    I.r = W / 2; I.seen = wingTop > sea - 0.3 || tailTop > sea || depth < 0.9;
    I.spheres.length = 0; I.spheres.push([S.x, y, S.z, W * 0.45]);
  }
  return { group, update, info: I, dispose() { geo.dispose(); tailTube.dispose(); } };
}

// ---- the jellyfish bloom ---------------------------------------------------------------------------------------------------

export function makeJelly(kit, C, K) {
  const T = kit.T;
  const group = new T.Group(); group.name = 'foe-aguaviva';
  const bellMat = kit.make({ color: '#e6a6e0', emissive: '#c070ff', glow: 0.25, opacity: 0.72, side: T.DoubleSide });
  bellMat.depthWrite = false;
  const coreMat = kit.make({ color: '#ff9ad8', emissive: '#ff70c0', glow: 0.5 });
  const bellG = new T.SphereGeometry(1, 14, 8, 0, TAU, 0, Math.PI * 0.55);
  const coreG = new T.SphereGeometry(0.45, 8, 6);
  // the bloom: one great bell and six small ones drifting round it
  const R0 = rnd(0.37), bells = [];
  for (let i = 0; i < 7; i++) {
    const big = i === 0, s = big ? 1.25 : 0.35 + R0() * 0.25, a = (i / 6) * TAU + R0(), d = big ? 0 : 2.4 + R0() * 2.2;
    const b = new T.Mesh(bellG, bellMat); b.renderOrder = 4; const c = new T.Mesh(coreG, coreMat);
    group.add(b, c);
    bells.push({ b, c, s, a, d, ph: R0() * TAU, off: [Math.cos(a) * d, Math.sin(a) * d] });
  }
  // the threads: a line strip per thread, from each bell's rim, waving
  const NT = 8 * 1 + 6 * 3, NS = 7;
  const lp = new Float32Array(NT * (NS - 1) * 2 * 3);
  const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.BufferAttribute(lp, 3).setUsage(T.DynamicDrawUsage));
  lg.boundingSphere = new T.Sphere(new T.Vector3(), 1e6);
  const lm = new T.LineBasicMaterial({ color: '#ffc4ee', transparent: true, opacity: 0.85 });
  const lines = new T.LineSegments(lg, lm); lines.frustumCulled = false; group.add(lines);
  const I = info();
  let pulse = 0, clench = 0, lash = 0, glow = 0;
  const one = new T.Vector3();
  function update(S, t, dt) {
    const sp = strikePhase(S, K), dying = S.act === 'dying' || S.act === 'dead';
    let wantC = 0, wantL = 0;
    if (sp.ph === 'tell') { wantC = ease(sp.u); }
    else if (sp.ph === 'blow') { wantC = 1 - sp.u; wantL = Math.sin(Math.PI * sp.u); }
    clench += (wantC - clench) * Math.min(1, dt * 6); lash += (wantL - lash) * Math.min(1, dt * 12);
    pulse += dt * (1.3 + clench * 4 + (S.act === 'chase' ? 0.8 : 0));
    const night = C.night?.() ?? 0;
    glow += ((0.2 + 0.9 * night + clench * 1.2 + (S.act === 'hurt' ? 1 : 0)) - glow) * Math.min(1, dt * 4);
    bellMat.emissiveIntensity = glow * 0.6; coreMat.emissiveIntensity = 0.3 + glow;
    bellMat.opacity = 0.72 * S.fade;
    const f = fwdOf(S.h), tgt = S.target;
    let n = 0;
    for (const B of bells) {
      const p = Math.sin(pulse * (B.s > 1 ? 1 : 1.4) + B.ph), sq = 1 + 0.12 * p - 0.25 * clench;
      const drift = 0.4 * Math.sin(t * 0.2 + B.ph);
      const x = S.x + B.off[0] + drift, z = S.z + B.off[1] + 0.4 * Math.cos(t * 0.17 + B.ph);
      const sea = C.surface(x, z), y = sea - (B.s > 1 ? 0.75 : 0.3) - (dying ? S.dieU * 3 : 0) + 0.1 * p;
      const flat = dying ? 1 - 0.6 * S.dieU : 1;
      B.b.position.set(x, y, z); B.b.scale.set(B.s * sq * (2 - flat), B.s * (2 - sq) * 0.9 * flat, B.s * sq * (2 - flat));
      B.c.position.set(x, y + 0.15 * B.s, z); B.c.scale.setScalar(B.s * 0.9);
      // its threads hang from the rim, wave, rise to the surface when it clenches, lash toward the target in the blow
      const nT = B.s > 1 ? 8 : 3;
      for (let k = 0; k < nT; k++) {
        const a = (k / nT) * TAU + B.ph;
        let px = x + Math.cos(a) * B.s * 0.8, py = y - 0.05, pz = z + Math.sin(a) * B.s * 0.8;
        for (let j = 1; j < NS; j++) {
          const u = j / (NS - 1), lenT = B.s * 3.2 * (1 + lash * 0.8);
          let dx = Math.cos(a) * 0.15 * u + Math.sin(t * 1.7 + j * 0.8 + k) * 0.18 * u, dy = -lenT / (NS - 1), dz = Math.sin(a) * 0.15 * u + Math.cos(t * 1.5 + j * 0.7 + k) * 0.18 * u;
          dy *= 1 - clench * 0.85;
          dx += Math.cos(a) * clench * 0.5 * u; dz += Math.sin(a) * clench * 0.5 * u;
          if (lash > 0.01 && tgt) { const tx = tgt[0] - x, tz = tgt[2] - z, tl = Math.hypot(tx, tz) || 1; dx += (tx / tl) * lash * 1.1; dz += (tz / tl) * lash * 1.1; dy += lash * 0.4; }
          const qx = px + dx, qy = Math.min(py + dy, sea + 0.02), qz = pz + dz;
          lp.set([px, py, pz, qx, qy, qz], n * 6); n++;
          px = qx; py = qy; pz = qz;
        }
      }
      C.shades.put(x, z, B.s * 1.3, B.s * 1.3, 0, 0.18 * S.fade);
    }
    for (let i = n; i < NT * (NS - 1); i++) lp.fill(0, i * 6, i * 6 + 6);
    lg.attributes.position.needsUpdate = true;
    lm.opacity = 0.85 * S.fade;
    lm.color.setRGB(1, 0.75 + 0.2 * glow, 0.93);
    const sea = C.surface(S.x, S.z);
    if (sp.ph === 'blow' && !S.burst) { S.burst = true; C.fx.splash(tgt ? (tgt[0] + S.x) / 2 : S.x, sea, tgt ? (tgt[2] + S.z) / 2 : S.z, 0.5); }
    if (sp.ph === null) S.burst = false;
    const b0 = bells[0].b.position;
    set3(I.body, b0.x, b0.y, b0.z); set3(I.weak, b0.x, b0.y + 0.4, b0.z); set3(I.top, b0.x, sea + 1.4, b0.z);
    I.r = 4; I.seen = true;
    I.spheres.length = 0; for (const B of bells) I.spheres.push([B.b.position.x, B.b.position.y, B.b.position.z, B.s * 1.1]);
  }
  return { group, update, info: I, dispose() { bellG.dispose(); coreG.dispose(); lg.dispose(); lm.dispose(); bellMat.dispose(); coreMat.dispose(); } };
}

// ---- the sea serpent ----------------------------------------------------------------------------------------------------------

export function makeSerpent(kit, C, K) {
  const T = kit.T, L = K.size, R = 0.48, N = 16;
  const group = new T.Group(); group.name = 'foe-serpente';
  const tube = createTube(kit, {
    rings: 30, seg: 9, name: 'serpent-body',
    profile: (s) => { const b = s < 0.05 ? 0.75 + s * 5 : 1 - 0.85 * Math.pow((s - 0.05) / 0.95, 1.6); return [R * b, R * b * 1.05]; },
    paint: (s, a) => { const belly = Math.sin(a) < -0.3, band = Math.sin(s * 70) > 0.6; return belly ? ['#d8c890', '#ecdca0'] : band ? ['#1e5a5a', '#24707a'] : ['#2e7a6a', '#38988a']; },
  });
  group.add(tube.mesh);
  // the head: a long wedge with brow ridges, a fan of frills, the eyes (they glow a little), a jaw
  const headG = painted(kit, [
    [new T.BoxGeometry(0.7, 0.42, 1.25).translate(0, 0, -0.5), '#2e7a6a', '#38988a'],
    [new T.BoxGeometry(0.5, 0.2, 0.5).translate(0, 0.08, -1.25), '#2e7a6a', '#38988a'],
    [new T.ConeGeometry(0.1, 0.7, 4).rotateX(Math.PI / 2 - 0.5).translate(0.24, 0.38, 0.15), '#e8d8a0', '#f4e8b8'],
    [new T.ConeGeometry(0.1, 0.7, 4).rotateX(Math.PI / 2 - 0.5).translate(-0.24, 0.38, 0.15), '#e8d8a0', '#f4e8b8'],
  ]);
  const head = new T.Mesh(headG, kit.dual({ flat: true })); kit.outline(head); group.add(head);
  const frillG = painted(kit, [[new T.CylinderGeometry(1.0, 1.0, 0.04, 10, 1, false, -1.3, 2.6).rotateX(Math.PI / 2).translate(0, 0.1, 0.25), '#c05040', '#e0604a']]);
  const frill = new T.Mesh(frillG, kit.dual({ side: T.DoubleSide })); kit.outline(frill); group.add(frill);
  const eyeM = kit.make({ color: '#ffe060', emissive: '#ffd040', glow: 0.8 });
  const eyes = new T.Mesh(kit.merge([[new T.SphereGeometry(0.07, 6, 4), M(T, 0.33, 0.12, -0.75)], [new T.SphereGeometry(0.07, 6, 4), M(T, -0.33, 0.12, -0.75)]]), eyeM); group.add(eyes);
  const jaw = new T.Mesh(painted(kit, [[new T.BoxGeometry(0.55, 0.12, 1.1).translate(0, 0, -0.55), '#d8c890', '#ecdca0']]), kit.dual({ flat: true })); kit.outline(jaw); group.add(jaw);
  // (the dorsal spines are put one by one below: an instanced row along the back)
  const spineG = painted(kit, [[new T.ConeGeometry(0.14, 0.55, 3).translate(0, 0.27, 0), '#c05040', '#e0604a']]);
  const spines = new T.InstancedMesh(spineG, kit.dual({ flat: true }), 10); spines.frustumCulled = false; kit.outline(spines); group.add(spines);
  const chain = createChain(N, L / (N - 1));
  const I = info();
  const m4 = new T.Matrix4(), mx = new T.Matrix4(), my = new T.Matrix4();
  let phase = Math.random() * TAU, rear = 0, strikeK = 0, arc = 0.8, open = 0, hx0 = null, splashAt = 0;
  function update(S, t, dt) {
    const sp = strikePhase(S, K), f = fwdOf(S.h), speed = S.u ?? 0, dying = S.act === 'dying' || S.act === 'dead';
    phase += dt * (1.2 + speed * 0.45);
    let wantRear = S.act === 'notice' ? 0.55 : S.act === 'chase' ? 0.15 : 0, wantStrike = 0, wantArc = S.act === 'flee' ? 0.2 : S.act === 'idle' ? 0.6 : 0.9, wantOpen = 0;
    if (sp.ph === 'tell') { wantRear = ease(sp.u); wantOpen = sp.u * 0.6; }
    else if (sp.ph === 'blow') { wantRear = 1 - sp.u; wantStrike = Math.sin(Math.PI * sp.u); wantOpen = 1; }
    else if (sp.ph === 'recover') { wantRear = 0; wantOpen = 0; }
    if (dying) { wantRear = 0; wantArc = 0.1; }
    rear += (wantRear - rear) * Math.min(1, dt * 4); strikeK += (wantStrike - strikeK) * Math.min(1, dt * 14);
    arc += (wantArc - arc) * Math.min(1, dt * 1.5); open += (wantOpen - open) * Math.min(1, dt * 8);
    // the head: ahead of where it keeps to; reared, it stands up and draws back; striking, it comes down and forward
    const hx = S.x + f[0] * (L * 0.3 + strikeK * 3 - rear * 1.5), hz = S.z + f[2] * (L * 0.3 + strikeK * 3 - rear * 1.5);
    const sea = C.surface(hx, hz), sink = dying ? S.dieU * 4 : 0;
    const hy = sea + 0.35 + rear * 4.2 - strikeK * 1.2 + Math.sin(phase * 1.1) * 0.15 - sink - (S.act === 'flee' ? 1.5 : 0);
    const pts = chain.move([hx, hy, hz], [-f[0], 0, -f[2]]);
    // the arcs: the body rises and dips through the surface in waves that run back along it
    const r = rightOf(S.h);
    for (let i = 1; i < N; i++) {
      const k = i / (N - 1), sw = Math.sin(phase * 1.3 - i * 0.55) * 0.35 * k;
      pts[i][0] += r[0] * sw; pts[i][2] += r[2] * sw;
      const s2 = C.surface(pts[i][0], pts[i][2]);
      const up = rear > 0.02 && i < 6 ? (1 - i / 6) * rear * 4.2 * (1 - i / 6) : 0;
      pts[i][1] = s2 - 0.55 + arc * 1.0 * Math.sin(phase * 1.6 - i * 0.78) + up - sink * (0.5 + k);
    }
    tube.update(pts);
    const F = tube.frames;
    head.matrixAutoUpdate = false; frameMatrix(T, F[0], head.matrix); head.matrix.multiply(mx.makeRotationX(-rear * 0.6 + strikeK * 0.4)); head.matrixWorldNeedsUpdate = true;
    eyes.matrixAutoUpdate = false; eyes.matrix.copy(head.matrix); eyes.matrixWorldNeedsUpdate = true;
    jaw.matrixAutoUpdate = false; jaw.matrix.copy(head.matrix).multiply(mx.makeTranslation(0, -0.22, 0.05)).multiply(my.makeRotationX(-0.7 * open)); jaw.matrixWorldNeedsUpdate = true;
    frill.matrixAutoUpdate = false; frill.matrix.copy(head.matrix).multiply(mx.makeScale(0.4 + 0.8 * Math.max(rear, open), 0.4 + 0.8 * Math.max(rear, open), 1)); frill.matrixWorldNeedsUpdate = true;
    eyeM.emissiveIntensity = 0.5 + rear * 2;
    for (let i = 0; i < 10; i++) { frameMatrix(T, F[3 + i * 2], m4); m4.multiply(mx.makeTranslation(0, R * (1 - 0.06 * i) * 0.9, 0)).multiply(my.makeScale(1 - i * 0.07, 1 - i * 0.07, 1 - i * 0.07)); spines.setMatrixAt(i, m4); }
    spines.instanceMatrix.needsUpdate = true;
    // where the arcs break the surface: foam and a little spray
    if (t > splashAt && !dying) {
      splashAt = t + 0.15;
      for (let i = 2; i < N; i += 3) { const s2 = C.surface(pts[i][0], pts[i][2]); if (Math.abs(pts[i][1] - s2) < R) C.fx.puff('foam', pts[i][0], s2, pts[i][2], { size: 0.7, life: 1.8 }); }
    }
    if (sp.ph === 'blow' && sp.u > 0.6 && !S.burst) { S.burst = true; C.fx.splash(hx, sea, hz, 1.3); }
    if (sp.ph === null) S.burst = false;
    for (let i = 0; i < N; i += 2) C.shades.put(pts[i][0], pts[i][2], R * 2, L / N * 1.3, S.h, 0.35 * S.fade);
    set3(I.body, F[8].p[0], F[8].p[1], F[8].p[2]); set3(I.weak, F[0].p[0], F[0].p[1] + 0.3, F[0].p[2]); set3(I.top, F[0].p[0], Math.max(F[0].p[1], sea) + 1.8, F[0].p[2]);
    I.r = L / 2; I.seen = true;
    I.spheres.length = 0; for (let i = 0; i < 30; i += 4) I.spheres.push([F[i].p[0], F[i].p[1], F[i].p[2], R * 1.5]);
  }
  return { group, update, info: I, dispose() { tube.dispose(); } };
}

// ---- the colossal squid -----------------------------------------------------------------------------------------------------------

export function makeSquid(kit, C, K) {
  const T = kit.T, L = K.size;
  const group = new T.Group(); group.name = 'foe-lula';
  const mantle = createTube(kit, {
    rings: 10, seg: 10, name: 'squid-mantle',
    profile: (s) => { const b = s < 0.15 ? 0.7 + 2 * s : 1 - 0.95 * Math.pow((s - 0.15) / 0.85, 1.4); return [1.5 * b, 1.4 * b]; },
    paint: (s, a) => (Math.sin(s * 40 + a * 3) > 0.7 ? ['#8a3a4a', '#b04a5c'] : ['#c06a6a', '#e08a7e']),
  });
  group.add(mantle.mesh);
  const eyeM = kit.make({ color: '#f0e8c0', emissive: '#ffd860', glow: 0.25 });
  const eye = new T.Mesh(kit.merge([[new T.SphereGeometry(0.42, 10, 8), M(T, 1.25, 0, 0)], [new T.SphereGeometry(0.42, 10, 8), M(T, -1.25, 0, 0)]]), eyeM); group.add(eye);
  const pupil = new T.Mesh(kit.merge([[new T.SphereGeometry(0.24, 8, 6), M(T, 1.5, 0, -0.05)], [new T.SphereGeometry(0.24, 8, 6), M(T, -1.5, 0, -0.05)]]), kit.mat('#141018')); group.add(pupil);
  const NA = 8, arms = [];
  for (let k = 0; k < NA; k++) {
    const tube = createTube(kit, { rings: 12, seg: 7, name: 'squid-arm', profile: (s) => [0.36 * (1 - 0.85 * s), 0.32 * (1 - 0.85 * s)], paint: (s, a) => (Math.sin(a) < -0.4 && Math.sin(s * 30) > 0 ? ['#f0d8c8', '#fae6d8'] : ['#c06a6a', '#e08a7e']) });
    group.add(tube.mesh);
    arms.push({ tube, pts: Array.from({ length: 8 }, () => [0, 0, 0]), ph: k * 0.9 + Math.random(), rise: 0, cur: null });
  }
  const chain = createChain(6, 1.2);
  const I = info();
  let phase = 0, up = 0, close = 0, surface = 0, splashAt = 0;
  const m4 = new T.Matrix4();
  const bez = (a, b, c, d, u, o) => { const v = 1 - u; for (let i = 0; i < 3; i++) o[i] = v * v * v * a[i] + 3 * v * v * u * b[i] + 3 * v * u * u * c[i] + u * u * u * d[i]; return o; };
  function update(S, t, dt) {
    const sp = strikePhase(S, K), f = fwdOf(S.h), dying = S.act === 'dying' || S.act === 'dead';
    phase += dt * (1 + (S.act === 'chase' ? 0.8 : 0));
    let wantUp = S.act === 'chase' ? 0.25 : S.act === 'notice' ? 0.4 : 0.05, wantClose = 0, wantSurf = S.act === 'notice' ? 1 : S.act === 'chase' ? 0.6 : 0.15;
    if (sp.ph === 'tell') { wantUp = ease(sp.u); wantSurf = 1; }
    else if (sp.ph === 'blow') { wantUp = 1; wantClose = ease(sp.u); wantSurf = 1; }
    else if (sp.ph === 'recover') { wantUp = 1 - ease(sp.u); wantClose = 1 - sp.u; }
    if (S.act === 'flee' || dying) { wantUp = 0; wantSurf = 0; }
    up += (wantUp - up) * Math.min(1, dt * 2.5); close += (wantClose - close) * Math.min(1, dt * 8); surface += (wantSurf - surface) * Math.min(1, dt * 1.2);
    const sea = C.surface(S.x, S.z), sink = dying ? S.dieU * 6 : 0;
    // the mantle lies along its heading under the water, its head (with the eyes) toward the target
    const hy = sea - 3.6 + surface * 2.4 - sink;
    const pts = chain.move([S.x, hy, S.z], [-f[0], 0.18, -f[2]]);
    mantle.update(pts);
    const F = mantle.frames;
    frameMatrix(T, F[1], eye.matrix); eye.matrixAutoUpdate = false; eye.matrixWorldNeedsUpdate = true;
    pupil.matrixAutoUpdate = false; pupil.matrix.copy(eye.matrix); pupil.matrixWorldNeedsUpdate = true;
    eyeM.emissiveIntensity = 0.2 + up * 0.8;
    // the arms: from the head, each to a tip; at rest they trail under the water; roused they rise round the target in
    // a ring (out of the sea, curling over it); closing, they come in and down onto it
    const tg = S.target ?? [S.x + f[0] * 8, sea, S.z + f[2] * 8];
    const base = F[0].p;
    const ringR = (S.targetR ?? 4) + 1.5;
    for (let k = 0; k < NA; k++) {
      const A = arms[k], a = (k / NA) * TAU + 0.3 * Math.sin(phase * 0.4 + k), wave = Math.sin(phase * 1.7 + A.ph);
      const ax = tg[0] + Math.cos(a) * ringR, az = tg[2] + Math.sin(a) * ringR, s2 = C.surface(ax, az);
      const rise = up * (k % 2 ? 1 : 0.85) * (S.act === 'notice' && k > 1 ? 0.2 : 1);
      // rest: trailing back from the head under the water
      const restTip = [base[0] - f[0] * (L * 0.5 + k * 0.4) + Math.cos(a) * 2, base[1] - 0.5, base[2] - f[2] * (L * 0.5 + k * 0.4) + Math.sin(a) * 2];
      const upTip = [ax - Math.cos(a) * ringR * close * 0.9, s2 + 5.5 * rise - close * 4 + wave * 0.4, az - Math.sin(a) * ringR * close * 0.9];
      const tip = [restTip[0] + (upTip[0] - restTip[0]) * Math.min(1, rise * 1.4), restTip[1] + (upTip[1] - restTip[1]) * Math.min(1, rise * 1.4), restTip[2] + (upTip[2] - restTip[2]) * Math.min(1, rise * 1.4)];
      const c1 = [base[0] + (ax - base[0]) * 0.5, base[1] - 1, base[2] + (az - base[2]) * 0.5];
      const c2 = [ax + Math.cos(a) * 1.5 * rise, s2 - 1 + 4 * rise, az + Math.sin(a) * 1.5 * rise];
      for (let i = 0; i < A.pts.length; i++) bez(base, c1, c2, tip, i / (A.pts.length - 1), A.pts[i]);
      A.tube.update(A.pts);
      // the water where an arm comes through
      if (rise > 0.15 && t > splashAt) C.fx.puff('foam', ax, s2, az, { size: 1, life: 1.5 });
      if (rise > 0.3 && Math.random() < dt * 4) C.fx.puff('spray', A.pts[6][0], A.pts[6][1], A.pts[6][2], { vy: -1, size: 0.25 });
    }
    if (t > splashAt) splashAt = t + 0.18;
    if (sp.ph === 'blow' && sp.u > 0.5 && !S.burst) { S.burst = true; C.fx.splash(tg[0], C.surface(tg[0], tg[2]), tg[2], 1.6); }
    if (sp.ph === null) S.burst = false;
    if (surface > 0.6 && Math.random() < dt * 2) C.fx.puff('foam', S.x + (Math.random() - 0.5) * 4, sea, S.z + (Math.random() - 0.5) * 4, { size: 1.4 });
    for (let i = 0; i < 6; i += 1) C.shades.put(pts[i][0], pts[i][2], 2.2 - i * 0.3, 1.6, S.h, (0.25 + 0.25 * surface) * S.fade);
    set3(I.body, F[3].p[0], F[3].p[1], F[3].p[2]); set3(I.weak, F[1].p[0], F[1].p[1] + 0.4, F[1].p[2]); set3(I.top, S.x, sea + 3, S.z);
    I.r = L / 2; I.seen = up > 0.2 || surface > 0.7;
    I.spheres.length = 0; I.spheres.push([F[2].p[0], F[2].p[1], F[2].p[2], 2]);
    for (const A of arms) if (up > 0.2) I.spheres.push([A.pts[6][0], A.pts[6][1], A.pts[6][2], 0.6]);
  }
  return { group, update, info: I, dispose() { mantle.dispose(); for (const A of arms) A.tube.dispose(); } };
}

// ---- the leviathan ---------------------------------------------------------------------------------------------------------------------

export function makeLeviathan(kit, C, K) {
  const T = kit.T, L = K.size, R = 3.6, N = 14;
  const group = new T.Group(); group.name = 'foe-leviata';
  const tube = createTube(kit, {
    rings: 26, seg: 12, name: 'leviathan-body',
    profile: (s) => { const b = s < 0.12 ? 0.6 + s * 3.3 : 1 - 0.88 * Math.pow((s - 0.12) / 0.88, 1.3); return [R * b * 1.1, R * b]; },
    paint: (s, a) => { const belly = Math.sin(a) < -0.35, scar = Math.sin(s * 37 + a * 5) > 0.85; return belly ? ['#8a9aa0', '#a6b8be'] : scar ? ['#5a6a78', '#7a8c9a'] : ['#2c3848', '#3a4c62']; },
  });
  group.add(tube.mesh);
  const plateG = painted(kit, [[new T.ConeGeometry(0.8, 2.2, 4).translate(0, 1.1, 0).scale(0.4, 1, 1.2), '#6a7a5a', '#8a9a6a']]);
  const plates = new T.InstancedMesh(plateG, kit.dual({ flat: true }), 12); plates.frustumCulled = false; kit.outline(plates); group.add(plates);
  const flukeG = painted(kit, [[new T.CylinderGeometry(5.5, 5.5, 0.4, 3, 1).applyMatrix4(M(T, 0, 0, 2.5, 0, 0, 0, 1, 1, 0.6)), '#2c3848', '#3a4c62']]);
  const fluke = new T.Mesh(flukeG, kit.dual({ flat: true })); kit.outline(fluke); group.add(fluke);
  const eyeM = kit.make({ color: '#d0e0a0', emissive: '#c0ff80', glow: 0.4 });
  const eyes = new T.Mesh(kit.merge([[new T.SphereGeometry(0.35, 8, 6), M(T, 2.6, 0.6, -0.5)], [new T.SphereGeometry(0.35, 8, 6), M(T, -2.6, 0.6, -0.5)]]), eyeM); group.add(eyes);
  const chain = createChain(N, L / (N - 1));
  const I = info();
  const m4 = new T.Matrix4(), mx = new T.Matrix4();
  let phase = Math.random() * TAU, roll = 0, tailUp = 0, slam = 0, blowAt = 0, foamAt = 0, crest = 0;
  function update(S, t, dt) {
    const sp = strikePhase(S, K), f = fwdOf(S.h), speed = S.u ?? 0, dying = S.act === 'dying' || S.act === 'dead';
    phase += dt * (0.35 + speed * 0.06);
    // the roll: a stretch of back rises above the sea and runs back along it, every so often (more when roused)
    let wantCrest = S.act === 'roam' || S.act === 'idle' ? 0.5 + 0.5 * Math.sin(t * 0.15) : S.act === 'flee' ? 0 : 1, wantTail = 0, wantSlam = 0;
    if (sp.ph === 'tell') { wantTail = ease(sp.u); }
    else if (sp.ph === 'blow') { wantTail = 1 - ease(sp.u); wantSlam = sp.u; }
    if (dying) wantCrest = 0.3;
    crest += (wantCrest - crest) * Math.min(1, dt * 0.6); tailUp += (wantTail - tailUp) * Math.min(1, dt * (sp.ph === 'blow' ? 12 : 2)); slam = wantSlam;
    roll += ((dying ? 2.6 : 0) - roll) * Math.min(1, dt * 0.4);
    const hx = S.x + f[0] * L * 0.35, hz = S.z + f[2] * L * 0.35, sea = C.surface(hx, hz), sink = dying ? S.dieU * 10 : 0;
    const hy = sea - R * 0.75 + crest * 0.6 - sink;
    const pts = chain.move([hx, hy, hz], [-f[0], 0, -f[2]]);
    const r = rightOf(S.h);
    for (let i = 1; i < N; i++) {
      const k = i / (N - 1), wv = Math.sin(phase * 2 - i * 0.45);
      pts[i][0] += r[0] * Math.sin(phase - i * 0.4) * 1.2 * k; pts[i][2] += r[2] * Math.sin(phase - i * 0.4) * 1.2 * k;
      const s2 = C.surface(pts[i][0], pts[i][2]);
      let y = s2 - R * 1.05 + crest * (0.9 + 1.0 * Math.max(0, wv)) * (1 - k * 0.5) - sink;
      if (i >= N - 4) { const u = (i - (N - 4)) / 3; y += tailUp * (u * u * 13); }
      pts[i][1] = y;
    }
    const ups = pts.map((_, i) => [r[0] * Math.sin(roll), Math.cos(roll), r[2] * Math.sin(roll)]);
    tube.update(pts, ups);
    const F = tube.frames;
    for (let i = 0; i < 12; i++) { frameMatrix(T, F[3 + i * 1.6 | 0], m4); m4.multiply(mx.makeTranslation(0, R * (1 - 0.06 * i) * 0.85, 0)); m4.multiply(mx.makeScale(1.3 - i * 0.08, 1.3 - i * 0.08, 1.3 - i * 0.08)); plates.setMatrixAt(i, m4); }
    plates.instanceMatrix.needsUpdate = true;
    fluke.matrixAutoUpdate = false; frameMatrix(T, F[25], fluke.matrix); fluke.matrixWorldNeedsUpdate = true;
    eyes.matrixAutoUpdate = false; frameMatrix(T, F[2], eyes.matrix); eyes.matrixWorldNeedsUpdate = true;
    // the blow from the back of the head when the back is up; the wake of foam over it
    if (crest > 0.6 && t > blowAt && !dying) { blowAt = t + 9 + Math.random() * 5; for (let i = 0; i < 24; i++) C.fx.puff('spray', F[3].p[0], Math.max(sea, F[3].p[1]) + R * 0.8, F[3].p[2], { vx: (Math.random() - 0.5) * 1.5, vy: 7 + Math.random() * 5, vz: (Math.random() - 0.5) * 1.5, size: 0.8, life: 2.2 }); }
    if (t > foamAt) { foamAt = t + 0.12; for (let i = 1; i < N; i += 2) { const s2 = C.surface(pts[i][0], pts[i][2]); if (pts[i][1] + R > s2 - 0.5) C.fx.puff('foam', pts[i][0] + (Math.random() - 0.5) * R * 2, s2, pts[i][2] + (Math.random() - 0.5) * R * 2, { size: 2, life: 2.6 }); } }
    if (sp.ph === 'blow' && sp.u > 0.7 && !S.burst) { S.burst = true; const p = F[25].p; C.fx.splash(p[0], sea, p[2], 2.4); C.fx.ring(p[0], sea, p[2], 18, 3, 2); }
    if (sp.ph === null) S.burst = false;
    for (let i = 0; i < N; i++) C.shades.put(pts[i][0], pts[i][2], R * 1.8 * (1 - i / N * 0.6), L / N, S.h, 0.4 * S.fade);
    set3(I.body, F[8].p[0], F[8].p[1], F[8].p[2]); set3(I.weak, F[2].p[0], F[2].p[1] + R * 0.6, F[2].p[2]); set3(I.top, F[6].p[0], Math.max(sea, F[6].p[1]) + R + 3, F[6].p[2]);
    I.r = L / 2; I.seen = crest > 0.3 || tailUp > 0.2;
    I.spheres.length = 0; for (let i = 0; i < 26; i += 4) I.spheres.push([F[i].p[0], F[i].p[1], F[i].p[2], R * 1.2]);
  }
  return { group, update, info: I, dispose() { tube.dispose(); } };
}

export const SEA_MAKERS = { tubarao: makeShark, raia: makeRay, aguaviva: makeJelly, serpente: makeSerpent, lula: makeSquid, leviata: makeLeviathan };
