// The pack's flight: a balloon that lifts a person from the water (or any open sky) and a small motor hang-glider.
// Pure and without three.js: a function of the state, what the pilot asks, the air and a time step. The game gives it
// the world (`env`) and draws what it answers.
//
//   let s = start([x, y, z], { heading, charge, gas });      // the balloon opens: mode 'inflate'
//   s = step(s, input, env, dt);                              // dt of a frame; it runs fixed sub-steps inside
//
//   input: { bank -1..1 (right +), pitch -1..1 (nose up +), throttle 0..1, steer [sx, sz] (world, balloon only),
//            heading (the yaw to unfold along), release (let go of the balloon), fold (fold the wing and drop) }
//   env:   { wind [wx, wz] m/s, rough 0..1 (rough air), time, ground(x, z, y) → { y, kind, vx?, vz? },
//            solid(x, y, z) → true inside a wall or a building, ceilingOpen? }
//   state: { mode, t, pos, vel, V, gam, psi, bank, alpha, throttle, charge, gas, stall, warn, land, ev }
//
// The yaw is the game's: 0 looks to -z, a positive yaw turns left; a heading `psi` points to (-sin psi, -cos psi).
// Modes: inflate → rise → unfold → wing → (run | tumble | landed); fold → fall → (tumble | landed). Nothing here
// hurts anyone: a hard landing says so in `ev` ({ k: 'impact', speed }) and the game decides what that costs.

