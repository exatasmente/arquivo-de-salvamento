import test from 'node:test';
import assert from 'node:assert/strict';
import { createIsland, apply, readIsland, holdOf, holdRoom, VERSION } from '../src/world/rules.js';
import { useSea, islands, mooringOf, depthAt, buildable, keyOf, groundY } from '../src/world/island.js';
import { CARRY, countIn } from '../src/world/craft.js';
import {
  VALUE, TRADES, LEVELS, ROUTE_AT, BOARD_EVERY, MAX_CARGO, PURSE, RESTOCK, TRADER,
  portsOf, portOf, portIds, canFound, levelOf, goodsOf, capOf, quote, portView, atPort, boardOf, cargoIn, townOf,
  routesOf, openRoutes, laneOf, tradersOf, traderAt, pierHead, between, settle,
} from '../src/world/trade.js';

const must = (r) => { assert.equal(r.ok, true, r.error); return r.state; };
const T0 = 1_800_000_000;
const sea = (id = 'abcdefgh') => { let s = createIsland(id); s = must(apply(s, 'a', { k: 'join' })); s = must(apply(s, 'b', { k: 'join' })); return s; };
/** The same sea with the boat lying at a port's pier. */
const lyingAt = (s, id) => { const m = mooringOf(islands()[id]), n = structuredClone(s); Object.assign(n.boat, { x: m.x, z: m.z, h: m.h, helm: null, under: null }); return n; };
const harbours = (s) => portIds(s).filter((id) => islands()[id].harbour);

test('a sea has ports from its first day: the same for the same seed, none at home, one near enough for a first sail', () => {
  for (const id of ['abcdefgh', 'outro-mar', 'mais-um']) {
    const s = sea(id), ports = portsOf(s.seed), ids = Object.keys(ports).map(Number).filter((i) => i < 26);
    assert.deepEqual(portsOf(s.seed), ports);
    assert.ok(ids.length >= 6 && ids.length <= 8, `${ids.length} ports`);
    assert.ok(!ports[0], 'home has no port until the two found it');
    assert.ok(ids.some((i) => islands()[i].harbour), 'a harbour among them');
    const nearest = Math.min(...ids.map((i) => Math.hypot(islands()[i].x, islands()[i].z)));
    assert.ok(nearest < 900, `a port within a first sail (${nearest.toFixed(0)} m)`);
    for (const p of Object.values(ports)) {
      assert.deepEqual(p.makes, TRADES[p.kind].makes);
      assert.ok(p.name.length > 5 && (p.style === 'v' || p.style === 's'));
    }
  }
  for (const k of Object.keys(TRADES)) for (const item of [...TRADES[k].makes, ...TRADES[k].wants]) assert.ok(VALUE[item] > 0, item);
  for (const k of Object.keys(TRADES)) assert.equal(TRADES[k].makes.filter((i) => TRADES[k].wants.includes(i)).length, 0, `${k} never buys what it sells`);
});

test('prices follow the shelves: cheap where a thing is made, dear where it is wanted, and no coin from buying and selling in one place', () => {
  const s = sea(), id = portIds(s)[0], port = portOf(s, id), level = levelOf(s, id), cap = capOf(level), g = goodsOf(port, level);
  const made = g.makes[0], wanted = g.wants[0];
  assert.ok(quote(port, level, cap, 'buy', made, 10).coins < 10 * VALUE[made], 'cheap at a full warehouse');
  assert.ok(quote(port, level, 12, 'buy', made, 10).coins > quote(port, level, cap, 'buy', made, 10).coins, 'dearer as it empties');
  assert.ok(quote(port, level, 0, 'sell', wanted, 10).coins > 10 * VALUE[wanted], 'well paid where it is wanted');
  assert.ok(quote(port, level, cap - 10, 'sell', wanted, 10).coins < quote(port, level, 0, 'sell', wanted, 10).coins, 'less as the need is met');
  assert.equal(quote(port, level, cap, 'buy', wanted, 1).error, 'item');
  assert.equal(quote(port, level, 0, 'sell', made, 1).error, 'item');
  assert.equal(quote(port, level, 5, 'buy', made, 6).error, 'stock');
  assert.equal(quote(port, level, cap - 2, 'sell', wanted, 3).error, 'glut');
  // Carrying from where it is made to where it is wanted pays.
  for (const item of Object.keys(VALUE)) assert.ok(Math.floor(20 * VALUE[item] * 1.5 * 0.9) > Math.ceil(20 * VALUE[item] * 0.5 * 1.1), item);
});

