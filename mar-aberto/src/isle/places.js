// The things that stand on the islands, in the videos' shapes at a size one walks on: the lighthouse on the home
// island's north-east hill (its lamp glowing, its beam turning at dusk and at night), the fire ring with its logs to sit
// on where the two arrive, and each island's pier (planks on beams, posts down into the sea, bollards, a crate and a
// coil of rope, a lamp at its end and a flag that streams downwind). Each is one merged mesh with the golden hour's
// and the day's colours, plus the parts that glow; the lamps light up with the night (`setLamps`).
import { groundY, windAt } from '../world/island.js';
import { LOOKS } from './looks.js';
import { lighthouseOf, FIRE } from './layout.js';

const P = LOOKS.golden, D = LOOKS.day;
const pair = (k) => [P[k], D[k]];

let softTex = null;
/** A soft round glow (an additive sprite) round a lamp: the bloom the videos have, without a bloom pass. */
export function glowSprite(T, color, size, opacity = 0.8, { fog = true } = {}) {
  if (!softTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    softTex = new T.CanvasTexture(c); softTex.colorSpace = T.SRGBColorSpace;
  }
  const sp = new T.Sprite(new T.SpriteMaterial({ map: softTex, color, transparent: true, opacity, depthWrite: false, blending: T.AdditiveBlending, fog }));
  sp.scale.set(size, size, 1);
  return sp;
}

/**
 * parts() that merges as it goes: each piece is moved into place and written into one growing buffer the moment it is
 * added, so a town built a little a frame never pays for one long merge at the end. The same calls as parts (add, box,
 * span, cyl, m4, bevelBox, geometry, mesh); a chamfered box of a size already made is reused, not extruded again.
 */
