// Wave Function Collapse over the outside of a set of cells. The player gives only volume; this decides what each
// outside face, each outside corner, each roof wing and each top becomes, from the modules and rules of one time
// (rules.js). Pure and whole-number: no three, no Math.random, no float that decides anything differently from one
// machine to another (the ground's heights are compared against thresholds with a wide margin, and the same
// numbers come from the same function on every device).
//
// How it goes, building by building (a building is a set of cells joined face to face):
//   1. The door: among the ground-storey faces with open ground in front, the one with the lowest hash of its key
//      and the seed. Every building gets one (with fewer conditions if no face qualifies).
//   2. In the future, which ground-storey cells under another open into stilts (a small WFC of its own).
//   3. The variables (faces, corners, roof wings, tops) start with the modules their situation allows; the rules
//      between neighbours become tables of bitmasks; and the collapse picks, each step, the open variable with the
//      fewest modules left, ties broken by a hash of its key and the seed, and a module by weight with that hash.
//      Choices propagate to neighbours (arc consistency).
//   4. On a contradiction it undoes the last choice and forbids it there, up to BACKTRACKS times; past that, every
//      open variable takes its plain module and any rule still broken turns the offending module plain. It never
//      throws and never loops: each repair turns one module plain and none turns back.
// The hash of a variable depends on its key (where it is) and the seed only, so adding a block changes the answer
// only where the rules carry the change, and never in another building.
import { STYLES, DIRS, DIR_NAMES } from './rules.js';
import { roomsOf, roofsOf, chooseStairs, QUARTER, unreachedByGrid } from './access.js';
import { flight as flightOf, spiral as spiralOf, WALL_T, ROUND_R, PIECES, pieceShape, deckWidth, doorSteps, frontDropOf, faceFrame } from './plan.js';

/** The steepest a gangway comes down from its deck to the shore (rise over run). */
const GANGWAY_SLOPE = 0.55;
import { furnish } from './furnish.js';
import { useRules, useFurniture, townLayout, frontDir, dealsOf, gameTableOf } from './town.js';
import { seedOf, hashKey } from './hash.js';
import { columnGround, floorY, LEVEL, CELL, groundY } from '../world/island.js';

const BACKTRACKS = 256;
const WING_MAX = 4;   // a roof wing is at most this many cells wide (the ridge would tower over the house)
const DIR_OF = { '0,-1': 'n', '1,0': 'e', '0,1': 's', '-1,0': 'w' };

