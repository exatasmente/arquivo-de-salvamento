// A town's houses: the same volume and the same solver as what the two build, with what each house is for (`use`)
// as context. The use shifts the collapse's weights and takes some modules out of a face's choices (a warehouse
// has few windows, a chapel no balcony), chooses the roof (a tower and a lighthouse end in a gallery one climbs
// to), opens the front where the trade spills out (gates: a warehouse's cargo door, a market's open front, a
// shipyard shed's face), furnishes the inside by the use, and lays out what stands at the front and on the roof
// (a sign, lamps, benches, stalls under an awning, a smith's lean-to with its anvil, a bell gable, a hoist beam,
// a flag, a clock, a lantern room). The form stays the collapse's; only the weights and the dressing change.
//
// Pure and whole-number where it decides (hashes of keys and the seed), like the solver. A lot is
//   { id, use, front: [dx, dz], beside: 'square' | 'quay' | 'street', style? }
// and a building solved with one carries `town`: { lot, use, front, beside, items, blocks, places }.
//   items  what is drawn outside, each in a frame ({ o, u, n }: a along u, b up, c out along n), see drawTown
//   blocks [{ rect: [x0, z0, x1, z1], y0, y1 }] in world metres: what a walker goes round (nav)
//   places { lot, use, front, door, sign, chimney, lantern, stalls, flag } in world metres: anchors for the world
import { DIRS, DIR_NAMES } from './rules.js';
import { FURNITURE } from './furnish.js';
import { faceFrame, CELL, LEVEL, floorY, PIECES } from './plan.js';
import { wingShape } from './past.js';
import { hashKey, unit } from './hash.js';

export const TOWN_USES = ['house', 'warehouse', 'tavern', 'market', 'smithy', 'chapel', 'office', 'shed', 'tower', 'hall', 'lighthouse'];
const DIR_OF = { '0,-1': 'n', '1,0': 'e', '0,1': 's', '-1,0': 'w' };
export const frontDir = (front) => DIR_OF[`${Math.sign(front?.[0] ?? 0)},${Math.sign(front?.[1] ?? 0)}`] ?? null;

/**
 * What each use changes in the collapse, per architecture:
 *   ban     face modules it never takes (the plain one always stays)
 *   weight  face weights over the time's own
 *   wing    the past's roof wing kinds it allows, in order of preference (the first that the wing allows)
 *   roofBan the top modules it never takes
 *   gate    which ground faces of the front open wide: 'door' (the door's face), 'front' (every one), or none
 */
export const USE_RULES = {
  house: { past: {}, future: {} },
  warehouse: {
    past: { ban: ['flowers', 'balcony', 'stair', 'nets'], weight: { plain: 9, small: 5, window: 2 }, wing: ['gable'], roofBan: ['dormer', 'chimney'] },
    future: { ban: ['glass', 'fins', 'balcony'], weight: { plain: 8, porthole: 3, band: 1 }, roofBan: ['tree', 'garden', 'dome', 'spinner', 'skylight'] },
    gate: 'door',
  },
  tavern: {
    past: { ban: ['stair', 'nets'], weight: { window: 9, flowers: 5, small: 3 }, wing: ['gable', 'hip'], roofBan: ['chimney'] },
    future: { ban: [], weight: { band: 5, glass: 4, fins: 1 }, roofBan: ['dome', 'spinner', 'panels'] },
    gate: 'door',
  },
  market: {
    past: { ban: ['stair', 'nets', 'balcony'], weight: { window: 8, flowers: 3 }, wing: ['gable', 'hip'], roofBan: ['dormer'] },
    future: { ban: ['balcony'], weight: { glass: 6, band: 3 }, roofBan: ['dome', 'spinner', 'tree'] },
    gate: 'front',
  },
  smithy: {
    past: { ban: ['flowers', 'balcony', 'stair', 'nets'], weight: { small: 6, plain: 6, window: 2 }, wing: ['gable', 'shed'], roofBan: ['chimney', 'dormer'] },
    future: { ban: ['glass', 'fins', 'balcony'], weight: { porthole: 3, plain: 7 }, roofBan: ['tree', 'garden', 'dome', 'spinner'] },
  },
  chapel: {
    past: { ban: ['flowers', 'balcony', 'stair', 'nets', 'small'], weight: { plain: 7, window: 3 }, wing: ['gable'], roofBan: ['chimney', 'dormer'] },
    future: { ban: ['balcony', 'band', 'glass', 'fins'], weight: { porthole: 4, plain: 6 }, roofBan: ['panels', 'spinner', 'dome', 'tree'] },
  },
  shed: {
    past: { ban: ['flowers', 'balcony', 'stair', 'nets'], weight: { plain: 8, small: 4, window: 2 }, wing: ['gable'], roofBan: ['chimney', 'dormer'] },
    future: { ban: ['glass', 'fins', 'balcony'], weight: { plain: 8, band: 2, porthole: 2 }, roofBan: ['tree', 'garden', 'dome', 'spinner'] },
    gate: 'front',
  },
  tower: {
    past: { ban: ['flowers', 'balcony', 'stair', 'nets'], weight: { small: 7, window: 3, plain: 5 }, wing: ['terrace'], roofBan: ['chimney', 'dormer'] },
    future: { ban: ['glass', 'fins', 'balcony'], weight: { porthole: 5, band: 2 }, roofBan: ['garden', 'tree', 'panels', 'skylight', 'spinner', 'dome'] },
  },
  hall: {
    past: { ban: ['stair', 'nets'], weight: { window: 9, flowers: 3, balcony: 3 }, wing: ['hip', 'gable'], roofBan: [] },
    future: { ban: [], weight: { glass: 5, fins: 3, band: 3 }, roofBan: ['spinner', 'panels', 'dome'] },
    gate: 'door',
  },
  office: {
    past: { ban: ['stair', 'nets', 'flowers'], weight: { window: 8, small: 4, balcony: 2 }, wing: ['hip', 'gable'], roofBan: ['dormer'] },
    future: { ban: ['fins'], weight: { band: 5, glass: 3, porthole: 2 }, roofBan: ['spinner', 'tree', 'dome'] },
    gate: 'door',
  },
  lighthouse: {
    past: { ban: ['flowers', 'balcony', 'stair', 'nets'], weight: { small: 7, window: 2, plain: 6 }, wing: ['terrace'], roofBan: ['chimney', 'dormer'] },
    future: { ban: ['glass', 'fins', 'balcony'], weight: { porthole: 5, band: 2, plain: 6 }, roofBan: ['garden', 'tree', 'panels', 'skylight', 'spinner', 'dome'] },
  },
};
export const useRules = (use, style) => ({ ...(USE_RULES[use]?.[style] ?? {}), gate: USE_RULES[use]?.gate ?? null });

// ---- the inside ------------------------------------------------------------------------------------------------

const any = () => true;
// Against a wall that is not the door's (a cell with a door keeps its other walls: town houses are small).
const wallPiece = (c) => !c.busy && c.walls.length > 0;
const ground = (c) => c.storey === 0;
/**
 * Each use's furniture: its own pieces (plan.js PIECES), weighted, where they may stand; and which of the house's
 * pieces it keeps (upstairs only, unless said). The furnishing collapse is the houses' own (furnish.js).
 */
