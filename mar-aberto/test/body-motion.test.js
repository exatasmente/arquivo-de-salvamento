// The body's motion: every action as joint angles, with springs on top that take the body's real acceleration —
// the head lags, the torso leans into speed and into a turn, the hanging pieces trail, a landing squashes. The
// springs run at fixed sub-steps of 1/120 s, so the motion is the same at any frame rate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMotion, spring, FLIGHT_TIMES } from '../src/isle/body-motion.js';
import { JK, PACK_POINT } from '../src/isle/body.js';

const J = (mo) => mo.J;
const finite = (a) => a.every((v) => Number.isFinite(v));
const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };

/** A motion with its random seed fixed, so the same inputs give the same pose. */
const motion = (opts) => { const mo = createMotion(opts); mo.m.seed = 0; return mo; };
const idle = (t, extra = {}) => ({ pos: [0, 0, 0], yaw: 0, ...extra });
/** Walk forward (−z) at `speed` for `secs`, in steps of `dt`; returns every frame's output, each with its own copy of J. */
const walk = (mo, { secs = 1, speed = 1.5, dt = 1 / 60, from = 0, extra = {} } = {}) => {
  const out = [];
  let t = from;
  for (let i = 0; i < Math.round(secs / dt); i++) {
    t += dt;
    const o = mo.step(dt, { pos: [0, 0, -speed * (t - from)], yaw: 0, moving: true, speed, exact: true, ...extra }, t);
    out.push({ ...o, J: [...o.J] }); // J is one array, refilled each step: copy it now
  }
  return out;
};

test('the flight stages last as long as the game says', () => {
  assert.deepEqual(FLIGHT_TIMES, { inflate: 1.5, unfold: 1.2, fold: 0.8, flare: 0.5 });
});

test('a spring starts at rest, with the frequency and damping it was given', () => {
  assert.deepEqual(spring(2, 0.5), { x: 0, v: 0, f: 2, z: 0.5 });
});

test('standing still, the pose stays small and the face stays in range', () => {
  const mo = motion();
  for (let i = 0; i < 180; i++) mo.step(1 / 60, idle((i + 1) / 60), (i + 1) / 60);
  const j = J(mo);
  assert.ok(finite(j), 'every joint finite after three idle seconds');
  for (const v of j) assert.ok(Math.abs(v) < 1.5, `no joint wild at idle (${v})`);
  assert.ok(j[JK.blink] >= 0 && j[JK.blink] <= 1, 'a blink is 0 … 1');
  assert.ok(j[JK.mouthOpen] >= 0 && j[JK.mouthOpen] <= 1, 'the mouth is 0 … 1');
});

test('the same inputs give the same pose, twice over', () => {
  const run = () => {
    const mo = motion();
    walk(mo, { secs: 1, speed: 2 });
    mo.step(1 / 60, { pos: [0, 0, -2], yaw: 0, moving: true, speed: 2, exact: true, strike: 'swing' }, 1 + 1 / 60);
    for (let i = 2; i <= 30; i++) mo.step(1 / 60, { pos: [0, 0, -2], yaw: 0, moving: true, speed: 2, exact: true, strike: 'swing' }, 1 + i / 60);
    mo.step(1 / 60, { pos: [0, 0, -2], yaw: 0, waveAt: 7 }, 1.6);
    return { j: [...J(mo)], root: mo.step(1 / 60, idle(1.62), 1.62).root };
  };
  const a = run(), b = run();
  assert.deepEqual(a.j, b.j, 'the same walk, strike and wave: the same joints');
  assert.deepEqual(a.root.pos, b.root.pos, 'and the same place');
  assert.equal(a.root.yaw, b.root.yaw, 'and the same facing');
});

test('a walk is the same at any frame rate', () => {
  const run = (dt) => { const mo = motion(); walk(mo, { secs: 1, speed: 2, dt }); return [...J(mo)]; };
  const a = run(1 / 60), b = run(1 / 120), c = run(1 / 30);
  assert.ok(maxDiff(a, b) < 0.05, `60 Hz against 120 Hz: worst joint ${maxDiff(a, b).toFixed(4)}`);
  assert.ok(maxDiff(a, c) < 0.05, `60 Hz against 30 Hz: worst joint ${maxDiff(a, c).toFixed(4)}`);
});

test('walking swings the legs against each other and advances the phase', () => {
  const mo = motion();
  const outs = walk(mo, { secs: 2, speed: 1.5 });  let lMax = -9, lMin = 9, rMax = -9, rMin = 9, worstSum = 0;
  for (const o of outs) {
    const j = o.J;
    lMax = Math.max(lMax, j[JK.lhx]); lMin = Math.min(lMin, j[JK.lhx]);
    rMax = Math.max(rMax, j[JK.rhx]); rMin = Math.min(rMin, j[JK.rhx]);
    worstSum = Math.max(worstSum, Math.abs(j[JK.lhx] + j[JK.rhx]));
  }
  assert.ok(lMax > 0.25 && lMin < -0.25, `the left leg swings both ways (${lMin.toFixed(2)} … ${lMax.toFixed(2)})`);
  assert.ok(rMax > 0.25 && rMin < -0.25, `and the right (${rMin.toFixed(2)} … ${rMax.toFixed(2)})`);
  assert.ok(worstSum < 0.05, 'the legs oppose each other');
  assert.ok(mo.m.phase > 6, `the phase runs on (${mo.m.phase.toFixed(1)} rad in 2 s)`);
});

