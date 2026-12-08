// The wind made visible over the water: thin white streaks of air that drift along windAt round the eye, a little above
// the waves, longer and quicker where it blows harder, each living a few seconds (it grows in, runs, thins out) and
// wriggling as it goes, the way toon seas draw the wind. One mesh, one draw; the streaks never cross land.
import { windAt, groundY } from '../world/island.js';

const SEG = 7;

export function createWind(kit, sea, { quality = 'alta' } = {}) {
  const T = kit.T;
  const N = quality === 'celular' ? 80 : 170, BOXES = quality === 'celular' ? [26, 60] : [30, 75];
  const pos = new Float32Array(N * (SEG + 1) * 2 * 3), col = new Float32Array(N * (SEG + 1) * 2 * 4), idx = [];
  for (let s = 0; s < N; s++) for (let i = 0; i < SEG; i++) {
    const a = (s * (SEG + 1) + i) * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('color', new T.BufferAttribute(col, 4));
  geo.setIndex(idx);
  const mat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, fog: true });
  const mesh = new T.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.name = 'wind'; mesh.renderOrder = 3;
  // each streak: a seed place in a box that moves with the air, a phase in its life, a length and a height
  const hash = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  const S = Array.from({ length: N }, (_, i) => ({ box: BOXES[i % 2], ox: hash(i, 1) * 200, oz: hash(i, 2) * 200, ph: hash(i, 3), life: 4 + hash(i, 4) * 4, len: 0.7 + hash(i, 5) * 0.6, y: 0.4 + hash(i, 6) * 2.6, wig: hash(i, 7) * 6.28 }));
  const c = new T.Color('#ffffff');
  let alpha = 0.85;
  // How far the air has carried the streaks: added up frame by frame, so a shift of the wind bends their path
  // from here on and never throws them across the sea.
  const drift = [0, 0];
  /** `t` is the sea's clock (what the wind is asked of); `ts` the short time things move by; `dt` the frame. */
  function update(t, eye, ts = t, dt = 1 / 60) {
    const w0 = windAt(eye.x, eye.z, t), sp0 = Math.hypot(w0[0], w0[1]) || 1;
    drift[0] = (drift[0] + w0[0] * 0.9 * dt) % 4000; drift[1] = (drift[1] + w0[1] * 0.9 * dt) % 4000;
    // how many show: nearly none in a lull, all of them in a blow
    const share = 0.08 + 0.92 * Math.min(1, Math.max(0, (sp0 - 2.5) / 8));
    for (let s = 0; s < N; s++) {
      const q = S[s];
      if (hash(s, 9) > share) { for (let i = 0; i <= SEG; i++) { const k = (s * (SEG + 1) + i) * 2; col[k * 4 + 3] = 0; col[k * 4 + 7] = 0; } continue; }
      // the air carries the box: a streak's place drifts with the wind at the eye, wrapped round the eye
      const life = ((ts / q.life + q.ph) % 1 + 1) % 1, cycle = Math.floor(ts / q.life + q.ph);
      const BOX = q.box, jx = hash(s, 10 + cycle) * BOX * 2, jz = hash(s, 20 + cycle) * BOX * 2;
      let x = q.ox + jx + drift[0], z = q.oz + jz + drift[1];
      x = ((((x - eye.x) % (BOX * 2)) + BOX * 3) % (BOX * 2)) - BOX + eye.x;
      z = ((((z - eye.z) % (BOX * 2)) + BOX * 3) % (BOX * 2)) - BOX + eye.z;
      const w = windAt(x, z, t), sp = Math.hypot(w[0], w[1]) || 1, dx = w[0] / sp, dz = w[1] / sp;
      const L = q.len * (2.5 + sp * 0.7);
      const fade = Math.sin(Math.PI * life) ** 1.5 * Math.min(1, sp / 6);
      const land = groundY(x, z) !== null || groundY(x - dx * L, z - dz * L) !== null;
      const base = sea.height(x, z, t) + q.y;
      for (let i = 0; i <= SEG; i++) {
        const u = i / SEG;
        // the streak grows from its head: its tail shows only as it lives
        const along = -u * L * Math.min(1, life * 2.2);
        const wig = Math.sin(u * 4 + ts * 1.1 + q.wig) * 0.35 * Math.min(1, sp / 6) * u;
        const px = x + dx * along - dz * wig, pz = z + dz * along + dx * wig;
        const width = 0.1 * Math.sin(Math.PI * Math.min(1, u * 1.1 + 0.02)) + 0.012;
        const a = land ? 0 : alpha * fade * Math.sin(Math.PI * u) ** 0.6;
        const k = (s * (SEG + 1) + i) * 2;
        const hx = -dz * width * 0.75, hz = dx * width * 0.75, hy = width * 0.7;
        pos.set([px + hx, base + hy, pz + hz, px - hx, base - hy, pz - hz], k * 3);
        col.set([c.r, c.g, c.b, a, c.r, c.g, c.b, a], k * 4);
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    void sp0;
  }
  return {
    mesh, update,
    /** The streaks' colour and strength for the light (whiter by day, faint blue at night). */
    setLook(L, night) { c.set(night > 0.5 ? '#c8d8ff' : '#ffffff'); alpha = 0.85 - 0.35 * night; },
  };
}
