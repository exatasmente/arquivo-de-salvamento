// The people: the two players' bodies keep the calls the world makes, their springs stay calm at a slow frame and
// come to rest after a fast travel, the pack goes through its flight, and the crowd draws its people near and far.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three/three.module.js';
import { createKit } from '../src/isle/kit.js';
import { createAvatar, TONES, PLAYERS, FLIGHT_TIMES } from '../src/isle/avatar.js';
import { createFolk } from '../src/isle/folk.js';
import { createMotion } from '../src/isle/body-motion.js';
import { bodyParts, rig, createJ, paintOf, NB, BONE } from '../src/isle/body.js';

const kit = createKit(T);
const finite = (a) => Array.from(a).every(Number.isFinite);
const near = (a, b, e) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < e;

test('both players and the echo answer the world\'s calls, and their points are where the body is', () => {
  assert.ok(TONES.length >= 6 && PLAYERS.length === 2);
  for (const opts of [{ avatar: 0, tone: 0 }, { avatar: 1, tone: 3 }, { avatar: 0, tone: 2, echo: true }]) {
    const av = createAvatar(kit, opts);
    av.update(0);
    assert.equal(av.root.visible, false, 'no pose yet: nothing drawn');
    av.set({ pos: [10, 2, -5], yaw: 0.5, pitch: 0, moving: false });
    av.snap(0);
    av.update(1 / 60, [12, 3, -2]);
    assert.ok(av.root.visible);
    const P = av.points;
    for (const k of ['eye', 'head', 'handL', 'handR', 'pack', 'feet']) assert.ok(finite(P[k]), k);
    assert.ok(near(P.feet, [10, 2, -5], 0.35), 'the feet on the pose');
    assert.ok(Math.abs(P.eye[1] - 2 - av.eyeHeight) < 0.2, `eye ${P.eye[1] - 2} vs ${av.eyeHeight}`);
    assert.equal(P.balloon, null); assert.equal(P.wing, null);
    const ps = av.pose;
    assert.ok(near([ps.x, ps.y, ps.z], [10, 2, -5], 0.3)); assert.equal(ps.flight, null);
    av.wave(); av.strike('swing'); av.strike('throw'); av.hurt(1); av.hurt();
    av.set({ tool: 'nonsense', hold: 'nope', flight: 'nope', pos: [NaN, 0, 0] });
    av.update(0.2);
    assert.ok(near(av.points.feet, [10, 2, -5], 0.5), 'a bad pose is ignored');
    av.dispose();
  }
});

test('every action of the game poses without a single NaN', () => {
  const av = createAvatar(kit, { avatar: 1, tone: 1 });
  const acts = [{ moving: true, speed: 2 }, { moving: true, speed: 6 }, { air: true }, { ladder: true, moving: true }, { swimming: true, moving: true },
    { swimming: true }, { rowing: true }, { wheel: true, rudder: 0.6 }, { carry: true, moving: true }, { tool: 'axe', working: true }, { tool: 'shovel', working: true },
    { tool: 'hammer', working: true }, { tool: 'rod', working: true }, { sit: true }, { camera: true }, { hold: 'cutlass', strike: 'swing' },
    { hold: 'harpoon', strike: 'throw' }, { block: true }, { down: true }, { down: true, helped: 0.5 }, { help: true }, { hold: 'lantern' }, { hold: 'map' }];
  let t = 0;
  for (const a of acts) {
    av.set({ moving: false, speed: 0, air: false, ladder: false, swimming: false, rowing: false, wheel: false, carry: false, tool: null, working: false, sit: false, camera: false, hold: null, strike: null, block: false, down: false, helped: 0, help: false });
    av.set({ pos: [0, 0, 0], yaw: 0, pitch: 0.2, ...a });
    for (let i = 0; i < 40; i++) { t += 1 / 60; av.update(t, [3, 1.6, 3]); }
    for (const m of av.root.children[0].children) assert.ok(finite(m.matrix.elements), `${JSON.stringify(a)} ${m.name}`);
    for (const k of ['eye', 'handL', 'handR']) assert.ok(finite(av.points[k]), `${JSON.stringify(a)} ${k}`);
  }
  av.dispose();
});

test('the springs stay calm at a tenth of a second a frame, and a fast travel puts the body at rest on the spot', () => {
  for (const lite of [false, true]) {
    const mo = createMotion({ k: 1, lite });
    let t = 0, out = null, maxJ = 0;
    for (let i = 0; i < 300; i++) {
      t += 0.1;
      const x = i < 150 ? i * 0.4 : 60;
      out = mo.step(0.1, { pos: [x, 0, 0], yaw: Math.sin(i * 0.3) * 2, pitch: 0, moving: i < 150, speed: i < 150 ? 4 : 0, exact: lite }, t);
      assert.ok(finite(out.J), `frame ${i}`);
      for (const v of out.J) maxJ = Math.max(maxJ, Math.abs(v));
    }
    assert.ok(maxJ < 4, `joint angles stay bounded (${maxJ.toFixed(2)})`);
    assert.ok(Math.abs(out.root.pos[0] - 60) < 0.2, 'the body arrives');
    // a fast travel of 400 m: the next frame is on the spot, the springs at rest
    out = mo.step(0.1, { pos: [460, 3, 0], yaw: 0, pitch: 0, moving: false, speed: 0 }, t + 0.1);
    assert.ok(near(out.root.pos, [460, 3, 0], 0.05), `after the jump: ${out.root.pos}`);
    assert.ok(Math.hypot(...out.vel) < 0.01);
  }
});

