// Foes: creatures of the deep sea and the shallows, beasts of a lair, guards of ruins and caves, pirates on foot at a
// camp and pirate ships on a lane. Where and when each is is a pure function of the seed and the clock, by danger
// tier (growing with the distance from home; none in the home waters). What changes is `state.foes[id]`: only the
// health of a foe that was touched, and when a beaten one comes back. The foe's moment-to-moment movement in a fight
// is the page's business (one page runs it and the server relays it to the other: server/rooms.mjs); the rules know only
// where it keeps to (`x, z`, within `slack` metres of it), what it can do, and the outcome of each blow.
import { islands, islandsNear, groundY, depthAt, rng, wrapDx, wrapX, seaCache, ICE } from './island.js';
import { laneOf, traderAt, portsOf, cargoIn, pierHead } from './trade.js';
import * as explore from './explore.js';
import { STARTER, shipOf } from './ship.js';
import { ARMS, armKey, FRIGHT } from './arms.js';
import { hurtPerson } from './health.js';
import { hurtHull, hullPoints, hullOf, shipState } from './hull.js';
import { CARRY, countIn, give } from './craft.js';
import { num, round, clamp, hash, inHome, apart, atOf, liveOf, complete } from './fightbase.js';

/** The tier of danger at a place: 0 in the home waters (nothing fights there), 1 … 4 by the distance from home. */
export function tierAt(x, z) {
  if (inHome(x, z)) return 0;
  const d = Math.hypot(wrapDx(x), z);
  return d < 5000 ? 1 : d < 11000 ? 2 : d < 17000 ? 3 : 4;
}
const DAY = 86400;

// ---- the pirate ships (ordinary designs of this game, with guns on deck) ----------------------------------------------

const hullRow = (from, to, cabin) => {
  const cells = {};
  for (let i = from; i <= to; i++) { if (i === from || i === to) cells[`${i},0,0`] = 'h'; else { cells[`${i},0,-1`] = 'h'; cells[`${i},0,0`] = 'h'; } }
  for (const [i, j] of cabin) cells[`${i},1,${j}`] = 'c';
  return cells;
};
/** The pirates' ships: a sloop with two guns and a brig with four, each a design the shipyard would accept. */
export const PIRATE_SHIPS = {
  sloop: { cells: hullRow(-2, 2, [[0, 0], [0, -1]]), parts: [{ kind: 'helm', at: [-1, 0, 0] }, { kind: 'mast', at: [1, 0, 0] }, { kind: 'engine', at: [0, 0, 0] }, { kind: 'cannon', at: [-1, 0, -1] }, { kind: 'cannon', at: [1, 0, -1] }] },
  brig: { cells: hullRow(-4, 4, [[0, 0], [0, -1]]), parts: [{ kind: 'helm', at: [-3, 0, 0] }, { kind: 'mast', at: [-1, 0, 0] }, { kind: 'mast', at: [2, 0, 0] }, { kind: 'engine', at: [0, 0, 0] }, { kind: 'cannon', at: [-2, 0, -1] }, { kind: 'cannon', at: [-1, 0, -1] }, { kind: 'cannon', at: [1, 0, -1] }, { kind: 'cannon', at: [2, 0, -1] }] },
};

// ---- the catalogue ------------------------------------------------------------------------------------------------------

/**
 * Every kind of foe. `type`: sea (swims) · beast (a lair) · guard (ruins, caves) · pirate (on foot, at a camp) · ship.
 * `hp` points; `speed` m/s (never above what a ship does, so a ship can sail away); `notice` metres at which it
 * sees a ship or a person; `leash` metres from where it keeps to that it will chase (past it, it gives up); `reach`
 * metres of a blow; `person` the share of a person's health a blow takes; `hull` the points a blow takes from a hull;
 * `every` seconds between two blows; `fear` what drives it off (arms.js); `coins` [low, high] and `items` what it
 * leaves; `respawn` seconds until a beaten one is back; `tiers` [first, last].
 */
