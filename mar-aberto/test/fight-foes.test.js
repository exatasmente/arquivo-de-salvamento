// A pirate ship that is hurt fights worse, minds the wind, leads its target, and runs out of shot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FOE_KINDS } from '../src/world/fight.js';
import {
  makeSim, stepFoe, wearOf, speedFactorOf, reloadOf, shotsPerBroadside, ammoOf, windFactorOf, leadPoint,
} from '../src/play/fight-foes.js';

const near = (got, want, tol = 0.05, msg = '') => {
  if (typeof tol === 'string') { msg = tol; tol = 0.05; }
  assert.ok(Math.abs(got - want) < tol, `${msg ? `${msg}: ` : ''}got ${got}, want ${want}`);
};
/** A pirate ship def at a hull fraction `hp`, on its lane at (0, 0). */
const ship = (kind, hp) => ({ ...FOE_KINDS[kind], x: 0, z: 0, h: 0, hp });
const boatAt = (x, z = 0, h = 0, v = 0) => ({ x, z, h, v, half: 8, afloat: true });
const mockW = (boat, over = {}) => ({
  people: [], boat, can: () => true, strike() {}, tell() {}, safe: () => false,
  volley() { over.fired = (over.fired ?? 0) + 1; }, ...over,
});
const step = (s, W, n, dt = 0.1) => { for (let i = 0; i < n; i++) stepFoe(s, dt, W); };

test('a whole ship sails, turns and reloads at full rate; a hurt one does each slower', () => {
  for (const hp of [1, 0.5, 0.35, 0]) {
    near(wearOf({ hp }), hp);
    near(speedFactorOf({ hp }), 0.5 + 0.5 * hp);
    near(reloadOf({ hp, every: 6 }), 6 * (2 - hp));
  }
  near(speedFactorOf({}), 1, 'no hp read yet is a whole ship');
  near(reloadOf({}), 6);
});

test('shots per broadside fall as guns are shot away, never below one', () => {
  assert.equal(shotsPerBroadside(ship('veleiro', 1)), 1);
  assert.equal(shotsPerBroadside(ship('veleiro', 0.35)), 1, 'a sloop keeps its one gun');
  assert.equal(shotsPerBroadside(ship('bergantim', 1)), 2);
  assert.equal(shotsPerBroadside(ship('bergantim', 0.5)), 1, 'a hurt brig fires one side gun, not two');
  assert.equal(shotsPerBroadside(ship('bergantim', 0.35)), 1);
});

test('a ship carries six balls a gun, and a new sim starts full', () => {
  assert.equal(ammoOf(ship('veleiro', 1)), 12);
  assert.equal(ammoOf(ship('bergantim', 1)), 24);
  assert.equal(makeSim(ship('veleiro', 1)).ammo, 12);
  assert.equal(makeSim(ship('bergantim', 1)).dry, false);
});

test('the wind bears on a ship: full way running, seven tenths on the beam, four tenths into it', () => {
  const wind = [10, 0];   // the air moves to +x
  near(windFactorOf(-Math.PI / 2, wind), 1, 'bow to +x runs before the wind');
  near(windFactorOf(0, wind), 0.7, 'bow to -z is on the beam');
  near(windFactorOf(Math.PI / 2, wind), 0.4, 'bow to -x is in irons');
  near(windFactorOf(0, [0, 0]), 1, 'calm air is no hindrance');
});

test('a ball is aimed where the target will be when it comes down', () => {
  assert.deepEqual(leadPoint({ x: 0, z: 0 }, { x: 100, z: 0, h: 0, v: 0 }), { x: 100, z: 0 });
  const led = leadPoint({ x: 0, z: 0 }, { x: 100, z: 0, h: -Math.PI / 2, v: 5 });
  near(led.x, 100 + 5 * (100 / 70), 'a ship making 5 m/s at 100 m is 7 m further on');
  near(led.z, 0);
});

test('a hurt pirate closes slower than a whole one', () => {
  const run = (hp) => {
    const s = makeSim(ship('veleiro', hp)); s.ph = 'close'; s.h = -Math.PI / 2;
    step(s, mockW(boatAt(130)), 10);
    return Math.hypot(s.x, s.z);
  };
  near(run(1), 5.4 * 0.92, 'a whole sloop closes at full speed');
  near(run(0.5), 5.4 * 0.92 * 0.75, 'at half hull it makes three quarters');
  assert.ok(run(0.5) < run(1));
});

test('a pirate minds the wind when it closes', () => {
  const run = (bx, wind) => {
    const s = makeSim(ship('veleiro', 1)); s.ph = 'close'; s.h = bx > 0 ? -Math.PI / 2 : Math.PI / 2;
    step(s, mockW(boatAt(bx), { windAt: () => wind }), 10);
    return Math.hypot(s.x, s.z);
  };
  near(run(130, [10, 0]), 5.4 * 0.92, 'running before the wind it keeps full way');
  near(run(-130, [10, 0]), 5.4 * 0.92 * 0.4, 'pointed into the wind it barely makes way');
});

test('a hurt pirate turns broadside slower', () => {
  const run = (hp) => {
    const s = makeSim(ship('veleiro', hp)); s.ph = 'broad'; s.h = 1;
    step(s, mockW(boatAt(100)), 10);
    return s.h;
  };
  near(run(1), 0.5, 'a whole ship turns half a radian a second');
  near(run(0.5), 0.625, 'at half hull it turns three eighths');
});

test('a volley costs balls and leaves a hurt crew reloading longer', () => {
  const fire = (kind, hp) => {
    const over = {}, s = makeSim(ship(kind, hp));
    s.ph = 'aim'; s.phT = 0; s.cd = 0;
    const W = mockW(boatAt(100), over);
    for (let i = 0; i < 30 && s.ph !== 'reload'; i++) stepFoe(s, 0.1, W);
    return { s, fired: over.fired ?? 0 };
  };
  const whole = fire('veleiro', 1);
  assert.equal(whole.fired, 1); assert.equal(whole.s.ammo, 11); near(whole.s.cd, 6); assert.equal(whole.s.ph, 'reload');
  const hurt = fire('bergantim', 0.5);
  assert.equal(hurt.fired, 1); assert.equal(hurt.s.ammo, 24 - 1, 'one ball, not two'); near(hurt.s.cd, 9);
});

test('out of shot a pirate breaks off and does not come back', () => {
  const over = {}, s = makeSim(ship('veleiro', 1));
  s.ammo = 1; s.ph = 'aim'; s.phT = 0; s.cd = 0;
  const W = mockW(boatAt(100), over);
  step(s, W, 20);
  assert.equal(over.fired, 1); assert.equal(s.ammo, 0); assert.equal(s.ph, 'reload');
  s.ph = 'aim'; s.phT = 0; s.cd = 0;
  step(s, W, 20);
  assert.equal(over.fired, 1, 'no second volley with an empty magazine');
  assert.equal(s.dry, true); assert.equal(s.ph, 'sail');
  step(s, W, 50);
  assert.equal(s.ph, 'sail', 'a dry pirate sails home and never hails again');
});