test('buying and selling at a port moves coins, things and the shelves, and the shelves come back with time', () => {
  let s = sea();
  const id = harbours(s)[0], port = portOf(s, id), item = port.makes[0], want = port.wants[0];
  assert.equal(s.coins, PURSE);
  assert.equal(apply(s, 'a', { k: 'buy', port: id, item, n: 5, bag: 'hold', t: T0 }).error, 'far', 'the hold trades only with the boat lying there');
  s = lyingAt(s, id);
  const before = portView(s, id, T0).sells.find((l) => l.item === item);
  s = must(apply(s, 'a', { k: 'buy', port: id, item, n: 5, bag: 'hold', t: T0 }));
  assert.equal(s.hold[item], 5);
  assert.ok(s.coins < PURSE);
  assert.equal(portView(s, id, T0).sells.find((l) => l.item === item).stock, before.stock - 5);
  assert.equal(portView(s, id, T0 + RESTOCK).sells.find((l) => l.item === item).stock, before.stock, 'restocked');
  assert.equal(apply(s, 'a', { k: 'buy', port: id, item, n: 40, bag: 'me', t: T0 }).error, 'coins');
  s.coins = 100000;
  assert.equal(apply(s, 'a', { k: 'buy', port: id, item, n: 50, bag: 'me', t: T0 }).error, 'full', 'one carries so much');
  // Selling what it wants, out of one's own bag.
  s.inv.b[want] = 10;
  const coins = s.coins;
  assert.equal(apply(s, 'b', { k: 'sell', port: id, item: want, n: 11, bag: 'me', t: T0 }).error, 'need');
  s = must(apply(s, 'b', { k: 'sell', port: id, item: want, n: 10, bag: 'me', t: T0 }));
  assert.ok(s.coins > coins + 10 * VALUE[want], 'paid over its worth where it is wanted');
  assert.ok(s.ports[id].wealth > 0, 'and the port is the richer');
  assert.equal(apply(s, 'b', { k: 'sell', port: id, item, n: 1, bag: 'me', t: T0 }).error, 'item');
  assert.equal(apply(s, 'b', { k: 'buy', port: 0, item, n: 1, bag: 'me', t: T0 }).error, 'port');
});

test('a board offers freight, the same for both, changing with the clock; a jetty keeps loads small', () => {
  const s = sea();
  for (const id of portIds(s)) {
    const board = boardOf(s, id, T0);
    assert.deepEqual(boardOf(s, id, T0 + 5), board);
    assert.ok(board.length >= 3, `${id}: ${board.length} offers`);
    for (const o of board) {
      assert.ok(o.to !== id && portOf(s, o.to), 'to another port');
      assert.ok(portOf(s, id).makes.includes(o.item));
      assert.ok(o.pay > 0 && o.n > 0);
      if (!islands()[id].harbour || !islands()[o.to].harbour) assert.ok(o.n <= 20, `a lightered load is small (${o.n})`);
    }
  }
  const id = portIds(s)[0];
  assert.notDeepEqual(boardOf(s, id, T0 + BOARD_EVERY).map((o) => o.id), boardOf(s, id, T0).map((o) => o.id));
  // A longer haul of the same load pays more.
  const all = portIds(s).flatMap((p) => boardOf(s, p, T0));
  const per = (o) => o.pay / (o.n * VALUE[o.item]);
  const far = all.reduce((a, b) => (b.far > a.far ? b : a)), near = all.reduce((a, b) => (b.far < a.far ? b : a));
  assert.ok(per(far) > per(near));
});

