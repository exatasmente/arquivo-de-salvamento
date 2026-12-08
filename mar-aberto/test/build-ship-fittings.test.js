// The ship's fittings (src/build/ship/fittings.js): every ship the yard can launch has a wheel, a windlass, a hatch
// and a chart table one walks to from where one boards, the instrument panel at the wheel with every face under the
// eye; a halyard and a sheet for each mast, the firebox with an engine, the falls with a davit; each with finite numbers, a pick box and a place to stand that the
// walk reaches. The same for the three great ships the yard's old limit refused, which also solve, walk from the
// boarding place to the wheel, and give the ghost its boxes. Below deck, where one stands the eye has room.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solveShip, drawShip, shipNav, shipCellBox, linesOf } from '../src/build/ship/index.js';
import { ghostOf } from '../src/build/ship/ghost.js';
import { flaw, HEADROOM } from '../src/world/ship.js';
import { DESIGNS, GREAT } from '../tools/build-ship-designs.js';

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** A design like one built on purpose (as build-ship-reach.test.js makes them). */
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
    // (the wheel open on deck, or a cabin made the bridge)
    const cabins = Object.keys(cells).filter((k) => cells[k] === 'c');
    if (cabins.length && r() < 0.35) { const at = cabins[pick(cabins.length)].split(',').map(Number); used.add(at.join(',')); parts.push({ kind: 'bridge', at }); } else put('helm', pick(2));
    for (let m = 1 + pick(3); m > 0; m--) put('mast', 2 + pick(Math.max(1, N - 3)));
    put('engine', 1 + pick(Math.max(1, N - 2)));
    if (r() < 0.4) put('davit', 0, 0);
    const d = { cells, parts };
    if (!flaw(d)) return d;
  }
  return null;
}

/** Solves, draws and walks a design from where one boards: → { sol, r, nav, got, at(p) (is p's feet place reached) }. */
function aboard(d, seed) {
  const sol = solveShip(d, { seed });
  const r = drawShip(d, sol, { low: true }), L = r.lines;
  const nav = shipNav(d, sol, { lines: L, anchors: r.anchors });
  const g = r.anchors.gaps[0], x = Math.max(0, L.deckHalf(g.z) - 0.5);
  const got = nav.reach([x, L.deckY(g.z) + L.camberAt(g.z, x), g.z]);
  const at = (p) => { const b = nav.land(p[0], p[2], p[1]); return !!b && got.cell(nav.areas.indexOf(b.area), b.x, b.z) === 2; };
  return { sol, r, nav, got, at };
}

/** What every ship's fittings must be; → the share of fittings reached (all, where nothing is listed unreachable). */
function check(name, d, seed) {
  const { sol, r, at, nav } = aboard(d, seed);
  // (a bridge too narrow and short for its ladder up, its stairs down and the wheel: the ladder takes the wheel's place
  // and one stands at it from further off, plan.js's `cramped`)
  const cramped = nav.plan.ramps.some((q) => q.cramped);
  const F = r.fittings, ids = F.map((f) => f.id), kinds = new Set(F.map((f) => f.kind));
  assert.equal(new Set(ids).size, ids.length, `${name}: ids are unique`);
  for (const f of F) {
    assert.ok([...f.pos, f.yaw, ...f.box, ...f.stand].every(Number.isFinite), `${name}: ${f.id} has finite numbers`);
    assert.ok(f.box.every((v) => v > 0.05), `${name}: ${f.id} has a pick box`);
    if (!(cramped && ['wheel', 'panel', 'binnacle', 'telegraph'].includes(f.kind))) assert.ok(Math.hypot(f.pos[0] - f.stand[0], f.pos[2] - f.stand[2]) < 1.6, `${name}: ${f.id} within reach of its place`);
  }
  const masts = r.anchors.masts.length, parts = (k) => d.parts.some((p) => p.kind === k);
  if (sol.issues.length) return null;
  for (const k of ['wheel', 'windlass', 'hatch', 'chartTable']) assert.ok(kinds.has(k), `${name}: a ${k}`);
  assert.ok(kinds.has('panel') && kinds.has('binnacle'), `${name}: a panel (and the binnacle, its alias)`);
  const panel = F.find((f) => f.kind === 'panel'), wheel = F.find((f) => f.kind === 'wheel');
  assert.deepEqual(panel.faces.map((f) => f.kind).sort(), ['anchor', 'compass', 'depth', 'fuel', 'glass', 'rudder', 'sails', 'speed', 'telegraph', 'wind'], `${name}: the panel's faces`);
  for (const f of panel.faces) assert.ok(f.pos.every(Number.isFinite) && f.r >= 0.065 && f.r <= 0.115 && Math.abs(f.pos[2] - panel.pos[2]) < 0.01, `${name}: face ${f.kind}`);
  // (at the wheel, under the eye of one standing at it: the eye 1.6 m over the feet sees over the panel ahead)
  assert.ok(Math.hypot(panel.pos[0] - wheel.stand[0], panel.pos[2] - wheel.stand[2]) < 1.4, `${name}: the panel at the wheel`);
  assert.ok(Math.max(...panel.faces.map((f) => f.pos[1] + f.r)) < wheel.stand[1] + 1.6 - 0.1, `${name}: the panel under the eye`);
  for (let n = 0; n < masts; n++) for (const k of ['halyard', 'sheet']) assert.ok(ids.includes(`${k}:${n}`), `${name}: ${k}:${n}`);
  assert.equal(kinds.has('telegraph'), kinds.has('panel'), `${name}: the telegraph's alias with the panel`);
  if (parts('engine')) assert.ok(kinds.has('firebox'), `${name}: a firebox with an engine`);
  assert.equal(kinds.has('falls'), !!r.anchors.davit, `${name}: the falls with a davit`);
  // walking from where one boards: the wheel, and every fitting's place
  for (const f of F) assert.ok(at(f.stand), `${name}: ${f.id}'s place reached from where one boards`);
  return F.length;
}

