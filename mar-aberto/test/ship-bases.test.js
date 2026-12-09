// Ship bases: the galley is the ship's fire (craft and sit) and a bunk is a bed (sleep). The starter is a small
// sloop with no living furniture at all, so the plan half builds bigger ships: a schooner and a trader, solved here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createIsland, apply } from '../src/world/rules.js';
import { useSea } from '../src/world/island.js';
import { healthOf, aboardAt, SLEEP_GIVES, SIT_GIVES } from '../src/world/fight.js';
import { solveShip, drawShip, shipNav } from '../src/build/ship/index.js';

const must = (r) => { assert.equal(r.ok, true, r.error); return r.state; };
const sea = (id = 'abcdefgh') => { let s = createIsland(id); s = must(apply(s, 'a', { k: 'join' })); s = must(apply(s, 'b', { k: 'join' })); useSea(s.seed); return s; };
const refuse = (s, seat, op, error) => { const r = apply(s, seat, op); assert.equal(r.ok, false, `${op.k} should be refused`); assert.equal(r.error, error); };
const atBoat = (s) => [s.boat.x, s.boat.z];

function build(stations, cabins = [], parts = []) {
  const cells = {};
  stations.forEach(([w, h], i) => { const j0 = -Math.floor(w / 2); for (let j = j0; j < j0 + w; j++) for (let l = 0; l < h; l++) cells[`${i},${l},${j}`] = 'h'; });
  for (const [i, l, w, j0 = -Math.floor(w / 2)] of cabins) for (let j = j0; j < j0 + w; j++) cells[`${i},${l},${j}`] = 'c';
  return { cells, parts: parts.map(([kind, i, l, j = 0]) => ({ kind, at: [i, l, j] })) };
}
const SCHOONER = () => build([[2, 2], [2, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [2, 2], [1, 2]], [[3, 2, 1, 0], [4, 2, 1, 0]], [['helm', 1, 1], ['mast', 8, 1], ['mast', 5, 1], ['engine', 3, 0], ['davit', 0, 1]]);
const TRADER = () => build([[3, 3], [4, 3], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [3, 2], [2, 2]], [[1, 3, 2]], [['helm', 1, 3, 0], ['mast', 6, 1], ['engine', 3, 0], ['davit', 3, 1, 1]]);
const furnitureOf = (make, seed) => {
  const d = make(), sol = solveShip(d, { seed }), r = drawShip(d, sol, { low: true, part: 'exterior' });
  return shipNav(d, sol, { lines: r.lines, anchors: r.anchors }).furniture;
};

test('aboard is the boat’s own footprint, and a ship at the bottom is no place to rest', () => {
  const s = sea();
  assert.equal(aboardAt(s, { x: s.boat.x, z: s.boat.z }), true);
  assert.equal(aboardAt(s, { x: s.boat.x + 40960, z: s.boat.z }), true, 'the world goes round');
  assert.equal(aboardAt(s, { x: s.boat.x + 100, z: s.boat.z }), false);
  assert.equal(aboardAt(s, { x: s.boat.x, z: s.boat.z + 100 }), false);
  const sunk = structuredClone(s); sunk.boat.hull = 0; sunk.wreck = { x: 0, z: 0, h: 0, design: null, hold: {}, t: 0 };
  assert.equal(aboardAt(sunk, { x: sunk.boat.x, z: sunk.boat.z }), false);
});

test('sleep: a bunk aboard mends, twice as fast as a fireside, and only aboard', () => {
  let s = sea(); s.health.a = { hp: 0.5, t: 0 }; s.health.b = { hp: 0.5, t: 0 };
  assert.equal(SLEEP_GIVES, 2 * SIT_GIVES);
  refuse(s, 'a', { k: 'sleep', at: atBoat(s) }, 't');
  refuse(s, 'a', { k: 'sleep', t: 10 }, 'where');
  refuse(s, 'a', { k: 'sleep', t: 10, at: [500, 500] }, 'aboard');
  s = must(apply(s, 'a', { k: 'sleep', t: 10, at: atBoat(s) }));
  refuse(s, 'a', { k: 'sleep', t: 12, at: atBoat(s) }, 'wait');
  assert.ok(healthOf(s, 'a', 10) > 0.5 + SLEEP_GIVES - 0.02, `slept to ${healthOf(s, 'a', 10)}`);
  // A fireside gives half as much in the same time.
  const fire = s.stations.find((st) => st.kind === 'fire');
  s = must(apply(s, 'b', { k: 'sit', t: 10, at: [fire.x + 2, fire.z] }));
  assert.ok(healthOf(s, 'b', 10) > 0.5 + SIT_GIVES - 0.02 && healthOf(s, 'b', 10) < 0.5 + SLEEP_GIVES - 0.02, `sat to ${healthOf(s, 'b', 10)}`);
  // Whole again, sleep has nothing to mend.
  s.health.a = { hp: 1, t: 20 };
  refuse(s, 'a', { k: 'sleep', t: 30, at: atBoat(s) }, 'well');
});

test('sit: the galley stove aboard rests like a fire, and a fire is still a fire', () => {
  let s = sea(); s.health.b = { hp: 0.5, t: 0 };
  refuse(s, 'b', { k: 'sit', t: 10, at: [500, 500] }, 'fire');
  s = must(apply(s, 'b', { k: 'sit', t: 10, at: atBoat(s) }));
  assert.ok(healthOf(s, 'b', 10) > 0.5 + SIT_GIVES - 0.02, `sat aboard to ${healthOf(s, 'b', 10)}`);
});

test('craft: a meal is made at the galley stove, and only aboard', () => {
  let s = sea();
  s.stations = s.stations.filter((st) => st.kind !== 'fire'); // no fire anywhere on land
  s.inv.a = { fish: 1, coconut: 1 };
  refuse(s, 'a', { k: 'craft', recipe: 'meal' }, 'station');
  refuse(s, 'a', { k: 'craft', recipe: 'meal', galley: true, at: [500, 500] }, 'station');
  s = must(apply(s, 'a', { k: 'craft', recipe: 'meal', galley: true, at: atBoat(s) }));
  assert.equal(s.inv.a.meal, 1);
  assert.equal(s.inv.a.fish ?? 0, 0);
  assert.equal(s.inv.a.coconut ?? 0, 0);
  // A bench is still a bench: the galley does not stand in for it.
  refuse(s, 'a', { k: 'craft', recipe: 'plank', galley: true, at: atBoat(s) }, 'station');
});

test('a galley stands where it stands clear: the schooner keeps hers by the bulkhead door', () => {
  const sch = furnitureOf(SCHOONER, 0);
  assert.equal(sch.filter((f) => f.kind === 'galley').length, 1, 'the galley by the door is not lost to it');
  const trd = furnitureOf(TRADER, 7);
  assert.ok(trd.some((f) => f.kind === 'galley'), 'the trader has a galley to cook at');
  assert.ok(trd.some((f) => f.kind === 'bunk'), 'the trader has a bunk to sleep in');
});
