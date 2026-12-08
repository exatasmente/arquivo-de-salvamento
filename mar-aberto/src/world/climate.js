// The wind, the squalls and the fog of the world beyond the home waters. The home waters keep the field they were
// born with (island.js); out here it is the same kind of field made to go round: trade winds and westerlies by
// latitude, squalls that drift and wander all over the world, banks of fog that thicken towards the poles. Every
// term is periodic in x with a whole number of waves round the world, so nothing jumps at the seam.
import { WORLD, wrapX, wrapDx, rng, TAU } from './shape.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** The spatial frequency of `n` whole waves round the world. */
const K = (n) => TAU * n / WORLD.w;
const LAT = WORLD.h / 2;

/** How many squalls wander the open world. */
export const WORLD_SQUALLS = 16;
const MADE = new Map();
function squallBook(seed) {
  let book = MADE.get(seed);
  if (book) return book;
  book = [];
  for (let i = 0; i < WORLD_SQUALLS; i++) {
    const r = rng((seed ^ Math.imul(i + 7, 0x9e3779b1)) >>> 0);
    const z0 = (r() * 2 - 1) * 8200, drift = (0.25 + r() * 0.65) * (Math.cos(3 * Math.PI * z0 / LAT) > 0 ? -1 : 1);
    book.push({ x0: (r() - 0.5) * WORLD.w, z0, drift, ax: 400 + r() * 800, az: 500 + r() * 1000, q: r() * TAU, k: i % 4, j: i % 5 });
  }
  MADE.set(seed, book);
  if (MADE.size > 8) MADE.delete(MADE.keys().next().value);
  return book;
}

/** The squalls of the open world at time t: [{ x, z, r, life 0..1 }], about half of them there at any time. */
export function worldSqualls(seed, t) {
  return squallBook(seed).map((s) => ({
    x: wrapX(s.x0 + s.drift * t + s.ax * Math.sin(t / (900 + 310 * s.k) + s.q)),
    z: clamp(s.z0 + s.az * Math.sin(t / (1250 + 270 * s.k) + s.q * 1.7), -8800, 8800),
    r: 380 + 140 * s.k,
    life: Math.max(0, Math.sin(t / (700 + 190 * s.j) + s.q * 0.9)) ** 2,
  }));
}

/** The wind over the open world at (x, z), time t: the vector the air moves towards, m/s. `squalls` are worldSqualls(seed, t). */
export function farWind(p0, p1, x, z, t, squalls) {
  const lat = clamp(z / LAT, -1, 1), a3 = 3 * Math.PI * lat;
  // Trade winds blowing west at the equator, westerlies at a third of the way to the poles, easterlies beyond.
  const u0 = -Math.cos(a3), v0 = -0.3 * Math.sin(a3);
  let dir = Math.atan2(v0, u0) + 0.7 * Math.sin(t / 1400 + p1) + 0.3 * Math.sin(K(12) * x + t / 300 + p1) * Math.cos(z / 610 - t / 370);
  dir += 0.22 * Math.sin(t / 53 + K(28) * x + p0) + 0.14 * Math.sin(t / 29 - z / 170 + p1);
  const patch = Math.sin(K(21) * (x + t * 3) + p0) * Math.cos((z - t * 2) / 270 + p1);
  const gust = 0.6 * Math.sin(t / 7 + K(163) * x) * Math.sin(t / 11 + z / 55) + 1.1 * Math.sin(t / 71 + p1 + K(22) * x);
  let speed = Math.max(1.5, (6.2 + 2.0 * Math.sin(t / 900 + p0) + 1.8 * patch + gust) * (1 + 0.22 * Math.max(0, u0) + 0.2 * smooth(0.6, 1, Math.abs(lat))));
  let wx = Math.cos(dir) * speed, wz = Math.sin(dir) * speed;
  for (const q of squalls) {
    const dx = wrapDx(x - q.x), dz = z - q.z;
    if (Math.abs(dx) > q.r * 1.3 || Math.abs(dz) > q.r * 1.3) continue;
    const d = Math.hypot(dx, dz) || 1, k = q.life * smooth(q.r * 1.3, q.r * 0.3, d);
    if (k <= 0) continue;
    const s2 = speed * (1 + 0.8 * k), tx = -dz / d, tz = dx / d;
    wx = (wx / speed) * s2 * (1 - 0.5 * k) + tx * s2 * 0.5 * k;
    wz = (wz / speed) * s2 * (1 - 0.5 * k) + tz * s2 * 0.5 * k;
    speed = Math.hypot(wx, wz) || speed;
  }
  return [wx, wz];
}

