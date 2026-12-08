// The light of the sea over a day, from the sea's shared clock: most of the cycle the videos' bright toon day (the
// Breu's style ilha-aquarela: no tone curve, four flat bands, thin ink), a golden hour with long shadows as the sun
// goes down (ilha-dourada: neutral tone curve, faceted matte surfaces), a short blue night with stars and the lamps
// lit, and a quick dawn back to the day. The same for both people: it depends on the clock only.
//
// The materials carry two palettes per vertex (colA the golden hour's, colB the day's) and blend them with the light
// by a shared uniform (kit.js); the night uses the day's palette under a dim blue moon.

export const LOOKS = {
  golden: {
    ambient: 1.1, key: 3.2,
    skyTop: '#5b4fd0', skyMid: '#ff7fb0', skyLow: '#ffc27a', skyLight: '#ffd6e8', groundLight: '#6a5a8a',
    sun: '#ffd9a8', sunDisc: '#ffe2b8', sunGlow: 0.35,
    grass: '#7fe08a', grassHill: '#d4f27a', earth: '#ff9a62', earthBand: '#c0566a', rock: '#b9a7c9', trunk: '#8a5a44',
    leafA: '#ff6f8f', leafB: '#3fd49a', leafC: '#ffc23f', wall: '#fff1e0', roof: '#ff6f61',
    sea: '#22d3c8', seaDeep: '#2a7fb0', lampPower: 8, beam: 0.08, mote: '#fff0c0', foam: '#fff1e0',
    fog: '#ffb890', fogNear: 160, fogFar: 2700, lamp: '#ffd27a', outline: '#1f2954', disc: 1.5, halo: 0.8, stars: 0,
  },
  day: {
    ambient: 1.4, key: 2.6,
    skyTop: '#4fb6f0', skyMid: '#9fe0ff', skyLow: '#e9fbff', skyLight: '#e0f6ff', groundLight: '#7a8ad0',
    sun: '#ffffff', sunDisc: '#fff1a8', sunGlow: 0.08,
    grass: '#6fe08a', grassHill: '#b8f27a', earth: '#ffb36b', earthBand: '#e07a5a', rock: '#a8b8ff', trunk: '#b0704a',
    leafA: '#ff7ab0', leafB: '#3fd08a', leafC: '#ffe066', wall: '#ffffff', roof: '#6a7cff',
    sea: '#38d4e8', seaDeep: '#2f8fe0', lampPower: 6, beam: 0, mote: '#ffffff', foam: '#ffffff',
    fog: '#c9f0ff', fogNear: 220, fogFar: 3300, lamp: '#fff3a0', outline: '#1f2954', disc: 1, halo: 0.12, stars: 0,
  },
  night: {
    ambient: 0.75, key: 0.8,
    skyTop: '#060c26', skyMid: '#14265a', skyLow: '#2c4684', skyLight: '#5a74c0', groundLight: '#1c2448',
    sun: '#a8bcff', sunDisc: '#eef2ff', sunGlow: 0.12,
    grass: '#3f7a72', grassHill: '#5a8a7a', earth: '#7a6a8a', earthBand: '#5a4a72', rock: '#6a74a0', trunk: '#4a3a4a',
    leafA: '#8a5a8a', leafB: '#2a6a6a', leafC: '#8a8a5a', wall: '#a8b4e0', roof: '#3a4a8a',
    sea: '#1d5a86', seaDeep: '#0e2a58', lampPower: 14, beam: 0.16, mote: '#b0c8ff', foam: '#a8c0f0',
    fog: '#1e2d5e', fogNear: 90, fogFar: 1900, lamp: '#ffc46a', outline: '#070b22', disc: 0.9, halo: 0.25, stars: 1,
  },
};
// The two palettes the meshes are painted with (colA, colB), by the names the painting code reads.
LOOKS.past = LOOKS.golden;
LOOKS.future = LOOKS.day;

