// Exploration, step by step: the places of the lands, the treasure and the story. Pure rules; no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createIsland, apply, readIsland, VERSION } from '../src/world/rules.js';
import { useSea, islands, groundY, depthAt, pierAt, wrapDx, mooringOf } from '../src/world/island.js';
import { landingOf, portIds } from '../src/world/trade.js';
import { refused } from '../src/world/names.js';
import { sitesOf, siteById, sitesNear, sightedSites, SITE_KINDS, DIVE, toWorld, toLocal, clueOf, clueSpot, warmth, lootFor, STORY, storyLog, DIG } from '../src/world/explore.js';

const must = (r) => { assert.equal(r.ok, true, r.error); return r.state; };
const sea = (id = 'abcdefgh') => { let s = createIsland(id); s = must(apply(s, 'a', { k: 'join' })); s = must(apply(s, 'b', { k: 'join' })); return s; };
const all = () => islands().flatMap((i) => sitesOf(i.id));
/** The first place of a kind (optionally matching a test), in id order. */
const first = (kind, ok = () => true) => all().find((x) => x.kind === kind && ok(x));
const T = 5000;

test('the places of a sea are the same every time, and differ between seas', () => {
  const s = sea('abcdefgh');
  const was = JSON.stringify(all());
  useSea(s.seed);
  assert.equal(JSON.stringify(all()), was);
  const other = sea('outro-mar');
  assert.notEqual(JSON.stringify(all()), was);
  assert.ok(other);
});

test('every place stands on firm ground (or in the shallows, for a wreck), clear of the piers, the towns and each other', () => {
  for (const id of ['abcdefgh', 'mais-um']) {
    const s = sea(id);
    useSea(s.seed);
    for (const isl of islands()) {
      const list = sitesOf(isl.id), land = landingOf(isl);
      for (const p of list) {
        assert.equal(p.id, `s${isl.id}.${list.indexOf(p)}`);
        assert.ok(SITE_KINDS[p.kind], p.kind);
        assert.ok(p.tier >= 0 && p.tier <= 3 && p.r > 0 && Number.isFinite(p.yaw));
        if (p.shallow) { const d = depthAt(p.x, p.z); assert.ok(d >= 1 && d <= DIVE.max, `${p.id} lies ${d} m deep`); } else assert.ok(groundY(p.x, p.z) !== null, `${p.id} (${p.kind}) is on dry ground`);
        assert.ok(!pierAt(p.x, p.z), `${p.id} is not on a pier`);
        assert.ok(Math.hypot(p.x - land.x, p.z - land.z) >= 28, `${p.id} keeps off the landing`);
        assert.ok(p.name.length >= 5 && !refused(p.name) && /^[A-ZÁÂÉÍÓÚ]/.test(p.name), p.name);
        for (const o of list) if (o !== p) assert.ok(Math.hypot(o.x - p.x, o.z - p.z) >= p.r + o.r + 20, `${p.id} and ${o.id} are apart`);
        assert.equal(Boolean(p.hidden), p.kind === 'buried');
        if (p.puzzle) assert.ok(p.tier >= 1 && SITE_KINDS[p.kind].puzzle.includes(p.puzzle));
      }
    }
  }
});

test('the home waters gain only a few gentle places: none at home, one to three on an island, no foes and no puzzles', () => {
  const s = sea();
  useSea(s.seed);
  assert.deepEqual(sitesOf(0), []);
  let total = 0;
  for (let i = 1; i < 26; i++) {
    const list = sitesOf(i);
    assert.ok(list.length <= 3, `island ${i} has ${list.length}`);
    total += list.length;
    for (const p of list) { assert.equal(p.tier, 0); assert.ok(!p.hostile && !p.puzzle, p.kind); }
  }
  assert.ok(total >= 10, `${total} places in the home waters`);
});

