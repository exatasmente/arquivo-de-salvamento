// The ship's collapse: from a design (volume and a few parts) to every choice that makes it one drawn thing.
// Pure and deterministic: whole-number hashing only, no three, runs in Node, in a worker and on the server.
//
//   solveShip(design, { seed }) → {
//     key, seed, i0, i1, decks, stations: { [i]: { wide, top, mid, house } },
//     bow, stern, sheer, rail, colours, rig: { kind, cut, sprit, masts: [{ i, role, k, sails, on }] },
//     uses: { "i,l": use }, living: { "i,l": saloon | galley | chart | berths }, rooms, houses, stairs, doors,
//     deck: { [i]: module }, side: { "i,l": module }, cells: { "i,l,j": { kind, use?, top?, side?, house? } },
//     helm, davit, engines, funnel, stats }
//
// The choices that belong to the whole ship are keyed on what they stand on, so that one cell added changes the
// answer only near it: the bow on the two foremost stations, the stern on the two aftmost, the rig on the masts and
// the wheel, the sheer, rails and colours on the seed alone.
import { BOWS, STERNS, SHEERS, RAILS, COLOURS, USES, USE_APART, DECK, DECK_APART, SIDE, SIDE_APART, HOUSES, rigKind, CUTS } from './rules.js';
import { fnv, mix, seedOf } from '../hash.js';

const cellOf = (k) => k.split(',').map(Number);
const h32 = (seed, ...parts) => mix(seed, ...parts.map((p) => (typeof p === 'number' ? p >>> 0 : fnv(String(p)))));

/** A weighted pick from { id: weight } under a 32-bit hash. */
function pickW(options, hash) {
  const ids = Object.keys(options).filter((k) => options[k] > 0).sort();
  if (!ids.length) return null;
  let total = 0;
  for (const k of ids) total += options[k];
  let r = (hash / 4294967296) * total;
  for (const k of ids) { r -= options[k]; if (r < 0) return k; }
  return ids[ids.length - 1];
}

/**
 * A chain collapse: vars along the ship, each with a domain { id: weight }; neighbours may not hold a pair listed
 * apart. The least open var goes first (ties by its key's hash); its pick is weighted by its own hash; the
 * neighbours lose what no longer fits. If a domain empties, the chain is tried again under another salt, and in
 * the end without the pairs.
 */
export function collapseChain(vars, apart, seed, salt = 0) {
  const bad = new Set(apart.flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]));
  const n = vars.length;
  const ok = (a, b) => !bad.has(`${a}|${b}`);
  for (let tryN = 0; tryN < 6; tryN++) {
    const loose = tryN === 5;
    const dom = vars.map((v) => ({ ...v.dom }));
    const out = new Array(n).fill(null);
    let failed = false;
    const prune = (k, chosen) => {
      if (loose) return;
      for (const m of vars[k].adj ?? [k - 1, k + 1]) {
        if (m < 0 || m >= n || out[m] !== null) continue;
        for (const id of Object.keys(dom[m])) if (!ok(id, chosen)) delete dom[m][id];
        if (!Object.keys(dom[m]).length) failed = true;
      }
    };
    for (let step = 0; step < n && !failed; step++) {
      let best = -1, bc = Infinity, bh = 0;
      for (let k = 0; k < n; k++) {
        if (out[k] !== null) continue;
        const c = Object.keys(dom[k]).length, hh = h32(seed, 'order', vars[k].key, salt + tryN);
        if (c < bc || (c === bc && hh < bh)) { best = k; bc = c; bh = hh; }
      }
      if (bc === 0) { failed = true; break; }
      const id = pickW(dom[best], h32(seed, 'pick', vars[best].key, salt + tryN));
      out[best] = id;
      prune(best, id);
    }
    if (!failed) return out;
  }
  return vars.map((v) => pickW(v.dom, h32(seed, 'pick', v.key, salt)));
}

/** The domain { id: weight } a table allows for a context. */
const domainOf = (table, c) => Object.fromEntries(Object.entries(table).filter(([, r]) => r.when(c)).map(([id, r]) => [id, r.w(c)]));

