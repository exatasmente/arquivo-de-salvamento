// Exploration: the places to find on the lands, the quests of a port's board, the puzzles for two, treasure and the
// tavern's game. Pure and deterministic, like everything in src/world. rules.js calls the three hooks below; the
// rest of this module's exports are read by the page.
import { islandsNear, areaAt, depthAt, wrapDx } from './island.js';
import { portOf, atPort } from './trade.js';
import { siteById, sitesNear, distTo, REACH, SIGHT, DIVE } from './sites.js';
import { dungeonOf } from './dungeons.js';
import * as treasure from './treasure.js';
import * as quests from './quests.js';
import * as puzzles from './puzzles.js';
import * as tavern from './tavern.js';
import { foesCleared, siteFoesOf } from './foes.js';

export * from './sites.js';
export { PUZZLE_KINDS, LAPSE, BODY, GLYPHS, puzzleOf, partOf, puzOf, startOf, solved, activeAt, doorOpen, loadOf, beamOf, inscriptionAt, shownTo, solutionOps } from './puzzles.js';
export { POINTS, STARTING, TABLE_REACH, LINES, ADJ, pointXY, newTable, onBoard, totalOf, millAt, phaseOf, movesOf, takesOf, winnerOf, keeperMove } from './tavern.js';
export { QUEST_KINDS, MAX_LOG, questsOf, questOf, placeQuestsOf, progressOf, questLog } from './quests.js';
export { STORY, storyLog, lootFor, PUZZLE_REWARD, clueOf, clueSpot, bearingWord, warmth, PACE, DIG, MAX_CLUES } from './treasure.js';

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const pos = (a) => Array.isArray(a) && a.length === 2 && a.every(num) && Math.abs(a[0]) < 62000 && Math.abs(a[1]) < 12000;
const r1 = (v) => Math.round(v * 10) / 10;

/** What a new sea holds of this module's state (merged into the sea by createIsland). */
export const init = () => ({ sites: {}, clues: [], story: [], finds: [], passengers: [], quests: quests.initQuests(), tables: {} });

/** A stored sea brought forward: add what it lacks, change nothing else. Called on every sea read from disk. */
export function upgrade(s) { for (const [k, v] of Object.entries(init())) if (s[k] === undefined) s[k] = v; }

/** How long a spring's water is good for one person before they may drink again (seconds). */
export const DRINK_EVERY = 600;
/** How near the ship must lie for a castaway to come aboard (metres), and how many it takes. */
export const EMBARK_REACH = 150, MAX_PASSENGERS = 2;
/** How far a climb sees: from a base, more for a higher place. */
export const lookRadius = (site) => Math.max(1500, Math.min(5200, 900 + 220 * site.y));

/** Whether foes keep a place that are not all beaten (at the clock `t`). */
export const guarded = (s, site, t) => (site.hostile || site.kind === 'ruin' || site.kind === 'cave') && siteFoesOf(s, site.id, t).length > 0 && !foesCleared(s, site.id, t);

const st = (s, site) => (s.sites[site.id] ??= {});