export const FOE_KINDS = {
  raia: { name: 'raia-de-ferrão', type: 'sea', water: 'shallows', tiers: [1, 4], hp: 24, speed: 3.4, notice: 70, leash: 160, reach: 3.5, person: 0.1, hull: 4, every: 2.2, fear: ['horn', 'lantern'], coins: [4, 10], items: { fish: 2 }, respawn: 1800 },
  aguaviva: { name: 'água-viva gigante', type: 'sea', water: 'shallows', tiers: [2, 4], hp: 30, speed: 1.6, notice: 40, leash: 90, reach: 5, person: 0.14, hull: 3, every: 3, fear: ['lantern'], coins: [8, 16], items: {}, respawn: 1800 },
  tubarao: { name: 'tubarão', type: 'sea', water: 'any', tiers: [1, 4], hp: 50, speed: 5.4, notice: 130, leash: 260, reach: 4, person: 0.22, hull: 6, every: 2, fear: ['horn'], coins: [15, 30], items: { fish: 3 }, respawn: 1800 },
  serpente: { name: 'serpente do mar', type: 'sea', water: 'deep', tiers: [1, 4], hp: 70, speed: 4.8, notice: 160, leash: 320, reach: 9, person: 0.2, hull: 14, every: 2.8, fear: ['horn', 'lantern'], coins: [25, 50], items: { fish: 3 }, respawn: 1800 },
  lula: { name: 'lula colossal', type: 'sea', water: 'deep', tiers: [2, 4], hp: 150, speed: 4, notice: 200, leash: 380, reach: 16, person: 0.3, hull: 22, every: 4, fear: ['lantern'], coins: [80, 140], items: { fish: 6 }, respawn: 3600 },
  leviata: { name: 'leviatã', type: 'sea', water: 'deep', tiers: [4, 4], hp: 360, speed: 5, notice: 280, leash: 500, reach: 24, person: 0.45, hull: 36, every: 5, fear: ['lantern'], coins: [300, 500], items: { iron: 4 }, respawn: 7200 },
  javali: { name: 'javali bravo', type: 'beast', tiers: [1, 2], hp: 60, speed: 4.2, notice: 40, leash: 90, reach: 2.6, person: 0.22, hull: 0, every: 1.6, fear: ['horn', 'lantern'], coins: [10, 24], items: { meal: 1 }, respawn: DAY },
  onca: { name: 'onça-pintada', type: 'beast', tiers: [2, 3], hp: 85, speed: 5.5, notice: 60, leash: 110, reach: 2.8, person: 0.26, hull: 0, every: 1.4, fear: ['horn'], coins: [24, 50], items: { meal: 2 }, respawn: DAY },
  urso: { name: 'urso das neves', type: 'beast', tiers: [3, 4], hp: 200, speed: 4.6, notice: 55, leash: 100, reach: 3.2, person: 0.38, hull: 0, every: 2.2, fear: ['lantern'], coins: [60, 120], items: { meal: 3 }, respawn: DAY },
  morcegos: { name: 'nuvem de morcegos', type: 'guard', tiers: [1, 4], hp: 18, speed: 6, notice: 25, leash: 60, reach: 2.2, person: 0.06, hull: 0, every: 0.9, fear: ['lantern'], coins: [3, 8], items: {}, respawn: DAY },
  guardiao: { name: 'guardião de pedra', type: 'guard', tiers: [2, 4], hp: 130, speed: 1.8, notice: 30, leash: 40, reach: 3.4, person: 0.32, hull: 0, every: 3.5, fear: [], coins: [50, 100], items: { stone: 4 }, respawn: DAY },
  pirata: { name: 'pirata', type: 'pirate', tiers: [1, 4], hp: 45, speed: 3.4, notice: 45, leash: 90, reach: 2.5, person: 0.14, hull: 0, every: 1.2, fear: [], coins: [12, 30], items: {}, respawn: 3 * DAY },
  capitao: { name: 'capitão pirata', type: 'pirate', tiers: [2, 4], hp: 110, speed: 3.4, notice: 55, leash: 100, reach: 2.7, person: 0.22, hull: 0, every: 1.1, fear: [], coins: [60, 140], items: { iron: 2 }, respawn: 3 * DAY },
  veleiro: { name: 'veleiro pirata', type: 'ship', ship: 'sloop', tiers: [2, 4], hp: 0, speed: 5.4, notice: 350, leash: 700, reach: 150, person: 0.08, hull: 0, every: 6, fear: [], coins: [80, 160], items: { iron: 3, cloth: 4 }, respawn: 3600 },
  bergantim: { name: 'bergantim pirata', type: 'ship', ship: 'brig', tiers: [3, 4], hp: 0, speed: 5, notice: 380, leash: 750, reach: 150, person: 0.08, hull: 0, every: 6, fear: [], coins: [180, 320], items: { iron: 6, cloth: 8, plank: 6 }, respawn: 3600 },
};
for (const [id, k] of Object.entries(FOE_KINDS)) {
  k.id = id;
  if (k.ship) {
    const d = PIRATE_SHIPS[k.ship], guns = d.parts.filter((p) => p.kind === 'cannon').length;
    k.guns = guns; k.design = d; k.hp = Math.round(hullPoints(d) * 0.6); k.hull = guns * 8;
  }
}