/** One design's stations, levels and houses, read once. */
export function readDesign(design) {
  const cells = design.cells, keys = Object.keys(cells).sort();
  const hull = new Map(), cab = new Map();   // "i,l" → [j…]
  let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity, decks = 0, high = 0;
  for (const k of keys) {
    const [i, l, j] = cellOf(k), m = cells[k] === 'h' ? hull : cab, kk = `${i},${l}`;
    if (!m.has(kk)) m.set(kk, []);
    m.get(kk).push(j);
    i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
    if (cells[k] === 'h') decks = Math.max(decks, l + 1);
    high = Math.max(high, l + 1);
  }
  const stations = {};
  for (let i = i0; i <= i1; i++) {
    let top = -1, wide = 0, lo = Infinity, hi = -Infinity;
    for (let l = 0; l < 8; l++) {
      const js = hull.get(`${i},${l}`);
      if (!js) continue;
      top = Math.max(top, l);
      const a = Math.min(...js), b = Math.max(...js);
      wide = Math.max(wide, b - a + 1);
      lo = Math.min(lo, a); hi = Math.max(hi, b);
    }
    const cabins = [];
    for (let l = 0; l < 8; l++) if (cab.has(`${i},${l}`)) cabins.push(l);
    stations[i] = { top, wide: Math.max(1, wide), mid: lo + hi, cabins };
  }
  return { cells, keys, hull, cab, i0, i1, j0, j1, decks, high, stations };
}

/** Houses: the cabin cells joined face to face at one level, each a deckhouse. A house is drawn across the deck's
 *  middle, so cabin cells at one station and level are one house even with a gap between them across. */
function housesOf(R) {
  const seen = new Set(), out = [];
  const row = new Map();
  for (const k of R.keys) if (R.cells[k] === 'c') { const [i, l] = cellOf(k), rk = `${i},${l}`; if (!row.has(rk)) row.set(rk, []); row.get(rk).push(k); }
  for (const k of R.keys) {
    if (R.cells[k] !== 'c' || seen.has(k)) continue;
    const [, l] = cellOf(k), group = [], todo = [k];
    seen.add(k);
    while (todo.length) {
      const c = todo.pop(), [i, , j] = cellOf(c);
      group.push(c);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = `${i + di},${l},${j + dj}`;
        if (R.cells[n] === 'c' && !seen.has(n)) { seen.add(n); todo.push(n); }
      }
      for (const n of row.get(`${i},${l}`)) if (!seen.has(n)) { seen.add(n); todo.push(n); }
    }
    group.sort();
    const is = group.map((c) => cellOf(c)[0]);
    out.push({ id: out.length, key: group.join(';'), level: l, i0: Math.min(...is), i1: Math.max(...is), cells: group });
  }
  return out;
}

