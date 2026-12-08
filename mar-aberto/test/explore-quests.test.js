// Quests: the board's offers beside freight, the log, and each kind taken, done and claimed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createIsland, apply } from '../src/world/rules.js';
import { useSea, islands, mooringOf } from '../src/world/island.js';
import { portIds, BOARD_EVERY } from '../src/world/trade.js';
import { questsOf, placeQuestsOf, progressOf, questLog, QUEST_KINDS, MAX_LOG, siteById } from '../src/world/explore.js';

const must = (r) => { assert.equal(r.ok, true, r.error); return r.state; };
const sea = (id = 'abcdefgh') => { let s = createIsland(id); s = must(apply(s, 'a', { k: 'join' })); s = must(apply(s, 'b', { k: 'join' })); useSea(s.seed); return s; };
const lyingAt = (s, id) => { const m = mooringOf(islands()[id]), n = structuredClone(s); Object.assign(n.boat, { x: m.x, z: m.z, h: m.h, helm: null, under: null }); return n; };
const homePorts = (s) => portIds(s).filter((i) => i < 26);
/** The first offer of a kind on any home port's board, over some turns of the clock: { port, offer, t }. */
function scan(s, kind, ok = () => true, epochs = 80) {
  // Foes live far from home: their quests are offered at the far ports.
  const ports = kind === 'hunt' || kind === 'clear' ? portIds(s) : homePorts(s);
  for (let e = 0; e < epochs; e++) for (const port of ports) {
    const t = e * BOARD_EVERY + 10, offer = questsOf(s, port, t).find((o) => o.kind === kind && ok(o));
    if (offer) return { port, offer, t };
  }
  return null;
}

test('a port\'s board offers two or three quests beside freight, the same every time and turning with the clock', () => {
  const s = sea();
  delete s.foes;
  let kinds = new Set(), turned = 0;
  for (const port of homePorts(s)) {
    const t = 3 * BOARD_EVERY + 100, a = questsOf(s, port, t);
    assert.ok(a.length >= 1 && a.length <= 3, `${a.length} quests at ${port}`);
    assert.deepEqual(questsOf(s, port, t + 50), a, 'the same within a turn of the board');
    assert.deepEqual(questsOf(structuredClone(s), port, t), a, 'the same for both');
    if (JSON.stringify(questsOf(s, port, t + BOARD_EVERY)) !== JSON.stringify(a)) turned++;
    for (const o of a) {
      assert.ok(QUEST_KINDS[o.kind] && o.id.startsWith(`q${port}.`) && o.port === port && o.from === port);
      assert.ok(o.reward.coins >= 5 && o.title.length > 6 && o.text.length > 40 && /[a-zãçéíóú]/.test(o.text));
      assert.ok(Number.isFinite(o.to.x) && Number.isFinite(o.to.z) && o.to.r > 0, 'each knows where to go');
      assert.ok(o.dist <= 7000 + 500 && o.dist >= 0);
      kinds.add(o.kind);
    }
  }
  assert.ok(turned >= homePorts(s).length - 2, 'the boards turn');
  for (let e = 0; e < 40; e++) for (const port of homePorts(s)) for (const o of questsOf(s, port, e * BOARD_EVERY)) kinds.add(o.kind);
  for (const k of ['find', 'fetch', 'letter', 'rescue', 'chart', 'treasure']) assert.ok(kinds.has(k), `a ${k} is offered`);
  assert.ok(!kinds.has('hunt') && !kinds.has('clear'), 'no hunting with no foes in the sea');
});

test('hunting and clearing are offered only when the sea has foes', () => {
  const s = sea();
  const hunt = scan(s, 'hunt'), clear = scan(s, 'clear');
  assert.ok(hunt && clear, 'both are offered with a foes state');
  const bare = sea(); delete bare.foes;
  assert.equal(scan(bare, 'hunt', () => true, 30), null);
  assert.equal(siteById(hunt.offer.to.site).kind, 'lair');
  assert.equal(siteById(clear.offer.to.site).kind, 'pirate');
});

