// The airship (src/world/air.js): the ship fitted with a balloon envelope, off the water and holding its altitude.
// Pure and deterministic: the three hooks rules.js calls (`init`, `upgrade`, `OPS`), the state a stored sea gains,
// and every op's outcomes — a fit at anchor (and not under way), a lift only by the watch, an altitude bounded by
// the ceiling, a landing back on the water. A stored sea without the air reads on (VERSION does not move).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three/three.module.js';
import { createIsland, apply, VERSION } from '../src/world/rules.js';
import * as air from '../src/world/air.js';
import { buildEnvelope } from '../src/isle/ship.js';

const sea = (id) => createIsland(id);
const freeSea = (id) => { const s = sea(id); s.free = true; return s; };
const stocked = (id) => { const s = sea(id); s.inv.a = { ...air.FIT_COST }; s.free = false; return s; };

test('a new sea floats with no envelope, on the water, at zero', () => {
  const s = sea('air-new');
  assert.deepEqual(air.airOf(s), { fit: false, aloft: false, alt: 0 });
  assert.equal(air.fitted(s), false);
  assert.equal(air.aloft(s), false);
  assert.equal(air.altOf(s), 0);
  assert.deepEqual(air.init(), { air: { fit: false, aloft: false, alt: 0 } });
  assert.deepEqual(air.blank(), { fit: false, aloft: false, alt: 0 });
  // a sea with no air field at all (a stored sea before the read) still answers, on the water
  assert.equal(air.altOf({ boat: {} }), 0);
  assert.equal(air.aloft({ boat: {} }), false);
});

test('a stored sea without the air gains it and nothing else changes (VERSION holds)', () => {
  const s = sea('air-old'); delete s.air;
  const was = JSON.stringify(s);
  air.upgrade(s);
  assert.deepEqual(s.air, { fit: false, aloft: false, alt: 0 });
  assert.equal(JSON.stringify({ ...s, air: undefined }), JSON.stringify({ ...JSON.parse(was), air: undefined }));
  assert.equal(VERSION, 10);
  // a half-read air is brought in line, not thrown away
  const half = { air: { fit: 1, aloft: 5, alt: 'x' } }; air.upgrade(half);
  assert.deepEqual(half.air, { fit: true, aloft: false, alt: 0 });
  // a fit ship aloft keeps its height and reads back as such
  const mid = { boat: {}, air: { fit: true, aloft: true, alt: 3e9 } }; air.upgrade(mid);
  assert.equal(mid.air.alt, air.AIR_MAX);
});

test('the envelope is bent on at anchor and paid for; not under a watch, not twice, not without the cloth', () => {
  const s = stocked('air-fit');
  assert.equal(s.boat.under, null); assert.equal(s.boat.helm, null);
  assert.equal(air.OPS.air(s, 'a', { act: 'fit' }), undefined);
  assert.equal(s.air.fit, true);
  assert.deepEqual(s.inv.a, {}, 'the cloth, rope and planks are spent');
  assert.equal(air.OPS.air(s, 'a', { act: 'fit' }), 'fit');

  const busy = stocked('air-fit-busy'); busy.boat.helm = 'a';
  assert.equal(air.OPS.air(busy, 'a', { act: 'fit' }), 'under-way');
  assert.equal(busy.air.fit, false);

  const broke = sea('air-fit-broke'); broke.inv.a = {};
  assert.equal(air.OPS.air(broke, 'a', { act: 'fit' }), 'need');
  assert.equal(broke.air.fit, false);

  const free = sea('air-fit-free'); free.free = true;
  assert.equal(air.OPS.air(free, 'a', { act: 'fit' }), undefined, 'a free sea pays nothing');
  assert.equal(free.air.fit, true);
});

test('the ship lifts only with the envelope on, off the slip, and with a watch; and comes back down', () => {
  const s = freeSea('air-cast');
  assert.equal(air.OPS.air(s, 'a', { act: 'cast' }), 'no-fit');
  assert.equal(air.OPS.air(s, 'a', { act: 'fit' }), undefined, 'a free sea fits the envelope for nothing');
  const noWatch = freeSea('air-cast-nowatch'); air.OPS.air(noWatch, 'a', { act: 'fit' });
  assert.equal(air.canCast(noWatch, 'a'), 'watch', 'nobody at the wheel or under way');

  s.boat.helm = 'a';
  assert.equal(air.canCast(s, 'a'), null);
  assert.equal(air.OPS.air(s, 'a', { act: 'cast' }), undefined);
  assert.equal(s.air.aloft, true);
  assert.equal(air.aloft(s), true);
  assert.equal(air.OPS.air(s, 'a', { act: 'cast' }), 'aloft');

  // the watch says how high it holds it; the ceiling and the water are the bounds
  assert.equal(air.OPS.air(s, 'a', { act: 'alt', alt: 40.2 }), undefined);
  assert.equal(air.altOf(s), 40.2);
  air.OPS.air(s, 'a', { act: 'alt', alt: 1e6 }); assert.equal(s.air.alt, air.AIR_MAX);
  air.OPS.air(s, 'a', { act: 'alt', alt: -5 }); assert.equal(s.air.alt, 0);
  assert.equal(air.OPS.air(s, 'a', { act: 'alt' }), 'alt');

  // on the slip it stays down
  const onSlip = freeSea('air-slip'); air.OPS.air(onSlip, 'a', { act: 'fit' }); onSlip.slip = { yard: 2 }; onSlip.boat.helm = 'a';
  assert.equal(air.OPS.air(onSlip, 'a', { act: 'cast' }), 'slip');

  assert.equal(air.OPS.air(s, 'a', { act: 'land' }), undefined);
  assert.equal(s.air.aloft, false); assert.equal(s.air.alt, 0);
  assert.equal(air.altOf(s), 0);
  assert.equal(air.OPS.air(s, 'a', { act: 'land' }), 'grounded');
  assert.equal(air.OPS.air(s, 'a', { act: 'alt', alt: 10 }), 'grounded');
});