export function solveShip(design, { seed = 0 } = {}) {
  seed = seedOf(seed);
  const R = readDesign(design);
  const { i0, i1, decks: D, stations: S } = R;
  const N = i1 - i0 + 1;
  const sig = (i) => (S[i] ? `${S[i].wide}.${S[i].top}.${S[i].cabins.join('')}` : '-');
  const parts = (design.parts ?? []).map((p) => ({ kind: p.kind, at: [...p.at] })).sort((a, b) => (a.kind + a.at.join(',')).localeCompare(b.kind + b.at.join(',')));
  const partAt = (kind) => parts.filter((p) => p.kind === kind);

  // ---- the whole ship's choices ----------------------------------------------------------------------------------
  const pickOf = (table, hash, ok = () => true) => pickW(Object.fromEntries(Object.entries(table).filter(([id, r]) => ok(id, r)).map(([id, r]) => [id, r.w])), hash);
  const bow = pickOf(BOWS, h32(seed, 'bow', sig(i1), sig(i1 - 1)), (id, r) => N >= r.min);
  const stern = pickOf(STERNS, h32(seed, 'stern', sig(i0), sig(i0 + 1)), (id, r) => N >= r.min);
  const sheer = h32(seed, 'sheer') % SHEERS.length;
  const rail = pickOf(RAILS, h32(seed, 'rail', D > 1 ? 1 : 0), (id, r) => !(r.maxDecks && D > r.maxDecks));
  const colours = {};
  for (const [k, list] of Object.entries(COLOURS)) colours[k] = list[h32(seed, 'colour', k) % list.length];
  // a dark hull wants a pale boot-top; a pale one any
  if (['#1f3a5f', '#2f5d4a', '#7a2f2a', '#20242c', '#3f6f8f'].includes(colours.top) && colours.boot === '#ffffff') colours.trim = '#f6efe0';

  // the wheel: open on deck (helm), or under a roof in a cabin made the command bridge (bridge)
  const helmP = partAt('helm')[0] ?? partAt('bridge')[0] ?? null, helmI = helmP ? helmP.at[0] : null;
  const mastsP = partAt('mast').sort((a, b) => b.at[0] - a.at[0]);
  const mastI = mastsP.map((p) => p.at[0]);
  const kind = rigKind(mastI, helmI, i1, i0);
  const cut = kind === 'none' ? null : pickOf(CUTS, h32(seed, 'cut', mastI.length));
  const sprit = kind !== 'none' && (BOWS[bow].sprit || kind === 'cutter' || (kind === 'schooner' && N >= 7));
  const roles = { none: [], sloop: ['main'], cutter: ['main'], ketch: ['main', 'mizzen'], yawl: ['main', 'mizzen'], schooner: mastI.length === 2 ? ['fore', 'main'] : ['fore', 'main', 'mizzen', 'jigger'].slice(0, mastI.length) };
  const heights = { main: 1, fore: kind === 'schooner' && mastI.length === 2 ? 0.9 : 0.96, mizzen: kind === 'ketch' ? 0.74 : kind === 'yawl' ? 0.5 : 0.96, jigger: 0.9 };
  const masts = mastsP.map((p, n) => {
    const role = roles[kind][n] ?? 'main';
    const sails = [role];
    if (n === 0) sails.unshift(...(kind === 'cutter' || sprit ? ['staysail', 'jib'] : ['jib']));
    if (cut === 'gaff' && role === 'main' && N >= 7) sails.push('topsail');
    return { i: p.at[0], at: p.at, role, k: heights[role], sails, on: null };
  });
  const rig = { kind, cut, sprit, masts };

  // ---- what each compartment of the hull is for ---------------------------------------------------------------------
  const engines = partAt('engine').map((p) => p.at[0]);
  const ctxUse = (i, l) => ({
    engine: l === 0 && engines.includes(i), under: l === S[i].top && S[i].cabins.includes(l + 1), top: l === S[i].top,
    low: D > 1 && l === 0, fore: i === i1, aft: i === i0 && N >= 4, decks: D, wide: S[i].wide, long: N,
  });
  const uses = {};
  for (let l = 0; l < D; l++) {
    const chain = [];
    for (let i = i1; i >= i0; i--) if (R.hull.has(`${i},${l}`)) chain.push({ key: `use:${i},${l}`, i, dom: domainOf(USES, ctxUse(i, l)) });
    // runs that break (a raised part) are their own chains: neighbours only along a run
    for (let a = 0; a < chain.length; a++) chain[a].adj = [a - 1, a + 1].filter((b) => b >= 0 && b < chain.length && Math.abs(chain[b].i - chain[a].i) === 1);
    const got = collapseChain(chain, USE_APART, seed, l * 7);
    chain.forEach((v, a) => { uses[`${v.i},${l}`] = got[a] ?? 'hold'; });
  }

  // ---- the rooms: runs of stations at one level that are for the same thing ----------------------------------------
  const group = (u) => (u === 'living' ? 'living' : u);
  const rooms = [];
  const roomAt = {};
  for (let l = 0; l < D; l++) {
    let cur = null;
    for (let i = i1; i >= i0; i--) {
      const u = uses[`${i},${l}`];
      if (!u) { cur = null; continue; }
      if (cur && cur.use === group(u) && cur.i0 === i + 1) cur.i0 = i;
      else { cur = { id: rooms.length, level: l, i0: i, i1: i, use: group(u) }; rooms.push(cur); }
      roomAt[`${i},${l}`] = cur.id;
    }
  }
  // a room of one station (1.8 m, a way down and its landing fill it) joins the room beside it on its level, unless
  // it is the engine's: one walks into it from the longer room, by that room's way down
  for (let pass = 0; pass < 2; pass++) for (const r of rooms) {
    if (r.gone || r.i0 !== r.i1 || r.use === 'engine') continue;
    const by = [r.i0 + 1, r.i0 - 1].map((i) => roomAt[`${i},${r.level}`]).filter((id) => id !== undefined && !rooms[id].gone && rooms[id].use !== 'engine');
    if (!by.length) continue;
    const n = rooms[by.reduce((a, b) => (rooms[b].i1 - rooms[b].i0 > rooms[a].i1 - rooms[a].i0 ? b : a))];
    n.i0 = Math.min(n.i0, r.i0); n.i1 = Math.max(n.i1, r.i1);
    uses[`${r.i0},${r.level}`] = n.use === 'living' ? 'living' : n.use;
    roomAt[`${r.i0},${r.level}`] = n.id;
    r.gone = true;
  }
  // (an engine's room of one station takes the next station of the room beside it, or the whole of it when that is
  // short: two stations, room for the engine and a way down beside it)
  for (const r of rooms) {
    if (r.gone || r.i0 !== r.i1 || r.use !== 'engine') continue;
    const by = [r.i0 + 1, r.i0 - 1].map((i) => [i, roomAt[`${i},${r.level}`]]).filter(([, id]) => id !== undefined && !rooms[id].gone && rooms[id].use !== 'engine');
    if (!by.length) continue;
    const [i, id] = by.reduce((a, b) => (rooms[b[1]].i1 - rooms[b[1]].i0 > rooms[a[1]].i1 - rooms[a[1]].i0 ? b : a)), n = rooms[id];
    const take = n.i1 - n.i0 >= 2 ? [i] : Array.from({ length: n.i1 - n.i0 + 1 }, (_, k) => n.i0 + k);
    for (const t of take) { uses[`${t},${r.level}`] = 'engine'; roomAt[`${t},${r.level}`] = r.id; }
    r.i0 = Math.min(r.i0, ...take); r.i1 = Math.max(r.i1, ...take);
    if (take.length === n.i1 - n.i0 + 1) n.gone = true; else if (i === n.i0) n.i0++; else n.i1--;
  }
  if (rooms.some((r) => r.gone)) {
    const kept = rooms.filter((r) => !r.gone), idOf = new Map(kept.map((r, k) => [r.id, k]));
    for (const k of Object.keys(roomAt)) roomAt[k] = idOf.get(roomAt[k]);
    kept.forEach((r, k) => { r.id = k; });
    rooms.length = 0; rooms.push(...kept);
  }
  // the living spaces, station by station: berths forward, the galley by the way down, a chart table, the saloon
  const living = {};
  for (const r of rooms) {
    if (r.use !== 'living') continue;
    for (let i = r.i1; i >= r.i0; i--) {
      const under = S[i].cabins.includes(r.level + 1) && S[i].top === r.level;
      let v;
      if (r.i1 === r.i0) v = 'saloon';
      else if (i === r.i1 && !under) v = 'berths';
      else if (i === r.i0) v = h32(seed, 'galley', i, r.level) % 3 ? 'galley' : 'chart';
      else v = under ? 'saloon' : ['berths', 'saloon', 'chart'][h32(seed, 'live', i, r.level) % 3];
      living[`${i},${r.level}`] = v;
    }
  }

  // ---- houses --------------------------------------------------------------------------------------------------------
  const houses = housesOf(R);
  for (const h of houses) {
    const onHull = h.cells.every((c) => { const [i, l] = cellOf(c); return S[i].top === l - 1; });
    const helmOn = helmP && h.cells.includes(helmP.at.join(',')) ? true : false;
    const allowed = Object.fromEntries(Object.entries(HOUSES).filter(([id, r]) => (id === 'trunk' ? onHull && D === 1 : true) && (!r.helm || helmOn)).map(([id, r]) => [id, r.w]));
    // a small boat's first cabin is a trunk (one stands in the hull under its raised roof); a wheel on a roof is a wheelhouse
    h.style = helmOn ? 'wheel' : onHull && D === 1 ? 'trunk' : pickW(allowed, h32(seed, 'house', h.key)) ?? 'house';
    h.onHull = onHull;
    h.helm = helmOn;
    h.under = houses.find((o) => o !== h && o.level === h.level - 1 && o.cells.some((c) => { const [i, , j] = cellOf(c); return h.cells.some((d) => { const [i2, , j2] = cellOf(d); return i2 === i && j2 === j; }); }))?.id ?? null;
  }
  const houseAt = {};   // "i,l" → house id (the house at that level covering station i)
  for (const h of houses) for (const c of h.cells) { const [i, l] = cellOf(c); houseAt[`${i},${l}`] = h.id; }

  // ---- the ways in: from the helm on deck to every deck, house and room --------------------------------------------
  const stairs = [], doors = [];
  const deckFree = (i) => S[i] && houseAt[`${i},${S[i].top + 1}`] === undefined;
  const mastOn = new Set(masts.map((m) => m.i)), davitP = partAt('davit')[0] ?? null;
  const busyDeck = (i) => mastOn.has(i) || i === helmI || (davitP && davitP.at[0] === i);
  const companion = new Set();
  // breaks in the deck (a raised poop or forecastle): a ladder up from the lower deck, on its side of the break
  for (let i = i1; i > i0; i--) {
    const a = S[i], b = S[i - 1];
    if (a.top === b.top) continue;
    const lowI = a.top < b.top ? i : i - 1, highI = lowI === i ? i - 1 : i;
    stairs.push({ kind: 'break', i: lowI, toward: highI > lowI ? 1 : -1, from: S[lowI].top, to: S[highI].top, deck: true });
  }
  // each house: a door from the deck at its aft end (or forward, or a side), and for a house on a house, a stair inside
  for (const h of houses) {
    if (h.under !== null) { stairs.push({ kind: 'house', house: h.under, up: h.id, i: h.i0, from: h.level - 1, to: h.level }); continue; }
    const aft = h.i0 - 1, fwd = h.i1 + 1;
    const free = (i) => S[i] && S[i].top === h.level - 1 && deckFree(i);
    // a trunk's steps go down from its door to the room under it: not against a bulkhead with a door in it
    const below = (i) => roomAt[`${i},${h.level - 1}`];
    const walled = (end, out) => h.style === 'trunk' && below(end) !== undefined && below(out) !== undefined && below(out) !== below(end);
    const face = free(aft) && !walled(h.i0, aft) ? 'aft' : free(fwd) && !walled(h.i1, fwd) ? 'fore' : free(aft) ? 'aft' : free(fwd) ? 'fore' : 'side';
    doors.push({ house: h.id, face, i: face === 'fore' ? h.i1 : h.i0, level: h.level });
  }
  // the deck in front of each house door is kept clear: nothing stands there but a way down to one side
  const landing = new Set(doors.filter((d) => d.house !== undefined && d.face !== 'side').map((d) => (d.face === 'aft' ? houses[d.house].i0 - 1 : houses[d.house].i1 + 1)));
  // each room: from a house standing on it, else down a companion through the deck over it, else up from below
  for (const r of rooms) {
    let done = false;
    for (let i = r.i0; i <= r.i1 && !done; i++) {
      if (S[i].top !== r.level) continue;
      const hid = houseAt[`${i},${r.level + 1}`];
      if (hid === undefined) continue;
      const h = houses[hid];
      // a one-station house has room for a steep ladder down one side only when it is two cells wide or more
      if (h.style !== 'trunk' && h.i1 === h.i0 && new Set(h.cells.map((c) => cellOf(c)[2])).size < 2) continue;
      stairs.push({ kind: h.style === 'trunk' ? 'trunk' : 'house', house: hid, i: h.style === 'trunk' ? h.i0 : i, from: r.level, to: r.level + 1, room: r.id });
      done = true;
    }
    if (done) continue;
    const cands = [];
    for (let i = r.i0; i <= r.i1; i++) if (S[i].top === r.level && deckFree(i) && !busyDeck(i) && i !== i1) cands.push(i);
    if (!cands.length) for (let i = r.i0; i <= r.i1; i++) if (S[i].top === r.level && deckFree(i) && !busyDeck(i)) cands.push(i);
    if (cands.length) {
      const i = cands.sort((a, b) => (landing.has(a) - landing.has(b)) || h32(seed, 'comp', a, r.level) - h32(seed, 'comp', b, r.level))[0];
      companion.add(i);
      stairs.push({ kind: 'companion', i, from: r.level, to: r.level + 1, room: r.id, ...(landing.has(i) ? { side: h32(seed, 'side', i) % 2 ? 1 : -1 } : {}) });
      continue;
    }
    // reached through a bulkhead door from a neighbour at the same level, or by a ladder from the room above
    const above = [];
    for (let i = r.i0; i <= r.i1; i++) if (roomAt[`${i},${r.level + 1}`] !== undefined) above.push(i);
    if (above.length) {
      const i = above.sort((a, b) => h32(seed, 'lad', a, r.level) - h32(seed, 'lad', b, r.level))[0];
      stairs.push({ kind: 'ladder', i, from: r.level, to: r.level + 1, room: r.id, upper: roomAt[`${i},${r.level + 1}`] });
    }
  }
  // doors in every bulkhead between two rooms side by side at one level
  for (const r of rooms) {
    const n = roomAt[`${r.i0 - 1},${r.level}`];
    if (n !== undefined) doors.push({ bulkhead: true, level: r.level, i: r.i0, between: [r.id, n] });
  }

  // ---- the engine's smoke and its propeller -------------------------------------------------------------------------
  let funnel = null;
  if (engines.length) {
    const e = engines[0], small = D === 1 && Math.max(...Object.values(S).map((s) => s.wide)) < 3 && N < 8;
    if (small) funnel = { kind: 'exhaust', i: i0 };
    else {
      const order = [e, e - 1, e + 1, e - 2, e + 2].filter((i) => S[i]);
      const i = order.find((i) => !busyDeck(i) && !companion.has(i) && !landing.has(i)) ?? e;
      funnel = { kind: 'funnel', i, onHouse: houseAt[`${i},${S[i].top + 1}`] ?? null };
    }
  }

  // ---- the deck, station by station ------------------------------------------------------------------------------------
  const deckChain = [];
  for (let i = i1; i >= i0; i--) {
    const c = {
      house: !deckFree(i), mast: mastOn.has(i), helm: i === helmI, davit: davitP?.at[0] === i, companion: companion.has(i),
      funnel: funnel?.kind === 'funnel' && funnel.i === i, landing: landing.has(i), bow: i === i1, stern: i === i0, below: group(uses[`${i},${S[i].top}`] ?? 'hold'), wide: S[i].wide, decks: D,
    };
    deckChain.push({ key: `deck:${i}`, i, dom: domainOf(DECK, c) });
  }
  const deckGot = collapseChain(deckChain, DECK_APART, seed, 101);
  const deck = {};
  deckChain.forEach((v, a) => { deck[v.i] = deckGot[a] ?? 'plain'; });

  // ---- the sides: planking, portholes, cargo ports ----------------------------------------------------------------------
  const side = {};
  for (let l = 0; l < D; l++) {
    const chain = [];
    for (let i = i1; i >= i0; i--) {
      if (!R.hull.has(`${i},${l}`)) continue;
      // a level is dry for windows from the second level up, and on a one-level hull for the part above the deck's beams
      const c = { dry: l >= 1, use: group(uses[`${i},${l}`]), decks: D, level: l, wide: S[i].wide };
      chain.push({ key: `side:${i},${l}`, i, dom: domainOf(SIDE, c) });
    }
    for (let a = 0; a < chain.length; a++) chain[a].adj = [a - 1, a + 1].filter((b) => b >= 0 && b < chain.length && Math.abs(chain[b].i - chain[a].i) === 1);
    const got = collapseChain(chain, SIDE_APART, seed, 200 + l);
    chain.forEach((v, a) => { side[`${v.i},${l}`] = got[a] ?? 'plain'; });
  }

  // ---- per cell, for whoever wants it so ---------------------------------------------------------------------------
  const cells = {};
  for (const k of R.keys) {
    const [i, l] = cellOf(k);
    if (R.cells[k] === 'h') cells[k] = { kind: 'h', use: uses[`${i},${l}`], living: living[`${i},${l}`], side: side[`${i},${l}`], top: l === S[i].top && deckFree(i) ? deck[i] : null };
    else cells[k] = { kind: 'c', house: houseAt[`${i},${l}`] };
  }

  const stationsOut = {};
  for (let i = i0; i <= i1; i++) stationsOut[i] = { wide: S[i].wide, top: S[i].top, mid: S[i].mid, cabins: S[i].cabins, house: houseAt[`${i},${S[i].top + 1}`] ?? null };
  const key = `${seed}|${R.keys.map((k) => k + R.cells[k]).join(';')}|${parts.map((p) => p.kind + p.at.join(',')).join(';')}`;
  return {
    key, seed, i0, i1, decks: D, high: R.high, stations: stationsOut,
    bow, stern, sheer, rail, colours, rig,
    uses, living, rooms, houses: houses.map(({ cells: hc, ...h }) => ({ ...h, cells: hc })), stairs, doors, deck, side, cells,
    helm: helmP ? { i: helmP.at[0], at: helmP.at, house: houseAt[`${helmP.at[0]},${helmP.at[1]}`] ?? null, bridge: helmP.kind === 'bridge' } : null,
    davit: davitP ? { i: davitP.at[0], at: davitP.at } : null,
    engines: engines.map((i) => ({ i })), funnel,
    stats: { stations: N, rooms: rooms.length, houses: houses.length, stairs: stairs.length },
  };
}