const USE_FURNITURE = {
  warehouse: { pieces: { crates: [9, wallPiece], barrels: [7, wallPiece], sacks: [5, wallPiece], board: [2, wallPiece] }, keep: ['shelves', 'chest', 'rug'], everywhere: true },
  tavern: {
    pieces: { counter: [14, (c) => ground(c) && wallPiece(c)], casks: [8, (c) => ground(c) && wallPiece(c)], table: [9, (c) => ground(c) && !c.busy && !c.door && c.size >= 2], gametable: [12, (c) => ground(c) && !c.busy && !c.door && !c.hole && c.size >= 4], board: [2, wallPiece] },
    keep: ['bed', 'chest', 'shelves', 'rug', 'bench', 'hearth', 'sofa'], once: ['counter', 'gametable'],
  },
  market: { pieces: { stall: [12, (c) => ground(c) && wallPiece(c)], crates: [5, wallPiece], sacks: [4, wallPiece], board: [2, wallPiece] }, keep: ['shelves', 'chest', 'bed', 'rug'] },
  smithy: {
    pieces: { forge: [16, (c) => ground(c) && wallPiece(c) && c.plain.length > 0], anvil: [12, (c) => ground(c) && !c.busy && !c.door], tools: [7, wallPiece] },
    keep: ['chest', 'shelves', 'bed'], once: ['forge', 'anvil'],
  },
  chapel: { pieces: { altar: [14, (c) => ground(c) && wallPiece(c) && c.plain.length > 0], pews: [10, (c) => ground(c) && !c.busy && !c.door], banner: [2, wallPiece] }, keep: ['rug', 'shelves'], once: ['altar'], room: ['altar'] },
  shed: { pieces: { hull: [16, (c) => ground(c) && !c.busy && !c.door], timber: [9, wallPiece], workbench: [8, wallPiece], tools: [2, wallPiece] }, keep: ['shelves', 'chest'], once: ['hull'] },
  tower: { pieces: { chest: [5, wallPiece], tools: [3, wallPiece], barrels: [3, wallPiece], board: [2, wallPiece] }, keep: ['bench', 'bed', 'shelves', 'desk', 'rug'], everywhere: true },
  hall: { pieces: { longtable: [14, (c) => !c.busy && !c.door && c.size >= 2], banner: [7, wallPiece] }, keep: ['shelves', 'desk', 'chest', 'rug', 'bench', 'sofa'], everywhere: true, once: ['longtable'] },
  lighthouse: { pieces: { oil: [8, wallPiece], chest: [4, wallPiece], tools: [3, wallPiece] }, keep: ['bed', 'shelves', 'rug', 'bench', 'desk'], everywhere: true },
  // The harbour office: the chart table, the boards of the tides and the ships in, the clerk's chest.
  office: { pieces: { longtable: [12, (c) => ground(c) && !c.busy && !c.door && c.size >= 2], board: [10, wallPiece], chest: [4, wallPiece], banner: [2, wallPiece] }, keep: ['shelves', 'desk', 'rug', 'bench', 'bed'], once: ['longtable'] },
};
const tableCache = new Map();
/** The furnishing table of a use in a time (furnish.js's shape), or null for a house (the time's own). */
export function useFurniture(use, style) {
  const U = USE_FURNITURE[use];
  if (!U) return null;
  const k = `${use}:${style}`;
  if (tableCache.has(k)) return tableCache.get(k);
  const F = FURNITURE[style];
  const modules = ['none'], weight = { none: 2 }, where = { none: any }, prefer = {};
  for (const [m, [w, wh]] of Object.entries(U.pieces)) { if (!PIECES[style][m]) continue; modules.push(m); weight[m] = w; where[m] = wh; prefer[m] = 'walls'; }
  for (const m of U.keep) {
    if (!F.modules.includes(m) || modules.includes(m)) continue;
    modules.push(m); weight[m] = F.weight[m];
    // The house's pieces upstairs (the rooms over a shop), or everywhere where the use says so.
    where[m] = U.everywhere ? F.where[m] : (c) => c.upper && F.where[m](c);
    if (F.prefer[m]) prefer[m] = F.prefer[m];
  }
  prefer.forge = 'plain'; prefer.altar = 'plain'; prefer.counter = 'walls';
  const t = { modules, weight, where, prefer, oncePerBuilding: [...(U.once ?? []), ...F.oncePerBuilding.filter((m) => modules.includes(m))], oncePerRoom: [...(U.room ?? []), ...F.oncePerRoom.filter((m) => modules.includes(m))] };
  tableCache.set(k, t);
  return t;
}

// ---- the layout outside --------------------------------------------------------------------------------------

/** The opening of a gate along its face: wide, short of a rounded or posted corner. */
export function gateGap(style, lConvex, rConvex) {
  const corner = style === 'past' ? 0.3 : 0.68;
  return [lConvex ? corner : 0.1, CELL - (rConvex ? corner : 0.1)];
}

const r2 = (v) => Math.round(v * 1000) / 1000;
const P3 = (F, a, b, c) => { const [x, z] = F.at(a, c); return [r2(x), r2(F.o[1] + b), r2(z)]; };
/**
 * A thing one presses on a wall, for the interface: { pos, yaw, box } with pos its middle (world metres), yaw the
 * way a person faces it (facing [sin yaw, cos yaw] in x, z: towards the wall), box the half extents of a generous
 * pick volume [across, up, deep] in that facing.
 */
// A hung sign: its board's middle this far out from the wall and this high over the door's floor (clear of a
// solar door's canopy, 0.85 out, and of a walker's head).
const SIGN_OUT = 1.0, SIGN_Y = 2.24;
const useBox = (F, a, b, c, box) => ({ pos: P3(F, a, b, c), yaw: r2(Math.atan2(-F.n[0], -F.n[2])), box });
const rectOf = (F, a0, a1, c0, c1) => { const p = F.at(a0, c0), q = F.at(a1, c1); return [r2(Math.min(p[0], q[0])), r2(Math.min(p[1], q[1])), r2(Math.max(p[0], q[0])), r2(Math.max(p[1], q[1]))]; };

/**
 * Lays out a town building: the gates (which front faces open wide, and how wide), what stands outside, what a
 * walker goes round, and the anchors for the world. Called by the solver once the faces are chosen.
 * → { gates: { faceKey: [a0, a1] }, faces: { faceKey: module } (changes to make), items, blocks, places }
 */
