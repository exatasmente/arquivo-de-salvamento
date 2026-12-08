import test from 'node:test';
import assert from 'node:assert/strict';
import { createIsland, apply, canBuild, carried, prune, countOf, restOf, readIsland, VERSION, FISH_EVERY } from '../src/world/rules.js';
import { ITEMS, RECIPES, ROOM_COST, START, CARRY, countIn, missing, listed } from '../src/world/craft.js';
import { NODE_KINDS, all, nodesOf, nodeById, nodesNear, yieldOf } from '../src/world/nodes.js';
import {
  SEA, REACH, MAX_LEVELS, STARTERS, SPAWN, useSea, islands, islandsOf, shoreOf, groundY, pierAt, mooringOf, nearestIsland,
  baseLevel, buildable, columnGround, columnOf, keyOf, windAt, weatherAt, squallsAt, terrainY, depthAt, riverAt,
} from '../src/world/island.js';
const TAU = Math.PI * 2, wrapA = (a) => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };
import { step, meet, afloat, underKeel, drive, wing, moored, bowOf, BOAT, DINGHY, NO_GO } from '../src/world/sail.js';
import { STARTER, PARTS, CELL_COST, PERSON, HEADROOM, SLEVEL, flaw, shipOf, costOf, costBetween, withEngine } from '../src/world/ship.js';
import { PLANS, PLAN_BY_ID } from '../src/world/plans.js';
import { designOf, makeOf, holdOf, berthOf, launchOf, yardFits, SLIP, HAUL } from '../src/world/rules.js';
import { HOME_YARD } from '../src/world/island.js';

const must = (r) => { assert.equal(r.ok, true, r.error); return r.state; };
/** A sea with both seated, where rooms cost nothing: for the tests that are not about what things cost. */
const both = (id = 'abcdefgh') => { let s = createIsland(id); s = must(apply(s, 'a', { k: 'join' })); s = must(apply(s, 'b', { k: 'join' })); s = must(apply(s, 'a', { k: 'mode', free: true })); s.rev = 2; return s; };
/** The same, with things costing what they cost. */
const paying = (id = 'abcdefgh') => { let s = createIsland(id); s = must(apply(s, 'a', { k: 'join' })); s = must(apply(s, 'b', { k: 'join' })); s = must(apply(s, 'a', { k: 'mode', free: false })); s.rev = 2; return s; };

test('a sea is an archipelago made from its seed: the same seed the same sea, another seed another', () => {
  const a = islandsOf(123).slice(0, 26), b = islandsOf(123).slice(0, 26), c = islandsOf(124).slice(0, 26);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
  assert.ok(a.length >= 20, `many islands (${a.length})`);
  assert.notDeepEqual(a.slice(1).map((i) => [i.x, i.z]), c.slice(1).map((i) => [i.x, i.z]));
  assert.deepEqual([a[0].x, a[0].z, a[0].r], [c[0].x, c[0].z, c[0].r], 'the home island is the same in every sea');
  for (const isl of a) {
    assert.ok(Math.abs(isl.x) < SEA && Math.abs(isl.z) < SEA);
    for (const o of a) if (o !== isl) assert.ok(Math.hypot(o.x - isl.x, o.z - isl.z) > o.reach + isl.reach + 100, `${isl.id} and ${o.id} leave a channel`);
  }
  const near = a.slice(1).map((i) => Math.hypot(i.x, i.z)).sort((p, q) => p - q);
  assert.ok(near[0] < 520, `an island within a short sail of home (${Math.round(near[0])} m)`);
  assert.ok(new Set(a.map((i) => i.kind)).size >= 4, 'islands of several kinds');
});

test('every island has dry land inside its shore, a bottom that falls away outside it, a pier, and a place to tie up', () => {
  for (const seed of [1, 99, 123456]) {
    for (const isl of useSea(seed).slice(0, 26)) {
      let wet = 0;
      for (let d = 0; d < 360; d += 15) {
        const a = d * Math.PI / 180, r = shoreOf(isl, a), c = Math.cos(a), s = Math.sin(a);
        // A river's mouth is the one place where the shore is water.
        if (groundY(isl.x + c * (r - 1), isl.z + s * (r - 1)) === null) wet++;
        const out = [isl.x + c * (r + 30), isl.z + s * (r + 30)];
        if (!pierAt(...out) && !isl.spits.length) assert.equal(groundY(...out), null, `island ${isl.id}: water thirty metres off the shore at ${d}`);
        assert.ok(depthAt(isl.x + c * (r + 95), isl.z + s * (r + 95)) > 10, `island ${isl.id}: deep sea off its shelf at ${d}`);
      }
      assert.ok(wet <= (isl.river ? 3 : 0), `island ${isl.id}: dry land inside the shore all round (${wet} wet)`);
      const p = isl.dock, end = [p.x + p.c * (p.d1 - 1), p.z + p.s * (p.d1 - 1)], land = [p.x + p.c * (p.d0 + 0.5), p.z + p.s * (p.d0 + 0.5)];
      assert.equal(groundY(...end), p.y, 'the end of the pier is its deck');
      assert.ok(groundY(...land) >= p.y, 'the pier meets the land');
      const m = mooringOf(isl);
      // A harbour's pier stands in water the boat can lie in; any other is a jetty where only the dinghy floats.
      assert.ok(afloat(m.x, m.z, isl.harbour ? BOAT : DINGHY), `island ${isl.id} (${isl.kind}${isl.harbour ? ', harbour' : ''}): the mooring floats (${depthAt(m.x, m.z).toFixed(2)} m)`);
      assert.ok(Math.hypot(m.x - end[0], m.z - end[1]) < 9, 'and is a step from the deck');
    }
  }
});

test('the sea shoals to the shore: long shallows off sand, deep water close to rock, in a bay and off a harbour pier', () => {
  const sea = useSea(5).slice(0, 26);
  assert.ok(sea.length >= 20 && sea.filter((i) => i.river).length >= 2 && sea.filter((i) => i.harbour).length >= 4 && sea.some((i) => i.spits.length), 'great islands with rivers, harbours and sand bars');
  assert.ok(Math.max(...sea.map((i) => i.r)) > 150, 'islands much bigger than home');
  // The bottom only ever falls as one goes out, on a plain shore.
  const off = (isl, a, out) => { const r = shoreOf(isl, a); return depthAt(isl.x + Math.cos(a) * (r + out), isl.z + Math.sin(a) * (r + out)); };
  const plain = (isl) => { for (let a = 0; a < TAU; a += 0.3) { if (isl.bays.some((b) => Math.abs(wrapA(a - b.a)) < 1) || Math.abs(wrapA(a - isl.pier)) < 0.7 || (isl.river && Math.abs(wrapA(a - isl.river.a)) < 0.9) || isl.spits.some((q) => wrapA(a - q.a0) > -0.3 && wrapA(a - q.a1) < 0.3)) continue; return a; } return null; };
  const sand = sea.find((i) => i.kind === 'areia' && plain(i) !== null), rock = sea.find((i) => i.kind === 'rocha' && plain(i) !== null);
  for (const isl of [sand, rock, sea[0]]) { const a = plain(isl); let last = -9; for (let o = 0; o <= 140; o += 5) { const d = off(isl, a, o); assert.ok(d >= last - 1e-9, `${isl.kind}: the bottom falls as one goes out`); last = d; } }
  const twenty = (isl) => off(isl, plain(isl), 20);
  assert.ok(twenty(sand) < BOAT.draft && twenty(rock) > 4, `twenty metres off: sand ${twenty(sand).toFixed(1)} m, rock ${twenty(rock).toFixed(1)} m`);
  assert.ok(off(sand, plain(sand), 12) < 0.3, 'a sand shore dries well out from the dunes');
  // A bay: the shore is bitten in, and the water in it is deep close to land.
  const bay = sea.find((i) => i.bays.length), b = bay.bays[0];
  assert.ok(shoreOf(bay, b.a) < shoreOf(bay, b.a + b.w * 3) * 0.9, 'a bay bites into the coast');
  assert.ok(off(bay, b.a, 8) > BOAT.draft + 0.5, `and is deep close in (${off(bay, b.a, 8).toFixed(1)} m at eight metres)`);
  // The home pier stands in deep water; its beaches shelve.
  assert.ok(depthAt(mooringOf(sea[0]).x, mooringOf(sea[0]).z) > 3 && off(sea[0], Math.PI, 15) < 1);
});

test('a great island has a river: a brook at its spring, wide at its mouth, with a bar a dinghy crosses and the boat does not', () => {
  const sea = useSea(5).slice(0, 26), isl = sea.find((i) => i.river), pts = isl.river.pts;
  const at = (t) => { const i = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1))), u = t * (pts.length - 1) - i; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u]; };
  for (let t = 0.05; t <= 0.8; t += 0.05) { const [x, z] = at(t); assert.ok(depthAt(x, z) > 0.4 && afloat(x, z, DINGHY), `the dinghy floats up the river at ${t.toFixed(2)} (${depthAt(x, z).toFixed(2)} m)`); assert.equal(groundY(x, z), null); }
  assert.ok(riverAt(0.1).half < 3.5 && riverAt(0.75).half > 6 && riverAt(0.75).deep > riverAt(0.1).deep);
  const [bx, bz] = at(0.9);
  assert.ok(afloat(bx, bz, DINGHY) && !afloat(bx, bz, BOAT), `the bar at the mouth: ${depthAt(bx, bz).toFixed(2)} m`);
  // The banks: dry land a few metres either side of the middle reaches.
  const [mx, mz] = at(0.4), [nx, nz] = at(0.42), len = Math.hypot(nx - mx, nz - mz), px = -(nz - mz) / len, pz = (nx - mx) / len;
  assert.ok(groundY(mx + px * 14, mz + pz * 14) !== null && groundY(mx - px * 14, mz - pz * 14) !== null, 'dry banks');
  // A sand bar off a gentle shore, with water behind it.
  const sp = sea.find((i) => i.spits.length), q = sp.spits[0], a = q.a0 + (q.a1 - q.a0) * 0.6, rs = shoreOf(sp, a) + q.off;
  const P = (r) => [sp.x + Math.cos(a) * r, sp.z + Math.sin(a) * r];
  assert.ok(terrainY(...P(rs)) > 0.4, 'the bar stands out of the water');
  const lagoon = depthAt(...P(rs - q.off * 0.22));
  assert.ok(lagoon > 0.3 && lagoon < BOAT.draft, `a lagoon behind it, for the dinghy (${lagoon.toFixed(2)} m)`);
});