/** The acts of a place, each: (s, seat, op, site, st) => undefined | 'error'. `st` is what the two did there. */
const ACTS = {
  sight(s, seat, op, site, mine) {
    if (mine.seen) return 'known';
    mine.seen = 1;
  },
  climb(s, seat, op, site, mine) {
    if (!num(op.t)) return 't';
    if (mine.done) return 'done';
    const R = lookRadius(site);
    for (const isl of islandsNear(site.x, site.z, R)) s.found[isl.id] = 1;
    for (let dx = -R; dx <= R; dx += 300) for (let dz = -R; dz <= R; dz += 300) if (Math.hypot(dx, dz) <= R) { const a = areaAt(site.x + dx, site.z + dz); if (a) s.areas[a.id] = 1; }
    for (const o of sitesNear(site.x, site.z, 900)) st(s, o).seen = 1;
    mine.seen = 1; mine.done = r1(op.t);
  },
  open(s, seat, op, site, mine) {
    if (!num(op.t)) return 't';
    if (site.kind === 'buried') return 'dig';
    if (mine.taken !== undefined) return 'done';
    if (site.puzzle && !mine.puz?.solved) return 'locked';
    // Foes keep their lair and their camp, and some guard a ruin or a cave (fight.js knows which): the chest opens when they are
    // beaten. With no fighting in the sea (nothing of the foes' state) these are only old places.
    if (s.foes !== undefined && !mine.cleared && guarded(s, site, op.t)) return 'locked';
    if (site.shallow) { const d = depthAt(op.at[0], op.at[1]); if (!(d >= DIVE.min && d <= DIVE.max)) return 'water'; }
    const why = treasure.grant(s, seat, treasure.lootFor(s, site), site, op.t, site.puzzle);
    if (why) return why;
    mine.seen = 1; mine.taken = r1(op.t);
    // A dungeon's chest is its clearing: the place is done, and the journal keeps how many of its caches were taken.
    if (dungeonOf(site) && mine.dungeon === undefined) mine.dungeon = { cleared: r1(op.t), caches: Object.keys(mine.cache ?? {}).length };
    quests.onOpen(s, seat, site);
  },
  cache(s, seat, op, site, mine) {
    if (!num(op.t)) return 't';
    const plan = dungeonOf(site);
    if (!plan) return 'act';
    const room = Number.isInteger(op.room) ? plan.rooms[op.room] : null;
    if (!room || room.i === 0) return 'room';
    if (mine.cache?.[room.i] !== undefined) return 'done';
    const why = treasure.grant(s, seat, treasure.cacheLootFor(s, site, room.i), site, op.t);
    if (why) return why;
    (mine.cache ??= {})[room.i] = r1(op.t);
    mine.seen = 1;
  },
  read(s, seat, op, site, mine) {
    if (!num(op.t)) return 't';
    if (mine.done) return 'done';
    const piece = treasure.pieceFor(s, site.id);
    if (!piece) return 'empty';
    const why = treasure.grant(s, seat, { coins: 0, items: {}, piece, map: null }, site, op.t);
    if (why) return why;
    mine.seen = 1; mine.done = r1(op.t);
  },
  drink(s, seat, op, site, mine) {
    if (!num(op.t)) return 't';
    const last = mine.drank?.[seat];
    if (last !== undefined && op.t - last < DRINK_EVERY) return 'wait';
    (mine.drank ??= {})[seat] = r1(op.t);
    mine.seen = 1;
  },
  embark(s, seat, op, site, mine) {
    if (mine.taken !== undefined || mine.landed !== undefined) return 'done';
    if (Math.hypot(wrapDx(s.boat.x - site.x), s.boat.z - site.z) > EMBARK_REACH) return 'ship';
    if (s.passengers.length >= MAX_PASSENGERS) return 'many';
    s.passengers.push(site.id);
    mine.seen = 1; mine.taken = r1(op.t ?? 0);
  },
};

export const OPS = {
  ...treasure.OPS,
  ...quests.OPS,
  ...puzzles.OPS,
  ...tavern.OPS,
  /**
   * site { act, id, at: [x, z], t, port? }: what one does at a place: `sight` (see it from up to 300 m: the chart marks it), `climb`
   * (a tower or lookout: the lands and seas round it are found), `open` (its chest, or a wreck's hold dived for), `read` (a piece of
   * the story on the stones), `drink` (a spring), `embark` (a castaway comes to the ship lying near), `land { port }` (the castaway
   * is brought to a port: paid).
   */
  site(s, seat, op) {
    const site = siteById(op.id);
    if (!site) return 'site';
    if (site.hidden && !s.sites[site.id]?.seen) return 'site';
    if (op.act === 'land') {
      // A castaway aboard is set down at a port, wherever the person stands.
      if (site.kind !== 'castaway' || !s.passengers.includes(site.id)) return 'act';
      if (!portOf(s, op.port)) return 'port';
      if (!atPort(s, op.port)) return 'far';
      s.passengers.splice(s.passengers.indexOf(site.id), 1);
      s.coins += 15 + 10 * site.tier;
      Object.assign(st(s, site), { landed: op.port });
      return;
    }
    const act = ACTS[op.act];
    // 'cache' is no act of the place's kind: it belongs to a dungeon's chambers alone, and ACTS.cache says so.
    if (!act || (op.act !== 'sight' && op.act !== 'cache' && !site.acts.includes(op.act))) return 'act';
    if (!pos(op.at)) return 'at';
    // A dungeon's chambers reach past the place's own radius: the cache of the far chamber is as far as its mouth.
    const reach = op.act === 'cache' ? (dungeonOf(site)?.entrance.z ?? site.r) + REACH : op.act === 'sight' ? SIGHT : site.r + REACH;
    if (distTo(site, op.at[0], op.at[1]) > reach) return 'far';
    return act(s, seat, op, site, st(s, site));
  },
};

/** The foes of a place are all gone (called by the fighting rules): its chest opens, and a hunt or a clearing is done. */
export function markCleared(s, siteId) {
  const site = siteById(siteId);
  if (!site) return false;
  (s.sites[siteId] ??= {}).cleared = 1;
  return true;
}