// ---- where a foe keeps to -------------------------------------------------------------------------------------------------

const CELL = 2048, NCX = 20, NCZ = 10, PERIOD = 3600, PRESENT = 0.7, SHORE = 250;
const P_SLOT = [0, 0.4, 0.3, 0.38, 0.45];
const seedOf = (state) => (typeof state === 'number' ? state : state.seed) >>> 0;

/** One creature slot of the sea (a cell of the world) as it stands in `epoch`, or null: { kind, x, z }. */
function slotAt(seed, cx, cz, epoch) {
  const key = `${seed}:w:${cx}:${cz}`, luck = rng(hash(key))(), r = rng(hash(`${key}:${epoch}`));
  for (let k = 0; k < 8; k++) {
    const x = wrapX(cx * CELL - 20480 + (0.1 + 0.8 * r()) * CELL), z = cz * CELL - 10240 + (0.1 + 0.8 * r()) * CELL, pick = r();
    if (Math.abs(z) > ICE - 500) continue;
    const tier = tierAt(x, z), d = depthAt(x, z);
    if (tier < 1 || luck >= P_SLOT[tier] || d < 3 || islandsNear(x, z, SHORE).length) continue;
    const here = Object.values(FOE_KINDS).filter((f) => f.type === 'sea' && tier >= f.tiers[0] && tier <= f.tiers[1] && (f.water === 'any' || (f.water === 'shallows' ? d < 20 : d >= 20)));
    if (!here.length) continue;
    return { kind: here[Math.floor(pick * here.length)], x, z };
  }
  return null;
}
const slotPhase = (seed, key, t) => { const off = (hash(`${seed}:wo:${key}`) % 10000) / 10000 * PERIOD, u = (t + off) / PERIOD; return { epoch: Math.floor(u), present: u - Math.floor(u) < PRESENT }; };
const P_SHORE = [0, 0.5, 0.38, 0.45, 0.5];
/** A creature of the shallows off an island's shore as it stands in `epoch`, or null: { kind, x, z }. Never within 350 m of the pier. */
function shoreAt(seed, isl, epoch) {
  const tier = tierAt(isl.x, isl.z);
  if (tier < 1 || isl.id === 0 || rng(hash(`${seed}:i:${isl.id}`))() >= P_SHORE[tier]) return null;
  const r = rng(hash(`${seed}:i:${isl.id}:${epoch}`)), dock = pierHead(isl), here = Object.values(FOE_KINDS).filter((f) => f.type === 'sea' && f.water !== 'deep' && tier >= f.tiers[0] && tier <= f.tiers[1]);
  for (let k = 0; k < 12; k++) {
    const a = r() * Math.PI * 2, d = isl.reach + r() * 70, x = wrapX(isl.x + Math.cos(a) * d), z = isl.z + Math.sin(a) * d, pick = r(), depth = depthAt(x, z);
    if (depth < 3 || depth >= 20 || tierAt(x, z) < 1 || Math.hypot(wrapDx(x - dock.x), z - dock.z) < 350) continue;
    return { kind: here[Math.floor(pick * here.length)], x, z };
  }
  return null;
}

