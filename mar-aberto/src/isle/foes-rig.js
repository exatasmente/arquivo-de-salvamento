// The pieces the creatures are made of, shared by the foes and the ordinary life:
//   - `createTube`: a body along a spine (a shark, a serpent, an arm of the squid, a tail), bent each frame on the CPU
//     from the spine's points, so it swims as one smooth thing; its ink follows the bend.
//   - `createHerd`: many animals of one build as instanced parts (a body, a head, the legs, the tail…): each animal
//     writes the matrix of each of its parts, the whole herd is one draw call (and one ink) per part.
//   - `createShades`: the dark shapes of what swims under the surface, soft blobs laid on the water (the sea is
//     opaque: through it one sees a shadow first, then the body as it comes up).
//   - `follow`: a chain of points that trails its head (a spine that follows the leader, with a swim wave on it).
import { inkCount } from './foes-fx.js';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const ang = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
export const seg = (u, a, b) => ease((u - a) / (b - a));
export const hrand = (s) => { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 100000) / 100000; };
/** A small seeded generator. */
export function rnd(seed) { let a = (Math.floor(seed * 4294967296) ^ 0x9e3779b9) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---- a tube along a spine ----------------------------------------------------------------------------------------------

/**
 * A body round a spine of `rings` points. `profile(s)` → [rx, ry] (s 0 at the head, 1 at the tail; rx across, ry up);
 * `paint(s, a)` → [past hex, day hex] for the ring point at angle a (0 to the right, π/2 up, 3π/2 the belly). `update(pts,
 * ups)`: pts [[x, y, z] …] head to tail (world), ups the up of each ring ([x, y, z], optional: else world up).
 */
export function createTube(kit, { rings = 16, seg: ns = 8, profile, paint, flat = false, name = 'tube', ink = true, shadow = true }) {
  const T = kit.T;
  const nv = rings * ns + 2;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), ca = new Float32Array(nv * 3), cb = new Float32Array(nv * 3);
  const idx = [];
  const cA = new T.Color(), cB = new T.Color();
  const prof = [];
  for (let r = 0; r < rings; r++) {
    const s = r / (rings - 1);
    prof.push(profile(s));
    for (let k = 0; k < ns; k++) {
      const a = (k / ns) * Math.PI * 2, [A, B] = paint(s, a), i = r * ns + k;
      cA.set(A); cB.set(B ?? A);
      ca.set([cA.r, cA.g, cA.b], i * 3); cb.set([cB.r, cB.g, cB.b], i * 3);
    }
  }
  const head = rings * ns, tail = head + 1;
  { const [A, B] = paint(0, Math.PI / 2); cA.set(A); cB.set(B ?? A); ca.set([cA.r, cA.g, cA.b], head * 3); cb.set([cB.r, cB.g, cB.b], head * 3); }
  { const [A, B] = paint(1, Math.PI / 2); cA.set(A); cB.set(B ?? A); ca.set([cA.r, cA.g, cA.b], tail * 3); cb.set([cB.r, cB.g, cB.b], tail * 3); }
  for (let r = 0; r + 1 < rings; r++) for (let k = 0; k < ns; k++) {
    const a = r * ns + k, b = r * ns + ((k + 1) % ns), c = (r + 1) * ns + k, d = (r + 1) * ns + ((k + 1) % ns);
    idx.push(a, b, c, b, d, c);
  }
  for (let k = 0; k < ns; k++) { idx.push(head, (k + 1) % ns, k); idx.push(tail, (rings - 1) * ns + k, (rings - 1) * ns + ((k + 1) % ns)); }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('normal', new T.BufferAttribute(nor, 3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('aSmooth', new T.BufferAttribute(nor, 3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('colA', new T.BufferAttribute(ca, 3)); geo.setAttribute('colB', new T.BufferAttribute(cb, 3));
  geo.setIndex(idx);
  geo.boundingSphere = new T.Sphere(new T.Vector3(), 1e6);
  const mesh = new T.Mesh(geo, kit.dual({ flat }));
  mesh.name = name; mesh.frustumCulled = false;
  if (shadow) mesh.castShadow = true;
  if (ink) kit.outline(mesh);
  // (the ink's hull shares the geometry and reads aSmooth: written each frame with the normals)
  const frames = Array.from({ length: rings }, () => ({ p: [0, 0, 0], f: [0, 0, -1], r: [1, 0, 0], u: [0, 1, 0] }));
  const cos = [], sin = [];
  for (let k = 0; k < ns; k++) { cos.push(Math.cos((k / ns) * Math.PI * 2)); sin.push(Math.sin((k / ns) * Math.PI * 2)); }
  function update(pts, ups = null, scale = 1) {
    const n = pts.length;
    for (let r = 0; r < rings; r++) {
      // the ring's place along the given points (they may be fewer than the rings)
      const u = (r / (rings - 1)) * (n - 1), i0 = Math.min(n - 2, Math.floor(u)), k = u - i0;
      const a = pts[i0], b = pts[i0 + 1], F = frames[r];
      F.p[0] = a[0] + (b[0] - a[0]) * k; F.p[1] = a[1] + (b[1] - a[1]) * k; F.p[2] = a[2] + (b[2] - a[2]) * k;
      let fx = a[0] - b[0], fy = a[1] - b[1], fz = a[2] - b[2]; const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
      let ux = 0, uy = 1, uz = 0;
      if (ups) { const U0 = ups[i0], U1 = ups[i0 + 1]; ux = U0[0] + (U1[0] - U0[0]) * k; uy = U0[1] + (U1[1] - U0[1]) * k; uz = U0[2] + (U1[2] - U0[2]) * k; }
      // right = f × up, then up = right × f
      let rx = fy * uz - fz * uy, ry = fz * ux - fx * uz, rz = fx * uy - fy * ux; const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
      const qx = ry * fz - rz * fy, qy = rz * fx - rx * fz, qz = rx * fy - ry * fx;
      F.f[0] = fx; F.f[1] = fy; F.f[2] = fz; F.r[0] = rx; F.r[1] = ry; F.r[2] = rz; F.u[0] = qx; F.u[1] = qy; F.u[2] = qz;
      const [RX, RY] = prof[r];
      for (let j = 0; j < ns; j++) {
        const o = (r * ns + j) * 3, c = cos[j] * RX * scale, s = sin[j] * RY * scale;
        pos[o] = F.p[0] + rx * c + qx * s; pos[o + 1] = F.p[1] + ry * c + qy * s; pos[o + 2] = F.p[2] + rz * c + qz * s;
        let nx = rx * cos[j] / (RX || 1) + qx * sin[j] / (RY || 1), ny = ry * cos[j] / (RX || 1) + qy * sin[j] / (RY || 1), nz = rz * cos[j] / (RX || 1) + qz * sin[j] / (RY || 1);
        const nl = Math.hypot(nx, ny, nz) || 1; nor[o] = nx / nl; nor[o + 1] = ny / nl; nor[o + 2] = nz / nl;
      }
    }
    const H = frames[0], L = frames[rings - 1], pr0 = prof[0], prL = prof[rings - 1];
    const hl = Math.max(pr0[0], pr0[1]) * 0.9 * scale, tl = Math.max(prL[0], prL[1]) * 0.9 * scale;
    pos.set([H.p[0] + H.f[0] * hl, H.p[1] + H.f[1] * hl, H.p[2] + H.f[2] * hl], head * 3); nor.set(H.f, head * 3);
    pos.set([L.p[0] - L.f[0] * tl, L.p[1] - L.f[1] * tl, L.p[2] - L.f[2] * tl], tail * 3); nor.set([-L.f[0], -L.f[1], -L.f[2]], tail * 3);
    geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true; geo.attributes.aSmooth.needsUpdate = true;
  }
  return { mesh, update, frames, rings, dispose() { geo.dispose(); } };
}

/** A matrix from a ring frame (as createTube's `frames`): x right, y up, z back (so a part made facing -z faces ahead). */
export function frameMatrix(T, F, out, s = 1) {
  return out.set(F.r[0] * s, F.u[0] * s, -F.f[0] * s, F.p[0], F.r[1] * s, F.u[1] * s, -F.f[1] * s, F.p[1], F.r[2] * s, F.u[2] * s, -F.f[2] * s, F.p[2], 0, 0, 0, 1);
}

// ---- a chain that follows its head ---------------------------------------------------------------------------------------

/** n points `gap` metres apart that trail the first (each pulled to its distance from the one before). */
export function createChain(n, gap) {
  const pts = Array.from({ length: n }, () => [0, 0, 0]);
  let init = false;
  return {
    pts,
    /** Head at p; the rest follow. `place(dir)` lays them straight behind first (dir: the way back). */
    move(p, back = [0, 0, 1]) {
      if (!init || Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1], p[2] - pts[0][2]) > gap * n) {
        for (let i = 0; i < n; i++) { pts[i][0] = p[0] + back[0] * gap * i; pts[i][1] = p[1] + back[1] * gap * i; pts[i][2] = p[2] + back[2] * gap * i; }
        init = true; return pts;
      }
      pts[0][0] = p[0]; pts[0][1] = p[1]; pts[0][2] = p[2];
      for (let i = 1; i < n; i++) {
        const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz) || 1;
        b[0] = a[0] + (dx / l) * gap; b[1] = a[1] + (dy / l) * gap; b[2] = a[2] + (dz / l) * gap;
      }
      return pts;
    },
    reset() { init = false; },
  };
}

// ---- many animals of one build, as instanced parts -------------------------------------------------------------------------

/**
 * `parts`: { name: geometry painted with colA/colB (kit.paint or per vertex) }; `cap`: how many of each part. Each
 * frame: `begin()`, then `put(name, matrix, tint?)` (tint a THREE.Color multiplying the paint: a hurt flash, a far
 * animal's dimming), then `end()`.
 */
export function createHerd(kit, parts, cap, { name = 'herd', ink = true, shadow = true, caps = {} } = {}) {
  const T = kit.T;
  const group = new T.Group(); group.name = name;
  const P = {};
  for (const [k, geo] of Object.entries(parts)) {
    const n = caps[k] ?? cap;
    const ta = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3), tb = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
    geo.setAttribute('iColA', ta); geo.setAttribute('iColB', tb);
    const mesh = new T.InstancedMesh(geo, kit.dual({ instanced: true, vertex: true }), n);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0; mesh.name = `${name}-${k}`;
    if (shadow) { mesh.castShadow = true; mesh.receiveShadow = true; }
    if (ink) kit.outline(mesh);
    group.add(mesh);
    P[k] = { mesh, ta, tb, n, used: 0 };
  }
  const white = new T.Color(1, 1, 1);
  return {
    group, parts: P,
    begin() { for (const p of Object.values(P)) p.used = 0; },
    put(k, m, tint = white) {
      const p = P[k]; if (!p || p.used >= p.n) return;
      const i = p.used++;
      p.mesh.setMatrixAt(i, m);
      p.ta.setXYZ(i, tint.r, tint.g, tint.b); p.tb.setXYZ(i, tint.r, tint.g, tint.b);
    },
    end() {
      for (const p of Object.values(P)) {
        p.mesh.count = p.used; p.mesh.visible = p.used > 0;
        p.mesh.instanceMatrix.needsUpdate = true; p.ta.needsUpdate = true; p.tb.needsUpdate = true;
        inkCount(p.mesh);
      }
    },
    get count() { let n = 0; for (const p of Object.values(P)) n += p.used; return n; },
    dispose() { for (const p of Object.values(P)) p.mesh.geometry.dispose(); },
  };
}

