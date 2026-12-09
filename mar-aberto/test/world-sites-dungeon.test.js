// The dungeons' plan: a pure function of the site. A dungeon is a cave, a ruin, a ship's hold or a mine with a puzzle,
// rolled so by its id; its rooms run from the rules' own depth room out to the entrance, joined by doorways, and fit a
// budget. Each front chamber holds one cache, the flood is knee-deep water the walker wades, and the doors are held by
// the chamber before them: the guard's by the guard beaten, the depth room's mouth by the chamber's cache taken. The
// chest's opening is the dungeon's clearing, kept in the place's state. These tests hold the shape, the budget, the
// doors, the caches and the clearing in node, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useSea, islands, terrainY, pierAt, SEA_LEVEL } from '../src/world/island.js';
import { createIsland, apply } from '../src/world/rules.js';
import { foesCleared, siteFoesOf } from '../src/world/fight.js';
import { sitesOf, guarded, toWorld, solutionOps } from '../src/world/explore.js';
import { puzzleOf, startOf, solved } from '../src/world/puzzles.js';
import { cacheLootFor } from '../src/world/treasure.js';
import { dungeonOf, dungeonRoll, dungeonDoorOpen, dungeonDepthDoorOpen, dungeonCaches, dungeonCacheAt, DUNGEON_FLAVOR, DUNGEON_KINDS, FLAVOR_SKIN } from '../src/world/dungeons.js';
import { createWalker } from '../src/isle/walk.js';
import * as isleDungeons from '../src/isle/sites-dungeon.js';

const all = () => islands().flatMap((i) => sitesOf(i.id));
const dungeons = () => all().map(dungeonOf).filter(Boolean);
const must = (r) => { assert.equal(r.ok, true, r.error); return r.state; };
const sea = (id = 'abcdefgh') => { let s = createIsland(id); s = must(apply(s, 'a', { k: 'join' })); s = must(apply(s, 'b', { k: 'join' })); useSea(s.seed); return s; };
const SEAS = ['abcdefgh', 'mais-um', 'terceiro-mar', 'outro-mar'];
/** A dungeon of a sea, with its plan. */
const findDungeon = (s, want) => { for (const site of all()) { const d = dungeonOf(site); if (d && (!want || want(site, d))) return { site, d }; } return null; };
/** The world point of a chamber's cache, for an op's `at`. */
const cacheAt = (site, d, room) => { const at = dungeonCacheAt(d, room), w = toWorld(site, at.x, at.z); return [w.x, w.z]; };