test('a freight is taken at its port, fills the hold, and is paid where it is delivered; three deliveries open a route', () => {
  let s = sea();
  const [from] = harbours(s);
  const offer = boardOf(s, from, T0).find((o) => islands()[o.to].harbour) ?? boardOf(s, from, T0)[0];
  assert.equal(apply(s, 'a', { k: 'take', port: from, offer: offer.id, t: T0 }).error, 'far');
  s = lyingAt(s, from);
  assert.equal(apply(s, 'a', { k: 'take', port: from, offer: 'nope', t: T0 }).error, 'offer');
  const room = holdRoom(s);
  s = must(apply(s, 'a', { k: 'take', port: from, offer: offer.id, t: T0 }));
  assert.equal(cargoIn(s), offer.n);
  assert.equal(holdRoom(s), room - offer.n, 'freight takes the hold');
  assert.equal(apply(s, 'b', { k: 'take', port: from, offer: offer.id, t: T0 }).error, 'offer', 'taken once');
  assert.ok(!boardOf(s, from, T0).some((o) => o.id === offer.id));
  // The hold's own things and the freight share its room.
  s.inv.a = { wood: 60 };
  s = must(apply(s, 'a', { k: 'move', from: 'me', to: 'hold', item: 'wood', n: 60 }));
  assert.ok(countIn(s.hold) + cargoIn(s) <= holdOf(s));
  assert.equal(apply(s, 'a', { k: 'deliver', id: offer.id, t: T0 + 600 }).error, 'far');
  const there = islands()[offer.to].harbour ? lyingAt(s, offer.to) : (() => { const n = structuredClone(s), h = pierHead(islands()[offer.to]); n.dinghy = { on: 'water', x: h.x + 4, z: h.z + 4, h: 0, oars: null }; Object.assign(n.boat, { x: h.x + 300, z: h.z }); return n; })();
  assert.ok(atPort(there, offer.to));
  const coins = there.coins;
  s = must(apply(there, 'b', { k: 'deliver', id: offer.id, t: T0 + 600 }));
  assert.equal(s.coins, coins + offer.pay);
  assert.equal(s.cargo.length, 0);
  assert.ok(s.ports[offer.to].wealth >= offer.n * VALUE[offer.item]);
  assert.ok(s.ports[from].wealth > 0, 'the port it left gains a little too');
  assert.deepEqual(routesOf(s).map((r) => [r.n, r.open]), [[1, false]]);
  assert.equal(apply(s, 'a', { k: 'deliver', id: offer.id, t: T0 + 700 }).error, 'cargo');
  // Two more between the same two ports, whatever way: a route.
  s.routes[Object.keys(s.routes)[0]] = ROUTE_AT - 1;
  s = lyingAt(s, from);
  const again = boardOf(s, from, T0 + 2 * BOARD_EVERY).find((o) => o.to === offer.to);
  if (again) {
    s = must(apply(s, 'a', { k: 'take', port: from, offer: again.id, t: T0 + 2 * BOARD_EVERY }));
    s = lyingAt(s, offer.to);
    if (!islands()[offer.to].harbour) { const h = pierHead(islands()[offer.to]); s.dinghy = { on: 'water', x: h.x + 4, z: h.z + 4, h: 0, oars: null }; }
    s = must(apply(s, 'a', { k: 'deliver', id: again.id, t: T0 + 2 * BOARD_EVERY + 900 }));
    assert.equal(openRoutes(s, from), 1);
    assert.equal(openRoutes(s, offer.to), 1);
  }
});

test('no more freights than the two can keep track of, none that does not fit, and one given up does not come back', () => {
  let s = lyingAt(sea(), harbours(sea())[0]);
  const from = harbours(s)[0];
  let taken = 0;
  for (let e = 0; taken <= MAX_CARGO && e < 12; e++) for (const o of boardOf(s, from, T0 + e * BOARD_EVERY)) {
    const r = apply(s, 'a', { k: 'take', port: from, offer: o.id, t: T0 + e * BOARD_EVERY });
    if (r.ok) { s = r.state; taken++; } else assert.ok(['many', 'full'].includes(r.error), r.error);
  }
  assert.ok(s.cargo.length <= MAX_CARGO && cargoIn(s) <= holdOf(s));
  const one = s.cargo[0];
  s = must(apply(s, 'b', { k: 'drop', id: one.id }));
  assert.ok(!s.cargo.some((c) => c.id === one.id));
  assert.equal(apply(s, 'b', { k: 'drop', id: one.id }).error, 'cargo');
});