// ---- the shades under the water ------------------------------------------------------------------------------------------

/** Soft dark blobs on the water: `put(x, z, rx, rz, yaw, alpha)` each frame between `begin()` and `end(surface)`. */
export function createShades(kit, cap = 160) {
  const T = kit.T;
  const geo = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const al = new T.InstancedBufferAttribute(new Float32Array(cap), 1);
  geo.setAttribute('iAlpha', al);
  const mat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), uCol: { value: new T.Color('#0a1a2e') } },
    vertexShader: /* glsl */ `attribute float iAlpha; varying float vA; varying vec2 vUv; varying float vFogDepth;
      void main() { vUv = position.xz; vec4 mv = modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * mv; vA = iAlpha; vFogDepth = -mv.z; }`,
    fragmentShader: /* glsl */ `uniform vec3 uCol, fogColor; uniform float fogNear, fogFar; varying float vA; varying vec2 vUv; varying float vFogDepth;
      void main() { float r = length( vUv ); float a = vA * ( 1.0 - smoothstep( 0.35, 1.0, r ) );
        gl_FragColor = vec4( uCol, a );
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, smoothstep( fogNear, fogFar, vFogDepth ) ); gl_FragColor.a *= 1.0 - smoothstep( fogNear, fogFar, vFogDepth ); }`,
  });
  const mesh = new T.InstancedMesh(geo, mat, cap);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0; mesh.name = 'shades'; mesh.renderOrder = 1;
  const L = [];
  const m4 = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), s = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  return {
    mesh,
    begin() { L.length = 0; },
    put(x, z, rx, rz, yaw, a) { if (L.length < cap && a > 0.01) L.push([x, z, rx, rz, yaw, a]); },
    end(surface) {
      mesh.count = L.length;
      for (let i = 0; i < L.length; i++) {
        const [x, z, rx, rz, yaw, a] = L[i];
        q.setFromAxisAngle(up, yaw); v.set(x, surface(x, z) + 0.12, z); s.set(rx, 1, rz);
        mesh.setMatrixAt(i, m4.compose(v, q, s)); al.array[i] = a;
      }
      mesh.instanceMatrix.needsUpdate = true; al.needsUpdate = true; mesh.visible = L.length > 0;
    },
    setColor(c) { mat.uniforms.uCol.value.set(c); },
  };
}

// ---- small geometry helpers ----------------------------------------------------------------------------------------------

/** A merged, painted geometry from [geometry, hexA, hexB?, matrix?] parts. */
export function painted(kit, list) {
  const T = kit.T;
  return kit.merge(list.map(([g, a, b, m]) => { kit.paint(g, a, b ?? a); return m ? [g, m] : g; }));
}
/** A matrix from position, Euler angles (YXZ) and scale. */
export function M(T, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(sx, sy, sz));
}
/** A geometry painted with a colour by a function of the vertex position (x, y, z) → [hexA, hexB]. */
export function paintBy(kit, geo, fn) {
  const T = kit.T, g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position, n = p.count, a = new Float32Array(n * 3), b = new Float32Array(n * 3), c = new T.Color();
  for (let i = 0; i < n; i++) {
    const [A, B] = fn(p.getX(i), p.getY(i), p.getZ(i));
    c.set(A); a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b;
    c.set(B ?? A); b[i * 3] = c.r; b[i * 3 + 1] = c.g; b[i * 3 + 2] = c.b;
  }
  g.setAttribute('colA', new T.BufferAttribute(a, 3)); g.setAttribute('colB', new T.BufferAttribute(b, 3));
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}
