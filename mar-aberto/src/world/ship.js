// A ship as the two build it: volume put down in the ship's own grid, and a few parts placed on it. Pure data
// and arithmetic: from a design comes how the ship sails (its length, draft, weight, sail, engine, hold), what it
// costs, and whether it can be launched at all. The buildings' WFC draws it; the boat's physics sail it.
//
// A design is { cells: { "i,l,j": 'h' | 'c' }, parts: [{ kind, at: [i, l, j] }] }. A cell is SCELL metres along
// and across and SLEVEL high: i counts along the ship (the bow is the highest i), l counts decks up from the
// bottom of the hold, j counts across (starboard is the higher j). 'h' is hull, 'c' is cabin (deckhouse). A part
// stands in or on a cell.

import { resistAt } from './sail.js';

/**
 * A person, and the room a person is given below decks: every hold and every room of a ship is at least a person
 * and a half high under its beams (the person, 2026-12-05). A level is that and the deck's own thickness.
 */
export const PERSON = 1.75, HEADROOM = 1.5 * PERSON;
export const SCELL = 2, SLEVEL = 2.85;
/**
 * Not a limit any more: a yard takes a ship of any size (the person, 2026-12-04). Only what the labs' random
 * designs span and what old screens still read; nothing in the rules looks at it. To be deleted with those.
 */
export const MAX_SHIP = { long: 14, wide: 4, high: 5 };

/** The parts one places: where each may stand, what it costs, and its name. */
export const PARTS = {
  helm: { name: 'timão', cost: { plank: 2, iron: 1 }, on: 'deck', many: 1 },
  // The wheel under a roof: a cabin cell made the ship's command bridge, the wheel and the instrument panel inside
  // it, glass all round. A ship has an open wheel or a bridge, never both.
  bridge: { name: 'ponte de comando', cost: { plank: 4, iron: 2, glass: 3 }, on: 'cabin', many: 1 },
  mast: { name: 'mastro com vela', cost: { plank: 6, rope: 6, cloth: 8 }, on: 'deck', many: 6 },
  engine: { name: 'motor', cost: { iron: 12, brick: 4, plank: 2 }, on: 'hold', many: 4 },
  davit: { name: 'turco do bote', cost: { plank: 2, rope: 2, iron: 1 }, on: 'deck', many: 1 },
  // Guns on deck (fight.js): a harpoon gun that throws a line and winds it back, and a cannon that burns a round of shot.
  harpoonGun: { name: 'arpoadeira', cost: { plank: 3, iron: 5, rope: 4 }, on: 'deck', many: 4 },
  cannon: { name: 'canhão', cost: { plank: 4, iron: 14, brick: 2 }, on: 'deck', many: 6 },
};
/** What a cell of each kind costs. */
export const CELL_COST = { h: { plank: 4, pitch: 1 }, c: { plank: 3, glass: 1 } };
/** A sack of charcoal drives an engine at full ahead for this many seconds. */
export const FUEL_LASTS = 45;

const keyOf = (c) => `${c[0]},${c[1]},${c[2]}`;
const cellOf = (k) => k.split(',').map(Number);
const int = (v) => Number.isInteger(v) && Math.abs(v) < 64;
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];

/** The boat every sea starts with, as a design: a small sloop with its engine under the cabin, so it too can be hauled out and changed. */
export const STARTER = {
  cells: Object.fromEntries([-2, -1, 0, 1, 2].flatMap((i) => (Math.abs(i) === 2 ? [[`${i},0,0`, 'h']] : [[`${i},0,-1`, 'h'], [`${i},0,0`, 'h']])).concat([['0,1,0', 'c'], ['0,1,-1', 'c']])),
  parts: [{ kind: 'helm', at: [-1, 0, 0] }, { kind: 'mast', at: [1, 0, 0] }, { kind: 'davit', at: [-2, 0, 0] }, { kind: 'engine', at: [0, 0, 0] }],
};

/** The top cell of a column of the design (the deck there), or null. */
function topOf(cells, i, j) { let top = null; for (const k of Object.keys(cells)) { const [ci, cl, cj] = cellOf(k); if (ci === i && cj === j && (top === null || cl > top)) top = cl; } return top; }

