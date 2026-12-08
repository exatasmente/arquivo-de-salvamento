// The dungeons' plan: a pure function of the site. A dungeon is a cave, a ruin or a ship's hold (a mine when the
// producer adds the kind) with a puzzle, rolled so by its id; its rooms run from the rules' own depth room out to the
// entrance, joined by doorways, and fit a budget. These tests hold the shape and the budget in node, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useSea, islands } from '../src/world/island.js';
import { sitesOf } from '../src/world/explore.js';
import { puzzleOf } from '../src/world/puzzles.js';
import { dungeonOf, dungeonRoll, DUNGEON_FLAVOR, DUNGEON_KINDS, FLAVOR_SKIN } from '../src/isle/sites-dungeon.js';

const all = () => islands().flatMap((i) => sitesOf(i.id));
const dungeons = () => all().map(dungeonOf).filter(Boolean);

test('a dungeon is rolled only for the dungeon kinds, only with a puzzle, and mines always', () => {
  assert.deepEqual([...DUNGEON_KINDS].sort(), ['cave', 'mine', 'ruin', 'wreck']);
  assert.deepEqual({ ...DUNGEON_FLAVOR }, { cave: 'cavern', ruin: 'crypt', wreck: 'hold', mine: 'mine' });
  assert.equal(dungeonRoll({ kind: 'cave', puzzle: null }), false);
  assert.equal(dungeonRoll({ kind: 'spring', puzzle: 'plates' }), false);
  assert.equal(dungeonRoll({ kind: 'wreck', puzzle: 'plates', shallow: true }), false);
  assert.equal(dungeonRoll({ kind: 'mine', puzzle: 'plates' }), true);
});

test('the plan of a place never changes, and differs by where it leads', () => {
  useSea('abcdefgh');
  const s = all().find((x) => dungeonRoll(x));
  assert.ok(s);
  const a = dungeonOf(s), b = dungeonOf(structuredClone(s));
  assert.deepEqual(a, b);
  assert.equal(a.id, s.id);
  assert.equal(a.flavor, DUNGEON_FLAVOR[s.kind]);
  assert.ok(Object.keys(FLAVOR_SKIN).includes(a.flavor));
});

test('every dungeon sea is a connected chain that ends in the rules room, and fits the budget', () => {
  for (const seed of ['abcdefgh', 'mais-um', 'terceiro-mar', 'outro-mar']) {
    useSea(seed);
    let n = 0;
    for (const site of all()) {
      const d = dungeonOf(site);
      if (!d) continue;
      n++;
      // the last room is the rules' own box, and its puzzle is the site's
      assert.equal(d.rooms[0].kind, 'depth');
      assert.deepEqual(d.rooms[0], { i: 0, kind: 'depth', x0: -d.hw, x1: d.hw, z0: -d.half, z1: d.half });
      assert.equal(puzzleOf(site).kind, site.puzzle);
      // rooms go from the depth room out to the entrance, contiguous and not overlapping
      let zi = d.half;
      for (let k = 1; k < d.rooms.length; k++) {
        const rm = d.rooms[k];
        assert.equal(rm.i, k);
        assert.ok(rm.z0 === zi, `${d.id} room ${k} touches the one before (${rm.z0} vs ${zi})`);
        assert.ok(rm.z1 > rm.z0);
        assert.ok(rm.x0 === -d.hw && rm.x1 === d.hw);
        zi = rm.z1;
      }
      assert.equal(zi, d.entrance.z);
      assert.equal(d.rooms.length, d.n);
      // the interior doors sit exactly between two front chambers, and their gaps are inside the walls
      assert.equal(d.doors.length, d.n - 2);
      for (let k = 0; k < d.doors.length; k++) {
        assert.equal(d.doors[k].z, d.rooms[k + 1].z1);
        const [g0, g1] = d.doors[k].gap;
        assert.ok(g0 >= -d.hw && g1 <= d.hw && g0 < g1 - 1, `${d.id} door ${k} has a walkable gap`);
      }
      // the entrance is a mouth one walks through
      assert.ok(d.entrance.gap[0] >= -d.hw && d.entrance.gap[1] <= d.hw);
      // the budget: a chain of three rooms at most, an area and a piece count a phone can afford
      assert.ok(d.n >= 2 && d.n <= 3);
      assert.ok(d.area >= 40 && d.area <= 720, `${d.id} area ${d.area}`);
      assert.ok(d.pieces <= 100, `${d.id} pieces ${d.pieces}`);
    }
    assert.ok(n >= 1, `${seed} has dungeons`);
  }
});

test('the dungeon kinds stay visible as their own material, and a hold is never a dive', () => {
  useSea('abcdefgh');
  for (const site of all()) {
    const d = dungeonOf(site);
    if (!d) continue;
    assert.ok(!(site.kind === 'wreck' && site.shallow));
    assert.equal(d.flavor === 'cavern', site.kind === 'cave');
    assert.equal(d.flavor === 'crypt', site.kind === 'ruin');
    assert.equal(d.flavor === 'hold', site.kind === 'wreck');
  }
});
