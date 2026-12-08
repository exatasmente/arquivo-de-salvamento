import test from 'node:test';
import assert from 'node:assert/strict';
import { start, step, recharge, read, P } from '../src/flight.js';

const sea = (y = 0) => ({ ground: () => ({ y, kind: 'water' }) });
const land = (y = 0) => ({ ground: () => ({ y, kind: 'ground' }) });
/** A wing in the air, already flying: unfold from a balloon and run to the wing mode. */
function wing(env, o = {}) {
  let s = start([0, o.y ?? 200, 0], { heading: 0 });
  s = step(s, { release: true }, env, 1 / 60); s = step(s, { release: true }, env, 1 / 60);
  s.mode = 'unfold'; s.t = 0;
  for (let i = 0; i < 90 + (o.settle ?? 0) * 60; i++) s = step(s, {}, env, 1 / 60);
  assert.equal(s.mode, 'wing');
  return s;
}
const run = (s, inp, env, secs) => { for (let i = 0; i < secs * 60; i++) { s = step(s, typeof inp === 'function' ? inp(s) : inp, env, 1 / 60); if (s.mode === 'landed') break; } return s; };

test('the balloon inflates for 1.5 s, then rises at about 6 m/s to about 70 m and unfolds', () => {
  const env = { ...sea(-1.3), wind: [0, 0] };
  let s = start([0, -1.3, 0], { heading: 0 });
  assert.equal(s.mode, 'inflate');
  s = run(s, {}, env, 1.4); assert.equal(s.mode, 'inflate');
  s = run(s, {}, env, 0.3); assert.equal(s.mode, 'rise');
  s = run(s, {}, env, 8);
  assert.ok(s.vel[1] > 5.5 && s.vel[1] < 6.2, `rise ${s.vel[1]}`);
  let top = 0;
  for (let i = 0; i < 40 * 60 && s.mode !== 'unfold'; i++) { s = step(s, {}, env, 1 / 60); top = s.pos[1] + 1.3; }
  assert.equal(s.mode, 'unfold');
  assert.ok(top > 66 && top < 72, `top ${top}`);
});

test('the balloon drifts with the wind and is steerable only a little', () => {
  const env = { ...sea(-1.3), wind: [6, 0] };
  let s = run(start([0, -1.3, 0]), {}, env, 12);
  assert.ok(s.pos[0] > 30, `drift ${s.pos[0]}`);
  const a = run(start([0, -1.3, 0]), { steer: [0, 1] }, { ...sea(-1.3), wind: [0, 0] }, 12);
  assert.ok(a.pos[2] > 8 && a.pos[2] < 30, `steer ${a.pos[2]}`);
});

test('let go early, the balloon gives a wing at once; let go while inflating, nothing is lost', () => {
  const env = sea(-1.3);
  let s = run(start([0, -1.3, 0]), {}, env, 5);
  s = step(s, { release: true, heading: 1 }, env, 1 / 60);
  assert.equal(s.mode, 'unfold');
  let c = run(start([0, -1.3, 0]), {}, env, 0.5);
  c = step(c, { release: true }, env, 1 / 60);
  assert.equal(c.mode, 'landed'); assert.equal(c.gas, true);
});

test('the unfolding drops a little before the wing bites', () => {
  const env = land(0);
  let s = start([0, 200, 0], { heading: 0 });
  s = step(s, { release: true }, env, 1 / 60);
  s = run(s, {}, env, 0); // the first step already left 'inflate': it cancelled; build one directly
  let u = start([0, 200, 0], { heading: 0 }); u = run(u, {}, env, 1.6); u = step(u, { release: true }, env, 1 / 60);
  assert.equal(u.mode, 'unfold');
  const y0 = u.pos[1]; u = run(u, {}, env, 1.25);
  assert.equal(u.mode, 'wing');
  const drop = y0 - u.pos[1]; assert.ok(drop > 2 && drop < 12, `drop ${drop}`);
});

test('the glide with the motor off is about 8 to 1', () => {
  const env = { ...land(0), wind: [0, 0] };
  let s = wing(env, { settle: 6 }), a = s.pos.slice();
  s = run(s, {}, env, 20);
  const dx = Math.hypot(s.pos[0] - a[0], s.pos[2] - a[2]), dy = a[1] - s.pos[1];
  const ratio = dx / dy; assert.ok(ratio > 7.2 && ratio < 8.8, `glide ${ratio.toFixed(2)}`);
  assert.ok(s.V > 11 && s.V < 14, `speed ${s.V}`);
});