export function townLayout({ style, lot, cells, has, closed, faces, door, wings, stairs, support, seed, ground = () => null, roofFree = null }) {
  const use = lot.use ?? 'house', beside = lot.beside ?? 'street', fd = frontDir(lot.front);
  const R = useRules(use, style);
  const items = [], blocks = [], gates = {}, set = {};
  const key3 = (x, l, z) => `${x},${l},${z}`;
  // The columns and their tops.
  const cols = new Map();
  for (const [x, l, z] of cells) { const k = `${x},${z}`, c = cols.get(k); if (!c) cols.set(k, { x, z, low: l, top: l }); else { c.low = Math.min(c.low, l); c.top = Math.max(c.top, l); } }
  const topLevel = Math.max(...cells.map((c) => c[1])), lowLevel = Math.min(...cells.map((c) => c[1]));
  // The roof's height over a column, and the highest point of the building (its ridge, or a terrace's parapet).
  const shapes = style === 'past' ? wings.map((w) => (w.kind === 'terrace' ? null : wingShape(w, has))) : [];
  const roofY = (x, z) => {
    const c = cols.get(`${x},${z}`), y0 = floorY(c.top + 1), cx = (x + 0.5) * CELL, cz = (z + 0.5) * CELL;
    if (style !== 'past') return y0 + 0.16;
    let h = 0.1;
    wings.forEach((w, i) => { if (w.level === c.top && x >= w.x0 && x < w.x1 && z >= w.z0 && z < w.z1 && shapes[i]) h = Math.max(h, shapes[i].heightAt(cx, cz)); });
    return y0 + h;
  };
  let ridge = floorY(topLevel + 1) + (style === 'past' ? 0.7 : 0.66);
  wings.forEach((w, i) => { if (shapes[i]) ridge = Math.max(ridge, shapes[i].y0 + shapes[i].top + 0.15); });
  const terraceTop = style === 'past' ? wings.some((w) => w.kind === 'terrace' && w.level === topLevel) : true;

  // The front: the ground-storey faces looking out along `front`, left to right seen from outside.
  const faceEntry = (x, l, z, d) => {
    const F = faceFrame(x, l, z, d), g = ground(x + DIRS[d].d[0], z + DIRS[d].d[1]);
    // How far the ground in front lies below the floor: what stands on it stands that much lower.
    const drop = g && !g.wet ? Math.max(0, Math.min(0.6, floorY(l) - g.max)) : 0;
    return { x, l, z, d, fk: `${x},${l},${z},${d}`, F, drop, s: F.o[0] * F.u[0] + F.o[2] * F.u[2] };
  };
  const front = [];
  if (fd) for (const [x, l, z] of cells) {
    const fk = `${x},${l},${z},${fd}`;
    const sp = support[key3(x, l, z)];
    if (faces[fk] === undefined || (sp !== 'ground' && sp !== 'stilts') || l !== cols.get(`${x},${z}`).low || cols.has(`${x + DIRS[fd].d[0]},${z + DIRS[fd].d[1]}`)) continue;
    front.push(faceEntry(x, l, z, fd));
  }
  front.sort((p, q) => p.s - q.s);
  // The door: on the front (nearly always), else wherever the ground let the solver put it; what the front has
  // (a sign, lamps, a lean-to) goes by the door then.
  const doorAt = door ? (() => { const p = door.split(','); return faceEntry(+p[0], +p[1], +p[2], p[3]); })() : null;
  const doorFace = doorAt && doorAt.d === fd ? front.find((f) => f.fk === door) ?? null : null;
  const homeFace = doorFace ?? doorAt ?? front[Math.floor(front.length / 2)] ?? null;
  const lConv = (f) => !closed(f.x - DIRS[f.d].u[0], f.l, f.z - DIRS[f.d].u[1]), rConv = (f) => !closed(f.x + DIRS[f.d].u[0], f.l, f.z + DIRS[f.d].u[1]);

  // Gates: the door's face, or the whole front (a market, a shed), where the ground in front allows a door.
  const gateFaces = R.gate === 'door' ? (homeFace && homeFace === doorAt ? [homeFace] : doorFace ? [doorFace] : []) : R.gate === 'front' ? front.filter((f) => f === doorFace || faces[f.fk] !== 'stair') : [];
  for (const f of gateFaces) { gates[f.fk] = gateGap(style, lConv(f), rConv(f)); set[f.fk] = 'gate'; }

  // The anchors.
  const places = { lot: lot.id ?? null, use, front: lot.front ?? null, beside, door: null, sign: null, chimney: null, lantern: null, stalls: [], flag: null, board: null, counter: null };
  if (homeFace) places.door = P3(homeFace.F, 1, 0, 0.5);
  // What stands on the ground in front is drawn from the ground; what hangs on the wall, from the floor (its posts
  // reach down to the ground).
  const STANDS = new Set(['bench', 'cargo', 'stall', 'anvil', 'trough', 'timber', 'forecourt', 'rails']);
  const at = (f, kind, extra = {}) => items.push({ kind, o: STANDS.has(kind) ? [f.F.o[0], r2(f.F.o[1] - f.drop), f.F.o[2]] : f.F.o, u: f.F.u, n: f.F.n, drop: f.drop, ...extra });
  const block = (F, a0, a1, c0, c1, y0, y1) => blocks.push({ rect: rectOf(F, a0, a1, c0, c1), y0: r2(F.o[1] + y0 - 0.6), y1: r2(F.o[1] + y1) });
  const others = front.filter((f) => f !== homeFace);
  const h = (k, s) => hashKey(`${lot.id ?? ''}:${k}`, seed, s);
  const showy = beside === 'square';

  // A sign by the door (a tavern, a market, a smithy, a warehouse), its board facing the street, so that whoever
  // walks up to the door reads it: hung from a bracket out over the street, beside the door and clear of the
  // door's canopy; or, where an awning or a lean-to covers the front, standing on its front beam over the door.
  const signAt = (f, cover) => {
    const a = cover ? 1 : rConv(f) && !lConv(f) ? 0.25 : 1.75;
    const c = cover ? cover.deep + 0.1 : SIGN_OUT, y = cover ? cover.lo + 0.28 : SIGN_Y;
    at(f, 'sign', { a, use, c, y, stand: !!cover });
    places.sign = { pos: P3(f.F, a, y, c), yaw: r2(Math.atan2(f.F.n[0], f.F.n[2])), box: [0.64, 0.52, 0.06] };
  };
  const signed = homeFace && ['tavern', 'market', 'smithy', 'warehouse', 'office'].includes(use);
  if (homeFace && (R.gate === 'door' || use === 'chapel')) at(homeFace, 'lamps', { gap: gates[homeFace.fk] ?? [0.5, 1.5] });

  let cover = null;
  switch (use) {
    case 'tavern':
      // Benches against the front either side of the door, where the front looks onto the square or the quay.
      if (beside !== 'street') for (const f of others) { at(f, 'bench'); block(f.F, 0.25, 1.75, 0, 0.5, 0, 0.5); }
      break;
    case 'warehouse':
      if (homeFace) at(homeFace, 'hoist', { top: floorY(topLevel + 1) - floorY(homeFace.l) - 0.25 });
      if (beside !== 'street') for (const f of others.slice(0, 2)) { at(f, 'cargo', { k: h(f.fk, 3) % 3 }); block(f.F, 0.2, 1.8, 0, 0.9, 0, 1.2); }
      // The freight board: on a wall of the front with no crates before it, else on the door cell's side wall
      // (outside), else over the crates.
      if (homeFace) {
        const side = ['u', 'v'].map((k) => {
          const d = DIRS[homeFace.d], [sx, sz] = k === 'u' ? d.u : [-d.u[0], -d.u[1]];
          const dn = Object.keys(DIRS).find((n) => DIRS[n].d[0] === sx && DIRS[n].d[1] === sz);
          return faces[`${homeFace.x},${homeFace.l},${homeFace.z},${dn}`] !== undefined && set[`${homeFace.x},${homeFace.l},${homeFace.z},${dn}`] === undefined ? faceEntry(homeFace.x, homeFace.l, homeFace.z, dn) : null;
        }).find(Boolean);
        const f = (beside !== 'street' ? others[2] : others[0]) ?? side ?? others[others.length - 1] ?? null;
        if (f) { at(f, 'noticeboard'); places.board = useBox(f.F, 1, 1.65, 0.08, [0.75, 0.55, 0.35]); }
      }
      break;
    case 'market': {
      // An awning on posts over the whole front, and the stalls spilling out under it towards the square.
      if (front.length) {
        const f0 = front[0], f1 = front[front.length - 1];
        const len = (f1.s - f0.s) * Math.sign(f0.F.u[0] + f0.F.u[2] || 1) + CELL;
        at(f0, 'awning', { len: Math.abs(len), deep: showy ? 1.7 : 1.1, stripes: h('awning', 5) % 2 });
        cover = { deep: showy ? 1.7 : 1.1, lo: 2.32 };
        for (const a of [0.15, Math.abs(len) - 0.15]) block(f0.F, a - 0.08, a + 0.08, (showy ? 1.7 : 1.1) - 0.1, (showy ? 1.7 : 1.1) + 0.06, 0, 2.4);
      }
      if (beside !== 'street') front.forEach((f, i) => {
        if (f === homeFace) return;
        at(f, 'stall', { k: (h(f.fk, 7) + i) % 4, out: showy ? 1.15 : 0.5 });
        block(f.F, 0.3, 1.7, showy ? 1.15 : 0.5, (showy ? 1.15 : 0.5) + 0.7, 0, 1.0);
        places.stalls.push(P3(f.F, 1, 0, (showy ? 1.15 : 0.5) + 1.1));
      });
      break;
    }
    case 'smithy':
      // An open lean-to over the front, the anvil and the trough under it (on the street, against the wall).
      if (front.length) {
        const f0 = front[0], f1 = front[front.length - 1];
        const len = Math.abs((f1.s - f0.s)) + CELL, deep = beside === 'street' ? 1.0 : 1.6;
        const ly = Math.min(2.75, floorY(topLevel + 1) - floorY(f0.l) - 0.1);
        at(f0, 'leanto', { len, deep, y: ly });
        cover = { deep, lo: ly - 0.45 };
        for (const a of [0.12, len - 0.12]) block(f0.F, a - 0.08, a + 0.08, deep - 0.12, deep + 0.04, 0, 2.6);
        const f = others[0] ?? null;
        if (f) { at(f, 'anvil', { c: beside === 'street' ? 0.55 : 0.85 }); block(f.F, 0.2, 1.3, beside === 'street' ? 0.25 : 0.55, beside === 'street' ? 0.85 : 1.15, 0, 0.9); }
        if (f && beside !== 'street') { at(f, 'trough'); block(f.F, 1.35, 1.95, 0, 0.55, 0, 0.6); }
      }
      break;
    case 'chapel':
      if (homeFace) {
        at(homeFace, 'arch');
        // The round window over the door, where there is a storey over it; else on the gable.
        const up = `${homeFace.x},${homeFace.l + 1},${homeFace.z},${homeFace.d}`;
        if (faces[up] !== undefined) { set[up] = 'plain'; at(homeFace, 'rose', { b: LEVEL + 1.2 }); } else at(homeFace, 'rose', style === 'future' ? { b: 2.69, small: true, r: 0.14 } : { b: 2.65, small: true });
        if (beside !== 'street' && front.length) { const f0 = front[0]; at(f0, 'forecourt', { len: Math.abs(front[front.length - 1].s - f0.s) + CELL, deep: 1.8 }); }
      }
      break;
    case 'shed':
      if (front.length) {
        const f0 = front[0];
        at(f0, 'rails', { len: Math.abs(front[front.length - 1].s - f0.s) + CELL, run: beside === 'street' ? 1.6 : 2.8 });
        if (beside !== 'street') { const f1 = front[front.length - 1]; at(f1, 'timber', { a: CELL + 0.05 }); block(f1.F, CELL + 0.05, CELL + 0.95, 0.1, 1.6, 0, 0.9); }
      }
      break;
    case 'office':
      // The harbour office: the board of what ships are in and what freight waits, outside by the door.
      if (homeFace) { const f = others[0] ?? null; if (f) { at(f, 'noticeboard'); places.board = useBox(f.F, 1, 1.65, 0.08, [0.75, 0.55, 0.35]); } }
      break;
    case 'hall':
      if (homeFace) {
        at(homeFace, 'columns', { gap: gates[homeFace.fk] ?? [0.5, 1.5] });
        const up = `${homeFace.x},${homeFace.l + 1},${homeFace.z},${homeFace.d}`;
        if (faces[up] !== undefined) { set[up] = 'balcony'; at(homeFace, 'clock', { b: 2 * LEVEL + 0.9 <= floorY(topLevel + 1) - floorY(homeFace.l) ? 2 * LEVEL + 0.9 : LEVEL * 2 - 0.25 }); }
        else at(homeFace, 'clock', { b: 3.0 });
        at(homeFace, 'arms', { b: 2.42 });
      }
      break;
    default:
  }
  if (signed) signAt(homeFace, cover);
  // On the quay: crates by a door that is not a warehouse's (they are the world's to carry).
  if (beside === 'quay' && use === 'house' && others[0]) { at(others[0], 'cargo', { k: h('q', 9) % 3 }); block(others[0].F, 0.2, 1.8, 0, 0.9, 0, 1.2); }

  // The roof: a chimney with smoke (a tavern's kitchen, a smithy's forge), a bell, a flag, a lantern.
  const back = [...cols.values()].sort((p, q) => {
    const dp = (p.x * (lot.front?.[0] ?? 0) + p.z * (lot.front?.[1] ?? 0)), dq = (q.x * (lot.front?.[0] ?? 0) + q.z * (lot.front?.[1] ?? 0));
    return dp - dq || p.x - q.x || p.z - q.z;
  });
  // On a terrace one stands on (a tower, a lighthouse): the stairs come up through a hatch, and what stands there
  // keeps the way from it to every part of the roof (roofFree: the solver's own walk on the grid says so). Spots
  // are tried from the cell farthest from the hatch, its middle, then its corners and sides.
  const tops = [...cols.values()].filter((c) => c.top === topLevel);
  const hatchD = (c) => { let d = Infinity; for (const st of stairs) if (st.roof) d = Math.min(d, Math.abs(st.cell[0] - c.x) + Math.abs(st.cell[2] - c.z)); return Number.isFinite(d) ? d : 0; };
  const order = [...tops].sort((p, q) => hatchD(q) - hatchD(p) || (h(`${p.x},${p.z}`, 11) % 7) - (h(`${q.x},${q.z}`, 11) % 7) || p.x - q.x || p.z - q.z);
  const roofTop = floorY(topLevel + 1) + (style === 'past' ? 0.1 : 0.16);
  const taken = [];
  const spot = (half, offsets) => {
    for (const c of order) for (const [ox, oz] of offsets) {
      const cx = (c.x + 0.5) * CELL + ox, cz = (c.z + 0.5) * CELL + oz;
      const rect = [r2(cx - half), r2(cz - half), r2(cx + half), r2(cz + half)];
      if (taken.some((t) => t[0] < rect[2] && rect[0] < t[2] && t[1] < rect[3] && rect[1] < t[3])) continue;
      if (roofFree && !roofFree([...taken, rect], topLevel)) continue;
      taken.push(rect);
      return [cx, cz];
    }
    return null;
  };
  const MID = [[0, 0]], RING = [[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]];
  if (use === 'tavern' || use === 'smithy') {
    // The kitchen's or the forge's chimney, at the back: through a pitched roof (the past), or standing on a roof
    // one walks on where it leaves the way open (solar, a terrace), else up the back wall from the ground.
    const thick = use === 'smithy' ? 0.55 : 0.42, c = back[0];
    const walked = style !== 'past' || wings.some((w) => w.kind === 'terrace' && w.level === c.top && c.x >= w.x0 && c.x < w.x1 && c.z >= w.z0 && c.z < w.z1);
    let o = null, top = 0;
    if (!walked) {
      o = [(c.x + 0.5) * CELL, floorY(c.top + 1) - 0.3, (c.z + 0.5) * CELL];
      top = Math.max(roofY(c.x, c.z) + 1.0, ridge + (use === 'smithy' ? 1.0 : 0.6));
    } else {
      const fr = lot.front ?? [0, 0], p = spot(thick + 0.02, [[-fr[0] * 0.5, -fr[1] * 0.5], ...RING]);
      if (p) { o = [p[0], roofTop - 0.2, p[1]]; top = roofTop + 1.7; blocks.push({ rect: [r2(p[0] - thick), r2(p[1] - thick), r2(p[0] + thick), r2(p[1] + thick)], y0: r2(roofTop), y1: r2(top) }); }
      else {
        // Against the back wall outside, from the ground up past the parapet.
        const fr2 = lot.front ?? [1, 0], bx = (c.x + 0.5) * CELL - fr2[0] * (CELL / 2 + thick), bz = (c.z + 0.5) * CELL - fr2[1] * (CELL / 2 + thick);
        o = [bx, floorY(c.low) - 0.6, bz]; top = roofTop + 1.4;
        blocks.push({ rect: [r2(bx - thick), r2(bz - thick), r2(bx + thick), r2(bz + thick)], y0: r2(o[1]), y1: r2(top) });
      }
    }
    items.push({ kind: 'chimney', o: o.map(r2), top: r2(top), thick, use });
    places.chimney = [r2(o[0]), r2(top + 0.3), r2(o[2])];
  }
  if (use === 'lighthouse' && tops.length) {
    // The lantern room: as large as the roof lets it be and still be walked round.
    let at2 = null, r = 0.7;
    for (const [rr, offs] of [[0.7, MID], [0.55, [...MID, ...RING]], [0.42, [...MID, ...RING]], [0.34, RING.map(([a, b]) => [a * 1.25, b * 1.25])]]) { at2 = spot(rr + 0.05, offs); if (at2) { r = rr; break; } }
    // Nowhere free: it stands in the middle anyway (the gallery then is the parapet's ledge), but there is a lantern.
    if (!at2) { const c = order[0]; at2 = [(c.x + 0.5) * CELL, (c.z + 0.5) * CELL]; r = 0.34; }
    const [cx, cz] = at2, y = roofTop;
    items.push({ kind: 'lantern', o: [r2(cx), r2(y), r2(cz)], r, gallery: !terraceTop });
    blocks.push({ rect: [r2(cx - r - 0.05), r2(cz - r - 0.05), r2(cx + r + 0.05), r2(cz + r + 0.05)], y0: r2(y), y1: r2(y + 2.6) });
    places.lantern = { at: [r2(cx), r2(y + 1.2), r2(cz)], height: r2(y + 1.2) };
  }
  if (use === 'tower' && tops.length) {
    // The bell in its frame, and the flagstaff, each in a corner of the terrace clear of the way.
    // Where the terrace is too small for both and the way, they stand on the parapet's corners instead (out of
    // the way: the parapet keeps the walker off them).
    const c0 = order[0], corner = (k) => [(c0.x + 0.5) * CELL + (k & 1 ? 0.78 : -0.78), (c0.z + 0.5) * CELL + (k & 2 ? 0.78 : -0.78)];
    let b = spot(0.36, RING.slice(0, 4));
    if (b) blocks.push({ rect: [r2(b[0] - 0.36), r2(b[1] - 0.36), r2(b[0] + 0.36), r2(b[1] + 0.36)], y0: r2(roofTop), y1: r2(roofTop + 2) });
    else b = corner(h('b', 13) % 4);
    items.push({ kind: 'bell', o: [r2(b[0]), r2(roofTop), r2(b[1])], frame: true });
    let f = spot(0.12, RING.map(([a, c]) => [a * 1.3, c * 1.3]));
    if (f) blocks.push({ rect: [r2(f[0] - 0.12), r2(f[1] - 0.12), r2(f[0] + 0.12), r2(f[1] + 0.12)], y0: r2(roofTop), y1: r2(roofTop + 2.2) });
    else f = corner((h('b', 13) + 2) % 4).map((v, i) => v + (i ? 0 : 0.1));
    items.push({ kind: 'flag', o: [r2(f[0]), r2(roofTop), r2(f[1])], tall: 2.2, k: h('flag', 17) % 4 });
    places.flag = [r2(f[0]), r2(roofTop + 2.2), r2(f[1])];
  }
  if (use === 'chapel' && fd && homeFace) {
    // The chapel's bell gable over its front wall (the past), or a bell frame on it (solar).
    const F = homeFace.F;
    items.push({ kind: 'bellgable', o: F.o, u: F.u, n: F.n, b: r2(ridge - F.o[1] - 0.2), top: topLevel, style });
  }
  if (use === 'hall' && tops.length) {
    // Over the door: on the roof's slope (the past), or at the parapet of the roof one walks on (solar).
    const hc = homeFace ? cols.get(`${homeFace.x},${homeFace.z}`) : null, c = hc && hc.top === topLevel ? hc : back[back.length - 1];
    let fx = (c.x + 0.5) * CELL, fz = (c.z + 0.5) * CELL, y = roofY(c.x, c.z) - 0.05;
    if (style !== 'past' || terraceTop) {
      const fr = lot.front ?? [0, 0], f = spot(0.12, [[fr[0] * 0.65, fr[1] * 0.65], ...RING]);
      if (f) { [fx, fz] = f; y = roofTop; blocks.push({ rect: [r2(fx - 0.12), r2(fz - 0.12), r2(fx + 0.12), r2(fz + 0.12)], y0: r2(y), y1: r2(y + 2.6) }); }
    }
    items.push({ kind: 'flag', o: [r2(fx), r2(y), r2(fz)], tall: 2.6, k: h('flag', 17) % 4 });
    places.flag = [r2(fx), r2(y + 2.6), r2(fz)];
  }
  places.deals = [];
  const home = homeFace ? { x: homeFace.x, l: homeFace.l, z: homeFace.z, d: homeFace.d, drop: homeFace.drop } : null;
  return { gates, faces: set, items, blocks, places, use, front: lot.front ?? null, beside, lot: lot.id ?? null, lowLevel, home };
}

