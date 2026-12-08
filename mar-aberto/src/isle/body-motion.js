// How a body moves: every action the game has (standing, walking, running, strafing, turning on the spot, jumping and
// falling, a ladder, swimming, rowing, the wheel, sitting, carrying, the work of each tool, waving, a fight's swing, throw,
// guard and flinch, going down and coming to, helping the other up) and the pack's flight (inflate, balloon, unfold,
// glide, landing), written as joint angles (body.js J) with anticipation and follow-through, and **springs** on top: a
// small spring-damper per piece that takes the body's real acceleration each frame, so the head lags and overshoots,
// the torso leans into speed and into a turn, the arms trail, the hair, the hat's brim, the scarf's end and the pack
// follow late, a landing squashes and recovers, and on a moving deck the body sways against the roll.
//
//   const m = createMotion({ k, lite });       // k: height / 1.70; lite: the far crowd (fewer springs)
//   m.step(dt, input, t) → { J, root: { pos, yaw, pitch, roll, pivot }, flight, … }   (input: the avatar's pose fields)
//   m.reset()                                    // after a fast travel: the springs at rest, the tracker on the spot
//
// The springs run at fixed sub-steps of 1/120 s (stable at a 100 ms frame; a longer frame is cut to 100 ms), so the
// motion is the same at any frame rate. A jump of the position by more than 4 m between frames resets everything.
import { createJ, JK, J_KEYS, PACK_POINT } from './body.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ang = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const seg = (u, a, b) => ease((u - a) / (b - a));
const exp = (dt, r) => 1 - Math.exp(-dt * r);
const H = 1 / 120;
/** The pack's timed stages, in seconds (the game decides when a stage ends; the drawing catches up). */
export const FLIGHT_TIMES = { inflate: 1.5, unfold: 1.2, fold: 0.8, flare: 0.5 };

/** A damped spring on one number: f its frequency (Hz), z its damping ratio. */
export function spring(f, z) { return { x: 0, v: 0, f, z }; }
/** One sub-step towards `target` with an extra acceleration `force`. */
let h = H;
function sstep(s, target, force) {
  const w = TAU * s.f;
  s.v += (w * w * (target - s.x) - 2 * s.z * w * s.v + force) * h;
  s.x += s.v * h;
}