test('at full throttle it climbs gently and cruises about 22 m/s; the charge lasts about a minute', () => {
  const env = { ...land(0), wind: [0, 0] };
  let s = wing(env, { y: 150 }); s = run(s, { throttle: 1 }, env, 6); const y0 = s.pos[1];
  s = run(s, { throttle: 1 }, env, 12);
  const climb = (s.pos[1] - y0) / 12; const v = Math.hypot(s.vel[0], s.vel[2]);
  assert.ok(s.V > 19 && s.V < 25, `speed ${s.V}`);
  assert.ok(climb > 1.0 && climb < 3, `climb ${climb}`);
  assert.ok(Math.abs(s.charge - (1 - 18 / P.chargeS)) < 0.03, `charge ${s.charge}`);
  s = run(s, { throttle: 1 }, env, 42.5);
  assert.ok(s.charge < 0.01, `charge ${s.charge}`);
  // empty: the motor stops, it glides again
  s = run(s, { throttle: 1 }, env, 3); assert.ok(s.throttle < 0.01);
});

test('the charge comes back in about 40 s while one stands on something; the balloon with it', () => {
  let p = { charge: 0, gas: false };
  for (let i = 0; i < 39 * 60; i++) p = recharge(p, true, 1 / 60);
  assert.ok(p.charge < 1 && !p.gas);
  for (let i = 0; i < 2 * 60; i++) p = recharge(p, true, 1 / 60);
  assert.equal(p.charge, 1); assert.equal(p.gas, true);
  assert.deepEqual(recharge({ charge: 0.2, gas: false }, false, 5), { charge: 0.2, gas: false });
  // a balloon alone does not come back at once: the pack rests 40 s
  let q = { charge: 1, gas: false }; for (let i = 0; i < 30 * 60; i++) q = recharge(q, true, 1 / 60); assert.equal(q.gas, false);
  for (let i = 0; i < 11 * 60; i++) q = recharge(q, true, 1 / 60); assert.equal(q.gas, true);
});

test('pulling the nose all the way up stalls the wing: the nose drops and it flies again', () => {
  const env = { ...land(0), wind: [0, 0] };
  let s = wing(env, { y: 300 }); let stalled = false, recovered = false;
  for (let i = 0; i < 6 * 60; i++) { s = step(s, { pitch: 1 }, env, 1 / 60); if (s.stall) stalled = true; }
  assert.ok(stalled, 'stalled');
  const warn = s.warn; assert.ok(warn > 0.5, 'warns');
  for (let i = 0; i < 8 * 60; i++) { s = step(s, { pitch: 0 }, env, 1 / 60); for (const e of s.ev) if (e.k === 'recover') recovered = true; }
  assert.ok(recovered && !s.stall, 'recovered');
  assert.ok(s.V > 10, `speed back ${s.V}`);
});

test('a half pull does not stall (forgiving)', () => {
  const env = { ...land(0), wind: [0, 0] };
  let s = wing(env, { y: 300 });
  for (let i = 0; i < 8 * 60; i++) { s = step(s, { pitch: 0.7 }, env, 1 / 60); assert.ok(!s.stall); }
});

test('the bank turns it, the same both ways, and it comes level by itself', () => {
  const env = { ...land(0), wind: [0, 0] };
  let r = wing(env, { y: 300 }), l = wing(env, { y: 300 });
  const p0 = r.psi;
  r = run(r, { bank: 1 }, env, 3); l = run(l, { bank: -1 }, env, 3);
  assert.ok(r.psi < p0 - 1.0, `right ${r.psi}`); assert.ok(l.psi > p0 + 1.0, `left ${l.psi}`);
  assert.ok(Math.abs(r.psi - p0 + (l.psi - p0)) < 0.2);
  r = run(r, {}, env, 3); assert.ok(Math.abs(r.bank) < 0.05);
});

test('the wind moves it over the ground; into a strong wind it is slow', () => {
  const calm = wing({ ...land(0), wind: [0, 0] }, { y: 300 });
  const head = wing({ ...land(0), wind: [0, 10] }, { y: 300 });   // blowing to +z while it flies to -z
  const a = run(calm, {}, { ...land(0), wind: [0, 0] }, 5), b = run(head, {}, { ...land(0), wind: [0, 10] }, 5);
  const ga = Math.hypot(a.vel[0], a.vel[2]), gb = Math.hypot(b.vel[0], b.vel[2]);
  assert.ok(gb < ga - 8, `calm ${ga} head ${gb}`);
  // the same air speed
  assert.ok(Math.abs(a.V - b.V) < 1.5);
  // a tail wind carries it farther
  const t0 = wing({ ...land(0), wind: [0, -10] }, { y: 300 }); const t = run(t0, {}, { ...land(0), wind: [0, -10] }, 5);
  assert.ok(Math.hypot(t.vel[0], t.vel[2]) > ga + 8);
});

