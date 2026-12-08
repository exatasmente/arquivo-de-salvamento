// The sea at the shore, besides the breakers the sea itself draws: the wash on each island's beach (a skin over the
// strip of ground just above the water, where the water runs up, slides back and leaves the sand dark and wet for a
// moment, with foam left at the top of each run; on rocks a white surge instead), and the spray thrown up where the
// waves hit rocks and the ends of piers. One wash mesh per built island; the spray is one pool for the whole sea.
// The wash's twin on the CPU is sea.js `washAt` (the world's `washAt(x, z)`).
import { shoreOf, terrainY } from '../world/island.js';
import { waterEdgeOut } from './coast.js';
import { SURF, isRocky, exposure, washAt as washShape, surfShape, breakAt } from './sea.js';

// up the beach from just inside the still water's edge (metres), each a ring of the strip
const STRIP = [-1.2, -0.4, 0, 0.5, 1, 1.6, 2.3, 3.1, 4, 5, 6.2, 7.5];

/** The wash's uniforms, shared by every island (the world sets them each frame). */
export const WASH = {
  uST: { value: 0 }, uSurf: { value: null }, uSwellDir: { value: null },
  uWater: { value: null }, uFoam: { value: null }, uWet: { value: null }, uFog: { value: null }, uNear: { value: 100 }, uFar: { value: 3000 },
};

