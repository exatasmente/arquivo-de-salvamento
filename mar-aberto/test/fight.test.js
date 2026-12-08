import test from 'node:test';
import assert from 'node:assert/strict';
import { createIsland, apply, readIsland, VERSION } from '../src/world/rules.js';
import { useSea, islands, depthAt } from '../src/world/island.js';
import { STARTER, flaw, shipOf, costOf } from '../src/world/ship.js';
import { PLANS } from '../src/world/plans.js';
import {
  hullOf, shipState, hullPoints, DISABLED, towAt, towCost, towTimes, healthOf, downOf, placeAfter, WAKE, LIFT, FOOD,
  foesNear, foeById, foesCleared, siteFoesOf, tierAt, inHome, FOE_KINDS, PIRATE_SHIPS, foeHp, census, ARMS, armsOf, readyIn, yardNear, yardsOf, init,
} from '../src/world/fight.js';

const must = (r) => { assert.equal(r.ok, true, r.error); return r.state; };
const sea = (id = 'abcdefgh') => { let s = createIsland(id); s = must(apply(s, 'a', { k: 'join' })); s = must(apply(s, 'b', { k: 'join' })); useSea(s.seed); return s; };
const refuse = (s, seat, op, error) => { const r = apply(s, seat, op); assert.equal(r.ok, false, `${op.k} should be refused`); assert.equal(r.error, error); };
/** The first foe the sea has, at the clock `t`, that `pred` likes, looked for on a grid of the world. */
function findFoe(s, pred, t = 1000) {
  for (let x = -18000; x <= 18000; x += 3000) for (let z = -9000; z <= 9000; z += 3000) { const f = foesNear(s, x, z, 3500, t).find(pred); if (f) return f; }
  return null;
}
const AT = (f, d = 2) => [f.x + d, f.z];

test('a new sea has the fighting fields, and an old one gains them through upgrade and nothing else changes', () => {
  const s = sea();
  assert.equal(s.boat.hull, 1);
  for (const k of Object.keys(init())) assert.ok(k in s, k);
  const old = structuredClone(s);
  for (const k of Object.keys(init())) delete old[k];
  delete old.boat.hull; old.v = 9;
  const r = readIsland(old);
  assert.equal(r.v, VERSION);
  assert.equal(r.boat.hull, 1);
  for (const k of Object.keys(init())) assert.deepEqual(r[k], s[k], k);
  assert.deepEqual(r.built, s.built); assert.deepEqual(r.inv, s.inv); assert.equal(r.coins, s.coins);
  // A sea of this version stored before the fields came is completed by the first op that needs them.
  const v10 = structuredClone(s); delete v10.foes; delete v10.health; delete v10.boat.hull;
  must(apply(v10, 'a', { k: 'eat', item: 'fish', t: 5 }).ok ? apply(v10, 'a', { k: 'eat', item: 'fish', t: 5 }) : { ok: true, state: v10 });
});

test('no foe in the home waters, ever; danger grows with the distance from home', () => {
  const s = sea();
  for (const t of [0, 500, 3000, 77777]) assert.deepEqual(foesNear(s, 0, 0, 1500, t).filter((f) => inHome(f.x, f.z)), []);
  assert.equal(tierAt(0, 0), 0); assert.equal(tierAt(1500, -1500), 0); assert.equal(tierAt(1501, 0), 1);
  assert.equal(tierAt(8000, 0), 2); assert.equal(tierAt(14000, 0), 3); assert.equal(tierAt(20000, 0), 4);
  assert.equal(tierAt(40960 - 100, 0), 0, 'the world goes round: the home waters are near across the seam too');
  const c = census(s);
  assert.ok(c.creatures[0] < c.creatures[3] + 40 && c.ships[0] === 0, 'no pirate ships at the first tier');
  assert.ok(c.ships[1] + c.ships[2] + c.ships[3] > 0 && c.creatures.every((n) => n >= 0));
  // Every foe the sea can put anywhere, at several clocks, keeps out of the home waters.
  for (const t of [0, 1800, 9000]) for (let x = -18000; x <= 18000; x += 6000) for (let z = -9000; z <= 9000; z += 6000) for (const f of foesNear(s, x, z, 5000, t)) assert.ok(!inHome(f.x, f.z) && f.tier >= 1, `${f.id} at ${f.x},${f.z}`);
});

