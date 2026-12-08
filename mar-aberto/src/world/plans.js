// The yard's book of ready ships: designs one picks whole instead of putting a ship together cell by cell. Pure
// data. A plan is a design like any other (ship.js): it goes on the slip with `ship { plan: id }`, is paid for as
// the difference to what stands there, and can be changed afterwards like anything on the slip.
//
// Every plan passes `flaw` (so: a wheel or a bridge, and an engine), and is listed from the smallest to the
// greatest. `about` is one line a person reads in the book, pt-BR.
//
// The designs are written as runs of stations (BUILD's, 2026-12-05): `ship(stations, adds, parts)`, the stations
// `[width, levels]` from the stern (i = 0) to the bow, each `width` cells across and `levels` deep, centred; each add
// `[kind, i0, i1, level, width]` a cabin ('c') or hull over stations i0..i1; parts as [kind, i, level, j].

import { STARTER } from './ship.js';

const span = (w) => { const j0 = -Math.floor(w / 2); return Array.from({ length: w }, (_, k) => j0 + k); };
function ship(stations, adds = [], parts = []) {
  const cells = {};
  stations.forEach(([w, d], i) => { for (const j of span(w)) for (let l = 0; l < d; l++) cells[`${i},${l},${j}`] = 'h'; });
  for (const [kind, i0, i1, l, w] of adds) for (let i = i0; i <= i1; i++) for (const j of span(w)) cells[`${i},${l},${j}`] = kind;
  return { cells, parts: parts.map(([kind, i, l, j = 0]) => ({ kind, at: [i, l, j] })) };
}

/**
 * The pieces a ship is made of (the person, 2026-12-07: "para facilitar a construção vamos usar partes predefinidas
 * nos navios"): the hull, the deck, a cabin, a bridge, masts and sails, the guns. Each is read off a design with
 * `piecesOf`, so a ship built by hand reads the same as a ready plan and every plan's card can name its pieces.
 */
export const PIECES = [
  { kind: 'hull', name: 'casco' },
  { kind: 'deck', name: 'convés', many: 'conveses' },
  { kind: 'cabin', name: 'cabine' },
  { kind: 'bridge', name: 'ponte de comando' },
  { kind: 'helm', name: 'timão' },
  { kind: 'mast', name: 'mastro e vela' },
  { kind: 'engine', name: 'motor' },
  { kind: 'gun', name: 'canhão', many: 'canhões' },
  { kind: 'harpoonGun', name: 'arpoadeira' },
  { kind: 'davit', name: 'turco do bote' },
];
export const PIECE_BY_KIND = Object.fromEntries(PIECES.map((p) => [p.kind, p]));

/** The pieces a design is made of, in the order of the catalogue: [{ kind, name, n }], only the kinds it has. */
export function piecesOf(design) {
  const cells = design?.cells ?? {}, parts = design?.parts ?? [];
  const stations = new Set();
  let decks = 0, cabin = 0;
  for (const k of Object.keys(cells)) {
    const [i, l] = k.split(',').map(Number);
    if (cells[k] === 'c') cabin++;
    else { stations.add(i); if (l + 1 > decks) decks = l + 1; }
  }
  const count = (kind) => parts.filter((p) => p.kind === kind).length;
  const out = [];
  const put = (kind, n) => { if (n > 0) out.push({ kind, name: PIECE_BY_KIND[kind].name, n }); };
  put('hull', 1);
  put('deck', decks);
  put('cabin', cabin);
  put('bridge', count('bridge'));
  put('helm', count('helm'));
  put('mast', count('mast'));
  put('engine', count('engine'));
  put('gun', count('cannon'));
  put('harpoonGun', count('harpoonGun'));
  put('davit', count('davit'));
  return out;
}

/**
 * A ship built from the predefined pieces, the way the person asked ("para facilitar a construção vamos usar partes
 * predefinidas nos navios"): `compose({ length, beam, decks, cabin, bridge, masts, guns, engines, davit })` → a design
 * of the same shape every other one has. `length` is the hull's stations (4…20), `beam` the cells across (1…4),
 * `decks` the run's levels (1…3), `cabin` the cabin's stations (0…), `bridge` a command bridge over a wheelhouse (a
 * wheel on deck otherwise), `masts`, `guns`, `engines` and a davit. Every composition passes `flaw`, so it can be put
 * on a slip and launched.
 */