test('a dungeon is rolled only for the dungeon kinds, only with a puzzle, and mines always', () => {
  assert.deepEqual([...DUNGEON_KINDS].sort(), ['cave', 'mine', 'ruin', 'wreck']);
  assert.deepEqual({ ...DUNGEON_FLAVOR }, { cave: 'cavern', ruin: 'crypt', wreck: 'hold', mine: 'mine' });
  assert.equal(dungeonRoll({ kind: 'cave', puzzle: null }), false);
  assert.equal(dungeonRoll({ kind: 'spring', puzzle: 'plates' }), false);
  assert.equal(dungeonRoll({ kind: 'wreck', puzzle: 'plates', shallow: true }), false);
  assert.equal(dungeonRoll({ kind: 'mine', puzzle: 'plates' }), true);
  // A wreck with a puzzle is her hold: she always rolls a dungeon (unless she lies in the shallows, dived for).
  assert.equal(dungeonRoll({ kind: 'wreck', puzzle: 'weights' }), true);
  assert.equal(dungeonRoll({ kind: 'wreck', puzzle: 'levers', shallow: false }), true);
  // The drawing reads the same plan: the isle module re-exports the world's.
  assert.equal(isleDungeons.dungeonOf, dungeonOf);
  assert.equal(isleDungeons.dungeonRoll, dungeonRoll);
  assert.equal(isleDungeons.dungeonDoorOpen, dungeonDoorOpen);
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
  for (const seed of SEAS) {
    useSea(seed);
    let n = 0, wrecks = 0;
    for (const site of all()) {
      const d = dungeonOf(site);
      if (!d) continue;
      n++;
      if (site.kind === 'wreck') { wrecks++; assert.equal(d.flavor, 'hold'); assert.equal(d.n, 2); assert.equal(d.rooms[1].kind, 'flood'); }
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
        // a door is held by the chamber on its entrance side — the one a walker must beat first
        assert.equal(d.doors[k].via, d.rooms[k + 2].kind, `${d.id} door ${k} is held by ${d.rooms[k + 2].kind}`);
        assert.equal(d.doors[k].room, k + 2, `${d.id} door ${k} knows whose trial holds it`);
      }
      // the depth room's mouth: a slab in each of the puzzle room's own front gaps, held by the chamber before it
      assert.ok(d.depthDoors.length >= 1 && d.depthDoors.length <= 2, `${d.id} mouth doors`);
      for (const dd of d.depthDoors) {
        assert.equal(dd.z, d.half);
        assert.ok(dd.gap[0] >= -d.hw && dd.gap[1] <= d.hw && dd.gap[0] < dd.gap[1], `${d.id} mouth gap inside the wall`);
        assert.equal(dd.via, d.rooms[1].kind, `${d.id} mouth held by ${d.rooms[1].kind}`);
        assert.equal(dd.room, 1);
      }
      assert.equal(d.depthDoors.length, site.puzzle === 'symbols' ? 2 : 1, `${d.id} mouth doors follow the puzzle's front`);
      // the entrance is a mouth one walks through
      assert.ok(d.entrance.gap[0] >= -d.hw && d.entrance.gap[1] <= d.hw);
      // the budget: a chain of three rooms at most, an area and a piece count a phone can afford
      assert.ok(d.n >= 2 && d.n <= 3);
      assert.ok(d.area >= 40 && d.area <= 720, `${d.id} area ${d.area}`);
      assert.ok(d.pieces <= 110, `${d.id} pieces ${d.pieces}`);
      // every front chamber holds one cache, placed inside its room, clear of the door's gap
      const caches = dungeonCaches(d);
      assert.equal(caches.length, d.n - 1);
      for (const c of caches) {
        const at = dungeonCacheAt(d, c.room), rm = d.rooms[c.room];
        assert.ok(at.x >= rm.x0 + 1 && at.x <= rm.x1 - 1 && at.z >= rm.z0 + 0.5 && at.z <= rm.z1 - 0.5, `${d.id} cache ${c.room} inside its room`);
        assert.ok(Math.abs(at.x) > 1.2, `${d.id} cache ${c.room} clear of the door's gap`);
      }
    }
    assert.ok(n >= 1, `${seed} has dungeons`);
    assert.ok(wrecks >= 1, `${seed} has a wreck dungeon`);
  }
});

test('a guard door stands shut while the guard stands, and opens once the guard is beaten', () => {
  const guard = { doors: [{ z: 1, gap: [-1, 1], via: 'guard', room: 2 }] };
  assert.equal(dungeonDoorOpen(guard, 0, false), false);
  assert.equal(dungeonDoorOpen(guard, 0, undefined), false);
  assert.equal(dungeonDoorOpen(guard, 0, true), true);
  assert.equal(dungeonDoorOpen(guard, 0, { beaten: false, caches: {} }), false);
  assert.equal(dungeonDoorOpen(guard, 0, { beaten: true, caches: {} }), true);
  // a flood or stair door is held by that chamber's cache: shut until the cache is taken, open after
  const flood = { doors: [{ z: 1, gap: [-1, 1], via: 'flood', room: 1 }] };
  assert.equal(dungeonDoorOpen(flood, 0, { beaten: true, caches: {} }), false);
  assert.equal(dungeonDoorOpen(flood, 0, { beaten: true, caches: { 1: 100 } }), true);
  const stair = { doors: [{ z: 1, gap: [-1, 1], via: 'stair', room: 1 }] };
  assert.equal(dungeonDoorOpen(stair, 0, { beaten: false, caches: {} }), false);
  assert.equal(dungeonDoorOpen(stair, 0, { beaten: false, caches: { 1: 100 } }), true);
  // an unknown door stays shut rather than letting the walker through
  assert.equal(dungeonDoorOpen(guard, 1, true), false);
  assert.equal(dungeonDoorOpen(null, 0, true), false);
  assert.equal(dungeonDoorOpen({ doors: [{ z: 1, gap: [-1, 1], via: 'bones', room: 1 }] }, 0, { beaten: true, caches: { 1: 1 } }), false);
  // every three-room dungeon's one door is the guard's: the guard's den is the outermost chamber
  for (const seed of SEAS) {
    useSea(seed);
    for (const d of dungeons()) if (d.n === 3) assert.equal(d.doors[0].via, 'guard', `${d.id} is held by its guard`);
    for (const d of dungeons()) if (d.n === 2) assert.equal(d.doors.length, 0, `${d.id} has no interior door to hold`);
  }
});