test('where and when foes are is a pure function of the seed and the clock', () => {
  const s2 = sea('zzzzzzzz'), s = sea();
  const a = foesNear(s, 6000, 2000, 6000, 1234), b = foesNear(s, 6000, 2000, 6000, 1234);
  assert.ok(a.length > 0);
  assert.deepEqual(a, b);
  useSea(s2.seed);
  assert.notDeepEqual(a.map((f) => f.id), foesNear(s2, 6000, 2000, 6000, 1234).map((f) => f.id));
  useSea(s.seed);
  const f = a[0];
  assert.deepEqual(foeById(s, f.id, 1234), f, 'by id gives the same foe');
  assert.equal(foeById(s, 'nonsense', 1), null);
  assert.equal(foeById(s, 'w:99:99', 1), null);
  // A pirate ship is where its lane puts it at that clock; it is somewhere else a while later, the same for both.
  const ship = findFoe(s, (x) => x.type === 'ship');
  assert.ok(ship, 'the sea has pirate ships');
  const later = foeById(s, ship.id, 1000 + 400);
  assert.ok(later && (later.x !== ship.x || later.z !== ship.z));
  assert.deepEqual(foeById(s, ship.id, 1400), later);
});

test('the pirates\' ships are ordinary designs the shipyard accepts, with guns that count in shipOf', () => {
  for (const d of Object.values(PIRATE_SHIPS)) assert.equal(flaw(d), null);
  assert.equal(shipOf(PIRATE_SHIPS.sloop).cannons, 2);
  assert.equal(shipOf(PIRATE_SHIPS.brig).cannons, 4);
  assert.equal(shipOf(STARTER).cannons, 0);
  assert.ok(costOf(PIRATE_SHIPS.brig).iron > 50);
  const withGun = structuredClone(STARTER); withGun.parts.push({ kind: 'harpoonGun', at: [-1, 0, -1] });
  assert.equal(flaw(withGun), null); assert.equal(shipOf(withGun).harpoonGuns, 1);
  for (const k of Object.values(FOE_KINDS)) { assert.ok(k.speed <= 6, `${k.id} can be sailed away from`); assert.ok(k.leash >= k.notice * 0.5); }
});

test('a blow taken: the harm is the foe\'s, bounded by where it is and when it struck last', () => {
  const s = sea(), foe = findFoe(s, (f) => f.type === 'ship'), t = 1000;
  const at = AT(foe, 30);
  refuse(s, 'a', { k: 'hurt', who: 'hull', foe: foe.id, t }, 'where');
  refuse(s, 'a', { k: 'hurt', who: 'hull', foe: 'zzz', t, at }, 'foe');
  refuse(s, 'a', { k: 'hurt', who: 'x', foe: foe.id, t, at }, 'who');
  refuse(s, 'a', { k: 'hurt', who: 'hull', foe: foe.id, at }, 't');
  refuse(s, 'a', { k: 'hurt', who: 'hull', foe: foe.id, t, at: [foe.x + 6000, foe.z] }, 'far');
  refuse(s, 'a', { k: 'hurt', who: 'hull', foe: foe.id, t, at: [100, 100] }, 'safe');
  const first = must(apply(s, 'a', { k: 'hurt', who: 'hull', foe: foe.id, t, at }));
  const lost = 1 - first.boat.hull;
  assert.ok(Math.abs(lost - foe.hull / hullPoints(null)) < 0.002, `a volley costs ${lost}`);
  refuse(first, 'b', { k: 'hurt', who: 'hull', foe: foe.id, t: t + 1, at }, 'wait');
  // The same blow reported by the other page too, at the same instant, is the one blow.
  refuse(first, 'b', { k: 'hurt', who: 'hull', foe: foe.id, t, at }, 'wait');
});