/**
 * The tavern's table for the game of two, from its final furniture: the bare square table on its ground floor (a
 * plain table there becomes it if the collapse left none) → { pos: [x, y, z] (the top's middle), yaw, seats: [{ at,
 * face }, { at, face }] } in world metres, or null. Mutates `furniture` only to turn that one table.
 */
export function gameTableOf(furniture, cells) {
  const low = Math.min(...cells.map((k) => (typeof k === 'string' ? +k.split(',')[1] : k[1])));
  let p = furniture.find((q) => q.kind === 'gametable');
  if (!p) { p = furniture.find((q) => q.kind === 'table' && q.cell[1] === low); if (p) p.kind = 'gametable'; }
  if (!p) return null;
  const [x, l, z] = p.cell, cx = (x + 0.5) * CELL, cz = (z + 0.5) * CELL, y = floorY(l);
  const seat = (s) => ({ at: [r2(cx + s * 0.72), r2(y), r2(cz)], face: [r2(cx), r2(y + 0.8), r2(cz)] });
  return { pos: [r2(cx), r2(y + 0.8), r2(cz)], yaw: 0, seats: [seat(-1), seat(1)] };
}
/**
 * The table of a town's tavern for the game of two: `places` the solved town houses' anchors (createBuildings's
 * places()), `lotId` the tavern lot's id (trade.js tavernOf). { pos, yaw, seats: [{ at, face }, { at, face }] } or null
 * (not solved yet, or no table could stand there). One sits at `at` looking at `face`; the board goes on `pos`.
 */
