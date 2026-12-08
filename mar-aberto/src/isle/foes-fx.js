// What a fight throws about, shared by the foes, the shots and the hurt ship: soft puffs (smoke, spray, foam, dust,
// a muzzle's flash, bubbles) as one points cloud, solid bits (planks and splinters that float, stones that fall and
// stay a moment, cannon balls) as instanced boxes and balls, foam rings spreading on the water, and ropes (a harpoon's
// line, a tow's hawser) as a chain of thin instanced rods. Four pools, a handful of draw calls, nothing made per shot.
//
//   const fx = createFx(kit, { quality, surface: (x, z) => y });  scene.add(fx.group);
//   fx.splash(x, y, z, k); fx.smoke(x, y, z, k); fx.puff(kind, x, y, z, o); fx.chunk(kind, x, y, z, o); fx.ring(x, y, z, r, life);
//   fx.rope(key, a, b, { sag, r, col }); fx.update(t, dt); (a rope not set in a frame is gone)

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** An instanced mesh's ink child draws as many as the mesh does. */
export const inkCount = (m) => { for (const c of m.children) if (c.userData.ink) { c.count = m.count; c.visible = m.visible && c.material.visible !== false; } };
const PUFF = {
  smoke: { col: [0.42, 0.42, 0.46], size: 1.6, life: 3.2, grow: 2.2, rise: 1.1, drag: 0.6, alpha: 0.55 },
  soot: { col: [0.18, 0.17, 0.2], size: 1.4, life: 4, grow: 2.5, rise: 1.6, drag: 0.5, alpha: 0.6 },
  spray: { col: [1, 1, 1], size: 0.35, life: 0.9, grow: 0.4, g: 9.8, drag: 0.2, alpha: 0.9 },
  foam: { col: [0.95, 0.98, 1], size: 0.9, life: 2.2, grow: 1.2, drag: 2, alpha: 0.7, flat: true },
  dust: { col: [0.62, 0.55, 0.46], size: 1.1, life: 1.8, grow: 1.6, rise: 0.3, drag: 1.2, alpha: 0.55 },
  stone: { col: [0.6, 0.6, 0.66], size: 1.3, life: 2.4, grow: 1.8, rise: 0.2, drag: 1, alpha: 0.5 },
  flash: { col: [1, 0.86, 0.5], size: 1.6, life: 0.16, grow: 2, alpha: 1 },
  spark: { col: [1, 0.95, 0.75], size: 0.25, life: 0.35, g: 4, drag: 0.5, alpha: 1 },
  bubble: { col: [0.9, 1, 1], size: 0.22, life: 1.2, rise: 0.4, alpha: 0.8, flat: true },
  ink: { col: [0.12, 0.1, 0.18], size: 2.2, life: 4, grow: 3, drag: 1.5, alpha: 0.6, flat: true },
  glow: { col: [1, 0.9, 0.4], size: 0.18, life: 0.6, alpha: 1 },
};
const CHUNK = {
  plank: { col: '#8a6440', size: [1.1, 0.07, 0.22], float: true, life: 60 },
  splinter: { col: '#b08458', size: [0.35, 0.05, 0.06], life: 2.5 },
  barrel: { col: '#7a5434', size: [0.5, 0.6, 0.5], float: true, life: 60 },
  stone: { col: '#9a96a6', size: [0.45, 0.4, 0.45], life: 4, rest: true },
  pebble: { col: '#b0acbc', size: [0.2, 0.18, 0.2], life: 3, rest: true },
  rag: { col: '#d8d0c0', size: [0.5, 0.02, 0.4], float: true, life: 40 },
};