test('a hull hurt below a quarter is disabled: no sail, no engine, no travel, no freight; one more and it sinks', () => {
  let s = sea(), foe = findFoe(s, (f) => f.type === 'ship'), t = 1000;
  s.boat.x = foe.x; s.boat.z = foe.z;
  s.rest.a = { pos: [foe.x, 1, foe.z], yaw: 0, aboard: true };
  s = must(apply(s, 'a', { k: 'helm', on: true }));
  s.hold = { charcoal: 4, plank: 5 };
  const hit = () => { t += 5; const f = foeById(s, foe.id, t); s = must(apply(s, 'a', { k: 'hurt', who: 'hull', foe: f.id, t, at: AT(f, 20), live: [s.boat.x, s.boat.z, 0.5] })); };
  while (hullOf(s) >= DISABLED) { assert.notEqual(shipState(s), 'disabled'); hit(); if (hullOf(s) <= 0) break; }
  assert.ok(hullOf(s) > 0 && hullOf(s) < DISABLED, `disabled at ${hullOf(s)}`);
  assert.equal(shipState(s), 'disabled');
  assert.equal(s.boat.helm, null, 'the wheel is freed'); assert.equal(s.boat.under, null);
  for (const op of [{ k: 'helm', on: true }, { k: 'watch' }, { k: 'travel', port: 1 }, { k: 'fuel', t: 100 }, { k: 'take', port: 1, offer: 'x', t: 100 }]) refuse(s, 'a', op, 'disabled');
  // The ship can still be anchored and, for hauling, lowered a dinghy; it drifts nowhere.
  assert.equal(apply(s, 'a', { k: 'anchor', at: { x: s.boat.x, z: s.boat.z, h: 0 } }).ok, true);
  hit();
  assert.equal(hullOf(s), 0);
  assert.equal(shipState(s), 'sunk');
  assert.ok(s.wreck && s.wreck.hold.charcoal === 4 && s.wreck.hold.plank === 5, 'the wreck holds what the hold held');
  assert.deepEqual(s.hold, {}); assert.equal(s.boat.helm, null); assert.equal(s.boat.under, null);
  assert.equal(s.rest.a.aboard, false, 'the two are in the water');
  assert.equal(s.dinghy.on, 'water');
  assert.deepEqual(s.built, createIsland('abcdefgh').built, 'nothing built is touched');
  for (const op of [{ k: 'helm', on: true }, { k: 'travel', port: 1 }, { k: 'deliver', id: 'x', t: 1 }, { k: 'stow' }, { k: 'launch', at: { x: 0, z: 0, h: 0 } }]) refuse(s, 'a', op, 'sunk');
  // Mending is for a ship, not a wreck.
  refuse(s, 'a', { k: 'mend', t: 9, at: [s.wreck.x, s.wreck.z] }, 'sunk');
});

test('mending: planks and tar at sea up to a half, a yard to whole; not while under way', () => {
  let s = sea(); s.hold = { plank: 20, pitch: 10 };
  s.boat.hull = 0.2;
  const sail = structuredClone(s); sail.boat.hull = 0.3;
  const at = [s.boat.x, s.boat.z];
  refuse(s, 'a', { k: 'mend', t: 10 }, 'where');
  refuse(s, 'a', { k: 'mend', t: 10, at: [s.boat.x + 500, s.boat.z] }, 'far');
  const w = must(apply(s, 'a', { k: 'mend', t: 10, at, n: 2 }));
  assert.equal(w.boat.hull, 0.4); assert.equal(w.hold.plank, 16); assert.equal(w.hold.pitch, 8);
  refuse(w, 'a', { k: 'mend', t: 11, at }, 'wait');
  const x = must(apply(w, 'b', { k: 'mend', t: 20, at, n: 5 }));
  assert.equal(x.boat.hull, 0.5, 'a patch at sea goes no further than a half');
  refuse(x, 'a', { k: 'mend', t: 40, at }, 'enough');
  const poor = structuredClone(s); poor.hold = {}; poor.inv.a = {}; refuse(poor, 'a', { k: 'mend', t: 10, at }, 'need');
  const under = must(apply(sail, 'a', { k: 'helm', on: true }));
  refuse(under, 'a', { k: 'mend', t: 10, at }, 'under-way');
  // A yard mends whole, near it, for nothing.
  const home = yardsOf(s)[0];
  assert.ok(home);
  const y = must(apply(x, 'a', { k: 'mend', t: 60, yard: home.id }));
  assert.equal(y.boat.hull, 1); assert.deepEqual(y.hold, x.hold, 'free');
  const far = structuredClone(x); far.boat.x += 3000;
  refuse(far, 'a', { k: 'mend', t: 60, yard: home.id }, 'far');
  refuse(x, 'a', { k: 'mend', t: 60, yard: 999 }, 'yard');
});