test('the wind is the same for both, never dead, and alive: it shifts by the minute and changes over place and time', () => {
  useSea(77);
  assert.deepEqual(windAt(100, -40, 3600), windAt(100, -40, 3600));
  let lo = Infinity, hi = 0, fairHi = 0;
  for (let t = 0; t < 7200; t += 60) for (const [x, z] of [[0, 0], [600, -300], [-900, 800]]) {
    const w = Math.hypot(...windAt(x, z, t)); lo = Math.min(lo, w); hi = Math.max(hi, w);
    if (weatherAt(x, z, t).storm === 0) fairHi = Math.max(fairHi, w);
  }
  assert.ok(lo >= 1.5 && fairHi <= 13.5 && hi <= 24 && hi - lo > 3, `between a breeze and a blow (${lo.toFixed(1)}..${fairHi.toFixed(1)} fair, ${hi.toFixed(1)} in a squall)`);
  assert.notDeepEqual(windAt(0, 0, 0), windAt(0, 0, 1800));
  assert.notDeepEqual(windAt(0, 0, 0), windAt(800, 800, 0));
  // Over five minutes at one spot the wind's direction swings by more than ten degrees, and its strength by more than a metre a second.
  const dirs = [], speeds = [];
  for (let t = 5000; t < 5300; t += 5) { const w = windAt(0, 80, t); dirs.push(Math.atan2(w[1], w[0])); speeds.push(Math.hypot(...w)); }
  assert.ok(Math.max(...dirs) - Math.min(...dirs) > 0.18, `the direction shifts (${(Math.max(...dirs) - Math.min(...dirs)).toFixed(2)} rad)`);
  assert.ok(Math.max(...speeds) - Math.min(...speeds) > 1, 'puffs and lulls');
  // And not so wildly that a boat cannot be sailed: from one second to the next it barely moves.
  for (let t = 5000; t < 5060; t++) { const a = windAt(0, 80, t), b = windAt(0, 80, t + 1); assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.9); }
});

test('the weather is the same for both: fair most of the time, with squalls that come and go, rain under them and fog now and then', () => {
  useSea(77);
  assert.deepEqual(weatherAt(100, -40, 3600), weatherAt(100, -40, 3600));
  let stormy = 0, fair = 0, foggy = 0, n = 0, maxSwell = 0;
  for (let t = 0; t < 6 * 3600; t += 30) {
    const w = weatherAt(0, 0, t); n++;
    for (const k of ['cover', 'rain', 'storm', 'fog']) assert.ok(w[k] >= 0 && w[k] <= 1, `${k} between 0 and 1`);
    assert.ok(w.rain === 0 || w.cover > 0.5, 'it only rains under cloud');
    assert.ok(w.swell > 0.7 && w.swell < 2.8 && w.ressaca >= 0 && w.ressaca <= 1 && w.runup >= 0.4 && w.runup <= 4);
    if (w.storm > 0.5) stormy++;
    if (w.storm === 0 && w.cover < 0.5) fair++;
    if (w.fog > 0.3) foggy++;
    maxSwell = Math.max(maxSwell, w.swell);
  }
  assert.ok(stormy > 0 && stormy / n < 0.2, `a squall passes over home now and then (${(100 * stormy / n).toFixed(1)}% of six hours)`);
  assert.ok(fair / n > 0.45, `and it is fair most of the time (${(100 * fair / n).toFixed(0)}%)`);
  assert.ok(maxSwell > 1.6 && maxSwell < 2.8, `the sea gets up in a squall, short of a gale (${maxSwell.toFixed(2)})`);
  // A ressaca: the sea gets up under a fair sky, for a good while, and the wash climbs the beach.
  let hours = 0, fairDays = 0, top = 0;
  for (let t = 0; t < 24 * 3600; t += 60) { const w = weatherAt(0, 0, t); if (w.ressaca > 0.5) { hours += 1 / 60; if (w.storm === 0) fairDays++; top = Math.max(top, w.runup); } }
  assert.ok(hours > 1 && hours < 9, `a ressaca comes some hours of a day (${hours.toFixed(1)})`);
  assert.ok(fairDays > 20 && top > 1.5 && weatherAt(0, 0, 100).runup < 1.2, `with or without a squall, and the wash climbs ${top.toFixed(1)} m of beach`);
  let anyFog = false;
  for (let t = 0; t < 12 * 3600 && !anyFog; t += 60) for (const [x, z] of [[0, 0], [700, 0], [-700, 500]]) if (weatherAt(x, z, t).fog > 0.3) anyFog = true;
  assert.ok(anyFog, 'fog lies on part of the sea at some hour');
  // In the middle of a living squall the wind is much harder than outside it.
  let found = null;
  for (let t = 0; t < 4 * 3600 && !found; t += 20) for (const q of squallsAt(t)) if (q.life > 0.9 && Math.abs(q.x) < SEA && Math.abs(q.z) < SEA) { found = { q, t }; break; }
  assert.ok(found, 'a squall at full strength');
  const inside = Math.hypot(...windAt(found.q.x + found.q.r * 0.3, found.q.z, found.t)), outside = Math.hypot(...windAt(found.q.x + found.q.r * 3, found.q.z, found.t));
  assert.ok(inside > outside * 1.3, `harder inside (${inside.toFixed(1)} against ${outside.toFixed(1)})`);
  assert.equal(weatherAt(found.q.x, found.q.z, found.t).rain, 1);
  // A squall moves at a walking pace: one can watch it come.
  const later = squallsAt(found.t + 60).find((q) => q.r === found.q.r);
  assert.ok(Math.hypot(later.x - found.q.x, later.z - found.q.z) < 150, 'a squall does not jump');
});

const NORTH = [0, 7];   // a 7 m/s wind from the north (the air moves south)
/** A boat in open water, sail up, heading `h`. */
function openWater(h) { useSea(5); const b = moored(900, 900, h); b.sail = 1; assert.ok(afloat(b.x, b.z)); return b; }
/** Sailed for `secs` with those hands; `hold` keeps the heading fixed (a perfect helmsman). */
function sailed(h, secs, hands = {}, wind = NORTH, hold = true) {
  let b = openWater(h);
  for (let i = 0; i < secs * 60; i++) { b = step(b, { sail: 1, sheet: null, wheel: 0, ...hands }, wind, 1 / 60); if (hold) { b.h = h; b.r = 0; } }
  return b;
}
const DEG = Math.PI / 180;

test('a boat sails like a boat: not into the wind, best across it, leaning and slipping to leeward, with weight', () => {
  assert.ok(meet({ h: 0, u: 0 }, NORTH).beta < 0.01, 'bow to a north wind: dead ahead');
  assert.ok(Math.abs(meet({ h: -90 * DEG, u: 0 }, NORTH).beta - Math.PI / 2) < 0.01, 'heading east: on the beam');
  assert.equal(meet({ h: -90 * DEG, u: 0 }, NORTH).side, -1, 'heading east, a north wind comes over the port side');
  const [l0] = wing(0), [l1] = wing(0.34), [l2, d2] = wing(1.3);
  assert.ok(l0 === 0 && l1 > 1.2 && l2 < l1 * 0.7 && d2 > 1, 'a sail pulls best near twenty degrees and stalls flat to the wind');
  const into = sailed(0, 30), high = sailed(-25 * DEG, 60), close = sailed(-45 * DEG, 60), beam = sailed(-90 * DEG, 60), broad = sailed(-125 * DEG, 60), run = sailed(180 * DEG, 60);
  assert.ok(into.u < 0.05, `into the wind it makes no way (${into.u.toFixed(2)} m/s)`);
  assert.ok(high.u < close.u * 0.5, `pinched at 25 degrees it barely moves (${high.u.toFixed(2)})`);
  assert.ok(close.u > 1.8 && close.u < 3.6, `close-hauled it works to windward (${close.u.toFixed(2)})`);
  assert.ok(beam.u > close.u && beam.u > 3.4 && beam.u < 5.2, `across the wind it sails best (${beam.u.toFixed(2)})`);
  assert.ok(broad.u > 2.8 && run.u > 1.8 && run.u < beam.u, `and it runs before it, slower (${broad.u.toFixed(2)}, ${run.u.toFixed(2)})`);
  for (const b of [into, high, close, beam, broad, run]) assert.ok(Math.abs(b.u) <= BOAT.top);
  // Close-hauled with the wind on the port side: it leans to starboard and slips to starboard, a little.
  assert.ok(close.heel > 0.25 && close.heel < 0.62, `it leans to leeward (${(close.heel / DEG).toFixed(0)} degrees)`);
  assert.ok(Math.abs(run.heel) < 0.12, 'and stands up before the wind');
  const leeway = Math.atan2(close.w, close.u);
  assert.ok(leeway > 0.01 && leeway < 0.17, `and makes leeway (${(leeway / DEG).toFixed(1)} degrees)`);
  assert.equal(Math.sign(close.boom), 1, 'the boom lies to leeward');
  // Weight: way comes on over ten seconds or so, not at once.
  assert.ok(sailed(-90 * DEG, 3).u < 2.2 && sailed(-90 * DEG, 20).u > 3.4, 'it gathers way slowly');
  // The sheet: hauled flat or let fly on a beam reach it loses way; left to itself the boat trims right.
  const flat = sailed(-90 * DEG, 60, { sheet: 0 }), fly = sailed(-90 * DEG, 60, { sheet: 1 });
  assert.ok(flat.u < beam.u * 0.85 && fly.u < beam.u * 0.5, `sheet too hard ${flat.u.toFixed(2)}, let fly ${fly.u.toFixed(2)}, trimmed ${beam.u.toFixed(2)}`);
  assert.ok(drive(NO_GO - 0.2) < 0.25 && drive(1.6) > 0.8);
  // A harder wind: more way, more lean, never past what the hull can do.
  const blow = sailed(-90 * DEG, 40, {}, [0, 13]);
  assert.ok(blow.u > beam.u && blow.u <= BOAT.top && Math.abs(blow.heel) > Math.abs(beam.heel));
  assert.deepEqual(sailed(-70 * DEG, 20, { wheel: 0.3 }, NORTH, false), sailed(-70 * DEG, 20, { wheel: 0.3 }, NORTH, false), 'the same hands and wind, the same boat');
});

