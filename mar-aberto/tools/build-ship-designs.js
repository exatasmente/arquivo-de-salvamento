// The ship lab's designs (tools/build-lab-ship.js) and the tests' great ships, in a module node can load too.
//   build(stations [[width, depth]…], cabins [[i, l, width, j0?]…], parts [[kind, i, l, j?]…]) → design
//   DESIGNS: name → { label, d() }; GREAT: the three great ships the yard's limit used to refuse (about 180, 580 and
//   950 cells), for the tests and the lab's timings. SPAN: how far the lab's random designs go (its own, not a limit).
import { STARTER } from '../src/world/ship.js';
import { PLANS } from '../src/world/plans.js';

export const SPAN = { long: 14, wide: 4, high: 5 };

export function build(stations, cabins = [], parts = []) {
  const cells = {};
  stations.forEach(([w, h], i) => { const j0 = -Math.floor(w / 2); for (let j = j0; j < j0 + w; j++) for (let l = 0; l < h; l++) cells[`${i},${l},${j}`] = 'h'; });
  for (const [i, l, w, j0 = -Math.floor(w / 2)] of cabins) for (let j = j0; j < j0 + w; j++) cells[`${i},${l},${j}`] = 'c';
  return { cells, parts: parts.map(([kind, i, l, j = 0]) => ({ kind, at: [i, l, j] })) };
}

/** A great hull: n stations, w wide and d deep amidships, tapering over `taper` stations at each end; a house of
 *  `house` stations on deck aft with the wheel in it, masts every few stations, `engines` engines below. */
function great(n, w, d, { taper = 3, house = 3, masts = 3, engines = 1, davit = true } = {}) {
  const st = [];
  for (let i = 0; i < n; i++) {
    const e = Math.min(i, n - 1 - i), k = Math.min(1, (e + 1) / (taper + 1));
    st.push([Math.max(2, Math.round((w * k) / 2) * 2), Math.max(1, Math.min(d, Math.round(d * k * k)))]);
  }
  const top = (i) => st[i][1] - 1;
  const cabins = [];
  for (let i = 1; i <= house; i++) cabins.push([i, top(i) + 1, 2, -1]);
  const parts = [['helm', 1, top(1) + 1, 0]];
  const gap = Math.max(2, Math.floor((n - house - 3) / masts));
  for (let k = 0; k < masts; k++) { const i = n - 3 - k * gap; if (i > house + 1) parts.push(['mast', i, top(i), 0]); }
  for (let k = 0; k < engines; k++) parts.push(['engine', house + 2 + k * 2, 0, 0]);
  if (davit) parts.push(['davit', 0, top(0), 0]);
  return build(st, cabins, parts);
}

export const DESIGNS = {
  starter: { label: 'o primeiro barco', d: () => structuredClone(STARTER) },
  cutter: { label: 'cúter', d: () => build([[1, 1], [2, 1], [2, 1], [2, 1], [2, 1], [2, 1], [1, 1]], [[1, 1, 2], [2, 1, 2]], [['helm', 0, 0], ['mast', 3, 0], ['engine', 2, 0]]) },
  ketch: { label: 'queche', d: () => build([[1, 1], [2, 1], [2, 1], [2, 1], [2, 1], [2, 1], [2, 1], [2, 1], [1, 1]], [[3, 1, 2], [4, 1, 2]], [['helm', 1, 0], ['mast', 6, 0], ['mast', 2, 0], ['davit', 0, 0], ['engine', 3, 0]]) },
  schooner: { label: 'escuna com motor', d: () => build([[2, 2], [2, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [2, 2], [1, 2]], [[3, 2, 1, 0], [4, 2, 1, 0]], [['helm', 1, 1], ['mast', 8, 1], ['mast', 5, 1], ['engine', 3, 0], ['davit', 0, 1]]) },
  trader: { label: 'cargueiro largo', d: () => build([[3, 3], [4, 3], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [3, 2], [2, 2]], [[1, 3, 2]], [['helm', 1, 3, 0], ['mast', 6, 1], ['engine', 3, 0], ['davit', 3, 1, 1]]) },
  slim: { label: 'esguio', d: () => build([[1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1]], [[3, 1, 1, 0], [4, 1, 1, 0]], [['helm', 1, 0], ['mast', 5, 0], ['mast', 0, 0], ['engine', 3, 0]]) },
  largest: { label: 'grande (14×4)', d: () => build([[3, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [3, 3], [2, 3]], [[1, 3, 2], [2, 3, 2], [1, 4, 2]], [['helm', 1, 4, 0], ['mast', 12, 2], ['mast', 9, 2], ['mast', 6, 2], ['mast', 3, 2], ['engine', 5, 0], ['engine', 7, 0], ['davit', 0, 2]]) },
  great1: { label: 'enorme 20×6', d: () => great(20, 6, 3, { taper: 7, masts: 3 }) },
  great2: { label: 'enorme 30×6, 7 conveses', d: () => great(30, 6, 7, { taper: 10, masts: 4, engines: 2, house: 3 }) },
  great3: { label: 'enorme 50×8', d: () => great(50, 8, 4, { taper: 15, masts: 4, engines: 2, house: 4 }) },
};
export const GREAT = ['great1', 'great2', 'great3'];
// the yard's book of ready ships (src/world/plans.js), each as `plan-<id>`
for (const p of PLANS) DESIGNS[`plan-${p.id}`] = { label: p.name, d: () => structuredClone(p.design) };