export function stream(kit) {
  const T = kit.T, base = parts(kit), cache = new Map(), cols = new Map();
  // positions, normals, the ink's smoothed normals (each piece's own: kit.outline then has nothing left to do), colours
  let cap = 4096, n = 0;
  const A = { pos: new Float32Array(cap * 3), nor: new Float32Array(cap * 3), sm: new Float32Array(cap * 3), ca: new Float32Array(cap * 3), cb: new Float32Array(cap * 3) };
  const grow = (need) => {
    if (need <= cap) return;
    while (cap < need) cap *= 2;
    for (const k of Object.keys(A)) { const a = new Float32Array(cap * 3); a.set(A[k].subarray(0, n * 3)); A[k] = a; }
  };
  const colOf = (c) => { const k = Array.isArray(c) ? `${c[0]}|${c[1]}` : String(c); let v = cols.get(k); if (!v) { const [a, b] = Array.isArray(c) ? c : [c, c], A = new T.Color(a), B = new T.Color(b); v = [A.r, A.g, A.b, B.r, B.g, B.b]; cols.set(k, v); } return v; };
  const nm = new T.Matrix3(), e = new Float32Array(16);
  /** Writes a non-indexed geometry's positions and normals (P, N) moved by m, painted c. */
  function put(P, N, S, m, c) {
    const k = P.length / 3, [ar, ag, ab, br, bg, bb] = colOf(c);
    grow(n + k);
    const { pos, nor, sm, ca, cb } = A;
    e.set(m.elements); nm.getNormalMatrix(m); const q = nm.elements;
    for (let i = 0, o = n * 3; i < k * 3; i += 3, o += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      pos[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const nx = N[i], ny = N[i + 1], nz = N[i + 2];
      let ux = q[0] * nx + q[3] * ny + q[6] * nz, uy = q[1] * nx + q[4] * ny + q[7] * nz, uz = q[2] * nx + q[5] * ny + q[8] * nz;
      const l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
      nor[o] = ux; nor[o + 1] = uy; nor[o + 2] = uz;
      const sx = S[i], sy = S[i + 1], sz = S[i + 2];
      ux = q[0] * sx + q[3] * sy + q[6] * sz; uy = q[1] * sx + q[4] * sy + q[7] * sz; uz = q[2] * sx + q[5] * sy + q[8] * sz;
      const ls = Math.hypot(ux, uy, uz) || 1; sm[o] = ux / ls; sm[o + 1] = uy / ls; sm[o + 2] = uz / ls;
      ca[o] = ar; ca[o + 1] = ag; ca[o + 2] = ab; cb[o] = br; cb[o + 1] = bg; cb[o + 2] = bb;
    }
    n += k;
  }
  const flat = (geo) => {
    const g = geo.index ? geo.toNonIndexed() : geo; g.computeVertexNormals();
    const P = g.attributes.position.array, N = g.attributes.normal.array, S = new Float32Array(N.length), at = new Map();
    // the corners at one place share the mean of their faces' normals
    for (let i = 0; i < P.length; i += 3) { const key = `${Math.round(P[i] * 500)},${Math.round(P[i + 1] * 500)},${Math.round(P[i + 2] * 500)}`; let v = at.get(key); if (!v) at.set(key, (v = [0, 0, 0, []])); v[0] += N[i]; v[1] += N[i + 1]; v[2] += N[i + 2]; v[3].push(i); }
    for (const [x, y, z, list] of at.values()) { const l = Math.hypot(x, y, z) || 1; for (const i of list) { S[i] = x / l; S[i + 1] = y / l; S[i + 2] = z / l; } }
    return [P, N, S];
  };
  const api = {
    m4: base.m4, bevelBox: base.bevelBox,
    /** How many vertices so far (a parts list's length stands for "anything in it"). */
    list: { get length() { return n; } },
    add(geo, m, c) { const [P, N, S] = flat(geo); put(P, N, S, m, c); return api; },
    /** A piece made once by `make()` and kept under `key`, put in place by m (a plain box of a block, a crate). */
    shape(key, make, m, c) { let g = cache.get(key); if (!g) { g = flat(make()); cache.set(key, g); } put(g[0], g[1], g[2], m, c); return api; },
    box(w, h, d, x, y, z, c, ry = 0) {
      const k = `${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)}`;
      let g = cache.get(k);
      if (!g) { g = flat(base.bevelBox(w, h, d)); cache.set(k, g); }
      put(g[0], g[1], g[2], base.m4(x, y + h / 2, z, ry), c);
      return api;
    },
    span(x0, y0, z0, x1, y1, z1, c) { return api.add(base.bevelBox(x1 - x0, y1 - y0, z1 - z0), base.m4((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), c); },
    cyl(rt, rb, h, seg, x, y, z, c, rx = 0, rz = 0) { return api.shape(`cyl:${rt},${rb},${h},${seg}`, () => new T.CylinderGeometry(rt, rb, h, seg), base.m4(x, y + h / 2, z, 0, rx, rz), c); },
    geometry() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(A.pos.slice(0, n * 3), 3));
      g.setAttribute('normal', new T.BufferAttribute(A.nor.slice(0, n * 3), 3));
      g.setAttribute('colA', new T.BufferAttribute(A.ca.slice(0, n * 3), 3));
      g.setAttribute('colB', new T.BufferAttribute(A.cb.slice(0, n * 3), 3));
      g.setAttribute('aSmooth', new T.BufferAttribute(A.sm.slice(0, n * 3), 3));
      g.computeBoundingSphere();
      return g;
    },
    mesh(name, { ink = true, flat: fl = true } = {}) {
      const mesh = new T.Mesh(api.geometry(), kit.dual({ flat: fl }));
      mesh.name = name;
      kit.shadow(mesh);
      if (ink) kit.outline(mesh);
      return mesh;
    },
  };
  return api;
}