test('the wheel stays where it is put, the rudder bites only with way on, a tack carries its way, and the boat sails on alone', () => {
  // The rudder follows the wheel at its own pace, and stays when the hands leave.
  let b = openWater(0); b.sail = 0;
  for (let i = 0; i < 30; i++) b = step(b, { sail: 0, wheel: 1 }, [0, 0], 1 / 60);
  assert.ok(b.rudder > 0.3 && b.rudder < 0.6, `half a second: the rudder is on its way (${b.rudder.toFixed(2)})`);
  for (let i = 0; i < 120; i++) b = step(b, { sail: 0, wheel: 1 }, [0, 0], 1 / 60);
  for (let i = 0; i < 120; i++) b = step(b, { sail: 0 }, [0, 0], 1 / 60);
  assert.equal(b.rudder, 1, 'hands off: it stays hard over');
  assert.ok(Math.abs(b.h) < 0.02, 'with no way on, the rudder turns nothing');
  for (let i = 0; i < 600; i++) b = step(b, { sail: 0, oars: 1 }, [0, 0], 1 / 60);
  assert.ok(b.h < -0.3 && bowOf(b.h)[0] > 0 && b.u > 0.8 && b.u <= BOAT.oars + 0.05, 'under oars it moves and answers the wheel, to starboard');
  // At speed.
  const right = sailed(-90 * DEG, 4, { wheel: 1 }, NORTH, false), left = sailed(-90 * DEG, 4, { wheel: -1 }, NORTH, false);
  assert.ok(right.h < -90 * DEG && left.h > -90 * DEG, 'starboard wheel turns the bow to starboard, port to port');
  // A tack: close-hauled on port, wheel over through the wind's eye, out on the other side.
  b = openWater(-50 * DEG);
  for (let i = 0; i < 60 * 40; i++) b = step(b, { sail: 1, sheet: null, vane: 0.62 }, NORTH, 1 / 60);
  const u0 = b.u, side0 = meet(b, NORTH).side;
  assert.ok(Math.abs(b.beta - 0.62) < 0.12, 'the vane holds the boat close-hauled');
  let t = 0, slowest = b.u;
  while (t < 40) { const m = meet(b, NORTH); if (m.side !== side0 && m.beta > 0.75) break; b = step(b, { sail: 1, sheet: null, wheel: side0 }, NORTH, 1 / 60); t += 1 / 60; slowest = Math.min(slowest, b.u); }
  assert.ok(t > 4 && t < 20, `a tack takes its time (${t.toFixed(1)} s)`);
  assert.ok(slowest > 0.6 && slowest < u0 * 0.8, `and costs way without stopping the boat (${u0.toFixed(2)} down to ${slowest.toFixed(2)})`);
  for (let i = 0; i < 60 * 25; i++) b = step(b, { sail: 1, sheet: null, vane: 0.62 }, NORTH, 1 / 60);
  assert.ok(b.u > u0 * 0.9 && meet(b, NORTH).side === -side0, 'on the new tack it is back to speed');
  // The vane holds an angle to a wind that shifts.
  b = openWater(-90 * DEG);
  let worst = 0;
  for (let i = 0; i < 60 * 90; i++) { const s = i / 60; b = step(b, { sail: 1, sheet: null, vane: 0.9 }, [1.5 * Math.sin(s / 9), 7 + Math.sin(s / 5)], 1 / 60); if (s > 30) worst = Math.max(worst, Math.abs(b.beta - 0.9)); }
  assert.ok(worst < 0.2, `the vane follows the wind (worst ${(worst / DEG).toFixed(0)} degrees off)`);
  // Left alone, wheel amidships: a minute later it is still sailing, a little higher.
  const alone = sailed(-90 * DEG, 60, {}, NORTH, false);
  assert.ok(alone.u > 3 && alone.beta > NO_GO, `alone it sails on (${alone.u.toFixed(2)} m/s)`);
});

test('shoaling water turns the boat along the shore and never holds it; the dinghy goes on in', () => {
  useSea(5);
  // Rowed straight at the home island's west beach.
  let b = { ...moored(-200, 0, -90 * DEG), sail: 0 }, least = Infinity, touched = false, slowest = Infinity;
  for (let i = 0; i < 60 * 240; i++) {
    b = step(b, { sail: 0, oars: 1, wheel: 0 }, [0, 0], 1 / 60);
    if (i % 20 === 0) assert.ok(afloat(b.x, b.z), 'never aground');
    least = Math.min(least, underKeel(b.x, b.z)); touched ||= b.touch;
    if (i > 60 * 120) slowest = Math.min(slowest, b.v);
  }
  assert.ok(least < 1.1, `it came into shoal water (${least.toFixed(2)} m under its keel)`);
  void touched;
  void slowest;
  // Whatever the hands do next, it gets away: astern under oars, or ahead with the wheel over.
  for (const hands of [{ oars: -1, wheel: 0 }, { oars: 1, wheel: 1 }, { oars: 1, wheel: -1 }]) {
    let c = { ...b };
    for (let i = 0; i < 60 * 40; i++) c = step(c, { sail: 0, ...hands }, [0, 0], 1 / 60);
    assert.ok(Math.hypot(c.x - b.x, c.z - b.z) > 6 && afloat(c.x, c.z), `it gets away (${JSON.stringify(hands)})`);
  }
  // Driven onto a lee shore under sail in a blow, it still never sticks.
  let d = { ...moored(-200, 30, -90 * DEG), sail: 1 };
  for (let i = 0; i < 60 * 120; i++) { d = step(d, { sail: 1, sheet: null, wheel: 0 }, [9, 0], 1 / 60); if (i % 20 === 0) assert.ok(afloat(d.x, d.z)); }
  const held = { ...d };
  for (let i = 0; i < 60 * 60; i++) d = step(d, { sail: 0, oars: -1, wheel: 0 }, [9, 0], 1 / 60);
  assert.ok(Math.hypot(d.x - held.x, d.z - held.z) > 5, 'and rows off against the wind');
  // The dinghy rows where the boat cannot: right up to the sand.
  let y = { ...moored(-150, 0, -90 * DEG) };
  for (let i = 0; i < 60 * 120 && depthAt(y.x, y.z) > 0.7; i++) y = step(y, { oars: 1, wheel: 0 }, [0, 0], 1 / 60, DINGHY);
  assert.ok(depthAt(y.x, y.z) < 0.8 && afloat(y.x, y.z, DINGHY) && !afloat(y.x, y.z, BOAT), `the dinghy is in ${depthAt(y.x, y.z).toFixed(2)} m of water`);
  assert.ok(step(moored(900, 900, 0), { sail: 1, oars: 1 }, NORTH, 5, DINGHY).sail === 0, 'it has no sail');
});

test('a new sea has houses on the home island and the boat at its pier; ground is asked of that sea', () => {
  const s = both();
  assert.ok(countOf(s) > 30);
  for (const key of Object.keys(s.built)) assert.ok(carried(s.built, key.split(',').map(Number)), `${key} is carried`);
  assert.deepEqual(new Set(Object.values(s.built)), new Set(['v', 's']));
  assert.ok(Object.keys(s.built).some((k) => { const [x, , z] = k.split(',').map(Number); return columnGround(x, z).wet; }), 'a hut over the water');
  assert.ok(afloat(s.boat.x, s.boat.z));
  assert.equal(s.boat.helm, null);
  for (const sp of Object.values(SPAWN)) assert.ok(groundY(sp.pos[0], sp.pos[2]) > 0.5, 'the two arrive on dry ground');
  assert.equal(buildable(...columnOf(SPAWN.a.pos[0], SPAWN.a.pos[2])), false, 'nothing is built where the two arrive');
  // Two seas at once on a server: each op is decided on its own sea's ground.
  const t = both('another-sea');
  const far = useSea(t.seed)[5], c = [...columnOf(far.x, far.z)];
  const cell = [c[0], baseLevel(...c), c[1]];
  assert.equal(apply(t, 'a', { k: 'build', c: cell, style: 'v' }).ok, true, 'a room on the fifth island of that sea');
  assert.equal(apply(s, 'a', { k: 'build', c: cell, style: 'v' }).error, 'ground', 'which is open water in the other sea');
  assert.equal(apply(t, 'a', { k: 'build', c: cell, style: 'v' }).ok, true, 'and asking the other sea in between changed nothing');
});

test('each builds rooms of either architecture: on the ground, on a room, jutting out; never in the air', () => {
  let s = both();
  let row = null;
  for (let z = -12; z > -26 && !row; z--) for (let x = -6; x < 6 && !row; x++) {
    const b = baseLevel(x, z);
    let ok = true;
    for (let i = -1; i <= REACH + 2 && ok; i++) ok = buildable(x + i, z) && baseLevel(x + i, z) === b && ![z - 1, z, z + 1].some((zz) => Object.keys(s.built).some((k) => k.startsWith(`${x + i},`) && k.endsWith(`,${zz}`)));
    if (ok) row = [x, z];
  }
  assert.ok(row, 'flat free ground');
  const [gx, gz] = row, base = baseLevel(gx, gz);
  assert.equal(apply(s, 'a', { k: 'build', c: [gx, base, gz], style: 'x' }).error, 'style');
  assert.equal(apply(s, 'a', { k: 'build', c: [gx, base + 1, gz], style: 'v' }).error, 'air');
  s = must(apply(s, 'a', { k: 'build', c: [gx, base, gz], style: 'v' }));
  s = must(apply(s, 'b', { k: 'build', c: [gx, base + 1, gz], style: 's' }));
  assert.deepEqual([s.built[keyOf([gx, base, gz])], s.built[keyOf([gx, base + 1, gz])]], ['v', 's']);
  assert.equal(apply(s, 'a', { k: 'build', c: [gx, base, gz], style: 'v' }).error, 'taken');
  for (let i = 1; i <= REACH; i++) s = must(apply(s, 'a', { k: 'build', c: [gx + i, base + 1, gz], style: 's' }));
  assert.equal(apply(s, 'a', { k: 'build', c: [gx + REACH + 1, base + 1, gz], style: 's' }).error, 'air');
  assert.equal(canBuild(s, [gx, base + MAX_LEVELS, gz]), 'height');
  s = must(apply(s, 'a', { k: 'erase', c: [gx, base, gz] }));
  assert.equal(countOf(s), countOf(both()), 'taking the room under it all takes what only it carried');
  assert.equal(prune(structuredClone(s.built)), 0);
});

