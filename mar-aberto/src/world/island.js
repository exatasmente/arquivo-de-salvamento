// The sea as numbers: a round world of islands made from one seed, the ground of each, the piers where a ship
// ties up, the wind over the water, and the grid the two build on. Pure data and arithmetic, no three: the world
// draws itself on these numbers, the rules read them, and the server runs the same file.
// Metres. +x is east, +z is south, y is up; the origin is the middle of the home island. The mean sea is y = 0.
// The world goes round in x (WORLD); the square of side 2 × SEA round the origin is the home waters, an archipelago
// of 26 islands every sea is born with; the lands beyond it come from globe.js, made once on the server.
import {
  rng, KINDS, SEA_LEVEL, DEEP, SHELF, PLATEAU, shoreOf, riverAt, makeRiver, finishIsland, terrainIn, nearestIn, pierIn, near, blockList,
  WORLD, BLOCK, ICE, wrapX, wrapDx, blockOf, makeIndex, mooringIn, opensOutIn, anchorageIn,
} from './shape.js';
import { makeGlobe } from './globe.js';
import { worldSqualls, farWind, farWeather, farCurrent } from './climate.js';

export { rng, KINDS, SEA_LEVEL, DEEP, SHELF, PLATEAU, shoreOf, riverAt, WORLD, BLOCK, ICE, wrapX, wrapDx, blockOf };

/** Eye height above the ground. */
export const EYE = 1.6;
/** Half the side of the home waters: the square the sea's own archipelago lies in. */
export const SEA = 1500;
/** The three tides: the water's mean height at each. */
export const TIDES = [-0.9, -0.5, -0.15];
export const TIDE_NAMES = ['baixa', 'meia', 'cheia'];

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- the islands ---------------------------------------------------------------------------------------------

/** The home island: the same in every sea, so the two always start on familiar ground. Its pier stands in deep water. */
const HOME = {
  id: 0, kind: 'prado', name: 'casa', x: 0, z: 0, r: 72, plateau: PLATEAU,
  lobes: [[0.10, 2, 0.6], [0.06, 3, 2.1], [0.035, 5, 4.0]],
  hills: [{ x: 38, z: -34, r: 21, h: 8 }, { x: -38, z: 10, r: 24, h: 4.5 }],
  roll: 0.5, pier: Math.PI / 2, bays: [], spits: [], river: null, harbour: true,
};