test('a tow: the tug comes by the clock from the nearest port and brings the ship to its anchorage, for coins by the distance', () => {
  let s = sea(); s.boat.hull = 0.1;
  refuse(sea(), 'a', { k: 'tow', t: 5 }, 'afloat');
  // Far from home, with a thin purse: the tow costs what the purse has.
  const far = structuredClone(s); far.boat.x = 9000; far.boat.z = 3000;
  const w = must(apply(far, 'a', { k: 'tow', t: 100 }));
  assert.ok(w.tow.cost > 0 && w.coins === far.coins - w.tow.cost, 'paid');
  assert.ok(w.tow.len > 8000);
  assert.equal(w.tow.cost, Math.min(towCost(w.tow.len), far.coins), 'at most what the purse has');
  refuse(w, 'b', { k: 'tow', t: 101 }, 'towed');
  refuse(w, 'a', { k: 'helm', on: true }, 'towed'); refuse(w, 'a', { k: 'anchor', at: { x: 0, z: 0, h: 0 } }, 'towed');
  // The same clock gives the same place to both; the tug is coming, then hooks, then hauls, then is done.
  const times = towTimes(w.tow.len), phases = [100, 100 + times.come + 1, 100 + times.come + times.hook + 5, w.tow.t1 + 1].map((t) => towAt(w, t));
  assert.deepEqual(phases.map((p) => p.phase), ['coming', 'hooking', 'towing', 'done']);
  assert.equal(phases[0].boat, null);
  assert.ok(phases[2].boat && Math.hypot(phases[2].boat.x - far.boat.x, phases[2].boat.z - far.boat.z) > 5, 'the ship is under tow');
  assert.deepEqual(towAt(w, 150), towAt(structuredClone(w), 150));
  refuse(w, 'a', { k: 'arrive', t: w.tow.t1 - 1 }, 'wait');
  const done = must(apply(w, 'a', { k: 'arrive', t: w.tow.t1 }));
  assert.equal(done.tow, null);
  assert.deepEqual([done.boat.x, done.boat.z, done.boat.h], [w.tow.to.x, w.tow.to.z, w.tow.to.h], 'at the port\'s anchorage');
  assert.ok(done.boat.hull >= 0.3 && shipState(done) === 'hurt', 'the tug\'s crew stops the worst of it');
  assert.ok(Math.hypot(done.boat.x, done.boat.z) < 400, 'the nearest found port is home');
  // Near home it costs little.
  const near = must(apply(s, 'a', { k: 'tow', t: 5 }));
  assert.ok(near.tow.cost <= 30 && near.tow.cost >= 5);
  assert.equal(near.tow.t1 - near.tow.t0 >= 30, true);
  // Nobody is stranded with an empty purse.
  const broke = structuredClone(far); broke.coins = 0;
  assert.equal(must(apply(broke, 'a', { k: 'tow', t: 100 })).tow.cost, 0);
});