test('a land grows in places with its size and its distance: a continent has many, and wilder ones far from home', () => {
  const s = sea();
  useSea(s.seed);
  const big = islands().filter((i) => i.continent != null && i.r > 1000), small = islands().filter((i) => i.id >= 26 && i.r < 100);
  const mean = (a) => a.reduce((n, i) => n + sitesOf(i.id).filter((p) => !p.hidden).length, 0) / a.length;
  assert.ok(mean(big) >= 10, `a great land has ${mean(big)}`);
  assert.ok(mean(small) < 2.5);
  const tiers = new Set(all().map((p) => p.tier));
  assert.deepEqual([...tiers].sort(), [0, 1, 2, 3]);
  const kinds = new Set(all().map((p) => p.kind));
  for (const k of Object.keys(SITE_KINDS)) assert.ok(kinds.has(k), `no ${k} in the sea`);
});

test('sitesOf is cheap: a great land is made in a few milliseconds', () => {
  const s = sea('tempo-teste');
  useSea(s.seed);
  const big = islands().filter((i) => i.r > 1000).slice(0, 6);
  const t0 = performance.now();
  for (const i of big) sitesOf(i.id);
  const each = (performance.now() - t0) / big.length;
  assert.ok(each < 60, `${each.toFixed(1)} ms for a great land`);
  const t1 = performance.now();
  for (const i of big) sitesOf(i.id);
  assert.ok(performance.now() - t1 < 5, 'and nothing once made');
});

test('siteById, sitesNear and the place\'s own frame', () => {
  const s = sea();
  useSea(s.seed);
  const p = first('ruin');
  assert.equal(siteById(p.id), p);
  assert.equal(siteById('s9999.0'), null);
  assert.equal(siteById('nada'), null);
  assert.ok(sitesNear(p.x, p.z, 5).includes(p));
  assert.ok(!sitesNear(first('buried').x, first('buried').z, 5).some((q) => q.hidden), 'buried treasure is not on the chart');
  assert.ok(sitesNear(first('buried').x, first('buried').z, 5, true).length >= 1);
  const w = toWorld(p, 3, 4), back = toLocal(p, w.x, w.z);
  assert.ok(Math.abs(back.x - 3) < 1e-6 && Math.abs(back.z - 4) < 1e-6);
  // z is ahead of where the place faces: a point ahead is nearer the landing than the place is.
  const ahead = toWorld(p, 0, 10), land = landingOf(islands()[p.island]);
  assert.ok(Math.hypot(ahead.x - land.x, ahead.z - land.z) < Math.hypot(p.x - land.x, p.z - land.z));
});

test('sighting a place puts it on the chart, once, from afar but not from too far', () => {
  let s = sea();
  const p = first('camp');
  assert.equal(apply(s, 'a', { k: 'site', act: 'sight', id: p.id, at: [p.x + 500, p.z] }).error, 'far');
  assert.equal(apply(s, 'a', { k: 'site', act: 'sight', id: 'nada', at: [0, 0] }).error, 'site');
  assert.equal(apply(s, 'a', { k: 'site', act: 'sight', id: p.id }).error, 'at');
  s = must(apply(s, 'a', { k: 'site', act: 'sight', id: p.id, at: [p.x + 200, p.z] }));
  assert.deepEqual(sightedSites(s).map((q) => q.id), [p.id]);
  assert.equal(apply(s, 'b', { k: 'site', act: 'sight', id: p.id, at: [p.x, p.z] }).error, 'known');
  const hidden = first('buried');
  assert.equal(apply(s, 'a', { k: 'site', act: 'sight', id: hidden.id, at: [hidden.x, hidden.z] }).error, 'site', 'buried treasure cannot be sighted');
});