/** The sites of an island that hold foes: EXPLORE's, when it exists; else one or two of its own from the island's seed. */
function sitesFor(isl, seed) {
  const cache = (seaCache().fightSites ??= new Map());
  if (cache.has(isl.id)) return cache.get(isl.id);
  let out = [];
  if (typeof explore.sitesOf === 'function') {
    for (const st of explore.sitesOf(isl.id) ?? []) {
      const kind = st.kind === 'pirate' ? 'camp' : st.kind;
      if (!['lair', 'camp', 'ruin', 'cave'].includes(kind) || !num(st.x) || !num(st.z)) continue;
      // Not every place has its foes: most ruins and caves are only quiet, and some camps are old and empty.
      const luck = (hash(`${seed}:${st.id}:foes`) % 1000) / 1000;
      if (luck >= (kind === 'ruin' || kind === 'cave' ? 0.35 : kind === 'camp' ? 0.6 : 0.8)) continue;
      out.push({ id: st.id, island: isl.id, kind, x: st.x, z: st.z });
    }
  } else if (isl.id !== 0 && isl.r >= 60) {
    for (const [kind, p, tag] of [['lair', 0.28, 'l'], ['camp', 0.18, 'c']]) {
      const r = rng(hash(`${seed}:${isl.id}:${kind}`));
      if (r() >= p) continue;
      let at = null;
      for (let k = 0; k < 10 && !at; k++) { const a = r() * Math.PI * 2, d = r() * isl.r * 0.45, x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d; if (groundY(x, z) !== null) at = { x: round(x), z: round(z) }; }
      if (at) out.push({ id: `x${isl.id}.${tag}`, island: isl.id, kind, ...at });
    }
  }
  out = out.filter((s) => tierAt(s.x, s.z) >= 1);
  cache.set(isl.id, out);
  return out;
}

/** The pirate patrol of a base island, as a trader-like route: { id, lane, length, offset, a, b, ship, tier } or null. */
function patrolOf(seed, isl) {
  const cache = (seaCache().fightPatrols ??= new Map());
  if (cache.has(isl.id)) return cache.get(isl.id);
  let out = null;
  const tier = tierAt(isl.x, isl.z), ports = portsOf(seed);
  if (tier >= 2 && !ports[isl.id] && hash(`${seed}:${isl.id}:pirates`) / 4294967296 < [0, 0, 0.18, 0.25, 0.3][tier]) {
    let best = null;
    for (const c of islandsNear(isl.x, isl.z, 6500)) {
      const d = Math.hypot(wrapDx(c.x - isl.x), c.z - isl.z);
      if (c.id === isl.id || c.id === 0 || d < 1200 || d > 6000 || inHome(c.x, c.z) || ports[c.id] || Math.abs(c.x - isl.x) > 20000) continue;
      if (!best || d < best.d) best = { c, d };
    }
    if (best) {
      const lane = laneOf(isl.id, best.c.id);
      // A lane that cuts the home waters, or crosses the seam of the flat map, is no lane for pirates.
      if (lane.every(([x, z]) => Math.abs(x) > 1800 || Math.abs(z) > 1800) && lane.every((p, i) => !i || Math.abs(p[0] - lane[i - 1][0]) < 20000)) {
        let length = 0;
        for (let i = 0; i + 1 < lane.length; i++) length += Math.hypot(lane[i + 1][0] - lane[i][0], lane[i + 1][1] - lane[i][1]);
        const ship = tier === 2 ? 'veleiro' : tier === 3 ? (hash(`${seed}:${isl.id}:rig`) & 1 ? 'bergantim' : 'veleiro') : 'bergantim';
        out = { id: `p:${isl.id}`, lane, length, offset: (hash(`${seed}:${isl.id}:off`) % 1000) / 1000, a: Math.min(isl.id, best.c.id), b: Math.max(isl.id, best.c.id), ship, tier };
      }
    }
  }
  cache.set(isl.id, out);
  return out;
}