/** The home waters: the 26 islands of a sea's own archipelago, from its seed (as they were before the world went round). */
function homeIslands(seed) {
  const r = rng(seed ^ 0x51ed270b), list = [{ ...HOME }];
  const names = ['norte', 'vento', 'pedra', 'sal', 'bruma', 'coral', 'farpa', 'longe', 'quilha', 'concha', 'gaivota', 'âncora', 'mastro', 'duna', 'fenda', 'alga', 'trovão', 'calma', 'ilhota', 'cedro', 'laje', 'ponta', 'baixio', 'enseada', 'remanso', 'costão', 'restinga', 'barra', 'cabo', 'recife'];
  const reach = (isl) => { let k = 1; for (const [amp] of isl.lobes) k += Math.abs(amp); return isl.r * k; };
  for (let tries = 0; list.length < 26 && tries < 6000; tries++) {
    // A few great islands with a river, some middling ones, many small.
    const pick = r(), great = list.length <= 3 || pick < 0.1, size = great ? 150 + r() * 90 : pick < 0.4 ? 70 + r() * 55 : 22 + r() * 42;
    // Nearer the home island early on, so the first sail is short; the far sea fills as the list grows.
    const far = (great ? 520 : 300) + Math.pow(r(), 0.7) * (SEA - 420) * Math.min(1, 0.35 + list.length / 12);
    const ang = r() * TAU, x = Math.round(Math.cos(ang) * far), z = Math.round(Math.sin(ang) * far);
    if (Math.abs(x) > SEA - size - 140 || Math.abs(z) > SEA - size - 140) continue;
    const lobes = [[0.06 + r() * 0.1, 2, r() * TAU], [0.03 + r() * 0.07, 3, r() * TAU], [0.02 + r() * 0.04, 5, r() * TAU]];
    const kind = KINDS[Math.floor(r() * KINDS.length)];
    const isl = { id: list.length, kind, name: names[(list.length - 1) % names.length], x, z, r: Math.round(size), plateau: 1.6 + r() * 1.6, lobes, hills: [], roll: 0.2 + r() * 0.6, pier: r() * TAU, bays: [], spits: [], river: null, harbour: false };
    if (list.some((o) => Math.hypot(o.x - x, o.z - z) < reach(o) + reach(isl) + 2 * SHELF + 90)) continue;
    // A bay: a bite out of the coast with deep water in it. An island with one is a natural harbour, and its pier
    // stands inside the bay.
    if (isl.r >= 45 && r() < (great ? 0.9 : 0.5)) {
      const a = r() * TAU;
      isl.bays.push({ a, w: 0.3 + r() * 0.22, bite: 0.2 + r() * 0.16 });
      isl.pier = a + (r() - 0.5) * 0.2; isl.harbour = true;
    }
    // A restinga: a long low bar of sand off a gentle shore, joined to it at one end, with a lagoon behind.
    if ((kind === 'areia' || kind === 'prado') && isl.r >= 34 && r() < 0.6) {
      const a0 = isl.bays.length ? isl.bays[0].a + Math.PI * (0.5 + r() * 0.6) : r() * TAU;
      // Far enough out that there is water behind it: a sand shore dries for some fifteen metres at the still water's level.
      isl.spits.push({ a0, a1: a0 + 0.7 + r() * 0.8, off: 34 + r() * 22, half: 2.6 + r() * 1.6 });
    }
    const hills = kind === 'serra' ? 2 + Math.floor(r() * 2) : kind === 'areia' ? 0 : Math.floor(r() * 3);
    for (let i = 0; i < hills; i++) {
      const ha = r() * TAU, hd = r() * isl.r * 0.5, hr = Math.max(8, isl.r * (0.2 + r() * 0.25));
      isl.hills.push({ x: Math.round(x + Math.cos(ha) * hd), z: Math.round(z + Math.sin(ha) * hd), r: Math.round(hr), h: +((kind === 'serra' ? 6 : 2.5) + r() * (kind === 'serra' ? 12 : 5)).toFixed(1) });
    }
    if (great) isl.river = makeRiver(isl, r);
    list.push(isl);
  }
  for (const isl of list) finishIsland(isl);
  return list;
}

/** A land of the globe as the sea holds it: its raw record (what the server sent) made whole. */
const landOf = (raw) => finishIsland({ ...raw, river: raw.river ? { ...raw.river } : null });

/**
 * The islands of a sea, from its seed: the 26 of the home waters, exactly as they have always been (ids 0 … 25), and
 * after them the lands of the globe (ids from 26: each island's id is its place in the list). With `globe` given, the
 * lands are those it holds, as they are; without it they are made here.
 */
export function islandsOf(seed, globe) {
  const home = homeIslands(seed);
  for (const h of home) { h.continent = null; h.region = blockOf(h.x, h.z); h.area = 0; }
  globe ??= makeGlobe(seed);
  return home.concat(globe.islands.map(landOf));
}

// One sea is in use at a time: the rules name it before they decide anything (useSea), so the ground they ask
// about is that sea's. A device plays one sea; the server names the sea of each thing it is asked.
const seas = new Map();
let SEA_NOW = null;

const unpack = (b64) => { const s = atob(b64), out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; };
function buildSea(seed, globe) {
  globe ??= makeGlobe(seed);
  const islands = islandsOf(seed, globe);
  return { seed, tag: globe.tag, globe, islands, ix: makeIndex(islands), grid: globe.grid ? unpack(globe.grid.data) : null, cache: {} };
}
/**
 * Names the sea every question below is about. Cheap when it is the same sea as last time. `globe` is the world
 * beyond the home waters as the server made it; a device without one (a local game, the tests) makes it from the seed.
 */