test('one takes the wheel at a time; letting go leaves the boat sailing; the anchor stops it; each rests where they were', () => {
  let s = both();
  s = must(apply(s, 'a', { k: 'helm', on: true }));
  assert.deepEqual([s.boat.helm, s.boat.under], ['a', 'a'], 'the wheel and the watch');
  assert.equal(apply(s, 'b', { k: 'helm', on: true }).error, 'helm-taken');
  assert.equal(apply(s, 'b', { k: 'helm', on: false }).error, 'helm');
  assert.equal(apply(s, 'b', { k: 'watch' }).error, 'helm-taken');
  assert.equal(apply(s, 'b', { k: 'anchor', at: { x: 0, z: 300, h: 1 } }).error, 'watch', 'only the watch says where the boat is');
  // Hands off the wheel: nobody holds it, the boat is still a's to sail.
  let t = must(apply(s, 'a', { k: 'helm', on: false }));
  assert.deepEqual([t.boat.helm, t.boat.under, t.boat.x, t.boat.z], [null, 'a', s.boat.x, s.boat.z]);
  // The other may take the wheel now, or just the watch.
  assert.equal(must(apply(t, 'b', { k: 'helm', on: true })).boat.under, 'b');
  assert.equal(must(apply(t, 'b', { k: 'watch' })).boat.under, 'b');
  // The anchor: where the watch says, if the boat can float there.
  const before = { ...t.boat };
  let u = must(apply(t, 'a', { k: 'anchor', at: { x: 0, z: 0, h: 1 } }));
  assert.deepEqual([u.boat.x, u.boat.z, u.boat.under, u.boat.helm], [before.x, before.z, null, null], 'a place on land is not taken');
  u = must(apply(t, 'a', { k: 'anchor', at: { x: 40.123, z: 300.456, h: 1.23456 } }));
  assert.deepEqual([u.boat.x, u.boat.z, u.boat.h, u.boat.under, u.boat.sail], [40.12, 300.46, 1.235, null, 0]);
  // At anchor with nobody on watch, anyone may anchor it again (it stays) or take the wheel.
  assert.equal(apply(u, 'b', { k: 'anchor' }).ok, true);
  t = must(apply(u, 'b', { k: 'helm', on: true }));
  assert.equal(t.boat.helm, 'b');
  // Letting go with a place still drops the anchor there (the older way of saying it).
  u = must(apply(t, 'b', { k: 'helm', on: false, at: { x: 60, z: 300, h: 0 } }));
  assert.deepEqual([u.boat.x, u.boat.under, u.boat.helm], [60, null, null]);
  t = must(apply(t, 'a', { k: 'rest', pos: [10.111, 2.4, 20.222], yaw: 0.5, aboard: false }));
  assert.deepEqual(restOf(t, 'a'), { pos: [10.11, 2.4, 20.22], yaw: 0.5, aboard: false });
  t = must(apply(t, 'a', { k: 'rest', pos: [0, 1, 500], yaw: 0, aboard: false }));
  assert.equal(restOf(t, 'a'), null, 'resting in open water is not kept');
  t = must(apply(t, 'a', { k: 'rest', pos: [0, 1, 500], yaw: 0, aboard: true }));
  assert.equal(restOf(t, 'a').aboard, true);
  t = must(apply(t, 'a', { k: 'find', island: 3 }));
  assert.equal(apply(t, 'b', { k: 'find', island: 3 }).error, 'known');
  assert.equal(apply(t, 'b', { k: 'find', island: 999 }).error, 'island');
  assert.deepEqual(Object.keys(t.found), ['0', '3']);
});

test('the dinghy goes down beside the anchored boat, is rowed by one, left afloat or on a beach, and hoisted back', () => {
  let s = both();
  assert.deepEqual([s.dinghy.on, s.dinghy.oars], ['boat', null]);
  const beside = { x: s.boat.x - 3, z: s.boat.z, h: s.boat.h };
  assert.equal(apply(s, 'a', { k: 'oars', on: true }).error, 'aboard', 'it is still on the boat');
  assert.equal(apply(s, 'a', { k: 'launch', at: { x: s.boat.x + 40, z: s.boat.z, h: 0 } }).error, 'water', 'not forty metres off');
  let t = must(apply(s, 'a', { k: 'helm', on: true }));
  assert.equal(apply(t, 'a', { k: 'launch', at: beside }).error, 'under-way', 'not from a boat under way');
  s = must(apply(s, 'a', { k: 'launch', at: beside }));
  assert.deepEqual([s.dinghy.on, s.dinghy.x, s.dinghy.z], ['water', +(beside.x).toFixed(2), s.boat.z]);
  assert.equal(apply(s, 'b', { k: 'launch', at: beside }).error, 'launched');
  s = must(apply(s, 'b', { k: 'oars', on: true }));
  assert.equal(apply(s, 'a', { k: 'oars', on: true }).error, 'oars-taken');
  assert.equal(apply(s, 'a', { k: 'stow' }).error, 'oars-taken');
  // Rowed to the home island's west beach and drawn up at the water's edge.
  const beach = { x: -(shoreOf(islands()[0], Math.PI) + 11.5), z: 0, h: 0 };
  assert.ok(depthAt(beach.x, beach.z) > -0.2 && depthAt(beach.x, beach.z) < 0.4);
  s = must(apply(s, 'b', { k: 'oars', on: false, at: beach }));
  assert.deepEqual([s.dinghy.oars, s.dinghy.x], [null, +beach.x.toFixed(2)]);
  assert.equal(apply(s, 'a', { k: 'stow' }).error, 'far', 'too far from the boat to hoist');
  // Left in the middle of the island it stays where it was.
  s = must(apply(s, 'a', { k: 'oars', on: true }));
  s = must(apply(s, 'a', { k: 'oars', on: false, at: { x: 0, z: 0, h: 0 } }));
  assert.equal(s.dinghy.x, +beach.x.toFixed(2));
  s = must(apply(s, 'a', { k: 'oars', on: true }));
  s = must(apply(s, 'a', { k: 'oars', on: false, at: beside }));
  s = must(apply(s, 'b', { k: 'stow' }));
  assert.equal(s.dinghy.on, 'boat');
});

test('a sea of an earlier day is brought onto the new sea bottom without losing what stands on good ground', () => {
  const now = both();
  const old = JSON.parse(JSON.stringify(now));
  delete old.dinghy; delete old.boat.under; old.v = 4;
  old.built['600,1,600'] = 'v';                       // a room where there is open sea now
  old.stations.push({ id: 9, kind: 'bench', x: 700, z: 700, yaw: 0 });
  old.boat.x = 0; old.boat.z = 0; old.boat.helm = 'a';   // the boat on dry land, a wheel left held
  old.found[99999] = 1;
  const s = readIsland(old);
  assert.equal(s.v, VERSION);
  assert.equal(s.built['600,1,600'], undefined);
  assert.equal(countOf(s), countOf(now), 'every room on good ground is kept');
  assert.deepEqual([s.stations.length, s.stash.bench], [2, 1], 'the stranded bench is in the stash; the fire and the home yard stand');
  assert.ok(afloat(s.boat.x, s.boat.z) && s.boat.helm === null && s.boat.under === null, 'the boat lies at the home pier');
  assert.deepEqual([s.dinghy.on, s.found[99999]], ['boat', undefined]);
  assert.equal(apply(s, 'a', { k: 'launch', at: { x: s.boat.x - 3, z: s.boat.z, h: 0 } }).ok, true);
});

/** A two-masted ship with an engine: nine cells long, three wide, two decks of hull and a deckhouse. */
function schooner() {
  const cells = {};
  for (let i = -4; i <= 4; i++) for (let j = -1; j <= 1; j++) { if (Math.abs(i) === 4 && j) continue; cells[`${i},0,${j}`] = 'h'; if (Math.abs(i) < 4) cells[`${i},1,${j}`] = 'h'; }
  cells['-2,2,0'] = 'c'; cells['-1,2,0'] = 'c';
  return { cells, parts: [{ kind: 'helm', at: [-2, 2, 0] }, { kind: 'mast', at: [2, 1, 0] }, { kind: 'mast', at: [0, 1, 0] }, { kind: 'engine', at: [-3, 0, 0] }] };
}