test('beating a dungeon guard is what opens its door: the guard holds it until beaten', () => {
  // A three-room dungeon whose guard stands (it has a foe): most ruins and caves are quiet, so look across seas.
  let found = null;
  for (const seed of SEAS) {
    const s = sea(seed);
    const site = all().find((x) => dungeonOf(x)?.n === 3 && siteFoesOf(s, x.id, 100).length === 1);
    if (site) { found = { s, site }; break; }
  }
  assert.ok(found, 'a three-room dungeon with its guard standing');
  let { s, site } = found;
  let t = 100;
  const foes = siteFoesOf(s, site.id, t);
  assert.equal(foes.length, 1, 'one guard keeps the den');
  assert.equal(guarded(s, site, t), true, 'the guard holds the door');
  assert.equal(dungeonDoorOpen(dungeonOf(site), 0, !guarded(s, site, t)), false);
  s.inv.a.cutlass = 1;
  let n = 0;
  while (s.foes[foes[0].id]?.down == null && n++ < 80) { t += 1; s = must(apply(s, 'a', { k: 'strike', weapon: 'cutlass', foe: foes[0].id, t, at: [foes[0].x + 1, foes[0].z] })); }
  assert.ok(s.foes[foes[0].id].down != null, 'the guard is beaten');
  assert.equal(foesCleared(s, site.id, t), true);
  assert.equal(guarded(s, site, t), false);
  assert.equal(dungeonDoorOpen(dungeonOf(site), 0, !guarded(s, site, t)), true, 'and the door stands open');
  // A dungeon whose guard never stood has no one holding its door: it stands open from the first step in.
  let open = null;
  for (const seed of SEAS) {
    const s2 = sea(seed);
    const site2 = all().find((x) => dungeonOf(x)?.n === 3 && siteFoesOf(s2, x.id, 100).length === 0);
    if (site2) { open = { s2, site2 }; break; }
  }
  assert.ok(open, 'a three-room dungeon with no guard');
  assert.equal(guarded(open.s2, open.site2, 100), false);
  assert.equal(dungeonDoorOpen(dungeonOf(open.site2), 0, !guarded(open.s2, open.site2, 100)), true);
});

test('the depth room opens chamber by chamber: the guard, then the cache, then the puzzle room', () => {
  // A three-room dungeon whose guard stands: the mouth is held by the signature chamber's cache.
  let found = null;
  for (const seed of SEAS) {
    const s = sea(seed);
    const site = all().find((x) => dungeonOf(x)?.n === 3 && siteFoesOf(s, x.id, 100).length === 1);
    if (site) { found = { s, site, d: dungeonOf(site) }; break; }
  }
  assert.ok(found, 'a three-room dungeon with its guard standing');
  let { s, site, d } = found;
  const state = () => ({ beaten: !guarded(s, site, 100), caches: s.sites[site.id]?.cache ?? {} });
  assert.equal(d.rooms[1].kind, d.signature, 'the chamber before the depth room is the signature');
  assert.equal(dungeonDoorOpen(d, 0, state()), false, 'the guard door is shut while the guard stands');
  assert.equal(dungeonDepthDoorOpen(d, 0, state()), false, 'the mouth is shut while the cache lies untaken');
  // Beat the guard: his door opens, the mouth stays shut — the cache is still in the chamber.
  let t = 100;
  const foes = siteFoesOf(s, site.id, t);
  s.inv.a.cutlass = 1;
  let n = 0;
  while (s.foes[foes[0].id]?.down == null && n++ < 80) { t += 1; s = must(apply(s, 'a', { k: 'strike', weapon: 'cutlass', foe: foes[0].id, t, at: [foes[0].x + 1, foes[0].z] })); }
  assert.ok(s.foes[foes[0].id].down != null, 'the guard is beaten');
  assert.equal(dungeonDoorOpen(d, 0, state()), true, 'the guard door stands open');
  assert.equal(dungeonDepthDoorOpen(d, 0, state()), false, 'the mouth still waits for the cache');
  // Take the signature chamber's cache: the mouth opens.
  const before = s.coins;
  s = must(apply(s, 'a', { k: 'site', act: 'cache', id: site.id, room: 1, at: cacheAt(site, d, 1), t: t + 1 }));
  assert.ok(s.coins > before, 'the cache pays');
  assert.equal(s.sites[site.id].cache[1] !== undefined, true);
  assert.equal(dungeonDepthDoorOpen(d, 0, state()), true, 'the mouth stands open once the cache is taken');
});