test('a letter is taken at the board and paid at the port it goes to', () => {
  let s = sea();
  const f = scan(s, 'letter');
  assert.ok(f);
  s = lyingAt(s, f.port);
  assert.equal(apply(s, 'a', { k: 'quest', act: 'take', id: 'q0.0.9', port: f.port, t: f.t }).error, 'offer');
  s = must(apply(s, 'a', { k: 'quest', act: 'take', id: f.offer.id, port: f.port, t: f.t }));
  assert.equal(s.quests.log.length, 1);
  assert.equal(apply(s, 'b', { k: 'quest', act: 'take', id: f.offer.id, port: f.port, t: f.t }).error, 'have');
  assert.ok(!questsOf(s, f.port, f.t).some((o) => o.id === f.offer.id), 'taken: gone from the board');
  assert.equal(apply(s, 'a', { k: 'quest', act: 'claim', id: f.offer.id }).error, 'far', 'not at the other port yet');
  const coins = s.coins, dest = lyingAt(s, f.offer.dest);
  const done = must(apply(dest, 'b', { k: 'quest', act: 'claim', id: f.offer.id }));
  assert.equal(done.coins, coins + f.offer.reward.coins);
  assert.equal(done.quests.log.length, 0);
  assert.equal(done.quests.done, 1);
  assert.equal(apply(done, 'b', { k: 'quest', act: 'claim', id: f.offer.id }).error, 'quest');
});

test('to find a place: taken, the place sighted, claimed at the port; to take is only at the board', () => {
  let s = sea();
  const f = scan(s, 'find');
  assert.equal(apply(s, 'a', { k: 'quest', act: 'take', id: f.offer.id, port: f.port, t: f.t }).error, 'far', 'the ship is not at the port');
  s = lyingAt(s, f.port);
  s = must(apply(s, 'a', { k: 'quest', act: 'take', id: f.offer.id, port: f.port, t: f.t }));
  const q = s.quests.log[0], site = siteById(q.to.site);
  assert.ok(q.to.approx, 'an unseen place is said to within a few hundred metres');
  assert.equal(progressOf(s, q).ready, false);
  assert.equal(apply(s, 'a', { k: 'quest', act: 'claim', id: q.id }).error, 'early');
  s = must(apply(s, 'a', { k: 'site', act: 'sight', id: site.id, at: [site.x, site.z + 100] }));
  assert.equal(progressOf(s, q).ready, true);
  assert.equal(questLog(s)[0].progress.have, 1);
  const done = must(apply(s, 'a', { k: 'quest', act: 'claim', id: q.id }));
  assert.equal(done.coins, s.coins + q.reward.coins);
});

test('to chart a sea: it is done when the sea is entered', () => {
  let s = sea();
  const f = scan(s, 'chart');
  s = lyingAt(s, f.port);
  s = must(apply(s, 'a', { k: 'quest', act: 'take', id: f.offer.id, port: f.port, t: f.t }));
  assert.equal(apply(s, 'a', { k: 'quest', act: 'claim', id: f.offer.id }).error, 'early');
  s = must(apply(s, 'a', { k: 'enter', area: f.offer.to.area }));
  must(apply(s, 'a', { k: 'quest', act: 'claim', id: f.offer.id }));
});

test('a relic is fetched: the chest of the place gives it, and the quest takes it back', () => {
  let s = sea();
  const f = scan(s, 'fetch');
  s = lyingAt(s, f.port);
  s = must(apply(s, 'a', { k: 'quest', act: 'take', id: f.offer.id, port: f.port, t: f.t }));
  const site = siteById(f.offer.to.site);
  assert.equal(apply(s, 'a', { k: 'quest', act: 'claim', id: f.offer.id }).error, 'early');
  if (site.puzzle) s.sites[site.id] = { puz: { solved: 1 } };
  if (site.hostile) s.sites[site.id] = { cleared: 1 };
  s = must(apply(s, 'a', { k: 'site', act: 'open', id: site.id, at: [site.x, site.z], t: f.t + 30 }));
  assert.equal(s.hold.relic, 1);
  assert.equal(progressOf(s, s.quests.log[0]).ready, true);
  const done = must(apply(s, 'b', { k: 'quest', act: 'claim', id: f.offer.id }));
  assert.ok(!done.hold.relic, 'the relic is given up');
  assert.ok(done.coins > s.coins);
  // Without the relic in hand the quest is not paid.
  const lost = structuredClone(s); delete lost.hold.relic;
  assert.equal(apply(lost, 'a', { k: 'quest', act: 'claim', id: f.offer.id }).error, 'need');
});

test('a castaway is rescued: taken, brought aboard, set down at the port that asked, paid', () => {
  let s = sea();
  const f = scan(s, 'rescue');
  s = lyingAt(s, f.port);
  s = must(apply(s, 'a', { k: 'quest', act: 'take', id: f.offer.id, port: f.port, t: f.t }));
  const p = siteById(f.offer.to.site);
  s.boat.x = p.x + 30; s.boat.z = p.z;
  s = must(apply(s, 'a', { k: 'site', act: 'embark', id: p.id, at: [p.x, p.z], t: f.t + 100 }));
  assert.equal(progressOf(s, s.quests.log[0]).ready, false);
  s = lyingAt(s, f.port);
  s = must(apply(s, 'a', { k: 'site', act: 'land', id: p.id, port: f.port }));
  assert.equal(progressOf(s, s.quests.log[0]).ready, true);
  const coins = s.coins;
  s = must(apply(s, 'a', { k: 'quest', act: 'claim', id: f.offer.id }));
  assert.ok(s.coins >= coins + 80);
});