export function tableOf(places, lotId) {
  const p = (places ?? []).find((q) => q && q.lot === lotId && q.use === 'tavern');
  return p?.table ?? null;
}

/** Whether the solver should keep a cell from becoming a round tower, or a ground storey from opening up. */
export const squareOnly = (use) => use && use !== 'house';

// ---- the drawing ------------------------------------------------------------------------------------------------

/** The materials a use's dressing takes, by time. */
function matsOf(style, tone) {
  return style === 'past'
    ? { post: 'woodD', beam: 'wood', light: 'woodL', metal: 'iron', stone: 'stone', stoneB: 'stoneB', cloth: tone.acc, cloth2: tone.wall, roof: 'tile', glass: 'glass', lamp: 'lamp', rope: 'rope', crate: 'woodL', barrel: 'wood', wall: tone.wall, goods: ['flower', 'leaf', 'pot', 'buoy'], pale: 'wall' }
    : { post: 'metal', beam: 'frame', light: 'deck', metal: 'metal', stone: 'plinth', stoneB: 'slab', cloth: tone.acc, cloth2: 'wall', roof: 'slab', glass: 'glass', lamp: 'lamp', rope: 'metal', crate: 'deck', barrel: tone.acc, wall: tone.wall, goods: ['leafA', 'leafB', 'leafC', 'trunk'], pale: 'frame' };
}

/** Draws a town building's dressing (ctx: draw.js's). */
export function drawTown(ctx) {
  const t = ctx.b.town;
  if (!t) return;
  const { g, style, movers } = ctx, M = matsOf(style, ctx.tone), low = g.low;
  for (const it of t.items) {
    if (it.u) g.frame(it.o, it.u, [0, 1, 0], it.n); else g.identity();
    const fn = DRESS[it.kind];
    if (fn) fn({ g, M, it, low, style, movers, ctx });
  }
  g.identity();
}