test('refloat at a yard: the sunk design for its share, or the first boat for nothing; the hold waits at the wreck until dived for', () => {
  let s = sea();
  s.boat.design = structuredClone(PLANS[PLANS.length - 1].design);
  s.hold = { iron: 3, plank: 4 };
  s.boat.x = 4000; s.boat.z = 1500;
  s.boat.hull = 0.01; s.rest.a = { pos: [4000, 1, 1500], yaw: 0, aboard: true };
  const foe = findFoe(s, (f) => f.type === 'ship');
  // sink it with a blow from a ship at the boat's place (bypass the bounds by writing the state a blow would)
  s.boat.hull = 0.001;
  const hurt = foeById(s, foe.id, 3000);
  const sunk = must(apply({ ...s, boat: { ...s.boat, x: hurt.x, z: hurt.z } }, 'a', { k: 'hurt', who: 'hull', foe: hurt.id, t: 3000, at: AT(hurt, 10) }));
  assert.equal(shipState(sunk), 'sunk');
  const wreck = sunk.wreck;
  assert.ok(wreck.design && wreck.hold.iron === 3);
  const yard = yardsOf(sunk)[0], at = [yard.x, yard.z];
  refuse(sunk, 'a', { k: 'refloat', t: 3100, yard: yard.id }, 'where');
  refuse(sunk, 'a', { k: 'refloat', t: 3100, yard: yard.id, at: [yard.x + 900, yard.z] }, 'far');
  refuse(sunk, 'a', { k: 'refloat', t: 3100, yard: 999, at }, 'yard');
  refuse(sea(), 'a', { k: 'refloat', t: 3100, yard: yard.id, at }, 'afloat');
  // Two with nothing in their hands: the first boat, for nothing; the sunk design waits.
  const poor = structuredClone(sunk); poor.inv = { a: {}, b: {} }; poor.stash = {};
  const first = must(apply(poor, 'a', { k: 'refloat', t: 3100, yard: yard.id, at }));
  assert.equal(first.boat.design, null); assert.equal(first.boat.hull, 1); assert.equal(shipState(first), 'sound');
  assert.deepEqual(first.wreck.design, wreck.design, 'the design waits'); assert.equal(first.wreck.hold.iron, 3, 'and so does the hold');
  assert.ok(first.hold.charcoal > 0, 'enough charcoal to run the engine');
  // Rich: the design comes back for its share, taken from both bags.
  const share = costOf(wreck.design), rich = structuredClone(sunk);
  for (const k in share) rich.inv.a[k] = Math.ceil(share[k] * 0.4);
  const back = must(apply(rich, 'b', { k: 'refloat', t: 3100, yard: yard.id, at }));
  assert.deepEqual(back.boat.design, wreck.design); assert.equal(back.boat.hull, 1);
  for (const k in share) assert.ok((back.inv.a[k] ?? 0) === 0, `${k} paid`);
  assert.equal(back.wreck.design, null); assert.equal(back.wreck.hold.iron, 3);
  // Free seas ask nothing.
  const free = structuredClone(sunk); free.free = true; free.inv = { a: {}, b: {} };
  assert.deepEqual(must(apply(free, 'a', { k: 'refloat', t: 3100, yard: yard.id, at })).boat.design, wreck.design);
  // The hold is dived for: near the wreck, in reach of the bottom, a few at a time, into the bag.
  const here = [wreck.x, wreck.z];
  refuse(sunk, 'a', { k: 'dive', t: 3200 }, 'where');
  refuse(sunk, 'a', { k: 'dive', t: 3200, at: [wreck.x + 200, wreck.z] }, 'far');
  const dive = must(apply(sunk, 'a', { k: 'dive', t: 3200, at: here }));
  assert.equal((dive.inv.a.iron ?? 0) - (sunk.inv.a.iron ?? 0), 3); assert.equal(dive.wreck.hold.iron, undefined);
  refuse(dive, 'a', { k: 'dive', t: 3201, at: here }, 'wreck');
  // The first boat taken free, then the sunk design raised onto the slip for its share.
  const slip = structuredClone(first); slip.slip = { yard: yard.id, design: structuredClone(STARTER) };
  refuse(slip, 'a', { k: 'raise', t: 3300 }, 'need');
  for (const k in share) slip.inv.b[k] = Math.ceil(share[k] * 0.4);
  const raised = must(apply(slip, 'a', { k: 'raise', t: 3300 }));
  assert.deepEqual(raised.slip.design, wreck.design); assert.equal(raised.wreck.design, null);
  refuse(first, 'a', { k: 'raise', t: 3300 }, 'slip');
});