test('a chamber cache pays once, and only in a dungeon', () => {
  // A cache's loot is deterministic, small, and never a piece of the story or a map.
  let s = sea('abcdefgh');
  const { site, d } = findDungeon(s);
  assert.ok(site);
  const loot = cacheLootFor(s, site, 1), again = cacheLootFor(s, site, 1);
  assert.deepEqual(loot, again);
  assert.ok(loot.coins >= 5 && loot.coins <= 75, `cache coins ${loot.coins}`);
  assert.equal(loot.piece, 0);
  assert.equal(loot.map, null);
  assert.ok(Object.keys(loot.items).every((k) => ['plank', 'cloth', 'rope', 'stone'].includes(k)));
  // No cache where there is no dungeon, and no cache in the depth room itself.
  const plain = all().find((x) => !dungeonOf(x));
  assert.ok(plain);
  assert.equal(apply(s, 'a', { k: 'site', act: 'cache', id: plain.id, room: 1, at: [plain.x, plain.z], t: 200 }).error, 'act');
  assert.equal(apply(s, 'a', { k: 'site', act: 'cache', id: site.id, room: 0, at: cacheAt(site, d, 1), t: 200 }).error, 'room');
  // One cache, once: the second opening is refused, and the find is in the journal.
  const finds = s.finds.length, coins = s.coins;
  s = must(apply(s, 'a', { k: 'site', act: 'cache', id: site.id, room: 1, at: cacheAt(site, d, 1), t: 200 }));
  assert.ok(s.coins > coins, 'the cache pays');
  assert.equal(s.finds.length, finds + 1, 'the cache is in the journal');
  assert.equal(s.sites[site.id].cache[1] !== undefined, true);
  assert.equal(apply(s, 'a', { k: 'site', act: 'cache', id: site.id, room: 1, at: cacheAt(site, d, 1), t: 201 }).error, 'done');
});