export function useSea(seed, globe) {
  const s = seed >>> 0;
  if (SEA_NOW && SEA_NOW.seed === s && (!globe || globe.tag === SEA_NOW.tag)) return SEA_NOW.islands;
  let sea = seas.get(s);
  if (!sea || (globe && globe.tag !== sea.tag)) {
    sea = buildSea(s, globe);
    seas.delete(s); seas.set(s, sea);
    if (seas.size > 64) seas.delete(seas.keys().next().value);
  }
  SEA_NOW = sea;
  return sea.islands;
}
const cur = () => SEA_NOW ?? (useSea(0), SEA_NOW);
/** Every island of the sea in use, the dense list: `islands()[id].id === id`. */
export const islands = () => cur().islands;
export const seaSeed = () => cur().seed;
/** What the sea in use keeps for itself (nodes, ports and the like): one object, gone with the sea. */
export const seaCache = () => cur().cache;
/** The globe of the sea in use, as the server sends it. */
export const globeOf = () => cur().globe;

/** The islands whose shore is within `radius` metres of (x, z), the shorter way round. */
export const islandsNear = (x, z, radius) => near(cur().ix, x, z, radius);

// ---- the areas and the continents ----------------------------------------------------------------------------------

const AREA_CELL = 256, AREA_NX = WORLD.w / AREA_CELL, AREA_NZ = WORLD.h / AREA_CELL;
/**
 * The sea area (x, z) is in: { id, kind: 'oceano' | 'mar' | 'golfo' | 'baía' | 'estreito' | 'canal' | 'gelo', name,
 * x, z (where its name is written on the chart), n (its cells of AREA_CELL metres) }. Land has the area of the
 * water it lies on.
 */
export function areaAt(x, z) {
  const sea = cur(), list = sea.globe.areas;
  x = wrapX(x);
  if (x >= -SEA && x <= SEA && z >= -SEA && z <= SEA) return list[0];
  const i = Math.floor((x + WORLD.w / 2) / AREA_CELL), j = clamp(Math.floor((z + WORLD.h / 2) / AREA_CELL), 0, AREA_NZ - 1);
  return list[sea.grid[j * AREA_NX + i]] ?? list[0];
}
/** The areas of the sea in use, by id (the first, id 0, is the home waters). */
export const areas = () => cur().globe.areas;
/** The continents: [{ id, name, islands: [ids], x, z }]. */
export const continents = () => cur().globe.continents;

// ---- piers and the ground ------------------------------------------------------------------------------------------

/** Where (x, z) is on a pier: that pier, or null. */
export const pierAt = (x, z) => pierIn(cur().ix, x, z);
export const onPier = (x, z) => pierAt(x, z) !== null;

/** The island whose shore is nearest (x, z), and how far inland the point is (negative out at sea). */
export const nearestIsland = (x, z) => nearestIn(cur().ix, x, z);

/**
 * The height of the ground at (x, z), dry or under water: the land, the beach as it goes on under the sea, a
 * river's bed, the bottom of the open sea (-DEEP). The still water lies at SEA_LEVEL.
 */
export const terrainY = (x, z) => terrainIn((SEA_NOW ?? cur()).ix, x, z);
/** How deep the still water is at (x, z): 0 or less on dry ground. */
export const depthAt = (x, z) => SEA_LEVEL - terrainIn((SEA_NOW ?? cur()).ix, x, z);

/**
 * The height of dry ground at (x, z), or null where there is water (a pier's deck counts as ground). Ground is dry
 * from the top of the beach up; the beach below that, which the tide and the wash cover, is asked of terrainY.
 */
export function groundY(x, z) {
  const t = terrainY(x, z), p = pierAt(x, z);
  if (p) return Math.max(t, p.y);
  return t >= 0 ? t : null;
}

/** Where a ship ties up at an island: beside the end of its pier, lying along it. { x, z, h } with h the ship's heading. */
export const mooringOf = mooringIn;

/**
 * Whether a ship drawing `draft` can sail out from (x, z) into open water: some straight run of `dist` metres from
 * it, in any of sixteen directions, over water it floats in all the way.
 */
export const opensOut = (x, z, draft, dist = 500) => opensOutIn(cur().ix, x, z, draft, dist);
/**
 * Where a ship drawing `draft` lies at an island: its mooring if the water there takes it and it can sail out; else
 * the nearest place out from the pier that does, lying along the pier like the mooring; null when there is none.
 */
export const anchorageOf = (isl, draft = 1.6) => anchorageIn(cur().ix, isl, draft);