const key3 = (x, l, z) => `${x},${l},${z}`;
const key2 = (x, z) => `${x},${z}`;
const popcount = (m) => { m -= (m >>> 1) & 0x55555555; m = (m & 0x33333333) + ((m >>> 2) & 0x33333333); return (((m + (m >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };
const lowBit = (m) => m & -m;
const bitIndex = (b) => 31 - Math.clz32(b);

/** Cells in any of the shapes the callers use (array of [gx, l, gz] or of keys, a Set of keys, an object of keys) → Set of keys. */
export function toKeySet(cells) {
  if (!cells) return new Set();
  if (cells instanceof Set) return new Set([...cells].map((c) => (typeof c === 'string' ? c : key3(...c))));
  if (Array.isArray(cells)) return new Set(cells.map((c) => (typeof c === 'string' ? c : key3(...c))));
  return new Set(Object.keys(cells).filter((k) => cells[k]));
}

/** The buildings of a set of cells: groups joined face to face, each a sorted list of keys, in a stable order. */
export function components(set, seeds = null) {
  const seen = new Set(), out = [];
  // From `seeds` only (the buildings round a change), or from every cell.
  const sorted = seeds ? [...new Set(seeds)].filter((k) => set.has(k)).sort(cmpKey) : [...set].sort(cmpKey);
  for (const start of sorted) {
    if (seen.has(start)) continue;
    const group = [], stack = [start];
    seen.add(start);
    while (stack.length) {
      const k = stack.pop();
      group.push(k);
      const [x, l, z] = k.split(',').map(Number);
      for (const n of [key3(x + 1, l, z), key3(x - 1, l, z), key3(x, l + 1, z), key3(x, l - 1, z), key3(x, l, z + 1), key3(x, l, z - 1)]) {
        if (set.has(n) && !seen.has(n)) { seen.add(n); stack.push(n); }
      }
    }
    out.push(group.sort(cmpKey));
  }
  return out;
}

/** Order of keys: by gx, then gz, then level (numbers, not strings). */
export function cmpKey(a, b) {
  const p = a.split(',').map(Number), q = b.split(',').map(Number);
  return p[0] - q[0] || p[2] - q[2] || p[1] - q[1];
}

/**
 * What a building's look depends on outside itself: its cells and the cells of the columns round it. `byColumn`
 * (from columnsOf(set)) makes it linear in the cells; without it the whole set is walked.
 */
export function signature(group, set, byColumn = columnsOf(set)) {
  const cols = new Set(group.map((k) => { const i = k.indexOf(','), j = k.lastIndexOf(','); return `${k.slice(0, i)},${k.slice(j + 1)}`; }));
  const outside = [];
  for (const c of cols) {
    const [x, z] = c.split(',').map(Number);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = key2(x + dx, z + dz);
      if (cols.has(n)) continue;
      for (const k of byColumn.get(n) ?? []) outside.push(k);
    }
  }
  return group.join(';') + '|' + [...new Set(outside)].sort(cmpKey).join(';');
}

/** The keys of a set by column ("gx,gz" → [keys]). */
export function columnsOf(set) {
  const out = new Map();
  for (const k of set) { const i = k.indexOf(','), j = k.lastIndexOf(','), c = `${k.slice(0, i)},${k.slice(j + 1)}`; if (!out.has(c)) out.set(c, []); out.get(c).push(k); }
  return out;
}

/** The whole world a building looks out on: which cells stand, the columns, and the ground. */
export function makeWorld(set, ground = columnGround) {
  const cols = new Map();
  for (const k of set) {
    const [x, l, z] = k.split(',').map(Number), ck = key2(x, z);
    const c = cols.get(ck);
    if (!c) cols.set(ck, { low: l, top: l });
    else { if (l < c.low) c.low = l; if (l > c.top) c.top = l; }
  }
  const groundCache = new Map();
  const world = {
    has: (x, l, z) => set.has(key3(x, l, z)),
    column: (x, z) => cols.get(key2(x, z)) ?? null,
    ground: (x, z) => {
      const k = key2(x, z);
      if (!groundCache.has(k)) groundCache.set(k, ground ? ground(x, z) : { min: 0, max: 0 });
      return groundCache.get(k);
    },
    /** The column's first storey: the lowest floor clear of its ground and the high tide (as island.baseLevel). */
    base: (x, z) => { const g = world.ground(x, z); return g ? Math.max(1, Math.ceil((g.max - 0.5) / LEVEL)) : null; },
  };
  return world;
}

// ---- the tables of the rules ----------------------------------------------------------------------------------

const tableCache = new Map();
/** For a pair of variable kinds: table[a] = mask of the second's modules allowed when the first is module a. */
function tables(styleName) {
  if (tableCache.has(styleName)) return tableCache.get(styleName);
  const S = STYLES[styleName], F = S.face, fm = F.modules, n = fm.length;
  const idx = (list, m) => list.indexOf(m);
  const full = (k) => (1 << k) - 1;
  const make = (na, nb, ok) => { const t = new Int32Array(na); for (let a = 0; a < na; a++) for (let b = 0; b < nb; b++) if (ok(a, b)) t[a] |= 1 << b; return t; };
  const apartOk = (pairs, list) => (a, b) => !pairs.some(([p, q]) => (list[a] === p && list[b] === q) || (list[a] === q && list[b] === p));
  // lower → upper
  const aboveOk = (lo, up) => { const need = F.above[fm[up]]; return !need || need.includes(fm[lo]); };
  const alongOk = (l, r) => {
    if (!apartOk(F.apart, fm)(l, r)) return false;
    const al = F.along ?? {};
    if (al[fm[l]] && !al[fm[l]].includes(fm[r])) return false;
    if (al[fm[r]] && !al[fm[r]].includes(fm[l])) return false;
    return true;
  };
  const t = {
    faceUp: make(n, n, aboveOk),                    // lower face → allowed upper
    faceDown: make(n, n, (up, lo) => aboveOk(lo, up)),
    alongR: make(n, n, alongOk),                    // left → allowed right
    alongL: make(n, n, (r, l) => alongOk(l, r)),
    stairFoot: make(n, n, (a, b) => fm[a] !== 'stair' || F.stairFoot.includes(fm[b])),
    stairHead: make(n, n, (b, a) => fm[a] !== 'stair' || F.stairFoot.includes(fm[b])),
    roofApart: make(S.roof.modules.length, S.roof.modules.length, apartOk(S.roof.apart, S.roof.modules)),
    full,
  };
  if (S.corner.glassFaces) {
    const cm = S.corner.modules;
    t.cornerFace = make(cm.length, n, (c, f) => cm[c] !== 'glass' || S.corner.glassFaces.includes(fm[f]));
    t.faceCorner = make(n, cm.length, (f, c) => cm[c] !== 'glass' || S.corner.glassFaces.includes(fm[f]));
  }
  const once = (list) => make(S.roof.modules.length, S.roof.modules.length, (a, b) => !(a === b && list.includes(S.roof.modules[a])));
  t.roofOnceWing = once(S.roof.oncePerWing);
  t.roofOnceBuilding = once(S.roof.oncePerBuilding);
  tableCache.set(styleName, t);
  return t;
}

// ---- the collapse ---------------------------------------------------------------------------------------------

/**
 * A small CSP solved by WFC. vars: [{ key, modules, weight, dom (unary mask), fixed }]; edges added with link().
 * Returns { values (module index per var), backtracks, fallback, repaired }.
 */
function collapse(vars, edges, seed) {
  const V = vars.length;
  const dom = new Int32Array(V), hash = new Uint32Array(V), tries = new Int32Array(V);
  for (let i = 0; i < V; i++) { dom[i] = vars[i].dom; hash[i] = hashKey(vars[i].key, seed); }
  const trailVar = [], trailDom = [];
  const set = (j, m) => { trailVar.push(j); trailDom.push(dom[j]); dom[j] = m; };
  const queue = [];
  const propagate = (from) => {
    queue.length = 0;
    for (const f of from) queue.push(f);
    while (queue.length) {
      const i = queue.pop();
      const di = dom[i];
      for (const [j, t] of edges[i]) {
        let allowed = 0;
        for (let m = di; m; m &= m - 1) allowed |= t[bitIndex(m & -m)];
        const nd = dom[j] & allowed;
        if (nd !== dom[j]) {
          if (nd === 0) return false;
          set(j, nd);
          queue.push(j);
        }
      }
    }
    return true;
  };
  let backtracks = 0, fallback = false;
  const all = [];
  for (let i = 0; i < V; i++) all.push(i);
  if (!propagate(all)) fallback = true;
  const frames = [];
  while (!fallback) {
    // Lowest entropy first (fewest modules left); ties by the hash of the variable's key.
    let best = -1, bestCount = 99, bestHash = 0;
    for (let i = 0; i < V; i++) {
      const c = popcount(dom[i]);
      if (c < 2) continue;
      if (c < bestCount || (c === bestCount && hash[i] < bestHash)) { best = i; bestCount = c; bestHash = hash[i]; }
    }
    if (best < 0) break;
    const v = vars[best];
    let total = 0;
    for (let m = dom[best]; m; m &= m - 1) total += v.weight[bitIndex(m & -m)];
    let r = total > 0 ? hashKey(v.key, seed, 1 + tries[best]) % total : 0, pick = lowBit(dom[best]);
    for (let m = dom[best]; m; m &= m - 1) { const b = m & -m; r -= v.weight[bitIndex(b)]; if (r < 0) { pick = b; break; } }
    tries[best]++;
    frames.push({ v: best, bit: pick, mark: trailVar.length });
    set(best, pick);
    let ok = propagate([best]);
    while (!ok) {
      if (++backtracks > BACKTRACKS || !frames.length) { fallback = true; break; }
      const f = frames.pop();
      while (trailVar.length > f.mark) dom[trailVar.pop()] = trailDom.pop();
      const nd = dom[f.v] & ~f.bit;
      if (nd === 0) continue;   // nothing left here: undo one more
      set(f.v, nd);
      ok = propagate([f.v]);
    }
  }
  // Values: the decided module, or the plain one where the collapse gave up.
  const values = new Int32Array(V);
  for (let i = 0; i < V; i++) {
    const fb = lowBit(vars[i].dom);
    values[i] = bitIndex(!fallback && popcount(dom[i]) === 1 ? dom[i] : fb);
  }
  // Repair: any rule still broken turns its non-fixed, non-plain side plain, until none is broken.
  let repaired = 0;
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < V; i++) {
      for (const [j, t] of edges[i]) {
        if (t[values[i]] & (1 << values[j])) continue;
        const fi = bitIndex(lowBit(vars[i].dom)), fj = bitIndex(lowBit(vars[j].dom));
        let flip = -1;
        if (!vars[j].fixed && values[j] !== fj) flip = j;
        else if (!vars[i].fixed && values[i] !== fi) flip = i;
        if (flip < 0) continue;   // two plain or fixed modules: the rules never forbid that
        values[flip] = flip === j ? fj : fi;
        repaired++; changed = true;
      }
    }
  }
  return { values, backtracks, fallback, repaired };
}

// ---- one building ---------------------------------------------------------------------------------------------

/**
 * How each cell stands: 'ground' (on its column's ground), 'stilts' (on its column's floor over the water),
 * 'cell' (on another cell), 'hang' (carried sideways: a jutting room, a room over a passage, a bridge).
 */
function supports(cells, has, world) {
  const out = new Map();
  for (const [x, l, z] of cells) {
    const k = key3(x, l, z);
    if (has(x, l - 1, z)) { out.set(k, 'cell'); continue; }
    const base = world.base(x, z);
    if (base !== null && l <= base) out.set(k, world.ground(x, z)?.wet ? 'stilts' : 'ground');
    else out.set(k, 'hang');
  }
  return out;
}

/**
 * The underside of each hanging cell. A run of hanging cells along x or z with a standing cell at both ends is a
 * passage or a bridge: an arch spans it. Otherwise it juts out: brackets (or a cantilever) toward what carries it.
 */
function undersides(cells, has, support) {
  const out = {};
  const hang = (x, l, z) => support.get(key3(x, l, z)) === 'hang';
  const stands = (x, l, z) => has(x, l, z) && !hang(x, l, z);
  for (const [x, l, z] of cells) {
    if (!hang(x, l, z)) continue;
    const runs = [];
    for (const [ax, dx, dz] of [['x', 1, 0], ['z', 0, 1]]) {
      let a = 0, b = 0;
      while (hang(x - (a + 1) * dx, l, z - (a + 1) * dz)) a++;
      while (hang(x + (b + 1) * dx, l, z + (b + 1) * dz)) b++;
      const ends = [stands(x - (a + 1) * dx, l, z - (a + 1) * dz), stands(x + (b + 1) * dx, l, z + (b + 1) * dz)];
      runs.push({ axis: ax, from: -a, to: b, ends, span: a + b + 1 });
    }
    const spans = runs.filter((r) => r.ends[0] && r.ends[1]).sort((p, q) => p.span - q.span || (p.axis < q.axis ? -1 : 1));
    if (spans.length) { const r = spans[0]; out[key3(x, l, z)] = { kind: 'arch', axis: r.axis, at: -r.from, span: r.span }; continue; }
    // A jetty: toward the nearest standing neighbour (or along the run that reaches one).
    let toward = null;
    for (const d of DIR_NAMES) { const [dx, dz] = DIRS[d].d; if (stands(x + dx, l, z + dz)) { toward = d; break; } }
    if (!toward) for (const r of runs) {
      if (r.ends[0]) { toward = r.axis === 'x' ? 'w' : 'n'; break; }
      if (r.ends[1]) { toward = r.axis === 'x' ? 'e' : 's'; break; }
    }
    out[key3(x, l, z)] = { kind: 'jetty', toward };
  }
  return out;
}

/**
 * Solves one building. `group`: its sorted cell keys; `world`: makeWorld of every cell of this time.
 * `lot`: what a town's building is for ({ id, use, front: [dx, dz], beside }, town.js), or null for what the
 * players build: the use shifts the weights and the bans of the collapse, opens the front, furnishes by use and
 * lays out the dressing; without a lot nothing here differs from before.
 */
export function solveBuilding(group, world, { style = 'past', seed = 0, salts = 16, lot = null } = {}) {
  const S = STYLES[style];
  if (!S) throw new Error(`unknown style ${style}`);
  const town = lot ? useRules(lot.use ?? 'house', style) : null;
  const special = !!lot && (lot.use ?? 'house') !== 'house';
  const fd = lot ? frontDir(lot.front) : null;
  seed = seedOf(seed);
  const T = tables(style);
  const mine = new Set(group);
  // Cells by number (x, storey, z packed in one integer): the solver asks "is there a cell here" very often.
  // Up to ±32768 columns each way (131 km) and 2²¹ storeys: well inside a double's exact integers (2⁵³).
  const num = (x, l, z) => ((x + 32768) * 2097152 + l) * 65536 + z + 32768;
  const mineN = new Set(group.map((k) => { const [x, l, z] = k.split(',').map(Number); return num(x, l, z); }));
  const has = (x, l, z) => mineN.has(num(x, l, z));
  const cells = group.map((k) => k.split(',').map(Number));
  const cols = new Map();
  for (const [x, l, z] of cells) {
    const ck = key2(x, z), c = cols.get(ck);
    if (!c) cols.set(ck, { gx: x, gz: z, low: l, top: l });
    else { c.low = Math.min(c.low, l); c.top = Math.max(c.top, l); }
  }
  const colOf = (x, z) => cols.get(key2(x, z));
  const support = supports(cells, has, world);
  const sup = (x, l, z) => support.get(key3(x, l, z));
  const baseOf = (x, z) => world.base(x, z) ?? colOf(x, z)?.low ?? 0;

  // Can a door open from the floor of level l onto column (x, z)? Level ground near the floor, or the deck of a hut.
  const frontOk = (x, l, z, from) => {
    if (world.has(x, l, z) || world.has(x, l - 1, z)) return false;
    if (from === 'stilts') return true;
    const g = world.ground(x, z);
    if (!g || g.wet) return false;
    const floor = floorY(l);
    return g.max <= floor + 0.45 && g.min >= floor - 1.8;
  };
  const sideNeighbours = (x, l, z) => DIR_NAMES.filter((d) => has(x + DIRS[d].d[0], l, z + DIRS[d].d[1])).length;

  // Do a door's steps down (as many as falling ground asks) end on the ground before the next column in front?
  const stepsFit = (x, l, z, d) => {
    const F = faceFrame(x, l, z, d), [dx, dz] = DIRS[d].d;
    const drop = frontDropOf(style, floorY(l), world.ground(x + dx, z + dz), (c) => { const p = F.at(1, c); return groundY(p[0], p[1]); });
    let free = 0;
    while (free < 4 && !world.column(x + dx * (free + 1), z + dz * (free + 1))) free++;
    return free >= 4 || Math.max(0.6, doorSteps(style, drop).reach) + 0.35 <= free * CELL;
  };

  // 1. The door: on a cell that stands on the ground (or on stilts), toward open level ground (or the deck).
  const pickDoor = (list, salt) => {
    const tiers = [[], [], []];
    for (const [x, l, z] of list) {
      const s = sup(x, l, z);
      if (s !== 'ground' && s !== 'stilts') continue;
      for (const d of DIR_NAMES) {
        const [dx, dz] = DIRS[d].d;
        // Not into this building, nor into a neighbour of the other architecture.
        if (has(x + dx, l, z + dz) || world.has(x + dx, l, z + dz)) continue;
        let t = frontOk(x + dx, l, z + dz, s) ? 0 : !world.has(x + dx, l, z + dz) ? 1 : 2;
        // A town house's front takes a longer flight of steps down to its square than a door elsewhere would.
        if (fd && t === 1 && d === fd && !world.column(x + dx, z + dz)) { const g = world.ground(x + dx, z + dz); if (g && !g.wet && g.max <= floorY(l) + 0.6 && g.min >= floorY(l) - 2.6) t = 0; }
        // A town house opens onto its front (the square, the quay, the street).
        // (On the front edge itself: not under a higher column of the house, which is not its front; and where its
        // steps down come to the ground before the far side of the street.)
        if (fd) { while (tiers.length < 6) tiers.push([]); if (t === 0 && s === 'ground' && !stepsFit(x, l, z, d)) t = 1; tiers[t * 2 + (d === fd && !world.column(x + dx, z + dz) ? 0 : 1)].push(`${x},${l},${z},${d}`); } else tiers[t].push(`${x},${l},${z},${d}`);
      }
    }
    if (fd) {
      // On the front, the face nearest the middle of it (ties by the hash).
      const { u: [ux, uz] } = DIRS[fd], along = (fk) => { const [x, , z] = fk.split(',').map(Number); return x * ux + z * uz; };
      const tier = tiers.find((t) => t.length) ?? [];
      if (tier.length && tier[0].endsWith(`,${fd}`)) {
        const all = tier.map(along), mid = (Math.min(...all) + Math.max(...all)) / 2;
        let best = null, bd = 0, bh = 0;
        for (const fk of tier) { const d = Math.abs(along(fk) - mid), h = hashKey(fk, seed, salt); if (best === null || d < bd || (d === bd && h < bh)) { best = fk; bd = d; bh = h; } }
        return best;
      }
    }
    if (!tiers.some((t) => t.length)) {
      // Nothing stands on the ground (it cannot happen with carried cells, but never fail): the lowest faces.
      const low = Math.min(...list.map((c) => c[1]));
      for (const [x, l, z] of list) if (l === low) for (const d of DIR_NAMES) if (!has(x + DIRS[d].d[0], l, z + DIRS[d].d[1])) tiers[2].push(`${x},${l},${z},${d}`);
    }
    const tier = tiers.find((t) => t.length) ?? [];
    let best = null, bh = 0;
    for (const fk of tier) { const h = hashKey(fk, seed, salt); if (best === null || h < bh) { best = fk; bh = h; } }
    return best;
  };
  const door = pickDoor(cells, 7);
  const doorCell = door ? door.split(',').slice(0, 3).join(',') : null;

  // 2. Ground storeys that open (an arcade in the past, stilts in the future).
  const open = new Set();
  if (S.open && !special) {
    const vars = [], edges = [];
    for (const [x, l, z] of cells) {
      const k = key3(x, l, z);
      if (k === doorCell || sup(x, l, z) !== 'ground' || !has(x, l + 1, z)) continue;
      if (sideNeighbours(x, l, z) === 4 || sideNeighbours(x, l, z) === 0) continue;
      const g = world.ground(x, z);
      if (g && g.max - g.min > 1.2) continue;
      vars.push({ key: `o:${k}`, cell: k, weight: S.open.modules.map((m) => S.open.weight[m]), dom: 3 });
      edges.push([]);
    }
    const r = collapse(vars, edges, seed);
    vars.forEach((v, i) => { if (r.values[i] === 1) open.add(v.cell); });
  }
  // A ground storey opens only if the room above it still stands on a closed cell somewhere (a stair needs one).
  for (let changed = true; changed;) {
    changed = false;
    const up = roomsOf(cells.filter(([, l]) => true), (x, l, z) => has(x, l, z) && !open.has(key3(x, l, z)));
    for (const k of [...open].sort()) {
      const [x, l, z] = k.split(',').map(Number), id = up.of.get(key3(x, l + 1, z));
      const room = up.list.find((r) => r.id === id);
      const stands = room && room.cells.some((c) => { const [cx, cl, cz] = c.split(',').map(Number); return has(cx, cl - 1, cz) && !open.has(key3(cx, cl - 1, cz)); });
      if (!stands) { open.delete(k); changed = true; break; }
    }
  }
  let openN = new Set();
  const syncOpen = () => { openN = new Set([...open].map((k) => { const [x, l, z] = k.split(',').map(Number); return num(x, l, z); })); };
  syncOpen();
  const closed = (x, l, z) => { const n = num(x, l, z); return mineN.has(n) && !openN.has(n); };
  const exposed = (x, l, z, d) => { const dd = DIRS[d].d; if (!closed(x, l, z)) return false; const n = num(x + dd[0], l, z + dd[1]); return !mineN.has(n) || openN.has(n); };
  // A cell alone at its storey (no neighbour on any side) is a round tower.
  const round = new Set();
  // (Not in a town: its houses are square, their fronts in line with the street.)
  if (!lot) for (const [x, l, z] of cells) if (closed(x, l, z) && sup(x, l, z) !== 'hang' && sideNeighbours(x, l, z) === 0) round.add(key3(x, l, z));
  const under = undersides(cells, has, support);

  // 2b. The way in and up: rooms, the stairs between storeys, and a door for a ground room no stair reaches.
  const rooms = roomsOf(cells, closed);
  // The roof wings of the tops (which depend on which cells are round), each with its kind chosen now by the same
  // weighted hash the collapse uses, so that the stairs can be planned up onto the terraces too.
  let tops, wings, wingOf;
  const layWings = () => {
    tops = cells.filter(([x, l, z]) => !has(x, l + 1, z) && !open.has(key3(x, l, z)));
    wings = []; wingOf = new Map();
    if (!S.wing) return;
    const byLevel = new Map();
    for (const c of tops) { if (round.has(key3(...c))) continue; if (!byLevel.has(c[1])) byLevel.set(c[1], []); byLevel.get(c[1]).push(c); }
    for (const [l, list] of [...byLevel.entries()].sort((a2, b2) => a2[0] - b2[0])) {
      const set2 = new Set(list.map(([x, , z]) => key2(x, z)));
      for (const region of regions2(set2)) {
        for (const w of decompose(region, seed, l)) {
          const wing = describeWing(w, l, has, region);
          wing.index = wings.length;
          wings.push(wing);
          for (let x = w.x0; x < w.x1; x++) for (let z = w.z0; z < w.z1; z++) { const k = key3(x, l, z); if (!wingOf.has(k)) wingOf.set(k, wing.index); }
        }
      }
    }
    const W = S.wing;
    for (const wing of wings) {
      // A terrace only where no other wing's roof crosses it.
      wing.overlaps = wings.some((o) => o !== wing && o.level === wing.level && o.x0 < wing.x1 && wing.x0 < o.x1 && o.z0 < wing.z1 && wing.z0 < o.z1);
      const opts = wing.shedSide ? ['shed', ...(wing.overlaps ? [] : ['terrace'])] : ['gable', ...(!wing.flush[0] && !wing.flush[1] ? ['hip'] : []), ...(wing.leans && !wing.overlaps ? ['terrace'] : [])];
      let total = 0;
      for (const m of opts) total += W.weight[m];
      let r = hashKey(`w:${wing.key}`, seed, 1) % total;
      wing.kind = opts[0];
      for (const m of opts) { r -= W.weight[m]; if (r < 0) { wing.kind = m; break; } }
      // A town house's use chooses its roof: a tower's terrace, a hall's hipped roof, a warehouse's gable.
      if (town?.wing) { const pick = town.wing.find((k) => opts.includes(k) || (k === 'terrace' && !wing.overlaps)); if (pick) wing.kind = pick; }
    }
  };
  // The flat roofs one may stand on: a terrace in the past; every flat roof but a dome in the future.
  let roofs2;
  const layRoofs = () => {
    const terraceCell = new Set();
    for (const w of wings) if (w.kind === 'terrace') for (let x = w.x0; x < w.x1; x++) for (let z = w.z0; z < w.z1; z++) terraceCell.add(key3(x, w.level, z));
    roofs2 = roofsOf(cells, has, (x, l, z) => closed(x, l, z) && !round.has(key3(x, l, z)) && (S.wing ? terraceCell.has(key3(x, l, z)) : true));
  };
  layWings(); layRoofs();
  // A front that opens wide (a market, a shipyard shed): its ground faces, kept clear of stairs like a door.
  const wideFront = town?.gate === 'front' && fd ? cells.filter(([x, l, z]) => sup(x, l, z) === 'ground' && l === colOf(x, z).low && !has(x + DIRS[fd].d[0], l, z + DIRS[fd].d[1]) && !world.has(x + DIRS[fd].d[0], l, z + DIRS[fd].d[1])).map(([x, l, z]) => `${x},${l},${z},${fd}`) : [];
  const planAll = (salt) => {
    const doors = new Set(), doorQ = new Map(), doorDirs = new Map();
    const addDir = (fk) => { const p = fk.split(','), ck = p.slice(0, 3).join(','); if (!doorDirs.has(ck)) doorDirs.set(ck, new Set()); doorDirs.get(ck).add(p[3]); return [ck, p[3]]; };
    const addDoor = (fk) => { doors.add(fk); const [ck, d] = addDir(fk); doorQ.set(ck, QUARTER[d]); };
    if (door) addDoor(door);
    for (const fk of wideFront) addDir(fk);
    const reached = new Set(doorCell && rooms.of.get(doorCell) ? [rooms.of.get(doorCell)] : []);
    const taken = { cell: new Set(), hole: new Map(), columns: new Set(), rects: new Map(), style };
    const stairs = [];
    const s2 = salt ? hashKey(`plan${salt}`, seed, salt) : seed;
    const cache = {};
    const plan = (withRoofs) => chooseStairs({ cells, has, closed, round, roomOf: rooms.of, roofOf: roofs2.of, reached, seed: s2, doorDirs, taken, walls: (x, l, z, sd) => exposed(x, l, z, sd), doorQ, loose: salt >= 3, gap: salt >= 11 ? 0.08 : 0.25, cache, roofs: withRoofs });
    for (let guard = 0; guard < 64; guard++) {
      stairs.push(...plan(false));
      const lost = rooms.list.find((r) => !reached.has(r.id) && r.cells.some((k) => { const sp = support.get(k); return sp === 'ground' || sp === 'stilts'; }));
      if (!lost) break;
      const extra = pickDoor(lost.cells.map((k) => k.split(',').map(Number)), 13);
      if (!extra) break;
      addDoor(extra);
      reached.add(lost.id);
    }
    stairs.push(...plan(true));
    let lostRooms = rooms.list.filter((r) => !reached.has(r.id));
    let lostRoofs = roofs2.list.filter((r) => !reached.has(r.id));
    // The plan joins every room on paper; the grid says whether a walker would find the way.
    if (!lostRooms.length && !lostRoofs.length) {
      const ids = new Set(unreachedByGrid({ cells, has, closed, round, rooms, roofs: roofs2, stairs, doors, exposed, style, flight: flightOf, spiral: spiralOf, WALL_T, ROUND_R, CELL }));
      lostRooms = rooms.list.filter((r) => ids.has(r.id));
      lostRoofs = roofs2.list.filter((r) => ids.has(r.id));
    }
    return { doors, doorDirs, reached, taken, stairs, lostRooms, lostRoofs, lost: lostRooms.length * 4 + lostRoofs.length };
  };
  const planBest = () => { let best = null; for (let salt = 0; salt < salts; salt++) { const q = planAll(salt); if (!best || q.lost < best.lost) best = q; if (!q.lost) break; } return best; };
  let P = planBest();
  // Still a room or a roof no stair reaches: the round towers of those columns become square (a flight fits a
  // square room), and the plan is made again.
  for (let guard = 0; P.lost && salts >= 16 && guard < 3; guard++) {
    let changed = false;
    for (const r of [...P.lostRooms, ...P.lostRoofs]) for (const k of r.cells) {
      const [x, , z] = k.split(',').map(Number);
      for (const c of cells) if (c[0] === x && c[2] === z && round.delete(key3(...c))) changed = true;
    }
    if (!changed) break;
    layWings(); layRoofs();
    const q = planBest();
    if (q.lost <= P.lost) P = q;
  }
  const { doors, taken, stairs, reached } = P;

  // 3. Variables.
  const vars = [], index = new Map();
  const addVar = (v) => { index.set(v.key, vars.length); vars.push(v); return vars.length - 1; };
  const edges = [];
  const link = (a, b, tab, back) => { edges[a].push([b, tab]); edges[b].push([a, back]); };
  const F = S.face, fm = F.modules;
  const faceSituation = (x, l, z, d) => {
    const { d: [dx, dz], u: [ux, uz] } = DIRS[d];
    const s = sup(x, l, z), fx = x + dx, fz = z + dz;
    const frontPilotis = open.has(key3(fx, l, fz));
    const fcol = world.column(fx, fz);
    const standing = s === 'ground' || s === 'stilts';
    const f = {
      storey: l - baseOf(x, z),
      support: s,
      top: !has(x, l + 1, z),
      below: exposed(x, l - 1, z, d),
      overPilotis: open.has(key3(x, l - 1, z)),
      frontOk: frontPilotis || (standing && frontOk(fx, l, fz, s)),
      frontOpen: frontPilotis || !fcol,
      overRoof: !frontPilotis && world.has(fx, l - 1, fz) && !world.has(fx, l, fz),
      pilotis: frontPilotis,
      round: round.has(key3(x, l, z)),
      stilts: s === 'stilts',
      stairOk: false,
    };
    if (!standing) f.storey = Math.max(1, f.storey);
    if (F.where.stair && f.storey === 1 && f.below && sup(x, l - 1, z) === 'ground' && frontOk(fx, l - 1, fz, 'ground')) {
      const lx = x - ux, lz = z - uz;
      f.stairOk = sup(lx, l - 1, lz) === 'ground' && exposed(lx, l - 1, lz, d) && frontOk(lx + dx, l - 1, lz + dz, 'ground');
    }
    return f;
  };
  const faceVars = [];
  let banMask = 0;
  for (const m of town?.ban ?? []) if (fm.includes(m)) banMask |= 1 << fm.indexOf(m);
  const faceWeight = town?.weight ? fm.map((m) => town.weight[m] ?? F.weight[m]) : null;
  for (const [x, l, z] of cells) {
    for (const d of DIR_NAMES) {
      if (!exposed(x, l, z, d)) continue;
      const fk = `${x},${l},${z},${d}`;
      const sit = faceSituation(x, l, z, d);
      let dom = 0;
      fm.forEach((m, i) => { if (F.where[m](sit)) dom |= 1 << i; });
      dom |= 1;
      if (banMask) dom = (dom & ~banMask) | 1;
      const fixed = doors.has(fk);
      if (fixed) dom = 1 << fm.indexOf('door');
      else if (taken.cell.has(key3(x, l, z))) dom &= ~(1 << fm.indexOf('door'));
      const i = addVar({ key: `f:${fk}`, kind: 'face', at: [x, l, z, d], weight: faceWeight ?? fm.map((m) => F.weight[m]), dom, fixed, sit });
      edges.push([]);
      faceVars.push(i);
    }
  }
  const faceIndex = (x, l, z, d) => index.get(`f:${x},${l},${z},${d}`);
  for (const i of faceVars) {
    const [x, l, z, d] = vars[i].at, { u: [ux, uz] } = DIRS[d];
    const up = faceIndex(x, l + 1, z, d);
    if (up !== undefined) link(i, up, T.faceUp, T.faceDown);
    const right = faceIndex(x + ux, l, z + uz, d);
    if (right !== undefined) link(i, right, T.alongR, T.alongL);
    const foot = faceIndex(x - ux, l - 1, z - uz, d);
    if (foot !== undefined && vars[i].sit.stairOk) link(i, foot, T.stairFoot, T.stairHead);
  }

  // Corners: each outside corner is the right end of exactly one face (round towers have none).
  const corners = new Map();
  for (const i of faceVars) {
    const [x, l, z, d] = vars[i].at, { d: [dx, dz], u: [ux, uz] } = DIRS[d];
    if (closed(x + ux, l, z + uz) || round.has(key3(x, l, z))) continue;
    const px = 2 * x + 1 + dx + ux, pz = 2 * z + 1 + dz + uz, qx = dx + ux, qz = dz + uz;
    const ck = `${px},${pz},${qx},${qz}`;
    const other = faceIndex(x, l, z, DIR_OF[`${ux},${uz}`]);
    let c = corners.get(ck);
    if (!c) { c = { key: ck, px, pz, qx, qz, levels: [], faces: [] }; corners.set(ck, c); }
    c.levels.push(l);
    c.faces.push([i, other]);
  }
  const C = S.corner;
  for (const c of [...corners.values()].sort((a, b) => (a.key < b.key ? -1 : 1))) {
    c.levels.sort((a, b) => a - b);
    const v = addVar({ key: `k:${c.key}`, kind: 'corner', corner: c, weight: C.modules.map((m) => C.weight[m]), dom: (1 << C.modules.length) - 1 });
    edges.push([]);
    c.var = v;
    if (T.cornerFace) for (const pair of c.faces) for (const f of pair) if (f !== undefined) link(v, f, T.cornerFace, T.faceCorner);
  }

  // The roof wings were laid out (and their kinds chosen) with the stairs, above; here they are fixed variables.
  if (S.wing) {
    const W = S.wing;
    for (const wing of wings) {
      wing.var = addVar({ key: `w:${wing.key}`, kind: 'wing', wing, weight: W.modules.map((m) => W.weight[m]), dom: 1 << W.modules.indexOf(wing.kind), fixed: true });
      edges.push([]);
    }
  }
  const R = S.roof;
  const roofVars = [];
  for (const [x, l, z] of tops) {
    const k = key3(x, l, z), col = colOf(x, z);
    const ctx = { storeys: l - baseOf(x, z) + 1, eaveSide: false, round: round.has(k) };
    if (S.wing && !ctx.round) {
      const wi = wingOf.get(k), wing = wings[wi];
      let covers = 0;
      for (const w of wings) if (w.level === l && x >= w.x0 && x < w.x1 && z >= w.z0 && z < w.z1) covers++;
      if (wing && covers === 1 && !wing.shedSide && wing.width >= 2 && wing.length >= 3) {
        const along = wing.axis === 'x' ? x - wing.x0 : z - wing.z0;
        const across = wing.axis === 'x' ? z - wing.z0 : x - wing.x0;
        if (along >= 1 && along <= wing.length - 2 && (across === 0 || across === wing.width - 1)) {
          const out = across === 0 ? -1 : 1;
          const [ox, oz] = wing.axis === 'x' ? [x, z + out] : [x + out, z];
          ctx.eaveSide = !has(ox, l, oz);
          ctx.eaveDir = DIR_OF[wing.axis === 'x' ? `0,${out}` : `${out},0`];
        }
      }
    }
    void col;
    let dom = 0;
    R.modules.forEach((m, i) => { if (R.where[m](ctx) && !town?.roofBan?.includes(m)) dom |= 1 << i; });
    if (!dom) dom = 1;
    const i = addVar({ key: `r:${k}`, kind: 'roof', at: [x, l, z], ctx, weight: R.modules.map((m) => R.weight[m]), dom });
    edges.push([]);
    roofVars.push(i);
  }
  const roofIndex = (x, l, z) => index.get(`r:${key3(x, l, z)}`);
  for (const i of roofVars) {
    const [x, l, z] = vars[i].at;
    for (const [dx, dz] of [[1, 0], [0, 1]]) { const j = roofIndex(x + dx, l, z + dz); if (j !== undefined) link(i, j, T.roofApart, T.roofApart); }
  }
  if (R.oncePerWing.length) {
    const byWing = new Map();
    for (const i of roofVars) { const w = wingOf.get(key3(...vars[i].at)); if (w === undefined) continue; if (!byWing.has(w)) byWing.set(w, []); byWing.get(w).push(i); }
    for (const list of byWing.values()) for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) link(list[a], list[b], T.roofOnceWing, T.roofOnceWing);
  }
  if (R.oncePerBuilding.length) for (let a = 0; a < roofVars.length; a++) for (let b = a + 1; b < roofVars.length; b++) link(roofVars[a], roofVars[b], T.roofOnceBuilding, T.roofOnceBuilding);

  const r = collapse(vars, edges, seed);
  const stats = { vars: vars.length, backtracks: r.backtracks, fallback: r.fallback, repaired: r.repaired };

  // 4. The answer.
  const faces = {}, roofs = {};
  for (let i = 0; i < vars.length; i++) {
    const v = vars[i];
    if (v.kind === 'face') faces[v.key.slice(2)] = fm[r.values[i]];
    else if (v.kind === 'roof') roofs[v.key.slice(2)] = R.modules[r.values[i]];
    else if (v.kind === 'wing') v.wing.kind = S.wing.modules[r.values[i]];
    else if (v.kind === 'corner') v.corner.kind = C.modules[r.values[i]];
  }
  const unreached = P.lostRooms.length;
  const lostRoofCells = new Set(P.lostRoofs.flatMap((r) => r.cells));
  // A hatch on a roof garden would be under a tree: the roof a stair comes up through is a deck.
  for (const st of stairs) { const top = st.kind === 'lift' ? [st.cell[0], st.top, st.cell[2]] : st.cell; if (st.roof && roofs[key3(...top)] !== undefined && !S.wing) roofs[key3(...top)] = 'deck'; }

  // The furniture, then a walk round it on the grid: a piece that closes the way to a room (or a roof planter
  // that closes the way onto a roof) gives way, the biggest first.
  // A town house: its gates, the faces its use sets (a balcony over a hall's door, a wall for a chapel's round
  // window), what stands outside and the anchors (town.js).
  let layout = null;
  if (lot) {
    // What stands on a roof one walks on (a lantern room, a bell, a flagstaff) goes only where the way from the
    // hatch to all of the roof stays open: the same walk on the grid as the furniture's below.
    const walkRoofs0 = { list: roofs2.list.filter((r) => !r.cells.some((k) => lostRoofCells.has(k))) };
    const doors0 = new Set(Object.entries(faces).filter(([, m]) => m === 'door').map(([fk]) => fk));
    const lostWith = (blocks) => new Set(unreachedByGrid({ cells, has, closed, round, rooms, roofs: walkRoofs0, stairs, doors: doors0, exposed, style, flight: flightOf, spiral: spiralOf, WALL_T, ROUND_R, CELL, blocks }));
    let base0 = null;
    const roofFree = (rects, level) => {
      base0 ??= lostWith([]);
      // The grid is coarser than a walker: a hand's breadth more round each thing.
      return [...lostWith(rects.map((r) => ({ layer: 'r', level, rect: [r[0] - 0.25, r[1] - 0.25, r[2] + 0.25, r[3] + 0.25] })))].every((id) => base0.has(id));
    };
    layout = townLayout({ style, lot, cells, has, closed, faces, door, wings, stairs, support: Object.fromEntries(support), seed, ground: (x, z) => world.ground(x, z), roofFree });
    for (const [fk, m] of Object.entries(layout.faces)) if (faces[fk] !== undefined && (m === 'gate' || faces[fk] !== 'door')) faces[fk] = m;
  }
  let furniture = furnish({ style, seed, cells, has, closed, round, rooms: rooms.list, stairs, faces, roofs, support: Object.fromEntries(support), baseOf, collapse,
    ...(lot ? { table: useFurniture(lot.use ?? 'house', style), door: faces[door] === 'gate' ? door : null } : {}) });
  {
    const allDoors = new Set(Object.entries(faces).filter(([, m]) => m === 'door' || m === 'gate').map(([fk]) => fk));
    const walkRoofs = { list: roofs2.list.filter((r) => !r.cells.some((k) => lostRoofCells.has(k))) };
    const ROOF_BLOCK = { garden: 0.74, panels: 0.85, tree: 0.62, skylight: 0.64, spinner: 0.3 };
    const blocksOf = () => {
      const out = [];
      for (const p of furniture) {
        if (!PIECES[style][p.kind].obstacle) continue;
        out.push({ layer: 'f', level: p.cell[1], ...pieceShape(p, style), piece: p });
      }
      for (const r of walkRoofs.list) for (const k of r.cells) {
        const item = roofs[k], half = ROOF_BLOCK[item];
        if (!half) continue;
        const [x, l, z] = k.split(',').map(Number), cx = (x + 0.5) * CELL, cz = (z + 0.5) * CELL;
        out.push({ layer: 'r', level: l, rect: [cx - half, cz - half, cx + half, cz + half], roofCell: k });
      }
      return out;
    };
    const check = (blocks) => new Set(unreachedByGrid({ cells, has, closed, round, rooms, roofs: walkRoofs, stairs, doors: allDoors, exposed, style, flight: flightOf, spiral: spiralOf, WALL_T, ROUND_R, CELL, blocks, ...(layout ? { gates: layout.gates } : {}) }));
    const base = check([]);
    for (let guard = 0; guard < 24; guard++) {
      const blocks = blocksOf();
      const lost = [...check(blocks)].filter((id) => !base.has(id));
      if (!lost.length) break;
      // Give way: the roof planters of a lost roof, else the biggest piece in a lost room (or anywhere).
      const roof = walkRoofs.list.find((r) => lost.includes(r.id));
      if (roof && roof.cells.some((k) => ROOF_BLOCK[roofs[k]])) { for (const k of roof.cells) if (ROOF_BLOCK[roofs[k]]) roofs[k] = 'deck'; continue; }
      const lostCells = new Set(rooms.list.filter((r) => lost.includes(r.id)).flatMap((r) => r.cells));
      const area = (p) => { const sh = pieceShape(p, style); return sh.circle ? Math.PI * sh.circle[2] ** 2 : (sh.rect[2] - sh.rect[0]) * (sh.rect[3] - sh.rect[1]); };
      const cand = furniture.filter((p) => PIECES[style][p.kind].obstacle).sort((a, b) => ((a.kind === 'gametable') - (b.kind === 'gametable')) || (lostCells.has(key3(...b.cell)) - lostCells.has(key3(...a.cell))) || area(b) - area(a));
      if (!cand.length) break;
      // A town house has few pieces and each tells what the place is: the one whose going alone opens the way goes
      // (the biggest such), and only if none does, the biggest.
      let gone = cand[0];
      if (lot) for (const p of cand.slice(0, 8)) {
        const rest = furniture.filter((q) => q !== p);
        const was = furniture; furniture = rest;
        const still = [...check(blocksOf())].filter((id) => !base.has(id));
        furniture = was;
        if (still.length < lost.length) { gone = p; break; }
      }
      furniture = furniture.filter((p) => p !== gone);
    }
  }

  // Where a town house's people stand to deal (a counter, a stall, a forge, a cargo door), now the pieces stand.
  if (layout) layout.places.deals = dealsOf({ style, layout, furniture });
  // A tavern keeps one bare table on its ground floor for the game of two.
  if (layout && layout.use === 'tavern') layout.places.table = gameTableOf(furniture, cells);

  // Huts over the water: a gangway from a deck to the nearest dry land within a few columns.
  let gangway = null;
  const stilted = cells.filter((c) => sup(...c) === 'stilts');
  if (stilted.length && !stilted.some(([x, l, z]) => DIR_NAMES.some((d) => { const g = world.ground(x + DIRS[d].d[0], z + DIRS[d].d[1]); return g && !g.wet && !world.column(x + DIRS[d].d[0], z + DIRS[d].d[1]) && Math.abs(g.max - floorY(l)) < 0.5; }))) {
    let best = null;
    for (const [x, l, z] of stilted) for (const d of DIR_NAMES) {
      const [dx, dz] = DIRS[d].d;
      if (has(x + dx, l, z + dz)) continue;
      // The ramp leaves the deck's edge and comes down no steeper than GANGWAY_SLOPE: next to a high deck the shore
      // is near but the ramp runs on over it, and every column it crosses must be free.
      const wide = deckWidth(doors.has(`${x},${l},${z},${d}`));
      const free = (j) => !world.column(x + dx * j, z + dz * j) && !has(x + dx * j, l, z + dz * j) && !has(x + dx * j, l - 1, z + dz * j);
      for (let k = 1; k <= 5; k++) {
        const cx = x + dx * k, cz = z + dz * k;
        if (!free(k)) break;
        const g = world.ground(cx, cz);
        if (g && !g.wet) {
          const run = Math.max(CELL * k - 1, wide + Math.max(0, floorY(l) - g.max) / GANGWAY_SLOPE);
          let ok = true;
          for (let j = k + 1; j <= Math.ceil((run + 0.6) / CELL); j++) { const gj = world.ground(x + dx * j, z + dz * j); if (!free(j) || !gj) { ok = false; break; } }
          if (!ok) break;
          const h = hashKey(`${x},${l},${z},${d}`, seed, 53), door2 = doors.has(`${x},${l},${z},${d}`) ? 0 : 1;
          const score = [k, door2, h];
          if (!best || score[0] < best.score[0] || (score[0] === best.score[0] && (score[1] < best.score[1] || (score[1] === best.score[1] && score[2] < best.score[2])))) best = { cell: [x, l, z], dir: d, len: k, score, land: [cx, cz], run: Math.round(run * 100) / 100 };
          break;
        }
      }
    }
    if (best) gangway = { cell: best.cell, dir: best.dir, len: best.len, land: best.land, run: best.run };
  }

  // A face against a building of the other architecture is a closed wall: each closes its own side. It is closed
  // after the collapse, so that nothing else of the building changes when such a neighbour comes or goes.
  for (const fk of Object.keys(faces)) {
    const [x, l, z, d] = fk.split(','), X = +x, L = +l, Z = +z, [dx, dz] = DIRS[d].d;
    if (world.has(X + dx, L, Z + dz) && !has(X + dx, L, Z + dz) && faces[fk] !== 'door') { faces[fk] = 'plain'; if (layout) delete layout.gates[fk]; }
  }

  const dormerDir = {};
  for (const i of roofVars) if (roofs[key3(...vars[i].at)] === 'dormer') dormerDir[key3(...vars[i].at)] = vars[i].ctx.eaveDir;
  return {
    key: group[0],
    cells: group,
    columns: [...cols.values()].map((c) => ({ ...c, base: world.base(c.gx, c.gz), ground: world.ground(c.gx, c.gz) })),
    support: Object.fromEntries(support),
    door,
    faces,
    open: [...open].sort(cmpKey),
    round: [...round].sort(cmpKey),
    under,
    corners: [...corners.values()].map(({ key, px, pz, qx, qz, levels, kind }) => ({ key, px, pz, qx, qz, levels, kind })),
    wings: wings.map(({ var: _v, index: _i, ...w }) => w),
    roofs,
    dormerDir,
    stairs,
    furniture,
    // A roof no stair could reach (rare: stairs below leave no room) is not one to stand on.
    roofWalk: roofs2.list.flatMap((r) => r.cells).filter((k) => !lostRoofCells.has(k)).sort(cmpKey),
    rooms: rooms.list.map((r) => ({ id: r.id, level: r.level, cells: r.cells.sort(cmpKey) })),
    gangway,
    stats: { ...stats, unreached, roofsUnreached: P.lostRoofs.length, hurried: salts < 16 && P.lost > 0 },
    // A town house: what it is for, its wide openings, its dressing and the anchors for the world.
    ...(layout ? { lot: layout.lot, gates: layout.gates, town: { lot: layout.lot, use: layout.use, front: layout.front, beside: layout.beside, items: layout.items, blocks: layout.blocks, places: layout.places } } : {}),
  };
}