export function createMotion({ k = 1, lite = false } = {}) {
  const J = createJ();
  const S = {
    // the body's lean forward and to the side, the head's lag (pitch, roll, yaw), the squash, the arms' drag
    lean: spring(2.2, 0.45), side: spring(2.0, 0.5), headX: spring(3.2, 0.32), headZ: spring(3.0, 0.32), headY: spring(4.0, 0.55),
    squash: spring(3.6, 0.3), armL: spring(2.2, 0.32), armR: spring(2.2, 0.32), armZ: spring(2.0, 0.35),
    hairX: spring(4.2, 0.28), hairZ: spring(4.2, 0.28), bunX: spring(3.2, 0.2), bunZ: spring(3.2, 0.2), tailX: spring(2.4, 0.18), tailZ: spring(2.4, 0.18),
    hatX: spring(5.0, 0.22), hatZ: spring(5.0, 0.22), packX: spring(2.8, 0.3), packZ: spring(2.8, 0.3), scarfX: spring(2.6, 0.25), scarfZ: spring(2.6, 0.25),
    endX: spring(1.8, 0.2), endZ: spring(1.8, 0.2), deckX: spring(0.9, 0.5), deckZ: spring(0.9, 0.5),
    // flight: the person swinging under the harness, the legs dangling, the wing's bank and nose shown
    swingX: spring(0.7, 0.14), swingZ: spring(0.7, 0.14), legX: spring(1.4, 0.2), legZ: spring(1.4, 0.2), bank: spring(1.6, 0.6), nose: spring(1.6, 0.6),
    tumble: spring(1.2, 0.5), fall: spring(1.1, 0.42),
  };
  const SPRINGS = Object.values(S);
  const m = {
    J, S, k, lite, bare: false,
    p: null, v: [0, 0, 0], a: [0, 0, 0], yaw: 0, yawV: 0, last: null,
    phase: 0, turnPh: 0, move: 0, run: 0, strafe: 0, back: 0,
    w: {}, blinkAt: 0, blinkT: -1, eyeX: 0, eyeY: 0, effort: 0,
    strike: { kind: null, t: -9, was: null }, hurt: { t: -9, dir: 0, was: null }, wave: -9,
    down: { on: false, t: -9, up: -9 }, air: { on: false, vy: 0, was: false },
    flight: { state: null, t: 0, since: 0, ended: -9, from: null, land: null, hard: false },
    seed: Math.random() * 100, propGone: false,
  };
  const W = (key, on, dt, rate = 7) => { const w = m.w[key] ?? 0; const x = w + ((on ? 1 : 0) - w) * exp(dt, rate); m.w[key] = x < 1e-4 ? 0 : x; return m.w[key]; };

  function reset() {
    for (const s of SPRINGS) { s.x = 0; s.v = 0; }
    m.p = null; m.v = [0, 0, 0]; m.a = [0, 0, 0]; m.yawV = 0; m.last = null;
  }

  // ---- the poses, each mixing its angles over what is there by its weight ---------------------------------------
  let w = 1;
  const set = (key, v) => { const i = JK[key]; J[i] = J[i] * (1 - w) + v * w; };
  const add = (key, v) => { J[JK[key]] += v * w; };
  const get = (key) => J[JK[key]];

  function step(dt0, I, t) {
    const dt = clamp(dt0, 0, 0.1);
    J.fill(0);
    const flying = !!I.flight;
    // ---- where the body is, and how it moves: a tracker on the position given -----------------------------------
    const target = I.pos ?? [0, 0, 0];
    const modeChanged = m.flight.state === null ? flying : !flying && m.flight.state !== null;
    if (!m.p || Math.hypot(target[0] - m.p[0], target[1] - m.p[1], target[2] - m.p[2]) > 4) { if (m.p) reset(); m.p = [...target]; m.v = [0, 0, 0]; m.yaw = I.yaw ?? 0; }
    else if (modeChanged) {
      // the position means another point now (the feet ↔ the harness): the tracker moves to the same body point
      const c = Math.cos(m.yaw), s = Math.sin(m.yaw), d = flying ? 1 : -1;
      m.p[0] += d * (PACK_POINT[2] * s) * k; m.p[1] += d * PACK_POINT[1] * k; m.p[2] += d * (PACK_POINT[2] * c) * k;
    }
    const prevV = m.pv ?? (m.pv = [0, 0, 0]); prevV[0] = m.v[0]; prevV[1] = m.v[1]; prevV[2] = m.v[2];
    if (dt > 0) {
      if (I.exact) { for (let i = 0; i < 3; i++) { const nv = (target[i] - m.p[i]) / dt; m.v[i] += (nv - m.v[i]) * exp(dt, 14); m.p[i] = target[i]; } }
      else {
        // critically damped towards the given position (the game sends it ten times a second for the other person)
        const om = 16;
        for (let i = 0; i < 3; i++) {
          const x = m.p[i] - target[i], v = m.v[i], e = Math.exp(-om * dt), c1 = v + om * x;
          m.p[i] = target[i] + (x + c1 * dt) * e; m.v[i] = (v - om * c1 * dt) * e;
        }
      }
      for (let i = 0; i < 3; i++) m.a[i] += (clamp((m.v[i] - prevV[i]) / dt, -40, 40) - m.a[i]) * exp(dt, 18);
    }
    // the body's turn: it follows the yaw given (the look) a little late; the head leads it
    const yawT = I.yaw ?? m.yaw;
    const yawPrev = m.yaw;
    {
      const om = flying ? 5 : 10, x = ang(m.yaw - yawT), v = m.yawV, e = Math.exp(-om * dt), c1 = v + om * x;
      m.yaw = yawT + (x + c1 * dt) * e; m.yawV = (v - om * c1 * dt) * e;
    }
    const yawRate = dt > 0 ? ang(m.yaw - yawPrev) / dt : 0;
    const fx = -Math.sin(m.yaw), fz = -Math.cos(m.yaw), rx = Math.cos(m.yaw), rz = -Math.sin(m.yaw);
    const vF = m.v[0] * fx + m.v[2] * fz, vR = m.v[0] * rx + m.v[2] * rz, vY = m.v[1];
    const aF = m.a[0] * fx + m.a[2] * fz, aR = m.a[0] * rx + m.a[2] * rz, aY = m.a[1];
    const ground = Math.hypot(vF, vR);
    const moving = !!I.moving && !I.swimming;
    const speed = moving ? Math.max(0.5, Number.isFinite(I.speed) ? I.speed : ground) : 0;

    // ---- the activities' weights ------------------------------------------------------------------------------------
    const fl = m.flight;
    if (I.flight !== fl.state) {
      if (I.flight && !fl.state) { fl.from = I.swimming || m.w.swim > 0.5 ? 'water' : 'ground'; fl.since = t; }
      if (!I.flight && fl.state) fl.ended = t;
      fl.state = I.flight ?? null; fl.t = 0;
    } else fl.t += dt;
    if (I.land) fl.land = I.land;
    fl.hard = !!I.hard;
    const ws = {
      swim: W('swim', I.swimming && !flying, dt, 5), stroke: W('stroke', I.swimming && I.moving && !flying, dt, 3),
      row: W('row', I.rowing, dt, 6), wheel: W('wheel', I.wheel, dt, 6), sit: W('sit', I.sit, dt, 5), ladder: W('ladder', I.ladder, dt, 8),
      air: W('air', I.air && !flying, dt, 10), carry: W('carry', I.carry, dt, 7), camera: W('camera', I.camera, dt, 7), holding: W('holding', I.holding, dt, 7),
      work: W('work', I.working, dt, 8), block: W('block', I.block, dt, 10), help: W('help', I.help, dt, 4), fly: W('fly', flying, dt, 6),
      hold: W('hold', !!I.hold && !(I.working && I.tool), dt, 7),
    };
    m.move += ((moving ? 1 : 0) - m.move) * exp(dt, 7);
    const runT = clamp((speed - 2.2) / 1.4, 0, 1);
    m.run += (runT - m.run) * exp(dt, 4);
    const dirA = ground > 0.2 ? Math.atan2(vR, vF) : 0;
    m.strafe += ((moving ? Math.abs(Math.sin(dirA)) : 0) - m.strafe) * exp(dt, 6);
    m.back += ((moving && Math.cos(dirA) < -0.3 ? 1 : 0) - m.back) * exp(dt, 6);

    // the springs: driven by the body's acceleration in its own frame, at fixed sub-steps
    // the far crowd: a sixtieth at a time and only the body's springs (cheap); the near: a hundred-and-twentieth
    const n = m.bare ? 0 : m.lite ? Math.max(dt > 0 ? 1 : 0, Math.round(dt * 60)) : Math.round(dt / H);
    h = m.lite ? (n ? dt / n : H) : H;
    const turnLean = clamp((vF * yawRate) / 9.8, -0.45, 0.45);
    const tilt = Array.isArray(I.tilt) ? I.tilt : [0, 0];
    const climb = clamp(vY, -8, 8);
    const sp = clamp(ground, 0, 12);
    for (let i = 0; i < n; i++) {
      sstep(S.lean, clamp(vF * 0.06, -0.12, 0.3) * (1 - ws.swim) + m.run * 0.16, clamp(-aF * 1.2, -30, 30));
      sstep(S.side, turnLean * (1 - ws.swim), clamp(aR * 0.9, -25, 25));
      sstep(S.headX, 0, clamp(aF * 2.2 - aY * 0.6, -40, 40));
      sstep(S.headZ, 0, clamp(aR * 2.2, -40, 40));
      sstep(S.headY, clamp(ang(yawT - m.yaw) * 0.85, -1.1, 1.1), 0);
      sstep(S.squash, 0, 0);
      if (m.lite) continue;
      sstep(S.armL, 0, clamp(aF * 2.5, -40, 40)); sstep(S.armR, 0, clamp(aF * 2.5, -40, 40)); sstep(S.armZ, 0, clamp(-aR * 2.5, -40, 40));
      // the pieces that hang: forward acceleration swings them back, a turn swings them out, the step bounces them
      const bF = -aF * 3 + S.headX.v * -2, bR = aR * 3 + S.headZ.v * 2;
      sstep(S.hairX, 0, clamp(bF * 0.5 + aY * 0.6, -60, 60)); sstep(S.hairZ, 0, clamp(bR * 0.5, -60, 60));
      sstep(S.bunX, 0, clamp(bF * 1.2 + aY * 2.5, -80, 80)); sstep(S.bunZ, 0, clamp(bR * 1.2, -80, 80));
      sstep(S.tailX, -clamp(sp * 0.06, 0, 0.9) + clamp(climb * 0.05, -0.5, 0.5), clamp(bF + aY * 0.8, -80, 80)); sstep(S.tailZ, 0, clamp(bR, -80, 80));
      sstep(S.hatX, 0, clamp(-aY * 3 + bF * 0.4, -80, 80)); sstep(S.hatZ, 0, clamp(bR * 0.4, -60, 60));
      sstep(S.packX, 0, clamp(bF * 0.8 - aY * 0.6, -60, 60)); sstep(S.packZ, 0, clamp(bR * 0.8, -60, 60));
      sstep(S.scarfX, 0, clamp(bF * 0.4, -40, 40)); sstep(S.scarfZ, 0, clamp(bR * 0.4, -40, 40));
      sstep(S.endX, -clamp(sp * 0.12, 0, 1.3) + clamp(climb * 0.08, -0.6, 0.8), clamp(bF * 1.2 + aY * 1.5, -90, 90)); sstep(S.endZ, 0, clamp(bR * 1.2, -90, 90));
      sstep(S.deckX, -tilt[1] * 0.85, 0); sstep(S.deckZ, -tilt[0] * 0.85, 0);
      sstep(S.legX, 0, clamp(-aF * 2 + S.swingX.v * -3, -60, 60)); sstep(S.legZ, 0, clamp(aR * 2, -60, 60));
      sstep(S.swingX, 0, clamp(-aF * 1.6, -30, 30)); sstep(S.swingZ, 0, clamp(aR * 1.6, -30, 30));
      sstep(S.bank, clamp(I.bank ?? 0, -1.2, 1.2), 0); sstep(S.nose, clamp(I.nose ?? 0, -0.8, 0.9), 0);
      sstep(S.tumble, 0, 0); sstep(S.fall, 0, 0);
    }
    // ---- landing and leaving the ground: a squash by how hard one came down ------------------------------------------
    const airNow = !!I.air && !flying;
    if (m.air.was && !airNow) { const hit = clamp(-m.air.vy, 0, 10); S.squash.v += hit * 0.55 + 0.4; m.blinkT = t; }
    if (!m.air.was && airNow) S.squash.v -= 1.2;
    m.air.vy = airNow ? vY : m.air.vy * 0.5; m.air.was = airNow;

    // ---- the walk: the phase runs with the ground covered; the walk, the run, a strafe and a back-step ---------------
    // A stride with weight: the heel strikes and the foot rolls, the toe pushes off; the hips rise over the standing leg
    // and drop at the contact; the pelvis rolls with the swing leg and the chest counter-turns against it; the arms
    // swing with a bent elbow; the run adds a flight phase, a bigger knee and a lean.
    const stepLen = (0.4 + 0.52 * m.run) * (m.stride ?? k);
    if (moving) m.phase += Math.max(dt * 4.5, (Math.PI * speed * dt) / stepLen);
    else m.phase += (Math.round(m.phase / Math.PI) * Math.PI - m.phase) * exp(dt, 6);
    const ph = m.phase, sn = Math.sin(ph), cs = Math.cos(ph), mv = m.move, run = m.run;
    const fwd = 1 - m.strafe, side = m.strafe * Math.sign(Math.sin(dirA) || 1), bk = m.back ? -1 : 1;
    const legA = (0.5 + 0.46 * run) * mv, kneeA = (0.6 + 1.05 * run) * mv;
    const swL = Math.max(0, cs) * mv, swR = Math.max(0, -cs) * mv;         // 1 while that leg is off the ground
    J[JK.lhx] = sn * legA * fwd * (m.back > 0.5 ? -0.8 : 1); J[JK.rhx] = -sn * legA * fwd * (m.back > 0.5 ? -0.8 : 1);
    J[JK.lhz] = 0.04 + Math.max(0, sn * side) * 0.45 * mv * m.strafe; J[JK.rhz] = 0.04 + Math.max(0, -sn * side) * 0.45 * mv * m.strafe;
    // the knee bends through the swing and gives a little at the contact, so the step has weight
    J[JK.lkn] = 0.06 + (0.55 + 0.45 * swL) * kneeA + 0.22 * Math.max(0, sn) * mv * (1 - run);
    J[JK.rkn] = 0.06 + (0.55 + 0.45 * swR) * kneeA + 0.22 * Math.max(0, -sn) * mv * (1 - run);
    // the foot rolls: the toe up on the way in (the heel leads), flat, then the toe pushing off behind
    J[JK.lfx] = (0.22 * Math.max(0, sn) - 0.5 * Math.max(0, -sn) - 0.14 * swL) * mv * fwd;
    J[JK.rfx] = (0.22 * Math.max(0, -sn) - 0.5 * Math.max(0, sn) - 0.14 * swR) * mv * fwd;
    // the run leaves the ground between the contacts: the body rides up as the legs come together
    J[JK.hipY] = ((0.05 + 0.07 * run) * Math.abs(sn) - (0.035 + 0.06 * run)) * mv - 0.015 * mv
      + run * (0.05 - 0.055 * Math.abs(sn)) * mv;
    J[JK.hipYaw] = 0.2 * sn * mv * fwd; J[JK.chestY] = -0.26 * sn * mv * fwd;
    J[JK.hipZ] = 0.1 * cs * mv * (1 - 0.6 * run) - 0.02 * mv;
    const armA = (0.45 + 0.5 * run) * mv * (0.4 + 0.6 * fwd);
    const bob = Math.cos(2 * ph);
    J[JK.lsx] = -sn * armA * bk + 0.05 + 0.07 * bob * mv; J[JK.rsx] = sn * armA * bk + 0.05 + 0.07 * bob * mv;
    J[JK.lsz] = 0.13 + 0.1 * run; J[JK.rsz] = 0.13 + 0.1 * run;
    J[JK.lel] = 0.3 + 1.0 * run * mv + 0.4 * Math.max(0, -sn) * mv; J[JK.rel] = 0.3 + 1.0 * run * mv + 0.4 * Math.max(0, sn) * mv;
    J[JK.headX] = 0.05 * bob * mv; J[JK.headY] = 0.06 * sn * mv;
    // a run's footfalls bounce the hanging pieces
    if (!m.lite && mv > 0.3 && Math.floor(ph / Math.PI) !== Math.floor((ph - 0.001 - (Math.PI * speed * dt) / stepLen) / Math.PI)) { S.squash.v += 0.5 * run + 0.15; S.bunX.v += 1.2; S.hatX.v -= 0.8; S.packX.v += 0.8 * (0.3 + run); }
    // turning on the spot: little steps while the body comes round
    const turning = !moving && Math.abs(yawRate) > 0.9 && ws.swim + ws.row + ws.sit + ws.wheel < 0.3 && !flying;
    m.turnPh += turning ? Math.abs(yawRate) * dt * 2.2 : 0;
    m.w.turn = (m.w.turn ?? 0) + ((turning ? 1 : 0) - (m.w.turn ?? 0)) * exp(dt, 8);
    if (m.w.turn > 0.01) {
      w = m.w.turn; const s2 = Math.sin(m.turnPh * 2);
      add('lhz', Math.max(0, s2) * 0.26); add('rhz', Math.max(0, -s2) * 0.26);
      add('lkn', Math.max(0, s2) * 0.55); add('rkn', Math.max(0, -s2) * 0.55);
      add('lhx', Math.max(0, s2) * 0.3); add('rhx', Math.max(0, -s2) * 0.3);
      add('hipY', -0.03); add('hipYaw', clamp(-yawRate * 0.14, -0.45, 0.45));
      add('chestY', clamp(-yawRate * 0.2, -0.6, 0.6));
      add('lsz', 0.16 + Math.max(0, s2) * 0.12); add('rsz', 0.16 + Math.max(0, -s2) * 0.12);
    }
    // idle: breathing, a slow shift of weight, a look about
    const idle = (1 - mv) * (1 - ws.swim) * (1 - ws.fly);
    const u = t + m.seed;
    J[JK.chestX] += 0.025 * Math.sin(u * 1.7) * idle; J[JK.lsz] += 0.03 * Math.sin(u * 1.7) * idle; J[JK.rsz] += 0.03 * Math.sin(u * 1.7) * idle;
    J[JK.hipZ] += 0.04 * Math.sin(u * 0.37) * idle; J[JK.chestZ] -= 0.05 * Math.sin(u * 0.37) * idle;
    J[JK.lkn] += Math.max(0, Math.sin(u * 0.37)) * 0.12 * idle; J[JK.rkn] += Math.max(0, -Math.sin(u * 0.37)) * 0.12 * idle;
    J[JK.headY] += 0.25 * Math.sin(u * 0.23) * Math.sin(u * 0.11) * idle * (I.look ? 0.2 : 1);

    // ---- the actions over the walk, each by its weight -------------------------------------------------------------
    // in the air: knees up as one rises, legs reaching down and arms up as one falls
    if (ws.air > 0.01) {
      w = ws.air; const up = clamp(vY / 3, -1, 1);
      if (up > 0) { set('lhx', 0.7); set('lkn', 1.3); set('rhx', 0.25); set('rkn', 0.7); set('lsz', 0.9); set('rsz', 0.9); set('lsx', 0.5); set('rsx', -0.2); set('lel', 0.6); set('rel', 0.6); }
      else { set('lhx', 0.35); set('lkn', 0.35); set('rhx', 0.1); set('rkn', 0.2); set('lsz', 1.4 + 0.2 * Math.sin(t * 13)); set('rsz', 1.4 - 0.2 * Math.sin(t * 13)); set('lsx', 0.3); set('rsx', 0.3); set('lel', 0.3); set('rel', 0.3); }
      set('chestX', -0.1 * up);
    }
    // a ladder: facing it, hands and feet in turn, by how far one has climbed
    if (ws.ladder > 0.01) {
      w = ws.ladder; m.ladPh = (m.ladPh ?? 0) + (vY * dt * Math.PI) / 0.3;
      const c = Math.sin(m.ladPh);
      set('lsx', 2.5 + 0.35 * c); set('rsx', 2.5 - 0.35 * c); set('lel', 0.9 - 0.4 * c); set('rel', 0.9 + 0.4 * c); set('lsz', 0.15); set('rsz', 0.15);
      set('lhx', 0.8 + 0.5 * Math.max(0, -c)); set('rhx', 0.8 + 0.5 * Math.max(0, c)); set('lkn', 1.1 + 0.6 * Math.max(0, -c)); set('rkn', 1.1 + 0.6 * Math.max(0, c));
      set('hipY', -0.08); set('chestX', -0.1); set('headX', 0.35); set('rootZ', 0.18 * k); set('lfx', 0.3); set('rfx', 0.3);
    }
    // swimming: treading water upright (a slow kick, hands sculling), a breast stroke when moving, head up
    if (ws.swim > 0.01) {
      w = ws.swim; const mvS = ws.stroke, tr = 1 - mvS;
      m.swPh = (m.swPh ?? 0) + dt * (mvS * (TAU / 1.35) + tr * 2.4);
      const sp2 = m.swPh, c = (sp2 / TAU) % 1, sg = (a, b) => ease((c - a) / (b - a));
      const pull = sg(0, 0.35), tuck = sg(0.35, 0.55), reach = sg(0.55, 0.9);
      const bend = sg(0.4, 0.6) * (1 - sg(0.62, 0.8)), spread = sg(0.6, 0.72) * (1 - sg(0.75, 0.95));
      const T_ = { y: 0.3 + 0.04 * Math.sin(sp2 * 2), lay: 0, sx: 0.5, sz: 0.85 + 0.3 * Math.sin(sp2 * 2), el: 0.6, lh: 0.35 + 0.35 * Math.sin(sp2), rh: 0.35 - 0.35 * Math.sin(sp2), lk: 0.9 + 0.3 * Math.cos(sp2), rk: 0.9 - 0.3 * Math.cos(sp2), hz: 0.1 };
      const shx = 2.6 + (1.5 - 2.6) * pull + (1.0 - 1.5) * tuck + (2.6 - 1.0) * reach;
      const shz = 0.2 + (1.0 - 0.2) * pull + (0.3 - 1.0) * tuck + (0.2 - 0.3) * reach;
      const St = { y: 0.52 + 0.05 * pull * (1 - tuck), lay: -1.25 + 0.15 * pull * (1 - reach), sx: shx, sz: shz, el: Math.max(0.05, 0.1 + 1.2 * pull + 0.6 * tuck - 1.9 * reach), lh: -0.1 + 0.9 * bend, rh: -0.1 + 0.9 * bend, lk: 1.6 * bend, rk: 1.6 * bend, hz: 0.1 + 0.5 * spread };
      const P = (key) => T_[key] * tr + St[key] * mvS;
      set('rootY', P('y') * k); set('hipX', P('lay')); set('hipY', 0); set('hipYaw', 0); set('chestY', 0.08 * Math.sin(sp2) * tr); set('chestX', 0);
      set('headX', -P('lay') * 0.9 + 0.1);
      set('lsx', P('sx')); set('rsx', P('sx')); set('lsz', P('sz')); set('rsz', P('sz')); set('lel', P('el')); set('rel', P('el'));
      set('lhx', P('lh')); set('rhx', P('rh')); set('lkn', P('lk')); set('rkn', P('rk')); set('lhz', P('hz')); set('rhz', P('hz')); set('lfx', 0.5); set('rfx', 0.5);
      m.effort = Math.max(m.effort, 0.35 * w);
    }
    // sat (a bench; `pos` the seat's foot point) and rowing (a thwart, a long pull and a lean back)
    if (ws.sit > 0.01) {
      w = ws.sit;
      set('hipY', -0.09); set('rootY', -0.0); set('lhx', 1.5); set('rhx', 1.5); set('lkn', 1.45); set('rkn', 1.45); set('lfx', 0.1); set('rfx', 0.1);
      set('lsx', 0.5); set('rsx', 0.5); set('lel', 0.7); set('rel', 0.7); set('lsz', 0.15); set('rsz', 0.15); set('chestX', 0.04 + 0.02 * Math.sin(u));
      set('hipYaw', 0); set('chestY', 0); set('rootY', -0.1 * k);
    }
    if (ws.row > 0.01) {
      w = ws.row; const rp = (t * 2.3) % TAU, s2 = Math.sin(rp);
      set('rootY', -0.19 * k); set('hipY', 0); set('lhx', 1.15); set('rhx', 1.15); set('lkn', 1.3); set('rkn', 1.3); set('lhz', 0.12); set('rhz', 0.12);
      set('chestX', 0.32 * s2 - 0.05); set('headX', -0.2 * s2);
      set('lsx', 1.25 + 0.4 * s2); set('rsx', 1.25 + 0.4 * s2); set('lsz', 0.35); set('rsz', 0.35); set('lel', 0.9 - 0.7 * s2); set('rel', 0.9 - 0.7 * s2);
      set('hipYaw', 0); set('chestY', 0);
      m.effort = Math.max(m.effort, (0.3 + 0.3 * Math.max(0, -s2)) * w);
    }
    // at the wheel: both hands on the spokes, turning them with the rudder, a little give with the ship
    if (ws.wheel > 0.01) {
      w = ws.wheel; const rd = clamp(I.rudder ?? 0, -1, 1);
      set('lsx', 1.15 + 0.35 * rd); set('rsx', 1.15 - 0.35 * rd); set('lsz', 0.05); set('rsz', 0.05); set('lel', 0.75); set('rel', 0.75);
      set('lsy', 0.25); set('rsy', 0.25); set('lwx', -0.4); set('rwx', -0.4);
      set('chestZ', 0.08 * rd); set('chestY', 0); set('hipYaw', 0); set('headY', 0.15 * rd); set('lhz', 0.12); set('rhz', 0.12);
    }
    // carrying a load in both arms in front
    if (ws.carry > 0.01) {
      w = ws.carry;
      set('lsx', 1.0); set('rsx', 1.0); set('lel', 1.0); set('rel', 1.0); set('lsz', 0.32); set('rsz', 0.32); set('lsy', 0.3); set('rsy', 0.3); add('chestX', 0.12);
      m.effort = Math.max(m.effort, 0.45 * w);
    }
    // a thing in the left hand (a print, the chart), the camera at the face
    if (ws.holding > 0.01) { w = ws.holding; set('lsx', 0.75); set('lel', 1.0); set('lsz', 0.1); }
    if (ws.camera > 0.01) { w = ws.camera; set('rsx', 1.3 + (I.pitch ?? 0) * 0.6); set('rel', 1.9); set('rsz', -0.35); set('lsx', 1.0); set('lel', 1.6); set('lsz', -0.2); }
    // what is in the right hand: carried as it should be (a blade up, a lantern hanging, a map open before the eyes)
    const hold = I.working && I.tool ? null : I.hold;
    if (ws.hold > 0.01 && hold) {
      w = ws.hold;
      if (hold === 'lantern') { set('rsx', 0.55); set('rel', 0.55); set('rsz', 0.1); }
      else if (hold === 'map') { set('rsx', 0.9); set('rel', 1.25); set('rsz', -0.2); set('lsx', 0.9); set('lel', 1.25); set('lsz', -0.2); set('headX', -0.35); }
      else if (hold === 'harpoon') { set('rsx', 0.45); set('rel', 1.2); set('rsz', 0.1); }
      else if (hold === 'cutlass') { set('rsx', 0.35); set('rel', 0.75); set('rsz', 0.12); }
      else { set('rsx', 0.25); set('rel', 0.5); }
    }
    // the work of a tool: a chop (axe, pick), a dig (shovel), the cast and the wait (rod), a hammer, bare hands
    if (ws.work > 0.01) {
      w = ws.work; m.workT = I.working ? (m.workT ?? 0) + dt : 0; const wu = m.workT;
      const tool = I.tool;
      if (tool === 'axe' || tool === 'pick') {
        // two hands on the haft: up over the shoulder (slow), down hard (fast), a beat of rest
        const c = (wu % 1.0) / 1.0, up = c < 0.5 ? ease(c / 0.5) : c < 0.62 ? 1 - ease((c - 0.5) / 0.12) : 0;
        set('rsx', 0.6 + 2.2 * up); set('lsx', 0.5 + 2.1 * up); set('rel', 0.5 + 0.4 * up); set('lel', 0.6 + 0.4 * up); set('rsz', -0.15); set('lsz', -0.35);
        set('chestX', -0.35 + 0.5 * up); set('hipY', -0.06); set('chestY', 0.25); set('lhx', 0.3); set('rhx', -0.15); set('lkn', 0.3); set('rkn', 0.2);
        set('propX', 0.4);
        if (c > 0.62 && c < 0.66) S.squash.v += 0.4;
        m.effort = Math.max(m.effort, (0.4 + 0.6 * (c > 0.45 && c < 0.7 ? 1 : 0)) * w);
      } else if (tool === 'shovel') {
        const c = (wu % 1.3) / 1.3, push = Math.sin(c * TAU);
        set('rsx', 0.9 + 0.35 * push); set('lsx', 1.2 + 0.3 * push); set('rel', 0.6); set('lel', 0.9); set('lsz', -0.25);
        set('chestX', -0.35 - 0.15 * push); set('hipY', -0.08 * (0.5 + 0.5 * push)); set('propX', -0.6 + 0.35 * push); set('lhx', 0.35); set('lkn', 0.4);
        m.effort = Math.max(m.effort, 0.55 * w);
      } else if (tool === 'rod') {
        const cast = Math.min(1, wu / 0.9), back = cast < 0.4 ? cast / 0.4 : 1 - (cast - 0.4) / 0.6;
        set('rsx', 1.0 + 1.4 * back + 0.04 * Math.sin(wu * 2.3)); set('rel', 0.4); set('propX', -0.6 + 0.6 * back); set('lsx', 0.8); set('lel', 0.9);
      } else if (tool === 'hammer') {
        const c = (wu % 0.8) / 0.8, up = c < 0.55 ? ease(c / 0.55) : Math.max(0, 1 - (c - 0.55) / 0.1);
        set('rsx', 0.5 + 1.7 * up); set('rel', 0.5 + 0.7 * up); set('lsx', 0.8); set('lel', 0.9); set('chestX', -0.25); set('hipY', -0.05);
        m.effort = Math.max(m.effort, 0.5 * w);
      } else {
        const c = (wu % 1.1) / 1.1, pull = Math.sin(c * TAU);
        set('chestX', -0.6 - 0.1 * pull); set('hipX', -0.25); set('hipY', -0.12); set('lkn', 0.5); set('rkn', 0.5); set('lhx', 0.45); set('rhx', 0.45);
        set('rsx', 1.1 - 0.3 * pull); set('lsx', 1.0 + 0.3 * pull); set('rel', 0.3); set('lel', 0.3);
        m.effort = Math.max(m.effort, 0.45 * w);
      }
    }
    // a guard
    if (ws.block > 0.01) {
      w = ws.block;
      set('rsx', 1.5); set('rsz', -0.25); set('rel', 1.3); set('rsy', 0.4); set('lsx', 1.2); set('lel', 1.6); set('lsz', -0.1); set('hipY', -0.08); set('lkn', 0.35); set('rkn', 0.35);
      set('lhx', 0.25); set('rhx', -0.15); set('chestX', -0.15); set('propX', 1.0);
      m.effort = Math.max(m.effort, 0.5 * w);
    }
    // ---- a strike: anticipation, the blow, follow-through --------------------------------------------------------------
    if (I.strike !== m.strike.was) { if (I.strike) { m.strike.kind = I.strike; m.strike.t = t; m.propGone = false; } m.strike.was = I.strike; }
    {
      const st = (t - m.strike.t) / 0.7;
      if (m.strike.kind && st >= 0 && st < 1) {
        w = Math.min(1, st * 8, (1 - st) * 4);
        if (m.strike.kind === 'throw') {
          const wind = seg(st, 0, 0.42), go = seg(st, 0.42, 0.55), back = seg(st, 0.62, 1);
          const sx = 0.5 + 2.4 * wind - 1.6 * go - 0.3 * back, el = 0.4 + 1.2 * wind - 1.3 * go;
          set('rsx', sx); set('rel', Math.max(0.1, el)); set('rsz', 0.2 + 0.3 * wind - 0.4 * go);
          set('chestY', 0.6 * wind - 1.0 * go + 0.4 * back); set('chestX', 0.15 * wind - 0.45 * go + 0.3 * back);
          set('lsx', 0.3 + 1.2 * wind - 0.8 * go); set('lsz', 0.2 + 0.2 * go);
          set('lhx', 0.5 * wind + 0.2 * go); set('rhx', -0.2 * wind + 0.3 * go); set('lkn', 0.3 * wind); set('hipY', -0.04 * wind - 0.04 * go);
          set('propX', 2.0 * wind * (1 - go));
          if (st > 0.5) m.propGone = true;
          if (st > 0.48 && st < 0.52) S.squash.v += 0.4;
        } else {
          const wind = seg(st, 0, 0.36), go = seg(st, 0.36, 0.5), back = seg(st, 0.6, 1);
          set('rsx', 0.4 + 2.0 * wind - 1.9 * go + 0.4 * back); set('rsz', 0.15 + 0.7 * wind - 1.1 * go + 0.4 * back); set('rel', 0.4 + 0.9 * wind - 0.9 * go);
          set('rsy', 0.5 * wind - 0.6 * go);
          set('chestY', 0.55 * wind - 0.85 * go + 0.3 * back); set('chestX', 0.12 * wind - 0.4 * go + 0.25 * back); set('hipYaw', 0.2 * wind - 0.3 * go);
          set('lsx', 0.5 * wind + 0.2); set('lsz', 0.5 * go + 0.2); set('lel', 0.8);
          set('lhx', 0.45 * go); set('lkn', 0.25 * go); set('rhx', -0.25 * go); set('hipY', -0.06 * go); set('propX', 0.9 * wind - 0.2 * go);
          if (st > 0.42 && st < 0.47) S.squash.v += 0.3;
        }
        m.effort = Math.max(m.effort, 0.9 * w);
      }
    }
    // a flinch: away from the blow, eyes shut, then back
    if (I.hurt !== undefined && I.hurt !== m.hurt.was) {
      // a counter that changes, or false → true
      if ((typeof I.hurt === 'number' && typeof m.hurt.was === 'number') || (I.hurt === true && !m.hurt.was)) hurtNow(I.hurtDir ?? null);
      m.hurt.was = I.hurt;
    }
    {
      const ht = (t - m.hurt.t) / 0.5;
      if (ht >= 0 && ht < 1) {
        w = Math.min(1, ht * 12, (1 - ht) * 2.5);
        const away = Math.sin(m.hurt.dir);
        set('chestX', 0.3); add('chestZ', 0.3 * away); set('headX', 0.3); set('lsx', 1.2); set('lel', 1.7); set('rsx', 0.9); set('rel', 1.5); set('lsz', -0.1); set('rsz', -0.1);
        set('hipY', -0.06); set('lkn', 0.3); set('rkn', 0.3);
        m.blinkT = Math.max(m.blinkT, t - 0.02);
      }
    }
    // the wave: an arm up, the hand to and fro
    {
      if (I.waveAt !== undefined && I.waveAt !== m.waveSeen) { m.waveSeen = I.waveAt; m.wave = t; }
      const wt = (t - m.wave) / 1.8;
      if (wt >= 0 && wt < 1) {
        w = Math.min(1, wt * 5, (1 - wt) * 5);
        set('rsx', 0.2); set('rsz', 2.5 + Math.sin(wt * 22) * 0.3); set('rel', 0.5 + 0.25 * Math.sin(wt * 22)); set('chestZ', 0.1); set('headZ', -0.1);
        set('lsz', 0.2);
      }
    }
    // helping the other up: kneel, reach down, pull
    if (ws.help > 0.01) {
      w = ws.help; const pull = 0.5 + 0.5 * Math.sin(t * 2.2);
      set('hipY', -0.3); set('lhx', 0.2); set('lkn', 1.9); set('lfx', -0.6); set('rhx', 1.4); set('rkn', 1.6);
      set('chestX', -0.55 + 0.25 * pull); set('lsx', 1.0 - 0.3 * pull); set('rsx', 1.0 - 0.3 * pull); set('lel', 0.2 + 0.5 * pull); set('rel', 0.2 + 0.5 * pull); set('lsz', -0.15); set('rsz', -0.15);
      set('headX', -0.3);
      m.effort = Math.max(m.effort, 0.6 * w);
    }
    // ---- going down, lying, being helped, coming to --------------------------------------------------------------------
    const D = m.down;
    if (!!I.down !== D.on) { D.on = !!I.down; if (D.on) { D.t = t; } else D.up = t; }
    {
      const dt1 = t - D.t, ut = t - D.up;
      let lie = 0, pitch = 0;
      if (D.on) {
        // the fall: a stagger back, then the body tips over by gravity and bounces once on the ground
        const fall = clamp(dt1 / 0.65, 0, 1), g = fall * fall;
        lie = 1; pitch = g * (Math.PI / 2);
        if (fall >= 1 && !D.hit) { D.hit = true; S.fall.v -= 3.2; S.squash.v += 1.5; }
        if (fall < 1) D.hit = false;
        const helped = clamp(I.helped ?? 0, 0, 1);
        pitch -= helped * 0.95;
        w = Math.min(1, dt1 * 6);
        const air = 1 - fall;
        set('rootPitch', pitch + S.fall.x * 0.25); set('rootY', (0.4 * Math.sin(pitch) + 0.12 * air) * k); set('rootZ', 0.15 * Math.sin(pitch) * k);
        set('hipY', -0.04); set('lhx', 0.15 + 0.6 * air + helped * 0.9); set('rhx', 0.05 + 0.9 * air + helped * 0.9); set('lkn', 0.35 + 0.6 * air + helped * 1.0); set('rkn', 0.1 + 0.9 * air + helped * 0.9);
        set('lhz', 0.25); set('rhz', 0.15);
        set('lsx', 0.4 + 1.5 * air - helped * 0.2); set('rsx', 0.2 + 1.4 * air + helped * 0.6); set('lsz', 1.1 - 0.5 * air - helped * 0.6); set('rsz', 0.9 - 0.4 * air); set('lel', 0.4 + helped * 1.2); set('rel', 0.3);
        set('headY', 0.55 * (1 - helped) * fall); set('headX', 0.2 * air - 0.2 * helped); set('chestX', -0.25 * air - 0.1 * helped);
        set('hipYaw', 0); set('chestY', 0);
        m.effort = 0;
        if (helped > 0.05) m.effort = 0.6;
      } else if (ut >= 0 && ut < 1.6) {
        // coming to: roll up to sitting, push on a hand, stand, shake the head
        const u2 = ut / 1.6, sitUp = seg(u2, 0, 0.4), stand = seg(u2, 0.35, 0.8), shake = u2 > 0.75 ? Math.sin((u2 - 0.75) * 40) * (1 - u2) * 2 : 0;
        w = Math.min(1, (1 - u2) * 5);
        const p0 = Math.PI / 2 - sitUp * 1.2 - stand * (Math.PI / 2 - 1.2);
        set('rootPitch', p0); set('rootY', 0.4 * Math.sin(p0) * k * (1 - stand)); set('rootZ', 0.15 * Math.sin(p0) * k);
        set('lhx', 1.2 * (1 - stand)); set('rhx', 1.2 * (1 - stand)); set('lkn', 1.3 * (1 - stand) + 0.5 * stand * (1 - stand) * 4); set('rkn', 1.3 * (1 - stand));
        set('lsx', 0.4 * (1 - stand)); set('rsx', -0.3 * (1 - stand)); set('lsz', 0.3); set('rsz', 0.4 * (1 - stand)); set('hipY', -0.15 * (1 - stand));
        set('headY', shake * 0.5); set('chestX', -0.35 * (1 - stand));
        m.effort = Math.max(m.effort, 0.5 * (1 - stand));
      }
    }

    // ---- the pack's flight ----------------------------------------------------------------------------------------------
    const out = { J, root: null, flight: null };
    let bodyPitch = 0, bodyRoll = 0;
    const st = fl.state, ft = fl.t;
    const fold = t - fl.ended;
    if (ws.fly > 0.01 || st) {
      w = flying ? Math.min(1, ws.fly * 1.6) : ws.fly;
      const kick = Math.max(0, Math.sin(t * 2.6 + m.seed)) ** 6;
      if (st === 'inflate') {
        const reach = seg(ft, 0, 0.25), yank = seg(ft, 0.25, 0.4), jolt = seg(ft, 0.45, 0.65);
        set('rsx', 1.1 * reach * (1 - yank) + 0.3 * yank); set('rsz', -0.55 * reach * (1 - yank) + 1.3 * yank); set('rel', 1.6 * reach * (1 - yank) + 0.3 * yank); set('rsy', 0.4 * reach * (1 - yank));
        set('lsz', 0.3 + 1.1 * jolt); set('lsx', 0.4 * (1 - jolt)); set('lel', 0.3);
        set('lhx', -0.15 * jolt + 0.3 * kick); set('rhx', 0.1 * jolt); set('lkn', 0.25 + 0.6 * kick); set('rkn', 0.35);
        set('headX', -0.25 * reach * (1 - yank) + 0.35 * yank); set('chestX', -0.15 * reach + 0.2 * yank);
        if (ft >= 0.45 && !fl.jolted) { fl.jolted = true; S.squash.v -= 2.4; S.headX.v -= 3; S.bunX.v -= 4; S.hatX.v += 3; S.legX.v += 2; m.blinkT = t; }
        if (fl.from === 'water') set('rootY', 0.3 * (1 - jolt) * k);
        m.effort = Math.max(m.effort, 0.7 * w);
      } else fl.jolted = false;
      if (st === 'balloon' || (st === 'inflate' && ft > 0.5)) {
        const k2 = st === 'balloon' ? 1 : seg(ft, 0.5, 1.0);
        w = k2 * Math.min(1, ws.fly * 1.6);
        // hanging by the straps: hands at the straps, legs dangling and a kick now and then
        set('lsx', 0.35); set('rsx', 0.35); set('lel', 2.3); set('rel', 2.3); set('lsz', 0.35); set('rsz', 0.35); set('lsy', -0.4); set('rsy', -0.4);
        set('lhx', 0.15 + S.legX.x * 0.8 + 0.5 * kick); set('rhx', 0.1 + S.legX.x * 0.8 - 0.2 * kick); set('lkn', 0.25 + 0.9 * kick); set('rkn', 0.3 + 0.2 * kick);
        set('lhz', 0.1 + S.legZ.x * 0.5); set('rhz', 0.1 - S.legZ.x * 0.5); set('lfx', 0.35); set('rfx', 0.35); set('hipY', 0); set('hipYaw', 0);
        set('headX', 0.25 + 0.1 * Math.sin(t * 0.7)); set('headY', 0.4 * Math.sin(t * 0.31 + m.seed));
        bodyPitch = S.swingX.x * w; bodyRoll = S.swingZ.x * w;
      }
      if (st === 'unfold') {
        // the moment of weightlessness, then the body swings up into the prone line as the wing bites
        const flo = seg(ft, 0.1, 0.45) * (1 - seg(ft, 0.55, 0.8)), prone = seg(ft, 0.45, 1.1);
        set('lsz', 0.4 + 0.9 * flo); set('rsz', 0.4 + 0.9 * flo); set('lsx', 0.3 + 1.9 * prone); set('rsx', 0.3 + 1.9 * prone); set('lel', 1.0 * flo + 0.3 * prone); set('rel', 1.0 * flo + 0.3 * prone);
        set('lhx', 0.35 * flo - 0.15 * prone); set('rhx', 0.2 * flo - 0.15 * prone); set('lkn', 0.6 * flo + 0.2 * prone); set('rkn', 0.4 * flo + 0.2 * prone);
        set('headX', 0.2 + 0.95 * prone); set('hipY', 0); set('hipYaw', 0);
        bodyPitch = -prone * (Math.PI / 2) * w + S.swingX.x * (1 - prone);
        if (ft > 0.95 && !fl.bit) { fl.bit = true; S.swingX.v -= 1.6; S.legX.v -= 3; S.squash.v += 0.8; }
        if (ft < 0.3) fl.bit = false;
        m.effort = Math.max(m.effort, 0.3 * w);
      }
      if (st === 'glide') {
        // prone in the harness, hands on the bar, the weight shifted into the bank, legs trailing and swaying
        const bk = S.bank.x, thr = clamp(I.throttle ?? 0, 0, 1);
        set('lsx', 2.25 + 0.25 * bk); set('rsx', 2.25 - 0.25 * bk); set('lsz', 0.25); set('rsz', 0.25); set('lel', 0.35); set('rel', 0.35);
        set('lhx', -0.1 + S.legX.x * 0.6 + 0.05 * Math.sin(t * 1.7)); set('rhx', -0.1 + S.legX.x * 0.6 - 0.05 * Math.sin(t * 1.7)); set('lkn', 0.2 + 0.1 * Math.sin(t * 2.1)); set('rkn', 0.25 - 0.1 * Math.sin(t * 2.1));
        set('lhz', 0.12 + S.legZ.x * 0.5); set('rhz', 0.12 - S.legZ.x * 0.5); set('lfx', 0.6); set('rfx', 0.6);
        set('headX', 1.15 - S.nose.x * 0.5); set('headY', 0.35 * bk + 0.15 * Math.sin(t * 0.4 + m.seed)); set('hipY', 0); set('hipYaw', 0); set('chestY', 0); set('hipZ', -0.3 * bk); set('chestZ', 0.15 * bk);
        bodyPitch = -(Math.PI / 2) + S.swingX.x * 0.4; bodyRoll = bk * 0.55 + S.swingZ.x * 0.5;
        m.effort = Math.max(m.effort, (0.15 + 0.2 * Math.abs(bk) + 0.15 * thr) * w);
      }
      if (st === 'landing') {
        const flare = seg(ft, 0, FLIGHT_TIMES.flare), lt = ft - FLIGHT_TIMES.flare;
        bodyPitch = -(Math.PI / 2) * (1 - flare) + S.swingX.x * 0.3;
        set('lsx', 2.25 - 0.8 * flare); set('rsx', 2.25 - 0.8 * flare); set('lel', 0.35 + 0.2 * flare); set('rel', 0.35 + 0.2 * flare); set('lsz', 0.25 + 0.3 * flare); set('rsz', 0.25 + 0.3 * flare);
        set('lhx', 0.9 * flare); set('rhx', 0.7 * flare); set('lkn', 0.3); set('rkn', 0.3); set('headX', 1.15 * (1 - flare)); set('hipY', 0);
        if (lt > 0) {
          if (fl.hard) {
            // a tumble: over once, knees tucked, then sat a moment
            const tu = clamp(lt / 0.8, 0, 1);
            bodyPitch = -tu * TAU * 0.92 - ease(clamp((lt - 0.8) / 0.4, 0, 1)) * 0.08 * TAU;
            set('lhx', 1.4 * Math.sin(tu * Math.PI)); set('rhx', 1.4 * Math.sin(tu * Math.PI)); set('lkn', 1.8 * Math.sin(tu * Math.PI)); set('rkn', 1.8 * Math.sin(tu * Math.PI));
            set('lsx', 1.0); set('rsx', 1.0); set('lel', 1.6); set('rel', 1.6);
            m.blinkT = Math.max(m.blinkT, t - 0.03);
          } else if (fl.land === 'water') {
            const sink = seg(lt, 0, 0.5);
            set('lsz', 0.55 + 0.4 * sink); set('rsz', 0.55 + 0.4 * sink); set('lsx', 1.4 - sink); set('rsx', 1.4 - sink); set('lhx', 0.6 * (1 - sink) + 0.3); set('lkn', 0.8 * sink); set('rkn', 0.8 * sink);
          } else {
            // a few running steps that slow to a stop
            const rp = lt * 9 * Math.max(0.2, 1 - lt / 1.2), r = Math.sin(rp) * Math.max(0, 1 - lt / 1.2);
            set('lhx', 0.7 * r + 0.2); set('rhx', -0.7 * r + 0.2); set('lkn', 0.6 + 0.6 * Math.max(0, Math.cos(rp))); set('rkn', 0.6 + 0.6 * Math.max(0, -Math.cos(rp)));
            set('lsx', 1.2 * (1 - seg(lt, 0, 1))); set('rsx', 1.2 * (1 - seg(lt, 0, 1))); set('chestX', -0.2 * (1 - seg(lt, 0, 1)));
          }
        }
        m.effort = Math.max(m.effort, 0.5 * w);
      }
      if (!st) {
        // after the flight: the arms come down as the pack folds
        const f2 = clamp(fold / FLIGHT_TIMES.fold, 0, 1);
        w = 1 - f2;
        set('lsz', 0.5); set('rsz', 0.5);
      }
    }
    // the deck's roll: the feet on the deck, the body upright against it, a little late
    J[JK.hipX] += S.deckX.x; J[JK.hipZ] += S.deckZ.x;
    J[JK.rootPitch] += tilt[1] * (1 - ws.fly); J[JK.rootRoll] += tilt[0] * (1 - ws.fly);

    // ---- the springs on top of the pose ---------------------------------------------------------------------------------
    const grounded = (1 - ws.swim * 0.6) * (1 - ws.fly * 0.5);
    J[JK.chestX] -= S.lean.x * grounded; J[JK.hipX] -= S.lean.x * 0.35 * grounded;
    J[JK.chestZ] += S.side.x * 0.7 * grounded; J[JK.hipZ] += S.side.x * 0.4 * grounded;
    J[JK.headX] += S.headX.x * 0.35 + S.lean.x * 0.5 * grounded; J[JK.headZ] += S.headZ.x * 0.35 - S.side.x * 0.4;
    J[JK.headY] += clamp(S.headY.x, -1.1, 1.1) * (1 - ws.fly * 0.5);
    J[JK.squash] += clamp(S.squash.x * 0.09, -0.12, 0.16);
    if (!m.lite) {
      J[JK.lsx] += S.armL.x * 0.25; J[JK.rsx] += S.armR.x * 0.25; J[JK.lsz] += S.armZ.x * 0.15; J[JK.rsz] -= S.armZ.x * 0.15;
      J[JK.lsx] -= m.run * mv * 0.12 * (1 - ws.carry); J[JK.rsx] -= m.run * mv * 0.12 * (1 - ws.carry);
      J[JK.hairX] = clamp(S.hairX.x * 0.12, -0.15, 0.15); J[JK.hairZ] = clamp(S.hairZ.x * 0.12, -0.15, 0.15);
      J[JK.bunX] = clamp(S.bunX.x * 0.3, -0.5, 0.5); J[JK.bunZ] = clamp(S.bunZ.x * 0.3, -0.5, 0.5);
      J[JK.tailX] = clamp(S.tailX.x * 0.6, -1.3, 0.8); J[JK.tailZ] = clamp(S.tailZ.x * 0.5, -0.8, 0.8);
      J[JK.hatX] = clamp(S.hatX.x * 0.08, -0.2, 0.2); J[JK.hatZ] = clamp(S.hatZ.x * 0.08, -0.2, 0.2);
      J[JK.packX] = clamp(S.packX.x * 0.12, -0.3, 0.3); J[JK.packZ] = clamp(S.packZ.x * 0.12, -0.3, 0.3);
      J[JK.scarfX] = clamp(S.scarfX.x * 0.3, -0.5, 0.5); J[JK.scarfZ] = clamp(S.scarfZ.x * 0.3, -0.5, 0.5);
      const flut = ws.fly * Math.min(1, sp / 6);
      J[JK.endX] = clamp(S.endX.x * 0.8, -1.5, 1.0) - flut * 1.2 + flut * 0.15 * Math.sin(t * 17); J[JK.endZ] = clamp(S.endZ.x * 0.6, -1, 1) + flut * 0.25 * Math.sin(t * 13 + 1);
      J[JK.tailX] += -flut * 1.0 + flut * 0.12 * Math.sin(t * 15);
    }

    // ---- the face: blinks, where the eyes look, the mouth and brows with effort ------------------------------------------
    if (t >= m.blinkAt) { m.blinkT = t; m.blinkAt = t + 1.8 + ((Math.sin(m.seed * 7 + t * 3.1) + 1) * 1.6); if (Math.sin(t * 5.3 + m.seed) > 0.7) m.blinkAt = t + 0.25; }
    const bt = (t - m.blinkT) / 0.16;
    J[JK.blink] = bt >= 0 && bt < 1 ? Math.sin(bt * Math.PI) : 0;
    if (D.on && (t - D.t) > 0.5 && (I.helped ?? 0) < 0.4) J[JK.blink] = 1;
    if ((t - m.hurt.t) < 0.3 && (t - m.hurt.t) >= 0) J[JK.blink] = 1;
    // the eyes go to what one looks at (`look`, or the camera when given for the crowd), the head part of the way
    let lx = 0, ly = clamp((I.pitch ?? 0) * 0.8, -1, 1);
    if (I.lookLocal) { lx = I.lookLocal[0]; ly = I.lookLocal[1]; J[JK.headY] += lx * 0.45; J[JK.headX] += ly * 0.3; }
    m.eyeX += (clamp(lx, -1, 1) - m.eyeX) * exp(dt, 14); m.eyeY += (clamp(ly, -1, 1) - m.eyeY) * exp(dt, 14);
    J[JK.lookX] = m.eyeX + 0.15 * Math.sin(t * 0.9 + m.seed) * (I.lookLocal ? 0.2 : 1); J[JK.lookY] = m.eyeY;
    if (!I.lookLocal) J[JK.headX] += ly * 0.5 * (1 - ws.fly);
    const eff = clamp(Math.max(m.effort, I.effort ?? 0, run * mv * 0.35), 0, 1);
    m.effort = 0;
    m.eff = (m.eff ?? 0) + (eff - (m.eff ?? 0)) * exp(dt, 6);
    const e2 = m.eff, surprise = (t - m.hurt.t < 0.6 && t - m.hurt.t >= 0) || (st === 'inflate' && ft > 0.4 && ft < 1.2) || (ws.air > 0.5 && vY < -2) ? 1 : 0;
    m.sur = (m.sur ?? 0) + (surprise - (m.sur ?? 0)) * exp(dt, 10);
    J[JK.mouthOpen] = clamp(0.06 + 0.25 * e2 + 0.6 * m.sur + (D.on ? 0.15 : 0), 0, 1); J[JK.mouthWide] = clamp(0.4 + 0.6 * e2 - 0.3 * m.sur, 0, 1);
    J[JK.browIn] = e2 * (1 - m.sur); J[JK.browUp] = m.sur - 0.25 * e2;

    // ---- the prop: hidden after a throw until the hand is given a thing again --------------------------------------------
    out.propGone = m.propGone && m.strike.kind === 'throw' && (t - m.strike.t) < 1.2;
    // ---- where the body stands, or hangs -----------------------------------------------------------------------------------
    if (flying || (fl.ended > t - 0.001)) {
      out.root = { pos: m.p, yaw: m.yaw, pitch: bodyPitch, roll: bodyRoll, pivot: PACK_POINT };
    } else out.root = { pos: m.p, yaw: m.yaw, pitch: 0, roll: 0, pivot: null };
    out.flight = st || fold < FLIGHT_TIMES.fold ? { state: st, t: ft, from: fl.from, land: fl.land, hard: fl.hard, fold: st ? 0 : clamp(fold / FLIGHT_TIMES.fold, 0, 1), bank: S.bank.x, nose: S.nose.x, throttle: clamp(I.throttle ?? 0, 0, 1), speed: Number.isFinite(I.speed) ? I.speed : ground, vspeed: Number.isFinite(I.vspeed) ? I.vspeed : vY, acc: m.a, vel: m.v, yaw: m.yaw, swing: [S.swingX.x, S.swingZ.x] } : null;
    out.speed = ground; out.vel = m.v; out.acc = m.a;
    return out;
  }
  function hurtNow(dir) { m.hurt.t = m.lastT ?? 0; m.hurt.dir = dir ?? 0; const s = Math.sin((dir ?? 0) - m.yaw); S.lean.v -= 3; S.side.v += 3 * s; S.headX.v += 6; S.squash.v += 0.8; }

  return {
    m,
    step(dt, I, t) { m.lastT = t; return step(dt, I, t); },
    reset,
    hurt(dir) { hurtNow(dir); },
    /** Starts a strike now ('swing' | 'throw'). */
    strike(kind, t) { m.strike.kind = kind; m.strike.t = t; m.propGone = false; },
    /** Starts a wave now. */
    wave(t) { m.wave = t; },
    get J() { return J; },
  };
}
export { J_KEYS };