test('a ship is what it was built as: the first boat measures as before, a bigger one draws more, carries more and is slower to answer', () => {
  assert.equal(flaw(STARTER), null);
  const first = shipOf(STARTER);
  assert.deepEqual([first.length, first.beam, first.masts, first.engines, first.bridge], [9, 3, 1, 1, false]);
  assert.ok(Math.abs(first.make.draft - BOAT.draft) < 0.05 && Math.abs(first.make.top - BOAT.top) < 0.05 && first.make.sail === 1 && first.make.light === 1 && first.make.power > 0, 'the first boat sails as it always did, and has its engine');
  const d = schooner(), big = shipOf(d);
  assert.equal(flaw(d), null);
  assert.ok(big.length > 15 && big.make.draft > 2.2 && big.make.draft <= 3.4 && big.hold > first.hold * 3 && big.make.top > first.make.top && big.make.light < 0.5 && big.make.power > 0.05, JSON.stringify(big.make));
  // Under engine alone, no wind: it gets under way and holds a few metres a second; astern too, slower.
  useSea(5);
  let b = moored(900, 900, 0);
  for (let i = 0; i < 60 * 90; i++) b = step(b, { throttle: 1, wheel: 0 }, [0, 0], 1 / 60, { ...BOAT, ...big.make });
  assert.ok(b.u > 0.7 * big.make.top && b.u < 0.9 * big.make.top, `under one engine a ship holds about 0.8 of its hull speed: ${b.u.toFixed(2)} of ${big.make.top} m/s`);
  // More engines, a faster ship: each lifts the hull speed and holds a greater share of it; four at the most.
  const more4 = structuredClone(d); for (const at of [[-2, 0, 0], [-1, 0, 0], [0, 0, 0]]) more4.parts.push({ kind: 'engine', at });
  assert.equal(flaw(more4), null);
  const fast = shipOf(more4);
  assert.ok(fast.engines === 4 && fast.make.top > big.make.top * 1.4 && fast.make.power >= big.make.power, JSON.stringify(fast.make));
  let f = moored(900, 900, 0);
  for (let i = 0; i < 60 * 240; i++) { f = step(f, { throttle: 1, wheel: 0 }, [0, 0], 1 / 60, { ...BOAT, ...fast.make }); f.x = 900; f.z = 900; }
  assert.ok(f.u > b.u * 1.3, `four engines: ${f.u.toFixed(2)} against ${b.u.toFixed(2)} m/s`);
  more4.parts.push({ kind: 'engine', at: [1, 0, 0] });
  assert.equal(flaw(more4), 'part', 'a fifth engine is one too many');
  for (let i = 0; i < 60 * 90; i++) b = step(b, { throttle: -0.5, wheel: 0 }, [0, 0], 1 / 60, { ...BOAT, ...big.make });
  assert.ok(b.u < -0.8, `astern: ${b.u.toFixed(2)} m/s`);
  assert.equal(step(moored(900, 900, 0), { throttle: 1 }, [0, 0], 30).u, 0, 'a boat with no engine has no throttle');
  // Under sail the heavier ship gathers way more slowly than the first boat, and leans less.
  const light = sailed(-90 * DEG, 5), heavy = (() => { let s = openWater(-90 * DEG); for (let i = 0; i < 5 * 60; i++) { s = step(s, { sail: 1, sheet: null, wheel: 0 }, NORTH, 1 / 60, { ...BOAT, ...big.make }); s.h = -90 * DEG; s.r = 0; } return s; })();
  assert.ok(heavy.u < light.u && Math.abs(heavy.heel) < Math.abs(light.heel), `after five seconds: ${heavy.u.toFixed(2)} against ${light.u.toFixed(2)} m/s`);
  // What it costs, and what a change costs.
  assert.deepEqual(costOf({ cells: { '0,0,0': 'h' }, parts: [] }), CELL_COST.h);
  const more = structuredClone(STARTER); more.parts.push({ kind: 'engine', at: [0, 0, 0] });
  assert.deepEqual(costBetween(STARTER, more), PARTS.engine.cost);
  assert.deepEqual(costBetween(more, STARTER), {}, 'nothing comes back for what is taken off');
});

test('a design that does not hold together cannot be launched, and says why', () => {
  const D = (f) => { const d = structuredClone(STARTER); f(d); return flaw(d); };
  assert.equal(flaw({ cells: {}, parts: [] }), 'empty');
  assert.equal(D((d) => { d.cells = { '0,0,0': 'h', '1,0,0': 'h' }; d.parts = [{ kind: 'helm', at: [0, 0, 0] }]; }), 'small');
  assert.equal(D((d) => { for (let i = 3; i < 30; i++) for (let l = 0; l < 7; l++) for (let j = -3; j < 3; j++) d.cells[`${i},${l},${j}`] = 'h'; }), null, 'no ship is too big for a yard');
  assert.equal(D((d) => { d.cells['9,0,0'] = 'h'; }), 'apart');
  assert.equal(D((d) => { delete d.cells['0,0,0']; }), 'cabin', 'a cabin with nothing under it');
  assert.equal(D((d) => { d.parts = d.parts.filter((p) => p.kind !== 'helm'); }), 'helm');
  assert.equal(D((d) => { d.parts.push({ kind: 'mast', at: [0, 0, 0] }); }), 'part', 'a mast under the cabin');
  assert.equal(D((d) => { d.parts.push({ kind: 'engine', at: [0, 1, 0] }); }), 'part', 'an engine in the cabin');
  assert.equal(D((d) => { d.parts.push({ kind: 'helm', at: [2, 0, 0] }); }), 'part', 'two wheels');
  assert.equal(D((d) => { d.parts.push({ kind: 'engine', at: [1, 0, 0] }); }), 'part', 'two parts in one place');
  assert.equal(D((d) => { d.parts.push({ kind: 'engine', at: [1, 0, -1] }); }), null, 'an engine in the hold is fine');
  // Every ship has an engine; the wheel stands in the open or under a roof (a cabin made the bridge), never both.
  assert.equal(D((d) => { d.parts = d.parts.filter((p) => p.kind !== 'engine'); }), 'engine');
  const bridged = (d) => { d.parts = d.parts.filter((p) => p.kind !== 'helm'); d.parts.push({ kind: 'bridge', at: [0, 1, 0] }); };
  assert.equal(D(bridged), null, 'a bridge is a wheel');
  assert.equal(shipOf((() => { const d = structuredClone(STARTER); bridged(d); return d; })()).bridge, true);
  assert.equal(D((d) => { d.parts.push({ kind: 'bridge', at: [0, 1, 0] }); }), 'part', 'a wheel and a bridge');
  assert.equal(D((d) => { bridged(d); d.parts.at(-1).at = [1, 0, -1]; }), 'part', 'a bridge is a cabin');
  // A hold and a room are a person and a half high.
  assert.ok(HEADROOM >= 1.5 * PERSON && SLEVEL > HEADROOM && SLEVEL - HEADROOM < 0.3);
  // A ship from before engines gains one, in the hold, and is the same ship otherwise; one that has it is left alone.
  const old = structuredClone(STARTER); old.parts = old.parts.filter((p) => p.kind !== 'engine');
  const now = withEngine(old);
  assert.equal(flaw(now), null);
  assert.deepEqual(now.cells, old.cells);
  assert.equal(now.parts.length, old.parts.length + 1);
  assert.equal(withEngine(now), now);
});

test('the yard has a book of ready ships: each can be launched, and one takes the place of what is on the slip', () => {
  assert.ok(PLANS.length >= 2 && new Set(PLANS.map((p) => p.id)).size === PLANS.length);
  for (const p of PLANS) {
    assert.equal(flaw(p.design), null, p.id);
    assert.ok(p.name && p.about && shipOf(p.design).engines >= 1 && shipOf(p.design).draft <= 3.4, p.id);
    assert.equal(PLAN_BY_ID[p.id], p);
  }
  const sizes = PLANS.map((p) => Object.keys(p.design.cells).length);
  assert.deepEqual(sizes, sizes.slice().sort((a, b) => a - b), 'from the smallest to the greatest');
  let s = paying('plans');
  const yard = s.stations.find((st) => st.kind === 'yard');
  s = must(apply(s, 'a', { k: 'haul', yard: yard.id }));
  const plan = PLANS[1];
  assert.equal(apply(s, 'a', { k: 'ship', plan: 'nope' }).error, 'plan');
  assert.equal(apply(s, 'a', { k: 'ship', plan: plan.id }).error, 'need', 'a plan is paid for: what it has more than what stands there');
  s.inv.a = { ...costBetween(STARTER, plan.design) };
  s = must(apply(s, 'a', { k: 'ship', plan: plan.id }));
  assert.deepEqual(s.slip.design, plan.design);
  assert.equal(countIn(s.inv.a), 0);
  assert.notEqual(s.slip.design, plan.design, 'the slip has its own copy');
  s = must(apply(s, 'a', { k: 'mode', free: true }));
  s = must(apply(s, 'a', { k: 'ship', plan: PLANS[0].id }));
  s = must(apply(s, 'a', { k: 'float' }));
  assert.deepEqual(designOf(s), PLANS[0].design);
});

test('a sea saved before every ship had an engine gains the engine on reading', () => {
  const s = paying('old');
  const bare = structuredClone(STARTER); bare.parts = bare.parts.filter((p) => p.kind !== 'engine');
  const back = readIsland({ ...structuredClone(s), v: 7, boat: { ...s.boat, design: bare }, slip: { yard: 2, design: structuredClone(bare) } });
  assert.equal(back.v, VERSION);
  assert.equal(flaw(back.boat.design), null);
  assert.equal(flaw(back.slip.design), null);
  assert.ok(makeOf(paying('new')).power > 0, 'and a new sea\'s first boat has its engine');
});