test('a settlement grows with the wealth that reaches it and the routes that join it, and never shrinks', () => {
  let s = sea();
  const id = portIds(s).find((p) => portOf(s, p).base === 1), other = portIds(s).find((p) => p !== id);
  assert.equal(levelOf(s, id), 1);
  s.ports[id] = { wealth: LEVELS[2].wealth + 10, level: 1, stock: {}, at: null };
  assert.equal(levelOf(s, id), 1, 'wealth alone is not enough: it needs a route');
  s.routes[`${Math.min(id, other)}-${Math.max(id, other)}`] = ROUTE_AT;
  assert.equal(levelOf(s, id), 2);
  assert.equal(portView(s, id, T0).title, LEVELS[2].name);
  assert.ok(goodsOf(portOf(s, id), 2).makes.length > goodsOf(portOf(s, id), 1).makes.length, 'a bigger place trades more things');
  // An open route keeps bringing wealth, by the clock.
  const a = structuredClone(s); settle(a, id, T0); const w0 = a.ports[id].wealth; settle(a, id, T0 + 3600);
  assert.ok(a.ports[id].wealth > w0);
  // Never under what it was.
  a.routes = {};
  assert.equal(levelOf(a, id), 2);
  const v = portView(s, id, T0);
  assert.deepEqual(v.next, { title: LEVELS[3].name, wealth: LEVELS[3].wealth, routes: LEVELS[3].routes });
});

test('a trading post founds a settlement on an island with no port, the home island too; once trade reaches it, it stays', () => {
  let s = sea();
  s = must(apply(s, 'a', { k: 'mode', free: true }));
  assert.ok(canFound(s, 0));
  const taken = portIds(s)[0], isl = islands()[taken];
  // On an island that has a port already: no.
  let spot = null;
  for (let a = 0; a < 6.3 && !spot; a += 0.3) { const x = isl.x + Math.cos(a) * isl.r * 0.4, z = isl.z + Math.sin(a) * isl.r * 0.4; if (groundY(x, z) !== null) spot = [x, z]; }
  assert.equal(apply(s, 'a', { k: 'station', kind: 'post', at: spot, yaw: 0 }).error, 'port');
  s = must(apply(s, 'a', { k: 'station', kind: 'post', at: [6, 14], yaw: 0 }));
  const post = s.stations.at(-1);
  assert.equal(s.ports[0].post, post.id);
  assert.equal(portOf(s, 0).name, 'Porto da Casa');
  assert.ok(portIds(s).includes(0));
  assert.equal(apply(s, 'b', { k: 'station', kind: 'post', at: [-10, 14], yaw: 0 }).error, 'port', 'one settlement an island');
  // Its shelves start bare and fill; its board offers freight; other boards may now send freight to it.
  assert.equal(portView(s, 0, T0).sells[0].stock, 0);
  const filled = structuredClone(s); settle(filled, 0, T0); settle(filled, 0, T0 + RESTOCK);
  assert.equal(filled.ports[0].stock[portOf(s, 0).makes[0]], capOf(1));
  assert.ok(boardOf(s, 0, T0).length >= 3);
  // Nothing came to it yet: it can be taken up again, and the island is free.
  const back = must(apply(s, 'a', { k: 'station', id: post.id }));
  assert.ok(!back.ports[0] && canFound(back, 0));
  // Trade reached it: it is a town now.
  s.inv.a[portOf(s, 0).wants[0]] = 5;
  s = must(apply(s, 'a', { k: 'sell', port: 0, item: portOf(s, 0).wants[0], n: 5, bag: 'me', t: T0 }));
  assert.equal(apply(s, 'a', { k: 'station', id: post.id }).error, 'town');
});

