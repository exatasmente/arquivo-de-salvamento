// Rooms nobody can reach. Over a few hundred random designs the game accepts (flaw() in src/world/ship.js), every
// room and every deckhouse is either reached walking from the helm (on the walk's grid, built afresh here from the
// drawn ship) or listed in shipIssues(), with its cells; and the share listed stays small. Two kinds of design: odd
// ones, put together at random (narrow hulls one cell wide, cabins dropped anywhere, levels stacked up), and ones
// like those built on purpose (a hull two to four wide tapering at the ends, a raised end, a house or two on deck,
// the helm aft). The shares are printed, and held under a ceiling so the mending does not quietly get worse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solveShip, shipIssues, drawShip, shipNav } from '../src/build/ship/index.js';
import { flaw } from '../src/world/ship.js';

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** An odd design: random stations one to four wide and one to three deep, cabins dropped on top anywhere, parts anywhere. */
function oddShip(seed) {
  const r = rng(seed), pick = (n) => Math.floor(r() * n);
  for (let tries = 0; tries < 50; tries++) {
    const N = 3 + pick(12), W = 1 + pick(4), D = 1 + pick(3), cells = {}, tops = [];
    for (let i = 0; i < N; i++) {
      const end = Math.min(i, N - 1 - i), w = Math.max(1, Math.min(W, end === 0 ? W - 1 - pick(2) : W - (r() < 0.3 ? 1 : 0)));
      const d = Math.max(1, D - (end === 0 && r() < 0.4 ? 1 : 0));
      const j0 = -Math.floor(w / 2) + (r() < 0.1 ? 1 : 0) * (r() < 0.5 ? 1 : -1);
      for (let j = j0; j < j0 + w; j++) { for (let l = 0; l < d; l++) cells[`${i},${l},${j}`] = 'h'; tops.push([i, d - 1, j]); }
    }
    const nc = pick(Math.max(1, Math.floor((N * W) / 3)));
    for (let k = 0; k < nc; k++) { const [i, l, j] = tops[pick(tops.length)]; let ll = l + 1; while (cells[`${i},${ll},${j}`]) ll++; if (ll - l <= 2) cells[`${i},${ll},${j}`] = 'c'; }
    const top = (i, j) => { let l = -1; while (cells[`${i},${l + 1},${j}`]) l++; return l; };
    const cols = [...new Set(Object.keys(cells).map((k) => { const [i, , j] = k.split(',').map(Number); return `${i},${j}`; }))].map((s) => s.split(',').map(Number));
    const used = new Set(), parts = [];
    const put = (kind, deck) => { for (let g = 0; g < 20; g++) { const [i, j] = cols[pick(cols.length)]; const at = deck ? [i, top(i, j), j] : [i, 0, j]; if (!deck && cells[at.join(',')] !== 'h') continue; if (used.has(at.join(','))) continue; used.add(at.join(',')); parts.push({ kind, at }); return; } };
    put('helm', true);
    for (let m = pick(4); m > 0; m--) put('mast', true);
    if (r() < 0.4) put('engine', false);
    if (r() < 0.3) put('davit', true);
    const d = { cells, parts };
    if (!flaw(d)) return d;
  }
  return null;
}

/** A design like one built on purpose: a hull two to four wide tapering at the ends, maybe a raised end, houses on deck. */
function yardShip(seed) {
  const r = rng(seed * 7919 + 13), pick = (n) => Math.floor(r() * n);
  for (let t = 0; t < 50; t++) {
    const N = 4 + pick(11), W = 2 + pick(3), D = 1 + pick(3), cells = {};
    const raiseAft = r() < 0.35 ? 1 + pick(2) : 0, raiseFore = r() < 0.3 ? 1 : 0;
    for (let i = 0; i < N; i++) {
      const end = Math.min(i, N - 1 - i), w = end === 0 ? Math.max(1, W - 1) : W;
      let d = D; if (i < raiseAft) d += 1; if (i >= N - raiseFore) d += 1;
      const j0 = -Math.floor(w / 2);
      for (let j = j0; j < j0 + w; j++) for (let l = 0; l < d; l++) cells[`${i},${l},${j}`] = 'h';
    }
    const top = (i, j) => { let l = -1; while (cells[`${i},${l + 1},${j}`]) l++; return l; };
    for (let h = pick(3); h > 0; h--) { const len = 1 + pick(3), i0 = 1 + pick(Math.max(1, N - len - 1)); for (let i = i0; i < Math.min(N - 1, i0 + len); i++) { const l = top(i, 0); if (l >= 0) cells[`${i},${l + 1},0`] = 'c'; } }
    const parts = [], used = new Set();
    const put = (kind, i, j = 0) => { const l = top(i, j), at = [i, kind === 'engine' ? 0 : l, j], k = at.join(','); if (used.has(k) || l < 0) return; used.add(k); parts.push({ kind, at }); };
    put('helm', pick(2));
    for (let m = 1 + pick(3); m > 0; m--) put('mast', 2 + pick(Math.max(1, N - 3)));
    if (r() < 0.4) put('engine', 1 + pick(Math.max(1, N - 2)));
    const d = { cells, parts };
    if (!flaw(d)) return d;
  }
  return null;
}