/**
 * Why a design cannot go down the slip, or null when it can: 'empty', 'small' (shorter than three cells),
 * 'apart' (in more than one piece), 'cabin' (a cabin with nothing under it), 'part' (a part in the wrong place or
 * too many of one, or a wheel and a bridge together), 'helm' (neither wheel nor bridge), 'engine' (no engine:
 * every ship has one).
 */
export function flaw(design) {
  const cells = design?.cells, keys = cells ? Object.keys(cells) : [];
  if (!keys.length) return 'empty';
  let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity, l1 = -Infinity;
  for (const k of keys) {
    const c = cellOf(k);
    if (c.length !== 3 || !c.every(int) || c[1] < 0 || !CELL_COST[cells[k]]) return 'cell';
    i0 = Math.min(i0, c[0]); i1 = Math.max(i1, c[0]); j0 = Math.min(j0, c[2]); j1 = Math.max(j1, c[2]); l1 = Math.max(l1, c[1]);
  }
  if (i1 - i0 + 1 < 3) return 'small';
  // One piece, and every cabin on something; hull only at the bottom or on hull.
  const seen = new Set([keys[0]]), todo = [cellOf(keys[0])];
  while (todo.length) { const c = todo.pop(); for (const d of SIDES) { const k = keyOf([c[0] + d[0], c[1] + d[1], c[2] + d[2]]); if (cells[k] && !seen.has(k)) { seen.add(k); todo.push(cellOf(k)); } } }
  if (seen.size !== keys.length) return 'apart';
  for (const k of keys) {
    const [i, l, j] = cellOf(k), under = cells[keyOf([i, l - 1, j])];
    if (cells[k] === 'c' && !under) return 'cabin';
    if (cells[k] === 'h' && l > 0 && under !== 'h') return 'cabin';
  }
  const count = {};
  for (const p of design.parts ?? []) {
    const P = PARTS[p.kind];
    if (!P || !Array.isArray(p.at) || p.at.length !== 3 || !p.at.every(int) || !cells[keyOf(p.at)]) return 'part';
    count[p.kind] = (count[p.kind] ?? 0) + 1;
    if (count[p.kind] > P.many) return 'part';
    const [i, l, j] = p.at;
    // On deck: the top of its column. In the hold: a hull cell at the bottom. A bridge: a cabin cell.
    if (!(P.on === 'deck' ? topOf(cells, i, j) === l : P.on === 'cabin' ? cells[keyOf(p.at)] === 'c' : (cells[keyOf(p.at)] === 'h' && l === 0))) return 'part';
  }
  const at = new Set((design.parts ?? []).map((p) => keyOf(p.at)));
  if (at.size !== (design.parts ?? []).length) return 'part';
  if (count.helm && count.bridge) return 'part';
  if (!count.helm && !count.bridge) return 'helm';
  if (!count.engine) return 'engine';
  return null;
}

/**
 * A design from before every ship had an engine, given one: in the free hull cell at the bottom nearest the middle
 * and aft of it. The same design back when it has one already, or has nowhere to put it.
 */
export function withEngine(design) {
  if (!design?.cells || (design.parts ?? []).some((p) => p.kind === 'engine')) return design;
  const taken = new Set((design.parts ?? []).map((p) => keyOf(p.at)));
  const free = Object.keys(design.cells).filter((k) => design.cells[k] === 'h' && cellOf(k)[1] === 0 && !taken.has(k)).map(cellOf);
  if (!free.length) return design;
  const mid = free.reduce((a, c) => a + c[0], 0) / free.length;
  free.sort((a, b) => (Math.abs(a[0] - mid + 0.6) + Math.abs(a[2]) * 0.5) - (Math.abs(b[0] - mid + 0.6) + Math.abs(b[2]) * 0.5) || a[0] - b[0] || a[2] - b[2]);
  return { ...design, parts: [...(design.parts ?? []), { kind: 'engine', at: free[0] }] };
}

/** What a design costs to build, all of it: { item: n }. */
export function costOf(design) {
  const cost = {};
  const add = (c) => { for (const k in c) cost[k] = (cost[k] ?? 0) + c[k]; };
  for (const k of Object.keys(design.cells)) add(CELL_COST[design.cells[k]]);
  for (const p of design.parts ?? []) add(PARTS[p.kind].cost);
  return cost;
}
/** What it costs to turn one design into another: what the new one has more of (nothing comes back for what is taken off). */
export function costBetween(from, to) {
  const a = costOf(from), b = costOf(to), cost = {};
  for (const k in b) { const d = b[k] - (a[k] ?? 0); if (d > 0) cost[k] = d; }
  return cost;
}