/** A list of parts, merged into one mesh with golden and day colours. */
export function parts(kit) {
  const T = kit.T, list = [];
  const m4 = (x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz));
  const col = (c) => (Array.isArray(c) ? c : [c, c]);
  // a box with every edge chamfered: nothing here is a raw cube
  const bevelBox = (w, h, d, bev = 0.07) => {
    const b = Math.min(bev, Math.min(w, h, d) * 0.22);
    const sh = new T.Shape();
    const hw = w / 2 - b, hd = d / 2 - b;
    sh.moveTo(-hw, -hd); sh.lineTo(hw, -hd); sh.lineTo(hw, hd); sh.lineTo(-hw, hd); sh.lineTo(-hw, -hd);
    const g = new T.ExtrudeGeometry(sh, { depth: Math.max(0.001, h - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: 1 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, b - h / 2, 0);
    g.deleteAttribute('uv');
    return g;
  };
  const api = {
    m4, list,
    add(geo, m, c) { const g = geo.index ? geo.toNonIndexed() : geo; if (g.attributes.uv) g.deleteAttribute('uv'); g.computeVertexNormals(); kit.paint(g, ...col(c)); list.push([g, m]); return api; },
    /** A box w by h by d whose bottom middle is at (x, y, z), turned by ry. */
    box(w, h, d, x, y, z, c, ry = 0) { return api.add(bevelBox(w, h, d), m4(x, y + h / 2, z, ry), c); },
    /** A box between two corners (x0, y0, z0) and (x1, y1, z1). */
    span(x0, y0, z0, x1, y1, z1, c) { return api.add(bevelBox(x1 - x0, y1 - y0, z1 - z0), m4((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), c); },
    bevelBox,
    cyl(rt, rb, h, seg, x, y, z, c, rx = 0, rz = 0) { return api.add(new T.CylinderGeometry(rt, rb, h, seg), m4(x, y + h / 2, z, 0, rx, rz), c); },
    geometry() { const g = kit.merge(list); g.computeBoundingSphere(); return g; },
    mesh(name, { ink = true, flat = true } = {}) {
      const mesh = new T.Mesh(api.geometry(), kit.dual({ flat }));
      mesh.name = name;
      kit.shadow(mesh);
      if (ink) kit.outline(mesh);
      return mesh;
    },
  };
  return api;
}

const WOOD = { plankA: ['#a8765a', '#c89a72'], plankB: ['#946650', '#b4886a'], post: ['#6e4a3a', '#8a6252'], crate: ['#b98b5a', '#d2a878'], rope: ['#d8c8a0', '#efe6d0'], iron: ['#3a3846', '#4a4c66'] };

/**
 * A flag on a pole: a cloth of `w` by `h` metres whose free end streams downwind and ripples, CPU animated (a few dozen
 * vertices). `group` is placed at the pole's top in the world; `update(t, wind)` turns and ripples it.
 */
export function createFlag(kit, { w = 1.1, h = 0.7, color = ['#ff6f61', '#ff5a6a'], pennant = false, nu = 10, nv = 3 } = {}) {
  const T = kit.T;
  const group = new T.Group();
  const pos = new Float32Array((nu + 1) * (nv + 1) * 3), idx = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j, b = (i + 1) * (nv + 1) + j;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  kit.paint(geo, color[0], color[1]);
  const mat = kit.make({ dual: true, side: T.DoubleSide });
  const mesh = new T.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  group.add(mesh);
  let yaw = 0;
  function update(t, wind) {
    const sp = Math.hypot(wind[0], wind[1]);
    // the cloth points the way the air goes
    const want = Math.atan2(-wind[1], wind[0]);
    let d = want - yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    yaw += d * 0.05;
    group.rotation.y = yaw;
    const lift = Math.min(1, sp / 6), droop = 1 - lift;
    const k = 5.5 / w, om = 2.2 + sp * 0.32;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = i / nu, v = j / nv, o = (i * (nv + 1) + j) * 3;
      const hh = pennant ? h * (1 - u) : h;
      const y0 = -v * hh - (pennant ? 0 : 0);
      let x = u * w, y = pennant ? -v * hh + (hh - h) * -0.5 * 0 : y0;
      if (pennant) y = (v - 0.5) * hh;
      // droop: the free end falls as the wind dies
      const fall = droop * u;
      const ang = fall * 1.3;
      const xx = x * Math.cos(ang), yy = y - x * Math.sin(ang);
      const wave = Math.sin(k * x - om * t + v * 0.6) * 0.12 * (0.3 + u) * (0.4 + lift) * w;
      pos[o] = xx; pos[o + 1] = yy; pos[o + 2] = wave;
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  }
  update(0, [3, 0]);
  return { group, mesh, update, dispose() { geo.dispose(); } };
}

// ---- the lighthouse -------------------------------------------------------------------------------------------
export function createLighthouse(kit, isl) {
  const T = kit.T;
  const group = new T.Group(); group.name = 'lighthouse';
  const { at: [x, z] } = lighthouseOf(isl), S = 3.6;
  let g = Infinity;
  for (let a = 0; a < 6.28; a += 0.5) g = Math.min(g, groundY(x + Math.cos(a) * 2.6, z + Math.sin(a) * 2.6));
  g -= 0.1;
  const wall = pair('wall'), roof = pair('roof'), stone = ['#c9b8cf', '#b8c4ff'], wood = ['#9a6a4c', '#c08a5e'];
  const B = parts(kit);
  B.cyl(0.8 * S, 0.84 * S, 0.12 * S, 16, x, g - 0.3, z, stone);
  B.cyl(0.48 * S, 0.72 * S, 3.4 * S, 16, x, g, z, wall);
  for (const h of [1.0, 2.3]) {
    const r = 0.72 - 0.24 * (h / 3.4) + 0.03;
    B.cyl((r - 0.035) * S, r * S, 0.38 * S, 16, x, g + (h - 0.19) * S, z, roof);
  }
  B.cyl(0.74 * S, 0.62 * S, 0.14 * S, 16, x, g + 3.4 * S, z, roof);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    B.cyl(0.035 * S, 0.035 * S, 0.72 * S, 5, x + Math.cos(a) * 0.46 * S, g + 3.54 * S, z + Math.sin(a) * 0.46 * S, roof);
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    B.cyl(0.012 * S, 0.012 * S, 0.22 * S, 4, x + Math.cos(a) * 0.7 * S, g + 3.54 * S, z + Math.sin(a) * 0.7 * S, roof);
  }
  B.add(new T.TorusGeometry(0.7 * S, 0.012 * S, 4, 32), B.m4(x, g + 3.76 * S, z, 0, Math.PI / 2), roof);
  B.add(new T.ConeGeometry(0.66 * S, 0.72 * S, 16), B.m4(x, g + 4.62 * S, z), roof);
  B.add(new T.SphereGeometry(0.09 * S, 8, 6), B.m4(x, g + 5.0 * S, z), roof);
  const face = Math.atan2(4, -3.5);
  const at = (r) => [x + Math.cos(face) * r, z + Math.sin(face) * r];
  {
    const [dx, dz] = at(0.71 * S);
    B.add(B.bevelBox(1.3, 2.3, 0.3), B.m4(dx, g + 1.15, dz, -face + Math.PI / 2), wood);
  }
  const mesh = B.mesh('lighthouse');
  group.add(mesh);
  // the windows: glass that glows at night
  const W = parts(kit);
  for (const h of [5.2, 9.0]) { const r = (0.72 - 0.24 * (h / S / 3.4)) * S; const [wx, wz] = at(r); W.add(W.bevelBox(0.7, 1.0, 0.3), W.m4(wx, g + h, wz, -face + Math.PI / 2), ['#3a3a52', '#46507a']); }
  const win = new T.Mesh(W.geometry(), kit.make({ dual: true, lamp: true, flat: true }));
  group.add(win);

  const lampMat = new T.MeshBasicMaterial({ color: new T.Color() });
  const lamp = new T.Mesh(new T.SphereGeometry(0.36 * S, 16, 10), lampMat);
  lamp.position.set(x, g + 3.9 * S, z);
  group.add(lamp);
  const lampGlow = glowSprite(T, '#ffd27a', 9, 0.8, { fog: false }); lampGlow.position.copy(lamp.position);
  group.add(lampGlow);
  const beamGeo = new T.ConeGeometry(1.5 * S, 11 * S, 20, 1, true);
  beamGeo.translate(0, -5.5 * S, 0);
  beamGeo.rotateZ(Math.PI / 2);
  const beamMat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
    uniforms: { uColor: { value: new T.Color('#ffd27a') }, uOpacity: { value: 0.08 }, uLen: { value: 11 * S } },
    vertexShader: 'uniform float uLen; varying float vX; varying vec3 vN, vV; void main() { vX = position.x / uLen; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = mv.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uColor; uniform float uOpacity; varying float vX; varying vec3 vN, vV; void main() { float f = abs(dot(normalize(vN), normalize(-vV))); gl_FragColor = vec4(uColor * uOpacity * pow(f, 1.5) * pow(1.0 - clamp(vX, 0.0, 1.0), 1.6), 1.0);\n#include <colorspace_fragment>\n}',
  });
  const beam = new T.Group();
  beam.position.copy(lamp.position);
  for (const turn of [0, Math.PI]) { const b = new T.Mesh(beamGeo, beamMat); b.rotation.y = turn; b.frustumCulled = false; beam.add(b); }
  group.add(beam);
  return {
    group, mesh, base: g, top: g + 5.1 * S, lampPos: lamp.position.clone(),
    circle: [x, z, 0.74 * S],
    light: { pos: lamp.position.clone(), power: 60, range: 60 },
    setLook(L, lamps) {
      lampMat.color.set(L.lamp).multiplyScalar(0.9 + 0.8 * lamps);
      lampGlow.material.color.set(L.lamp); lampGlow.material.opacity = 0.25 + 0.7 * Math.max(L.halo, lamps);
      lampGlow.scale.setScalar(9 + 22 * lamps);
      beamMat.uniforms.uColor.value.set(L.lamp); beamMat.uniforms.uOpacity.value = L.beam;
      beam.visible = L.beam > 0.002;
    },
    update(t) { beam.rotation.y = t * 0.5; },
    dispose() { mesh.geometry.dispose(); win.geometry.dispose(); lamp.geometry.dispose(); beamGeo.dispose(); lampMat.dispose(); beamMat.dispose(); lampGlow.material.dispose(); },
  };
}

