// The view from outside at the helm (and at the dinghy's oars): a camera that stands behind and above the ship and
// turns round it. The game keeps its eye at the wheel (sound, weather, what is near); only the camera goes out.
//
//   const chase = createChase();
//   chase.toggle(); chase.zoom(1.12); chase.look(dyaw, dpitch);
//   const v = chase.frame(dt, { target, heading, length, blocked, floor });   // → { pos, yaw, pitch, dist }
//
// What the person chose (inside or outside, and how far) is kept on this device only.
import { forward } from './world/island.js';

const KEY = 'mar-aberto.view.v1';
const PITCH_MIN = -1.42, PITCH_MAX = -0.03, PITCH0 = -0.3;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** How near and how far the camera may stand from a ship `length` metres long. */
export function rangeOf(length) {
  const L = Math.max(2, Number(length) || 10);
  return { near: Math.max(3.5, 0.6 * L), far: Math.max(24, Math.min(260, 6.5 * L)) };
}

export function createChase() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') ?? {}; } catch { saved = {}; }
  const s = {
    out: saved.out === true,
    k: Number.isFinite(saved.k) ? clamp(saved.k, 0, 1) : 0.3,   // 0 near .. 1 far, on a log scale
    kNow: null, yaw: 0, pitch: PITCH0, idle: 9, dist: null,
  };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ out: s.out, k: +s.k.toFixed(3) })); } catch { /* none */ } };
  return {
    get out() { return s.out; },
    /** Outside ↔ at the wheel. */
    toggle() { s.out = !s.out; s.kNow = null; s.dist = null; s.yaw = 0; s.pitch = PITCH0; save(); return s.out; },
    /** Farther by factor `f` (> 1 away, < 1 nearer); 'step' walks out in steps and comes back to the nearest. */
    zoom(f) {
      if (f === 'step') s.k = s.k >= 0.99 ? 0 : Math.min(1, s.k + 0.25);
      else if (Number.isFinite(f) && f > 0) s.k = clamp(s.k + Math.log(f) / Math.log(12), 0, 1);
      save();
    },
    /** Turns the camera round the ship: yaw to the side, pitch up and down (as a look). */
    look(dyaw, dpitch) {
      if (!dyaw && !dpitch) return;
      s.yaw = wrap(s.yaw + dyaw); s.pitch = clamp(s.pitch + dpitch, PITCH_MIN, PITCH_MAX); s.idle = 0;
    },
    /**
     * Where the camera stands this frame. `target` [x, y, z] what it looks at (the ship's middle, over its deck);
     * `heading` the ship's (0 looks to -z, as the game's yaw); `length` the ship's; `blocked(x, y, z)` true inside the
     * ground or a building; `floor(x, z)` the least height there (the sea's surface and a margin).
     */
    frame(dt, { target, heading, length, blocked, floor }) {
      const { near, far } = rangeOf(length);
      s.kNow = s.kNow == null ? s.k : s.kNow + (s.k - s.kNow) * (1 - Math.exp(-dt * 6));
      const want = near * Math.pow(far / near, s.kNow);
      // let go, the camera comes back behind the stern after a couple of seconds
      s.idle += dt;
      if (s.idle > 2) s.yaw *= Math.exp(-dt * 1.4);
      const yaw = heading + s.yaw, f = forward(yaw, s.pitch);
      // pulled in along the ray when the ground or a building is in the way (at once), let out again slowly
      let free = want;
      const n = 28;
      for (let i = 1; i <= n; i++) {
        const d = (want * i) / n, x = target[0] - f[0] * d, y = target[1] - f[1] * d, z = target[2] - f[2] * d;
        if (blocked?.(x, y, z)) { free = Math.max(near * 0.5, (want * (i - 1)) / n - 1); break; }
      }
      s.dist = s.dist == null || free < s.dist ? free : s.dist + (free - s.dist) * (1 - Math.exp(-dt * 2));
      const pos = [target[0] - f[0] * s.dist, target[1] - f[1] * s.dist, target[2] - f[2] * s.dist];
      // never under the sea's surface (the camera rises over a crest rather than going in)
      const lo = floor?.(pos[0], pos[2]);
      if (Number.isFinite(lo) && pos[1] < lo) pos[1] = lo;
      // look at the target from where the camera ended up
      const dx = target[0] - pos[0], dy = target[1] - pos[1], dz = target[2] - pos[2];
      const pitch = Math.atan2(dy, Math.hypot(dx, dz));
      return { pos, yaw, pitch, dist: s.dist };
    },
  };
}