test('a town\'s houses stand on ground one can build on, apart from each other and from what the two built, and those that stood stay as it grows', () => {
  for (const seaId of ['abcdefgh', 'outro-mar']) {
    let s = sea(seaId);
    for (const id of portIds(s).filter((i, k) => i < 26 || k % 9 === 0)) {
      const key = (c) => `${c[0]},${c[2]}`;
      let before = null;
      for (let level = 1; level <= 5; level++) {
        s.ports[id] = { wealth: 0, level, stock: {}, at: null };
        const town = townOf(s, id);
        assert.deepEqual(townOf(s, id), town);
        assert.equal(town.level, Math.max(level, portOf(s, id).base));
        assert.ok(town.lots.length <= LEVELS[town.level].houses);
        if (islands()[id].r >= 60) assert.ok(town.lots.length >= LEVELS[town.level].houses * 0.7, `${seaId} ${id} level ${town.level}: ${town.lots.length} of ${LEVELS[town.level].houses} houses`);
        else assert.ok(town.lots.length >= 2, `${seaId} ${id} (r ${islands()[id].r}) level ${town.level}: ${town.lots.length} houses`);
        const cols = new Map();
        for (const lot of town.lots) {
          assert.ok(lot.cells.length > 0 && Math.abs(lot.front[0]) + Math.abs(lot.front[1]) === 1);
          for (const c of lot.cells) {
            assert.ok(buildable(c[0], c[2]), `lot ${lot.id} on buildable ground`);
            assert.ok(!cols.has(key(c)) || cols.get(key(c)) === lot.id, 'no two lots on a column');
            cols.set(key(c), lot.id);
          }
        }
        // A column's width between lots: a street.
        for (const [k, lot] of cols) { const [x, z] = k.split(',').map(Number); for (const [dx, dz] of [[1, 0], [0, 1], [1, 1], [1, -1]]) { const o = cols.get(`${x + dx},${z + dz}`); assert.ok(o === undefined || o === lot, 'lots do not touch'); } }
        if (town.lots.length) assert.equal(town.lots[0].use, 'warehouse');
        if (before) assert.deepEqual(town.lots.slice(0, before.length).map((l) => l.id), before.map((l) => l.id), 'the houses that stood stay');
        // On an island with room, a house that stood is the same house: its use, its cells, its door.
        if (before && town.lots.length === LEVELS[town.level].houses) assert.deepEqual(town.lots.slice(0, before.length), before, `${seaId} ${id} level ${town.level}: what stood is unchanged`);
        // One of each place a size gains (the warehouses come in a row: one more at each size that gains one).
        const gains = LEVELS.slice(1, town.level + 1).flatMap((l) => l.gains);
        for (const use of new Set(gains)) if (town.lots.length >= 9) { const n = town.lots.filter((l) => l.use === use).length; assert.ok(n >= 1 && n <= gains.filter((u) => u === use).length, `${seaId} ${id} level ${town.level}: ${n} ${use}`); }
        before = town.lots;
      }
      delete s.ports[id];
    }
  }
  // The town gives way to the two.
  let s = sea();
  const id = portIds(s)[0];
  s.ports[id] = { wealth: 0, level: 3, stock: {}, at: null };
  const lot = townOf(s, id).lots[1];
  s.built[keyOf(lot.cells[0])] = 'v';
  const after = townOf(s, id);
  assert.ok(!after.lots.some((l) => l.id === lot.id), 'the lot they built on is not raised');
  for (const l of after.lots) for (const c of l.cells) assert.ok(Math.max(Math.abs(c[0] - lot.cells[0][0]), Math.abs(c[2] - lot.cells[0][2])) > 1, 'and nothing stands against their room');
  // The rest of the town does not move for it: every other house is where it was, and only the one that takes
  // over what the lost house was for changes.
  const was = new Map(townOf(Object.assign(sea(), { ports: s.ports }), id).lots.map((l) => [l.id, l]));
  assert.equal(after.lots.length, was.size - 1, 'the town is one house smaller');
  const changed = after.lots.filter((l) => JSON.stringify(was.get(l.id)) !== JSON.stringify(l));
  assert.ok(after.lots.every((l) => was.has(l.id)) && changed.length <= 1, `at most one other house changes (${changed.length})`);
  if (lot.use !== 'house') assert.ok(after.lots.some((l) => l.use === lot.use), `the town keeps its ${lot.use}`);
});

