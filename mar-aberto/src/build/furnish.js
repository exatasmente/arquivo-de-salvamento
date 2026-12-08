// Furnishing the rooms, by the same collapse as the façades: one variable per room cell, its modules the pieces
// of the time (plan.js PIECES), allowed by what the cell is (its storey, its room's size, a door, a window, a
// stair, a chimney above, the sea), with rules between neighbours (one table, one bed a room; one hearth a
// building) and a side of the cell each wall piece stands against. Pure and whole-number.
import { DIRS, DIR_NAMES } from './rules.js';
import { hashKey } from './hash.js';
import { stairCells, PIECES, footprint, pieceShape, overlaps, CELL } from './plan.js';

const K = (x, l, z) => `${x},${l},${z}`;
const any = () => true;

/** What each piece needs of its cell, how much it is wanted, and which walls it prefers. */
export const FURNITURE = {
  past: {
    modules: ['none', 'rug', 'table', 'hearth', 'bench', 'bed', 'shelves', 'chest', 'rack', 'nets'],
    weight: { none: 2, rug: 1, table: 6, hearth: 8, bench: 4, bed: 8, shelves: 3, chest: 2, rack: 6, nets: 6 },
    where: {
      none: any,
      rug: (c) => !c.busy,
      table: (c) => c.open2d && !c.busy && !c.door && c.size >= 2,
      hearth: (c) => !c.busy && !c.door && c.plain.length > 0 && (c.chimney || c.storey === 0) && !c.round,
      bench: (c) => !c.busy && !c.door && c.window.length > 0,
      bed: (c) => !c.busy && !c.door && c.walls.length > 0 && ((c.upper && c.deadEnd) || (c.hut && c.size <= 2)),
      shelves: (c) => !c.busy && !c.door && c.plain.length > 0,
      chest: (c) => !c.busy && !c.door && c.walls.length > 0,
      rack: (c) => c.door && c.doorRoom && !c.round,
      nets: (c) => c.hut && !c.busy && c.walls.length > 0,
    },
    prefer: { hearth: 'plain', bench: 'window', bed: 'plain', shelves: 'plain', chest: 'walls', nets: 'walls' },
    oncePerBuilding: ['hearth'],
    oncePerRoom: ['table', 'bed', 'rack'],
  },
  future: {
    modules: ['none', 'rug', 'table', 'sofa', 'plants', 'desk', 'bed', 'shelves', 'lamp', 'planter'],
    weight: { none: 2, rug: 1, table: 6, sofa: 8, plants: 5, desk: 4, bed: 8, shelves: 3, lamp: 2, planter: 2 },
    where: {
      none: any,
      rug: (c) => !c.busy,
      table: (c) => c.open2d && !c.busy && !c.door && c.size >= 2,
      sofa: (c) => !c.busy && !c.door && c.window.length > 0,
      plants: (c) => !c.busy && !c.door && c.plain.length > 0,
      desk: (c) => !c.busy && c.walls.length > 0 && !c.door,
      bed: (c) => !c.busy && !c.door && c.walls.length > 0 && ((c.upper && c.deadEnd) || (c.hut && c.size <= 2)),
      shelves: (c) => !c.busy && !c.door && c.plain.length > 0,
      lamp: (c) => !c.busy && !c.door && c.walls.length > 0,
      planter: (c) => !c.busy && !c.door && c.walls.length > 0,
    },
    prefer: { sofa: 'window', plants: 'plain', desk: 'window', bed: 'plain', shelves: 'plain', lamp: 'walls', planter: 'walls' },
    oncePerBuilding: [],
    oncePerRoom: ['table', 'bed', 'sofa'],
  },
};

const WINDOWS = { past: ['window', 'flowers', 'small'], future: ['band', 'glass', 'fins', 'porthole'] };
const PLAIN = ['plain', 'nets'];
const NOT_A_WALL = ['door', 'balcony', 'stair', 'gate'];

/**
 * The pieces of a building: [{ kind, cell: [x, l, z], side? }]. `collapse` is the solver's own. `table`: another
 * furnishing (a town house's use, town.js), in FURNITURE's shape; `door`: the door's face when it is a wide gate.
 */