// ---- reading a foe ----------------------------------------------------------------------------------------------------------

/** A foe's health 0 … 1 now: it mends slowly once left alone for a while. */
export function foeHp(fs, t, kind) {
  if (!fs) return 1;
  if (fs.down != null) return t - fs.down >= (fs.r ?? kind?.respawn ?? 3600) ? 1 : 0;
  return clamp(fs.hp + Math.max(0, t - fs.t - 20) / 150, 0, 1);
}
const aliveOf = (fs, t, kind) => !(fs?.down != null && t - fs.down < (fs.r ?? kind.respawn));

function make(state, kind, id, x, z, t, extra = {}) {
  const fs = state.foes?.[id], alive = aliveOf(fs, t, kind), tier = tierAt(x, z), elite = tier >= 4 && kind.type === 'ship' ? 1.4 : 1;
  return {
    id, kind: kind.id, name: kind.name, type: kind.type, tier, x: round(x), z: round(z), h: 0, slack: kind.leash,
    notice: kind.notice, leash: kind.leash, speed: kind.speed, reach: kind.reach, every: kind.every, person: kind.person, hull: kind.hull,
    fear: kind.fear, hpPts: Math.round(kind.hp * elite), guns: kind.guns ?? 0, design: kind.design ?? null, respawn: kind.respawn,
    alive, hp: alive ? foeHp(fs, t, kind) : 0, fled: fs?.fled > t ? fs.fled : null, ...extra,
  };
}
const shoreFoe = (state, isl, t) => {
  const seed = seedOf(state), id = `i:${isl.id}`, { epoch, present } = slotPhase(seed, id, t), fs = state.foes?.[id];
  if (!present && !(fs && t - fs.t < 180)) return null;
  const s = shoreAt(seed, isl, epoch);
  return s ? make(state, s.kind, id, s.x, s.z, t) : null;
};
const slotFoe = (state, cx, cz, t) => {
  const seed = seedOf(state), { epoch, present } = slotPhase(seed, `${cx}:${cz}`, t), fs = state.foes?.[`w:${cx}:${cz}`];
  if (!present && !(fs && t - fs.t < 180)) return null;
  const s = slotAt(seed, cx, cz, epoch);
  return s ? make(state, s.kind, `w:${cx}:${cz}`, s.x, s.z, t) : null;
};
const campSize = (seed, site) => 2 + clamp(tierAt(site.x, site.z), 1, 3);
function siteFoes(state, site, t) {
  const seed = seedOf(state), out = [];
  const spot = (k, n) => { const a = (k / n) * Math.PI * 2 + (hash(`${seed}:${site.id}`) % 100) / 16; return { x: site.x + Math.cos(a) * 5, z: site.z + Math.sin(a) * 5 }; };
  if (site.kind === 'lair') {
    const tier = tierAt(site.x, site.z), here = Object.values(FOE_KINDS).filter((f) => f.type === 'beast' && tier >= f.tiers[0] && tier <= f.tiers[1]);
    if (here.length) out.push(make(state, here[hash(`${seed}:${site.id}:beast`) % here.length], site.id, site.x, site.z, t, { site: site.id, roam: 40 }));
  } else if (site.kind === 'camp') {
    const n = campSize(seed, site);
    for (let k = 0; k < n; k++) { const p = spot(k, n); out.push(make(state, k === 0 && tierAt(site.x, site.z) >= 2 ? FOE_KINDS.capitao : FOE_KINDS.pirata, `${site.id}#${k}`, p.x, p.z, t, { site: site.id, roam: 25 })); }
  } else out.push(make(state, site.kind === 'cave' ? FOE_KINDS.morcegos : FOE_KINDS.guardiao, site.id, site.x, site.z, t, { site: site.id, roam: 20 }));
  return out;
}
function patrolFoe(state, isl, t) {
  const p = patrolOf(seedOf(state), isl);
  if (!p) return null;
  const kind = FOE_KINDS[p.ship], at = traderAt(p, t);
  if (inHome(at.x, at.z)) return null;
  return make(state, kind, p.id, at.x, at.z, t, { h: at.h, lane: p.id, tier: p.tier });
}