test('a yard is built at the water, the boat is hauled out on its slip, changed and launched again', () => {
  let s = both();   // rooms and ship work cost nothing in this sea
  useSea(s.seed);
  // The home island's south shore, west of the pier (its own yard stands east of it): the yard faces the sea.
  const home = islands()[0], a = Math.PI / 2 + 0.16, r = shoreOf(home, a) - 3, at = [+(Math.cos(a) * r).toFixed(1), +(Math.sin(a) * r).toFixed(1)];
  const yaw = Math.atan2(-Math.cos(a), -Math.sin(a));   // looking out along the shore's normal
  assert.equal(yardFits(at[0], at[1], yaw), true, 'deep water where the slip ends');
  assert.equal(yardFits(0, 0, 0), false, 'not in the middle of the island');
  assert.equal(apply(s, 'a', { k: 'station', kind: 'yard', at: [0, 0], yaw: 0 }).error, 'water');
  s = must(apply(s, 'a', { k: 'station', kind: 'yard', at, yaw }));
  const yard = s.stations.at(-1), berth = berthOf(yard), out = launchOf(yard);
  assert.ok(Math.abs(Math.hypot(berth.x - yard.x, berth.z - yard.z) - SLIP) < 0.1 && depthAt(berth.x, berth.z) < 1.2, 'on the slip the ship stands at the water\'s edge');
  assert.ok(afloat(out.x, out.z, { draft: 3.4 }), 'and is launched into water the deepest ship floats in');
  assert.equal(apply(s, 'a', { k: 'ship', add: { c: [3, 0, 0], kind: 'h' } }).error, 'slip', 'nothing to work on yet');
  assert.equal(apply(s, 'a', { k: 'float' }).error, 'slip');
  let t = must(apply(s, 'a', { k: 'helm', on: true }));
  assert.equal(apply(t, 'b', { k: 'haul', yard: yard.id }).error, 'under-way');
  s = must(apply(s, 'b', { k: 'haul', yard: yard.id }));
  assert.deepEqual([s.slip.yard, s.boat.x, s.boat.z], [yard.id, berth.x, berth.z]);
  assert.deepEqual(s.slip.design, STARTER, 'the first boat comes out as what it is');
  assert.equal(apply(s, 'a', { k: 'helm', on: true }).error, 'slip', 'a boat on the slip does not sail');
  assert.equal(apply(s, 'a', { k: 'station', id: yard.id }).error, 'slip');
  // Lengthen it by a cell at the bow, give it a second mast and an engine.
  s = must(apply(s, 'a', { k: 'ship', add: { c: [3, 0, 0], kind: 'h' } }));
  assert.equal(apply(s, 'a', { k: 'ship', add: { c: [3, 0, 0], kind: 'h' } }).error, 'taken');
  s = must(apply(s, 'b', { k: 'ship', part: { kind: 'mast', at: [-1, 0, -1] } }));
  s = must(apply(s, 'b', { k: 'ship', part: { kind: 'engine', at: [1, 0, -1] } }));
  assert.equal(apply(s, 'b', { k: 'ship', part: { kind: 'helm', at: [2, 0, 0] } }).error, 'many');
  s = must(apply(s, 'a', { k: 'ship', add: { c: [9, 0, 0], kind: 'h' } }));
  assert.equal(apply(s, 'a', { k: 'float' }).error, 'apart', 'it says why it cannot go down the slip');
  s = must(apply(s, 'a', { k: 'ship', del: [9, 0, 0] }));
  s = must(apply(s, 'a', { k: 'ship', unpart: [-1, 0, -1] }));
  s = must(apply(s, 'a', { k: 'float' }));
  assert.equal(s.slip, null);
  assert.deepEqual([s.boat.x, s.boat.z], [out.x, out.z], 'it floats off the end of the slip');
  const ship = shipOf(designOf(s));
  assert.deepEqual([ship.masts, ship.engines, Math.round(ship.length * 10) / 10], [1, 2, 10.8]);
  assert.ok(makeOf(s).power > 0 && holdOf(s) === 240 && makeOf(s).draft > BOAT.draft, "a second engine, the same hold (the engine takes the new cell of it), a little more draft");
  assert.equal(apply(s, 'a', { k: 'helm', on: true }).ok, true, 'and it sails again');
  // The engine burns charcoal from the hold, at the watch's word, and not faster than it lasts.
  let u = must(apply(s, 'a', { k: 'helm', on: true }));
  u = must(apply(u, 'a', { k: 'mode', free: false }));
  assert.equal(u.hold.charcoal, 6, 'a new sea has a few sacks for the first boat\'s engine');
  u.hold = {};
  assert.equal(apply(u, 'a', { k: 'fuel', t: 1000 }).error, 'need');
  u.hold.charcoal = 2;
  assert.equal(apply(u, 'b', { k: 'fuel', t: 1000 }).error, 'watch');
  u = must(apply(u, 'a', { k: 'fuel', t: 1000 }));
  assert.deepEqual([u.hold.charcoal, u.boat.fuelAt], [1, 1000]);
  assert.equal(apply(u, 'a', { k: 'fuel', t: 1010 }).error, 'wait');
  assert.equal(apply(u, 'a', { k: 'fuel', t: 1030 }).ok, true);
  // With costs on, ship work is paid from the bag of whoever does it.
  let p = must(apply(must(apply(both(), 'a', { k: 'station', kind: 'yard', at, yaw })), 'a', { k: 'haul', yard: 2 }));
  p = must(apply(p, 'a', { k: 'mode', free: false }));
  assert.equal(apply(p, 'a', { k: 'ship', add: { c: [3, 0, 0], kind: 'h' } }).error, 'need');
  p.inv.a = { plank: 4, pitch: 1 };
  p = must(apply(p, 'a', { k: 'ship', add: { c: [3, 0, 0], kind: 'h' } }));
  assert.deepEqual(p.inv.a, {});
});

test('what is not an op is refused, nothing changes, and a sea of another version is not read', () => {
  const s = both();
  assert.equal(apply(s, 'c', { k: 'join' }).error, 'seat');
  assert.equal(apply(s, 'a', { k: 'dance' }).error, 'op');
  assert.equal(apply(s, 'a', { k: 'rest', pos: [0, NaN, 0], yaw: 0 }).error, 'pos');
  assert.equal(s.rev, 2);
  assert.equal(readIsland({ ...s, v: 2 }), null);
  assert.equal(readIsland(JSON.parse(JSON.stringify(s))).id, 'abcdefgh');
  assert.ok(STARTERS.length > 5 && islands().length > 20);
});

test('every island has things to gather, each kind its own; the same sea has the same things in the same places', () => {
  useSea(4242);
  const first = JSON.stringify(nodesOf(3));
  useSea(1); all(); useSea(4242);
  assert.equal(JSON.stringify(nodesOf(3)), first, 'asking another sea in between changes nothing');
  const seen = {};
  for (const isl of islands()) {
    const list = nodesOf(isl.id), kinds = new Set(list.map((n) => n.kind));
    assert.ok(list.length > 10, `island ${isl.id} (${isl.kind}, r ${isl.r}) has things (${list.length})`);
    (seen[isl.kind] ??= new Set()); for (const k of kinds) seen[isl.kind].add(k);
    for (const n of list) {
      assert.ok(groundY(n.x, n.z) !== null && !pierAt(n.x, n.z), `${n.id} stands on dry ground`);
      assert.equal(nodeById(n.id), n);
    }
    for (let i = 0; i < list.length; i += 7) for (let j = i + 1; j < list.length; j += 11) assert.ok(Math.hypot(list[i].x - list[j].x, list[i].z - list[j].z) >= 2.3, 'things keep apart');
  }
  assert.ok(seen.areia.has('sand') && seen.areia.has('palm') && !seen.areia.has('tree'), 'sand and palms on the sand islands');
  assert.ok(seen.rocha.has('ore') && seen.serra.has('ore') && !seen.prado.has('ore'), 'ore in the rock and the hills, not at home');
  assert.ok(seen.prado.has('clay') && seen.prado.has('tree') && seen.prado.has('shell'));
  const home = nodesOf(0);
  assert.ok(nodesNear(0, 30, 25).length > 3 && nodesNear(0, 30, 25).every((n) => home.includes(n)));
  assert.ok(nodesOf(0).filter((n) => n.kind === 'tree').length > 80);
  const forest = islands().find((i) => i.kind === 'mata'), tree = nodesOf(forest.id).find((n) => n.kind === 'tree' && n.v % 2 === 0);
  assert.deepEqual(yieldOf(tree), { wood: 3, resin: 1 }, 'a forest tree gives resin too');
});

test('every recipe is made of things that exist, and everything made can be reached from bare hands', () => {
  const raw = new Set(Object.keys(ITEMS).filter((k) => ITEMS[k].kind === 'raw'));
  const gathered = new Set(['fish']);
  for (const k of Object.values(NODE_KINDS)) for (const g of Object.keys(k.gives)) gathered.add(g);
  gathered.add('resin');
  assert.deepEqual([...raw].sort(), [...gathered].sort(), 'every raw thing comes from somewhere, and nothing else is raw');
  for (const r of RECIPES) for (const k of [...Object.keys(r.in), ...Object.keys(r.out)]) assert.ok(ITEMS[k], `${r.id}: ${k} exists`);
  // Start with what bare hands gather and the home fire; keep making whatever has become possible.
  const have = new Set(['wood', 'fiber', 'stone', 'shell', 'coconut', 'berry', 'resin']), at = new Set([null, 'fire']);
  for (let round = 0; round < 12; round++) {
    for (const k of Object.values(NODE_KINDS)) if (!k.tool || have.has(k.tool)) for (const g of Object.keys(k.gives)) have.add(g);
    if (have.has('rod')) have.add('fish');
    for (const r of RECIPES) if (at.has(r.at) && Object.keys(r.in).every((k) => have.has(k))) for (const k of Object.keys(r.out)) { have.add(k); if (ITEMS[k].kind === 'station') at.add(k); }
  }
  // Rare things (kind 'rare') are found in the places of the lands, not made: they are the one kind out of reach by design.
  assert.deepEqual(Object.keys(ITEMS).filter((k) => !have.has(k) && ITEMS[k].kind !== 'rare'), [], 'nothing is out of reach');
  for (const cost of Object.values(ROOM_COST)) for (const k of Object.keys(cost)) assert.ok(have.has(k));
});

test('one gathers with bare hands or the right tool; what was gathered comes back with time', () => {
  let s = paying();
  assert.deepEqual(s.inv.a, START);
  const of = (kind) => nodesOf(0).find((n) => n.kind === kind);
  const tree = of('tree'), clay = of('clay');
  s = must(apply(s, 'a', { k: 'gather', node: tree.id, t: 1000 }));
  assert.equal(s.inv.a.wood, START.wood + 3);
  assert.equal(apply(s, 'b', { k: 'gather', node: tree.id, t: 1100 }).error, 'gone', 'the other finds it cut');
  assert.equal(apply(s, 'b', { k: 'gather', node: tree.id, t: 1000 + NODE_KINDS.tree.back }).ok, true, 'and grown again later');
  assert.equal(apply(s, 'a', { k: 'gather', node: clay.id, t: 1000 }).error, 'tool');
  s = must(apply(s, 'a', { k: 'craft', recipe: 'shovel' }));
  assert.equal(apply(s, 'a', { k: 'craft', recipe: 'shovel' }).error, 'have', 'one shovel is enough');
  s = must(apply(s, 'a', { k: 'gather', node: clay.id, t: 1010 }));
  assert.equal(s.inv.a.clay, 2);
  assert.deepEqual(Object.keys(s.gone).sort(), [tree.id, clay.id].sort());
  // Much later, gathering anything forgets what has come back.
  s = must(apply(s, 'a', { k: 'gather', node: of('bush').id, t: 9000 }));
  assert.deepEqual(Object.keys(s.gone), [of('bush').id]);
  assert.equal(apply(s, 'a', { k: 'gather', node: '0.99999', t: 9000 }).error, 'node');
  // Hands hold only so much.
  s.inv.a = { stone: CARRY - 1 };
  assert.equal(apply(s, 'a', { k: 'gather', node: tree.id, t: 20000 }).error, 'full');
});