// ---- roof wings -----------------------------------------------------------------------------------------------

function regions2(set2) {
  const seen = new Set(), out = [];
  for (const k of [...set2].sort()) {
    if (seen.has(k)) continue;
    const reg = [], st = [k];
    seen.add(k);
    while (st.length) {
      const c = st.pop(); reg.push(c);
      const [x, z] = c.split(',').map(Number);
      for (const n of [key2(x + 1, z), key2(x - 1, z), key2(x, z + 1), key2(x, z - 1)]) if (set2.has(n) && !seen.has(n)) { seen.add(n); st.push(n); }
    }
    out.push(new Set(reg));
  }
  return out;
}

/**
 * Covers a region of top cells with roof wings: rectangles at most WING_MAX cells wide, each as long as the region
 * lets it run (so an L becomes two crossing gables, a courtyard four). Greedy: the rectangle covering the most
 * cells not yet covered, then the larger, then the lower hash.
 */
function decompose(region, seed, level) {
  const pts = [...region].map((k) => k.split(',').map(Number));
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of pts) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  const W = x1 - x0 + 1, H = z1 - z0 + 1;
  const inside = new Uint8Array(W * H);
  for (const [x, z] of pts) inside[(z - z0) * W + (x - x0)] = 1;
  const pre = new Int32Array((W + 1) * (H + 1));
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) pre[(z + 1) * (W + 1) + x + 1] = inside[z * W + x] + pre[z * (W + 1) + x + 1] + pre[(z + 1) * (W + 1) + x] - pre[z * (W + 1) + x];
  const sum = (p, a, b, c, d) => p[d * (W + 1) + c] - p[b * (W + 1) + c] - p[d * (W + 1) + a] + p[b * (W + 1) + a];
  const full = (a, b, c, d) => a >= 0 && b >= 0 && c <= W && d <= H && sum(pre, a, b, c, d) === (c - a) * (d - b);
  const fits = (a, b, c, d) => Math.min(c - a, d - b) <= WING_MAX;
  const ok = (a, b, c, d) => full(a, b, c, d) && fits(a, b, c, d);
  const rects = [];
  for (let a = 0; a < W; a++) for (let b = 0; b < H; b++) for (let c = a + 1; c <= W; c++) {
    if (!inside[b * W + c - 1]) break;
    for (let d = b + 1; d <= H; d++) {
      if (!ok(a, b, c, d)) break;
      if (ok(a - 1, b, c, d) || ok(a, b - 1, c, d) || ok(a, b, c + 1, d) || ok(a, b, c, d + 1)) continue;
      rects.push([a, b, c, d]);
    }
  }
  const covered = new Uint8Array(W * H), out = [];
  for (let left = pts.length; left > 0;) {
    let best = null, bn = -1, ba = 0, bh = 0;
    for (const r of rects) {
      let n = 0;
      for (let z = r[1]; z < r[3]; z++) for (let x = r[0]; x < r[2]; x++) if (!covered[z * W + x]) n++;
      if (!n) continue;
      const area = (r[2] - r[0]) * (r[3] - r[1]), h = hashKey(`${r[0] + x0},${r[1] + z0},${r[2] + x0},${r[3] + z0},${level}`, seed, 3);
      if (n > bn || (n === bn && (area > ba || (area === ba && h < bh)))) { best = r; bn = n; ba = area; bh = h; }
    }
    if (!best) break;
    for (let z = best[1]; z < best[3]; z++) for (let x = best[0]; x < best[2]; x++) if (!covered[z * W + x]) { covered[z * W + x] = 1; left--; }
    out.push({ x0: best[0] + x0, z0: best[1] + z0, x1: best[2] + x0, z1: best[3] + z0, hash: bh });
  }
  return out;
}

