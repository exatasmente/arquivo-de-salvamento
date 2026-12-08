// pick: what a ray from the eye aims at, on the ground, on a side, on a top.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pick } from '../src/build/index.js';

const cells = new Set(['5,1,5', '5,2,5']);
const opts = { has: (x, l, z) => cells.has(`${x},${l},${z}`), ground: () => 2.0, reach: 60, base: () => 1 };

test('on the ground: the column\'s first storey', () => {
  const p = pick([1, 4, 1], [0.3, -0.6, 0.3], opts);
  assert.equal(p.face, 'ground');
  assert.deepEqual(p.add, [Math.floor(p.at[0] / 2), 1, Math.floor(p.at[2] / 2)]);
  assert.equal(p.remove, null);
});

test('on a side: that block to take, the cell against its face to add', () => {
  const p = pick([11, 3.6, 17], [0, 0, -1], opts);
  assert.deepEqual(p.remove, [5, 1, 5]);
  assert.deepEqual(p.add, [5, 1, 6]);
  assert.equal(p.face, 's');
});

test('on a top: the cell above', () => {
  const q = pick([10.5, 12, 10.5], [-0.0001, -1, -0.0001], opts);
  assert.deepEqual(q.remove, [5, 2, 5]);
  assert.deepEqual(q.add, [5, 3, 5]);
  assert.equal(q.face, 'top');
});

test('nothing within reach: nothing', () => {
  const p = pick([0, 30, 0], [0, 1, 0], opts);
  assert.equal(p.add, null);
  assert.equal(p.remove, null);
});