export function compose(choice = {}) {
  const n = (v, d, lo, hi) => Math.max(lo, Math.min(hi, Number.isInteger(v) ? v : d));
  const length = n(choice.length, 8, 4, 20), beam = n(choice.beam, 2, 1, 4), decks = n(choice.decks, 1, 1, 3);
  const cabinsWanted = n(choice.cabin, 0, 0, Math.max(0, length - 3));
  const masts = n(choice.masts, 1, 0, 4), guns = n(choice.guns, 0, 0, 6), engines = n(choice.engines, 1, 1, 4);
  const bridge = Boolean(choice.bridge), davit = Boolean(choice.davit);
  const stations = [];
  for (let i = 0; i < length; i++) { const end = Math.min(i, length - 1 - i); stations.push([end === 0 ? Math.max(1, beam - 1) : beam, decks]); }
  const add = [], parts = [];
  const cabins = cabinsWanted > 0 ? cabinsWanted : (bridge ? 1 : 0);
  const ci0 = cabins ? Math.max(1, Math.floor((length - cabins) / 2)) : 0;
  if (cabins) add.push(['c', ci0, ci0 + cabins - 1, decks, Math.min(2, beam)]);
  const top = (i) => (cabins && i >= ci0 && i < ci0 + cabins ? decks : decks - 1);
  const taken = new Set();
  const put = (kind, i, j = 0) => {
    for (let s = 0; s < length; s++) {
      const ii = Math.max(0, Math.min(length - 1, i + (s % 2 ? -1 : 1) * Math.ceil(s / 2)));
      const l = kind === 'engine' ? 0 : top(ii), k = `${ii},${l},${j}`;
      if (taken.has(k)) continue;
      taken.add(k); parts.push({ kind, at: [ii, l, j] }); return true;
    }
    return false;
  };
  // the engine goes on first (every ship has one), then the wheel, then the rest, so no piece is ever lost
  for (let k = 0; k < engines; k++) put('engine', Math.round(1 + ((k + 1) * (length - 2)) / (engines + 1)), 0);
  if (bridge) put('bridge', ci0, 0); else put('helm', length - 2, 0);
  for (let k = 0; k < masts; k++) put('mast', Math.round(1 + ((k + 1) * (length - 2)) / (masts + 1)), 0);
  for (let k = 0; k < guns; k++) put('cannon', 1 + ((k * 2 + 1) % Math.max(2, length - 2)), 0);
  if (davit) put('davit', 0, 0);
  return ship(stations, add, parts.map((p) => [p.kind, p.at[0], p.at[1], p.at[2]]));
}

/** The ops that turn design `from` into design `to`, as the yard's `ship` op takes them: the takes first, then the
 *  puts, so the counts hold at every step. */
export function diffOps(from, to) {
  const ops = [];
  const fc = from?.cells ?? {}, tc = to?.cells ?? {};
  for (const k of Object.keys(fc)) if (!tc[k]) ops.push({ del: k.split(',').map(Number) });
  const key = (p) => `${p.kind}@${p.at.join(',')}`;
  const fp = new Set((from?.parts ?? []).map(key)), tp = new Set((to?.parts ?? []).map(key));
  for (const p of from?.parts ?? []) if (!tp.has(key(p))) ops.push({ unpart: p.at.slice() });
  for (const k of Object.keys(tc)) if (fc[k] !== tc[k]) ops.push({ add: { c: k.split(',').map(Number), kind: tc[k] } });
  for (const p of to?.parts ?? []) if (!fp.has(key(p))) ops.push({ part: { kind: p.kind, at: p.at.slice() } });
  return ops;
}