/** True where nothing is built: the home fire's clearing, where the two arrive by the home yard, and each pier's landing. */
export function reservedNear(x, z) {
  if (Math.hypot(x, z - 6) < 9 || Math.hypot(x - 9, z - 63.5) < 9) return true;
  x = wrapX(x);
  for (const isl of blockList(cur().ix, x, z)) {
    const p = isl.dock, lx = p.x + p.c * (p.d0 - 2), lz = p.z + p.s * (p.d0 - 2);
    if (Math.hypot(x - lx, z - lz) < 8) return true;
  }
  return false;
}

// ---- the grid the two build on ------------------------------------------------------------------------------

/** A column is CELL by CELL metres; a storey is LEVEL metres high. A cell is [gx, level, gz], whole numbers. */
export const CELL = 2, LEVEL = 2.4;
/** Storeys a column may rise above its base, and cells a sea may hold. */
export const MAX_LEVELS = 6, MAX_CELLS = 4000;
/** How deep the water may be where a column is built on stilts; OFFSHORE is the old name for how far out that was. */
export const STILTS = 2.2, OFFSHORE = 12;
/** How far a room may reach sideways from something that carries it: a jetty, a balcony, half a bridge. */
export const REACH = 3;

export const columnOf = (x, z) => [Math.floor(x / CELL), Math.floor(z / CELL)];
export const columnCentre = (gx, gz) => [(gx + 0.5) * CELL, (gz + 0.5) * CELL];
export const floorY = (level) => level * LEVEL;
export const keyOf = (c) => `${c[0]},${c[1]},${c[2]}`;
export const cellOf = (key) => key.split(',').map(Number);

/**
 * The ground under a column (its corners and middle): { min, max, wet }, `wet` when part of it is water. Null
 * on a pier and in the water a ship needs beside it, and out at sea past OFFSHORE.
 */
export function columnGround(gx, gz) {
  let min = Infinity, max = -Infinity, wet = false;
  for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]]) {
    const x = wrapX((gx + dx) * CELL), z = (gz + dz) * CELL;
    for (const isl of blockList(cur().ix, x, z)) {
      const p = isl.dock, ex = x - p.x, ez = z - p.z;
      if (Math.abs(ex) > isl.reach + 24 || Math.abs(ez) > isl.reach + 24) continue;
      const along = ex * p.c + ez * p.s, across = -ex * p.s + ez * p.c;
      if (along > p.d0 - 2 && along < p.d1 + 6 && Math.abs(across) < p.half + 7) return null;
    }
    let y = groundY(x, z);
    if (y === null) { wet = true; y = 0; }
    if (y < min) min = y;
    if (y > max) max = y;
  }
  if (wet) {
    // Stilts stand in water up to STILTS deep: the shallows off a beach, a lagoon, a river.
    const [x, z] = columnCentre(gx, gz);
    if (depthAt(x, z) > STILTS) return null;
  }
  return { min, max, wet };
}
/**
 * The first storey of a column: the lowest floor that clears its ground and the high tide (a foundation, or
 * stilts over the water, fill what is left under it).
 */
export function baseLevel(gx, gz) {
  const g = columnGround(gx, gz);
  return g ? Math.max(1, Math.ceil((g.max - 0.5) / LEVEL)) : null;
}
/** True where a column may be built: land that is not too steep, or water near a shore, off the reserved places. */
export function buildable(gx, gz) {
  const g = columnGround(gx, gz);
  if (!g || (!g.wet && g.max - g.min > 2.2)) return false;
  const [x, z] = columnCentre(gx, gz);
  return !reservedNear(x, z);
}

/** The shipyard the home island has from the first day: on the beach east of the pier, its slip running down into the harbour. */
export const HOME_YARD = { x: 11, z: 63.8, yaw: -2.97 };
/** Where each of the two starts, on the home island: on the beach between the pier and the yard, looking at its slip. */
export const SPAWN = { a: { pos: [6.9, 1, 63.5], yaw: -2.51 }, b: { pos: [5.3, 1, 63.8], yaw: -2.36 } };

/** The way a look points, as a unit vector (yaw 0 looks north, to -z). */
export const forward = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];