/** A wing: its ridge along the longer run; whether a side leans on a taller wall (a lean-to) or an end butts on one. */
function describeWing(w, l, has, region) {
  const wx = w.x1 - w.x0, wz = w.z1 - w.z0;
  const axis = wx > wz ? 'x' : wz > wx ? 'z' : (w.hash & 1 ? 'x' : 'z');
  const length = axis === 'x' ? wx : wz, width = axis === 'x' ? wz : wx;
  const taller = (x, z) => has(x, l, z) && !region.has(key2(x, z));   // a cell at this level that has another on it
  // Long sides: side 0 at the lower coordinate across the ridge, side 1 at the higher.
  const side = (s) => {
    let n = 0;
    for (let i = 0; i < length; i++) {
      const [x, z] = axis === 'x' ? [w.x0 + i, s ? w.z1 : w.z0 - 1] : [s ? w.x1 : w.x0 - 1, w.z0 + i];
      if (taller(x, z)) n++;
    }
    return n;
  };
  const end = (e) => {
    for (let i = 0; i < width; i++) {
      const [x, z] = axis === 'x' ? [e ? w.x1 : w.x0 - 1, w.z0 + i] : [w.x0 + i, e ? w.z1 : w.z0 - 1];
      if (taller(x, z)) return true;
    }
    return false;
  };
  const s0 = side(0), s1 = side(1);
  const lean0 = s0 * 2 >= length, lean1 = s1 * 2 >= length;
  const shedSide = lean0 !== lean1 ? (lean0 ? 0 : 1) + 1 : 0;   // 0: none; 1: high on side 0; 2: high on side 1
  const flush = [end(0), end(1)];
  const leans = s0 > 0 || s1 > 0 || flush[0] || flush[1];
  return { key: `${w.x0},${w.z0},${w.x1},${w.z1},${l}`, x0: w.x0, z0: w.z0, x1: w.x1, z1: w.z1, level: l, axis, length, width, shedSide, flush, leans, kind: 'gable' };
}