/**
 * How a design sails. { length, beam (metres), decks, draft, weight, masts, engines, bridge (the wheel is under a
 * roof), hold (things it carries),
 * make } where `make` is what the boat's physics take (sail.js): draft, top (hull speed), sail (how hard its
 * sails drive it for its weight, the first boat being 1), power (its engines' push, m/s²), light (how quick it is
 * to answer), drag (how much the water holds it back for its weight: a longer ship carries its way), stiff (how hard
 * it is to lean), oars.
 */
export function shipOf(design) {
  const cells = design.cells, keys = Object.keys(cells);
  let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity, hull = 0, cabin = 0, decks = 0;
  for (const k of keys) {
    const [i, l, j] = cellOf(k);
    i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
    if (cells[k] === 'h') { hull++; decks = Math.max(decks, l + 1); } else cabin++;
  }
  const parts = design.parts ?? [], masts = parts.filter((p) => p.kind === 'mast').length, engines = parts.filter((p) => p.kind === 'engine').length;
  const cannons = parts.filter((p) => p.kind === 'cannon').length, harpoonGuns = parts.filter((p) => p.kind === 'harpoonGun').length;
  const length = (i1 - i0 + 1) * SCELL * 0.9, beam = (j1 - j0 + 1) * SCELL * 0.75;
  // Every ship has an engine: the first is in the hull's own weight, a second one is carried.
  const weight = hull + 0.5 * cabin + 2.5 * Math.max(0, engines - 1) + 0.6 * masts + 0.8 * cannons + 0.4 * harpoonGuns;
  // The first boat (8 hull cells, a cabin, one mast, its engine) is the measure: 1.6 m of draft, 6.2 m/s of hull speed.
  const ref = shipRef();
  const draft = Math.min(3.4, 1.42 + 0.55 * (decks - 1) + 0.018 * weight);
  // Hull speed by the length; each engine after the first lifts it (a driven hull is pushed past it), and the
  // engines hold the ship at a share of it: one at 0.8, two at 0.9, three at 0.97, four a little over.
  const top = 2.07 * Math.sqrt(length) * (1 + 0.15 * Math.max(0, engines - 1));
  // A longer hull is held back less for its weight: it is slow to gather way and carries it far.
  const drag = Math.max(0.12, Math.min(1.3, Math.pow(ref.length / length, 1.3)));
  const cruise = [0, 0.8, 0.9, 0.97, 1.03][Math.min(4, engines)] * top;
  const power = engines ? Math.min(0.6, resistAt(cruise, top, drag)) : 0;
  const area = masts * Math.pow(length / ref.length, 1.15);
  const sail = masts ? (area / weight) / (1 / ref.weight) : 0;
  const light = Math.max(0.25, Math.min(1.6, ref.weight / weight));
  return {
    length, beam, decks, draft: Math.round(draft * 100) / 100, weight: Math.round(weight * 10) / 10, masts, engines, cannons, harpoonGuns,
    bridge: parts.some((p) => p.kind === 'bridge'),
    hold: 30 * (hull - engines) + 15 * cabin,
    make: {
      length, beam, draft: Math.round(draft * 100) / 100, top: Math.round(top * 100) / 100,
      sail: Math.round(Math.min(1.6, sail) * 100) / 100, power: Math.round(power * 1000) / 1000,
      light: Math.round(light * 100) / 100, drag: Math.round(drag * 100) / 100, stiff: Math.round(Math.max(0.6, Math.min(2.5, (beam / ref.beam) ** 2)) * 100) / 100, oars: weight > 14 ? 0.5 : 1.2,
    },
  };
}
let REF = null;
function shipRef() {
  if (REF) return REF;
  const cells = STARTER.cells, keys = Object.keys(cells);
  let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity, hull = 0, cabin = 0;
  for (const k of keys) { const [i, , j] = cellOf(k); i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); if (cells[k] === 'h') hull++; else cabin++; }
  REF = { length: (i1 - i0 + 1) * SCELL * 0.9, beam: (j1 - j0 + 1) * SCELL * 0.75, weight: hull + 0.5 * cabin + 0.6 };
  return REF;
}