/**
 * What already stands on the home island, so it is not bare on the first day: boxes [gx, gz, columns wide, columns
 * deep, storeys, lift, style]. `lift` storeys above the ground makes a box that something beside it carries.
 * `style` is 'v' (the fishing village) or 's' (solar).
 */
export const STARTERS = [
  [8, 6, 3, 2, 2, 0, 'v'], [10, 8, 1, 1, 1, 0, 'v'],
  [-9, -14, 1, 3, 2, 0, 'v'], [-7, -14, 1, 3, 2, 0, 'v'], [-8, -14, 1, 3, 1, 1, 'v'],
  [-25, 22, 2, 2, 1, 0, 'v'], [-23, 23, 2, 2, 1, 0, 'v'], [-25, 24, 1, 1, 1, 0, 'v'],
  [13, -10, 2, 2, 3, 0, 's'], [-13, 7, 3, 2, 1, 0, 's'], [-12, 7, 1, 1, 3, 0, 's'],
];
export const STYLES = { v: 'vila de pesca', s: 'solar' };

// ---- the weather and the wind -----------------------------------------------------------------------------------

/** How many squalls wander the home waters. */
const SQUALLS = 3;
/** How far past the home square's edge the home waters' own weather gives way to the world's. */
const FADE = 2000;
const seedPhases = () => { const s = cur().seed; return [(s % 6283) / 1000, ((s >>> 7) % 6283) / 1000]; };
/** How much of the weather at (x, z) is the home waters' own: 1 inside the square, 0 two kilometres beyond it. */
const homeWeight = (x, z) => {
  const dx = Math.max(0, Math.abs(wrapX(x)) - SEA), dz = Math.max(0, Math.abs(z) - SEA);
  return dx === 0 && dz === 0 ? 1 : 1 - smooth(0, FADE, Math.hypot(dx, dz));
};

function homeSqualls(t) {
  const [p0, p1] = seedPhases(), out = [];
  for (let i = 0; i < SQUALLS; i++) {
    const q = p0 + i * 2.1 + p1 * 0.5;
    const life = Math.max(0, Math.sin(t / (700 + 190 * i) + q * 0.9)) ** 2;
    out.push({ x: SEA * 0.85 * Math.sin(t / (900 + 310 * i) + q), z: SEA * 0.85 * Math.cos(t / (1250 + 270 * i) + q * 1.7), r: 380 + 120 * i, life });
  }
  return out;
}
/** The squalls of the home waters at time t: [{ x, z, r, life 0..1 }], the three that wander the home square on their own slow loops, each swelling and dying away (about half the time it is not there at all). */
export const squallsAt = (t) => homeSqualls(t);
/** Every squall of the sea at time t: the home waters' three first, then those that drift across the whole world (their x is brought round the seam). */
export const allSquallsAt = (t) => homeSqualls(t).concat(worldSqualls(cur().seed, t));

/**
 * The weather at (x, z) at time t (the sea's clock, seconds): { cover (cloud, 0 clear to 1 overcast), rain 0..1,
 * storm 0..1, fog 0..1, swell (how many times the calm sea's waves), ressaca 0..1 (a long swell from far away),
 * runup (metres of beach the wash climbs past the still water's edge) }. Fair for long stretches; clouds gather
 * ahead of a squall, rain falls under it, and now and then a bank of fog lies on part of the sea. The same for
 * both people: it depends only on the sea's seed, the place and the time. Nothing in it harms anyone. In the home
 * waters it is what it always was; beyond them it goes over into the world's, over two kilometres.
 */
