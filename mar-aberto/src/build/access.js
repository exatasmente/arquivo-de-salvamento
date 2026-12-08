// How one gets into a building and through it: its rooms (the cells of one storey joined side by side), the
// stairs that join them storey to storey and up onto a flat roof, and which rooms need a door of their own.
// Pure and whole-number, like the rest of the solver.
import { hashKey } from './hash.js';
import { DIRS, DIR_NAMES } from './rules.js';
import { spiralTurn, footprint, overlaps, stairCells, liftCells } from './plan.js';

const K = (x, l, z) => `${x},${l},${z}`;

/** The rooms: closed cells joined side by side at one storey. → { of: Map key → id, list: [{ id, level, cells }] } */
export function roomsOf(cells, closed) {
  const of = new Map(), list = [];
  for (const [x, l, z] of cells) {
    const k = K(x, l, z);
    if (!closed(x, l, z) || of.has(k)) continue;
    const id = `r${list.length}`, room = { id, level: l, cells: [] };
    const st = [[x, l, z]];
    of.set(k, id);
    while (st.length) {
      const c = st.pop();
      room.cells.push(K(...c));
      for (const d of DIR_NAMES) {
        const n = [c[0] + DIRS[d].d[0], l, c[2] + DIRS[d].d[1]], nk = K(...n);
        if (closed(...n) && !of.has(nk)) { of.set(nk, id); st.push(n); }
      }
    }
    list.push(room);
  }
  return { of, list };
}

/**
 * The flat roofs one may stand on: regions of top cells at one level. `walkable(x, l, z)` says which top cells.
 * → { of: Map key → id, list }
 */
export function roofsOf(cells, has, walkable) {
  const of = new Map(), list = [];
  for (const [x, l, z] of cells) {
    const k = K(x, l, z);
    if (has(x, l + 1, z) || !walkable(x, l, z) || of.has(k)) continue;
    const id = `R${l}:${list.length}`, roof = { id, level: l, cells: [] };
    const st = [[x, l, z]];
    of.set(k, id);
    while (st.length) {
      const c = st.pop();
      roof.cells.push(K(...c));
      for (const d of DIR_NAMES) {
        const n = [c[0] + DIRS[d].d[0], l, c[2] + DIRS[d].d[1]], nk = K(...n);
        if (has(...n) && !has(n[0], l + 1, n[2]) && walkable(...n) && !of.has(nk)) { of.set(nk, id); st.push(n); }
      }
    }
    list.push(roof);
  }
  return { of, list };
}

/**
 * Chooses stairs until every node it can reach is reached. Two kinds:
 *   flight: a straight flight filling one strip of cell c (storey l), climbing along `dir` and arriving on the
 *           next storey (or the roof) in the cell beyond, c + dir; it runs against side `side`.
 *   spiral: a stair turning round a post inside c, arriving above c itself (a tower one cell wide).
 * Each step takes, among the stairs joining a reached node to one not reached, the flight before the spiral, the
 * one not standing over another stair's column, then the lowest hash. `taken` keeps what is already used.
 */