test('running is a run, not a faster walk: the run weight rises and the knees bend more', () => {
  const slow = motion(); walk(slow, { secs: 2, speed: 1 });
  const fast = motion(); walk(fast, { secs: 2, speed: 4 });
  assert.ok(slow.m.run < 0.05, `a stroll does not run (${slow.m.run.toFixed(2)})`);
  assert.ok(fast.m.run > 0.9, `a sprint runs (${fast.m.run.toFixed(2)})`);
  let kneeSlow = 0, kneeFast = 0;
  walk(slow, { secs: 1, speed: 1 }); walk(fast, { secs: 1, speed: 4 });
  for (let i = 0; i < 60; i++) { kneeSlow = Math.max(kneeSlow, J(slow)[JK.lkn]); kneeFast = Math.max(kneeFast, J(fast)[JK.lkn]); walk(slow, { secs: 1 / 60, speed: 1 }); walk(fast, { secs: 1 / 60, speed: 4 }); }
  assert.ok(kneeFast > kneeSlow + 0.3, `the run bends the knee more (${kneeSlow.toFixed(2)} against ${kneeFast.toFixed(2)})`);
});

test('rowing sits and pulls, swimming treads water', () => {
  const rower = motion();
  for (let i = 0; i < 90; i++) rower.step(1 / 60, { pos: [0, 0, 0], yaw: 0, rowing: true }, (i + 1) / 60);
  assert.ok(Math.abs(J(rower)[JK.lhx] - 1.15) < 0.15, `seated with the knees up (${J(rower)[JK.lhx].toFixed(2)})`);
  const swimmer = motion();
  for (let i = 0; i < 90; i++) swimmer.step(1 / 60, { pos: [0, 0, 0], yaw: 0, swimming: true }, (i + 1) / 60);
  assert.ok(J(swimmer)[JK.rootY] > 0.15, `treading water, up out of it (${J(swimmer)[JK.rootY].toFixed(2)})`);
});

test('a strike raises the arm, a wave raises it higher and to the side', () => {
  const striker = motion();
  for (let i = 0; i < 60; i++) striker.step(1 / 60, idle((i + 1) / 60), (i + 1) / 60);
  striker.step(1 / 60, { pos: [0, 0, 0], yaw: 0, strike: 'swing' }, 1 + 1 / 60);
  for (let i = 2; i <= 18; i++) striker.step(1 / 60, { pos: [0, 0, 0], yaw: 0, strike: 'swing' }, 1 + i / 60);
  assert.ok(J(striker)[JK.rsx] > 1.2, `mid-swing the arm is up (${J(striker)[JK.rsx].toFixed(2)})`);
  const waver = motion();
  for (let i = 0; i < 60; i++) waver.step(1 / 60, idle((i + 1) / 60), (i + 1) / 60);
  waver.step(1 / 60, { pos: [0, 0, 0], yaw: 0, waveAt: 5 }, 1 + 1 / 60);
  for (let i = 2; i <= 30; i++) waver.step(1 / 60, { pos: [0, 0, 0], yaw: 0, waveAt: 5 }, 1 + i / 60);
  assert.ok(J(waver)[JK.rsz] > 2.0, `mid-wave the arm is out to the side (${J(waver)[JK.rsz].toFixed(2)})`);
});

test('going down tips the body over, and coming to brings it back up', () => {
  const mo = motion();
  for (let i = 0; i < 60; i++) mo.step(1 / 60, { pos: [0, 0, 0], yaw: 0, down: true }, (i + 1) / 60);
  assert.ok(J(mo)[JK.rootPitch] > 1.4, `lying flat (${J(mo)[JK.rootPitch].toFixed(2)} rad)`);
  for (let i = 0; i < 120; i++) mo.step(1 / 60, { pos: [0, 0, 0], yaw: 0, down: false }, 1 + (i + 1) / 60);
  assert.ok(Math.abs(J(mo)[JK.rootPitch]) < 0.1, `up again (${J(mo)[JK.rootPitch].toFixed(2)} rad)`);
});

test('in a glide the body hangs from its pack, prone', () => {
  const mo = motion();
  let out;
  for (let i = 0; i < 120; i++) out = mo.step(1 / 60, { pos: [0, 10, 0], yaw: 0, flight: 'glide', speed: 6 }, (i + 1) / 60);
  assert.equal(out.flight.state, 'glide');
  assert.deepEqual(out.root.pivot, PACK_POINT, 'hung from the harness point');
  assert.ok(out.root.pitch < -1.2, `prone (${out.root.pitch.toFixed(2)} rad)`);
});

test('reset puts every spring to rest and the tracker back on the spot', () => {
  const mo = motion();
  walk(mo, { secs: 1, speed: 3 });
  assert.ok(Object.values(mo.m.S).some((s) => s.x !== 0 || s.v !== 0), 'the springs moved');
  mo.reset();
  for (const s of Object.values(mo.m.S)) assert.deepEqual([s.x, s.v], [0, 0], 'a spring at rest');
  assert.equal(mo.m.p, null, 'no tracked place');
  assert.equal(mo.m.yawV, 0, 'no turn left');
});

test('a fast travel does not fling the body: a jump over 4 m resets the tracker', () => {
  const mo = motion();
  walk(mo, { secs: 1, speed: 2 });
  const out = mo.step(1 / 60, { pos: [100, 0, -100], yaw: 0 }, 1 + 1 / 60);
  assert.deepEqual(out.root.pos, [100, 0, -100], 'the tracker jumps to the new place');
  assert.ok(finite(J(mo)), 'and the pose stays finite');
});

test('the far crowd runs on fewer springs and still stays finite', () => {
  const mo = motion({ lite: true });
  walk(mo, { secs: 2, speed: 2 });
  assert.ok(finite(J(mo)), 'lite, walking, finite');
  assert.ok(mo.m.phase > 6, 'and the phase still runs');
});