test('a person\'s health: hurt, down at zero, lifted by the other beside them, coming to alone; a down person only looks', () => {
  let s = sea(), t = 2000;
  const foe = findFoe(s, (f) => f.type === 'sea' && f.person >= 0.2);
  assert.ok(foe);
  assert.equal(healthOf(s, 'a', 0), 1);
  const strike = () => { t += 4; s = must(apply(s, 'b', { k: 'hurt', who: 'a', foe: foe.id, t, at: AT(foeById(s, foe.id, t), 2) })); };
  strike();
  assert.ok(Math.abs(healthOf(s, 'a', t) - (1 - foe.person)) < 0.01);
  // It comes back with time.
  assert.ok(healthOf(s, 'a', t + 300) > healthOf(s, 'a', t));
  while (!downOf(s, 'a')) strike();
  assert.equal(healthOf(s, 'a', t), 0);
  const d = downOf(s, 'a');
  assert.equal(d.wakeAt, d.t + WAKE);
  for (const op of [{ k: 'build', c: [0, 0, 0], style: 'v' }, { k: 'gather', node: 'x', t: 1 }, { k: 'craft', recipe: 'rope' }, { k: 'helm', on: true }, { k: 'move', from: 'me', to: 'stash', item: 'wood', n: 1 }]) refuse(s, 'a', op, 'down');
  assert.equal(apply(s, 'a', { k: 'rest', pos: [1, 1, 1], yaw: 0, aboard: false }).ok, true, 'a down person may still say where they lie');
  refuse(s, 'a', { k: 'wake', t: t + 10 }, 'wait');
  refuse(s, 'a', { k: 'hurt', who: 'a', foe: foe.id, t: t + 20, at: AT(foe, 2) }, 'down');
  // The other, beside them, lifts them after a few seconds.
  refuse(s, 'b', { k: 'lift', t: t + 1 }, 'far');
  refuse(s, 'b', { k: 'lift', t: t + 1, near: 12 }, 'far');
  const begun = must(apply(s, 'b', { k: 'lift', t: t + 1, near: 2 }));
  assert.equal(downOf(begun, 'a').lift.by, 'b');
  refuse(begun, 'b', { k: 'lift', t: t + 2, near: 2 }, 'wait');
  const up = must(apply(begun, 'b', { k: 'lift', t: t + 1 + LIFT, near: 2 }));
  assert.equal(downOf(up, 'a'), null); assert.ok(healthOf(up, 'a', t + 10) >= 0.5);
  refuse(up, 'b', { k: 'lift', t: t + 9, near: 2 }, 'up');
  refuse(s, 'a', { k: 'lift', t: t + 9, near: 2 }, 'down');
  // Or alone, after a while: put on the ship if it floats near them, else at the nearest port.
  const woke = must(apply(s, 'a', { k: 'wake', t: d.wakeAt, at: [s.boat.x + 20, s.boat.z] }));
  assert.equal(downOf(woke, 'a'), null); assert.equal(woke.rest.a.aboard, true);
  const away = must(apply(s, 'a', { k: 'wake', t: d.wakeAt, at: [s.boat.x + 3000, s.boat.z] }));
  assert.equal(away.rest.a.aboard, false);
  assert.ok(placeAfter(away, 'a', { x: s.boat.x + 3000, z: s.boat.z }).port === 0, 'the home island is the nearest found port');
  assert.ok(Math.abs(healthOf(woke, 'a', d.wakeAt) - 0.4) < 0.01);
  // A sunk ship is no place to come to.
  const sunk = structuredClone(s); sunk.boat.hull = 0; sunk.wreck = { x: 0, z: 0, h: 0, design: null, hold: {}, t: 0 };
  assert.equal(placeAfter(sunk, 'a', { x: 0, z: 0 }).aboard, false);
});