// ---- the whole time -------------------------------------------------------------------------------------------

/**
 * solve(cells, { style, seed, ground }) → { style, seed, buildings: [...], cells: { key: { building, faces: { n|e|s|w:
 * module }, roof?, open? } } }. `ground(gx, gz)` → { min, max } | null (default: the island's columnGround).
 */
export function solve(cells, { style = 'past', seed = 0, ground = columnGround } = {}) {
  // Rooms that carry their architecture ({ key: 'v' | 's' }): a building is rooms of one architecture, and every
  // room of either is the world the others look out on. Plain keys: all of `style`.
  const styled = cells && !(cells instanceof Set) && !Array.isArray(cells) && Object.values(cells).some((v) => v === 'v' || v === 's');
  const set = toKeySet(cells);
  const world = makeWorld(set, ground);
  if (!styled) {
    const buildings = components(set).map((g) => Object.assign(solveBuilding(g, world, { style, seed }), { style }));
    return { style, seed: seedOf(seed), buildings, cells: cellTable(buildings) };
  }
  const buildings = [];
  for (const [code, st] of [['v', 'past'], ['s', 'future']]) {
    const sub = new Set([...set].filter((k) => (cells instanceof Map ? cells.get(k) : cells[k]) === code));
    for (const g of components(sub)) buildings.push(Object.assign(solveBuilding(g, world, { style: st, seed }), { style: st }));
  }
  return { style: 'mixed', seed: seedOf(seed), buildings, cells: cellTable(buildings) };
}

/** The per-cell view of a list of solved buildings. */
export function cellTable(buildings) {
  const out = {};
  buildings.forEach((b, bi) => {
    for (const k of b.cells) out[k] = { building: bi, faces: {} };
    for (const [fk, m] of Object.entries(b.faces)) { const i = fk.lastIndexOf(','); out[fk.slice(0, i)].faces[fk.slice(i + 1)] = m; }
    for (const [k, m] of Object.entries(b.roofs)) out[k].roof = m;
    for (const k of b.open) out[k].open = true;
    for (const k of b.round) out[k].round = true;
    for (const [k, u] of Object.entries(b.under)) out[k].under = u.kind;
    for (const [k, s] of Object.entries(b.support)) out[k].support = s;
  });
  return out;
}