/** Walks a solved design afresh: what one reaches from the helm (or, if nothing at the wheel can be stood on, from where one boards). */
function walked(design, sol) {
  const r = drawShip(design, sol, { low: true, part: 'exterior' }), L = r.lines;
  const nav = shipNav(design, sol, { lines: L, anchors: r.anchors });
  let got = r.anchors.helm ? nav.reach(r.anchors.helm.at) : { areas: new Set() };
  if (!got.areas.size) { const z = r.anchors.gaps[0].z, x = Math.max(0, L.deckHalf(z) - 0.5); got = nav.reach([x, L.deckY(z) + L.camberAt(z, x), z]); }
  return { nav, got };
}

function check(kind, make, count, ceiling) {
  let ships = 0, rooms = 0, houses = 0, listedR = 0, listedH = 0, withIssue = 0, ms = 0;
  for (let k = 0; k < count; k++) {
    const d = make(k);
    if (!d) continue;
    ships++;
    const t0 = performance.now();
    const sol = solveShip(d, { seed: k });
    ms += performance.now() - t0;
    const { nav, got } = walked(d, sol);
    const issues = sol.issues;
    const lostR = new Set(issues.filter((q) => q.room !== undefined).map((q) => q.room));
    const lostH = new Set(issues.filter((q) => q.house !== undefined).map((q) => q.house));
    for (const room of nav.plan.rooms) {
      if (room.void) continue;
      rooms++;
      assert.ok(got.rooms.has(room.id) || lostR.has(room.id), `${kind} ${k}: room ${room.id} neither reached nor listed`);
      // (and what is listed is not reached: the list says no more than is so)
      assert.ok(!(got.rooms.has(room.id) && lostR.has(room.id)), `${kind} ${k}: room ${room.id} reached and listed`);
    }
    for (const h of sol.houses) {
      if (h.style === 'trunk') continue;
      houses++;
      assert.ok(got.houses.has(h.id) || lostH.has(h.id), `${kind} ${k}: house ${h.id} neither reached nor listed`);
      assert.ok(!(got.houses.has(h.id) && lostH.has(h.id)), `${kind} ${k}: house ${h.id} reached and listed`);
    }
    for (const q of issues) {
      assert.equal(q.kind, 'unreachable');
      assert.ok(q.cells.length > 0 && q.cells.every((c) => design(d, c)), `${kind} ${k}: an issue's cells are the design's`);
    }
    listedR += lostR.size; listedH += lostH.size;
    if (issues.length) withIssue++;
  }
  const shareR = listedR / rooms, shareH = listedH / houses;
  console.log(`${kind}: ${ships} designs, ${withIssue} with something listed; rooms listed ${listedR}/${rooms} (${(shareR * 100).toFixed(1)}%), houses ${listedH}/${houses} (${(shareH * 100).toFixed(1)}%); solve ${(ms / ships).toFixed(0)} ms a design`);
  assert.ok(shareR <= ceiling.rooms, `${kind}: ${(shareR * 100).toFixed(1)}% of the rooms listed`);
  assert.ok(shareH <= ceiling.houses, `${kind}: ${(shareH * 100).toFixed(1)}% of the houses listed`);
}
const design = (d, [i, l, j]) => d.cells[`${i},${l},${j}`] !== undefined;

test('designs like those built on purpose: every room and house reached, or listed', () => {
  // (measured 2026-12-04: rooms 4.0%, houses 14.3%; 2026-12-05, with a person and a half under every deck, the
  // instrument panel at the wheel and the engine drawn where it stands: rooms 4.9%, houses 11.5%)
  check('on purpose', yardShip, 150, { rooms: 0.055, houses: 0.15 });
});

test('odd designs: every room and house reached, or listed', () => {
  // (measured 2026-12-04: rooms 13.6%, houses 23.5%; most of what is left is hulls one cell wide; the aim is under 5%)
  check('odd', oddShip, 200, { rooms: 0.14, houses: 0.24 });
});

test('shipIssues is the solution\'s list, and the same every time', () => {
  for (const k of [3, 7, 22, 28]) {
    const d = oddShip(k);
    assert.deepEqual(shipIssues(d, { seed: k }), solveShip(d, { seed: k }).issues);
    assert.deepEqual(shipIssues(d, { seed: k }), shipIssues(structuredClone(d), { seed: k }));
  }
});