test('climbing a tower finds the lands and seas round it and marks the places near', () => {
  let s = sea();
  // A plain climb, no room: a place with a room has a chest at its end and its own test for the lock.
  const p = first('tower', (q) => q.island >= 26 && !q.puzzle) ?? first('lookout', (q) => q.island >= 26 && !q.puzzle);
  const wants = Object.keys(s.found).length;
  assert.equal(apply(s, 'a', { k: 'site', act: 'climb', id: p.id, at: [p.x + 40, p.z], t: T }).error, 'far');
  s = must(apply(s, 'a', { k: 'site', act: 'climb', id: p.id, at: [p.x, p.z], t: T }));
  assert.ok(Object.keys(s.found).length > wants, 'it found lands');
  assert.ok(s.found[p.island]);
  assert.ok(Object.keys(s.areas).length >= 2, 'and seas');
  assert.ok(s.sites[p.id].seen && s.sites[p.id].done);
  assert.equal(apply(s, 'b', { k: 'site', act: 'climb', id: p.id, at: [p.x, p.z], t: T + 5 }).error, 'done');
  assert.equal(apply(s, 'a', { k: 'site', act: 'open', id: p.id, at: [p.x, p.z], t: T }).error, 'act');
});

test('a chest opens once, for coins and rare things by the tier, and refuses a full bag without spending it', () => {
  let s = sea();
  const p = first('camp', (q) => !q.puzzle) ?? first('wreck', (q) => !q.shallow);
  const coins = s.coins;
  assert.equal(apply(s, 'a', { k: 'site', act: 'open', id: p.id, at: [p.x + 90, p.z], t: T }).error, 'far');
  s = must(apply(s, 'a', { k: 'site', act: 'open', id: p.id, at: [p.x, p.z], t: T }));
  assert.ok(s.coins > coins);
  assert.equal(s.finds.at(-1).site, p.id);
  assert.equal(apply(s, 'b', { k: 'site', act: 'open', id: p.id, at: [p.x, p.z], t: T + 1 }).error, 'done');
  // A bag with no room: the chest stays shut.
  const q = all().find((x) => x.kind === 'cave' && !x.puzzle && x.id !== p.id) ?? all().find((x) => x.kind === 'pirate');
  let w = structuredClone(sea());
  w.inv.a = { wood: 60 };
  delete w.foes;
  const loot = lootFor(w, q);
  const r = apply(w, 'a', { k: 'site', act: 'open', id: q.id, at: [q.x, q.z], t: T });
  if (Object.keys(loot.items).length) assert.equal(r.error, 'full');
  assert.deepEqual(w.sites, {}, 'nothing was spent');
});

test('loot grows with the tier and is the same for the same sea', () => {
  const s = sea();
  const get = (t) => all().filter((x) => x.tier === t && x.kind === 'camp').slice(0, 1);
  const lo = lootFor(s, all().find((x) => x.tier === 0 && x.kind === 'camp')), hi = lootFor(s, all().find((x) => x.tier === 3 && x.kind === 'ruin'));
  assert.ok(hi.coins > lo.coins);
  assert.deepEqual(lootFor(s, all().find((x) => x.tier === 3 && x.kind === 'ruin')), hi);
  assert.ok(get(0));
});

test('a wreck in the shallows is dived for: only where the water is a swimmer\'s depth', () => {
  let s = sea();
  const p = first('wreck', (q) => q.shallow);
  assert.ok(p, 'there is a wreck in the shallows');
  assert.equal(apply(s, 'a', { k: 'site', act: 'open', id: p.id, at: [p.x, p.z - 80], t: T }).error, 'far');
  s = must(apply(s, 'a', { k: 'site', act: 'open', id: p.id, at: [p.x, p.z], t: T }));
  assert.ok(s.sites[p.id].taken !== undefined);
});

test('a spring is drunk from, one cup in a while for each of the two', () => {
  let s = sea();
  const p = first('spring');
  s = must(apply(s, 'a', { k: 'site', act: 'drink', id: p.id, at: [p.x, p.z], t: T }));
  assert.equal(apply(s, 'a', { k: 'site', act: 'drink', id: p.id, at: [p.x, p.z], t: T + 10 }).error, 'wait');
  s = must(apply(s, 'b', { k: 'site', act: 'drink', id: p.id, at: [p.x, p.z], t: T + 10 }));
  must(apply(s, 'a', { k: 'site', act: 'drink', id: p.id, at: [p.x, p.z], t: T + 700 }));
});