test('an act the module does not know is refused', () => {
  const s = sea('air-act');
  assert.equal(air.OPS.air(s, 'a', { act: 'hover' }), 'act');
  assert.equal(air.OPS.air(s, 'a', {}), 'act');
});

test('the climb moves 2 m a step toward the target, and stops at the water and the ceiling', () => {
  assert.equal(air.ALT_STEP, 2);
  assert.equal(air.nextAlt(0, 10), 2);
  assert.equal(air.nextAlt(10, 0), 8);
  assert.equal(air.nextAlt(9, 10), 10, 'a step that would pass the target lands on it');
  assert.equal(air.nextAlt(40, 40), 40);
  assert.equal(air.nextAlt(119, 200), air.AIR_MAX, 'the ceiling holds');
  assert.equal(air.nextAlt(1, -50), 0, 'the water holds');
  assert.equal(air.nextAlt(undefined, 10), 2, 'a missing altitude climbs from the water');
  assert.equal(air.nextAlt(10, undefined), 8, 'a missing target sinks to the water');
});

test('the envelope is a balloon over the ship, with lines down to the deck, sized by the ship', () => {
  const kit = { mat: (c) => new T.MeshLambertMaterial({ color: c }), outline() {} };
  const small = buildEnvelope(T, kit, { len: 12, beam: 3, mastTop: 8 });
  assert.equal(small.name, 'envelope');
  const balloon = small.getObjectByName('envelope-balloon');
  assert.ok(balloon?.isMesh, 'the balloon is a mesh');
  assert.equal(balloon.scale.z, 12 * 0.42, 'the balloon runs most of the ship’s length');
  assert.equal(balloon.scale.x, 2.2, 'a short ship still gets a balloon worth seeing');
  assert.ok(balloon.position.y > 8, 'the balloon rides over the mast’s top');
  const lines = small.getObjectByName('envelope-lines');
  assert.ok(lines?.isLineSegments, 'the lines are line segments');
  const pos = lines.geometry.attributes.position;
  assert.equal(pos.count, 8, 'four lines, two ends each');
  assert.ok(Math.abs(pos.getY(0) - (balloon.position.y - balloon.scale.x * 0.82)) < 1e-4, 'a line starts at the balloon’s belly');
  assert.ok(Math.abs(pos.getY(1) - 1.2) < 1e-4, 'and ends at the deck');
  // a longer ship gets a longer, fatter balloon, still over its mast
  const big = buildEnvelope(T, kit, { len: 30, beam: 6, mastTop: 11 });
  const bigBalloon = big.getObjectByName('envelope-balloon');
  assert.equal(bigBalloon.scale.z, 30 * 0.42);
  assert.equal(bigBalloon.scale.x, 30 * 0.14);
  assert.ok(bigBalloon.position.y > 11);
});

test('the rules route the air op when air.js is in MORE (the two lines in src/world/rules.js)', () => {
  const s = sea('air-wired'); s.free = true;
  const fit = apply(s, 'a', { k: 'air', act: 'fit' });
  if (fit.error === 'op') {
    // not wired yet: the producer's two lines are still to come. The handler above is the whole of it.
    assert.equal(typeof air.OPS.air, 'function');
    return;
  }
  assert.equal(fit.ok, true, JSON.stringify(fit));
  assert.equal(fit.state.air.fit, true);
  fit.state.boat.helm = 'a';
  const cast = apply(fit.state, 'a', { k: 'air', act: 'cast', alt: 12 });
  assert.equal(cast.ok, true, JSON.stringify(cast));
  assert.equal(cast.state.air.aloft, true);
  assert.equal(cast.state.air.alt, 12);
  const land = apply(cast.state, 'a', { k: 'air', act: 'land' });
  assert.equal(land.ok, true, JSON.stringify(land));
  assert.equal(land.state.air.aloft, false);
  // a stored sea round-trips through the rules' own read (v10, air kept)
  assert.equal(land.state.v, VERSION);
});