export const PLANS = [
  { id: 'saveiro', name: 'Saveiro', about: 'O primeiro barco: um mastro, cabine pequena, motor sob a cabine.', design: STARTER },
  {
    id: 'lancha', name: 'Lancha de pesca',
    about: 'Pequena e barata: casinha de comando a meia-nau, convés aberto atrás para a pesca.',
    design: ship([[1, 1], [2, 1], [2, 1], [2, 1], [2, 1], [2, 1], [1, 1]], [['c', 3, 4, 1, 2]],
      [['bridge', 4, 1, 0], ['engine', 3, 0, 0], ['davit', 0, 0, 0]]),
  },
  {
    id: 'cuter', name: 'Cúter',
    about: 'Um mastro bem para trás e duas velas de proa: bolina fino e vai longe só com o vento.',
    design: ship([[1, 1], [2, 1], [2, 1], [2, 1], [2, 1], [2, 1], [2, 1], [1, 1]], [['c', 2, 3, 1, 2]],
      [['helm', 1, 0, 0], ['mast', 4, 0, 0], ['engine', 2, 0, 0], ['davit', 0, 0, 0]]),
  },
  {
    id: 'iate', name: 'Iate',
    about: 'Comprido e esguio, dois mastros e cabine baixa: o mais rápido à vela, pouco porão.',
    design: ship([[1, 1], [2, 1], [2, 1], [3, 1], [3, 1], [3, 1], [3, 1], [3, 1], [2, 1], [2, 1], [1, 1]], [['c', 4, 6, 1, 2]],
      [['helm', 1, 0, 0], ['mast', 7, 0, 0], ['mast', 2, 0, 0], ['engine', 4, 0, 0], ['davit', 0, 0, 0]]),
  },
  {
    id: 'traineira', name: 'Traineira',
    about: 'Barco de trabalho: ponte de comando à ré, castelo de proa alto e convés largo para as redes.',
    design: ship([[2, 1], [3, 1], [3, 1], [3, 1], [3, 1], [3, 1], [3, 2], [3, 2], [2, 2]], [['c', 2, 3, 1, 2]],
      [['bridge', 3, 1, 0], ['engine', 4, 0, 0], ['mast', 5, 0, 0], ['davit', 0, 0, 0]]),
  },
  {
    id: 'rebocador', name: 'Rebocador',
    about: 'Curto, largo e fundo, dois motores e ponte alta: anda contra o vento sem vela nenhuma.',
    design: ship([[2, 1], [3, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [3, 2], [2, 2]], [['c', 3, 5, 2, 2], ['c', 4, 5, 3, 2]],
      [['bridge', 4, 3, 0], ['engine', 3, 0, 0], ['engine', 5, 0, 0], ['davit', 1, 1, 0]]),
  },
  {
    id: 'escuna', name: 'Escuna',
    about: 'Dois mastros, porão fundo em dois conveses: carrega bem e anda bem com qualquer vento.',
    design: ship([[2, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [2, 2], [1, 2]], [['c', 3, 4, 2, 2]],
      [['helm', 1, 1, 0], ['mast', 9, 1, 0], ['mast', 5, 1, 0], ['engine', 6, 0, 0], ['davit', 0, 1, 0]]),
  },
  {
    id: 'vapor', name: 'Vapor de carga',
    about: 'Sem mastros: dois motores, chaminé e ponte sobre a casaria; porões grandes para frete.',
    design: ship([[3, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 3], [3, 3], [2, 3]],
      [['c', 3, 6, 2, 2], ['c', 5, 6, 3, 2]],
      [['bridge', 5, 3, 0], ['engine', 6, 0, 0], ['engine', 8, 0, 0], ['davit', 2, 1, 0]]),
  },
  {
    id: 'paquete', name: 'Paquete',
    about: 'O maior: três conveses, casaria em andares e ponte lá no alto, dois motores e três mastros.',
    design: ship([[3, 3], [4, 3], [4, 3], [5, 3], [5, 3], [5, 3], [5, 3], [5, 3], [5, 3], [5, 3], [5, 3], [5, 3], [5, 3], [5, 3], [5, 3], [5, 3], [5, 3], [4, 3], [4, 4], [3, 4], [2, 4]],
      [['c', 6, 13, 3, 3], ['c', 8, 11, 4, 2], ['c', 10, 11, 5, 2]],
      [['bridge', 10, 5, 0], ['mast', 17, 2, 0], ['mast', 14, 2, 0], ['mast', 3, 2, 0], ['engine', 7, 0, 0], ['engine', 9, 0, 0], ['davit', 1, 2, 0]]),
  },
];

export const PLAN_BY_ID = Object.fromEntries(PLANS.map((p) => [p.id, p]));