export const G = 9.81;
export const SUB = 1 / 60;
/** The numbers, in one place. Lift and drag are accelerations (per kilo): kL = air density · wing area / 2 / mass. */
export const P = {
  kL: 0.0757, a: 5.0, alphaS: 0.26, cd0: 0.04, ki: 0.0917,   // trim glides 8 : 1, at about 12 m/s
  alphaTrim: 0.17, alphaThr: 0.115, up: 0.11, down: 0.15, tau: 0.35, alphaMin: 0.02,
  tmax: 2.6,                      // full motor: about 22 m/s and a climb of about 2 m/s
  bankMax: 0.75, bankTau: 0.45,
  inflate: 1.5, rise: 6, top: 70, unfold: 1.2,
  chargeS: 60, rechargeS: 40,
  ceiling: 400,
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const dirOf = (psi) => [-Math.sin(psi), -Math.cos(psi)];
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** A pack at rest: charged, with its balloon ready. */
export function rested(o = {}) { return { charge: o.charge ?? 1, gas: o.gas ?? true }; }

/** The balloon opens at `pos` (the feet). */
export function start(pos, o = {}) {
  return {
    mode: 'inflate', t: 0, time: 0, pos: [pos[0], pos[1], pos[2]], vel: [0, 0, 0], y0: pos[1], heading: o.heading ?? 0,
    V: 0, gam: 0, psi: o.heading ?? 0, bank: 0, alpha: P.alphaTrim, throttle: 0, charge: o.charge ?? 1, gas: false,
    stall: false, warn: 0, land: null, ev: [], rate: 0, qv: 0, lat: 0,
  };
}

/** What the pack gets back while one stands on something (or floats): its charge and its balloon, in about 40 s. */
export function recharge(p, standing, dt) {
  if (!standing) return p;
  const charge = Math.min(1, p.charge + dt / P.rechargeS);
  let rest = p.rest ?? 0, gas = p.gas;
  if (!gas) { rest += dt; if (rest >= P.rechargeS && charge >= 1) { gas = true; rest = 0; } }
  return { charge, gas, rest };
}

/** The flight's readings for the pilot and for the pose. */
export function read(s) {
  const dir = dirOf(s.psi), vh = Math.hypot(s.vel[0], s.vel[2]);
  return {
    mode: s.mode, speed: s.V, ground: vh, sink: -s.vel[1], gam: s.gam, pitch: s.gam + s.alpha, bank: s.bank, throttle: s.throttle,
    charge: s.charge, warn: s.warn, stall: s.stall, heading: s.psi, dir,
    flying: s.mode === 'inflate' || s.mode === 'rise' || s.mode === 'unfold' || s.mode === 'wing' || s.mode === 'fall',
  };
}

const groundOf = (env, x, z, y) => env.ground?.(x, z, y) ?? { y: 0, kind: 'ground' };
/** Roughness of the air: a deterministic wobble of position and time (the squall's, when `rough` is up). */
function gust(s, env) {
  const r = env.rough ?? 0; if (r <= 0.001) return [0, 0];
  const t = (env.time ?? s.time), x = s.pos[0], z = s.pos[2];
  const v = Math.sin(t * 1.7 + x * 0.05) * Math.sin(t * 2.3 + z * 0.07) * 3.2 + Math.sin(t * 4.1 + x * 0.11) * 1.6;
  const b = Math.sin(t * 1.3 + z * 0.09) * 0.8 + Math.sin(t * 3.1 + x * 0.06) * 0.5;
  return [r * v, r * b];
}

/** Is a wing's span (centre, head, both tips) inside something solid? */
function hits(env, pos, psi, bank) {
  if (!env.solid) return false;
  const d = dirOf(psi), side = [d[1], -d[0]], tip = 2.8 * Math.cos(bank), lift = 2.4 + 2.8 * Math.sin(bank);
  const [x, y, z] = pos;
  return env.solid(x, y + 0.4, z) || env.solid(x, y + 2.4, z) || env.solid(x + side[0] * tip, y + 2.4 + lift * 0.0, z + side[1] * tip) || env.solid(x - side[0] * tip, y + 2.4, z - side[1] * tip) || env.solid(x + d[0] * 0.9, y + 1.2, z + d[1] * 0.9);
}

/** The ground's tilt at (x, z): the normal, to know how hard one meets a slope. */
function normalAt(env, x, z, y) {
  const e = 1.5, gx = groundOf(env, x + e, z, y).y - groundOf(env, x - e, z, y).y, gz = groundOf(env, x, z + e, y).y - groundOf(env, x, z - e, y).y;
  const n = [-gx / (2 * e), 1, -gz / (2 * e)], m = Math.hypot(n[0], n[1], n[2]);
  return [n[0] / m, n[1] / m, n[2] / m];
}

/** One fixed sub-step. */
function sub(s0, inp, env, h, ev) {
  const s = { ...s0, pos: s0.pos.slice(), vel: s0.vel.slice() };
  s.t += h; s.time += h;
  const wind = env.wind ?? [0, 0], mode = s.mode;
  const g0 = groundOf(env, s.pos[0], s.pos[2], s.pos[1]);
  const gvx = g0.vx ?? 0, gvz = g0.vz ?? 0;

  if (mode === 'inflate' || mode === 'rise') {
    if (inp.release && !s.cancelled) {
      if (mode === 'inflate') { s.mode = 'landed'; s.land = { kind: 'cancel' }; s.gas = true; ev.push({ k: 'cancel' }); return s; }
      return toUnfold(s, inp, wind, ev);
    }
    // horizontal: the balloon takes the wind; steerable only a little
    const st = inp.steer ?? [0, 0], k = 1 - Math.exp(-h / 2.2), m = mode === 'inflate' ? 0.4 : 0.92;
    s.vel[0] += (wind[0] * m + st[0] * 2.2 - s.vel[0]) * k; s.vel[2] += (wind[1] * m + st[1] * 2.2 - s.vel[2]) * k;
    if (mode === 'inflate') {
      s.vel[1] = Math.min(1.2, s.vel[1] + 0.9 * h * 1.0);
      if (s.t >= P.inflate) { s.mode = 'rise'; s.t = 0; ev.push({ k: 'rising' }); }
    } else {
      const gain = s.pos[1] - s.y0, want = P.rise * clamp((P.top - gain) / 9, 0.3, 1) * (1 - smooth(P.ceiling - 40, P.ceiling, s.pos[1]));
      s.vel[1] += clamp(want - s.vel[1], -3 * h, 3 * h);
      if (gain >= P.top - 0.4) return toUnfold(s, inp, wind, ev);
    }
    s.pos[0] += s.vel[0] * h; s.pos[1] += s.vel[1] * h; s.pos[2] += s.vel[2] * h;
    s.bank += (0 - s.bank) * (1 - Math.exp(-h * 3));
    // a roof or a wall over the balloon: it lets go there
    if (mode === 'rise' && env.solid?.(s.pos[0], s.pos[1] + 3.2, s.pos[2])) return toUnfold(s, inp, wind, ev);
    return s;
  }

  if (mode === 'unfold' || mode === 'wing') {
    const fresh = mode === 'unfold', bite = fresh ? 0.3 + 0.7 * smooth(0.15, 0.95, s.t) : 1;
    // the pilot
    const bankIn = clamp(inp.bank ?? 0, -1, 1), pitchIn = clamp(inp.pitch ?? 0, -1, 1);
    let thrWant = mode === 'wing' ? clamp(inp.throttle ?? 0, 0, 1) : 0;
    if (s.charge <= 0.0005) { thrWant = 0; if (s.throttle > 0.01 && !s.empty) { s.empty = true; ev.push({ k: 'empty' }); } }
    else s.empty = false;
    s.throttle += clamp(thrWant - s.throttle, -1.5 * h, 1.2 * h);
    if (s.throttle > 0) s.charge = Math.max(0, s.charge - s.throttle * h / P.chargeS);
    const [gv, gb] = gust(s, env);
    // bank follows the stick with a lag; a wing let go comes level by itself
    const bankWant = clamp(bankIn * P.bankMax + gb * 0.25, -0.9, 0.9);
    s.bank += clamp((bankWant - s.bank) / P.bankTau, -1.3, 1.3) * h;
    // the angle of attack: trimmed by the motor, lifted for the bank, moved by the pitch, flared near the ground
    const agl = s.pos[1] - g0.y, low = mode === 'wing' && s.gam < -0.02 ? 1 - smooth(0.6, 4.5, agl) : 0;
    const bankAssist = Math.pow(1 / Math.max(0.5, Math.cos(s.bank)), 0.8);
    let aTrim = (P.alphaTrim - P.alphaThr * s.throttle) * bankAssist;
    let cmd = aTrim + (pitchIn > 0 ? pitchIn * P.up : pitchIn * P.down) + low * 0.12;
    if (pitchIn < 0.9 && low < 0.5) cmd = Math.min(cmd, P.alphaS - 0.012);
    cmd = clamp(cmd, P.alphaMin, P.alphaS + 0.04);
    // the stall: past the critical angle the wing lets go, the nose drops, and it flies again when the nose is down
    if (!s.stall && s.alpha >= P.alphaS && low < 0.5) { s.stall = true; ev.push({ k: 'stall' }); }
    if (s.stall) {
      cmd = P.alphaS - 0.17;
      if (s.alpha < P.alphaS - 0.07 && pitchIn < 0.9) { s.stall = false; ev.push({ k: 'recover' }); }
    }
    s.alpha += (cmd - s.alpha) * (1 - Math.exp(-h / (s.stall ? 0.22 : P.tau)));
    s.warn = s.stall ? 1 : smooth(P.alphaS - 0.045, P.alphaS - 0.005, s.alpha) * (0.6 + 0.4 * smooth(13, 10, s.V));
    // the forces, per kilo
    const fade = 1 - 0.8 * smooth(P.ceiling - 70, P.ceiling + 30, s.pos[1]);
    const V = Math.max(4, s.V), q = P.kL * V * V;
    let cl = P.a * Math.min(s.alpha, P.alphaS); if (s.stall) cl = P.a * P.alphaS * 0.62;
    cl *= bite;
    let cd = P.cd0 + P.ki * cl * cl + (s.stall ? 0.1 : 0) + (V > 32 ? 0.0009 * (V - 32) * (V - 32) : 0) + (fresh ? 0.06 * (1 - bite) : 0);
    const lift = q * cl * fade, drag = q * cd, thr = P.tmax * s.throttle * (1 - smooth(P.ceiling - 70, P.ceiling, s.pos[1]));
    const cg = Math.cos(s.gam), sg = Math.sin(s.gam), cb = Math.cos(s.bank), sb = Math.sin(s.bank);
    s.V = Math.max(3, s.V + (thr - drag - G * sg) * h);
    // a wing is stable in speed: the path settles toward the one where speed holds (this damps the long swoop of
    // a point mass after a dive or a pull)
    const gamEq = Math.asin(clamp((thr - drag) / G, -0.95, 0.95));
    const gamRate = clamp((lift * cb - G * cg + gv) / V - (s.stall ? 0 : 0.55) * (s.gam - gamEq), -0.9, 0.9);
    s.gam = clamp(s.gam + gamRate * h, -1.45, 1.15);
    const psiRate = -(lift * sb) / (V * Math.max(0.3, cg));
    s.psi += clamp(psiRate, -1.1, 1.1) * h;
    s.rate = gamRate;
    // the air moves it over the ground; on the ground it is the ground's
    const d = dirOf(s.psi), vh = s.V * Math.max(0, Math.cos(s.gam));
    s.vel = [d[0] * vh + wind[0], s.V * Math.sin(s.gam), d[1] * vh + wind[1]];
    const prev = s.pos.slice();
    s.pos[0] += s.vel[0] * h; s.pos[1] += s.vel[1] * h; s.pos[2] += s.vel[2] * h;
    if (fresh && s.t >= P.unfold) { s.mode = 'wing'; s.t = 0; ev.push({ k: 'wing' }); }
    if (inp.fold && mode === 'wing') { s.mode = 'fall'; s.t = 0; s.vel = [s.vel[0] * 0.5, Math.min(s.vel[1], 0), s.vel[2] * 0.5]; ev.push({ k: 'fold' }); return s; }
    // the world
    if (hits(env, s.pos, s.psi, s.bank)) return crash(s, prev, ev);
    return touch(s, env, prev, ev);
  }

  if (mode === 'fall') {
    const k = Math.exp(-h * 0.5);
    s.vel[0] *= k; s.vel[2] *= k; s.vel[1] = Math.max(-32, s.vel[1] - G * h);
    s.throttle = 0; s.bank += (0 - s.bank) * (1 - Math.exp(-h * 4));
    const prev = s.pos.slice();
    s.pos[0] += s.vel[0] * h; s.pos[1] += s.vel[1] * h; s.pos[2] += s.vel[2] * h;
    if (env.solid?.(s.pos[0], s.pos[1] + 0.4, s.pos[2]) || env.solid?.(s.pos[0], s.pos[1] + 1.6, s.pos[2])) { s.pos = prev; s.vel[0] = s.vel[2] = 0; }
    const g = groundOf(env, s.pos[0], s.pos[2], s.pos[1]);
    if (s.pos[1] <= g.y) {
      s.pos[1] = g.y;
      if (g.kind === 'water') { s.mode = 'landed'; s.land = { kind: 'water', speed: -s.vel[1] }; ev.push({ k: 'splash', speed: -s.vel[1] }); return s; }
      const sink = -s.vel[1]; ev.push({ k: 'impact', speed: sink });
      if (sink > 9) { s.mode = 'tumble'; s.t = 0; ev.push({ k: 'tumble' }); s.vel[1] = 0; return s; }
      s.mode = 'landed'; s.land = { kind: g.kind ?? 'ground', speed: sink, soft: true }; ev.push({ k: 'landed' });
    }
    return s;
  }

  if (mode === 'tumble') {
    const k = Math.exp(-h * 1.6);
    s.vel[0] *= k; s.vel[2] *= k; s.vel[1] = Math.max(-32, s.vel[1] - G * h);
    const prev = s.pos.slice();
    s.pos[0] += s.vel[0] * h; s.pos[1] += s.vel[1] * h; s.pos[2] += s.vel[2] * h;
    if (env.solid?.(s.pos[0], s.pos[1] + 0.5, s.pos[2])) { s.pos[0] = prev[0]; s.pos[2] = prev[2]; s.vel[0] = s.vel[2] = 0; if (env.solid?.(s.pos[0], s.pos[1] + 0.5, s.pos[2])) s.pos[1] = prev[1]; }
    s.bank *= Math.exp(-h * 2); s.throttle = 0;
    const g = groundOf(env, s.pos[0], s.pos[2], s.pos[1]);
    if (s.pos[1] <= g.y) {
      s.pos[1] = g.y; s.vel[1] = 0;
      if (g.kind === 'water') { s.mode = 'landed'; s.land = { kind: 'water', speed: 5 }; ev.push({ k: 'splash', speed: 5 }); return s; }
      if (s.t > 1.4) { s.mode = 'landed'; s.land = { kind: g.kind ?? 'ground', tumble: true, speed: 0 }; ev.push({ k: 'landed' }); }
    }
    // caught on a roof or a mast: it is let down where it hangs after a while, and the game finds it a place to stand
    if (s.t > 3.2) { s.mode = 'landed'; s.land = { kind: g.kind ?? 'ground', tumble: true, speed: 0, stuck: true }; ev.push({ k: 'landed' }); }
    return s;
  }

  if (mode === 'run') {
    // the run after a flare: the wing sheds its speed on the ground, then the person stands
    const sp = Math.hypot(s.vel[0] - gvx, s.vel[2] - gvz);
    const dec = (inp.fold ? 12 : 5.5) * h, ns = Math.max(0, sp - dec);
    if (sp > 1e-3) { const f = ns / sp; s.vel[0] = gvx + (s.vel[0] - gvx) * f; s.vel[2] = gvz + (s.vel[2] - gvz) * f; }
    s.bank *= Math.exp(-h * 5); s.throttle = Math.max(0, s.throttle - h * 2);
    const prev = s.pos.slice();
    s.pos[0] += s.vel[0] * h; s.pos[2] += s.vel[2] * h;
    if (hits(env, s.pos, s.psi, 0)) return crash(s, prev, ev);
    const g = groundOf(env, s.pos[0], s.pos[2], s.pos[1]);
    if (g.kind === 'water') { s.pos[1] = g.y; s.mode = 'landed'; s.land = { kind: 'water', speed: 2 }; ev.push({ k: 'splash', speed: 2 }); return s; }
    if (g.y < s.pos[1] - 1.2) { s.mode = 'wing'; s.t = 0; s.V = Math.max(8, Math.hypot(s.vel[0] - wind[0], s.vel[2] - wind[1])); s.gam = -0.05; return s; }   // ran off an edge: flying again
    s.pos[1] = g.y; s.vel[1] = 0;
    if (ns < 1.2) { s.mode = 'landed'; s.land = { kind: g.kind ?? 'ground', speed: 0, run: true }; ev.push({ k: 'landed' }); }
    return s;
  }
  return s;
}

function toUnfold(s, inp, wind, ev) {
  s.mode = 'unfold'; s.t = 0;
  s.psi = Number.isFinite(inp.heading) ? inp.heading : s.heading;
  // the balloon is cut away: the wing opens in a short drop and bites as it fills
  s.V = 10.5; s.gam = -0.42; s.alpha = P.alphaTrim - 0.02; s.stall = false; s.throttle = 0; s.bank = 0;
  const d = dirOf(s.psi);
  s.vel = [d[0] * 10.5 * Math.cos(0.42) + wind[0], -10.5 * Math.sin(0.42), d[1] * 10.5 * Math.cos(0.42) + wind[1]];
  ev.push({ k: 'unfold' });
  return s;
}

/** The wing meets what is solid: it stops there, tumbles and falls. */
function crash(s, prev, ev) {
  s.pos = prev.slice(); s.mode = 'tumble'; s.t = 0; s.throttle = 0; s.stall = false;
  const sp = Math.hypot(s.vel[0], s.vel[1], s.vel[2]);
  s.vel = [-s.vel[0] * 0.15, Math.min(0, s.vel[1]) * 0.3, -s.vel[2] * 0.15];
  ev.push({ k: 'crash', speed: sp }, { k: 'tumble' });
  return s;
}

/** The wing meets the ground, a deck or the water. */
function touch(s, env, prev, ev) {
  const g = groundOf(env, s.pos[0], s.pos[2], s.pos[1]);
  if (s.pos[1] > g.y) return s;
  // where it crossed: the ground there, so a deck or a beach is met from above
  s.pos[1] = g.y;
  const rel = [s.vel[0] - (g.vx ?? 0), s.vel[1], s.vel[2] - (g.vz ?? 0)], vh = Math.hypot(rel[0], rel[2]);
  if (g.kind === 'water') { s.mode = 'landed'; s.land = { kind: 'water', speed: -s.vel[1] }; s.throttle = 0; ev.push({ k: 'splash', speed: Math.hypot(vh, rel[1]) }); return s; }
  const n = normalAt(env, s.pos[0], s.pos[2], s.pos[1]), vn = Math.max(0, -(rel[0] * n[0] + rel[1] * n[1] + rel[2] * n[2]));
  ev.push({ k: 'impact', speed: vn });
  s.stall = false; s.throttle = 0;
  if (vn <= 4.2 && vh <= 20 && Math.abs(s.bank) < 0.62) { s.mode = 'run'; s.t = 0; s.vel[1] = 0; ev.push({ k: 'touch', kind: g.kind ?? 'ground', speed: vh }); return s; }
  s.mode = 'tumble'; s.t = 0; s.vel = [rel[0] * 0.45 + (g.vx ?? 0), 0, rel[2] * 0.45 + (g.vz ?? 0)];
  ev.push({ k: 'tumble' });
  return s;
}

/** Advances by `dt` in fixed sub-steps; the events of those steps are in `ev`. */
export function step(s, inp = {}, env = {}, dt = SUB) {
  const n = Math.max(1, Math.ceil(dt / SUB - 1e-9)), h = dt / n, ev = [];
  let st = s;
  for (let i = 0; i < n; i++) { st = sub(st, inp, env, h, ev); if (st.mode === 'landed') break; }
  st.ev = ev;
  return st;
}

/** The yaw to look along the flight: the wing's heading is the game's yaw. */
export const yawOf = (s) => s.psi;
export { angleDiff };