const DRESS = {
  sign({ g, M, it }) {
    const a = it.a, c = it.c ?? SIGN_OUT, y = it.y ?? SIGN_Y, top = y + 0.26;
    if (it.stand) {
      // Standing on the front beam of the awning or the lean-to: two short legs down to it.
      for (const s of [-0.24, 0.24]) g.box(M.post, a + s - 0.025, top - 0.6, c - 0.03, a + s + 0.025, top - 0.48, c + 0.03);
    } else {
      // A bracket out from the wall with a stay under it, and two chains down to the board.
      const yb = top + 0.12;
      g.rod(M.metal, g.P(a, yb, 0), g.P(a, yb, c + 0.12), 0.022, 4);
      g.rod(M.metal, g.P(a, yb - 0.4, 0), g.P(a, yb, c * 0.6), 0.016, 4);
      for (const s of [-0.24, 0.24]) g.rod(M.metal, g.P(a + s * 0.5, yb, c), g.P(a + s, top, c), 0.01, 3);
    }
    // The board facing the street, and on both its faces what the place is (a mug, an anvil, a scale, a key).
    g.frame(g.P(a, 0, c), g.ua, [0, 1, 0], g.uc);
    g.bevel(M.light, -0.32, y - 0.26, -0.03, 0.32, y + 0.26, 0.03, 0.02);
    g.box(M.cloth, -0.27, y - 0.21, -0.045, 0.27, y + 0.21, 0.045);
    const em = it.use === 'tavern' ? 'mug' : it.use === 'smithy' ? 'anvil' : it.use === 'market' ? 'scale' : it.use === 'office' ? 'anchor' : 'key';
    const ey = y;
    for (const s of [-1, 1]) {
      const cz = s * 0.06;
      if (em === 'mug') { g.box(M.wall, -0.1, ey - 0.13, cz - 0.01, 0.08, ey + 0.13, cz + 0.01); g.box(M.wall, 0.08, ey - 0.06, cz - 0.01, 0.14, ey + 0.07, cz + 0.01); }
      else if (em === 'anvil') { g.box(M.metal, -0.16, ey + 0.02, cz - 0.01, 0.16, ey + 0.1, cz + 0.01); g.box(M.metal, -0.06, ey - 0.12, cz - 0.01, 0.06, ey + 0.02, cz + 0.01); g.box(M.metal, -0.12, ey - 0.15, cz - 0.01, 0.12, ey - 0.11, cz + 0.01); }
      else if (em === 'anchor') { g.box(M.wall, -0.015, ey - 0.13, cz - 0.01, 0.015, ey + 0.13, cz + 0.01); g.box(M.wall, -0.09, ey + 0.07, cz - 0.01, 0.09, ey + 0.1, cz + 0.01); g.box(M.wall, -0.14, ey - 0.15, cz - 0.01, 0.14, ey - 0.12, cz + 0.01); g.box(M.wall, -0.15, ey - 0.12, cz - 0.01, -0.12, ey - 0.04, cz + 0.01); g.box(M.wall, 0.12, ey - 0.12, cz - 0.01, 0.15, ey - 0.04, cz + 0.01); }
      else if (em === 'scale') { g.box(M.wall, -0.18, ey + 0.09, cz - 0.01, 0.18, ey + 0.12, cz + 0.01); g.box(M.wall, -0.015, ey - 0.15, cz - 0.01, 0.015, ey + 0.12, cz + 0.01); g.box(M.wall, -0.2, ey - 0.06, cz - 0.01, -0.08, ey - 0.03, cz + 0.01); g.box(M.wall, 0.08, ey - 0.06, cz - 0.01, 0.2, ey - 0.03, cz + 0.01); }
      else { g.box(M.wall, -0.16, ey - 0.02, cz - 0.01, 0.1, ey + 0.02, cz + 0.01); g.box(M.wall, 0.1, ey - 0.07, cz - 0.01, 0.18, ey + 0.07, cz + 0.01); g.box(M.wall, -0.16, ey - 0.08, cz - 0.01, -0.12, ey, cz + 0.01); }
    }
  },
  lamps({ g, M, it, movers }) {
    for (const a of [it.gap[0] - 0.22, it.gap[1] + 0.22]) {
      if (a < 0.08 || a > CELL - 0.08) continue;
      g.rod(M.metal, g.P(a, 2.25, 0), g.P(a, 2.25, 0.26), 0.02, 4);
      g.bevel(M.metal, a - 0.09, 2.14, 0.17, a + 0.09, 2.22, 0.35, 0.02);
      g.box(M.lamp, a - 0.07, 1.92, 0.19, a + 0.07, 2.14, 0.33);
      g.box(M.metal, a - 0.08, 1.88, 0.18, a + 0.08, 1.92, 0.34);
      movers.push({ kind: 'lamp', at: g.P(a, 2.03, 0.26), h: 0 });
    }
  },
  noticeboard({ g, M }) {
    // A board for the freight's papers: a frame, a backing, a little roof over it; the world pins the papers on it.
    g.bevel(M.post, 0.22, 1.05, 0, 1.78, 2.25, 0.08, 0.02);
    g.box(M.light, 0.3, 1.13, 0.08, 1.7, 2.17, 0.1);
    g.extrudeAB(M.roof, [[0.12, 2.25], [1.88, 2.25], [1.88, 2.33], [0.12, 2.33]], 0, 0.28);
  },
  bench({ g, M, low }) {
    g.bevel(M.light, 0.3, 0.4, 0.04, 1.7, 0.47, 0.46, 0.02);
    for (const a of [0.42, 1.58]) g.box(M.beam, a - 0.05, 0, 0.1, a + 0.05, 0.4, 0.4);
    if (!low) g.cyl(M.light, 1.95, 0.75, 0.16, 0, 0.44, 7);
  },
  hoist({ g, M, it, low }) {
    const y = it.top;
    g.bevel(M.beam, 0.88, y - 0.12, -0.1, 1.12, y + 0.12, 1.2, 0.02);
    g.bevel(M.post, 0.9, y - 0.7, 0.02, 1.1, y - 0.12, 0.14, 0.02);
    g.rod(M.beam, g.P(1, y - 0.65, 0.08), g.P(1, y - 0.06, 0.85), 0.04, 4);
    g.cyl(M.metal, 0.94, 1.05, 0.1, y - 0.26, y - 0.12, 8);
    g.rod(M.rope, g.P(1, y - 0.24, 1.15), g.P(1, 1.4, 1.15), 0.016, 3);
    g.rod(M.metal, g.P(1, 1.4, 1.15), g.P(1, 1.22, 1.15), 0.03, 4);
    if (!low) { g.bevel(M.crate, 0.72, 0.62, 0.88, 1.28, 1.18, 1.42, 0.03); for (const b of [0.75, 1.05]) g.box(M.post, 0.7, b, 0.86, 1.3, b + 0.05, 1.44); }
  },
  cargo({ g, M, it, low }) {
    const k = it.k;
    g.bevel(M.crate, 0.25, 0, 0.1, 0.95, 0.62, 0.8, 0.03);
    g.box(M.post, 0.23, 0.28, 0.08, 0.97, 0.34, 0.82);
    if (k !== 1) g.bevel(M.crate, 0.32, 0.62, 0.18, 0.86, 1.1, 0.72, 0.03);
    g.cyl(M.barrel, 1.35, 0.45, 0.3, 0, 0.82, 10, 0.27);
    if (!low) { g.cyl(M.metal, 1.35, 0.45, 0.31, 0.18, 0.23, 10); g.cyl(M.metal, 1.35, 0.45, 0.31, 0.6, 0.65, 10); }
    if (k === 2 && !low) g.blob(M.rope, 1.6, 0.12, 0.75, 0.22, 3, 0.1, 0.4);
  },
  awning({ g, M, it, low }) {
    const L = it.len, D = it.deep, hi = 2.75, lo = 2.32;
    // The posts and the rail they carry; the canvas in stripes from the wall down to the rail.
    for (const a of [0.15, L - 0.15]) g.bevel(M.post, a - 0.06, -it.drop, D - 0.06, a + 0.06, lo, D + 0.06, 0.015);
    g.bevel(M.beam, 0.05, lo - 0.12, D - 0.07, L - 0.05, lo, D + 0.07, 0.015);
    g.box(M.beam, 0.05, hi - 0.06, -0.02, L - 0.05, hi + 0.04, 0.1);
    const n = Math.max(3, Math.round(L / 0.42));
    for (let i = 0; i < n; i++) {
      const a0 = 0.05 + ((L - 0.1) * i) / n, a1 = 0.05 + ((L - 0.1) * (i + 1)) / n;
      const mat = (i + it.stripes) % 2 ? M.cloth : M.cloth2;
      g.loft(mat, [g.P(a0, hi, 0.05), g.P(a1, hi, 0.05), g.P(a1, lo, D + 0.1), g.P(a0, lo, D + 0.1)], [g.P(a0, hi + 0.03, 0.05), g.P(a1, hi + 0.03, 0.05), g.P(a1, lo + 0.03, D + 0.1), g.P(a0, lo + 0.03, D + 0.1)]);
      if (!low) g.extrudeAB(mat, [[a0, lo - 0.02], [a1, lo - 0.02], [(a0 + a1) / 2, lo - 0.2]], D + 0.08, D + 0.1);
    }
  },
  stall({ g, M, it, low }) {
    const c0 = it.out, c1 = c0 + 0.7, k = it.k;
    g.bevel(M.light, 0.3, 0.78, c0, 1.7, 0.86, c1, 0.02);
    for (const [a, c] of [[0.36, c0 + 0.06], [1.64, c0 + 0.06], [0.36, c1 - 0.06], [1.64, c1 - 0.06]]) g.box(M.beam, a - 0.04, 0, c - 0.04, a + 0.04, 0.78, c + 0.04);
    // What is sold: baskets of fruit, fish on ice, rolls of cloth, pots.
    for (let i = 0; i < 3; i++) {
      const a = 0.55 + i * 0.45, c = (c0 + c1) / 2;
      if (k === 0) { g.cyl(M.light, a, c, 0.18, 0.86, 1.0, 8, 0.2); if (!low) for (let j = 0; j < 4; j++) g.blob(M.goods[(i + j) % 3], ...g.P(a - 0.07 + (j % 2) * 0.14, 1.04, c - 0.06 + (j >> 1) * 0.12), 0.07, j, 0.2); }
      else if (k === 1) { g.box(M.stoneB, a - 0.18, 0.86, c - 0.25, a + 0.18, 0.9, c + 0.25); if (!low) for (let j = 0; j < 3; j++) g.blob(M.metal, ...g.P(a, 0.93, c - 0.15 + j * 0.15), 0.05, j, 0.1, 0.6); }
      else if (k === 2) { g.rod(i % 2 ? M.cloth : M.cloth2, g.P(a - 0.16, 0.95, c), g.P(a + 0.16, 0.95, c), 0.08, 6); }
      else { g.cyl(M.goods[2], a, c, 0.11, 0.86, 1.1, 7, 0.07); }
    }
    if (!low) { g.cyl(M.barrel, 1.95, c0 + 0.3, 0.2, 0, 0.55, 8, 0.18); g.blob(M.goods[k % 3], ...g.P(1.95, 0.62, c0 + 0.3), 0.15, k, 0.2); }
  },
  leanto({ g, M, it }) {
    const L = it.len, D = it.deep, hi = it.y, lo = hi - 0.45, T = 0.09;
    const yAt = (c) => hi - ((hi - lo) * c) / D;
    // Posts at the front corners down to the ground, the front beam on them, a plate on the wall.
    for (const a of [0.12, L - 0.12]) g.bevel(M.post, a - 0.08, -it.drop, D - 0.08, a + 0.08, lo - 0.14, D + 0.08, 0.02);
    g.bevel(M.beam, -0.05, lo - 0.3, D - 0.09, L + 0.05, lo - 0.1, D + 0.09, 0.02);
    g.box(M.beam, -0.05, hi - 0.2, -0.02, L + 0.05, hi - 0.06, 0.1);
    // Rafters from the plate to the beam, a solid roof on them with an eave past the beam, a fascia board.
    const n = Math.max(2, Math.round(L / 0.6));
    for (let i = 0; i <= n; i++) {
      const a = 0.06 + ((L - 0.12) * i) / n;
      g.loft(M.beam, [g.P(a - 0.04, yAt(0) - 0.16, 0.02), g.P(a + 0.04, yAt(0) - 0.16, 0.02), g.P(a + 0.04, yAt(D + 0.2) - 0.16, D + 0.2), g.P(a - 0.04, yAt(D + 0.2) - 0.16, D + 0.2)],
        [g.P(a - 0.04, yAt(0) - 0.06, 0.02), g.P(a + 0.04, yAt(0) - 0.06, 0.02), g.P(a + 0.04, yAt(D + 0.2) - 0.06, D + 0.2), g.P(a - 0.04, yAt(D + 0.2) - 0.06, D + 0.2)]);
    }
    const c1 = D + 0.3, e = yAt(c1);
    g.loft(M.roof, [g.P(-0.12, hi - 0.06, -0.02), g.P(L + 0.12, hi - 0.06, -0.02), g.P(L + 0.12, e - 0.06, c1), g.P(-0.12, e - 0.06, c1)],
      [g.P(-0.12, hi - 0.06 + T, -0.02), g.P(L + 0.12, hi - 0.06 + T, -0.02), g.P(L + 0.12, e - 0.06 + T, c1), g.P(-0.12, e - 0.06 + T, c1)]);
    g.box(M.post, -0.12, e - 0.2, c1 - 0.03, L + 0.12, e + T - 0.04, c1 + 0.02);
    // Courses of tiles (the past) or ribs (solar) on top, down the slope.
    const rows = Math.max(3, Math.round(c1 / 0.32));
    for (let i = 1; i < rows; i++) {
      const c = (c1 * i) / rows, y = yAt(c) - 0.06 + T;
      g.box(M.roof, -0.12, y - 0.01, c - 0.03, L + 0.12, y + 0.035, c + 0.03);
    }
  },
  anvil({ g, M, it }) {
    const c = it.c;
    g.bevel(M.beam, 0.45, 0, c - 0.22, 0.85, 0.5, c + 0.22, 0.03);
    g.box(M.metal, 0.5, 0.5, c - 0.1, 0.8, 0.6, c + 0.1);
    g.box(M.metal, 0.4, 0.6, c - 0.13, 0.95, 0.74, c + 0.13);
    g.extrudeAB(M.metal, [[0.95, 0.62], [1.18, 0.7], [0.95, 0.74]], c - 0.07, c + 0.07);
    g.rod(M.beam, g.P(0.55, 0.75, c + 0.05), g.P(0.95, 0.78, c + 0.18), 0.02, 4);
  },
  trough({ g, M }) {
    g.bevel(M.stone, 1.4, 0, 0.05, 1.9, 0.5, 0.5, 0.03);
    g.box(M.glass, 1.46, 0.42, 0.11, 1.84, 0.46, 0.44);
  },
  arch({ g, M, style }) {
    // A stone surround in voussoirs round the door. A solar door has a canopy (0.15 to 1.85 along, up to 2.42,
    // 0.85 out): there the surround stands outside it and springs over it.
    const solar = style === 'future';
    const a0 = solar ? 0.0 : 0.32, a1 = solar ? 2.0 : 1.68, spring = solar ? 2.46 : 2.0, R0 = solar ? 0.84 : 0.68, R1 = solar ? 1.0 : 0.86;
    for (const a of [a0, a1 - 0.16]) g.bevel(M.stone, a, 0, 0, a + 0.16, spring, 0.12, 0.02);
    for (let i = 0; i < 7; i++) {
      const t0 = Math.PI - (i / 7) * Math.PI, t1 = Math.PI - ((i + 1) / 7) * Math.PI;
      const P = (t, R) => [1 + Math.cos(t) * R, spring + Math.sin(t) * R * 0.6];
      g.extrudeAB(i % 2 ? M.stone : M.stoneB, [P(t0, R0), P(t1, R0), P(t1, R1), P(t0, R1)], 0, 0.12);
    }
  },
  rose({ g, M, it }) {
    const b = it.b, R = it.r ?? (it.small ? 0.32 : 0.5);
    g.frame(g.P(1, b, 0), g.ua, g.uc, [-g.ub[0], -g.ub[1], -g.ub[2]]);
    g.cyl(M.stone, 0, 0, R + 0.1, -0.02, 0.1, 16);
    g.cyl(M.glass, 0, 0, R - 0.02, 0.1, 0.12, 16);
    for (let i = 0; i < 6; i++) { const t = (i / 6) * Math.PI * 2; g.rod(M.stone, g.P(0, 0.11, 0), g.P(Math.cos(t) * (R - 0.02), 0.11, Math.sin(t) * (R - 0.02)), 0.025, 3); }
    g.cyl(M.cloth, 0, 0, 0.09, 0.1, 0.14, 8);
  },
  forecourt({ g, M, it }) {
    const L = it.len, D = it.deep;
    for (let i = 0; i < Math.round(L / 0.5); i++) for (let j = 0; j < Math.round(D / 0.5); j++) {
      const a0 = (L * i) / Math.round(L / 0.5), a1 = (L * (i + 1)) / Math.round(L / 0.5), c0 = 0.05 + (D * j) / Math.round(D / 0.5), c1 = 0.05 + (D * (j + 1)) / Math.round(D / 0.5);
      g.box((i + j) % 2 ? M.stone : M.stoneB, a0 + 0.015, -0.12, c0 + 0.015, a1 - 0.015, 0.03, c1 - 0.015);
    }
  },
  rails({ g, M, it }) {
    const L = it.len, run = it.run;
    // Two rails down from the gate, on sleepers, and a cradle at their foot.
    for (const a of [L / 2 - 0.45, L / 2 + 0.45]) g.rod(M.metal, g.P(a, 0.06, -0.3), g.P(a, -0.2, run), 0.035, 4);
    for (let c = -0.1; c < run; c += 0.45) g.box(M.beam, L / 2 - 0.65, -0.3 - 0.26 * (c / run), c, L / 2 + 0.65, 0.04 - 0.26 * (c / run), c + 0.16);
    g.bevel(M.post, L / 2 - 0.5, -0.1, run - 0.5, L / 2 + 0.5, 0.12, run - 0.3, 0.02);
  },
  timber({ g, M, it }) {
    const a = it.a;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4 - i; j++) {
      const b = 0.11 + i * 0.2, c = 0.25 + j * 0.24 + i * 0.12;
      g.rod(i % 2 ? M.light : M.beam, g.P(a + 0.05, b, c), g.P(a + 0.85, b, c), 0.1, 6);
    }
    g.box(M.post, a + 0.15, 0, 0.1, a + 0.23, 0.05, 1.5);
    g.box(M.post, a + 0.67, 0, 0.1, a + 0.75, 0.05, 1.5);
  },
  columns({ g, M, it }) {
    // The hall's door: two columns, a lintel and a pediment, on a broad step.
    const [a0, a1] = it.gap;
    for (const a of [a0 - 0.12, a1 + 0.12]) { g.cyl(M.stone, a, 0.25, 0.11, 0, 2.3, 10); g.bevel(M.stoneB, a - 0.16, 2.3, 0.09, a + 0.16, 2.4, 0.41, 0.02); g.bevel(M.stoneB, a - 0.16, 0, 0.09, a + 0.16, 0.12, 0.41, 0.02); }
    g.bevel(M.stone, a0 - 0.3, 2.4, 0, a1 + 0.3, 2.56, 0.45, 0.02);
    g.extrudeAB(M.stone, [[a0 - 0.32, 2.56], [a1 + 0.32, 2.56], [(a0 + a1) / 2, 2.95]], 0, 0.42);
    g.bevel(M.stone, a0 - 0.4, -0.14, 0, a1 + 0.4, 0.04, 0.9, 0.03);
  },
  clock({ g, M, it }) {
    const b = it.b;
    g.frame(g.P(1, b, 0), g.ua, g.uc, [-g.ub[0], -g.ub[1], -g.ub[2]]);
    g.cyl(M.stone, 0, 0, 0.42, -0.02, 0.1, 16);
    g.cyl(M.pale, 0, 0, 0.34, 0.1, 0.13, 16);
    for (let i = 0; i < 12; i++) { const t = (i / 12) * Math.PI * 2; g.box(M.metal, Math.cos(t) * 0.28 - 0.015, 0.13, Math.sin(t) * 0.28 - 0.015, Math.cos(t) * 0.28 + 0.015, 0.15, Math.sin(t) * 0.28 + 0.015); }
    g.rod(M.metal, g.P(0, 0.15, 0), g.P(0.0, 0.15, -0.22), 0.018, 3);
    g.rod(M.metal, g.P(0, 0.16, 0), g.P(0.16, 0.16, 0.05), 0.014, 3);
  },
  arms({ g, M, it }) {
    // An invented device: a shield halved in two colours, a chevron, a star of four points.
    const b = it.b;
    g.extrudeAB(M.cloth, [[0.72, b + 0.4], [1.28, b + 0.4], [1.28, b + 0.08], [1, b - 0.14], [0.72, b + 0.08]], 0.02, 0.07);
    g.extrudeAB(M.cloth2, [[1, b + 0.4], [1.28, b + 0.4], [1.28, b + 0.08], [1, b - 0.14]], 0.07, 0.08);
    g.extrudeAB(M.metal, [[0.76, b + 0.04], [1, b + 0.22], [1.24, b + 0.04], [1.24, b + 0.1], [1, b + 0.28], [0.76, b + 0.1]], 0.08, 0.095);
    g.extrudeAB(M.pale, [[1, b + 0.38], [1.03, b + 0.33], [1.08, b + 0.32], [1.03, b + 0.3], [1, b + 0.25], [0.97, b + 0.3], [0.92, b + 0.32], [0.97, b + 0.33]], 0.08, 0.1);
  },
  chimney({ g, M, it, ctx }) {
    const [cx, y0, cz] = it.o, s = it.thick, top = it.top;
    g.identity();
    g.bevel(it.use === 'smithy' ? M.stone : ctx.tone.wall, cx - s, y0, cz - s, cx + s, top, cz + s, 0.05);
    g.bevel(M.stoneB, cx - s - 0.08, top, cz - s - 0.08, cx + s + 0.08, top + 0.12, cz + s + 0.08, 0.03);
    if (it.use === 'smithy') { g.cyl(M.metal, cx, cz, s * 0.55, top + 0.12, top + 0.45, 8); g.cyl(M.metal, cx, cz, s * 0.75, top + 0.45, top + 0.5, 8); }
    else for (const [sx, sz] of [[-1, -1], [1, 1]]) g.cyl(M.stoneB, cx + sx * s * 0.45, cz + sz * s * 0.45, 0.1, top + 0.12, top + 0.32, 6);
  },
  lantern({ g, M, it, movers, style }) {
    const [cx, y, cz] = it.o, r = it.r;
    g.identity();
    // The lantern room: a low wall, the glass, the lamp inside, a cap and a vane; a rail round the gallery.
    g.cyl(M.wall, cx, cz, r + 0.06, y, y + 0.6, 12);
    // The glass lit from inside (the world turns the beam: places.lantern).
    g.cyl('glassIn', cx, cz, r, y + 0.6, y + 1.75, 12);
    for (let i = 0; i < 6; i++) { const t = (i / 6) * Math.PI * 2; g.rod(M.metal, [cx + Math.cos(t) * r, y + 0.6, cz + Math.sin(t) * r], [cx + Math.cos(t) * r, y + 1.75, cz + Math.sin(t) * r], 0.025, 3); }
    g.blob(M.lamp, cx, y + 1.2, cz, r * 0.45, 2, 0.05);
    g.cyl(style === 'past' ? 'iron' : M.cloth, cx, cz, r + 0.12, y + 1.75, y + 1.85, 12);
    g.cyl(style === 'past' ? 'iron' : M.cloth, cx, cz, r + 0.1, y + 1.85, y + 2.3, 12, 0.08);
    g.rod(M.metal, [cx, y + 2.3, cz], [cx, y + 2.65, cz], 0.02, 4);
    g.blob(M.metal, cx, y + 2.68, cz, 0.06, 1, 0.05);
    movers.push({ kind: 'lantern', at: [cx, y + 1.2, cz], h: 0 });
  },
  bell({ g, M, it }) {
    const [cx, y, cz] = it.o;
    g.identity();
    for (const [sx, sz] of [[-0.28, 0], [0.28, 0]]) g.box(M.post, cx + sx - 0.05, y, cz + sz - 0.05, cx + sx + 0.05, y + 1.5, cz + sz + 0.05);
    g.box(M.beam, cx - 0.36, y + 1.45, cz - 0.07, cx + 0.36, y + 1.57, cz + 0.07);
    g.extrudeAC(M.roof, [[cx - 0.42, cz - 0.3], [cx + 0.42, cz - 0.3], [cx + 0.42, cz + 0.3], [cx - 0.42, cz + 0.3]], y + 1.57, y + 1.63);
    g.cyl('iron', cx, cz, 0.06, y + 1.35, y + 1.45, 6);
    g.cyl(M.metal === 'iron' ? 'acc2' : 'acc3', cx, cz, 0.24, y + 0.95, y + 1.35, 10, 0.12);
  },
  bellgable({ g, M, it, ctx }) {
    const b = it.b;
    if (it.style === 'past') {
      // The front wall rises over the roof into a bell gable: a stepped top and an arched opening with the bell.
      g.extrudeAB(ctx.tone.wall, [[0.3, b - 0.6], [1.7, b - 0.6], [1.7, b + 0.9], [1.35, b + 1.3], [0.65, b + 1.3], [0.3, b + 0.9]], -0.26, 0.02);
      g.box('stone', 0.24, b + 0.9, -0.3, 1.76, b + 0.98, 0.06);
      g.box('stone', 0.6, b + 1.3, -0.3, 1.4, b + 1.38, 0.06);
      // The opening (a dark backing, then the bell in front of it).
      g.extrudeAB('shell', [[0.72, b - 0.1], [1.28, b - 0.1], [1.28, b + 0.5], [1, b + 0.78], [0.72, b + 0.5]], 0.02, 0.03);
      g.frame(g.P(1, b, 0.12), [1, 0, 0], [0, 1, 0], [0, 0, 1]);
      g.cyl('acc2', 0, 0, 0.2, 0.05, 0.45, 10, 0.1);
      g.cyl('iron', 0, 0, 0.04, 0.45, 0.6, 5);
    } else {
      g.box(M.post, 0.62, b - 0.2, -0.1, 0.72, b + 1.6, 0.0);
      g.box(M.post, 1.28, b - 0.2, -0.1, 1.38, b + 1.6, 0.0);
      g.bevel(M.cloth, 0.5, b + 1.6, -0.2, 1.5, b + 1.72, 0.1, 0.03);
      g.frame(g.P(1, b, -0.05), [1, 0, 0], [0, 1, 0], [0, 0, 1]);
      g.cyl('acc3', 0, 0, 0.22, 0.9, 1.35, 10, 0.1);
      g.cyl('metal', 0, 0, 0.03, 1.35, 1.6, 5);
    }
    void M;
  },
  flag({ g, M, it, movers }) {
    const [cx, y, cz] = it.o, H = it.tall;
    g.identity();
    g.cyl(M.stoneB, cx, cz, 0.14, y - 0.05, y + 0.12, 8);
    g.cyl(M.metal, cx, cz, 0.035, y, y + H, 6, 0.025);
    g.blob(M.metal, cx, y + H + 0.04, cz, 0.06, 2, 0.05);
    // The cloth, in two bands, out along x (the world turns it to the wind if it likes: anchor in places.flag).
    const top = y + H - 0.08;
    g.extrudeAC(M.cloth, [[cx + 0.04, cz - 0.01], [cx + 0.95, cz - 0.01], [cx + 0.95, cz + 0.01], [cx + 0.04, cz + 0.01]], top - 0.28, top);
    g.extrudeAC(M.cloth2, [[cx + 0.04, cz - 0.012], [cx + 0.95, cz - 0.012], [cx + 0.95, cz + 0.012], [cx + 0.04, cz + 0.012]], top - 0.56, top - 0.28);
    movers.push({ kind: 'flag', at: [cx, top, cz], h: it.k });
  },
};