test('a castaway comes aboard when the ship lies near, and is brought to a port for a reward', () => {
  let s = sea();
  const p = first('castaway', (q) => q.island < 26) ?? first('castaway');
  assert.equal(apply(s, 'a', { k: 'site', act: 'embark', id: p.id, at: [p.x, p.z], t: T }).error, 'ship');
  const near = structuredClone(s);
  Object.assign(near.boat, { x: p.x + 20, z: p.z + 20 });
  let w = must(apply(near, 'a', { k: 'site', act: 'embark', id: p.id, at: [p.x, p.z], t: T }));
  assert.deepEqual(w.passengers, [p.id]);
  assert.equal(apply(w, 'b', { k: 'site', act: 'embark', id: p.id, at: [p.x, p.z], t: T }).error, 'done');
  // To a port: the ship lies at its pier; the castaway is set down and the purse is paid.
  const port = portIds(w).find((i) => i < 26);
  const m = mooringOf(islands()[port]), at = structuredClone(w);
  assert.equal(apply(w, 'a', { k: 'site', act: 'land', id: p.id, port }).error, 'far');
  Object.assign(at.boat, { x: m.x, z: m.z, h: m.h });
  const coins = at.coins;
  at.passengers = [p.id];
  const done = must(apply(at, 'b', { k: 'site', act: 'land', id: p.id, port }));
  assert.deepEqual(done.passengers, []);
  assert.equal(done.sites[p.id].landed, port);
  assert.ok(done.coins > coins);
  assert.equal(apply(done, 'a', { k: 'site', act: 'land', id: p.id, port }).error, 'act');
});

test('the story has twelve pieces in pt-BR; pieces are found without repeats and read in order', () => {
  assert.equal(STORY.length, 12);
  STORY.forEach((p, i) => { assert.equal(p.n, i + 1); assert.ok(p.text.length > 120 && /[ãçéíóú]/.test(p.text), p.title); });
  const s = sea();
  assert.deepEqual(storyLog(s), []);
  let w = s;
  const stones = all().filter((x) => x.acts.includes('read'));
  let n = 0;
  for (const p of stones.slice(0, 14)) {
    const r = apply(w, 'a', { k: 'site', act: 'read', id: p.id, at: [p.x, p.z], t: T + n });
    if (!r.ok) continue;
    w = r.state; n++;
  }
  assert.ok(n >= 3, `${n} pieces read`);
  assert.equal(new Set(w.story).size, w.story.length, 'no piece twice');
  assert.deepEqual(storyLog(w).map((p) => p.n), [...w.story].sort((a, b) => a - b));
});

test('a clue says where the treasure is, drawn from the treasure\'s own spot', () => {
  const s = sea();
  useSea(s.seed);
  let named = 0, coast = 0;
  for (const b of all().filter((x) => x.kind === 'buried').slice(0, 60)) {
    const c = clueOf(b, 'map', 100);
    assert.equal(clueSpot(c).x, b.x);
    if (c.how === 'named') {
      named++;
      const from = siteById(c.from), rad = c.bearing * Math.PI / 180, d = c.paces * 0.75;
      const x = from.x + Math.sin(rad) * d, z = from.z - Math.cos(rad) * d;
      assert.ok(Math.hypot(wrapDx(x - b.x), z - b.z) < 1.2, `the clue leads to within a metre (${b.id})`);
      assert.ok(c.bearing >= 0 && c.bearing < 360 && /rumo \d+°/.test(c.text));
    } else {
      coast++;
      assert.equal(c.coast.length, 9);
      assert.deepEqual(c.mark, [b.x, b.z]);
      assert.ok(c.text.includes('costa'));
    }
  }
  assert.ok(named > 5, `${named} named, ${coast} coast`);
});

