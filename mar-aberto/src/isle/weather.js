// The weather drawn (world/island.js `weatherAt`, `allSquallsAt`), the same for both people, wherever the eye is:
//   - the clouds: puffs in clusters round the eye, few and white and high when fair, many, low and grey when
//     overcast, drifting with the wind;
//   - the squalls: at each living squall a dark mass of cloud with slanted grey shafts of rain under it, seen from far
//     across the sea, moving and swelling and dying as the function says;
//   - inside one: rain falling round the eye, slanted by the wind, splashes on the water, and soft flashes of
//     lightning in the cloud when the storm is high (`flash`, from the clock, so both see the same flash);
//   - `tint(L, w)`: the day's look dimmed and greyed by cover, storm, fog and rain, at every hour.
// Everything here moves by the short time or frame by frame; only the weather itself is asked of the clock.
import { allSquallsAt, wrapDx, rng } from '../world/island.js';
import { mixHex } from './looks.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hex = (c) => [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255];
const toHex = (v) => '#' + v.map((x) => Math.round(clamp(x, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
/** A colour greyed: towards its own grey by `k`, darkened by `dark`, with a little of `tint`. */
function grey(c, k, dark = 1, tint = null, tk = 0) {
  const [r, g, b] = hex(c), l = 0.3 * r + 0.55 * g + 0.15 * b;
  let o = [r + (l - r) * k, g + (l - g) * k, b + (l - b) * k].map((x) => x * dark);
  if (tint) { const t = hex(tint); o = o.map((x, i) => x + (t[i] * l * 1.6 - x) * tk); }
  return toHex(o);
}
const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** The look of the hour under the weather `w` ({ cover, rain, storm, fog, flash }). */
export function tint(L, w) {
  const o = { ...L };
  const k = clamp(w.cover * 0.62 + w.storm * 0.3, 0, 0.92), st = w.storm;
  const COLS = ['skyTop', 'skyMid', 'skyLow', 'skyLight', 'fog', 'sea', 'seaDeep', 'sun', 'sunDisc', 'groundLight'];
  for (const key of COLS) o[key] = grey(L[key], k, 1 - 0.12 * w.cover - 0.32 * st, '#6a8a7e', st * 0.55);
  o.key = L.key * (1 - 0.55 * w.cover - 0.3 * st);
  o.ambient = L.ambient * (1 - 0.12 * st) + 0.1 * w.cover;
  o.halo = L.halo * (1 - w.cover);
  o.disc = L.disc * (1 - sm(0.45, 0.8, w.cover));
  o.sunGlow = L.sunGlow * (1 - w.cover);
  o.stars = L.stars * (1 - sm(0.3, 0.75, w.cover));
  // fog and rain close the haze in; a fog bank is pale
  const fogK = 1 - (1 - w.fog) ** 2, far0 = L.fogFar * (1 - 0.45 * st) * (1 - 0.35 * w.rain);
  o.fogFar = far0 + (150 - far0) * fogK;
  o.fogNear = L.fogNear * (1 - 0.6 * st) * (1 - fogK) + 6 * fogK;
  o.fog = mixHex(o.fog, grey('#e2eaee', 0, 0.35 + 0.65 * hex(L.skyMid).reduce((a, b) => a + b) / 3 * 1.3), fogK * 0.85);
  // in a bank the sky itself is the fog
  for (const key of ['skyTop', 'skyMid', 'skyLow']) o[key] = mixHex(o[key], o.fog, fogK * (key === 'skyTop' ? 0.6 : 0.85));
  // a flash: the sky and the air lit for a moment
  if (w.flash > 0) {
    for (const key of ['skyTop', 'skyMid', 'skyLow', 'fog', 'skyLight']) o[key] = mixHex(o[key], '#dfe8ff', w.flash * 0.55);
    o.ambient += w.flash * 1.4;
  }
  return o;
}

/** A lightning flash from the clock: when the storm is high, a slot every 1.7 s may hold one; 0..1. */
export function flashAt(t, storm) {
  if (storm < 0.45) return 0;
  const slot = Math.floor(t / 1.7), h = hash(slot);
  if (h > (storm - 0.45) * 0.55) return 0;
  const u = t - slot * 1.7 - hash(slot + 0.5) * 0.9;
  if (u < 0 || u > 0.7) return 0;
  // a quick double flicker, then a fade
  return Math.max(0, u < 0.06 ? u / 0.06 : u < 0.12 ? 0.4 : u < 0.18 ? 0.9 : 1 - (u - 0.18) / 0.52) * sm(0.45, 0.8, storm);
}

export function createWeather(kit, scene, sea, { quality = 'alta' } = {}) {
  const T = kit.T, phone = quality === 'celular';
  const group = new T.Group(); group.name = 'weather';
  scene.add(group);
  const R = rng(4242);

  // ---- clouds: clusters of puffs, wrapped round the eye in a box BOX metres wide --------------------------------------
  const NC = phone ? 40 : 72, PER = 5, BOX = 7000;
  const puffGeo = new T.IcosahedronGeometry(1, 1);
  const clouds = new T.InstancedMesh(puffGeo, kit.dual({ instanced: true }), NC * PER);
  clouds.name = 'clouds'; clouds.frustumCulled = false; clouds.castShadow = false;
  const cl = Array.from({ length: NC }, (_, i) => ({
    x: R() * BOX, z: R() * BOX, s: 40 + R() * 60, h: R(), order: R(),
    puffs: Array.from({ length: PER }, (_, k) => [(k / (PER - 1) - 0.5) * 3.2 + (R() - 0.5) * 0.6, R() * 0.5, (R() - 0.5) * 1.1, 0.55 + R() * 0.6, R() * 3]),
  }));
  cl.sort((a, b) => a.order - b.order);
  const cA = new Float32Array(NC * PER * 3), cB = new Float32Array(NC * PER * 3);
  clouds.geometry.setAttribute('iColA', new T.InstancedBufferAttribute(cA, 3));
  clouds.geometry.setAttribute('iColB', new T.InstancedBufferAttribute(cB, 3));
  kit.outline(clouds);
  group.add(clouds);
  const drift = [0, 0];
  const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v3 = new T.Vector3(), s3 = new T.Vector3();
  const zero = new T.Matrix4().makeScale(0, 0, 0);
  let lastCol = -1;
  function cloudColours(w) {
    const key = Math.round(w.cover * 40) + Math.round(w.storm * 40) * 100;
    if (key === lastCol) return; lastCol = key;
    const ca = new T.Color(), cb = new T.Color();
    for (let i = 0; i < NC * PER; i++) {
      const j = hash(i) * 0.08, k = clamp(w.cover * 0.55 + w.storm * 0.5 - j, 0, 0.85);
      ca.set('#ffe4ec').lerp(cb.set('#6c6c78'), k); cA.set([ca.r, ca.g, ca.b], i * 3);
      ca.set('#ffffff').lerp(cb.set('#7a808c'), k); cB.set([ca.r, ca.g, ca.b], i * 3);
    }
    clouds.geometry.attributes.iColA.needsUpdate = true; clouds.geometry.attributes.iColB.needsUpdate = true;
  }

  // ---- squalls: a dark cloud mass and slanted shafts of rain, one group each --------------------------------------
  const massGeo = (() => {
    const parts = [];
    const r2 = rng(77);
    for (let k = 0; k < 16; k++) {
      const a = r2() * Math.PI * 2, d = Math.sqrt(r2()) * 0.75;
      const g = new T.IcosahedronGeometry(0.28 + r2() * 0.22, 1);
      g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(Math.cos(a) * d, r2() * 0.18, Math.sin(a) * d), new T.Quaternion(), new T.Vector3(1, 0.55, 1)));
      kit.paint(g, '#686676', '#747a88');
      parts.push(g);
    }
    return kit.merge(parts);
  })();
  const shaftU = { uCol: { value: new T.Color('#8a949c') }, uFog: { value: new T.Color() }, uNear: { value: 200 }, uFar: { value: 3000 }, uTime: { value: 0 }, uAlpha: { value: 0.5 } };
  const shaftMat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: shaftU,
    vertexShader: /* glsl */ `varying vec2 vUv; varying float vDepth; varying float vAng;
      void main() { vUv = uv; vAng = atan(position.z, position.x); vec4 mv = modelViewMatrix * vec4(position, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `uniform vec3 uCol, uFog; uniform float uNear, uFar, uTime, uAlpha; varying vec2 vUv; varying float vDepth; varying float vAng;
      void main() {
        float streak = 0.55 + 0.45 * sin(vAng * 37.0 + vUv.y * 9.0 + uTime * 0.7) * sin(vAng * 13.0 - uTime * 0.3);
        float a = uAlpha * streak * smoothstep(1.0, 0.55, vUv.y) * smoothstep(0.0, 0.12, vUv.y);
        float f = smoothstep(uNear, uFar * 1.15, vDepth);
        gl_FragColor = vec4(mix(uCol, uFog, f), a * (1.0 - 0.75 * f));
        #include <colorspace_fragment>
      }`,
  });
  const shaftGeo = new T.CylinderGeometry(1, 1.25, 1, 18, 1, true).translate(0, 0.5, 0);
  const massMat = kit.dual();
  // a fixed pool: the nearest living squalls in sight (the home waters' and the world's), the shorter way round
  const squalls = Array.from({ length: 6 }, (_, i) => {
    const g = new T.Group(); g.name = `squall-${i}`;
    const mass = new T.Mesh(massGeo, massMat); mass.castShadow = false;
    kit.outline(mass);
    const shafts = new T.Group();
    const r2 = rng(900 + i);
    for (let k = 0; k < 6; k++) {
      const sh = new T.Mesh(shaftGeo, shaftMat); sh.frustumCulled = false;
      const a = r2() * Math.PI * 2, d = Math.sqrt(r2()) * 0.45;
      sh.userData = { x: Math.cos(a) * d, z: Math.sin(a) * d, r: 0.12 + r2() * 0.14 };
      shafts.add(sh);
    }
    g.add(mass, shafts);
    g.visible = false;
    group.add(g);
    return { g, mass, shafts };
  });

  // ---- rain round the eye, and splashes --------------------------------------------------------------------------
  const ND = phone ? 700 : 1800, BX = 34, BY = 22;
  const dp = new Float32Array(ND * 6), seeds = Array.from({ length: ND }, () => [R() * BX, R() * BY, R() * BX, 0.7 + R() * 0.6]);
  const dropGeo = new T.BufferGeometry(); dropGeo.setAttribute('position', new T.BufferAttribute(dp, 3));
  const dropMat = new T.LineBasicMaterial({ color: '#d4dde4', transparent: true, opacity: 0, depthWrite: false });
  const drops = new T.LineSegments(dropGeo, dropMat); drops.frustumCulled = false; drops.name = 'rain';
  group.add(drops);
  const NS = phone ? 120 : 320;
  const sp = new Float32Array(NS * 3), sLife = new Float32Array(NS);
  const splGeo = new T.BufferGeometry(); splGeo.setAttribute('position', new T.BufferAttribute(sp, 3));
  const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.5, 'rgba(255,255,255,0.6)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; })();
  const splMat = new T.PointsMaterial({ color: '#eef4f8', map: dot, size: 0.12, transparent: true, opacity: 0, depthWrite: false });
  const splash = new T.Points(splGeo, splMat); splash.frustumCulled = false; splash.name = 'splashes';
  group.add(splash);
  let fall = 0, ground = null;

  return {
    group, clouds,
    /** Shows every part at once (to compile their shaders before the first frame), or hands them back to update. */
    showAll(on) { for (const q of squalls) q.g.visible = on; drops.visible = on; splash.visible = on; },
    /** Something that gives the ground's height (or null) where the rain splashes: (x, z) → y | null. */
    setGround(fn) { ground = fn; },
    /**
     * Each frame: `eye` (a Vector3), the clock `t` (for the squalls), the short time `ts`, `dt`, the weather `w` at the
     * eye (smoothed), the wind there [wx, wz], and the look `L` (its fog colour, near and far).
     */
    update(eye, t, ts, dt, w, wind, L) {
      // clouds: the cover says how many show; they ride the wind; low and heavy when it is overcast
      drift[0] = (drift[0] + wind[0] * 1.4 * dt) % BOX; drift[1] = (drift[1] + wind[1] * 1.4 * dt) % BOX;
      cloudColours(w);
      const show = Math.round(NC * clamp(0.18 + w.cover * 0.95, 0, 1) * (1 - clamp(w.fog * 1.4, 0, 1)));
      for (let i = 0; i < NC; i++) {
        const c = cl[i];
        let x = ((((c.x + drift[0] - eye.x) % BOX) + BOX * 1.5) % BOX) - BOX / 2 + eye.x;
        let z = ((((c.z + drift[1] - eye.z) % BOX) + BOX * 1.5) % BOX) - BOX / 2 + eye.z;
        const d = Math.hypot(x - eye.x, z - eye.z);
        const h = (1 - w.cover) * (300 + c.h * 260) + w.cover * (170 + c.h * 110);
        const s = c.s * (1 + w.cover * 0.7) * sm(BOX / 2, BOX / 2 - 600, d);
        for (let k = 0; k < PER; k++) {
          const [px, py, pz, ps, rr] = c.puffs[k], j = i * PER + k;
          if (i >= show || s <= 1) { clouds.setMatrixAt(j, zero); continue; }
          e.set(rr, rr * 0.7, 0); q.setFromEuler(e);
          m4.compose(v3.set(x + px * s, h + py * s, z + pz * s), q, s3.set(ps * s, ps * s * (0.55 - 0.12 * w.cover), ps * s));
          clouds.setMatrixAt(j, m4);
        }
      }
      clouds.instanceMatrix.needsUpdate = true;

      // the squalls, where the clock puts them; their shafts slant with the wind
      const sq = [];
      for (const s of allSquallsAt(t)) {
        if (s.life < 0.01) continue;
        const dx = wrapDx(s.x - eye.x), d = Math.hypot(dx, s.z - eye.z) - s.r;
        if (d < 5200) sq.push({ ...s, x: eye.x + dx, d });
      }
      sq.sort((a, b) => a.d - b.d);
      sq.length = Math.min(sq.length, squalls.length);
      for (let i = sq.length; i < squalls.length; i++) squalls[i].g.visible = false;
      const wl = Math.hypot(wind[0], wind[1]) || 1;
      shaftU.uFog.value.set(L.fog); shaftU.uNear.value = L.fogNear; shaftU.uFar.value = L.fogFar; shaftU.uTime.value = ts;
      shaftU.uCol.value.set(grey(L.skyLow, 0.8, 0.75));
      sq.forEach((s, i) => {
        const o = squalls[i], k = sm(0.05, 0.6, s.life);
        o.g.visible = k > 0.01;
        if (!o.g.visible) return;
        const base = 290 + 60 * (1 - k);
        o.g.position.set(s.x, 0, s.z);
        o.mass.position.y = base; o.mass.scale.set(s.r * 0.68 * (0.5 + 0.5 * k), s.r * 0.5 * (0.4 + 0.6 * k), s.r * 0.68 * (0.5 + 0.5 * k));
        const lean = clamp(wl / 14, 0, 0.6);
        o.shafts.children.forEach((sh) => {
          const u = sh.userData, rr = s.r * u.r * (0.6 + 0.4 * k);
          sh.matrixAutoUpdate = false;
          // a slanted cylinder: its top is where the cloud is, its foot pushed downwind
          const Lx = wind[0] / wl * lean * base, Lz = wind[1] / wl * lean * base, ux = u.x * s.r * k, uz = u.z * s.r * k;
          sh.matrix.set(rr, -Lx, 0, ux + Lx, 0, base, 0, 0, 0, -Lz, rr, uz + Lz, 0, 0, 0, 1);
        });
      });
      shaftU.uAlpha.value = 0.42;

      // rain: drops in a box round the eye, falling and slanting, as many as the rain says
      const n = Math.round(ND * clamp(w.rain, 0, 1));
      dropMat.opacity = 0.18 + 0.4 * w.rain;
      drops.visible = n > 0;
      fall = (fall + dt * 11) % 1e5;
      if (n > 0) {
        const vx = wind[0] * 0.55, vz = wind[1] * 0.55, len = 0.55;
        for (let i = 0; i < n; i++) {
          const [sx, sy, sz, sp2] = seeds[i];
          const yy = ((((sy - fall * sp2) % BY) + BY) % BY) - BY * 0.35;
          const back = (BY - yy) / 11;
          let x = sx + vx * back * 0, z = sz;
          x = ((((x - eye.x - vx * fall * sp2 / 11) % BX) + BX * 1.5) % BX) - BX / 2 + eye.x;
          z = ((((z - eye.z - vz * fall * sp2 / 11) % BX) + BX * 1.5) % BX) - BX / 2 + eye.z;
          const y = eye.y + yy;
          const o = i * 6, nx = vx / 11 * len, nz = vz / 11 * len;
          dp[o] = x; dp[o + 1] = y; dp[o + 2] = z; dp[o + 3] = x - nx; dp[o + 4] = y + len; dp[o + 5] = z - nz;
        }
        dropGeo.setDrawRange(0, n * 2);
        dropGeo.attributes.position.needsUpdate = true;
      }
      // splashes: dots that pop on the water (and the ground) round the eye
      splMat.opacity = 0.75 * clamp(w.rain * 1.4, 0, 1);
      splash.visible = w.rain > 0.05;
      if (splash.visible) {
        const live = Math.round(NS * w.rain);
        for (let i = 0; i < NS; i++) {
          sLife[i] -= dt;
          if (i >= live) { sp[i * 3 + 1] = -1e4; continue; }
          if (sLife[i] <= 0) {
            sLife[i] = 0.12 + Math.random() * 0.2;
            const a = Math.random() * Math.PI * 2, r = 1 + Math.sqrt(Math.random()) * 16, x = eye.x + Math.cos(a) * r, z = eye.z + Math.sin(a) * r;
            const g = ground ? ground(x, z) : null;
            sp[i * 3] = x; sp[i * 3 + 1] = (g ?? sea.height(x, z, t)) + 0.06; sp[i * 3 + 2] = z;
          }
        }
        splGeo.attributes.position.needsUpdate = true;
      }
    },
  };
}