test('things are made by hand or at a station one has put down; a station can be picked up again', () => {
  let s = paying();
  assert.equal(apply(s, 'a', { k: 'craft', recipe: 'plank' }).error, 'station');
  s = must(apply(s, 'a', { k: 'craft', recipe: 'bench' }));
  assert.deepEqual(s.inv.a, { wood: START.wood - 6, stone: START.stone - 2, fiber: START.fiber, bench: 1 });
  assert.equal(apply(s, 'a', { k: 'station', kind: 'bench', at: [0, 500] }).error, 'ground', 'not on the water');
  s = must(apply(s, 'a', { k: 'station', kind: 'bench', at: [4.123, 12.5], yaw: 1 }));
  assert.deepEqual(s.stations.at(-1), { id: 3, kind: 'bench', x: 4.12, z: 12.5, yaw: 1 });
  assert.equal(s.inv.a.bench, undefined);
  s = must(apply(s, 'b', { k: 'craft', recipe: 'plank', n: 3 }));
  assert.deepEqual([s.inv.b.plank, s.inv.b.wood], [6, START.wood - 6], 'the other uses the same bench');
  assert.equal(apply(s, 'b', { k: 'craft', recipe: 'plank', n: 9 }).error, 'need');
  assert.equal(apply(s, 'a', { k: 'craft', recipe: 'iron' }).error, 'station');
  assert.equal(apply(s, 'a', { k: 'station', id: 1 }).error, 'station', 'the home fire stays');
  s = must(apply(s, 'b', { k: 'station', id: 3 }));
  assert.deepEqual([s.stations.length, s.inv.b.bench], [2, 1]);
  assert.equal(apply(s, 'a', { k: 'craft', recipe: 'nothing' }).error, 'recipe');
  assert.deepEqual(missing({ wood: 1 }, { wood: 3, stone: 2 }), { wood: 2, stone: 2 });
  assert.equal(listed({ wood: 3, stone: 2 }), '3 madeira, 2 pedra');
});

test('a room costs its materials, taking it gives half back, and a sea may be set free of costs', () => {
  let s = paying();
  const c = [-4, baseLevel(-4, -16), -16];
  assert.equal(apply(s, 'a', { k: 'build', c, style: 's' }).error, 'need', 'no planks, glass or iron yet');
  s = must(apply(s, 'a', { k: 'build', c, style: 'v' }));
  assert.deepEqual([s.inv.a.wood, s.inv.a.stone], [START.wood - 3, START.stone - 2]);
  s = must(apply(s, 'a', { k: 'erase', c }));
  assert.deepEqual([s.inv.a.wood, s.inv.a.stone], [START.wood - 2, START.stone - 1]);
  s.inv.b = {};
  assert.equal(apply(s, 'b', { k: 'build', c, style: 'v' }).error, 'need');
  s = must(apply(s, 'b', { k: 'mode', free: true }));
  s = must(apply(s, 'b', { k: 'build', c, style: 's' }));
  assert.deepEqual(s.inv.b, {}, 'free rooms cost nothing');
  s = must(apply(s, 'b', { k: 'erase', c }));
  assert.deepEqual(s.inv.b, {}, 'and give nothing back');
});

test('things go between hands, the boat\'s hold and the stash; fish come with a rod and patience', () => {
  let s = paying();
  s = must(apply(s, 'a', { k: 'move', from: 'me', to: 'hold', item: 'wood', n: 5 }));
  s = must(apply(s, 'b', { k: 'move', from: 'hold', to: 'me', item: 'wood', n: 99 }));
  assert.deepEqual([s.inv.a.wood, s.hold.wood, s.inv.b.wood], [START.wood - 5, undefined, START.wood + 5]);
  s = must(apply(s, 'b', { k: 'move', from: 'me', to: 'stash', item: 'stone', n: 4 }));
  assert.equal(s.stash.stone, 4);
  assert.equal(apply(s, 'a', { k: 'move', from: 'me', to: 'me', item: 'wood', n: 1 }).error, 'bag');
  assert.equal(apply(s, 'a', { k: 'move', from: 'hold', to: 'me', item: 'wood', n: 1 }).error, 'need');
  s.inv.a = { stone: CARRY };
  assert.equal(apply(s, 'a', { k: 'move', from: 'stash', to: 'me', item: 'stone', n: 1 }).error, 'full');
  assert.equal(countIn(s.inv.a), CARRY);
  assert.equal(apply(s, 'b', { k: 'fish', t: 100 }).error, 'tool');
  s.inv.b = { rod: 1 };
  s = must(apply(s, 'b', { k: 'fish', t: 100 }));
  assert.equal(apply(s, 'b', { k: 'fish', t: 100 + FISH_EVERY - 1 }).error, 'wait');
  s = must(apply(s, 'b', { k: 'fish', t: 100 + FISH_EVERY }));
  assert.equal(s.inv.b.fish, 2);
});

test('a sea of the day before resources existed gains its bags when it is read', () => {
  const old = paying();
  for (const k of ['inv', 'hold', 'stash', 'stations', 'gone', 'fished', 'free', 'next']) delete old[k];
  old.v = 3;
  const s = readIsland(JSON.parse(JSON.stringify(old)));
  assert.equal(s.v, VERSION);
  assert.deepEqual([s.inv.a, s.inv.b, s.stations.length, typeof s.free], [START, START, 2, 'boolean']);
  assert.equal(apply(s, 'a', { k: 'craft', recipe: 'rope' }).ok, true);
});

test('a plank is wood: it pays where wood is asked once the raw wood is spent, but planks do not saw into planks', () => {
  let s = paying();
  s.inv.a = { plank: 6, stone: 4, fiber: 2 };
  // By hand: an axe asks for 2 wood.
  s = must(apply(s, 'a', { k: 'craft', recipe: 'axe' }));
  assert.deepEqual(s.inv.a, { plank: 4, stone: 2, fiber: 1, axe: 1 });
  // Raw wood goes first, planks make up the rest.
  s.inv.a.wood = 1;
  s = must(apply(s, 'a', { k: 'craft', recipe: 'shovel' }));
  assert.deepEqual(s.inv.a, { plank: 3, stone: 1, axe: 1, shovel: 1 });
  // A village room: 3 wood, 2 stone.
  s.inv.a.stone = 2;
  s = must(apply(s, 'a', { k: 'build', c: [-4, baseLevel(-4, -16), -16], style: 'v' }));
  assert.deepEqual(s.inv.a, { axe: 1, shovel: 1 });
  // Planks are not wood for the saw that makes planks, and nothing else stands in for anything.
  s.stations.push({ id: 9, kind: 'bench', x: 3, z: 9, yaw: 0 });
  s.inv.a = { plank: 4 };
  assert.equal(apply(s, 'a', { k: 'craft', recipe: 'plank' }).error, 'need');
  s.inv.a = { wood: 4 };
  assert.equal(apply(s, 'a', { k: 'craft', recipe: 'loom' }).error, 'need', 'wood is not planks');
  assert.deepEqual(missing({ plank: 1, wood: 1 }, { wood: 3, stone: 1 }), { wood: 1, stone: 1 });
  assert.deepEqual(missing({ plank: 5 }, { wood: 2, plank: 4 }), { wood: 1 }, 'a plank asked for as a plank is not spent twice');
});

test('in the kiln wood is fuel: charcoal burns in its place, after wood and planks, and only there', () => {
  let s = paying();
  s.stations.push({ id: 9, kind: 'kiln', x: 3, z: 9, yaw: 0 }, { id: 10, kind: 'bench', x: 5, z: 9, yaw: 0 });
  s.inv.a = { clay: 4, sand: 2, charcoal: 3, plank: 1 };
  s = must(apply(s, 'a', { k: 'craft', recipe: 'brick' }));
  assert.deepEqual(s.inv.a, { clay: 2, sand: 2, charcoal: 3, brick: 2 }, 'the plank burns first');
  s = must(apply(s, 'a', { k: 'craft', recipe: 'brick' }));
  s = must(apply(s, 'a', { k: 'craft', recipe: 'glass' }));
  assert.deepEqual(s.inv.a, { charcoal: 1, brick: 4, glass: 1 });
  // Charcoal is not burnt to make charcoal, and is not wood for a tool or a room.
  assert.equal(apply(s, 'a', { k: 'craft', recipe: 'charcoal' }).error, 'need');
  s.inv.a = { charcoal: 6, stone: 4, fiber: 2 };
  assert.equal(apply(s, 'a', { k: 'craft', recipe: 'axe' }).error, 'need');
  assert.equal(apply(s, 'a', { k: 'build', c: [-4, baseLevel(-4, -16), -16], style: 'v' }).error, 'need');
  assert.deepEqual(missing({ charcoal: 2 }, { wood: 1 }, null, 'kiln'), {});
  assert.deepEqual(missing({ charcoal: 2 }, { wood: 1 }, null, 'bench'), { wood: 1 });
});

test('the home island has a shipyard from the first day, the two arrive beside it, and the moored boat can be hauled straight out', () => {
  let s = paying();
  const yard = s.stations.find((st) => st.kind === 'yard');
  assert.deepEqual([yard.x, yard.z, yard.yaw], [HOME_YARD.x, HOME_YARD.z, HOME_YARD.yaw]);
  assert.equal(yardFits(yard.x, yard.z, yard.yaw), true);
  for (const sp of Object.values(SPAWN)) {
    const d = Math.hypot(sp.pos[0] - yard.x, sp.pos[2] - yard.z);
    assert.ok(d > 3 && d < 8, `beside the yard, not in it (${d.toFixed(1)} m)`);
    assert.equal(pierAt(sp.pos[0], sp.pos[2]), null);
  }
  const berth = berthOf(yard), out = launchOf(yard), dock = islands()[0].dock;
  const across = (p) => Math.abs(-(p.x - dock.x) * dock.s + (p.z - dock.z) * dock.c);
  assert.ok(across(berth) > 8 && across(out) > 8, 'the slip runs clear of the pier');
  assert.ok(Math.hypot(s.boat.x - berth.x, s.boat.z - berth.z) < HAUL);
  s = must(apply(s, 'a', { k: 'haul', yard: yard.id }));
  s = must(apply(s, 'b', { k: 'float' }));
  assert.ok(afloat(s.boat.x, s.boat.z, { draft: 3.4 }) && Math.hypot(s.boat.x - mooringOf(islands()[0]).x, s.boat.z - mooringOf(islands()[0]).z) > 12, 'launched into deep water, clear of the mooring');
  assert.equal(apply(s, 'a', { k: 'station', kind: 'bench', at: [20, 50], yaw: 0 }).error, 'need');
  // No ship is too big for the yard: thirty cells long, six across, seven decks, and it is launched far enough out
  // for its stern to clear the slip.
  let g = must(apply(s, 'a', { k: 'mode', free: true }));
  g = must(apply(g, 'a', { k: 'haul', yard: yard.id }));
  for (let i = -12; i <= 17; i++) for (let j = -3; j <= 2; j++) for (let l = 0; l < (i > 3 && i < 12 ? 7 : 1); l++) {   // the tall part forward of the wheel, the mast and the davit
    if (!g.slip.design.cells[`${i},${l},${j}`]) g = must(apply(g, 'b', { k: 'ship', add: { c: [i, l, j], kind: 'h' } }));
  }
  const great = shipOf(g.slip.design);
  assert.ok(great.length > 50 && great.decks === 7 && great.draft <= 3.4, `a great ship (${great.length} m, ${great.decks} decks)`);
  g = must(apply(g, 'a', { k: 'float' }));
  const far = launchOf(yard, g.boat.design), off = Math.hypot(g.boat.x - yard.x, g.boat.z - yard.z);
  assert.deepEqual([g.boat.x, g.boat.z], [far.x, far.z]);
  assert.ok(off > great.length / 2 + 6 && afloat(g.boat.x, g.boat.z, { draft: great.draft }), `it floats ${off.toFixed(0)} m out, its stern clear of the shore`);
  assert.ok(holdOf(g) > 3000, 'and its hold is as great as it is');
  // A sea from before the yard gains it, and the two arrive beside it.
  const old = structuredClone(paying());
  old.v = 6; old.stations = old.stations.filter((st) => st.kind !== 'yard'); old.rest = { a: { pos: [0, 2.4, 9], yaw: 0, aboard: false }, b: null };
  const now = readIsland(old);
  assert.equal(now.v, VERSION);
  assert.equal(now.stations.filter((st) => st.kind === 'yard').length, 1);
  assert.equal(restOf(now, 'a'), null);
});

