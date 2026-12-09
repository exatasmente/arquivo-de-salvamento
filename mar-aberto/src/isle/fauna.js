// The ordinary life of the world, which needs no rule and no fight: it comes from the seed, the sea's clock, the
// weather at the eye and where the eye is, drawn near the eye and freed as it goes, cheap (everything instanced: a
// draw call or two per kind of animal, whatever their number).
//   - over the water and the land: gulls wheeling over every island near the eye and hanging behind the ship as it
//     sails, a long flock crossing high at dawn and dusk; quiet in a squall.
//   - on the beaches: shore birds that run from one's feet and take off when one comes too close; crabs that scuttle.
//   - in the water: schools of fish turning under the hull (a flash of their flanks), flying fish that break from the
//     bow wave and glide, dolphins that come to ride the bow now and then, a whale's back and blow far off, turtles at
//     the surface near the shore, and octopuses on the shallow bottom.
//   - on the lands: goats and deer in the wild country (they graze, look up, walk on, and run from people), and in
//     the towns chickens pecking, a dog or two, cats on their spots; butterflies by day, fireflies at night.
//   - small fishing boats working round the ports.
// More near shore and at dawn and dusk; the home waters are full of it.
//
//   const life = createFauna(kit, scene, sea, { quality, seed, boat, feet, towns });
//   life.update(t, clock, eye, { phase, night, wx, dt });  life.hulls();  life.stats
import { terrainY, islandsNear, groundY } from '../world/island.js';
import { createHerd, createTube, painted, M, clamp, ang, hrand, rnd, ease } from './foes-rig.js';
import { quadHerd, quadState, quadPose } from './foes-land.js';
import { faunaShapes } from './fauna-shapes.js';

const TAU = Math.PI * 2;
const CELL = 40;