test('rough air shakes it and calm air does not', () => {
  const calm = { ...land(0), wind: [0, 0] }, rough = { ...calm, rough: 1 };
  const spread = (env) => { let s = wing(calm, { y: 300, settle: 8 }), lo = 99, hi = -99; for (let i = 0; i < 600; i++) { s = step(s, {}, env, 1 / 60); lo = Math.min(lo, s.vel[1]); hi = Math.max(hi, s.vel[1]); } return hi - lo; };
  assert.ok(spread(rough) > spread(calm) + 0.8);
});

test('never below the ground: the wing lands on a beach, runs and stops', () => {
  const env = { ...land(2), wind: [0, 0] };
  let s = wing(env, { y: 40 }), low = 1e9;
  for (let i = 0; i < 90 * 60 && s.mode !== 'landed'; i++) { s = step(s, {}, env, 1 / 60); low = Math.min(low, s.pos[1]); }
  assert.equal(s.mode, 'landed'); assert.ok(low >= 2 - 1e-6, `low ${low}`);
  assert.equal(s.land.kind, 'ground'); assert.ok(!s.land.tumble, 'a gentle landing, no tumble');
});

test('a dive into the ground tumbles, then it lands', () => {
  const env = { ...land(0), wind: [0, 0] };
  let s = wing(env, { y: 80 }), ev = [];
  for (let i = 0; i < 60 * 60 && s.mode !== 'landed'; i++) { s = step(s, { pitch: -1 }, env, 1 / 60); ev.push(...s.ev); assert.ok(s.pos[1] >= -1e-6); }
  assert.ok(ev.some((e) => e.k === 'tumble'), 'tumbled');
  assert.equal(s.mode, 'landed');
});

test('the sea takes it with a splash', () => {
  const env = { ...sea(-1.3), wind: [0, 0] };
  let s = wing(env, { y: 30 }), ev = [];
  for (let i = 0; i < 60 * 60 && s.mode !== 'landed'; i++) { s = step(s, {}, env, 1 / 60); ev.push(...s.ev); }
  assert.equal(s.land.kind, 'water'); assert.ok(ev.some((e) => e.k === 'splash'));
});

test('a deck moving under it is the ground it lands on', () => {
  const env = { ground: () => ({ y: 3, kind: 'deck', vx: 2, vz: 0 }), wind: [0, 0] };
  let s = wing(env, { y: 40 });
  s = run(s, {}, env, 60);
  assert.equal(s.mode, 'landed'); assert.equal(s.land.kind, 'deck');
});

test('a wall stops the wing: a tumble, then down', () => {
  const env = { ...land(0), wind: [0, 0], solid: (x, y, z) => z < -60 && y < 300 };
  let s = wing(env, { y: 100 }), ev = [];
  for (let i = 0; i < 60 * 60 && s.mode !== 'landed'; i++) { s = step(s, {}, env, 1 / 60); ev.push(...s.ev); }
  assert.ok(ev.some((e) => e.k === 'crash'));
  assert.equal(s.mode, 'landed'); assert.ok(s.pos[2] > -62);
});

test('folding the wing drops the person, who lands where the deck is', () => {
  const env = { ...land(5), wind: [0, 0] };
  let s = wing(env, { y: 20 });
  s = step(s, { fold: true }, env, 1 / 60); assert.equal(s.mode, 'fall');
  s = run(s, {}, env, 10);
  assert.equal(s.mode, 'landed');
});

test('it is soft at the top: lift thins past the ceiling', () => {
  const env = { ...land(0), wind: [0, 0] };
  let s = wing(env, { y: 395 });
  s = run(s, { throttle: 1, pitch: 0.3 }, env, 40);
  assert.ok(s.pos[1] < 460, `ceiling ${s.pos[1]}`);
});

test('the readings', () => {
  const env = { ...land(0), wind: [0, 0] };
  const r = read(wing(env, { y: 300 }));
  assert.equal(r.mode, 'wing'); assert.ok(r.flying); assert.ok(r.speed > 10);
});