test('digging: a shovel, a clue, and the cold-to-warm of the words; the chest comes up once', () => {
  let s = sea();
  const b = all().find((x) => x.kind === 'buried' && x.from);
  assert.equal(apply(s, 'a', { k: 'dig', at: [b.x, b.z], t: T }).error, 'tool');
  s.inv.a.shovel = 1;
  assert.equal(apply(s, 'a', { k: 'dig', at: [b.x, b.z], t: T }).error, 'clue');
  // A bottle on the beach holds a map; here the clue is put in the hands as the loot of a bottle would.
  s.clues.push(clueOf(b, 'map', 1));
  assert.equal(warmth(s, b.x + 100, b.z).word, 'frio');
  assert.equal(apply(s, 'a', { k: 'dig', at: [b.x + 100, b.z], t: T }).error, 'frio');
  assert.equal(apply(s, 'a', { k: 'dig', at: [b.x + 25, b.z], t: T }).error, 'morno');
  assert.equal(apply(s, 'a', { k: 'dig', at: [b.x + 8, b.z], t: T }).error, 'quente');
  assert.equal(apply(s, 'a', { k: 'dig', at: [b.x + DIG - 0.5, b.z], t: T }).ok, true);
  const coins = s.coins;
  s = must(apply(s, 'a', { k: 'dig', at: [b.x, b.z + 1], t: T }));
  assert.ok(s.coins > coins && s.inv.a.shovel === 1);
  assert.ok(s.sites[b.id].taken !== undefined && s.clues[0].done);
  assert.equal(apply(s, 'a', { k: 'dig', at: [b.x, b.z], t: T + 1 }).error, 'clue', 'nothing left to dig for');
  // A bag too full to hold what comes up: the chest stays in the ground.
  const w = sea();
  w.inv.a = { shovel: 1, wood: 59 };
  w.clues.push(clueOf(b, 'map', 1));
  const r = apply(w, 'a', { k: 'dig', at: [b.x, b.z], t: T });
  assert.equal(r.error, 'full');
});

test('a bottle holds a map to a treasure not yet dug', () => {
  let s = sea();
  const p = first('bottle');
  s = must(apply(s, 'a', { k: 'site', act: 'open', id: p.id, at: [p.x, p.z], t: T }));
  assert.equal(s.clues.length, 1, 'a map in the hands');
  assert.equal(s.clues[0].kind, 'bottle');
  assert.equal(siteById(s.clues[0].site).kind, 'buried');
  assert.equal(s.coins, 30);
});

test('a sea from before this gains the new fields and loses nothing; a new sea has them', () => {
  const s = sea();
  for (const k of ['sites', 'clues', 'story', 'finds', 'passengers', 'quests', 'tables']) assert.ok(s[k] !== undefined, k);
  const old = structuredClone(s);
  for (const k of ['sites', 'clues', 'story', 'finds', 'passengers', 'quests', 'tables']) delete old[k];
  old.v = 9;
  old.coins = 77;
  const back = readIsland(old);
  assert.equal(back.v, VERSION);
  assert.equal(back.coins, 77);
  assert.deepEqual(back.clues, []);
  assert.deepEqual(back.sites, {});
  assert.deepEqual(back.quests, { log: [], taken: {}, done: 0 });
  assert.deepEqual(back.tables, {});
  // A sea that has found things keeps them through the hook.
  const kept = structuredClone(s);
  kept.v = 9; kept.clues = [{ id: 'c.x' }]; kept.sites = { 's1.0': { seen: 1 } };
  const r2 = readIsland(kept);
  assert.deepEqual(r2.clues, [{ id: 'c.x' }]);
  assert.deepEqual(r2.sites, { 's1.0': { seen: 1 } });
});
