// The places to find on the lands: ruins, caves, wrecks, towers, standing stones, shrines, springs, old camps, a castaway,
// pirates, a beast's lair, buried treasure, a bottle on the beach. Made from the sea's seed, one island at a time and
// kept with the sea; the home waters gain a few gentle ones and change in nothing else. Pure data: the world draws them,
// the rules (explore.js) decide on them.
import { rng, islands, islandsNear, seaSeed, seaCache, shoreOf, groundY, terrainY, depthAt, pierAt, reservedNear, wrapX, wrapDx, HOME_YARD } from './island.js';
import { makeNamer } from './names.js';
import { landingOf } from './trade.js';

const TAU = Math.PI * 2;
export const hash = (s) => { s = String(s); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const round = (v, k = 10) => Math.round(v * k) / k;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** The home waters' ids go to here; the lands of the globe follow. */
const HOME_ISLANDS = 26;
/** How deep the water over a wreck may be for a swimmer to dive to it, and how shallow it must be to dive at all. */
export const DIVE = { min: 0.6, max: 6 };
/** How near a place the person must stand to do what it offers (added to its own radius), and how far away it can be sighted. */
export const REACH = 6, SIGHT = 300;
/** How many places a land has at most. */
const MOST = 40;

/**
 * What each kind of place is: `name` (the word on the chart), `r` (the radius of its ground, metres), `acts` (what one can do
 * there), `puzzle` (the rooms for two it may hold, with the chance), `hostile` (foes keep it), `where` (how it is placed).
 */
export const SITE_KINDS = {
  ruin: { name: 'ruínas', r: 16, acts: ['open'], puzzle: ['plates', 'levers', 'mirrors', 'weights', 'symbols'], chance: 1, where: 'inland', minR: 80 },
  cave: { name: 'gruta', r: 12, acts: ['open'], puzzle: ['plates', 'weights'], chance: 0.6, where: 'inland', minR: 90 },
  mine: { name: 'mina', r: 14, acts: ['open'], puzzle: ['plates', 'levers', 'weights'], chance: 0.7, where: 'inland', minR: 100, hostile: true },
  wreck: { name: 'naufrágio', r: 9, acts: ['open'], puzzle: ['weights', 'levers'], chance: 0.5, where: 'wreck', minR: 0 },
  tower: { name: 'torre de vigia', r: 7, acts: ['climb'], puzzle: ['levers'], chance: 0.4, where: 'high', minR: 40 },
  lookout: { name: 'mirante', r: 5, acts: ['climb'], where: 'high', minR: 40 },
  stones: { name: 'pedras erguidas', r: 11, acts: ['read'], puzzle: ['mirrors', 'symbols'], chance: 0.6, where: 'high', minR: 50 },
  shrine: { name: 'santuário', r: 10, acts: ['read', 'open'], puzzle: ['symbols', 'levers'], chance: 1, where: 'inland', minR: 80 },
  spring: { name: 'nascente', r: 4, acts: ['drink'], where: 'inland', minR: 30 },
  camp: { name: 'acampamento velho', r: 6, acts: ['open'], where: 'inland', minR: 30 },
  castaway: { name: 'náufrago', r: 4, acts: ['embark'], where: 'shore', minR: 20 },
  pirate: { name: 'acampamento de piratas', r: 14, acts: ['open'], hostile: true, where: 'inland', minR: 100 },
  lair: { name: 'covil', r: 11, acts: ['open'], hostile: true, where: 'inland', minR: 100 },
  buried: { name: 'tesouro enterrado', r: 3, acts: ['open'], hidden: true, where: 'buried', minR: 40 },
  bottle: { name: 'garrafa na praia', r: 2, acts: ['open'], where: 'shore', minR: 20 },
};
export const KIND_NAMES = Object.fromEntries(Object.entries(SITE_KINDS).map(([k, v]) => [k, v.name]));

/** How likely each kind is on a land of each danger tier (0 gentle … 3 wild). Buried treasure is placed apart, after these. */
const MIX = [
  { camp: 3, spring: 3, stones: 2, tower: 2, lookout: 2, wreck: 3, castaway: 0.6, bottle: 2 },
  { ruin: 3, cave: 2, mine: 2, camp: 1.5, stones: 2, tower: 2, lookout: 1, shrine: 2, wreck: 2, spring: 1.5, castaway: 0.5, bottle: 1, lair: 1 },
  { ruin: 3, cave: 3, mine: 2, shrine: 2, lair: 2, pirate: 2, wreck: 2, tower: 1, stones: 2, lookout: 1, camp: 1, spring: 1, castaway: 0.4 },
  { ruin: 3, cave: 2, lair: 3, pirate: 3, shrine: 2, wreck: 2, stones: 1, camp: 1, spring: 1, castaway: 0.3 },
];
/** Distance from home (metres) up to which each tier reaches. */
const TIER_AT = [4500, 9000, 14000];
const tierAt = (isl) => (isl.id < HOME_ISLANDS ? 0 : (() => { const d = Math.hypot(wrapDx(isl.x), isl.z); return d < TIER_AT[0] ? 0 : d < TIER_AT[1] ? 1 : d < TIER_AT[2] ? 2 : 3; })());

/** How many places a land has: a home island one to three, a land of the globe more as it is bigger and farther. */
function countOf(isl, tier, r) {
  if (isl.id === 0) return 0;
  if (isl.id < HOME_ISLANDS) return isl.r < 45 ? (r() < 0.35 ? 1 : 0) : clamp(Math.round(isl.r / 80 + r() * 0.6), 1, 3);
  const n = 1 + Math.pow(isl.r / 90, 1.15) * (1 + 0.2 * tier) * (isl.continent != null ? 1.25 : 1);
  return clamp(Math.round(n + r() * 0.8 - 0.4), 1, MOST);
}

const NOUNS = [['Bruma', 'da'], ['Calmaria', 'da'], ['Gaivota', 'da'], ['Tormenta', 'da'], ['Maré', 'da'], ['Neblina', 'da'], ['Aurora', 'da'], ['Quilha', 'da'], ['Âncora', 'da'], ['Vela', 'da'], ['Sombra', 'da'], ['Lua', 'da'], ['Saudade', 'da'],
  ['Silêncio', 'do'], ['Vento', 'do'], ['Farol', 'do'], ['Albatroz', 'do'], ['Horizonte', 'do'], ['Crepúsculo', 'do'], ['Esquecimento', 'do'], ['Lamento', 'do'], ['Poente', 'do'], ['Segredo', 'do'], ['Trovão', 'do'], ['Mastro', 'do'], ['Orvalho', 'do'], ['Sargaço', 'do'], ['Corvo', 'do'], ['Eco', 'do'], ['Ancoradouro', 'do']];
const WORD = { ruin: 'Ruínas', cave: 'Gruta', mine: 'Mina', wreck: 'Naufrágio', tower: 'Torre', lookout: 'Mirante', stones: 'Pedras', shrine: 'Santuário', spring: 'Nascente', camp: 'Acampamento', pirate: 'Esconderijo', lair: 'Covil', buried: 'Tesouro' };

/** Where the town of an island stands (the same as trade.js `squareOf` for a born port): its square. */
function townAt(isl) {
  const p = isl.dock, back = Math.min(22, isl.r * 0.4);
  return { x: p.x + p.c * (p.d0 - back), z: p.z + p.s * (p.d0 - back) };
}

/** The place's name: "Ruínas de Tarvel", "Gruta do Silêncio". */
function nameOf(kind, namer, r) {
  if (kind === 'castaway') return `${namer.land()}, o náufrago`;
  if (kind === 'bottle') return 'Garrafa lacrada';
  if (kind === 'wreck') { const [n, a] = NOUNS[Math.floor(r() * NOUNS.length)]; return `Naufrágio ${a === 'da' ? 'da' : 'do'} ${n}`; }
  if (kind === 'camp' || kind === 'pirate') return r() < 0.7 ? `${WORD[kind]} de ${namer.land()}` : `${WORD[kind]} ${(() => { const [n, a] = NOUNS[Math.floor(r() * NOUNS.length)]; return `${a} ${n}`; })()}`;
  if (r() < 0.5) return `${WORD[kind]} de ${namer.land()}`;
  const [n, a] = NOUNS[Math.floor(r() * NOUNS.length)];
  return `${WORD[kind]} ${a} ${n}`;
}

/** The places of one island, made once and kept. */
function make(isl, seed) {
  const r = rng(hash(`${seed}:sites:${isl.id}`)), namer = makeNamer(hash(`${seed}:site-names:${isl.id}`)), tier = tierAt(isl);
  const out = [], town = townAt(isl), land = landingOf(isl);
  // How far from the town a place keeps: the town grows with the port, so a good way, but a small island has little room.
  const keep = clamp(0.3 * isl.r + 25, 35, 140);
  const apartOk = (x, z, rad, hidden) => out.every((o) => Math.hypot(o.x - x, o.z - z) >= o.r + rad + (hidden || o.hidden ? 25 : 45));
  const townOk = (x, z) => Math.hypot(x - town.x, z - town.z) >= keep && Math.hypot(x - land.x, z - land.z) >= keep * 0.8 && (isl.id !== 0 || Math.hypot(x - HOME_YARD.x, z - HOME_YARD.z) >= 60);
  /** Firm dry ground for a place of radius `rad`: its middle and a ring round it are land, not a pier, and not too steep. */
  const solid = (x, z, rad) => {
    const g0 = groundY(x, z);
    if (g0 === null || g0 < 0.25 || pierAt(x, z) || reservedNear(x, z)) return false;
    for (let k = 0; k < 6; k++) {
      const px = x + Math.cos(k * TAU / 6) * rad, pz = z + Math.sin(k * TAU / 6) * rad, g = groundY(px, pz);
      if (g === null || pierAt(px, pz) || Math.abs(g - g0) > 1.6 + rad * 0.12) return false;
    }
    return true;
  };
  /** Shallow water for a wreck: deep enough to hold her, shallow enough to dive to. */
  const shallow = (x, z, rad) => {
    for (const [dx, dz] of [[0, 0], [rad, 0], [-rad, 0], [0, rad], [0, -rad]]) { const d = depthAt(x + dx, z + dz); if (d < 1 || d > DIVE.max - 0.3 || pierAt(x + dx, z + dz)) return false; }
    return true;
  };
  const spot = (kind, def) => {
    for (let tries = 0; tries < 40; tries++) {
      const a = r() * TAU, shore = shoreOf(isl, a), rad = def.r;
      let x, z, ok = false;
      if (def.where === 'shore') {
        const d = shore - 1.8 - r() * 2.4;
        x = isl.x + Math.cos(a) * d; z = isl.z + Math.sin(a) * d;
        ok = solid(x, z, Math.min(rad, 1.5));
      } else if (def.where === 'wreck') {
        // Aground on the beach, or lying in the shallows to be dived.
        if (r() < 0.5) { const d = shore - 1 - r() * 2; x = isl.x + Math.cos(a) * d; z = isl.z + Math.sin(a) * d; ok = solid(x, z, 3); if (ok) def = { ...def, shallow: false }; }
        else { const d = shore + 6 + r() * 40; x = isl.x + Math.cos(a) * d; z = isl.z + Math.sin(a) * d; ok = shallow(x, z, 3.5); if (ok) def = { ...def, shallow: true }; }
      } else if (def.where === 'high') {
        // The highest of a few tries: what one climbs, one climbs for the view.
        let best = null;
        for (let k = 0; k < 10; k++) {
          const aa = r() * TAU, d = Math.sqrt(r()) * Math.max(4, shoreOf(isl, aa) - rad - 6), px = isl.x + Math.cos(aa) * d, pz = isl.z + Math.sin(aa) * d;
          if (!solid(px, pz, rad * 0.6) || !townOk(px, pz) || !apartOk(px, pz, rad)) continue;
          const y = terrainY(px, pz);
          if (!best || y > best.y) best = { x: px, z: pz, y };
        }
        if (best) { x = best.x; z = best.z; ok = true; }
      } else {
        const d = Math.sqrt(r()) * Math.max(3, shore - rad - 6);
        x = isl.x + Math.cos(a) * d; z = isl.z + Math.sin(a) * d;
        ok = solid(x, z, rad * 0.6);
      }
      if (ok && townOk(x, z) && apartOk(x, z, rad)) return { x: round(x), z: round(z), shallow: def.shallow };
    }
    return null;
  };
  const weights = { ...MIX[tier] };
  if (isl.id < HOME_ISLANDS) for (const k of Object.keys(weights)) if (SITE_KINDS[k].puzzle || SITE_KINDS[k].hostile) delete weights[k];
  for (const k of Object.keys(weights)) if (isl.r < SITE_KINDS[k].minR) delete weights[k];
  const keys = Object.keys(weights), total = keys.reduce((n, k) => n + weights[k], 0);
  const n = countOf(isl, tier, r), want = Math.max(0, n - (isl.r >= SITE_KINDS.buried.minR && isl.id !== 0 && r() < 0.6 + 0.1 * tier ? 1 : 0));
  const push = (kind, p, def, hidden) => {
    const here = clamp(tier + (isl.id < HOME_ISLANDS ? 0 : r() < 0.2 ? 1 : r() < 0.12 ? -1 : 0), 0, 3);
    let puzzle = null;
    // A wreck lying in the shallows holds no puzzle: her hold is dived for as it stands, and a puzzle without its
    // room would lock her chest for good. An aground wreck may hold one — and then she is a dungeon, her hold.
    if (def.puzzle && !(kind === 'wreck' && p.shallow) && here >= 1 && r() < (def.chance ?? 1) * (kind === 'tower' && here < 2 ? 0 : 1)) puzzle = def.puzzle[Math.floor(r() * def.puzzle.length)];
    const f = [land.x - p.x, land.z - p.z], l = Math.hypot(f[0], f[1]) || 1;
    const site = {
      id: `s${isl.id}.${out.length}`, island: isl.id, kind, name: nameOf(kind, namer, r), x: round(wrapX(p.x)), z: p.z,
      y: round(Math.max(0, terrainY(p.x, p.z)), 100), yaw: round(Math.atan2(-f[0] / l, -f[1] / l), 100), r: def.r, tier: here,
      acts: [...def.acts],
    };
    // A room with a puzzle has a chest at its end, whatever else the place offers.
    if (puzzle && !site.acts.includes('open')) site.acts.push('open');
    if (puzzle) site.puzzle = puzzle;
    if (def.hostile) site.hostile = true;
    if (hidden) site.hidden = true;
    if (p.shallow) site.shallow = true;
    out.push(site);
    return site;
  };
  for (let i = 0; i < want && keys.length; i++) {
    let pick = r() * total, kind = keys[0];
    for (const k of keys) { pick -= weights[k]; if (pick < 0) { kind = k; break; } }
    const def = SITE_KINDS[kind], p = spot(kind, def);
    if (p) push(kind, p, def, false);
  }
  // Buried treasure last: near one of the places, so a map can say "so many paces from there"; else by the coast.
  if (isl.id !== 0 && isl.r >= SITE_KINDS.buried.minR && want < n) {
    const def = SITE_KINDS.buried, anchors = out.filter((o) => !o.hidden && o.kind !== 'wreck' && o.kind !== 'bottle');
    for (let tries = 0; tries < 40; tries++) {
      const base = anchors.length ? anchors[Math.floor(r() * anchors.length)] : null, a = r() * TAU;
      let x, z;
      if (base) { const d = 40 + r() * 100; x = base.x + Math.cos(a) * d; z = base.z + Math.sin(a) * d; } else { const d = Math.max(3, shoreOf(isl, a) - 12 - r() * 30); x = isl.x + Math.cos(a) * d; z = isl.z + Math.sin(a) * d; }
      if (!solid(x, z, 2) || !townOk(x, z) || !apartOk(x, z, def.r, true)) continue;
      const site = push('buried', { x, z }, def, true);
      if (base) site.from = base.id;
      break;
    }
  }
  return out;
}

/** The places of an island of the sea in use (ids from `s<island>.0`), made the first time they are asked for. */
export function sitesOf(islandId) {
  const cache = (seaCache().sites ??= new Map());
  let list = cache.get(islandId);
  if (!list) {
    const isl = islands()[islandId];
    list = isl ? make(isl, seaSeed()) : [];
    cache.set(islandId, list);
  }
  return list;
}
/** A place by its id, or null. Buried treasure is found here too (it is only left off the chart and `sitesNear`). */
export function siteById(id) {
  const m = /^s(\d+)\.(\d+)$/.exec(String(id));
  return m ? sitesOf(Number(m[1]))[Number(m[2])] ?? null : null;
}
/** The places within `radius` metres of (x, z), the shorter way round; hidden ones left out unless `hidden`. */
export function sitesNear(x, z, radius, hidden = false) {
  const out = [];
  for (const isl of islandsNear(x, z, radius + 60)) for (const s of sitesOf(isl.id)) if ((hidden || !s.hidden) && Math.hypot(wrapDx(s.x - x), s.z - z) <= radius) out.push(s);
  return out;
}
/** Metres from (x, z) to a place, the shorter way round. */
export const distTo = (site, x, z) => Math.hypot(wrapDx(site.x - x), site.z - z);
/** The places the two have seen: what the chart marks. */
export const sightedSites = (state) => Object.keys(state.sites ?? {}).filter((id) => state.sites[id].seen).map(siteById).filter(Boolean);

/** The place's own frame: x to the right of where it faces, z ahead of it. These carry a place's local point into the world and back. */
export function toWorld(site, lx, lz) {
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
  return { x: wrapX(site.x + c * lx - s * lz), z: site.z - s * lx - c * lz };
}
export function toLocal(site, x, z) {
  const dx = wrapDx(x - site.x), dz = z - site.z, c = Math.cos(site.yaw), s = Math.sin(site.yaw);
  return { x: c * dx - s * dz, z: -s * dx - c * dz };
}