// ----- the camera in flight: behind and above the person, on springs. It lags a turn, pulls back and widens with
// speed, looks a little ahead into the bank and leans with it. The mouse wheel or a pinch sets the distance; it never
// goes under the ground or the water or through a wall; on landing the game eases it back to the walking view.
const FLY_KEY = 'mar-aberto.fly.v1';
export function createFlyCam() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(FLY_KEY) || '{}') ?? {}; } catch { saved = {}; }
  const s = { k: Number.isFinite(saved.k) ? clamp(saved.k, 0, 1) : 0.35, inv: saved.inv === true, pos: null, vel: [0, 0, 0], yaw: 0, look: null, roll: 0, fov: 0, dist: null, oy: 0, op: 0, idle: 9, bank: 0 };
  const save = () => { try { localStorage.setItem(FLY_KEY, JSON.stringify({ k: +s.k.toFixed(3), inv: s.inv })); } catch { /* none */ } };
  return {
    get k() { return s.k; },
    /** Inverted pitch: the stick's up is the nose down. Kept on this device. */
    get invert() { return s.inv; },
    setInvert(v) { s.inv = Boolean(v); save(); },
    /** Where the camera starts (the eye), so it springs out behind the person. */
    reset(pos, yaw) { s.pos = pos.slice(); s.vel = [0, 0, 0]; s.yaw = yaw; s.look = null; s.dist = null; s.oy = s.op = 0; s.roll = 0; s.fov = 0; s.bank = 0; },
    zoom(f) { if (Number.isFinite(f) && f > 0) { s.k = clamp(s.k + Math.log(f) / Math.log(6), 0, 1); save(); } },
    /** The balloon's view orbits with the mouse; the wing's camera is the spring's. */
    orbit(dyaw, dpitch) { if (!dyaw && !dpitch) return; s.oy = wrap(s.oy + dyaw); s.op = clamp(s.op + dpitch, -0.5, 0.9); s.idle = 0; },
    /**
     * `target` the person's harness [x, y, z]; `heading` the wing's (or the look's in the balloon); `bank` rad (+ right);
     * `speed` m/s; `balloon` true while lifted by it; `blocked(x, y, z)`; `floor(x, z)` the least height of the lens there.
     */
    frame(dt, { target, heading, bank = 0, speed = 0, balloon = false, blocked, floor, fov = 62 }) {
      dt = Math.min(dt, 0.05);
      if (!s.pos) this.reset([target[0], target[1] + 0.6, target[2]], heading);
      s.idle += dt;
      if (s.idle > 1.5 && !balloon) { s.oy *= Math.exp(-dt * 1.5); s.op *= Math.exp(-dt * 1.5); }
      // the camera's own heading trails the wing's
      const follow = balloon ? 5 : 2.1;
      s.yaw += angleDelta(heading + s.oy, s.yaw) * (1 - Math.exp(-dt * follow));
      s.bank += (bank - s.bank) * (1 - Math.exp(-dt * 3));
      const base = balloon ? 9 : 6.8, want = base * (0.55 + 1.9 * s.k) + (balloon ? 0 : speed * 0.2);
      s.dist = s.dist == null ? want * 0.35 : s.dist + (want - s.dist) * (1 - Math.exp(-dt * 2.5));
      const up = s.dist * (balloon ? 0.3 : 0.27) + 1.2 + s.op * s.dist * 0.6, f = [-Math.sin(s.yaw), -Math.cos(s.yaw)];
      const goal = [target[0] - f[0] * s.dist, target[1] + up, target[2] - f[1] * s.dist];
      // a wall or the ground between: the goal is brought in along the ray at once
      const n = 20; let free = 1;
      if (blocked) for (let i = 1; i <= n; i++) { const t = i / n; if (blocked(target[0] + (goal[0] - target[0]) * t, target[1] + (goal[1] - target[1]) * t, target[2] + (goal[2] - target[2]) * t)) { free = Math.max(0.2, (i - 1.5) / n); break; } }
      const g = [target[0] + (goal[0] - target[0]) * free, target[1] + (goal[1] - target[1]) * free, target[2] + (goal[2] - target[2]) * free];
      // a spring (critically damped, a little under) pulls the camera to the goal
      const w = 6.5, z = 0.85;
      for (let left = dt; left > 1e-5;) {
        const h = Math.min(left, 0.016); left -= h;
        for (let i = 0; i < 3; i++) { const a = w * w * (g[i] - s.pos[i]) - 2 * z * w * s.vel[i]; s.vel[i] += a * h; s.pos[i] += s.vel[i] * h; }
      }
      if (free < 1) { s.pos[0] += (g[0] - s.pos[0]) * (1 - Math.exp(-dt * 8)); s.pos[1] += (g[1] - s.pos[1]) * (1 - Math.exp(-dt * 8)); s.pos[2] += (g[2] - s.pos[2]) * (1 - Math.exp(-dt * 8)); }
      const lo = floor?.(s.pos[0], s.pos[2]); if (Number.isFinite(lo) && s.pos[1] < lo) { s.pos[1] = lo; if (s.vel[1] < 0) s.vel[1] = 0; }
      // it looks a little ahead of the person, into the bank
      const hf = [-Math.sin(heading), -Math.cos(heading)], side = [hf[1], -hf[0]], ahead = balloon ? 0 : 2 + speed * 0.22;
      const aim = [target[0] + hf[0] * ahead + side[0] * s.bank * 3.2, target[1] + (balloon ? 2.6 : 0.9), target[2] + hf[1] * ahead + side[1] * s.bank * 3.2];
      const lk = s.look ??= aim.slice();
      for (let i = 0; i < 3; i++) lk[i] += (aim[i] - lk[i]) * (1 - Math.exp(-dt * 6));
      const dx = lk[0] - s.pos[0], dy = lk[1] - s.pos[1], dz = lk[2] - s.pos[2];
      const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
      s.roll += (-s.bank * (balloon ? 0 : 0.2) - s.roll) * (1 - Math.exp(-dt * 4));
      const wantFov = fov + (balloon ? 0 : Math.min(9, speed * 0.28));
      s.fov = s.fov ? s.fov + (wantFov - s.fov) * (1 - Math.exp(-dt * 2)) : wantFov;
      return { pos: s.pos.slice(), yaw, pitch, roll: s.roll, fov: s.fov, dist: s.dist };
    },
  };
}
const angleDelta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