export function furnish({ style, seed, cells, has, closed, round, rooms, stairs, faces, roofs, support, baseOf, collapse, table: own = null, door: doorKey = null }) {
  const R = own ?? FURNITURE[style];
  const isDoor = (fk, m) => m === 'door' || (m === 'gate' && fk === doorKey);
  // The cells a stair keeps clear: where it stands, the floor it pierces, where one steps off it, and its foot.
  const busy = new Set(), holes = new Map();
  for (const st of stairs) {
    if (st.kind === 'lift') {
      // The shaft, and the floor before each opening where one waits.
      for (const [x, l, z] of stairCells(st)) { busy.add(K(x, l, z)); const [dx, dz] = DIRS[st.opens[l]].d; busy.add(K(x + dx, l, z + dz)); }
      continue;
    }
    const cs = stairCells(st);
    for (const [x, l, z] of cs) {
      busy.add(K(x, l, z));
      // The floor above a ladder or a flight keeps its walls clear of the hole (a spiral takes the whole cell).
      if (st.kind === 'spiral' || st.roof) busy.add(K(x, l + 1, z));
      else holes.set(K(x, l + 1, z), footprint(st, style).rect);
    }
    if (st.dir) {
      const [dx, dz] = DIRS[st.dir].d, [x, l, z] = st.cell, span = st.long ? 2 : 1;
      busy.add(K(x - dx, l, z - dz));
      if (st.kind === 'flight') busy.add(K(x + dx * span, st.roof ? l : l + 1, z + dz * span));
    }
  }
  // A town house (own table) is small and has a use to show: a cell a ladder or a flight stands in keeps only the
  // stair's strip and the way to it clear (a piece may stand against another wall of it).
  const stairStrip = new Map();
  if (own) for (const st of stairs) if (st.kind === 'ladder' || st.kind === 'flight') {
    const r = footprint(st, style).rect, g = [r[0] - 0.55, r[1] - 0.55, r[2] + 0.55, r[3] + 0.55];
    for (const [x, l, z] of stairCells(st)) stairStrip.set(K(x, l, z), g);
  }
  if (own) {
    // Before a lift's opening, the floor where one waits (a metre out from the shaft); the rest of the cell is free.
    const inStair = new Set(stairs.flatMap((st) => stairCells(st).map((c) => K(...c))));
    for (const st of stairs) if (st.kind === 'lift') for (const [x, l, z] of stairCells(st)) {
      const d = st.opens?.[l];
      if (!d) continue;
      const [dx, dz] = DIRS[d].d, k = K(x + dx, l, z + dz);
      if (inStair.has(k) || stairStrip.has(k)) continue;
      const x0 = (x + dx) * CELL, z0 = (z + dz) * CELL, x1 = x0 + CELL, z1 = z0 + CELL;
      stairStrip.set(k, dx > 0 ? [x0, z0, x0 + 0.95, z1] : dx < 0 ? [x1 - 0.95, z0, x1, z1] : dz > 0 ? [x0, z0, x1, z0 + 0.95] : [x0, z1 - 0.95, x1, z1]);
    }
  }
  // Chimneys stand on the top of a column: the hearth goes under one.
  const chimneyCol = new Set(Object.entries(roofs).filter(([, m]) => m === 'chimney').map(([k]) => { const [x, , z] = k.split(','); return `${x},${z}`; }));
  const roomOf = new Map(), roomSize = new Map();
  for (const r of rooms) for (const k of r.cells) { roomOf.set(k, r.id); roomSize.set(r.id, r.cells.length); }
  const doorRooms = new Set();
  for (const [fk, m] of Object.entries(faces)) if (isDoor(fk, m)) doorRooms.add(roomOf.get(fk.split(',').slice(0, 3).join(',')));

  const vars = [], edges = [], index = new Map();
  for (const r of rooms) for (const k of r.cells) {
    const [x, l, z] = k.split(',').map(Number);
    const sides = { walls: [], plain: [], window: [] };
    let door = false;
    for (const d of DIR_NAMES) {
      const m = faces[`${k},${d}`];
      if (m === undefined) continue;
      if (isDoor(`${k},${d}`, m)) { door = true; continue; }
      if (NOT_A_WALL.includes(m)) continue;
      sides.walls.push(d);
      if (PLAIN.includes(m)) sides.plain.push(d);
      if (WINDOWS[style].includes(m)) sides.window.push(d);
    }
    // The walls facing a door across the cell: where a town house's pieces stand in a small room by its door.
    const OPP = { n: 's', s: 'n', e: 'w', w: 'e' };
    const back = own && door ? sides.walls.filter((d) => isDoor(`${k},${OPP[d]}`, faces[`${k},${OPP[d]}`])) : [];
    const nb = DIR_NAMES.filter((d) => roomOf.get(K(x + DIRS[d].d[0], l, z + DIRS[d].d[1])) === r.id);
    const c = {
      ...sides, back, door, doorRoom: doorRooms.has(r.id),
      busy: (busy.has(k) && !(stairStrip.has(k) && !holes.has(k))) || (holes.has(k) && !sides.walls.length),
      hole: holes.get(k) ?? stairStrip.get(k),
      round: round.has(k),
      size: r.cells.length,
      storey: l - baseOf(x, z),
      upper: l > baseOf(x, z),
      hut: support[k] === 'stilts',
      chimney: chimneyCol.has(`${x},${z}`),
      deadEnd: nb.length <= 1,
      open2d: nb.some((d) => DIRS[d].d[0]) && nb.some((d) => DIRS[d].d[1]),
    };
    // Beside a hole in the floor, only what fits on a wall clear of it (and nothing in the middle).
    const fits = (m) => {
      const P = PIECES[style][m];
      if (!P || !c.hole) return true;
      // A round tower with a ladder through its middle is too small for anything beside it.
      if (c.round) return false;
      if (P.at !== 'wall') return false;
      return c.walls.some((d) => !overlaps(pieceShape({ kind: m, cell: [x, l, z], side: d, inset: c.round ? 0.14 : 0 }, style).rect, c.hole));
    };
    let dom = 0;
    R.modules.forEach((m, i) => { if (R.where[m](c) && fits(m)) dom |= 1 << i; });
    index.set(k, vars.length);
    vars.push({ key: `u:${k}`, at: [x, l, z], c, room: r.id, weight: R.modules.map((m) => R.weight[m]), dom: dom | 1 });
    edges.push([]);
  }
  // Rules between cells: one of a kind a room (and a building), never the same piece twice side by side.
  const n = R.modules.length;
  const table = (bad) => { const t = new Int32Array(n); for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (!bad(R.modules[a], R.modules[b])) t[a] |= 1 << b; return t; };
  const twice = table((p, q) => p === q && p !== 'none' && p !== 'rug');
  const onceRoom = table((p, q) => p === q && R.oncePerRoom.includes(p));
  const onceBuilding = table((p, q) => p === q && R.oncePerBuilding.includes(p));
  const link = (a, b, t) => { edges[a].push([b, t]); edges[b].push([a, t]); };
  for (let i = 0; i < vars.length; i++) {
    const [x, l, z] = vars[i].at;
    for (const [dx, dz] of [[1, 0], [0, 1]]) { const j = index.get(K(x + dx, l, z + dz)); if (j !== undefined && vars[j].room === vars[i].room) link(i, j, twice); }
    for (let j = i + 1; j < vars.length; j++) {
      if (vars[j].room === vars[i].room) link(i, j, onceRoom);
      if (R.oncePerBuilding.length) link(i, j, onceBuilding);
    }
  }
  const res = collapse(vars, edges, hashKey('furniture', seed, 61));
  const pieces = [];
  vars.forEach((v, i) => {
    const kind = R.modules[res.values[i]];
    if (kind === 'none') return;
    const P = PIECES[style][kind];
    const piece = { kind, cell: v.at };
    if (v.c.hole && P.at !== 'wall') return;
    if (P.at === 'wall') {
      // On a wall it prefers, clear of a hole in the floor.
      const clear = (d) => !v.c.hole || !overlaps(pieceShape({ kind, cell: v.at, side: d, inset: v.c.round ? 0.14 : 0 }, style).rect, v.c.hole);
      const pref = (v.c.back?.length ? v.c.back : v.c[R.prefer[kind] ?? 'walls']).filter(clear);
      const list = pref.length ? pref : v.c.walls.filter(clear);
      if (!list.length) return;
      piece.side = list[hashKey(v.key, seed, 63) % list.length];
      if (v.c.round) piece.inset = 0.14;
    } else if (P.at === 'door') {
      const d = DIR_NAMES.find((dd) => isDoor(`${v.key.slice(2)},${dd}`, faces[`${v.key.slice(2)},${dd}`]));
      if (!d) return;
      piece.side = d;
    }
    pieces.push(piece);
  });
  return pieces;
}