test('the pack inflates, balloons, unfolds, glides and folds again, with the times the contract gives', () => {
  assert.deepEqual([FLIGHT_TIMES.inflate, FLIGHT_TIMES.unfold, FLIGHT_TIMES.fold], [1.5, 1.2, 0.8]);
  const av = createAvatar(kit, { avatar: 0, tone: 4 });
  let t = 0;
  const run = (secs, p) => { av.set(p); for (let i = 0; i < secs * 60; i++) { t += 1 / 60; av.update(t, [0, 30, 40]); } };
  run(0.5, { pos: [0, 0, 0], yaw: 0 });
  run(FLIGHT_TIMES.inflate + 0.2, { flight: 'inflate', pos: [0, 0.5, 0] });
  run(1, { flight: 'balloon', pos: [0, 6, 0], vspeed: 1 });
  assert.ok(av.points.balloon && av.points.balloon[1] > 6, 'the balloon above the harness');
  assert.equal(av.pose.flight, 'balloon');
  run(FLIGHT_TIMES.unfold + 0.2, { flight: 'unfold', pos: [0, 8, -4] });
  run(1.5, { flight: 'glide', pos: [0, 8, -20], speed: 12, bank: 0.3, nose: -0.1, throttle: 0.6 });
  const W = av.points.wing;
  assert.ok(W, 'a wing while gliding');
  for (const k of ['nose', 'tipL', 'tipR', 'tail']) assert.ok(finite(W[k]), k);
  assert.ok(Math.hypot(W.tipL[0] - W.tipR[0], W.tipL[2] - W.tipR[2]) > 4, 'the wing spans metres');
  run(FLIGHT_TIMES.fold + 0.5, { flight: null, pos: [0, 0, -30], speed: 0 });
  assert.equal(av.points.wing, null); assert.equal(av.points.balloon, null);
  av.dispose();
});

test('the body\'s pieces sit on their bones, the far level is lighter, and the paint is the same for the same look', () => {
  const nearP = bodyParts(T, { hair: 'crop', hat: 'cap' }), farP = bodyParts(T, { lod: 'far', hair: 'crop', hat: 'cap' });
  const tris = (ps) => ps.reduce((n, p) => n + p.geo.attributes.position.count / 3, 0);
  assert.ok(tris(farP) < tris(nearP) / 3, `${tris(farP)} vs ${tris(nearP)}`);
  for (const p of nearP) { assert.ok(p.bone >= 0 && p.bone < NB, p.name); assert.ok(p.geo.attributes.aPaint, p.name); }
  const out = new Float32Array(NB * 12);
  rig(createJ(), { k: 1, girth: 1, head: 1, hide: new Set() }, out);
  assert.ok(finite(out));
  assert.ok(out[BONE.head * 12 + 7] > out[BONE.hips * 12 + 7], 'the head above the hips');
  const look = { skin: '#c88a60', hair: '#2a1a10', top: '#d04030', bottom: '#2a3a5a', accent: '#f0c040', hat: '#f0c040', shoe: '#3a2a22', pack: '#8a6a48', sleeve: 0.6, legs: 1, coat: 0 };
  assert.deepEqual(paintOf(look), paintOf({ ...look }));
});

test('the crowd draws its people near and far, every act, and drops the ones beyond its room', () => {
  const folk = createFolk(kit, { quality: 'alta', max: 48 });
  const acts = [null, 'chat', 'sweep', 'haul', 'sell', 'wipe', 'mend', 'read', 'watch', 'wave', 'play', 'down', 'fight'];
  const list = Array.from({ length: 60 }, (_, i) => ({ key: `p${i}`, x: (i % 10) * 3, y: 0, z: Math.floor(i / 10) * (i < 30 ? 3 : 25), yaw: i, moving: i % 3 === 0, speed: 1.2, act: acts[i % acts.length], carry: i % 7 === 0, child: i % 9 === 0, hold: i % 11 === 0 ? 'broom' : null }));
  for (let f = 0; f < 30; f++) folk.draw(list, f / 60, [10, 1.6, -5]);
  const meshes = folk.group.children.filter((m) => m.isInstancedMesh && /^folk-/.test(m.name));
  const used = meshes.reduce((n, m) => n + m.count, 0);
  assert.ok(folk.count > 0 && folk.count <= 48 + 16, `drawn ${folk.count}`);
  assert.equal(used, folk.count);
  assert.ok(meshes.find((m) => m.name === 'folk-near').count > 0 && meshes.find((m) => m.name === 'folk-far').count > 0, 'both levels in use');
  folk.draw([], 1, [0, 0, 0]);
  assert.equal(folk.count, 0);
  folk.dispose();
});