/** Every room, house and deck reached from the helm, walking the solution's ways (for the tests). */
export function reached(sol) {
  const seen = new Set(['deck']);
  const edges = [];
  for (const s of sol.stairs) {
    if (s.kind === 'break') continue;   // decks at two heights joined by a ladder: one deck
    if (s.kind === 'companion') edges.push(['deck', `room:${s.room}`]);
    else if (s.kind === 'ladder') edges.push([`room:${s.upper}`, `room:${s.room}`]);
    else if (s.kind === 'trunk' || (s.kind === 'house' && s.room !== undefined)) edges.push([`house:${s.house}`, `room:${s.room}`]);
    else if (s.kind === 'house') edges.push([`house:${s.house}`, `house:${s.up}`]);
  }
  for (const d of sol.doors) {
    if (d.bulkhead) edges.push([`room:${d.between[0]}`, `room:${d.between[1]}`]);
    else if (d.break) edges.push(['deck', `room:${d.room}`]);
    else edges.push(['deck', `house:${d.house}`]);
  }
  for (let again = true; again;) {
    again = false;
    for (const [a, b] of edges) {
      if (seen.has(a) && !seen.has(b)) { seen.add(b); again = true; }
      if (seen.has(b) && !seen.has(a)) { seen.add(a); again = true; }
    }
  }
  const all = ['deck', ...sol.rooms.map((r) => `room:${r.id}`), ...sol.houses.map((h) => `house:${h.id}`)];
  return { seen, missing: all.filter((k) => !seen.has(k)) };
}