/**
 * The current over the open world at (x, z), time t: the vector the water moves along, m/s. The same kind of
 * field as the wind, made to go round: the trade-wind bands drive it west at the equator and east a third of the
 * way to the poles, and whole-number waves round the world close those bands into great gyres, with smaller
 * eddies riding on them. It depends only on the seed (through p0, p1), the place and the time, and never on any
 * boat: a boat adrift in it is carried at the water's own speed. It is slow — a fraction of a metre a second,
 * against the wind's several — and it fades out towards the ice, where there is no water to carry anything.
 * Every term is periodic in x with a whole number of waves round the world, so nothing jumps at the seam.
 */
export function farCurrent(p0, p1, x, z, t) {
  const lat = clamp(z / LAT, -1, 1), a3 = 3 * Math.PI * lat;
  // The zonal bands, as the wind's: west at the equator, east in the middle latitudes.
  let u = -0.5 * Math.cos(a3), v = 0;
  // The gyres: the bands bend round in the east-west direction, so the water turns back on itself in great
  // loops — north on one side of a loop, south on the other, the turn reversing across the equator. The
  // sine and cosine are a quarter-wave apart, which is what makes the water go round rather than merely sway.
  const ph = K(3) * x + p0 + t / 2400;
  u += 0.22 * Math.sin(ph) * Math.sin(a3);
  v += 0.22 * Math.cos(ph) * Math.sin(a3);
  // Smaller eddies, drifting slowly eastward, that roughen the gyres without moving their means.
  const ed = K(7) * x + t / 900 + p1;
  u += 0.1 * Math.sin(ed) * Math.cos(z / 900 - t / 1200);
  v += 0.1 * Math.cos(ed) * Math.sin(z / 900 - t / 1200);
  // Towards the ice the water stills: nothing is carried into the pack.
  const ice = 1 - smooth(0.85, 0.97, Math.abs(lat));
  u *= ice; v *= ice;
  const sp = Math.hypot(u, v);
  if (sp > 0.9) { u *= 0.9 / sp; v *= 0.9 / sp; }
  return [u, v];
}

/** The weather over the open world at (x, z), time t: the same keys as the home waters' (see island.js weatherAt). */
export function farWeather(p0, p1, x, z, t, squalls) {
  let storm = 0, near = 0;
  for (const q of squalls) {
    const dx = wrapDx(x - q.x), dz = z - q.z;
    if (Math.abs(dx) > q.r * 1.8 || Math.abs(dz) > q.r * 1.8) continue;
    const d = Math.hypot(dx, dz);
    storm = Math.max(storm, q.life * smooth(q.r, q.r * 0.25, d));
    near = Math.max(near, q.life * smooth(q.r * 1.8, q.r * 0.6, d));
  }
  const lat = Math.abs(clamp(z / LAT, -1, 1));
  const sky = 0.5 + 0.5 * Math.sin(t / 1700 + p1 * 3);
  const cover = clamp(0.12 + 0.34 * sky + 0.85 * near + 0.12 * smooth(0.5, 1, lat), 0, 1);
  const bank = Math.max(0, Math.sin(t / 2300 + p0 * 5 + lat * 2) - 0.62) * 2.6 * (1 + 0.7 * smooth(0.5, 1, lat));
  const fog = clamp(bank * (0.6 + 0.4 * Math.sin(K(9) * x + p1) * Math.cos(z / 640 - p0)), 0, 1) * (1 - storm);
  const ressaca = clamp((Math.sin(t / 2900 + p1 * 2) - 0.55) * 2.4, 0, 1);
  const swell = 1 + 0.9 * storm + 0.15 * Math.sin(t / 800 + p1) + 0.6 * ressaca;
  return { cover, rain: smooth(0.3, 0.75, storm), storm, fog, swell, ressaca, runup: clamp(0.5 + 2.3 * (swell - 1), 0.4, 4) };
}