test('in a free sea making things costs nothing, as rooms do; the station is still where it is made, and one carries what one carries', () => {
  let s = both();
  s.inv.a = {};
  assert.equal(apply(s, 'a', { k: 'craft', recipe: 'plank' }).error, 'station');
  s = must(apply(s, 'a', { k: 'craft', recipe: 'rope', n: 5 }));
  assert.deepEqual(s.inv.a, { rope: 5 });
  s = must(apply(s, 'a', { k: 'craft', recipe: 'bench' }));
  s = must(apply(s, 'a', { k: 'station', kind: 'bench', at: [3, 12], yaw: 0 }));
  s = must(apply(s, 'a', { k: 'craft', recipe: 'plank', n: 20 }));
  assert.equal(s.inv.a.plank, 40);
  assert.equal(apply(s, 'a', { k: 'craft', recipe: 'plank', n: 20 }).error, 'full');
  s = must(apply(s, 'a', { k: 'craft', recipe: 'axe' }));
  assert.equal(apply(s, 'a', { k: 'craft', recipe: 'axe' }).error, 'have');
  // With costs on again, things cost what they cost.
  s = must(apply(s, 'a', { k: 'mode', free: false }));
  s.inv.a = {};
  assert.equal(apply(s, 'a', { k: 'craft', recipe: 'rope' }).error, 'need');
});

test('one gives a thing to the other, as many as they can carry', () => {
  let s = createIsland('abcdefgh');
  s = must(apply(s, 'a', { k: 'join' }));
  assert.equal(apply(s, 'a', { k: 'give', item: 'wood', n: 1 }).error, 'alone', 'nobody to give to yet');
  s = must(apply(s, 'b', { k: 'join' }));
  const had = { a: s.inv.a.wood ?? 0, b: s.inv.b.wood ?? 0 };
  assert.ok(had.a >= 3);
  s = must(apply(s, 'a', { k: 'give', item: 'wood', n: 3 }));
  assert.deepEqual([s.inv.a.wood ?? 0, s.inv.b.wood], [had.a - 3, had.b + 3]);
  assert.equal(apply(s, 'a', { k: 'give', item: 'iron', n: 1 }).error, 'need');
  assert.equal(apply(s, 'a', { k: 'give', item: 'nothing', n: 1 }).error, 'bag');
  s.inv.b = { stone: CARRY - 1 };
  s = must(apply(s, 'a', { k: 'give', item: 'wood', n: 5 }));
  assert.equal(s.inv.b.wood, 1, 'only what fits goes across');
  assert.equal(apply(s, 'a', { k: 'give', item: 'wood', n: 1 }).error, 'full');
});

// ---- the globe: areas, travel, the seam ------------------------------------------------------------------------

import { areas, areaAt, anchorageOf, wrapX, WORLD } from '../src/world/island.js';
import { pierHead } from '../src/world/trade.js';

/** A sea of the day with a far port found and the boat lying at home. */
function farPort(id = 'abcdefgh') {
  const s = both(id), far = islands().find((i) => i.id >= 26 && i.port && anchorageOf(i, makeOf(s).draft));
  s.found[far.id] = 1;
  return { s, far };
}

test('a new sea has the home area; enter names an area once and only an area there is', () => {
  const s = both();
  assert.deepEqual(s.areas, { 0: 1 });
  assert.equal(VERSION, 10);
  const other = areas().find((a) => a.id > 2);
  const t = must(apply(s, 'a', { k: 'enter', area: other.id }));
  assert.deepEqual(t.areas, { 0: 1, [other.id]: 1 });
  assert.equal(apply(t, 'b', { k: 'enter', area: other.id }).error, 'known');
  assert.equal(apply(s, 'a', { k: 'enter', area: 9999 }).error, 'area');
  assert.equal(apply(s, 'a', { k: 'enter', area: 'x' }).error, 'area');
});

test('a sea of version 8 is brought forward: it gains the home area and the areas its found islands look out on, nothing else changes', () => {
  const now = both();
  const far = islands().find((i) => i.id >= 26 && i.area > 2);
  const old = JSON.parse(JSON.stringify(now));
  delete old.areas; old.v = 8; old.found[far.id] = 1;
  const s = readIsland(old);
  assert.equal(s.v, 10);
  assert.deepEqual(s.areas, { 0: 1, [far.area]: 1 });
  const same = JSON.parse(JSON.stringify(s)); delete same.areas; delete same.v;
  const was = JSON.parse(JSON.stringify(old)); delete was.v;
  assert.deepEqual(same, was, 'everything else is as it was');
  assert.equal(readIsland({ ...JSON.parse(JSON.stringify(now)), v: VERSION + 1 }), null, 'a newer sea is not read');
});

test('travel: the ship goes at once to the mooring of a found port, anchored, nobody at the wheel', () => {
  const { s, far } = farPort();
  let t = must(apply(s, 'a', { k: 'helm', on: true }));
  t.rest.a = { pos: [t.boat.x + 1, 3, t.boat.z], yaw: 0, aboard: true };
  t = must(apply(t, 'a', { k: 'travel', port: far.id, t: 1 }));
  const where = anchorageOf(far, makeOf(t).draft);
  assert.ok(Math.abs(t.boat.x - where.x) < 0.01 && Math.abs(t.boat.z - where.z) < 0.01 && afloat(t.boat.x, t.boat.z, makeOf(t)));
  assert.deepEqual([t.boat.helm, t.boat.under, t.boat.sail], [null, null, 0]);
  assert.ok(Math.hypot(t.rest.a.pos[0] - t.boat.x, t.rest.a.pos[2] - t.boat.z) < 3, 'whoever is aboard goes with the ship');
  assert.equal(apply(t, 'a', { k: 'travel', port: far.id, t: 2 }).error, 'same');
  assert.equal(apply(t, 'a', { k: 'travel', port: far.id }).ok, false);
});

test('travel is refused: on a slip, while the other holds the watch, to what is no port or not found, with the dinghy away, from where one lies', () => {
  const { s, far } = farPort();
  assert.equal(apply({ ...s, slip: { yard: 2, design: s.boat.design } }, 'a', { k: 'travel', port: far.id }).error, 'slip');
  const watched = must(apply(s, 'b', { k: 'helm', on: true }));
  assert.equal(apply(watched, 'a', { k: 'travel', port: far.id }).error, 'watch');
  assert.equal(apply(watched, 'b', { k: 'travel', port: far.id }).ok, true, 'the one at the wheel may');
  assert.equal(apply(s, 'a', { k: 'travel', port: 0 }).error, 'port', 'home is no port');
  assert.equal(apply(s, 'a', { k: 'travel', port: 99999 }).error, 'port');
  const unfound = { ...s, found: { 0: 1 } };
  assert.equal(apply(unfound, 'a', { k: 'travel', port: far.id }).error, 'port', 'not found');
  const away = structuredClone(s); away.dinghy = { on: 'water', x: s.boat.x + 3, z: s.boat.z, h: 0, oars: null };
  assert.equal(apply(away, 'a', { k: 'travel', port: far.id }).error, 'dinghy');
  const head = pierHead(far), there = structuredClone(s); Object.assign(there.boat, { x: head.x + 20, z: head.z });
  assert.equal(apply(there, 'a', { k: 'travel', port: far.id }).error, 'same');
});

test('positions the rules keep are brought round the seam', () => {
  const s = both(), east = WORLD.w / 2 + 600;
  // A pose past the edge is the same place on the other side.
  const t = must(apply(s, 'a', { k: 'rest', pos: [east, 2, 100], yaw: 1, aboard: false }));
  assert.equal(t.rest.a.pos[0], wrapX(east));
  assert.ok(Math.abs(t.rest.a.pos[0] + WORLD.w / 2 - 600) < 0.01);
  // The boat lies where it is dropped, even past the seam, kept on this side.
  const w = -WORLD.w / 2 + 900;
  const u = must(apply(s, 'a', { k: 'anchor', at: { x: w - WORLD.w, z: 2000, h: 0.5 } }));
  assert.ok(Math.abs(u.boat.x - w) < 0.01 && u.boat.z === 2000);
  // The dinghy's reach to the boat is the shorter way round.
  const v = structuredClone(u); v.boat.x = WORLD.w / 2 - 3; v.boat.z = 2000;
  const l = apply(v, 'a', { k: 'launch', at: { x: -WORLD.w / 2 + 3, z: 2000, h: 0 } });
  assert.equal(l.ok, true, l.error);
  assert.ok(Math.abs(l.state.dinghy.x - (-WORLD.w / 2 + 3)) < 0.01);
  // A boat sails on over the edge: the water has no wall, the ice does.
  assert.ok(afloat(WORLD.w / 2 + 500, 2000) && afloat(-WORLD.w / 2 + 500, 2000) && !afloat(0, 9950) && !afloat(0, -9950));
});