test('a lane between two ports stays in water a ship floats in, and a trading ship sails it by the clock', () => {
  for (const seaId of ['abcdefgh', 'outro-mar', 'mais-um']) {
    const s = sea(seaId), ids = portIds(s).filter((i) => i < 26);
    for (const a of ids) for (const b of ids) {
      if (a >= b) continue;
      const lane = laneOf(a, b);
      assert.deepEqual(laneOf(b, a), lane.slice().reverse());
      let length = 0;
      for (let i = 0; i + 1 < lane.length; i++) {
        const [px, pz] = lane[i], [qx, qz] = lane[i + 1], l = Math.hypot(qx - px, qz - pz);
        length += l;
        for (let d = 0; d <= l; d += 6) {
          const x = px + (qx - px) * d / l, z = pz + (qz - pz) * d / l;
          // The legs in to the two piers end at the pier heads; everywhere else it is the open sea.
          const end = (i === 0 && d < 90) || (i === lane.length - 2 && l - d < 90);
          assert.ok(depthAt(x, z) > (end ? 0.3 : 4), `${seaId} ${a}-${b}: ${depthAt(x, z).toFixed(1)} m of water at leg ${i}, ${d.toFixed(0)} m`);
        }
      }
      assert.ok(length < between(a, b) * 2.2 + 400, `${seaId} ${a}-${b}: a lane of ${length.toFixed(0)} m for ${between(a, b).toFixed(0)} m apart`);
    }
  }
  const s = sea(), [a, b] = portIds(s);
  s.routes[`${a}-${b}`] = ROUTE_AT;
  const [ship] = tradersOf(s);
  assert.ok(ship && tradersOf(s).length === 1);
  s.routes[`${a}-${b}`] = ROUTE_AT * 4;
  assert.equal(tradersOf(s).length, 2);
  // It moves no faster than it sails, lies at both ends in turn, and is where it is for both.
  const round = 2 * (ship.length / TRADER.speed + TRADER.stay), seen = new Set();
  let last = traderAt(ship, T0);
  assert.deepEqual(traderAt(ship, T0), last);
  for (let t = T0 + 5; t < T0 + round + 10; t += 5) {
    const p = traderAt(ship, t);
    assert.ok(Math.hypot(p.x - last.x, p.z - last.z) <= TRADER.speed * 5 + 0.01, 'no jumps');
    if (p.at != null) seen.add(p.at);
    last = p;
  }
  assert.deepEqual([...seen].sort((x, y) => x - y), [a, b].sort((x, y) => x - y));
});

test('a sea from before there were ports comes forward with a purse and empty books', () => {
  const s = sea();
  const old = structuredClone(s);
  old.v = 5; delete old.coins; delete old.ports; delete old.routes; delete old.cargo; delete old.taken;
  const now = readIsland(old);
  assert.equal(now.v, VERSION);
  assert.equal(now.coins, PURSE);
  assert.deepEqual([now.ports, now.routes, now.cargo, now.taken], [{}, {}, [], {}]);
  assert.deepEqual(now.built, s.built);
  assert.ok(readIsland(structuredClone(s)));
  assert.ok(CARRY > 0);
});

test('the ports of the globe: lazy, by island; their boards look only at the home ports and at far ports the two have found within reach', () => {
  const s = sea('abcdefgh'), far = islands().filter((i) => i.id >= 26 && i.port);
  assert.ok(far.length > 60 && Object.keys(portsOf(s.seed)).length === Object.keys(portsOf(s.seed)).filter((i) => i < 26).length + far.length);
  const id = far.find((i) => i.r >= 600).id, port = portOf(s, id);
  assert.ok(port && port.name.length > 6 && port.born);
  assert.ok(boardOf(s, id, T0).length >= 0);
  // A freight from a home port goes to home ports until a far one is found and is near enough.
  const home = portIds(s).find((i) => i < 26);
  for (let k = 0; k < 20; k++) for (const o of boardOf(s, home, T0 + k * BOARD_EVERY)) assert.ok(o.to < 26, 'nothing is offered to a port the two have not found');
  const t0 = performance.now();
  for (const i of far.slice(0, 6)) for (let level = 1; level <= 5; level += 4) { s.ports[i.id] = { wealth: 0, level, stock: {}, at: null }; const town = townOf(s, i.id); assert.ok(town.lots.length >= 2, `${i.name} level ${level}`); }
  assert.ok(performance.now() - t0 < 6000, 'towns of great islands are made on demand, quickly enough');
});