export function createFauna(kit, scene, sea, { quality = 'alta', seed = 0, boat = () => null, feet = () => [], towns = () => [], level = () => sea.level } = {}) {
  const T = kit.T, phone = quality === 'celular';
  const group = new T.Group(); group.name = 'fauna';
  scene.add(group);
  const S = faunaShapes(kit, { low: phone });
  const herd = (parts, cap, name, o = {}) => { const h = createHerd(kit, parts, cap, { name, ...o }); group.add(h.group); return h; };
  const H = {
    gull: herd(S.gull, phone ? 24 : 44, 'gulls', { shadow: false }),
    shore: herd(S.shore, phone ? 10 : 18, 'shorebirds', { shadow: false }),
    flyfish: herd(S.flyfish, 8, 'flyfish', { shadow: false, ink: false }),
    dolphin: herd(S.dolphin, 4, 'dolphins', { shadow: false }),
    turtle: herd(S.turtle, 6, 'turtles', { caps: { flipper: 24 }, shadow: false }),
    octopus: herd(S.octopus, 4, 'octopuses', { shadow: false }),
    crab: herd(S.crab, phone ? 8 : 16, 'crabs', { shadow: false, ink: !phone }),
    chicken: herd(S.chicken, phone ? 8 : 14, 'chickens'),
    butterfly: herd(S.butterfly, phone ? 8 : 16, 'butterflies', { shadow: false, ink: false }),
    boat: herd(S.boat, 6, 'fishing-boats'),
  };
  const Q = {};
  for (const [k, cap] of [['cabra', phone ? 6 : 10], ['veado', phone ? 4 : 6], ['cao', 4], ['gato', 5]]) { Q[k] = quadHerd(kit, k, cap, { low: phone, shadow: !phone || k === 'cabra' }); group.add(Q[k].group); }
  // fish: seen through the water (the sea is opaque): drawn after it, faint, without the depth test, kept out from
  // under the ship's own hull
  const fishMat = kit.make({ dual: true, idual: true, opacity: 0.55, transparent: true });
  fishMat.depthTest = false; fishMat.depthWrite = false;
  const NF = phone ? 60 : 120;
  const fishGeo = S.fish.body;
  const fishA = new T.InstancedBufferAttribute(new Float32Array(NF * 3).fill(1), 3), fishB = new T.InstancedBufferAttribute(new Float32Array(NF * 3).fill(1), 3);
  fishGeo.setAttribute('iColA', fishA); fishGeo.setAttribute('iColB', fishB);
  const fish = new T.InstancedMesh(fishGeo, fishMat, NF); fish.frustumCulled = false; fish.count = 0; fish.renderOrder = 5; fish.instanceMatrix.setUsage(T.DynamicDrawUsage); fish.name = 'fish';
  group.add(fish);
  // fireflies: soft glowing points
  const NG = phone ? 30 : 60;
  const gPos = new Float32Array(NG * 3), gA = new Float32Array(NG);
  const gGeo = new T.BufferGeometry(); gGeo.setAttribute('position', new T.BufferAttribute(gPos, 3).setUsage(T.DynamicDrawUsage)); gGeo.setAttribute('aA', new T.BufferAttribute(gA, 1).setUsage(T.DynamicDrawUsage));
  gGeo.boundingSphere = new T.Sphere(new T.Vector3(), 1e7);
  const gMat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uScale: { value: 500 } },
    vertexShader: 'attribute float aA; uniform float uScale; varying float vA; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = 0.12 * uScale / max(0.5, -mv.z) + 1.5; vA = aA; }',
    fragmentShader: 'varying float vA; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; gl_FragColor = vec4(vec3(0.85, 1.0, 0.45) * vA * (1.0 - r * r), 1.0); }' });
  const glows = new T.Points(gGeo, gMat); glows.frustumCulled = false; glows.name = 'fireflies'; group.add(glows);
  // the whale far off: a long back, a fluke
  const whale = createTube(kit, { rings: 12, seg: 9, name: 'whale', profile: (s) => { const b = s < 0.15 ? 0.6 + s * 2.6 : 1 - 0.85 * Math.pow((s - 0.15) / 0.85, 1.4); return [2.2 * b, 1.9 * b]; }, paint: (s, a) => (Math.sin(a) < -0.3 ? ['#9aa4b0', '#b4c0cc'] : ['#3a4658', '#4a5a72']), shadow: false });
  group.add(whale.mesh);
  const fluke = new T.Mesh(painted(kit, [[new T.CylinderGeometry(3, 3, 0.25, 3).scale(1, 1, 0.5).translate(0, 0, 1.2), '#3a4658', '#4a5a72']]), kit.dual({ flat: true }));
  kit.outline(fluke); group.add(fluke);
  const whalePts = Array.from({ length: 8 }, () => [0, 0, 0]);

  // ---- the cells round the eye: what lives in each, made once when it comes near, dropped when it goes far -----------
  const cells = new Map();
  const R_LAND = phone ? 90 : 130;
  function townNear(x, z, list) { let best = null, bd = 1e9; for (const tw of list) { const d = Math.hypot(tw.x - x, tw.z - z); if (d < bd) { bd = d; best = tw; } } return best ? { tw: best, d: bd } : null; }
  function makeCell(cx, cz, townList) {
    const key = `${cx},${cz}`, x0 = cx * CELL, z0 = cz * CELL, r = rnd(hrand(`${seed}:life:${key}`));
    const lv = level(), out = { key, list: [] };
    const home = Math.abs(x0) < 1500 && Math.abs(z0) < 1500 ? 1.5 : 1;
    // a few probes in the cell: what ground is where
    for (let k = 0; k < 3; k++) {
      const x = x0 + r() * CELL, z = z0 + r() * CELL, ty = terrainY(x, z), dpt = lv - ty, p = r();
      const near = townNear(x, z, townList), inTown = near && near.d < 45, nearTown = near && near.d < 140;
      if (ty > lv + 0.7) {
        if (inTown) {
          if (p < 0.3 * home) for (let i = 0, n = 2 + Math.floor(r() * 3); i < n; i++) out.list.push(beast('chicken', x + r() * 4, z + r() * 4, 3, r));
          else if (p < 0.42 * home) out.list.push(beast('cao', x, z, 14, r));
          else if (p < 0.55 * home) out.list.push(beast('gato', x, z, 4, r));
        } else if (!nearTown) {
          if (p < 0.14 * home) for (let i = 0, n = 2 + Math.floor(r() * 3); i < n; i++) out.list.push(beast('cabra', x + r() * 6, z + r() * 6, 14, r));
          else if (p < 0.22 * home) for (let i = 0, n = 1 + Math.floor(r() * 3); i < n; i++) out.list.push(beast('veado', x + r() * 6, z + r() * 6, 20, r));
        }
        if (r() < 0.35 * home) out.list.push({ kind: 'butterfly', hx: x, hz: z, ph: r() * TAU, n: 2 + Math.floor(r() * 2) });
        if (r() < 0.5) out.list.push({ kind: 'glow', hx: x, hz: z, ph: r() * TAU, n: 4 + Math.floor(r() * 4) });
      } else if (ty > lv - 0.35) {
        if (p < 0.4 * home) out.list.push({ kind: 'shore', hx: x, hz: z, ph: r() * TAU, n: 3 + Math.floor(r() * 3), birds: [] });
        else if (p < 0.7 * home) for (let i = 0, n = 1 + Math.floor(r() * 3); i < n; i++) out.list.push({ kind: 'crab', hx: x + r() * 3, hz: z + r() * 3, x: 0, z: 0, ph: r() * TAU, run: 0, init: false });
      } else if (dpt > 0.9) {
        if (dpt < 7 && p < 0.07 * home) out.list.push({ kind: 'turtle', hx: x, hz: z, ph: r() * TAU, dir: r() * TAU });
        else if (dpt < 5 && p < 0.12 * home) out.list.push({ kind: 'octopus', hx: x, hz: z, ph: r() * TAU });
        else if (p < 0.3 * home) out.list.push({ kind: 'school', hx: x, hz: z, ph: r() * TAU, n: 8 + Math.floor(r() * 8), seed: r() });
      }
    }
    return out;
  }
  function beast(kind, x, z, roam, r) { return { kind, hx: x, hz: z, x, z, yaw: r() * TAU, tx: x, tz: z, wait: r() * 4, speed: 0, roam, A: quadState(r()), flee: 0, graze: r() }; }

  // ---- each frame ---------------------------------------------------------------------------------------------------------
  const m4 = new T.Matrix4(), w4 = new T.Matrix4(), t4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(0, 0, 0, 'YXZ'), v = new T.Vector3(), s3 = new T.Vector3(1, 1, 1), col = new T.Color();
  const white = new T.Color(1, 1, 1);
  const gulls = Array.from({ length: 64 }, (_, i) => ({ i, a: hrand(`g${i}`) * TAU, r: 18 + hrand(`gr${i}`) * 40, hgt: 12 + hrand(`gh${i}`) * 22, w: (hrand(`gw${i}`) < 0.5 ? -1 : 1) * (0.12 + hrand(`gs${i}`) * 0.1), fl: hrand(`gf${i}`) * TAU, glide: 0, p: null }));
  const stats = { cells: 0, animals: 0 };
  let flyAt = 0, flies = [], splashAt = 0, lastClock = 0;
  function update(t, clock, eye, { phase = 0.4, night = 0, wx = {}, dt = 1 / 60 } = {}) {
    dt = clamp(dt, 0, 0.1);
    const lv = level(), ex = eye[0], ez = eye[2];
    const storm = clamp((wx.storm ?? 0) * 1.6 + (wx.rain ?? 0) * 0.5, 0, 1), quiet = 1 - storm;
    const dusk = Math.max(0, 1 - Math.abs(phase - 0.87) / 0.06) + Math.max(0, 1 - Math.min(Math.abs(phase - 0.99), Math.abs(phase + 0.01)) / 0.05) + Math.max(0, 1 - Math.abs(phase - 0.05) / 0.05);
    const townList = towns();
    // the cells near the eye
    const r0 = R_LAND, c0x = Math.floor((ex - r0) / CELL), c1x = Math.floor((ex + r0) / CELL), c0z = Math.floor((ez - r0) / CELL), c1z = Math.floor((ez + r0) / CELL);
    const want = new Set();
    for (let cx = c0x; cx <= c1x; cx++) for (let cz = c0z; cz <= c1z; cz++) {
      if (Math.hypot((cx + 0.5) * CELL - ex, (cz + 0.5) * CELL - ez) > r0 + CELL) continue;
      const key = `${cx},${cz}`; want.add(key);
      if (!cells.has(key)) cells.set(key, makeCell(cx, cz, townList));
    }
    for (const k of cells.keys()) if (!want.has(k)) cells.delete(k);
    stats.cells = cells.size;
    for (const h of Object.values(H)) h.begin();
    for (const h of Object.values(Q)) h.begin();
    const F = feet();
    let nFish = 0, nGlow = 0, animals = 0;
    const B = boat(), bs = B?.state, bp = B && !B.onSlip ? B.placed : null;
    const hullAt = (x, z) => {
      if (!bp) return false;
      const dx = x - bp.x, dz = z - bp.z, c = Math.cos(bp.h), s = Math.sin(bp.h), lx = dx * c - dz * s, lz = dx * s + dz * c, d = B.dims;
      return Math.abs(lx) < d.beam / 2 + 0.4 && Math.abs(lz) < d.length / 2 + 0.5;
    };
    const nearFoot = (x, z, r) => { let best = null, bd = r; for (const f of F) { const d = Math.hypot(f[0] - x, f[2] - z); if (d < bd) { bd = d; best = f; } } return best ? { f: best, d: bd } : null; };
    for (const C of cells.values()) for (const a of C.list) {
      const d = Math.hypot(a.hx - ex, a.hz - ez);
      if (a.A) {
        // a four-legged animal or a chicken: it walks to a new spot near its home, waits (grazes, looks up), and runs
        // from feet that come near
        const ff = nearFoot(a.x, a.z, a.kind === 'veado' ? 14 : a.kind === 'cabra' ? 6 : a.kind === 'gato' ? 3 : a.kind === 'chicken' ? 2.5 : 0);
        if (ff) { const ax = a.x - ff.f[0], az = a.z - ff.f[2], l = Math.hypot(ax, az) || 1; a.tx = a.x + ax / l * 8; a.tz = a.z + az / l * 8; a.flee = 1.5; a.wait = 0; }
        a.flee = Math.max(0, a.flee - dt);
        const dx = a.tx - a.x, dz = a.tz - a.z, dl = Math.hypot(dx, dz);
        if (dl < 0.3) { a.wait -= dt; a.speed += (0 - a.speed) * Math.min(1, dt * 4); if (a.wait <= 0) { const r = Math.random; a.tx = a.hx + (r() - 0.5) * a.roam; a.tz = a.hz + (r() - 0.5) * a.roam; a.wait = 2 + r() * 7; } }
        else {
          const run = a.flee > 0 ? (a.kind === 'veado' ? 7 : a.kind === 'chicken' ? 2.2 : 4) : (a.kind === 'chicken' ? 0.5 : a.kind === 'cao' ? 1.3 : 0.8);
          a.speed += (run - a.speed) * Math.min(1, dt * 3);
          const want = Math.atan2(-dx, -dz); a.yaw += ang(want - a.yaw) * Math.min(1, dt * 4);
          const nx = a.x - Math.sin(a.yaw) * a.speed * dt, nz = a.z - Math.cos(a.yaw) * a.speed * dt;
          if (terrainY(nx, nz) > lv + 0.5) { a.x = nx; a.z = nz; } else { a.tx = a.hx; a.tz = a.hz; }
        }
        if (d > R_LAND) continue;
        const gy = groundY(a.x, a.z) ?? terrainY(a.x, a.z);
        if (a.kind === 'chicken') {
          const peck = a.speed < 0.1 ? Math.max(0, Math.sin(t * 5 + a.graze * 9)) : 0, bob = a.speed > 0.1 ? Math.abs(Math.sin(t * 12 + a.graze * 5)) * 0.03 : 0;
          e.set(peck * 0.7, a.yaw, 0); q.setFromEuler(e); v.set(a.x, gy + 0.2 + bob, a.z);
          H.chicken.put('body', m4.compose(v, q, s3.set(1, 1, 1)), white);
        } else {
          const P = { x: a.x, y: gy, z: a.z, yaw: a.yaw, speed: a.speed, headDown: a.speed < 0.1 && (a.kind === 'cabra' || a.kind === 'veado') ? Math.max(0, Math.sin(t * 0.3 + a.graze * 7)) : 0, headUp: a.flee > 0 ? 0.6 : 0, look: a.speed < 0.1 ? Math.sin(t * 0.37 + a.graze * 3) * 0.7 : 0, tailUp: a.kind === 'cao' ? 0.8 : a.kind === 'gato' ? 0.9 : 0.3, lash: a.kind === 'cao' && a.speed < 0.2 ? 0.6 : 0, crouch: a.kind === 'gato' && a.speed < 0.1 ? 0.5 : 0, tint: white };
          quadPose(T, Q[a.kind], a.A, P, t, dt);
        }
        animals++;
        continue;
      }
      if (a.kind === 'shore') {
        if (storm > 0.6 || d > R_LAND * 0.8) continue;
        // a little band at the water's edge: they run along it, away from feet; too close and they take off a short way
        if (!a.birds.length) for (let i = 0; i < a.n; i++) a.birds.push({ x: a.hx + Math.cos(i) * 1.5, z: a.hz + Math.sin(i * 1.7) * 1.5, yaw: 0, fly: 0, ph: i * 1.3 });
        for (const b of a.birds) {
          const ff = nearFoot(b.x, b.z, 5);
          let vx = 0, vz = 0;
          if (ff) { const l = ff.d || 1; vx = (b.x - ff.f[0]) / l * (ff.d < 2.2 ? 4 : 2.2); vz = (b.z - ff.f[2]) / l * (ff.d < 2.2 ? 4 : 2.2); if (ff.d < 2.2) b.fly = Math.min(1.5, b.fly + dt * 3); }
          else { const w = Math.sin(t * 0.7 + b.ph); vx = Math.cos(b.ph + t * 0.1) * 0.4 * Math.max(0, w); vz = Math.sin(b.ph + t * 0.1) * 0.4 * Math.max(0, w); }
          b.fly = Math.max(0, b.fly - dt * 0.6);
          b.x += vx * dt; b.z += vz * dt;
          if (Math.hypot(b.x - a.hx, b.z - a.hz) > 10) { b.x += (a.hx - b.x) * dt * 0.5; b.z += (a.hz - b.z) * dt * 0.5; }
          if (Math.hypot(vx, vz) > 0.05) b.yaw = Math.atan2(-vx, -vz);
          const gy = Math.max(terrainY(b.x, b.z), lv) + 0.1, hop = b.fly > 0 ? Math.sin(Math.min(1, b.fly) * Math.PI / 2) * 1.6 : Math.abs(Math.sin(t * 14 + b.ph)) * 0.015 * (Math.hypot(vx, vz) > 0.2 ? 1 : 0);
          e.set(0, b.yaw, 0); q.setFromEuler(e); v.set(b.x, gy + hop, b.z);
          H.shore.put('body', m4.compose(v, q, s3.set(1, 1, 1)), white);
          animals++;
        }
        continue;
      }
      if (a.kind === 'crab') {
        if (d > 50) continue;
        if (!a.init) { a.x = a.hx; a.z = a.hz; a.init = true; }
        const ff = nearFoot(a.x, a.z, 3);
        const sx = ff ? (a.x - ff.f[0]) / (ff.d || 1) : Math.sin(t * 0.5 + a.ph) > 0.4 ? Math.cos(a.ph) : 0, sz = ff ? (a.z - ff.f[2]) / (ff.d || 1) : 0;
        const sp = ff ? 1.6 : 0.4;
        a.x += sx * sp * dt; a.z += sz * sp * dt;
        if (Math.hypot(a.x - a.hx, a.z - a.hz) > 6) { a.x += (a.hx - a.x) * dt; a.z += (a.hz - a.z) * dt; }
        const gy = Math.max(terrainY(a.x, a.z), lv - 0.05);
        e.set(0, a.ph, 0); q.setFromEuler(e); v.set(a.x, gy + 0.04 + Math.abs(Math.sin(t * 20)) * 0.01 * sp, a.z);
        H.crab.put('body', m4.compose(v, q, s3.set(1, 1, 1)), white);
        animals++;
        continue;
      }
      if (a.kind === 'butterfly') {
        if (night > 0.5 || storm > 0.4 || d > 45) continue;
        for (let i = 0; i < a.n; i++) {
          const u = t * 0.6 + a.ph + i * 2.1, x = a.hx + Math.sin(u) * 2.5 + Math.sin(u * 2.3) * 0.8, z = a.hz + Math.cos(u * 0.8) * 2.5, y = (groundY(x, z) ?? lv) + 0.7 + Math.sin(u * 3.1) * 0.4;
          const fl = Math.sin(t * 22 + i) * 1.1;
          e.set(0, u, 0); q.setFromEuler(e); v.set(x, y, z); m4.compose(v, q, s3.set(1.4, 1.4, 1.4));
          H.butterfly.put('body', m4, white);
          H.butterfly.put('wingR', w4.copy(m4).multiply(t4.makeRotationZ(fl)), white);
          H.butterfly.put('wingL', w4.copy(m4).multiply(t4.makeRotationZ(-fl)), white);
          animals++;
        }
        continue;
      }
      if (a.kind === 'glow') {
        if (night < 0.4 || d > 60) continue;
        for (let i = 0; i < a.n && nGlow < NG; i++) {
          const u = t * 0.3 + a.ph + i * 1.7, x = a.hx + Math.sin(u) * 3 + Math.sin(u * 1.9 + i) * 1.2, z = a.hz + Math.cos(u * 0.7 + i) * 3;
          gPos.set([x, (groundY(x, z) ?? lv) + 0.6 + Math.sin(u * 2.3) * 0.5, z], nGlow * 3);
          gA[nGlow++] = Math.max(0, Math.sin(t * 2.2 + i * 1.3 + a.ph)) * night;
        }
        continue;
      }
      if (a.kind === 'turtle') {
        if (d > 90) continue;
        const u = t * 0.08 + a.ph, x = a.hx + Math.cos(u) * 12, z = a.hz + Math.sin(u) * 12, yaw = Math.atan2(Math.sin(u), -Math.cos(u)) + Math.PI;
        if (lv - terrainY(x, z) < 0.6) continue;
        const sy = sea.height(x, z, t);
        e.set(0, yaw, 0); q.setFromEuler(e); v.set(x, sy - 0.12 + Math.sin(t * 0.8 + a.ph) * 0.05, z); m4.compose(v, q, s3.set(1, 1, 1));
        H.turtle.put('body', m4, white);
        const st = Math.sin(t * 1.6 + a.ph);
        for (const [sx, fz, k] of [[1, -0.3, 1], [-1, -0.3, 1], [1, 0.35, 0.5], [-1, 0.35, 0.5]]) {
          w4.copy(m4).multiply(t4.makeTranslation(sx * 0.3, -0.02, fz)).multiply(t4.makeRotationY(sx > 0 ? st * 0.5 * k : Math.PI - st * 0.5 * k));
          H.turtle.put('flipper', w4, white);
        }
        animals++;
        continue;
      }
      if (a.kind === 'octopus') {
        if (d > 60) continue;
        // on the shallow bottom: it creeps a little, rocks gently, and keeps its arms on the sand
        if (lv - terrainY(a.hx, a.hz) < 0.9 || lv - terrainY(a.hx, a.hz) > 5) continue;
        const u = t * 0.3 + a.ph, x = a.hx + Math.sin(u) * 1.5, z = a.hz + Math.cos(u * 0.7) * 1.5;
        const yaw = Math.atan2(-0.45 * Math.cos(u), 0.315 * Math.sin(u * 0.7));
        e.set(Math.sin(t * 1.2 + a.ph) * 0.05, yaw, Math.cos(t * 0.9 + a.ph) * 0.05); q.setFromEuler(e);
        v.set(x, terrainY(x, z) + 0.42, z);
        H.octopus.put('body', m4.compose(v, q, s3.set(1, 1, 1)), white);
        animals++;
        continue;
      }
      if (a.kind === 'school') {
        if (d > 45) continue;
        // a school: it wheels slowly round its place, turns together now and then (the flanks flash)
        const turn = Math.sin(t * 0.25 + a.ph), cxs = a.hx + Math.cos(t * 0.12 + a.ph) * 6, czs = a.hz + Math.sin(t * 0.12 + a.ph) * 6;
        for (let i = 0; i < a.n && nFish < NF; i++) {
          const k = hrand(`${a.seed}:${i}`), ang0 = t * (0.5 + 0.2 * turn) + k * TAU, rr = 1 + k * 2.5;
          const x = cxs + Math.cos(ang0) * rr, z = czs + Math.sin(ang0) * rr * 0.6;
          if (lv - terrainY(x, z) < 0.8 || hullAt(x, z) && false) continue;
          const yaw = ang0 + Math.PI, y = sea.height(x, z, t) - 0.5 - k * 0.8;
          e.set(0, -yaw, Math.sin(t * 3 + k * 9) * 0.3); q.setFromEuler(e); v.set(x, y, z);
          fish.setMatrixAt(nFish, m4.compose(v, q, s3.set(1.2, 1.2, 1.2)));
          const flash = Math.max(0, Math.sin(t * 1.7 + k * 3 + turn * 4)) ** 6;
          col.setRGB(0.55 + flash * 0.8, 0.65 + flash * 0.7, 0.75 + flash * 0.5);
          fishA.setXYZ(nFish, col.r, col.g, col.b); fishB.setXYZ(nFish, col.r, col.g, col.b);
          nFish++;
        }
        continue;
      }
    }
    // ---- gulls: over the islands near the eye, and behind the ship -------------------------------------------------
    {
      const lightK = clamp(1 - night * 1.2, 0, 1) * quiet * (1 + 0.6 * dusk);
      const isl = islandsNear(ex, ez, 350).slice(0, 4);
      const cap = phone ? 22 : 40;
      let n = 0;
      const put = (g, x, y, z, yaw, bank, fl) => {
        if (n >= cap) return;
        e.set(0, yaw, bank); q.setFromEuler(e); v.set(x, y, z); m4.compose(v, q, s3.set(1.5, 1.5, 1.5));
        H.gull.put('body', m4, white);
        H.gull.put('wingR', w4.copy(m4).multiply(t4.makeRotationZ(fl)), white);
        H.gull.put('wingL', w4.copy(m4).multiply(t4.makeRotationZ(-fl)), white);
        n++;
      };
      const flapOf = (g) => { const glide = Math.sin(t * 0.4 + g.fl) > -0.2; return glide ? 0.12 + Math.sin(t * 1.3 + g.fl) * 0.05 : Math.sin(t * 9 + g.fl) * 0.7; };
      isl.forEach((I, k) => {
        const m = Math.round((isl.length > 2 ? 5 : 8) * lightK * (Math.abs(I.x) < 1500 && Math.abs(I.z) < 1500 ? 1.4 : 1));
        for (let i = 0; i < m; i++) {
          const g = gulls[(k * 9 + i) % gulls.length];
          const a = g.a + t * g.w, rr = Math.min(g.r, (I.r ?? 60) * 0.8 + 10), x = I.x + Math.cos(a) * rr, z = I.z + Math.sin(a) * rr, y = lv + g.hgt + Math.sin(t * 0.3 + g.fl) * 3;
          put(g, x, y, z, -a - (g.w > 0 ? 0 : Math.PI), -g.w * 3, flapOf(g));
        }
      });
      // behind the ship, hanging on the wind over the wake
      if (bp && Math.hypot(bp.x - ex, bp.z - ez) < 200 && (bs?.u ?? 0) > 1) {
        for (let i = 0; i < Math.round(3 * lightK); i++) {
          const g = gulls[40 + i], back = 6 + i * 4 + Math.sin(t * 0.5 + i) * 2, side = Math.sin(t * 0.3 + i * 2) * 4;
          const x = bp.x + Math.sin(bp.h) * back + Math.cos(bp.h) * side, z = bp.z + Math.cos(bp.h) * back - Math.sin(bp.h) * side, y = lv + 7 + i * 1.5 + Math.sin(t * 0.7 + i) * 1;
          put(g, x, y, z, bp.h + Math.sin(t * 0.5 + i) * 0.3, Math.sin(t * 0.6 + i) * 0.3, flapOf(g) * 0.6 + 0.1);
        }
      }
      // a flock crossing high at dawn and dusk, a long line of them
      if (dusk > 0.2 && quiet > 0.5) {
        const ep = Math.floor(clock / 70), r = rnd(hrand(`${seed}:flock:${ep}`));
        if (r() < 0.8) {
          const u = (clock / 70) % 1, dir = r() * TAU, cx = ex + Math.cos(dir + 1.57) * (r() - 0.5) * 120, cz = ez + Math.sin(dir + 1.57) * (r() - 0.5) * 120;
          const along = (u - 0.5) * 520, nB = Math.min(cap - n, phone ? 9 : 16);
          for (let i = 0; i < nB; i++) {
            const row = i % 2 ? 1 : -1, k2 = Math.ceil(i / 2), g = gulls[(i + 20) % gulls.length];
            const off = k2 * 3, x = cx + Math.cos(dir) * (along - off) + Math.cos(dir + 1.57) * row * off * 0.8, z = cz + Math.sin(dir) * (along - off) + Math.sin(dir + 1.57) * row * off * 0.8;
            put(g, x, lv + 45 + Math.sin(i) * 2, z, -dir - Math.PI / 2, 0, Math.sin(t * 7 + i * 0.6) * 0.6);
          }
        }
      }
      animals += n;
    }
    // ---- the sea's bigger life, by the ship: flying fish, dolphins at the bow; a whale far off -----------------------
    const deepAt = (x, z) => lv - terrainY(x, z);
    if (bp && (bs?.u ?? 0) > 2.2 && Math.hypot(bp.x - ex, bp.z - ez) < 120) {
      const fx0 = -Math.sin(bp.h), fz0 = -Math.cos(bp.h), L = B.dims.length;
      if (t > flyAt && deepAt(bp.x, bp.z) > 15) {
        flyAt = t + 7 + Math.random() * 10;
        const side = Math.random() < 0.5 ? -1 : 1, base = [bp.x + fx0 * (L / 2 + 3) + Math.cos(bp.h) * side * 3, bp.z + fz0 * (L / 2 + 3) - Math.sin(bp.h) * side * 3];
        flies = Array.from({ length: 3 + Math.floor(Math.random() * 4) }, (_, i) => ({ x: base[0] + (Math.random() - 0.5) * 4, z: base[1] + (Math.random() - 0.5) * 4, yaw: bp.h + side * (0.4 + Math.random() * 0.5), t0: t + i * 0.15, dur: 1.8 + Math.random(), sp: 11 + Math.random() * 4, done: false }));
      }
      // dolphins: now and then (a stretch of each few minutes) two or three come to the bow
      const ep = Math.floor(clock / 200), on = hrand(`${seed}:dol:${ep}`) < 0.55 && (clock % 200) < 80 && deepAt(bp.x, bp.z) > 8;
      if (on) {
        for (let i = 0; i < 3; i++) {
          const ph = t * 2.6 + i * 2.1, side = i === 1 ? -1 : 1, lead = L / 2 + 1.5 + i * 1.6 + Math.sin(t * 0.4 + i) * 1.5, lat = side * (1.6 + B.dims.beam / 2 * 0.6 + Math.sin(t * 0.3 + i) * 0.5);
          const x = bp.x + fx0 * lead + Math.cos(bp.h) * lat, z = bp.z + fz0 * lead - Math.sin(bp.h) * lat, sy = sea.height(x, z, t);
          const arc = Math.sin(ph), y = sy - 0.5 + arc * 0.9, pitch = Math.cos(ph) * 0.6;
          e.set(pitch, bp.h, 0); q.setFromEuler(e); v.set(x, y, z); m4.compose(v, q, s3.set(1, 1, 1));
          H.dolphin.put('body', m4, white);
          H.dolphin.put('tail', w4.copy(m4).multiply(t4.makeTranslation(0, 0, 1.0)).multiply(t4.makeRotationX(Math.sin(t * 9 + i) * 0.35)), white);
          if (Math.abs(arc) < 0.12 && Math.random() < dt * 20) { for (let k = 0; k < 5; k++) splashPuff(x, sy, z); }
          animals++;
        }
      }
    }
    for (const f of flies) {
      const u = (t - f.t0) / f.dur;
      if (u < 0 || u > 1) { if (u > 1 && !f.done) { f.done = true; const x = f.x - Math.sin(f.yaw) * f.sp * f.dur, z = f.z - Math.cos(f.yaw) * f.sp * f.dur; splashPuff(x, sea.height(x, z, t), z); } continue; }
      const dd = u * f.dur * f.sp, x = f.x - Math.sin(f.yaw) * dd, z = f.z - Math.cos(f.yaw) * dd, y = sea.height(x, z, t) + Math.sin(Math.PI * u) * 1.3;
      e.set(-Math.cos(Math.PI * u) * 0.3, f.yaw, Math.sin(t * 7) * 0.08); q.setFromEuler(e); v.set(x, y, z); m4.compose(v, q, s3.set(1.4, 1.4, 1.4));
      H.flyfish.put('body', m4, white); H.flyfish.put('fins', m4, white);
      animals++;
    }
    // the whale: in each stretch of a few minutes, perhaps, far off in deep water: the back rolls up, it blows, and it
    // sounds with its fluke in the air
    {
      const ep = Math.floor(clock / 240), r = rnd(hrand(`${seed}:whale:${ep}`)), u = (clock % 240) / 40;
      let shown = false;
      if (r() < 0.6 && u < 1) {
        const dir = r() * TAU, dist = 180 + r() * 200, wx0 = ex + Math.cos(dir) * dist, wz0 = ez + Math.sin(dir) * dist, hd = r() * TAU;
        if (deepAt(wx0, wz0) > 25) {
          shown = true;
          const fx0 = -Math.sin(hd), fz0 = -Math.cos(hd), go = u * 40 * 1.5;
          const sound = clamp((u - 0.8) / 0.2, 0, 1), up = Math.sin(Math.PI * clamp(u / 0.8, 0, 1));
          for (let i = 0; i < whalePts.length; i++) {
            const k = i / (whalePts.length - 1), x = wx0 + fx0 * (go - k * 16), z = wz0 + fz0 * (go - k * 16), sy = sea.height(x, z, t);
            whalePts[i][0] = x; whalePts[i][2] = z;
            whalePts[i][1] = sy - 2.3 + up * 1.3 * Math.max(0, Math.sin(Math.PI * (0.2 + k * 0.7))) - sound * (1 - k) * 4 + sound * k * k * 5;
          }
          whale.update(whalePts);
          const Fk = whale.frames[11];
          fluke.matrixAutoUpdate = false; fluke.matrix.identity(); fluke.matrix.set(Fk.r[0], Fk.u[0], -Fk.f[0], Fk.p[0], Fk.r[1], Fk.u[1], -Fk.f[1], Fk.p[1], Fk.r[2], Fk.u[2], -Fk.f[2], Fk.p[2], 0, 0, 0, 1);
          fluke.matrix.multiply(t4.makeRotationX(-sound * 1.2)); fluke.matrixWorldNeedsUpdate = true;
          // the blow
          if (up > 0.7 && ((clock % 12) < dt * 1.5 || Math.random() < dt * 0.15)) for (let i = 0; i < 14; i++) splashPuff(whalePts[1][0], whalePts[1][1] + 2, whalePts[1][2], 7);
        }
      }
      whale.mesh.visible = shown; fluke.visible = shown;
    }
    // ---- fishing boats round the ports ---------------------------------------------------------------------------------
    boats.length = 0;
    for (const tw of townList) {
      if (!tw.pier || Math.hypot(tw.pier[0] - ex, tw.pier[1] - ez) > (phone ? 450 : 700)) continue;
      const nB = 1 + (hrand(`${seed}:boats:${tw.id}`) < 0.5 ? 1 : 0);
      for (let i = 0; i < nB; i++) {
        const k = hrand(`${seed}:boat:${tw.id}:${i}`), rr = 70 + k * 90, out = tw.out ?? [1, 0];
        const cx = tw.pier[0] + out[0] * (rr + 40), cz = tw.pier[1] + out[1] * (rr + 40);
        // it works a slow round (a stop now and then to haul its net), so it never runs aground: skip a round that does
        const w = (0.9 / rr) * (k < 0.5 ? 1 : -1), a = clock * w + k * TAU, stop = Math.sin(clock * 0.03 + k * 9) > 0.55;
        const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
        if (deepAt(x, z) < 1.4) continue;
        const yaw = Math.atan2(Math.sin(a), -Math.cos(a)) * (w > 0 ? 1 : -1) + (w > 0 ? 0 : Math.PI);
        const sy = sea.height(x, z, t);
        e.set(Math.sin(t * 0.9 + k * 5) * 0.05, -a + (w > 0 ? Math.PI : 0), Math.sin(t * 0.7 + k * 3) * 0.07); q.setFromEuler(e); v.set(x, sy - 0.08, z); m4.compose(v, q, s3.set(1, 1, 1));
        H.boat.put('hull', m4, white); H.boat.put('sail', stop ? w4.copy(m4).multiply(t4.makeScale(1, 0.4, 0.6)) : m4, white);
        boats.push([x, z, -a + (w > 0 ? Math.PI : 0)]);
        animals++;
      }
    }
    fish.count = nFish; fish.visible = nFish > 0; fish.instanceMatrix.needsUpdate = true; fishA.needsUpdate = true; fishB.needsUpdate = true;
    for (let i = nGlow; i < NG; i++) gA[i] = 0;
    gGeo.attributes.position.needsUpdate = true; gGeo.attributes.aA.needsUpdate = true; glows.visible = nGlow > 0;
    for (const h of Object.values(H)) h.end();
    for (const h of Object.values(Q)) h.end();
    stats.animals = animals + nFish + nGlow;
    lastClock = clock;
  }
  const boats = [];
  // a splash for the life (its own few drops, no fx pool needed): spray made of the shore's splash when one is given
  let splashFn = null;
  function splashPuff(x, y, z, k = 1) { splashFn?.(x, y, z, k); }
  return {
    group, update,
    /** Where a splash is drawn (the world's shore spray): fn(x, y, z, k). */
    setSplash(fn) { splashFn = fn; },
    /** The fishing boats' hulls as the walker's capsules. */
    hulls() { return boats.map(([x, z, h]) => { const bx = -Math.sin(h), bz = -Math.cos(h); return [x - bx * 1.6, z - bz * 1.6, x + bx * 1.6, z + bz * 1.6, 0.9]; }); },
    set visible(on) { group.visible = !!on; },
    get visible() { return group.visible; },
    get stats() { return { ...stats }; },
    setScale(h, fov) { gMat.uniforms.uScale.value = h / (2 * Math.tan((fov * Math.PI) / 360)); },
  };
}