/** Seconds of the sea's clock in one day. */
export const DAY_LENGTH = 1440;
/** Where in the day the clock's zero falls (0 = sunrise): a fresh morning. */
const T0 = 0.1;
/** The share of the day the sun is up (the rest is the night, sunset to sunrise). */
const SUN_UP = 0.87;
/** The sun's highest elevation (degrees). */
const NOON = 56;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hex = (c) => [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255];
const toHex = (v) => '#' + v.map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0')).join('');

/** A colour between two hex colours (in display space, as the styles are written). */
export const mixHex = (a, b, k) => { const A = hex(a), B = hex(b); return toHex(A.map((x, i) => x + (B[i] - x) * k)); };

function mix(a, b, k) {
  const out = {};
  for (const key of Object.keys(a)) {
    const x = a[key], y = b[key];
    if (typeof x === 'number') out[key] = x + (y - x) * k;
    else if (typeof x === 'string' && x[0] === '#') out[key] = mixHex(x, y, k);
    else out[key] = k < 0.5 ? x : y;
  }
  return out;
}

/** The phase of the day (0..1, 0 = sunrise) at the sea's clock t (seconds). */
export const phaseOf = (t) => ((((t / DAY_LENGTH) + T0) % 1) + 1) % 1;
/** Named moments of the day, as phases (for a tool or a test). */
export const PHASES = { morning: 0.1, noon: 0.435, golden: 0.81, dusk: 0.865, night: 0.93, dawn: 0.995 };

/**
 * The light at a phase of the day: { phase, L (the look's colours and numbers), toon (0 golden .. 1 day palette and
 * bands), night (0..1), lamps (0..1), elevation (degrees, negative under the horizon), dir (unit vector towards the
 * light that casts the shadows: the sun, or the moon at night), key (its intensity), sun, moon }.
 */
export function lightAt(phase) {
  const p = ((phase % 1) + 1) % 1;
  const u = p / SUN_UP, up = u <= 1;
  const v = up ? 0 : (p - SUN_UP) / (1 - SUN_UP);
  const el = up ? NOON * Math.sin(Math.PI * u) : -16 * Math.sin(Math.PI * v);
  // the golden hour is the evening's; the morning turns to the day sooner
  const toon = up ? (u < 0.5 ? sm(4, 12, el) : sm(12, 26, el)) : 1;
  const night = sm(1.5, -6, el);
  const lamps = sm(8, -1, el);
  const L = mix(mix(LOOKS.golden, LOOKS.day, toon), LOOKS.night, night);
  // the dusk: a warm horizon just after the sun goes, before the blue
  if (el < 5) {
    const dusk = sm(5, -0.5, el) * (1 - sm(-1.5, -7, el));
    L.skyLow = mixHex(L.skyLow, '#ff8f72', dusk * 0.6);
    L.skyMid = mixHex(L.skyMid, '#c06aa0', dusk * 0.35);
    L.fog = mixHex(L.fog, '#c07a90', dusk * 0.45);
  }
  const az = up ? -Math.PI * u : -Math.PI * (1 - v);   // from +x (east) through north (-z) to west
  const se = Math.max(el, 0) * Math.PI / 180;
  const sun = [Math.cos(se) * Math.cos(az), Math.sin(se), Math.cos(se) * Math.sin(az)];
  const me = 50 * Math.PI / 180, maz = 0.5 + 0.9 * v;   // the moon, high in the south through the night
  const moon = [Math.cos(me) * Math.cos(maz), Math.sin(me), Math.cos(me) * Math.sin(maz)];
  const useMoon = el < 0;
  const lift = Math.sin(3 * Math.PI / 180);
  const dir = useMoon ? moon : [sun[0], Math.max(sun[1], lift), sun[2]];
  const len = Math.hypot(...dir);
  const key = useMoon ? L.key * sm(-0.5, -5, el) : L.key * (0.25 + 0.75 * sm(0, 7, el));
  return { phase: p, L, toon, night, lamps, elevation: el, dir: dir.map((x) => x / len), key, sun, moon, sunUp: up };
}