export function chooseStairs({ cells, has, closed, round, roomOf, roofOf, reached, seed, doorDirs, taken, walls, doorQ = new Map(), loose = false, gap = 0.25, cache = null, roofs = true }) {
  const stairs = [];
  const node = (x, l, z) => roomOf.get(K(x, l, z));
  const roofNode = (x, l, z) => roofOf.get(K(x, l, z));
  // The candidates depend only on the building: made once per plan (`cache`), then only filtered.
  const cands = cache?.cands ?? [];
  const fresh = !cache?.cands;
  if (cache) cache.cands = cands;
  if (fresh) {
  for (const [x, l, z] of cells) {
    if (!closed(x, l, z)) continue;
    const a = node(x, l, z);
    const k = K(x, l, z);
    // Flights: to the storey above (arriving in the cell beyond, up one), or onto a flat roof beside (arriving on
    // the roof of the cell beyond, at this storey).
    const isRound = round.has(k);
    {
      for (const d of DIR_NAMES) for (const side of DIR_NAMES) {
        const [dx, dz] = DIRS[d].d;
        if (DIRS[side].d[0] * dx + DIRS[side].d[1] * dz !== 0) continue;
        // Against a wall if it can (a stair in the open middle of a room is the second choice).
        const off = walls(x, l, z, side) ? 0 : 1;
        const h = hashKey(`${k},${d},${side}`, seed, 43);
        if (!isRound && has(x, l + 1, z) && closed(x, l + 1, z) && !round.has(K(x, l + 1, z))) {
          const arr = [x + dx, l + 1, z + dz], up = node(x, l + 1, z);
          if (closed(...arr) && node(...arr) === up) cands.push({ kind: 'flight', cell: [x, l, z], key: k, dir: d, side, from: a, to: up, arrive: K(...arr), roof: false, off, h });
          // A long flight over two cells of the room, gentle, arriving two cells on.
          const c2 = [x + dx, l, z + dz], arr2 = [x + 2 * dx, l + 1, z + 2 * dz];
          // It runs along an outside wall, below and above, so its long hole never cuts a room in two.
          const along = walls(x, l, z, side) && walls(...c2, side) && walls(x, l + 1, z, side) && walls(c2[0], l + 1, c2[2], side);
          if (along && closed(...c2) && node(...c2) === a && !round.has(K(...c2)) && closed(...arr) && node(...arr) === up && !round.has(K(...arr)) && closed(...arr2) && node(...arr2) === up)
            cands.push({ kind: 'flight', long: true, cell: [x, l, z], key: k, dir: d, side, from: a, to: up, arrive: K(...arr2), roof: false, off, h: hashKey(`${k},${d},${side},long`, seed, 44) });
        }
        // A ladder: up into the cell above (or onto this cell's own roof), standing beside the wall.
        const lUp = has(x, l + 1, z) ? (closed(x, l + 1, z) ? node(x, l + 1, z) : null) : roofNode(x, l, z);
        if (lUp) cands.push({ kind: 'ladder', cell: [x, l, z], key: k, dir: d, side, from: a, to: lUp, roof: !has(x, l + 1, z), center: round.has(K(x, l + 1, z)), off, h: hashKey(`${k},${d},${side}`, seed, 45) });
        const rArr = [x + dx, l, z + dz], rid = roofNode(...rArr);
        if (!isRound && rid && !has(x, l + 1, z)) cands.push({ kind: 'flight', cell: [x, l, z], key: k, dir: d, side, from: a, to: rid, arrive: `roof:${K(...rArr)}`, roof: true, off, h });
      }
    }
    const up = has(x, l + 1, z) ? (closed(x, l + 1, z) ? node(x, l + 1, z) : null) : roofNode(x, l, z);
    // Spirals only in a round tower (alone at its storey): elsewhere a ladder takes less room.
    if (!up || !round.has(k)) continue;
    const toRoof = !has(x, l + 1, z);
    // One steps on facing the door or the rest of the room below, and off toward the rest of the room above.
    const opens = (d, lv, id, roofSide) => { const [dx, dz] = DIRS[d].d; return roofSide ? roofNode(x + dx, lv, z + dz) === id : closed(x + dx, lv, z + dz) && node(x + dx, lv, z + dz) === id; };
    const low = DIR_NAMES.filter((d) => opens(d, l, a, false));
    const high = toRoof ? DIR_NAMES.filter((d) => opens(d, l, up, true)) : DIR_NAMES.filter((d) => opens(d, l + 1, up, false));
    const pick = (list, salt) => (list.length ? QUARTER[list[hashKey(k, seed, salt) % list.length]] : undefined);
    const q = doorQ.get(k) ?? pick(low, 49);
    const qOut = pick(high, 51);
    // A spiral leaves only its entry quarter as floor: it must stand at the end of a room (one neighbour in it,
    // below and above), or alone, or the room is cut in two. A door's cell takes one only if it is the whole room.
    const leaf = low.length <= 1 && high.length <= 1 && (!doorDirs.has(k) || low.length === 0);
    cands.push({ kind: 'spiral', cell: [x, l, z], key: k, from: a, to: up, roof: toRoof, h: hashKey(k, seed, 47), q, qOut, leaf });
  }
  }
  // Lifts: a shaft up a whole column of the building (from its lowest room to its top, and onto a flat roof
  // there if one can step off onto it), opening at each storey toward the rest of that storey's room.
  if (fresh) for (const [x, l0, z] of cells) {
    if (!closed(x, l0, z) || closed(x, l0 - 1, z) || round.has(K(x, l0, z))) continue;
    let top = l0;
    while (closed(x, top + 1, z) && !round.has(K(x, top + 1, z))) top++;
    if (has(x, top + 1, z)) continue;   // the column goes on (an open storey above): not the whole column
    const opens = {}, nodes = [];
    let ok = true;
    // The shaft must not cut a room in two: the room's other cells stay joined without it.
    const cuts = (l) => {
      const id = node(x, l, z), rest = cells.filter(([cx, cl, cz]) => cl === l && node(cx, cl, cz) === id && !(cx === x && cz === z));
      if (rest.length < 2) return false;
      const keys = new Set(rest.map((c) => K(...c))), seen = new Set([K(...rest[0])]), st = [rest[0]];
      while (st.length) { const [cx, , cz] = st.pop(); for (const d of DIR_NAMES) { const nk = K(cx + DIRS[d].d[0], l, cz + DIRS[d].d[1]); if (keys.has(nk) && !seen.has(nk)) { seen.add(nk); st.push(nk.split(',').map(Number)); } } }
      return seen.size < keys.size;
    };
    for (let l = l0; l <= top && ok; l++) {
      if (cuts(l)) { ok = false; break; }
      const id = node(x, l, z);
      const dirs = DIR_NAMES.filter((d) => { const [dx, dz] = DIRS[d].d; return closed(x + dx, l, z + dz) && node(x + dx, l, z + dz) === id; });
      if (!dirs.length) { ok = false; break; }
      opens[l] = dirs[hashKey(`${x},${l},${z}`, seed, 71) % dirs.length];
      nodes.push(id);
    }
    if (!ok) continue;
    const rid = roofNode(x, top, z);
    let roof = false;
    if (rid) {
      const dirs = DIR_NAMES.filter((d) => roofNode(x + DIRS[d].d[0], top, z + DIRS[d].d[1]) === rid);
      if (dirs.length) { roof = true; opens[top + 1] = dirs[hashKey(`${x},${top + 1},${z}`, seed, 71) % dirs.length]; nodes.push(rid); }
    }
    const stops = top - l0 + 1 + (roof ? 1 : 0);
    if (stops < 3) continue;
    // Solar takes a lift from three stops; the village's hoist goes on its tallest houses (four).
    const rank = stops >= (taken.style === 'future' ? 3 : 4) ? -1 : 0.25;
    cands.push({ kind: 'lift', rank, cell: [x, l0, z], key: K(x, l0, z), top, roof, opens, nodes, from: nodes[0], to: nodes[nodes.length - 1], h: hashKey(`lift${x},${l0},${z}`, seed, 73) });
  }
  const cols = (c) => `${c.cell[0]},${c.cell[2]}`;
  // A spiral may not start where one arrives from a stair, nor end where one must step off a stair below.
  // What each cell's floor already gives to stairs: their own, the holes of stairs from below, landings.
  const used = (k) => taken.rects.get(k) ?? [];
  const STYLE = taken.style;
  const ok = (c) => {
    if (c.kind === 'lift') {
      for (const [x, l, z] of liftCells(c)) {
        const k = K(x, l, z);
        if (taken.cell.has(k) || taken.hole.has(k) || used(k).length || doorDirs.get(k)) return false;
      }
      // Where one waits for it, the floor is clear (and stays so: the zones are claimed with the lift).
      for (const [nk, zone] of liftZones(c)) if (used(nk).some((r) => overlaps(r.rect, zone))) return false;
      return true;
    }
    if (!c.st) { c.st = { kind: c.kind, cell: c.cell, dir: c.dir, side: c.side, roof: c.roof, center: c.center, long: c.long }; c.cellsHere = stairCells(c.st).map((p) => K(...p)); c.fp = footprint(c.st, STYLE); }
    const st = c.st, cellsHere = c.cellsHere;
    if (cellsHere.some((k) => taken.cell.has(k))) return false;
    const { rect } = c.fp;
    for (const ck of cellsHere) {
      const dd = doorDirs.get(ck);
      if (!dd) continue;
      // A door may open on the foot of a flight or on the side away from it, not into its high end or its side;
      // a ladder in the middle of a tower takes a door only at its foot.
      if (c.kind === 'flight' && (dd.has(c.dir) || dd.has(c.side) || (c.long && ck !== c.key && [...dd].length))) return false;
      if (c.kind === 'ladder' && (dd.has(c.side) || dd.has(c.dir) || (c.center && [...dd].some((d) => DIRS[d].d[0] * DIRS[c.dir].d[0] + DIRS[d].d[1] * DIRS[c.dir].d[1] === 0)))) return false;
    }
    // A spiral over a spiral (or a ladder over a ladder in the same place) shares its column; anything else must not overlap.
    const below = taken.hole.get(c.key);
    const same = (r) => r.from === below && below.kind === 'ladder' && c.kind === 'ladder' && below.dir === c.dir && below.side === c.side && !!below.center === !!c.center;
    // Two stairs in one floor keep a walker's width between them.
    const wide = [rect[0] - gap, rect[1] - gap, rect[2] + gap, rect[3] + gap];
    for (const ck of cellsHere) {
      const mine = used(ck).filter((r) => !(below && r.from === below && (c.kind === 'spiral' || same(r))));
      if (mine.some((r) => overlaps(r.rect, wide))) return false;
      const [x, l, z] = ck.split(',').map(Number);
      if (!c.roof && used(K(x, l + 1, z)).some((r) => overlaps(r.rect, wide))) return false;
    }
    if (c.kind === 'flight' && !c.roof) {
      if (used(c.arrive).some((r) => overlaps(r.rect, c.fp.landing))) return false;
    }
    return true;
  };
  const claim = (k, rect, from) => { if (!taken.rects.has(k)) taken.rects.set(k, []); taken.rects.get(k).push({ rect, from }); };
  for (;;) {
    let best = null, bestScore = null;
    for (const c of cands) {
      if (c.kind === 'lift') {
        const some = c.nodes.some((n) => reached.has(n)), all = c.nodes.every((n) => reached.has(n));
        if (!some || all || !ok(c)) continue;
      } else if (reached.has(c.from) === reached.has(c.to) || (!roofs && c.to[0] === 'R') || !ok(c)) continue;
      const stacked = taken.columns.has(cols(c)) ? 1 : 0;
      // A hole under a turret (a lone cell above the floor it pierces) leaves the turret's own stair no room.
      const [cx, cl, cz] = c.cell;
      const turret = !c.roof && c.kind !== 'spiral' && has(cx, cl + 2, cz) && !DIR_NAMES.some((d) => has(cx + DIRS[d].d[0], cl + 2, cz + DIRS[d].d[1])) && !(c.kind === 'ladder') ? 4 : 0;
      const score = c.kind === 'lift' ? [loose ? 0.4 : c.rank, 0, c.h] : loose ? [c.kind === 'spiral' ? 1 : c.long ? 0 : 0.5, turret, c.h] : [c.kind === 'flight' && !turret ? (c.long ? 0 : 0.5) : c.kind === 'ladder' ? 1 : 2, (c.kind === 'spiral' ? 0 : stacked) * 2 + (c.off ?? 0) + turret, c.h];
      if (!best || score[0] < bestScore[0] || (score[0] === bestScore[0] && (score[1] < bestScore[1] || (score[1] === bestScore[1] && score[2] < bestScore[2])))) { best = c; bestScore = score; }
    }
    if (!best) break;
    if (best.kind === 'lift') {
      const lift = { kind: 'lift', cell: best.cell, top: best.top, roof: best.roof, opens: best.opens, phase: best.h % 97 };
      for (const [x, l, z] of liftCells(lift)) {
        const k = K(x, l, z);
        taken.cell.add(k); taken.columns.add(`${x},${z}`);
        claim(k, [x * 2, z * 2, x * 2 + 2, z * 2 + 2], lift);
        if (l > best.cell[1]) taken.hole.set(k, lift);
      }
      for (const [nk, zone] of liftZones(best)) claim(nk, zone, lift);
      stairs.push(lift);
      for (const n of best.nodes) reached.add(n);
      continue;
    }
    const s = { kind: best.kind, cell: best.cell, roof: best.roof };
    if (best.kind === 'flight') { s.dir = best.dir; s.side = best.side; if (best.long) s.long = true; }
    else if (best.kind === 'ladder') { s.dir = best.dir; s.side = best.side; if (best.center) s.center = true; }
    else {
      // The spiral's free quarter (where one steps on and off) faces the quarter of the spiral below, or the door.
      const below = taken.hole.get(best.key);
      // Over a spiral, on from where it arrives; over a ladder, on from where one climbs off it.
      s.q = below ? (below.kind === 'spiral' ? below.qOut : QUARTER[below.dir]) : doorQ.get(best.key) ?? best.q ?? (best.h & 3);
      s.qOut = best.qOut ?? s.q;
      s.turn = spiralTurn(s.q, s.qOut);
    }
    const fp = footprint(s, STYLE);
    for (const [cx, cl, cz] of stairCells(s)) {
      const ck = K(cx, cl, cz), upKey = K(cx, cl + 1, cz);
      taken.cell.add(ck);
      taken.columns.add(`${cx},${cz}`);
      claim(ck, fp.rect, s);
      if (!best.roof) { taken.hole.set(upKey, s); claim(upKey, fp.rect, s); }
    }
    if (fp.landing) claim(best.arrive, fp.landing, s);
    stairs.push(s);
    reached.add(best.from); reached.add(best.to);
  }
  return stairs;
}