/** Foes that keep to somewhere within `radius` metres of (x, z) at the clock `t` (beaten ones left out unless `all`). */
export function foesNear(state, x, z, radius, t, all = false) {
  const out = [], seed = seedOf(state), r = Math.min(radius, 12000);
  // Creatures of the sea.
  const cz0 = Math.max(0, Math.floor((z - r + 10240) / CELL)), cz1 = Math.min(NCZ - 1, Math.floor((z + r + 10240) / CELL));
  const span = Math.min(NCX, Math.floor(2 * r / CELL) + 2), c0 = Math.floor((x - r + 20480) / CELL);
  for (let i = 0; i < span; i++) for (let cz = cz0; cz <= cz1; cz++) {
    const cx = (((c0 + i) % NCX) + NCX) % NCX, f = slotFoe(state, cx, cz, t);
    if (f && apart(f, { x, z }) <= r + f.slack) out.push(f);
  }
  // Places, and pirate ships on their lanes.
  for (const isl of islandsNear(x, z, r + 200)) { const f = shoreFoe(state, isl, t); if (f && apart(f, { x, z }) <= r + f.slack) out.push(f); }
  for (const isl of islandsNear(x, z, r + 200)) for (const site of sitesFor(isl, seed)) for (const f of siteFoes(state, site, t)) if (apart(f, { x, z }) <= r + f.slack) out.push(f);
  for (const isl of islandsNear(x, z, r + 6500)) { const f = patrolFoe(state, isl, t); if (f && apart(f, { x, z }) <= r + f.slack) out.push(f); }
  return out.filter((f) => (all || f.alive) && !inHome(f.x, f.z));
}
/** A foe by its id at the clock `t`, or null when there is no such foe there now (beaten ones are returned, with `alive: false`). */
export function foeById(state, id, t) {
  if (typeof id !== 'string' || id.length > 40) return null;
  let m = /^w:(\d+):(\d+)$/.exec(id);
  if (m) { const cx = Number(m[1]), cz = Number(m[2]); return cx < NCX && cz < NCZ ? slotFoe(state, cx, cz, t) : null; }
  m = /^i:(\d+)$/.exec(id);
  if (m) { const isl = islands()[Number(m[1])]; return isl ? shoreFoe(state, isl, t) : null; }
  m = /^p:(\d+)$/.exec(id);
  if (m) { const isl = islands()[Number(m[1])]; return isl ? patrolFoe(state, isl, t) : null; }
  m = /^([sx])(\d+)\.([\w]+)(?:#(\d+))?$/.exec(id);
  if (m) {
    const isl = islands()[Number(m[2])];
    if (!isl) return null;
    const site = sitesFor(isl, seedOf(state)).find((s) => s.id === `${m[1]}${m[2]}.${m[3]}`);
    return site ? siteFoes(state, site, t).find((f) => f.id === id) ?? null : null;
  }
  return null;
}
/** True when every foe of a place (a site id) has been beaten and not yet come back: the camp or lair is cleared (EXPLORE reads this). */
export function foesCleared(state, siteId, t) {
  const m = /^[sx](\d+)\./.exec(siteId ?? '');
  if (!m) return false;
  const isl = islands()[Number(m[1])], site = isl && sitesFor(isl, seedOf(state)).find((s) => s.id === siteId);
  if (!site) return false;
  const list = siteFoes(state, site, t);
  return list.length > 0 && list.every((f) => !f.alive);
}
/** A place's foes, for a page that draws a camp: [{ id, kind, x, z, alive … }] (beaten ones included). */
export function siteFoesOf(state, siteId, t) {
  const m = /^[sx](\d+)\./.exec(siteId ?? ''), isl = m && islands()[Number(m[1])], site = isl && sitesFor(isl, seedOf(state)).find((s) => s.id === siteId);
  return site ? siteFoes(state, site, t) : [];
}

/** A count of what a sea holds, by tier, at its first day (for the tools and the notes): { creatures, lairs, camps, guards, ships } each [t1, t2, t3, t4]. */
export function census(state) {
  const seed = seedOf(state), out = { creatures: [0, 0, 0, 0], lairs: [0, 0, 0, 0], camps: [0, 0, 0, 0], guards: [0, 0, 0, 0], ships: [0, 0, 0, 0], byKind: {} };
  for (let cx = 0; cx < NCX; cx++) for (let cz = 0; cz < NCZ; cz++) {
    const s = slotAt(seed, cx, cz, 0);
    if (s) { out.creatures[tierAt(s.x, s.z) - 1]++; out.byKind[s.kind.id] = (out.byKind[s.kind.id] ?? 0) + 1; }
  }
  for (const isl of islands()) {
    const sh = shoreAt(seed, isl, 0);
    if (sh) { out.creatures[tierAt(sh.x, sh.z) - 1]++; out.byKind[sh.kind.id] = (out.byKind[sh.kind.id] ?? 0) + 1; }
    for (const site of sitesFor(isl, seed)) { const k = tierAt(site.x, site.z) - 1; (site.kind === 'lair' ? out.lairs : site.kind === 'camp' ? out.camps : out.guards)[k]++; }
    const p = patrolOf(seed, isl);
    if (p) out.ships[p.tier - 1]++;
  }
  return out;
}

// ---- ops ------------------------------------------------------------------------------------------------------------------------

/** Prunes what is no longer needed of the foes' records: the whole and the long-back. */
function tidy(s, t) {
  for (const id of Object.keys(s.foes)) {
    const f = s.foes[id];
    if (f.down != null ? t - f.down >= (f.r ?? 3600) + 60 : (f.hp >= 0.999 && !(f.fled > t))) delete s.foes[id];
  }
  for (const k of Object.keys(s.foeHit)) if (t - s.foeHit[k] > 120) delete s.foeHit[k];
  for (const k of Object.keys(s.arms.last)) if (t - s.arms.last[k] > 60) delete s.arms.last[k];
}
const lootOf = (kind, id) => {
  const r = rng(hash(`${id}:loot`));
  return { coins: kind.coins[0] + Math.floor(r() * (kind.coins[1] - kind.coins[0] + 1)), items: { ...kind.items } };
};
/** What a beaten foe leaves goes to the one who struck: coins to the purse, things to the bag as far as it holds, the rest to the hold. */
function reward(s, seat, foe, t) {
  const kind = FOE_KINDS[foe.kind], loot = lootOf(kind, foe.id);
  s.coins += loot.coins;
  const bag = s.inv[seat];
  let hold = Math.max(0, shipOf(s.boat.design ?? STARTER).hold - countIn(s.hold) - cargoIn(s));
  if (hullOf(s) <= 0) hold = 0;
  for (const k of Object.keys(loot.items)) {
    let n = loot.items[k];
    const mine = Math.min(n, Math.max(0, CARRY - countIn(bag)));
    if (mine) { give(bag, { [k]: mine }); n -= mine; }
    const aboard = Math.min(n, hold);
    if (aboard) { give(s.hold, { [k]: aboard }); hold -= aboard; }
  }
  return loot;
}
function recordBlow(s, foe, seat, dmgPts, t) {
  const kind = FOE_KINDS[foe.kind], was = foeHp(s.foes[foe.id], t, kind);
  const hp = round(was - dmgPts / foe.hpPts, 1000);
  if (hp > 0.0005) { s.foes[foe.id] = { ...(s.foes[foe.id] ?? {}), hp, t: round(t, 10), by: seat }; delete s.foes[foe.id].down; return false; }
  s.foes[foe.id] = { hp: 0, t: round(t, 10), down: round(t, 10), r: kind.respawn, by: seat };
  reward(s, seat, foe, t);
  return true;
}

export const OPS = {
  /** A blow taken, reported by one of the two: the harm is the foe's, the page chooses only whether it lands. */
  hurt(s, seat, op) {
    complete(s);
    if (!num(op.t)) return 't';
    const who = op.who;
    if (who !== 'hull' && who !== 'a' && who !== 'b') return 'who';
    const foe = foeById(s, op.foe, op.t);
    if (!foe) return 'foe';
    if (!foe.alive) return 'gone';
    if (foe.fled) return 'afraid';
    const at = atOf(op);
    if (!at) return 'where';
    if (inHome(at.x, at.z)) return 'safe';
    if (apart(at, foe) - foe.slack > foe.reach + 6) return 'far';
    const key = `${foe.id}:${who}`;
    if (op.t - (s.foeHit[key] ?? -99) < foe.every * 0.8) return 'wait';
    if (who === 'hull') {
      if (hullOf(s) <= 0) return 'sunk';
      if (!(foe.hull > 0)) return 'harmless';
      hurtHull(s, foe.hull, op.t, liveOf(op));
    } else {
      if (s.down[who]) return 'down';
      if (!(foe.person > 0)) return 'harmless';
      hurtPerson(s, who, foe.person, op.t, liveOf(op));
    }
    s.foeHit[key] = round(op.t, 10);
    tidy(s, op.t);
    return undefined;
  },
  /** A blow struck by one of the two, with a weapon of the hand or a gun of the ship. */
  strike(s, seat, op) {
    complete(s);
    if (!num(op.t)) return 't';
    const arm = ARMS[op.weapon];
    if (!arm || !arm.harm) return 'weapon';
    const foe = foeById(s, op.foe, op.t);
    if (!foe) return 'foe';
    if (!foe.alive) return 'gone';
    const gun = Number.isInteger(op.gun) ? op.gun : 0;
    let from;
    if (arm.kind === 'hand') {
      from = atOf(op);
      if (!from) return 'where';
      if (!(s.inv[seat][op.weapon] > 0)) return 'tool';
    } else {
      if (hullOf(s) <= 0) return 'sunk';
      if (s.tow) return 'towed';
      const n = (s.boat.design ?? STARTER).parts.filter((p) => p.kind === arm.part).length;
      if (gun < 0 || gun >= n) return 'gun';
      from = liveOf(op) ?? { x: s.boat.x, z: s.boat.z };
      const at = atOf(op);
      if (!at || apart(at, from) > 60) return 'far';
      if (arm.ammo && !s.free && !(s.hold[arm.ammo] > 0)) return 'ammo';
    }
    if (inHome(from.x, from.z)) return 'safe';
    if (apart(from, foe) - foe.slack > arm.reach + 4) return 'far';
    const key = armKey(seat, op.weapon, gun), last = s.arms.last[key];
    if (last != null && op.t - last < arm.every * 0.9) return 'wait';
    if (arm.ammo && !s.free) { s.hold[arm.ammo] -= 1; if (s.hold[arm.ammo] <= 0) delete s.hold[arm.ammo]; }
    s.arms.last[key] = round(op.t, 10);
    recordBlow(s, foe, seat, arm.harm, op.t);
    tidy(s, op.t);
    return undefined;
  },
  /** A lantern or a horn: whatever near fears it keeps away for a while. */
  scare(s, seat, op) {
    complete(s);
    if (!num(op.t)) return 't';
    const arm = ARMS[op.weapon];
    if (!arm?.scare) return 'weapon';
    if (!(s.inv[seat][op.weapon] > 0)) return 'tool';
    const at = atOf(op);
    if (!at) return 'where';
    const key = armKey(seat, op.weapon, 0), last = s.arms.last[key];
    if (last != null && op.t - last < arm.every) return 'wait';
    let n = 0;
    for (const f of foesNear(s, at.x, at.z, arm.scare, op.t)) {
      if (!f.fear.includes(op.weapon) || apart(f, at) - f.slack > arm.scare) continue;
      s.foes[f.id] = { ...(s.foes[f.id] ?? { hp: f.hp, t: round(op.t, 10) }), fled: round(op.t + FRIGHT, 10) };
      n++;
    }
    s.arms.last[key] = round(op.t, 10);
    return n ? undefined : 'none';
  },
};
export { shipState };