/** The wash strip of an island, as a generator (it yields every few dozen angles: a great island's coast is long). */
export function* createWash(T, isl) {
  const m = Math.max(48, Math.round((2 * Math.PI * isl.r) / 1.6)), pos = [], aux = [], idx = [];
  const rock = isRocky(isl);
  const edges = [];
  for (let j = 0; j < m; j++) {
    const a = (j / m) * Math.PI * 2, sr = shoreOf(isl, a), we = waterEdgeOut(isl, a);
    edges.push(we);
    STRIP.forEach((up) => {
      // a skin over the beach: from just in the water at its edge up the sand (wet, then dry)
      const r = sr + we - up, x = isl.x + Math.cos(a) * r, z = isl.z + Math.sin(a) * r;
      pos.push(x, terrainY(x, z) + 0.03, z);
      aux.push(up, a, rock);
    });
    if (j % 48 === 47) yield 'wash';
  }
  const S = STRIP.length;
  for (let j = 0; j < m; j++) for (let k = 0; k < S - 1; k++) {
    const a = j * S + k, b = ((j + 1) % m) * S + k;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('aux', new T.Float32BufferAttribute(aux, 3));
  g.setIndex(idx);
  const mat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: WASH,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `attribute vec3 aux; varying vec3 vA; varying float vDepth;
      void main() { vA = aux; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `uniform float uST, uNear, uFar; uniform vec4 uSurf; uniform vec2 uSwellDir; uniform vec3 uWater, uFoam, uWet, uFog;
      varying vec3 vA; varying float vDepth;
      float sm(float a, float b, float v) { float t = clamp((v - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
      void main() {
        float d = max(vA.x, 0.0), a = vA.y, rock = vA.z;
        float expo = clamp(0.3 + 0.7 * -dot(vec2(cos(a), sin(a)), uSwellDir), 0.12, 1.0);
        float r = uSurf.x, P = 7.0 - 1.5 * r, set = 0.55 + 0.45 * sin(uST * 0.15 + a * 1.3);
        float R = uSurf.y * expo * (0.6 + 0.4 * set) * (rock > 0.5 ? 0.6 : 1.0);
        float c = fract(uST / P + 0.35 * sin(a * 5.0) + 0.15);
        float front = R * (c < 0.32 ? sin(c / 0.32 * 1.5707963) : pow(1.0 - (c - 0.32) / 0.68, 1.4));
        // a ragged front: the wash never runs up in a straight line
        front *= 0.85 + 0.15 * sin(a * 97.0 + c * 6.0) + 0.08 * sin(a * 211.0);
        float w = fwidth(d) * 1.5 + 0.04;
        float water = 1.0 - sm(front - w, front + w, d);
        float edge = sm(front - 0.35 - w, front - 0.05, d) * water;
        // the sand stays dark where the water was, drying from the top down as it slides back
        float wet = sm(R * 1.02, R * 0.8, d) * (c < 0.32 ? 0.0 : sm(1.0, 0.0, (c - 0.32) * P / 3.5)) * (1.0 - water);
        // foam left at the top of the run, fading
        float lace = (c < 0.32 ? 0.0 : sm(R + 0.2, R - 0.05, d) * sm(R - 0.35, R - 0.1, d)) * (1.0 - (c - 0.32) * 1.4) * (0.6 + 0.4 * sin(a * 157.0 + d * 9.0));
        vec4 col = vec4(0.0);
        if (rock > 0.5) {
          // on rock: a white surge that boils and drains
          float surge = water * (0.55 + 0.45 * sin(a * 83.0 + d * 7.0 - uST * 3.0));
          col = vec4(uFoam, clamp(surge * 0.9 + edge * 0.5, 0.0, 0.95));
          col = mix(col, vec4(uWet, 0.3), wet * (1.0 - col.a));
        } else {
          // clear water over the sand: a pale sheet, white at its front
          col = vec4(mix(uWater, uFoam, 0.2 + 0.8 * edge), water * (0.35 + 0.55 * edge));
          col = col.a > 0.01 ? col : vec4(uWet, 0.32 * wet);
          col = mix(col, vec4(uFoam, 0.8), clamp(lace, 0.0, 1.0) * (1.0 - water));
        }
        float f = sm(uNear, uFar, vDepth);
        gl_FragColor = vec4(mix(col.rgb, uFog, f), col.a * (1.0 - f));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(g, mat);
  mesh.name = `wash-${isl.id}`; mesh.renderOrder = 1; mesh.frustumCulled = false;
  // where the wash may be seen and heard: points every few metres along the shore
  const pts = [];
  for (let j = 0; j < m; j += 2) { const a = (j / m) * Math.PI * 2, sr = shoreOf(isl, a) + edges[j]; pts.push([isl.x + Math.cos(a) * sr, isl.z + Math.sin(a) * sr, a]); }
  return { mesh, rock, pts, dispose() { g.dispose(); mat.dispose(); } };
}

/** The wash over the ground at (x, z) of island `isl` at short time t: how deep, in metres (0 when dry). */
export function washDepth(isl, x, z, t) {
  const a = Math.atan2(z - isl.z, x - isl.x), off = Math.hypot(x - isl.x, z - isl.z) - shoreOf(isl, a), d = waterEdgeOut(isl, a) - off;
  if (d < 0) return 0;
  const w = washShape(d, a, isRocky(isl), exposure(a), t);
  return w.cover > 0 ? 0.03 + 0.12 * w.cover : 0;
}

/**
 * The spray where waves hit rocks and the ends of piers: a pool of soft dots, thrown up when a breaker reaches a
 * rocky shore or a pier's end near the eye, blown with the wind, falling back.
 */
export function createShoreSpray(T, { quality = 'alta' } = {}) {
  const N = quality === 'celular' ? 140 : 320;
  const P = new Float32Array(N * 3), V = new Float32Array(N * 3), L = new Float32Array(N);
  for (let i = 0; i < N; i++) P[i * 3 + 1] = -1e4;
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3));
  const tex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const r = x.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.5, 'rgba(255,255,255,0.6)'); r.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = r; x.fillRect(0, 0, 32, 32); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; })();
  const mat = new T.PointsMaterial({ color: '#ffffff', map: tex, size: 0.7, transparent: true, opacity: 0.85, depthWrite: false });
  const points = new T.Points(g, mat); points.frustumCulled = false; points.name = 'shore-spray';
  let next = 0;
  const lastP = new Map();
  function throwUp(x, y, z, k, out) {
    const n = Math.round(k * (quality === 'celular' ? 10 : 22));
    for (let j = 0; j < n; j++) {
      const i = next; next = (next + 1) % N;
      P.set([x + (Math.random() - 0.5) * 1.6, y + Math.random() * 0.3, z + (Math.random() - 0.5) * 1.6], i * 3);
      const up = 2 + Math.random() * (3 + 6 * k), s = 0.5 + Math.random() * 1.5;
      V.set([-out[0] * s + (Math.random() - 0.5), up, -out[1] * s + (Math.random() - 0.5)], i * 3);
      L[i] = 0.8 + Math.random() * 0.7;
    }
  }
  return {
    points,
    /** A few drops kicked up at (x, y, z): feet in the shallows. */
    splash(x, y, z, k = 0.3) {
      const n = Math.max(1, Math.round(k * 6));
      for (let j = 0; j < n; j++) {
        const i = next, a = Math.random() * Math.PI * 2; next = (next + 1) % N;
        P.set([x + Math.cos(a) * 0.2, y + 0.02, z + Math.sin(a) * 0.2], i * 3);
        V.set([Math.cos(a) * (0.4 + Math.random()), 1 + Math.random() * 1.6 * k, Math.sin(a) * (0.4 + Math.random())], i * 3);
        L[i] = 0.35 + Math.random() * 0.25;
      }
    },
    /**
     * Each frame: `sources` [{ key, x, z, a, out: [dx, dz] (towards the sea), y, rock (1 rock, 2 a pier's end), off }],
     * the short time `ts`, `dt`, the wind there, the level of the sea.
     */
    update(sources, ts, dt, wind, level, foam) {
      const [Wz, Lw, Pw] = surfShape();
      for (const s of sources) {
        // the breaker arrives at the shore when its phase passes the crest at off = s.off
        const p = s.off / Lw + ts / Pw + 0.35 * Math.sin(s.a * 5), prev = lastP.get(s.key);
        lastP.set(s.key, p);
        if (prev == null || Math.floor(prev - 0.25) === Math.floor(p - 0.25)) continue;
        const set = 0.55 + 0.45 * Math.sin(ts * 0.15 + s.a * 1.3);
        const k = Math.min(1, (0.15 + 1.1 * SURF.ressaca + 0.25 * (SURF.swell - 1)) * exposure(s.a) * set * (s.rock === 2 ? Math.max(0, SURF.ressaca * 1.4 - 0.3) : 1));
        if (k > 0.12) throwUp(s.x, s.y ?? level + 0.2, s.z, k, s.out);
      }
      let any = false;
      for (let i = 0; i < N; i++) {
        if (L[i] <= 0) continue;
        any = true; L[i] -= dt;
        if (L[i] <= 0) { P[i * 3 + 1] = -1e4; continue; }
        V[i * 3] += (wind[0] - V[i * 3]) * 0.8 * dt; V[i * 3 + 2] += (wind[1] - V[i * 3 + 2]) * 0.8 * dt; V[i * 3 + 1] -= 9.8 * dt;
        P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      }
      if (any) g.attributes.position.needsUpdate = true;
      if (foam) mat.color.copy(foam);
      void Wz; void breakAt;
    },
  };
}