test('wading a flood slows the walker to three-fifths pace, on a floor only', () => {
  useSea('abcdefgh');
  const isl = islands()[0];
  // Dry ground, clear of the pier: a floor laid over it, with a slow patch over the same ground — the floor above
  // the highest ground under it, as a dungeon's terrace is.
  let x = null, z = null, fy = null;
  outer: for (let dx = -60; dx <= 60; dx += 10) for (let dz = -60; dz <= 60; dz += 10) {
    const px = isl.x + dx, pz = isl.z + dz, y = terrainY(px, pz);
    if (y !== null && y > SEA_LEVEL + 1 && !pierAt(px, pz)) { x = px; z = pz; break outer; }
  }
  assert.ok(x !== null, 'dry ground to walk on');
  fy = 0;
  for (let dx = -6; dx <= 6; dx += 2) for (let dz = -6; dz <= 6; dz += 2) fy = Math.max(fy, terrainY(x + dx, z + dz) ?? 0);
  fy += 0.2;
  const floor = { cx: x, cz: z, ax: 1, az: 0, hw: 6, hd: 6, y0: fy, y1: fy };
  const slow = { ...floor, k: 0.6 };
  const w = createWalker();
  const plain = w.move([x, fy, z], 2.8, 0, 0);
  assert.ok(Math.abs(plain[0] - x - 2.8) < 0.05, `open ground: ${plain[0] - x}`);
  w.addPlace('t', { floors: [floor], slows: [slow] });
  const waded = w.move([x, fy, z], 2.8, 0, 0);
  assert.ok(Math.abs(waded[0] - x - 1.68) < 0.1, `wading: ${waded[0] - x}`);
  assert.equal(waded[1], fy, 'the feet stay on the floor');
  // Off the patch, the pace is whole again; without the place, whole too.
  const past = w.move([x + 10, fy, z], 2.8, 0, 0);
  assert.ok(Math.abs(past[0] - (x + 10) - 2.8) < 0.05, `past the water: ${past[0] - (x + 10)}`);
  w.removePlace('t');
  const free = w.move([x, fy, z], 2.8, 0, 0);
  assert.ok(Math.abs(free[0] - x - 2.8) < 0.05, `place gone: ${free[0] - x}`);
});

test('clearing a dungeon is written down: the chest, the caches and the hour', () => {
  // A three-room dungeon whose guard stands: solve the puzzle, beat the guard, take a cache, open the chest.
  let found = null;
  for (const seed of SEAS) {
    const s = sea(seed);
    const site = all().find((x) => dungeonOf(x)?.n === 3 && siteFoesOf(s, x.id, 100).length === 1);
    if (site) { found = { s, site, d: dungeonOf(site) }; break; }
  }
  assert.ok(found, 'a three-room dungeon with its guard standing');
  let { s, site, d } = found;
  assert.equal(s.sites[site.id]?.dungeon, undefined, 'nothing is cleared yet');
  // The chest stays shut while the puzzle is unsolved.
  assert.equal(apply(s, 'a', { k: 'site', act: 'open', id: site.id, at: [site.x, site.z], t: 500 }).error, 'locked');
  // Solve the puzzle the way two would.
  const ops = solutionOps(site, 'two');
  assert.ok(ops.length >= 1);
  for (const o of ops) s = must(apply(s, o.seat, { ...o.op, t: 1000 + o.dt }));
  assert.ok(s.sites[site.id].puz.solved !== undefined, 'the puzzle is solved');
  // Beat the guard.
  let t = 2000;
  const foes = siteFoesOf(s, site.id, t);
  s.inv.a.cutlass = 1;
  let n = 0;
  while (s.foes[foes[0].id]?.down == null && n++ < 80) { t += 1; s = must(apply(s, 'a', { k: 'strike', weapon: 'cutlass', foe: foes[0].id, t, at: [foes[0].x + 1, foes[0].z] })); }
  assert.ok(s.foes[foes[0].id].down != null, 'the guard is beaten');
  // Take the signature chamber's cache, then open the chest.
  s = must(apply(s, 'a', { k: 'site', act: 'cache', id: site.id, room: 1, at: cacheAt(site, d, 1), t: t + 1 }));
  s = must(apply(s, 'a', { k: 'site', act: 'open', id: site.id, at: [site.x, site.z], t: t + 2 }));
  assert.ok(s.sites[site.id].taken !== undefined, 'the chest is open');
  assert.deepEqual(s.sites[site.id].dungeon, { cleared: t + 2, caches: 1 }, 'the clearing is written down');
});

test('a puzzle never touched still reads: the room can ask whether it is solved', () => {
  // The lab found this the hard way: a dungeon's depth room asks solved() every frame, and a puzzle never touched
  // has no `puz` in the sea yet — the untouched state is startOf(plan), never undefined, so the room reads unsolved.
  const s = sea('abcdefgh');
  const { site } = findDungeon(s);
  assert.ok(site);
  assert.equal(s.sites[site.id]?.puz, undefined, 'the puzzle is untouched');
  const plan = puzzleOf(site);
  assert.doesNotThrow(() => solved(plan, startOf(plan), 100));
  assert.equal(solved(plan, startOf(plan), 100), false);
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