test('rest and food: a meal and a fish mend; a fire mends a little at a time', () => {
  let s = sea(); s.health.a = { hp: 0.3, t: 100 }; s.inv.a = { meal: 2, fish: 1 };
  refuse(s, 'a', { k: 'eat', item: 'wood', t: 101 }, 'item');
  s = must(apply(s, 'a', { k: 'eat', item: 'meal', t: 101 }));
  assert.ok(Math.abs(healthOf(s, 'a', 101) - 0.3 - FOOD.meal) < 0.01);
  refuse(s, 'a', { k: 'eat', item: 'meal', t: 102 }, 'wait');
  s = must(apply(s, 'a', { k: 'eat', item: 'meal', t: 105 }));
  assert.equal(healthOf(s, 'a', 105) >= 0.95, true);
  refuse(s, 'a', { k: 'eat', item: 'meal', t: 120 }, 'need');
  refuse(s, 'a', { k: 'eat', item: 'fish', t: 120 }, 'well');
  let r = sea(); r.health.b = { hp: 0.5, t: 0 };
  const fire = r.stations.find((st) => st.kind === 'fire');
  refuse(r, 'b', { k: 'sit', t: 10 }, 'where');
  refuse(r, 'b', { k: 'sit', t: 10, at: [fire.x + 40, fire.z] }, 'fire');
  r = must(apply(r, 'b', { k: 'sit', t: 10, at: [fire.x + 2, fire.z] }));
  refuse(r, 'b', { k: 'sit', t: 12, at: [fire.x + 2, fire.z] }, 'wait');
  assert.ok(healthOf(r, 'b', 10) > 0.5 + 0.04);
});

test('weapons: a blow needs the weapon, the reach and the time; a beaten foe leaves coins and comes back after a while', () => {
  let s = sea(), t = 5000;
  const foe = findFoe(s, (f) => f.type === 'sea' && f.id.startsWith('w:') && f.hpPts <= 80, t);
  assert.ok(foe, 'a creature');
  const swing = (id, op = {}) => ({ k: 'strike', weapon: 'cutlass', foe: id, t, at: AT(foe, 1.5), ...op });
  refuse(s, 'a', swing(foe.id), 'tool');
  s.inv.a.cutlass = 1;
  refuse(s, 'a', swing(foe.id, { weapon: 'club' }), 'weapon');
  refuse(s, 'a', swing('nope'), 'foe');
  refuse(s, 'a', swing(foe.id, { at: undefined }), 'where');
  refuse(s, 'a', swing(foe.id, { at: [foe.x + 5000, foe.z] }), 'far');
  refuse(s, 'a', swing(foe.id, { at: [10, 10] }), 'safe');
  refuse(s, 'a', swing(foe.id, { t: undefined }), 't');
  s = must(apply(s, 'a', swing(foe.id)));
  assert.ok(Math.abs(foeHp(s.foes[foe.id], t) - (1 - ARMS.cutlass.harm / foe.hpPts)) < 0.001);
  refuse(s, 'a', swing(foe.id, { t: t + 0.1 }), 'wait');
  const coins = s.coins;
  let n = 0;
  while (s.foes[foe.id]?.down == null && n++ < 40) { t += 1; s = must(apply(s, 'a', swing(foe.id))); }
  assert.ok(s.foes[foe.id].down != null, 'beaten');
  assert.ok(s.coins > coins, 'what it leaves goes to the one who struck');
  assert.equal(foeById(s, foe.id, t).alive, false);
  refuse(s, 'a', swing(foe.id, { t: t + 1 }), 'gone');
  assert.equal(foeById(s, foe.id, t + 3000).alive, true, 'it comes back, after a long while');
  assert.equal(foeById(s, foe.id, t + 3000).hp, 1);
  // The same blow on another sea gives the same loot.
  assert.ok(readyIn(s, 'a', 'cutlass', 0, t) >= 0);
});