// ---- the fire ring --------------------------------------------------------------------------------------------
export function createFire(kit, at = FIRE.at) {
  const T = kit.T;
  const group = new T.Group(); group.name = 'fire';
  const [x, z] = at, y = groundY(x, z) ?? 2.4;
  const B = parts(kit);
  const stone = ['#b9a7c9', '#a8b8ff'], stoneD = ['#9a8aaa', '#8a9ae0'], bark = ['#8a5a44', '#a86e4e'], cut = ['#e0b884', '#f0cc98'], ash = ['#4a4048', '#5a5464'];
  // the stones round the hearth
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2, r = FIRE.r;
    const g = new T.DodecahedronGeometry(0.2 + (i % 3) * 0.03, 0);
    B.add(g, B.m4(x + Math.cos(a) * r, y + 0.06, z + Math.sin(a) * r, a, 0.3 * i, 0, 1.1, 0.7, 1), i % 2 ? stone : stoneD);
  }
  B.cyl(FIRE.r * 0.85, FIRE.r * 0.9, 0.05, 10, x, y - 0.01, z, ash);
  // the wood in the hearth, leaning together
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    B.add(new T.CylinderGeometry(0.05, 0.06, 0.8, 5), B.m4(x + Math.cos(a) * 0.18, y + 0.25, z + Math.sin(a) * 0.18, -a, 0, 0.55, 1, 1, 1).multiply(new T.Matrix4().makeRotationZ(0)), bark);
  }
  // three logs to sit on, round the north, east and west (the south is open: the two come from there)
  const seats = [];
  for (const a of [-Math.PI / 2, -Math.PI / 2 + 2.2, -Math.PI / 2 - 2.2]) {
    const sx = x + Math.cos(a) * FIRE.seats, sz = z + Math.sin(a) * FIRE.seats, sy = groundY(sx, sz) ?? y;
    const yaw = -a + Math.PI / 2;
    const log = new T.CylinderGeometry(0.22, 0.24, 1.9, 9); log.rotateZ(Math.PI / 2);
    B.add(log, B.m4(sx, sy + 0.2, sz, yaw), bark);
    for (const e of [-0.95, 0.95]) {
      const cap = new T.CylinderGeometry(0.2, 0.2, 0.02, 9); cap.rotateZ(Math.PI / 2);
      B.add(cap, B.m4(sx + Math.cos(yaw) * e, sy + 0.2, sz - Math.sin(yaw) * e, yaw), cut);
    }
    seats.push({ pos: [sx, sy + 0.44, sz], yaw: Math.atan2(sx - x, sz - z) });
  }
  const mesh = B.mesh('fire-ring');
  group.add(mesh);
  // the flames: three cones of the fire's colours, flickering; embers and a glow
  const flames = [];
  const fm = [new T.MeshBasicMaterial({ color: new T.Color('#ff7a2a') }), new T.MeshBasicMaterial({ color: new T.Color('#ffb02e') }), new T.MeshBasicMaterial({ color: new T.Color('#fff0a0') })];
  [[0.3, 0.75, 0], [0.22, 0.6, 1], [0.12, 0.42, 2]].forEach(([r, h, k], i) => {
    const f = new T.Mesh(new T.ConeGeometry(r, h, 6), fm[k]);
    f.position.set(x + (i - 1) * 0.05, y + 0.12 + h / 2, z + (i % 2) * 0.05);
    group.add(f); flames.push([f, h, i]);
  });
  const glow = glowSprite(T, '#ff9a40', 3.2, 0.6, { fog: false }); glow.position.set(x, y + 0.6, z);
  group.add(glow);
  let lampK = 0;
  return {
    group, mesh, seats, circle: [x, z, FIRE.r + 0.25],
    logs: seats.map((s) => [s.pos[0], s.pos[2], 0.55]),
    light: { pos: new T.Vector3(x, y + 0.9, z), power: 18, range: 14, color: '#ff9a50' },
    setLook(L, lamps) { lampK = lamps; glow.material.opacity = 0.25 + 0.55 * lamps; glow.scale.setScalar(2.4 + 4 * lamps); },
    update(t) {
      for (const [f, h, i] of flames) {
        const k = 0.85 + 0.18 * Math.sin(t * (9 + i * 3) + i) + 0.08 * Math.sin(t * 23 + i * 2);
        f.scale.set(1 + 0.08 * Math.sin(t * 7 + i), k, 1 + 0.08 * Math.cos(t * 6 + i));
        f.position.y = y + 0.12 + (h * k) / 2;
        f.rotation.y = t * (0.6 + i * 0.3);
      }
      glow.material.opacity = (0.25 + 0.55 * lampK) * (0.9 + 0.1 * Math.sin(t * 13));
    },
    dispose() { mesh.geometry.dispose(); for (const [f] of flames) f.geometry.dispose(); for (const m of fm) m.dispose(); glow.material.dispose(); },
  };
}