export function weatherAt(x, z, t) {
  const [p0, p1] = seedPhases(), w = homeWeight(x, z);
  let home = null;
  if (w > 0) {
    let storm = 0, near = 0;
    for (const q of homeSqualls(t)) {
      const d = Math.hypot(x - q.x, z - q.z);
      storm = Math.max(storm, q.life * smooth(q.r, q.r * 0.25, d));
      near = Math.max(near, q.life * smooth(q.r * 1.8, q.r * 0.6, d));
    }
    const sky = 0.5 + 0.5 * Math.sin(t / 1700 + p1 * 3);
    const cover = clamp(0.12 + 0.34 * sky + 0.85 * near, 0, 1);
    const bank = Math.max(0, Math.sin(t / 2300 + p0 * 5) - 0.62) * 2.6;
    const fog = clamp(bank * (0.6 + 0.4 * Math.sin(x / 700 + p1) * Math.cos(z / 640 - p0)), 0, 1) * (1 - storm);
    // A ressaca: a long swell from storms far away, with or without a squall here. It comes for an hour or so
    // every few hours, the whole sea over, a little stronger on the side it comes from.
    const ressaca = clamp((Math.sin(t / 2900 + p1 * 2) - 0.55) * 2.4, 0, 1);
    // Kept short of a gale: at its worst the sea is about two and a half times a calm day's, a boat still sails it.
    const swell = 1 + 0.9 * storm + 0.15 * Math.sin(t / 800 + p1) + 0.6 * ressaca;
    home = { cover, rain: smooth(0.3, 0.75, storm), storm, fog, swell, ressaca, runup: clamp(0.5 + 2.3 * (swell - 1), 0.4, 4) };
    if (w === 1) return home;
  }
  const far = farWeather(p0, p1, x, z, t, worldSqualls(cur().seed, t));
  if (!home) return far;
  const out = {};
  for (const k of Object.keys(far)) out[k] = home[k] * w + far[k] * (1 - w);
  return out;
}

/**
 * The wind at (x, z) at time t (seconds of the sea's clock), as the vector it blows TOWARDS [wx, wz], in metres a
 * second. A trade wind that veers over the hours, shifts a point or two every minute or so, comes in puffs and
 * lulls and in wide patches that drift with it; in a squall it blows much harder and turns round the squall's
 * middle. The same for both people: it depends only on the sea's seed, the place and the time. Over the home
 * waters it is what it always was; beyond them it goes over, in two kilometres, into the world's winds, which
 * follow the latitude (trade winds, westerlies) and go round without a seam.
 */
export function windAt(x, z, t) {
  const [p0, p1] = seedPhases(), w = homeWeight(x, z);
  let home = null;
  if (w > 0) {
    let dir = p0 + 0.7 * Math.sin(t / 1400 + p1) + 0.3 * Math.sin(x / 520 + t / 300 + p1) * Math.cos(z / 610 - t / 370);
    dir += 0.22 * Math.sin(t / 53 + x / 230 + p0) + 0.14 * Math.sin(t / 29 - z / 170 + p1);
    const patch = Math.sin((x + t * 3) / 310 + p0) * Math.cos((z - t * 2) / 270 + p1);
    const gust = 0.6 * Math.sin(t / 7 + x / 40) * Math.sin(t / 11 + z / 55) + 1.1 * Math.sin(t / 71 + p1 + x / 300);
    let speed = Math.max(1.5, 6.2 + 2.0 * Math.sin(t / 900 + p0) + 1.8 * patch + gust);
    let wx = Math.cos(dir) * speed, wz = Math.sin(dir) * speed;
    for (const q of homeSqualls(t)) {
      const dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz) || 1;
      const k = q.life * smooth(q.r * 1.3, q.r * 0.3, d);
      if (k <= 0) continue;
      // Harder, and bent round the squall's middle.
      const s2 = speed * (1 + 0.8 * k), tx = -dz / d, tz = dx / d;
      wx = (wx / speed) * s2 * (1 - 0.5 * k) + tx * s2 * 0.5 * k;
      wz = (wz / speed) * s2 * (1 - 0.5 * k) + tz * s2 * 0.5 * k;
      speed = Math.hypot(wx, wz) || speed;
    }
    home = [wx, wz];
    if (w === 1) return home;
  }
  const far = farWind(p0, p1, wrapX(x), z, t, worldSqualls(cur().seed, t));
  return home ? [home[0] * w + far[0] * (1 - w), home[1] * w + far[1] * (1 - w)] : far;
}

/**
 * The current at (x, z) at time t (seconds of the sea's clock), as the vector the water moves along [cx, cz], in
 * metres a second. One field for the whole world, home waters and all: it is already made to go round without a
 * seam, so there is no home field to blend into it. The same for both people: it depends only on the sea's seed,
 * the place and the time — never on a boat, its sail or its speed through the water.
 */
export function currentAt(x, z, t) {
  const [p0, p1] = seedPhases();
  return farCurrent(p0, p1, wrapX(x), z, t);
}