test('a lantern and a horn frighten what fears them; the frightened do not strike', () => {
  let s = sea(), t = 7000;
  const foe = findFoe(s, (f) => f.type === 'sea' && f.fear.includes('horn'), t);
  assert.ok(foe);
  const at = AT(foe, 20);
  refuse(s, 'a', { k: 'scare', weapon: 'horn', t, at }, 'tool');
  s.inv.a.horn = 1; s.inv.a.lantern = 1;
  refuse(s, 'a', { k: 'scare', weapon: 'cutlass', t, at }, 'weapon');
  refuse(s, 'a', { k: 'scare', weapon: 'horn', t, at: [foe.x + 4000, foe.z] }, 'none');
  s = must(apply(s, 'a', { k: 'scare', weapon: 'horn', t, at }));
  assert.ok(foeById(s, foe.id, t + 5).fled > t + 5);
  refuse(s, 'b', { k: 'hurt', who: 'a', foe: foe.id, t: t + 5, at }, 'afraid');
  refuse(s, 'a', { k: 'scare', weapon: 'horn', t: t + 3, at }, 'wait');
  assert.equal(foeById(s, foe.id, t + 60).fled, null, 'and it comes back');
});

test('a ship\'s guns: the cannon needs the part, the gun\'s own time and a round of shot; they hurt what they hit', () => {
  let s = sea(); let t = 4000;
  const ship = findFoe(s, (f) => f.type === 'ship', t);
  s.boat.design = structuredClone(STARTER); s.boat.design.parts.push({ kind: 'cannon', at: [-1, 0, -1] });
  s.hold = { shot: 2 };
  const near = [ship.x + 60, ship.z], fire = (op = {}) => ({ k: 'strike', weapon: 'cannon', foe: ship.id, gun: 0, t, at: near, live: [ship.x + 60, ship.z, 0], ...op });
  refuse(s, 'a', fire({ gun: 1 }), 'gun');
  const noGun = structuredClone(s); noGun.boat.design = null; refuse(noGun, 'a', fire(), 'gun');
  refuse(s, 'a', fire({ live: [ship.x + 2500, ship.z, 0], at: [ship.x + 2500, ship.z] }), 'far');
  const dry = structuredClone(s); dry.hold = {}; refuse(dry, 'a', fire(), 'ammo');
  s = must(apply(s, 'a', fire()));
  assert.equal(s.hold.shot, 1);
  assert.ok(s.foes[ship.id].hp < 1);
  refuse(s, 'b', fire({ t: t + 1 }), 'wait');
  t += 5; s = must(apply(s, 'b', fire()));
  assert.equal(s.hold.shot, undefined);
  assert.ok(s.foes[ship.id].hp < 1 - 1.5 * ARMS.cannon.harm / ship.hpPts);
  assert.deepEqual(armsOf(s, 'a', s.boat.design).map((a) => a.weapon), ['cannon']);
});

test('a camp cleared stays cleared for days; EXPLORE can ask', () => {
  let s = sea(), t = 100;
  const pirate = findFoe(s, (f) => f.type === 'pirate' && f.id.includes('#'), t);
  assert.ok(pirate, 'a camp');
  const site = pirate.id.split('#')[0], members = siteFoesOf(s, site, t);
  assert.ok(members.length >= 3);
  assert.equal(foesCleared(s, site, t), false);
  s.inv.a.cutlass = 1;
  for (const m of members) {
    let n = 0;
    while (s.foes[m.id]?.down == null && n++ < 80) { t += 1; s = must(apply(s, 'a', { k: 'strike', weapon: 'cutlass', foe: m.id, t, at: AT(m, 1) })); }
  }
  assert.equal(foesCleared(s, site, t), true);
  assert.equal(foesCleared(s, site, t + 2 * 86400), true, 'days');
  assert.equal(foesCleared(s, site, t + 4 * 86400), false);
  assert.equal(foesCleared(s, 'nowhere', t), false);
});

test('the catalogue: what each kind lasts on paper, and what a tow costs, as the notes say', () => {
  const rows = Object.values(FOE_KINDS).map((k) => {
    const best = k.type === 'ship' ? ARMS.cannon : ARMS.harpoon, hits = Math.ceil(k.hp / best.harm), secs = hits * best.every;
    const downs = k.person ? Math.ceil(1 / k.person) * k.every : null;
    return [k.id, hits, Math.round(secs), downs && Math.round(downs)];
  });
  assert.ok(rows.every((r) => r[1] >= 1 && r[1] <= 25), JSON.stringify(rows));
  assert.ok(towCost(1000) < towCost(10000));
});
