// The interface's art: every thing has its own model, piles grow with the count and stay put, the word splits as
// the contract says, and the gear's anchors are where things can lie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS } from '../src/world/craft.js';
import { MODELLED, ICON_KINDS, shownOf, pileOf, PILE_STYLE } from '../src/isle/items.js';
import { PARTS, CELL_COST } from '../src/world/ship.js';
import { wordRows } from '../src/isle/marks.js';

test('every thing one can hold has a model of its own, and a way to pile', () => {
  for (const k of Object.keys(ITEMS)) { assert.ok(MODELLED.includes(k), k); assert.ok(PILE_STYLE[k], k); }
});

test('there is a picture of every thing, the coin, every part of a ship and both kinds of cell', () => {
  for (const k of [...Object.keys(ITEMS), 'coin', ...Object.keys(PARTS), ...Object.keys(CELL_COST)]) assert.ok(ICON_KINDS.includes(k), k);
});

test('a pile shows one, a few, then many, never more than fourteen, and grows with the count', () => {
  assert.equal(shownOf(0), 0); assert.equal(shownOf(1), 1); assert.equal(shownOf(3), 3);
  let last = 0;
  for (let n = 1; n <= 500; n++) { const s = shownOf(n); assert.ok(s >= last && s <= 14); last = s; }
  assert.ok(shownOf(12) > shownOf(5));
});

test('the places of a pile are the same every time and lie on or over the surface', () => {
  for (const style of new Set(Object.values(PILE_STYLE))) {
    for (let k = 0; k < 14; k++) {
      const a = pileOf(style, k, 14, [0.1, 0.05, 0.08], 7), b = pileOf(style, k, 14, [0.1, 0.05, 0.08], 7);
      assert.deepEqual(a, b);
      assert.ok(a.every(Number.isFinite), style);
      assert.ok(a[1] >= 0, `${style} ${k} above the surface`);
    }
  }
  // side by side things do not stand in one another
  const row = Array.from({ length: 8 }, (_, k) => pileOf('row', k, 8, [0.2, 0.05, 0.07], 1));
  for (let a = 0; a < row.length; a++) for (let b = a + 1; b < row.length; b++) assert.ok(Math.hypot(row[a][0] - row[b][0], row[a][2] - row[b][2]) > 0.07);
});

test('the word goes on two rows at its dot when it is long', () => {
  assert.deepEqual(wordRows('baú · guardar'), ['baú · guardar']);
  assert.deepEqual(wordRows('mesa de planos · pegar o mastro'), ['mesa de planos', 'pegar o mastro']);
  assert.deepEqual(wordRows(''), []);
});

test('the highlight goes on one instance only, and the same target twice changes nothing', async () => {
  const T = await import('../vendor/three/three.module.js');
  const { createKit } = await import('../src/isle/kit.js');
  const { createMarks } = await import('../src/isle/marks.js');
  const kit = createKit(T), scene = new T.Scene();
  const writing = { texture: () => new T.Texture(), keyOf: () => 'k', releaseKey: () => {} };
  const marks = createMarks(kit, scene, writing);
  const trees = new T.InstancedMesh(new T.BoxGeometry(1, 2, 1), kit.make({}), 3);
  const m = new T.Matrix4();
  for (let i = 0; i < 3; i++) trees.setMatrixAt(i, m.makeTranslation(i * 4, 0, 0));
  scene.add(trees); scene.updateMatrixWorld(true);
  const target = () => ({ key: 'node:1', parts: [{ mesh: trees, i: 1 }] });
  assert.equal(marks.outline(target()), true);
  const hulls = trees.children.filter((c) => c.userData.highlight);
  assert.equal(hulls.length, 2);                       // a light band and a dark one
  for (const h of hulls) { assert.equal(h.count, 1); h.getMatrixAt(0, m); assert.equal(m.elements[12], 4); }
  marks.outline(target());
  assert.deepEqual(trees.children.filter((c) => c.userData.highlight), hulls);  // not rebuilt
  const box = marks.boxOf(target(), new T.Box3());
  assert.ok(box.min.x > 3 && box.max.x < 5);           // the word stands over that tree, not over the wood
  // gone: the instance hidden, the highlight follows on the next frame
  trees.setMatrixAt(1, m.makeScale(0, 0, 0));
  marks.update(new T.PerspectiveCamera(), 800, 0, 1);
  assert.equal(hulls[0].count, 0);
  assert.equal(marks.outline(null), false);
  assert.equal(trees.children.filter((c) => c.userData.highlight).length, 0);
  // a box cuts a part out of a merged mesh; nothing at all is false
  const props = new T.Mesh(new T.BoxGeometry(4, 1, 1), kit.make({})); scene.add(props);
  assert.equal(marks.outline({ key: 'board', parts: [{ object: props, box: new T.Matrix4().makeScale(0.5, 0.5, 0.5) }] }), true);
  assert.equal(marks.outline({ key: 'none', parts: [] }), false);
});