// ---- a pier -----------------------------------------------------------------------------------------------------
/** How far across a pier's end its ladder stands (m, + towards the flag's side): world.ladderAt reads the same. */
export const LADDER_ACROSS = 0.55;
/** An island's pier (island.js `dock`): drawn in its own frame, along +x from the island's middle. */
const PIERS = new WeakMap();
/** The pier's planks, beams, posts, crate, rope, lamp post and flag pole, in its own frame from its landing: shared. */
function pierGeometry(kit, len, top, half) {
  const T = kit.T;
  if (!PIERS.has(kit)) PIERS.set(kit, new Map());
  const key = `${len.toFixed(2)}:${top}:${half}`, cache = PIERS.get(kit);
  if (cache.has(key)) return cache.get(key);
  const B = parts(kit);
  let i = 0;
  for (let a = 0; a < len - 0.2; a += 0.52, i++) B.span(a, top - 0.12, -half, a + 0.46, top, half, i % 3 === 1 ? WOOD.plankB : WOOD.plankA);
  for (const s of [-1, 1]) B.span(0, top - 0.36, s * (half - 0.35) - 0.12, len, top - 0.12, s * (half - 0.35) + 0.12, WOOD.post);
  for (let a = 1.5; a <= len - 0.1; a += 3.2) for (const s of [-1, 1]) {
    const end = a > len - 3.3;
    B.cyl(0.15, 0.17, (end ? 0.6 : 0) + top + 3.2, 7, a, -3.2, s * (half + 0.05), WOOD.post);
  }
  // the ladder down the end into the water: two rails from under the low tide up past the deck as handholds,
  // bent over onto the planks, and a rung every 30 cm
  {
    const x = len + 0.07, z0 = LADDER_ACROSS - 0.22, z1 = LADDER_ACROSS + 0.22, foot = -2.6;
    for (const z of [z0, z1]) {
      B.span(x - 0.035, foot, z - 0.035, x + 0.035, top + 0.8, z + 0.035, WOOD.post);
      B.span(x - 0.42, top + 0.73, z - 0.035, x + 0.035, top + 0.8, z + 0.035, WOOD.post);
      B.span(x - 0.42, top, z - 0.035, x - 0.35, top + 0.8, z + 0.035, WOOD.post);
    }
    for (let y = foot + 0.4; y < top - 0.05; y += 0.3) B.span(x - 0.03, y - 0.025, z0, x + 0.03, y + 0.025, z1, WOOD.plankA);
  }
  B.box(0.8, 0.6, 0.6, len - 1.3, top, -0.6, WOOD.crate, 0.3);
  B.add(new T.TorusGeometry(0.28, 0.09, 5, 12), B.m4(len - 1.6, top + 0.09, 0.7, 0, Math.PI / 2), WOOD.rope);
  const lampAt = [len - 0.5, -(half - 0.2)], flagAt = [len - 0.5, half - 0.2];
  B.cyl(0.06, 0.08, 2.7, 6, lampAt[0], top, lampAt[1], WOOD.post);
  B.span(lampAt[0] - 0.04, top + 2.62, lampAt[1] - 0.04, lampAt[0] + 0.04, top + 2.7, lampAt[1] + 0.5, WOOD.post);
  B.cyl(0.12, 0.09, 0.08, 8, lampAt[0], top + 2.42, lampAt[1] + 0.46, WOOD.iron);
  B.cyl(0.04, 0.06, 5.2, 6, flagAt[0], top, flagAt[1], ['#e8e0d0', '#ffffff']);
  B.add(new T.SphereGeometry(0.08, 8, 6), B.m4(flagAt[0], top + 5.25, flagAt[1]), ['#ffd27a', '#ffe066']);
  const geo = B.geometry();
  kit.smoothNormals(geo);
  const out = { geo, lampAt, flagAt };
  cache.set(key, out);
  return out;
}