/**
 * Where the people of a town house stand to deal, once its furniture is final: [{ kind, keeper, customer }], each
 * of keeper and customer { at: [x, y, z], face: [x, y, z] } (stand at `at`, look at `face`), in world metres.
 *   tavern     'counter': the keeper behind the bar, the customer before it (no counter: at the door)
 *   market     'stall': per stall outside, the seller between the wall and the stall, the buyer before it (on a
 *              street, the stalls inside)
 *   smithy     'forge': the smith before the forge, facing it; the customer behind, watching (no forge: the anvil)
 *   warehouse  'door': the keeper just inside the cargo door, the customer outside it
 */
export function dealsOf({ style, layout, furniture }) {
  const T = style === 'past' ? 0.26 : 0.22, use = layout.use, out = [];
  const pt = (F, a, c, y) => { const [x, z] = F.at(a, c); return [r2(x), r2(y), r2(z)]; };
  const pair = (kind, F, y, a, kc, cc, ka = a, ca = a) => ({
    kind,
    keeper: { at: pt(F, ka, kc, y), face: pt(F, ca, cc, y + 1.5) },
    customer: { at: pt(F, ca, cc, y), face: pt(F, ka, kc, y + 1.5) },
  });
  const piece = (kind) => furniture.find((p) => p.kind === kind && p.side) ?? null;
  const wallDeal = (kind, p, a0, a1, depth, behind) => {
    const F = faceFrame(p.cell[0], p.cell[1], p.cell[2], p.side), y = floorY(p.cell[1]), a = (a0 + a1) / 2;
    // In the wall's own frame c runs out of the building: inside is c < -T.
    if (behind) return pair(kind, F, y, a, -T - 0.17, -T - depth - 0.45);
    // Before it, facing it; the customer waits just inside the door (always on the way in), facing the keeper.
    const keeper = pt(F, a, -T - depth - 0.35, y), h = layout.home;
    const C = h ? faceFrame(h.x, h.l, h.z, h.d) : null, cAt = C ? pt(C, 1, -T - 0.6, floorY(h.l)) : pt(F, a, -T - depth - 0.9, y);
    return { kind, keeper: { at: keeper, face: pt(F, a, -T, y + 1.0) }, customer: { at: cAt, face: [keeper[0], r2(keeper[1] + 1.5), keeper[2]] } };
  };
  const doorDeal = (kind) => {
    const h = layout.home;
    if (!h) return null;
    const F = faceFrame(h.x, h.l, h.z, h.d), y = floorY(h.l);
    const d = pair(kind, F, y, 1, -T - 0.6, 1.0);
    d.customer.at[1] = r2(y - h.drop);
    return d;
  };
  if (use === 'tavern') {
    const p = piece('counter');
    out.push(p ? wallDeal('counter', p, 0.1, 1.9, 0.62, true) : doorDeal('counter'));
  } else if (use === 'market') {
    const stalls = layout.items.filter((i) => i.kind === 'stall');
    for (const it of stalls) {
      const F = { at: (a, c) => [it.o[0] + it.u[0] * a + it.n[0] * c, it.o[2] + it.u[2] * a + it.n[2] * c] };
      const keeperC = it.out >= 0.9 ? it.out - 0.45 : -T - 0.6;
      out.push(pair('stall', F, it.o[1], 1, keeperC, it.out + 0.7 + 0.45));
    }
    if (!stalls.length) { const p = piece('stall'); out.push(p ? wallDeal('stall', p, 0.2, 1.8, 0.72, false) : doorDeal('stall')); }
    // The market's counter (where one buys and sells): the stall nearest its door outside, else the one inside.
    const h = layout.home, near = (it) => (h ? Math.hypot(it.o[0] + it.u[0] - (h.x + 0.5) * CELL, it.o[2] + it.u[2] - (h.z + 0.5) * CELL) : 0);
    const first = [...stalls].sort((p, q) => near(p) - near(q))[0];
    if (first) layout.places.counter = useBox({ at: (a, c) => [first.o[0] + first.u[0] * a + first.n[0] * c, first.o[2] + first.u[2] * a + first.n[2] * c], o: first.o, n: first.n }, 1, 0.95, first.out + 0.35, [0.8, 0.5, 0.55]);
    else {
      const p = piece('stall');
      if (p) { const F = faceFrame(p.cell[0], p.cell[1], p.cell[2], p.side); layout.places.counter = useBox(F, 1, 0.95, -(style === 'past' ? 0.26 : 0.22) - 0.36, [0.8, 0.5, 0.55]); }
    }
  } else if (use === 'smithy') {
    const p = piece('forge'), anvil = layout.items.find((i) => i.kind === 'anvil');
    if (p) out.push(wallDeal('forge', p, 0.3, 1.7, 0.85, false));
    else if (anvil) {
      const F = { at: (a, c) => [anvil.o[0] + anvil.u[0] * a + anvil.n[0] * c, anvil.o[2] + anvil.u[2] * a + anvil.n[2] * c] };
      out.push(pair('forge', F, anvil.o[1], 0.65, anvil.c - 0.5, anvil.c + 0.95));
    } else out.push(doorDeal('forge'));
  } else if (use === 'warehouse') out.push(doorDeal('door'));
  return out.filter(Boolean);
}

/** A town's houses' anchors from the solved buildings: [{ lot, use, front, door, sign, chimney, lantern, stalls, flag }]. */
export const placesOf = (buildings) => buildings.filter((b) => b.town).map((b) => b.town.places);

export { DIR_NAMES, unit };