/** Where one waits before each opening of a lift: [cell key, rect] (the half of the neighbour cell by the shaft). */
function liftZones(c) {
  const out = [], [x, , z] = c.cell;
  for (const [lv, d] of Object.entries(c.opens)) {
    const L = +lv, [dx, dz] = DIRS[d].d, level = c.roof && L === c.top + 1 ? c.top : L;
    const cx = (x + dx + 0.5) * 2, cz = (z + dz + 0.5) * 2;
    const zone = [cx - 1 + (dx > 0 ? 0 : dx < 0 ? 1.1 : 0.4), cz - 1 + (dz > 0 ? 0 : dz < 0 ? 1.1 : 0.4), cx + 1 - (dx < 0 ? 0 : dx > 0 ? 1.1 : 0.4), cz + 1 - (dz < 0 ? 0 : dz > 0 ? 1.1 : 0.4)];
    out.push([K(x + dx, level, z + dz), zone]);
  }
  return out;
}

/** The quarter (0 e, 1 s, 2 w, 3 n) a spiral leaves free: toward the door if the cell has one. */
export const QUARTER = { e: 0, s: 1, w: 2, n: 3 };

/**
 * Checks a plan the way a walker would find it, cheaply: each storey's floor and each walkable roof as a grid of
 * 20 cm squares, a square open when it is clear of the walls by a walker's width and of the stairs' strips; the
 * squares joined side by side, each stair joining the squares at its foot to those at its head, the doors joining
 * the squares inside them to the outside. → the ids of the rooms and roofs not joined to the outside.
 */