export function createFx(kit, { quality = 'alta', surface = () => 0, ground = null } = {}) {
  const T = kit.T, phone = quality === 'celular';
  const group = new T.Group(); group.name = 'fight-fx';

  // ---- puffs: one points cloud, each with its own size, alpha and colour ---------------------------------------------
  const NP = phone ? 360 : 720;
  const pPos = new Float32Array(NP * 3), pSize = new Float32Array(NP), pAlpha = new Float32Array(NP), pCol = new Float32Array(NP * 3);
  const pg = new T.BufferGeometry();
  pg.setAttribute('position', new T.BufferAttribute(pPos, 3).setUsage(T.DynamicDrawUsage));
  pg.setAttribute('aSize', new T.BufferAttribute(pSize, 1).setUsage(T.DynamicDrawUsage));
  pg.setAttribute('aAlpha', new T.BufferAttribute(pAlpha, 1).setUsage(T.DynamicDrawUsage));
  pg.setAttribute('aCol', new T.BufferAttribute(pCol, 3).setUsage(T.DynamicDrawUsage));
  pg.boundingSphere = new T.Sphere(new T.Vector3(), 1e7);
  const pMat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), uScale: { value: 600 }, uLight: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSize; attribute float aAlpha; attribute vec3 aCol; uniform float uScale;
      varying float vA; varying vec3 vC; varying float vFogDepth;
      void main() { vec4 mv = modelViewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uScale / max( 0.5, -mv.z ); vA = aAlpha; vC = aCol; vFogDepth = -mv.z; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 fogColor; uniform float fogNear, fogFar, uLight; varying float vA; varying vec3 vC; varying float vFogDepth;
      void main() { vec2 q = gl_PointCoord - 0.5; float r = length( q ) * 2.0; if ( r > 1.0 ) discard;
        float a = vA * smoothstep( 1.0, 0.55, r );
        vec3 c = vC * mix( uLight, 1.0, step( 1.5, vC.r + vC.g ) * step( 0.95, vA ) );
        gl_FragColor = vec4( c, a );
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, smoothstep( fogNear, fogFar, vFogDepth ) ); }`,
  });
  const points = new T.Points(pg, pMat); points.frustumCulled = false; points.name = 'fx-puffs'; points.renderOrder = 3;
  group.add(points);
  const P = Array.from({ length: NP }, () => ({ life: 0 }));
  let pNext = 0;
  function puff(kind, x, y, z, o = {}) {
    const K = PUFF[kind] ?? PUFF.smoke;
    let p = P[pNext]; pNext = (pNext + 1) % NP;
    // (an old smoke puff is kept over a new spray drop when the pool is full: smoke is what reads from afar)
    Object.assign(p, { K, x, y, z, vx: o.vx ?? 0, vy: o.vy ?? 0, vz: o.vz ?? 0, life: (o.life ?? K.life) * (0.8 + Math.random() * 0.4), size: (o.size ?? K.size) * (0.8 + Math.random() * 0.4), col: o.col ?? K.col, alpha: o.alpha ?? K.alpha });
    p.life0 = p.life;
    return p;
  }

  // ---- solid bits: boxes (planks, splinters, stones) and balls ---------------------------------------------------------
  const NC = phone ? 90 : 180, NB = 24;
  const cGeo = new T.BoxGeometry(1, 1, 1);
  const cMesh = new T.InstancedMesh(cGeo, kit.dual({ instanced: true, flat: true }), NC);
  const iA = new T.InstancedBufferAttribute(new Float32Array(NC * 3), 3), iB = new T.InstancedBufferAttribute(new Float32Array(NC * 3), 3);
  cGeo.setAttribute('iColA', iA); cGeo.setAttribute('iColB', iB);
  cMesh.instanceMatrix.setUsage(T.DynamicDrawUsage); cMesh.frustumCulled = false; cMesh.count = 0; cMesh.castShadow = true; cMesh.name = 'fx-chunks';
  kit.outline(cMesh);
  group.add(cMesh);
  const bMesh = new T.InstancedMesh(new T.SphereGeometry(0.16, 8, 6), kit.mat('#2a2a30'), NB);
  bMesh.instanceMatrix.setUsage(T.DynamicDrawUsage); bMesh.frustumCulled = false; bMesh.count = 0; bMesh.name = 'fx-balls';
  kit.outline(bMesh);
  group.add(bMesh);
  const C = [], B = [];
  const col = new T.Color();
  function chunk(kind, x, y, z, o = {}) {
    const K = CHUNK[kind] ?? CHUNK.splinter;
    if (C.length >= NC) C.shift();
    const s = o.scale ?? 1;
    const c = { K, x, y, z, vx: o.vx ?? (Math.random() - 0.5) * 3, vy: o.vy ?? 2 + Math.random() * 3, vz: o.vz ?? (Math.random() - 0.5) * 3,
      rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6, wx: (Math.random() - 0.5) * 8, wy: (Math.random() - 0.5) * 8, wz: (Math.random() - 0.5) * 8,
      life: (o.life ?? K.life) * (0.7 + Math.random() * 0.6), sx: K.size[0] * s, sy: K.size[1] * s, sz: K.size[2] * s, col: o.col ?? K.col, afloat: false, rest: false, seed: Math.random() * 9 };
    c.life0 = c.life;
    C.push(c);
    return c;
  }
  /** A ball that flies from `a` to `b` in `eta` seconds along an arc (`lift` metres up at the middle); `onEnd` when it lands. */
  function ball(a, b, eta, lift, onEnd) {
    if (B.length >= NB) B.shift();
    B.push({ a, b, eta, lift, t: 0, onEnd, size: 1 });
  }

  // ---- foam rings -------------------------------------------------------------------------------------------------------
  const NR = phone ? 24 : 48;
  const rGeo = new T.RingGeometry(0.78, 1, phone ? 16 : 24).rotateX(-Math.PI / 2);
  const rAlpha = new T.InstancedBufferAttribute(new Float32Array(NR), 1);
  rGeo.setAttribute('iAlpha', rAlpha);
  const rMat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), uCol: { value: new T.Color('#ffffff') } },
    vertexShader: /* glsl */ `attribute float iAlpha; varying float vA; varying float vFogDepth;
      void main() { vec4 mv = modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * mv; vA = iAlpha; vFogDepth = -mv.z; }`,
    fragmentShader: /* glsl */ `uniform vec3 uCol, fogColor; uniform float fogNear, fogFar; varying float vA; varying float vFogDepth;
      void main() { gl_FragColor = vec4( uCol, vA );
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, smoothstep( fogNear, fogFar, vFogDepth ) ); }`,
  });
  const rMesh = new T.InstancedMesh(rGeo, rMat, NR);
  rMesh.instanceMatrix.setUsage(T.DynamicDrawUsage); rMesh.frustumCulled = false; rMesh.count = 0; rMesh.name = 'fx-rings'; rMesh.renderOrder = 2;
  group.add(rMesh);
  const R = [];
  function ring(x, y, z, r = 2, life = 1.6, r0 = 0.3) { if (R.length >= NR) R.shift(); R.push({ x, y, z, r, r0, life, life0: life }); }

  // ---- ropes: thin rods along a sagging line --------------------------------------------------------------------------
  const SEG = 10, NL = 12;
  const lMesh = new T.InstancedMesh(new T.CylinderGeometry(1, 1, 1, 5).translate(0, 0.5, 0), kit.mat('#c8b48a'), SEG * NL);
  lMesh.instanceMatrix.setUsage(T.DynamicDrawUsage); lMesh.frustumCulled = false; lMesh.count = 0; lMesh.name = 'fx-ropes';
  group.add(lMesh);
  const ropes = new Map();
  /** A rope from a to b this frame (sag: metres it hangs at the middle; r: its radius). */
  function rope(key, a, b, o = {}) { ropes.set(key, { a, b, sag: o.sag ?? 0.5, r: o.r ?? 0.025, seen: true }); }

  // ---- the helpers a fight calls --------------------------------------------------------------------------------------
  /** Water thrown up where something goes in: a column of spray, foam, a ring. `k` 0..1+ how big. */
  function splash(x, y, z, k = 1) {
    const n = Math.round((phone ? 10 : 18) * Math.min(2.5, k));
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = (0.8 + Math.random() * 2.2) * k; puff('spray', x + Math.cos(a) * 0.3 * k, y + 0.1, z + Math.sin(a) * 0.3 * k, { vx: Math.cos(a) * s * 0.6, vy: (3 + Math.random() * 6) * Math.sqrt(k), vz: Math.sin(a) * s * 0.6, size: 0.3 + 0.4 * k }); }
    for (let i = 0; i < Math.ceil(3 * k); i++) { const a = Math.random() * 6.283, d = Math.random() * k; puff('foam', x + Math.cos(a) * d, y + 0.05, z + Math.sin(a) * d, { size: 0.8 + k, vx: Math.cos(a) * k, vz: Math.sin(a) * k }); }
    ring(x, y + 0.04, z, 1.2 + 2.4 * k, 1.4 + k * 0.6, 0.3 * k);
  }
  function smoke(x, y, z, k = 1, kind = 'smoke') {
    for (let i = 0; i < Math.ceil(4 * k); i++) puff(kind, x + (Math.random() - 0.5) * 0.4 * k, y + Math.random() * 0.3, z + (Math.random() - 0.5) * 0.4 * k, { vx: (Math.random() - 0.5) * 0.6, vy: 0.4 + Math.random() * 0.6, vz: (Math.random() - 0.5) * 0.6, size: (1 + Math.random()) * k });
  }
  /** A gun's mouth: a flash, a cone of smoke along `dir`, sparks. */
  function muzzle(x, y, z, dir, k = 1) {
    puff('flash', x, y, z, { size: 1.8 * k });
    puff('flash', x + dir[0] * 0.5, y + dir[1] * 0.5, z + dir[2] * 0.5, { size: 1.2 * k });
    for (let i = 0; i < Math.ceil(7 * k); i++) { const s = 2 + Math.random() * 5; puff('smoke', x + dir[0] * 0.3, y + dir[1] * 0.3, z + dir[2] * 0.3, { vx: dir[0] * s + (Math.random() - 0.5), vy: dir[1] * s + 0.4 + Math.random() * 0.5, vz: dir[2] * s + (Math.random() - 0.5), size: (0.9 + Math.random() * 0.9) * k, life: 2.5 + Math.random() }); }
    for (let i = 0; i < 4; i++) puff('spark', x, y, z, { vx: dir[0] * 8 + (Math.random() - 0.5) * 3, vy: dir[1] * 8 + Math.random() * 2, vz: dir[2] * 8 + (Math.random() - 0.5) * 3 });
  }
  /** Splinters and a puff of dust where wood is hit. */
  function splinters(x, y, z, k = 1) {
    for (let i = 0; i < Math.ceil(6 * k); i++) chunk('splinter', x, y, z, { vx: (Math.random() - 0.5) * 6, vy: 1 + Math.random() * 4, vz: (Math.random() - 0.5) * 6 });
    smoke(x, y, z, 0.6 * k, 'dust');
  }

  // ---- each frame -------------------------------------------------------------------------------------------------------
  const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), s3 = new T.Vector3(), up = new T.Vector3(0, 1, 0), dirV = new T.Vector3();
  const zero = new T.Matrix4().makeScale(0, 0, 0);
  function update(t, dt, look = null) {
    dt = clamp(dt, 0, 0.1);
    // puffs
    let any = false;
    for (let i = 0; i < NP; i++) {
      const p = P[i];
      if (p.life <= 0) { if (pAlpha[i] !== 0) { pAlpha[i] = 0; any = true; } continue; }
      any = true;
      const K = p.K;
      p.life -= dt;
      const u = 1 - p.life / p.life0;
      if (K.g) p.vy -= K.g * dt;
      if (K.rise) p.vy += (K.rise - p.vy) * Math.min(1, dt * 1.5);
      const dr = Math.exp(-(K.drag ?? 0) * dt); p.vx *= dr; p.vz *= dr; if (!K.g && !K.rise) p.vy *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (K.flat) p.y = Math.max(p.y, surface(p.x, p.z) + 0.05);
      if (K.g && p.vy < 0) { const s = surface(p.x, p.z); if (p.y < s) { p.life = 0; } }
      pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.y; pPos[i * 3 + 2] = p.z;
      pSize[i] = p.size * (1 + (K.grow ?? 0) * u);
      pAlpha[i] = p.life <= 0 ? 0 : p.alpha * (u < 0.1 && K.grow ? u / 0.1 : 1) * Math.min(1, (1 - u) * 2.5);
      pCol[i * 3] = p.col[0]; pCol[i * 3 + 1] = p.col[1]; pCol[i * 3 + 2] = p.col[2];
    }
    if (any) { for (const k of ['position', 'aSize', 'aAlpha', 'aCol']) pg.attributes[k].needsUpdate = true; }
    points.visible = any;
    if (look) pMat.uniforms.uLight.value = clamp(0.35 + 0.65 * (1 - (look.night ?? 0)), 0.35, 1);
    // chunks
    for (let i = C.length - 1; i >= 0; i--) {
      const c = C[i];
      c.life -= dt;
      if (c.life <= 0) { C.splice(i, 1); continue; }
      const s = surface(c.x, c.z), gy = ground ? ground(c.x, c.z) : null;
      if (c.K.float && c.afloat) {
        c.vx *= Math.exp(-0.6 * dt); c.vz *= Math.exp(-0.6 * dt);
        c.y = s - c.sy * 0.3 + Math.sin(t * 1.3 + c.seed) * 0.03; c.rx = Math.sin(t * 0.9 + c.seed) * 0.15; c.rz = Math.cos(t * 0.8 + c.seed) * 0.12; c.ry += c.wy * dt * 0.05;
        c.x += c.vx * dt; c.z += c.vz * dt;
      } else if (c.rest) { /* lies still */ }
      else {
        c.vy -= 9.8 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.rx += c.wx * dt; c.ry += c.wy * dt; c.rz += c.wz * dt;
        if (gy != null && gy > s && c.y < gy + c.sy / 2) { c.y = gy + c.sy / 2; if (c.K.rest) { c.rest = true; c.rx = Math.round(c.rx / 1.57) * 1.57; c.rz = Math.round(c.rz / 1.57) * 1.57; } else { c.vy *= -0.3; c.vx *= 0.5; c.vz *= 0.5; } }
        else if (c.y < s) { if (c.K.float) { c.afloat = true; c.vx *= 0.4; c.vz *= 0.4; } else { if (c.vy < -3) puff('spray', c.x, s, c.z, { vy: 2, size: 0.3 }); c.life = Math.min(c.life, 0.01); } }
      }
    }
    cMesh.count = C.length;
    for (let i = 0; i < C.length; i++) {
      const c = C[i], k = Math.min(1, c.life / Math.min(1, c.life0 * 0.3));
      e.set(c.rx, c.ry, c.rz); q.setFromEuler(e); v.set(c.x, c.y, c.z); s3.set(c.sx * k, c.sy * k, c.sz * k);
      cMesh.setMatrixAt(i, m4.compose(v, q, s3));
      col.set(c.col); iA.setXYZ(i, col.r, col.g, col.b); iB.setXYZ(i, col.r * 1.1, col.g * 1.1, col.b * 1.1);
    }
    cMesh.instanceMatrix.needsUpdate = true; iA.needsUpdate = true; iB.needsUpdate = true; cMesh.visible = C.length > 0; inkCount(cMesh);
    // balls
    for (let i = B.length - 1; i >= 0; i--) {
      const b = B[i]; b.t += dt;
      if (b.t >= b.eta) { B.splice(i, 1); b.onEnd?.(); }
    }
    bMesh.count = B.length;
    for (let i = 0; i < B.length; i++) {
      const b = B[i], u = clamp(b.t / b.eta, 0, 1);
      v.set(b.a[0] + (b.b[0] - b.a[0]) * u, b.a[1] + (b.b[1] - b.a[1]) * u + 4 * b.lift * u * (1 - u), b.a[2] + (b.b[2] - b.a[2]) * u);
      bMesh.setMatrixAt(i, m4.makeTranslation(v.x, v.y, v.z));
      // a thin trail of smoke behind a ball in flight, so one sees it coming
      if (Math.random() < dt * 30) puff('smoke', v.x, v.y, v.z, { size: 0.35, life: 0.8, alpha: 0.35 });
    }
    bMesh.instanceMatrix.needsUpdate = true; bMesh.visible = B.length > 0; inkCount(bMesh);
    // rings
    for (let i = R.length - 1; i >= 0; i--) { R[i].life -= dt; if (R[i].life <= 0) R.splice(i, 1); }
    rMesh.count = R.length;
    for (let i = 0; i < R.length; i++) {
      const r = R[i], u = 1 - r.life / r.life0, rr = r.r0 + (r.r - r.r0) * Math.sqrt(u);
      rMesh.setMatrixAt(i, m4.makeScale(rr, 1, rr).setPosition(r.x, surface(r.x, r.z) + 0.05, r.z));
      rAlpha.array[i] = 0.75 * (1 - u);
    }
    rMesh.instanceMatrix.needsUpdate = true; rAlpha.needsUpdate = true; rMesh.visible = R.length > 0;
    // ropes
    let n = 0;
    for (const [key, r] of ropes) {
      if (!r.seen) { ropes.delete(key); continue; }
      r.seen = false;
      if (n + SEG > SEG * NL) continue;
      let px = r.a[0], py = r.a[1], pz = r.a[2];
      for (let k = 1; k <= SEG; k++) {
        const u = k / SEG, x = r.a[0] + (r.b[0] - r.a[0]) * u, y = r.a[1] + (r.b[1] - r.a[1]) * u - 4 * r.sag * u * (1 - u), z = r.a[2] + (r.b[2] - r.a[2]) * u;
        dirV.set(x - px, y - py, z - pz); const l = dirV.length() || 1e-4; dirV.divideScalar(l);
        q.setFromUnitVectors(up, dirV); v.set(px, py, pz); s3.set(r.r, l, r.r);
        lMesh.setMatrixAt(n++, m4.compose(v, q, s3));
        px = x; py = y; pz = z;
      }
    }
    lMesh.count = n; lMesh.instanceMatrix.needsUpdate = true; lMesh.visible = n > 0;
  }
  function setScale(h, fov) { pMat.uniforms.uScale.value = h / (2 * Math.tan((fov * Math.PI) / 360)); }

  return {
    group, puff, chunk, ball, ring, rope, splash, smoke, muzzle, splinters, update, setScale,
    get counts() { return { puffs: P.filter((p) => p.life > 0).length, chunks: C.length, balls: B.length, rings: R.length, ropes: ropes.size }; },
    dispose() { pg.dispose(); pMat.dispose(); cGeo.dispose(); bMesh.geometry.dispose(); rGeo.dispose(); rMat.dispose(); lMesh.geometry.dispose(); },
  };
}