test('the lab\'s ships have every fitting, each reached on foot from where one boards', () => {
  for (const [name, D] of Object.entries(DESIGNS)) if (!GREAT.includes(name)) check(name, D.d(), 7);
});

test('designs like those built on purpose: the four always, every fitting reached', () => {
  let ships = 0, fittings = 0;
  for (let k = 0; k < 80; k++) {
    const d = yardShip(k);
    if (!d) continue;
    const n = check(`on purpose ${k}`, d, k);
    if (n !== null) { ships++; fittings += n; }
  }
  assert.ok(ships > 50, `${ships} designs with nothing listed`);
  console.log(`fittings: ${ships} designs, ${fittings} fittings, all reached`);
});

test('the great ships solve, walk from the boarding place to the wheel, have their fittings, and give the ghost its boxes', () => {
  for (const name of GREAT) {
    const d = DESIGNS[name].d();
    assert.equal(flaw(d), null, name);
    const { sol, r, at } = aboard(d, 7);
    assert.ok(Object.keys(d.cells).length >= 180, name);
    assert.ok(r.anchors.helm && at(r.anchors.helm.at), `${name}: the wheel reached from where one boards`);
    check(name, d, 7);
    const L = linesOf(d, sol);
    for (const k of Object.keys(d.cells)) { const b = shipCellBox(d, sol, k.split(',').map(Number), L); assert.ok([b.x, b.z, b.y0, b.y1].every(Number.isFinite) && b.y1 > b.y0, name); }
    const g = ghostOf(d, 7);
    assert.ok(g.position.length > 1000 && g.position.every(Number.isFinite) && Object.keys(g.boxes).length === Object.keys(d.cells).length, `${name}: the ghost`);
  }
});

test('below deck: where one may stand, the eye has room, and every room has a lamp', () => {
  let n = 0, low = 0, tight = 0, side = 0;
  for (const [name, D] of Object.entries(DESIGNS)) {
    const d = D.d(), { nav } = aboard(d, 7);
    for (const room of nav.plan.rooms) {
      if (room.void) continue;
      assert.ok(room.lamps.length > 0, `${name}: room ${room.id} has a lamp`);
      // (the eye 1.62 m over the feet, and 0.1 m more for the head, under the ceiling everywhere one can stand)
      for (let z = room.z0 + 0.3; z < room.z1 - 0.3; z += 0.3) for (const x of [0, 0.4, -0.4]) {
        const b = nav.land(x, z, room.y);
        if (!b || b.area.kind !== 'room' || b.area.room.id !== room.id || Math.hypot(b.x - x, b.z - z) > 0.01) continue;
        n++;
        const e = nav.eyeRoom([b.x, b.y, b.z]);
        assert.ok(Math.abs(nav.headroom([b.x, b.y, b.z]) - (room.ceil(b.z) - room.y)) < 1e-9);
        // (a person and a half under the beams everywhere: ship.js's HEADROOM)
        assert.ok(nav.headroom([b.x, b.y, b.z]) >= HEADROOM - 1e-9, `${name}: room ${room.id} ${nav.headroom([b.x, b.y, b.z]).toFixed(2)} m high`);
        if (e.up < 0.1) low++;
        if (e.up < 0.3 - 1e-9) tight++;
        if (e.side < 0.3) side++;
      }
    }
  }
  console.log(`below deck: ${n} places stood at; the eye under 0.1 m from the ceiling at ${low}, under 0.3 m at ${tight}, under 0.3 m from the hull's side at ${side}`);
  assert.ok(n > 100);
  // (a deck is DECK_OVER (lines.js) over the floor under it at every level: the eye at 1.62 m keeps a metre under the beams)
  assert.equal(low, 0, `the eye under 0.1 m from the ceiling at ${low}/${n}`);
  assert.equal(tight, 0, `the eye under 0.3 m from the ceiling at ${tight}/${n}`);
  // (the hull widens upward: at the eye's height its side is never nearer than a walker's radius was at the feet)
  assert.ok(side / n < 0.05, `the eye near the side at ${side}/${n}`);
});