export function unreachedByGrid({ cells, has, closed, round, rooms, roofs, stairs, doors, exposed, style, flight, spiral, WALL_T, ROUND_R, CELL, blocks = [], gates = null }) {
  const R = 0.25, N = Math.round(CELL / R), T = WALL_T[style], clear = T + 0.27;
  const openList = [];
  let mx = Infinity, mz = Infinity, Mx = -Infinity, Mz = -Infinity;
  for (const [x, , z] of cells) { mx = Math.min(mx, x); mz = Math.min(mz, z); Mx = Math.max(Mx, x); Mz = Math.max(Mz, z); }
  mx -= 1; mz -= 1; Mx += 1; Mz += 1;
  const W = (Mx - mx + 1) * N, H = (Mz - mz + 1) * N, WH = W * H;
  const layers = new Map();
  const layerIdx = (tag) => { if (!layers.has(tag)) layers.set(tag, layers.size); return layers.get(tag); };
  for (const [x, l, z] of cells) { layerIdx(`f${l}`); layerIdx(`r${l}`); }
  const P = layers.size * WH, OUT = P;
  const isOpen = new Uint8Array(P), parent = new Int32Array(P + 1 + stairs.length);
  for (let i = 0; i < parent.length; i++) parent[i] = i;
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };
  const idx = (layer, i, j) => layer * WH + (i - mx * N) + (j - mz * N) * W;
  const stairIn = new Map(), holeIn = new Map();
  const shapes = stairs.map((st) => (st.kind === 'lift' ? null : st.kind === 'spiral' ? spiral(st, style, round.has(K(...st.cell))) : flight(st, style)));
  const shaftCells = new Set();
  stairs.forEach((st, n) => {
    if (st.kind === 'lift') { for (const c of liftCells(st)) shaftCells.add(K(...c)); if (st.roof) shaftCells.add(`r:${K(st.cell[0], st.top, st.cell[2])}`); return; }
    for (const [x, l, z] of stairCells(st)) {
      const k = K(x, l, z);
      stairIn.set(`f:${k}`, n);
      if (st.roof) stairIn.set(`r:${k}`, n); else holeIn.set(`f:${K(x, l + 1, z)}`, n);
    }
  });
  const inStrip = (n, px, pz, lower) => {
    const st = stairs[n], s = shapes[n];
    if (st.kind === 'spiral') return lower ? !s.entry(px, pz) : !s.arrival(px, pz);
    const [t, w] = s.local(px, pz);
    const tFrom = lower && st.kind === 'flight' ? 0.5 : s.t0;
    return t >= tFrom - 0.05 && t <= s.t1 + 0.05 && w >= s.w0 - 0.07 && w <= s.w1 + 0.07;
  };
  const roofCells = new Set();
  for (const r of roofs.list) for (const k of r.cells) roofCells.add(k);
  // Furniture and roof planters: a walker keeps clear of them by its width.
  const blocked = (kind, l, px, pz) => {
    if (!blocks.length) return false;
    for (const b of blocks) {
      if (b.layer !== kind || b.level !== l) continue;
      if (b.circle) { if (Math.hypot(px - b.circle[0], pz - b.circle[1]) < b.circle[2] + 0.36) return true; }
      else if (px > b.rect[0] - 0.36 && px < b.rect[2] + 0.36 && pz > b.rect[1] - 0.36 && pz < b.rect[3] + 0.36) return true;
    }
    return false;
  };
  for (const [x, l, z] of cells) {
    const k = K(x, l, z);
    for (const kind of ['f', 'r']) {
      if (kind === 'f' ? !closed(x, l, z) || shaftCells.has(k) : !roofCells.has(k) || shaftCells.has(`r:${k}`)) continue;
      const L = layers.get(`${kind}${l}`), tag = `${kind}:${k}`;
      const here = stairIn.get(tag), below = kind === 'f' ? holeIn.get(tag) : undefined;
      const isRound = round.has(k) && kind === 'f';
      // The clear band of the cell: in from each wall by a walker's width.
      let lo0 = 0, hi0 = CELL, lo1 = 0, hi1 = CELL;
      if (!isRound) for (const d of DIR_NAMES) {
        const [dx, dz] = DIRS[d].d;
        const wall = kind === 'f' ? exposed(x, l, z, d) : !has(x + dx, l, z + dz) || has(x + dx, l + 1, z + dz);
        if (!wall) continue;
        if (dx > 0) hi0 = CELL - clear; else if (dx < 0) lo0 = clear; else if (dz > 0) hi1 = CELL - clear; else lo1 = clear;
      }
      for (let i = 0; i < N; i++) {
        const ox = (i + 0.5) * R;
        if (ox < lo0 || ox > hi0) continue;
        for (let j = 0; j < N; j++) {
          const oz = (j + 0.5) * R;
          if (oz < lo1 || oz > hi1) continue;
          const px = x * CELL + ox, pz = z * CELL + oz;
          if (isRound && Math.hypot(ox - 1, oz - 1) > ROUND_R - T - 0.28) continue;
          if (here !== undefined && inStrip(here, px, pz, true)) continue;
          if (below !== undefined && inStrip(below, px, pz, false)) continue;
          if (blocked(kind, l, px, pz)) continue;
          const a2 = idx(L, x * N + i, z * N + j);
          if (!isOpen[a2]) { isOpen[a2] = 1; openList.push(a2); }
        }
      }
    }
  }
  for (const a of openList) {
    const r = a % WH, i = r % W, j = (r - i) / W;
    if (i + 1 < W && isOpen[a + 1]) union(a, a + 1);
    if (j + 1 < H && isOpen[a + W]) union(a, a + W);
  }
  const joinZone = (tag, test, x0, z0, x1, z1, to) => {
    const L = layers.get(tag);
    if (L === undefined) return;
    for (let i = Math.max(mx * N, Math.floor(x0 / R)); i <= Math.min((Mx + 1) * N - 1, Math.floor(x1 / R)); i++) for (let j = Math.max(mz * N, Math.floor(z0 / R)); j <= Math.min((Mz + 1) * N - 1, Math.floor(z1 / R)); j++) {
      const a = idx(L, i, j);
      if (isOpen[a] && test((i + 0.5) * R, (j + 0.5) * R)) union(a, to);
    }
  };
  // Doors: the doorway (open through the wall's clear band) and the squares just inside it.
  for (const fk of doors) {
    const [x, l, z, d] = fk.split(','), X = +x, Lv = +l, Z = +z, [dx, dz] = DIRS[d].d, [ux, uz] = DIRS[d].u;
    const L = layers.get(`f${Lv}`);
    if (L === undefined) continue;
    const here = stairIn.get(`f:${K(X, Lv, Z)}`);
    const ox = (X + 0.5) * CELL + dx * CELL / 2 - ux * CELL / 2, oz = (Z + 0.5) * CELL + dz * CELL / 2 - uz * CELL / 2;
    for (let i = Math.floor((X * CELL) / R); i < Math.floor(((X + 1) * CELL) / R); i++) for (let j = Math.floor((Z * CELL) / R); j < Math.floor(((Z + 1) * CELL) / R); j++) {
      const px = (i + 0.5) * R, pz = (j + 0.5) * R;
      const a = (px - ox) * ux + (pz - oz) * uz, c = -((px - ox) * dx + (pz - oz) * dz);
      // A town house's wide opening (gates: face → [a0, a1]) lets one in anywhere along it.
      const g = gates?.[fk];
      if ((g ? a < g[0] + 0.25 || a > g[1] - 0.25 : a < 0.75 || a > 1.25) || c > clear + 0.45) continue;
      if (here !== undefined && stairs[here].kind !== 'spiral' && inStrip(here, px, pz, true)) { const [t] = shapes[here].local(px, pz); if (t > shapes[here].t0 + 0.3) continue; }
      if (blocked('f', Lv, px, pz)) continue;
      const k2 = idx(L, i, j);
      isOpen[k2] = 1;
      union(k2, OUT);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n2 = idx(L, i + di, j + dj); if (n2 >= L * WH && n2 < (L + 1) * WH && isOpen[n2]) union(k2, n2); }
    }
  }
  stairs.forEach((st, n) => {
    if (st.kind === 'lift') {
      // Every opening's waiting place joins the platform (it comes to each storey in turn).
      const node = P + 1 + n, [x, , z] = st.cell;
      for (const [lv, d] of Object.entries(st.opens)) {
        const L = +lv, [dx, dz] = DIRS[d].d, roofStop = st.roof && L === st.top + 1;
        const cx = (x + 0.5 + dx) * CELL, cz = (z + 0.5 + dz) * CELL;
        joinZone(roofStop ? `r${st.top}` : `f${L}`, () => true, cx - 0.6, cz - 0.6, cx + 0.6, cz + 0.6, node);
      }
      return;
    }
    const [x, l, z] = st.cell, s = shapes[n], x0 = x * CELL - 1, z0 = z * CELL - 1, x1 = (x + 1) * CELL + 1, z1 = (z + 1) * CELL + 1;
    const head = st.roof ? `r${l}` : `f${l + 1}`, node = P + 1 + n;
    const mine = (px, pz) => Math.floor(px / CELL) === x && Math.floor(pz / CELL) === z;
    if (st.kind === 'spiral') {
      joinZone(`f${l}`, (px, pz) => mine(px, pz) && s.entry(px, pz), x0, z0, x1, z1, node);
      joinZone(head, (px, pz) => mine(px, pz) && s.arrival(px, pz), x0, z0, x1, z1, node);
      return;
    }
    const at = (lo, hi, wlo, whi) => (px, pz) => { const [t, w] = s.local(px, pz); return t >= lo && t <= hi && w >= wlo && w <= whi; };
    if (st.kind === 'flight') {
      joinZone(`f${l}`, at(-0.4, 0.85, s.w0 - 0.1, s.w1 + 0.45), x0, z0, x1, z1, node);
      joinZone(head, at(s.t1 - 0.05, s.t1 + 0.45, s.w0 - 0.1, s.w1 + 0.1), x0 - 5, z0 - 5, x1 + 5, z1 + 5, node);
    } else {
      joinZone(`f${l}`, at(s.t0 - 0.45, s.t0 + 0.45, s.w0 - 0.1, s.w1 + 0.45), x0, z0, x1, z1, node);
      joinZone(head, at(s.t1 - 0.6, s.t1 + 0.45, s.w0 - 0.1, s.w1 + 0.45), x0, z0, x1, z1, node);
    }
  });
  const out = find(OUT), lost = [];
  const reachedCell = (tag, k) => {
    const L = layers.get(tag);
    if (L === undefined) return false;
    const [x, , z] = k.split(',').map(Number);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = idx(L, x * N + i, z * N + j); if (isOpen[a] && find(a) === out) return true; }
    return false;
  };
  for (const r of rooms.list) if (!r.cells.some((k) => reachedCell(`f${r.level}`, k))) lost.push(r.id);
  for (const r of roofs.list) if (!r.cells.some((k) => reachedCell(`r${r.level}`, k))) lost.push(r.id);
  return lost;
}