/** An island's pier (island.js `dock`): drawn in its own frame, along +x from the island's middle. */
export function createPier(kit, isl, { flagColor } = {}) {
  const T = kit.T;
  const p = isl.dock;
  const group = new T.Group(); group.name = `pier-${isl.id}`;
  group.position.set(p.x, 0, p.z);
  group.rotation.y = -p.a;
  const top = p.y, half = p.half;
  const G = pierGeometry(kit, p.d1 - p.d0, top, half);
  const inner = new T.Group(); inner.position.x = p.d0; group.add(inner);
  const mesh = new T.Mesh(G.geo, kit.dual({ flat: true }));
  mesh.name = `pier-${isl.id}`;
  kit.shadow(mesh); kit.outline(mesh);
  inner.add(mesh);
  const lampAt = [p.d0 + G.lampAt[0], G.lampAt[1]], flagAt = [p.d0 + G.flagAt[0], G.flagAt[1]];
  // the lantern: glass that glows, and its halo
  const lanternMat = new T.MeshBasicMaterial({ color: new T.Color('#ffd27a') });
  if (!G.lantern) G.lantern = new T.CylinderGeometry(0.09, 0.11, 0.24, 6);
  const lantern = new T.Mesh(G.lantern, lanternMat);
  lantern.position.set(lampAt[0], top + 2.28, lampAt[1] + 0.46);
  group.add(lantern);
  const halo = glowSprite(T, '#ffc46a', 2.2, 0, { fog: false });
  halo.position.copy(lantern.position);
  let haloK = 0, haloFade = 1;
  group.add(halo);
  group.updateMatrixWorld(true);
  const flag = createFlag(kit, { color: flagColor ?? ['#ff6f61', '#ff5a6a'] });
  const flagWorld = new T.Vector3(flagAt[0], top + 5.1, flagAt[1]).applyMatrix4(group.matrixWorld);
  flag.group.position.copy(flagWorld);
  const lightPos = new T.Vector3().copy(lantern.position).applyMatrix4(group.matrixWorld);
  return {
    group, flag, mesh,
    light: { pos: lightPos, power: 10, range: 16, color: '#ffc070' },
    lampWorld: lightPos,
    /** Lamp posts as walker circles, in the world. */
    circles: [lampAt, flagAt].map(([a, c]) => { const v = new T.Vector3(a, 0, c).applyMatrix4(group.matrixWorld); return [v.x, v.z, 0.12]; }),
    setLook(L, lamps) {
      lanternMat.color.set(L.lamp).multiplyScalar(0.5 + 1.1 * lamps);
      haloK = lamps; halo.material.opacity = 0.85 * lamps * haloFade; halo.scale.setScalar(1.6 + 2.8 * lamps);
    },
    /** How much of the lamp's halo the haze lets through (1 clear, 0 lost in fog). */
    fade(k) { haloFade = k; halo.material.opacity = 0.85 * haloK * k; },
    update(t) { flag.update(t, windAt(flagWorld.x, flagWorld.z, t)); },
    dispose() { flag.dispose(); lanternMat.dispose(); halo.material.dispose(); flag.mesh.material.dispose(); },
  };
}