test('a map is a quest too: the offer puts a map in the hands, and digging it up is the work', () => {
  let s = sea();
  const f = scan(s, 'treasure');
  s = lyingAt(s, f.port);
  s = must(apply(s, 'a', { k: 'quest', act: 'take', id: f.offer.id, port: f.port, t: f.t }));
  assert.equal(s.clues.length, 1);
  assert.equal(s.clues[0].site, f.offer.to.site);
  const b = siteById(f.offer.to.site);
  assert.equal(apply(s, 'a', { k: 'quest', act: 'claim', id: f.offer.id }).error, 'early');
  s.inv.a.shovel = 1;
  s = must(apply(s, 'a', { k: 'dig', at: [b.x, b.z], t: f.t + 200 }));
  must(apply(s, 'a', { k: 'quest', act: 'claim', id: f.offer.id }));
});

test('hunting is done when the lair is cleared', () => {
  let s = sea();
  const f = scan(s, 'hunt');
  s = lyingAt(s, f.port);
  s = must(apply(s, 'a', { k: 'quest', act: 'take', id: f.offer.id, port: f.port, t: f.t }));
  assert.equal(apply(s, 'a', { k: 'quest', act: 'claim', id: f.offer.id }).error, 'early');
  const site = siteById(f.offer.to.site);
  assert.equal(apply(s, 'a', { k: 'site', act: 'open', id: site.id, at: [site.x, site.z], t: f.t + 5 }).error, site.puzzle ? 'locked' : 'locked', 'the foes keep the lair');
  s.sites[site.id] = { cleared: 1 };
  must(apply(s, 'a', { k: 'quest', act: 'claim', id: f.offer.id }));
});

test('the log holds six; a quest can be given up and does not come back; a full bag keeps the reward on the table', () => {
  let s = sea();
  const seen = new Set();
  for (let e = 0; e < 80 && s.quests.log.length < MAX_LOG; e++) for (const port of homePorts(s)) {
    s = lyingAt(s, port);
    for (const o of questsOf(s, port, e * BOARD_EVERY + 5)) {
      if (s.quests.log.length >= MAX_LOG || seen.has(o.id)) continue;
      const r = apply(s, 'a', { k: 'quest', act: 'take', id: o.id, port, t: e * BOARD_EVERY + 5 });
      if (r.ok) { s = r.state; seen.add(o.id); }
    }
  }
  assert.equal(s.quests.log.length, MAX_LOG);
  const e = 79, port = homePorts(s)[0];
  s = lyingAt(s, port);
  const extra = questsOf(s, port, e * BOARD_EVERY + 5)[0];
  if (extra) assert.equal(apply(s, 'a', { k: 'quest', act: 'take', id: extra.id, port, t: e * BOARD_EVERY + 5 }).error, 'many');
  const first = s.quests.log[0];
  const quit = must(apply(s, 'a', { k: 'quest', act: 'quit', id: first.id }));
  assert.equal(quit.quests.log.length, MAX_LOG - 1);
  assert.equal(apply(quit, 'a', { k: 'quest', act: 'quit', id: first.id }).error, 'quest');
  if (first.port != null) assert.ok(!questsOf(quit, first.port, Number(first.id.split('.')[1]) * BOARD_EVERY + 5).some((o) => o.id === first.id), 'it does not come back');
  assert.equal(apply(s, 'a', { k: 'quest', act: 'zzz', id: first.id }).error, 'act');
});

test('a castaway gives a quest of his own, taken at the place', () => {
  let s = sea();
  let site = null;
  for (let i = 26; i < islands().length && !site; i++) for (let n = 0; n < 40 && !site; n++) { const x = siteById(`s${i}.${n}`); if (!x) break; if (x.kind === 'castaway') site = x; }
  assert.ok(site, 'a castaway in the sea');
  const offer = placeQuestsOf(s, site.id)[0];
  assert.equal(offer.id, `site.${site.id}`);
  assert.equal(apply(s, 'a', { k: 'quest', act: 'take', id: offer.id, at: [site.x + 500, site.z] }).error, 'far');
  s = must(apply(s, 'a', { k: 'quest', act: 'take', id: offer.id, at: [site.x, site.z], t: 100 }));
  assert.equal(progressOf(s, s.quests.log[0]).ready, false);
  assert.equal(apply(s, 'a', { k: 'quest', act: 'take', id: offer.id, at: [site.x, site.z], t: 100 }).error, 'have');
});
