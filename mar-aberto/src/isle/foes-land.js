// The four-legged build every animal of the lands shares (a body, a head, two-part legs, a tail of three pieces), made
// for each kind from a handful of numbers and drawn as instanced parts (foes-rig.js createHerd): the beasts that fight
// (javali, onça, urso) and the tame and wild life (cabra, veado, cão, gato) alike. And the foes of the lands that are
// not four-legged: the stone guardian of a ruin and the bats of a cave.
//
// The motion (`quadPose`): a trot or a gallop from the speed (the legs in diagonal pairs, the knees folding as a foot
// comes forward, the body bobbing and pitching with the gallop), the head that looks and lags, the tail that sways and
// trails, the breath. Over it the acts each kind has: the boar paws and lowers its head, the cat crouches and lashes its
// tail, the bear rears; a lunge, a flinch, and a fall onto the side that sinks away.
import { createHerd, paintBy, painted, M, clamp, ease, seg, ang, hrand, rnd } from './foes-rig.js';

const TAU = Math.PI * 2;
const noise = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
const spots = (x, y, z, k = 9) => { const a = Math.sin(x * k) * Math.sin(y * k * 1.3 + 1) * Math.sin(z * k * 0.9 + 2); return a; };

/** The kinds of four-legged animal: sizes in metres, colours [past, day]. */
export const QUADS = {
  javali: { len: 1.15, girth: 0.36, depth: 0.42, leg: 0.42, head: 0.3, snout: 0.26, neck: 0.1, tail: 0.3, tailR: 0.025, ears: 'small', tusks: true, ridge: true, col: ['#4a3a32', '#5e4a3e'], belly: ['#6a5448', '#7e6658'], dark: ['#2a201c', '#362a24'], nose: '#d89a8a' },
  onca: { len: 1.35, girth: 0.3, depth: 0.34, leg: 0.48, head: 0.26, snout: 0.1, neck: 0.12, tail: 0.85, tailR: 0.045, ears: 'round', rosettes: true, col: ['#d89a3a', '#f0b448'], belly: ['#f0e0c0', '#fff0d8'], dark: ['#2a2018', '#3a2a1e'], nose: '#8a4a4a' },
  urso: { len: 1.7, girth: 0.55, depth: 0.6, leg: 0.6, head: 0.38, snout: 0.22, neck: 0.2, tail: 0.12, tailR: 0.06, ears: 'round', hump: true, col: ['#e8e4d8', '#f6f2e8'], belly: ['#d8d0c0', '#e8e2d4'], dark: ['#2a2a30', '#3a3a42'], nose: '#2a2a30' },
  cabra: { len: 0.85, girth: 0.22, depth: 0.28, leg: 0.45, head: 0.2, snout: 0.12, neck: 0.18, tail: 0.12, tailR: 0.03, ears: 'side', horns: 'goat', beard: true, col: ['#c8c0b0', '#e0d8c8'], belly: ['#e8e2d6', '#f4f0e6'], dark: ['#5a4a3a', '#6a5a48'], nose: '#6a5048' },
  veado: { len: 1.05, girth: 0.22, depth: 0.3, leg: 0.68, head: 0.2, snout: 0.14, neck: 0.32, tail: 0.14, tailR: 0.04, ears: 'long', horns: 'antlers', col: ['#a8744a', '#c08858'], belly: ['#ecdcc4', '#f8ecd8'], dark: ['#4a3426', '#5a4030'], nose: '#2a2020', tailWhite: true },
  cao: { len: 0.75, girth: 0.18, depth: 0.22, leg: 0.36, head: 0.17, snout: 0.12, neck: 0.12, tail: 0.32, tailR: 0.03, ears: 'flop', col: ['#b8864e', '#d09c5e'], belly: ['#ecd8b8', '#f8e8cc'], dark: ['#3a2a20', '#4a3628'], nose: '#2a2020' },
  gato: { len: 0.42, girth: 0.1, depth: 0.12, leg: 0.19, head: 0.1, snout: 0.03, neck: 0.05, tail: 0.32, tailR: 0.018, ears: 'pointy', stripes: true, col: ['#8a8a92', '#a2a2aa'], belly: ['#e0dcd8', '#f0ece8'], dark: ['#4a4a52', '#5a5a62'], nose: '#d08a8a' },
};

/** The parts of one kind: { body, head, legU, legL, tail } geometries painted, in each part's own frame. */
export function quadParts(kit, K, { low = false } = {}) {
  const T = kit.T, s = low ? 0.6 : 1, sg = (n) => Math.max(4, Math.round(n * s));
  const L = K.len, G = K.girth, D = K.depth;
  const pat = (x, y, z) => {
    if (y < -D * 0.25) return K.belly;
    if (K.rosettes && spots(x, y, z, 11) > 0.25) return K.dark;
    if (K.stripes && Math.sin(z * 40 + Math.sin(x * 20) * 2) > 0.55) return K.dark;
    return noise(x, y, z) < 0.12 ? [shade(K.col[0], 0.9), shade(K.col[1], 0.9)] : K.col;
  };
  // the body: a long egg, the shoulders a little higher; a hump, a ridge of bristles
  const bodyParts = [new T.SphereGeometry(1, sg(12), sg(8)).scale(G, D / 2, L / 2)];
  if (K.hump) bodyParts.push(new T.SphereGeometry(1, sg(8), sg(6)).scale(G * 0.8, D * 0.38, L * 0.22).translate(0, D * 0.25, -L * 0.22));
  else bodyParts.push(new T.SphereGeometry(1, sg(8), sg(6)).scale(G * 0.95, D * 0.45, L * 0.25).translate(0, D * 0.05, -L * 0.22));
  let body = paintBy(kit, kit.merge(bodyParts), pat);
  if (K.ridge) {
    const ridge = [];
    for (let i = 0; i < 7; i++) { const z = -L * 0.35 + i * L * 0.1; ridge.push([new T.ConeGeometry(0.05, 0.16, 3), K.dark[0], K.dark[1], M(T, 0, D * 0.5 - Math.abs(z) * 0.1, z, -0.3)]); }
    body = kit.merge([body, painted(kit, ridge)]);
  }
  // the head: the skull, the snout forward (-z), the ears, the eyes; horns, antlers, tusks, a beard
  const H = K.head, hp = [];
  hp.push([new T.SphereGeometry(H * 0.55, sg(10), sg(7)).scale(0.95, 0.9, 1.05), K.col[0], K.col[1], M(T, 0, 0, 0)]);
  if (K.snout > 0.05) hp.push([new T.CylinderGeometry(H * 0.28, H * 0.42, K.snout + H * 0.3, sg(8)).rotateX(Math.PI / 2), K.col[0], K.col[1], M(T, 0, -H * 0.12, -(K.snout + H * 0.3) / 2 - H * 0.2)]);
  hp.push([new T.SphereGeometry(H * 0.15, 6, 4).scale(1.2, 0.8, 0.6), K.nose, K.nose, M(T, 0, -H * 0.1, -K.snout - H * 0.55)]);
  for (const sx of [-1, 1]) {
    hp.push([new T.SphereGeometry(H * 0.09, 6, 4), '#141018', '#141018', M(T, sx * H * 0.3, H * 0.15, -H * 0.38)]);
    if (K.ears === 'round') hp.push([new T.SphereGeometry(H * 0.18, 6, 4).scale(1, 1, 0.5), K.col[0], K.col[1], M(T, sx * H * 0.38, H * 0.42, 0.05)]);
    else if (K.ears === 'small') hp.push([new T.ConeGeometry(H * 0.13, H * 0.3, 4), K.dark[0], K.dark[1], M(T, sx * H * 0.33, H * 0.45, 0.05, 0, 0, -sx * 0.4)]);
    else if (K.ears === 'pointy') hp.push([new T.ConeGeometry(H * 0.2, H * 0.5, 4), K.col[0], K.col[1], M(T, sx * H * 0.32, H * 0.5, 0, 0, 0, -sx * 0.2)]);
    else if (K.ears === 'long') hp.push([new T.SphereGeometry(H * 0.2, 6, 4).scale(0.5, 1.4, 0.35), K.col[0], K.col[1], M(T, sx * H * 0.45, H * 0.45, 0.05, 0, 0, -sx * 0.7)]);
    else if (K.ears === 'side') hp.push([new T.SphereGeometry(H * 0.18, 6, 4).scale(1.4, 0.4, 0.6), K.col[0], K.col[1], M(T, sx * H * 0.55, H * 0.2, 0.05, 0, 0, sx * 0.3)]);
    else if (K.ears === 'flop') hp.push([new T.SphereGeometry(H * 0.22, 6, 4).scale(0.45, 1.3, 0.8), K.dark[0], K.dark[1], M(T, sx * H * 0.5, H * 0.05, 0.05, 0, 0, sx * 0.25)]);
    if (K.tusks) hp.push([new T.ConeGeometry(0.022, 0.16, 4), '#f4ecd8', '#fffaf0', M(T, sx * H * 0.3, -H * 0.05, -K.snout - H * 0.3, -0.6, 0, sx * 0.3)]);
    if (K.horns === 'goat') { hp.push([new T.ConeGeometry(0.035, 0.32, 5), '#6a5a48', '#7a6a58', M(T, sx * H * 0.22, H * 0.55, 0.12, 0.9, 0, -sx * 0.2)]); }
    if (K.horns === 'antlers') {
      hp.push([new T.CylinderGeometry(0.014, 0.022, 0.42, 4), '#d8c8a8', '#ecdcbc', M(T, sx * H * 0.25, H * 0.75, 0.05, 0.15, 0, -sx * 0.45)]);
      hp.push([new T.CylinderGeometry(0.01, 0.015, 0.2, 4), '#d8c8a8', '#ecdcbc', M(T, sx * H * 0.5, H * 0.95, -0.06, -0.6, 0, -sx * 0.2)]);
      hp.push([new T.CylinderGeometry(0.01, 0.014, 0.22, 4), '#d8c8a8', '#ecdcbc', M(T, sx * H * 0.68, H * 1.1, 0.04, 0.3, 0, -sx * 0.9)]);
    }
  }
  if (K.beard) hp.push([new T.ConeGeometry(0.04, 0.14, 4).rotateX(Math.PI), '#e8e2d6', '#f4f0e6', M(T, 0, -H * 0.45, -K.snout - H * 0.2)]);
  // the neck, from the head back to the body (in the head's frame)
  hp.push([new T.CylinderGeometry(H * 0.32, G * 0.55, K.neck + H * 0.5, sg(7)).rotateX(Math.PI / 2 - 0.5), K.col[0], K.col[1], M(T, 0, -H * 0.15, (K.neck + H * 0.5) * 0.45)]);
  const head = painted(kit, hp);
  // the legs: the upper from the hip down, the lower from the knee down to the hoof or paw
  const lu = K.leg * 0.5, ll = K.leg * 0.5, lr = Math.max(0.02, G * 0.28);
  const legU = painted(kit, [[new T.CylinderGeometry(lr * 0.8, lr * 1.15, lu, sg(6)).translate(0, -lu / 2, 0), K.col[0], K.col[1]]]);
  const paw = K.tusks || K.horns ? [new T.CylinderGeometry(lr * 0.7, lr * 0.8, lr * 0.9, sg(6)).translate(0, -ll - lr * 0.2, 0), '#2a2420', '#3a322c'] : [new T.SphereGeometry(lr * 1.1, sg(6), 4).scale(1, 0.6, 1.3).translate(0, -ll - lr * 0.2, -lr * 0.2), K.dark[0], K.dark[1]];
  const legL = painted(kit, [[new T.CylinderGeometry(lr * 0.55, lr * 0.8, ll, sg(6)).translate(0, -ll / 2, 0), K.col[0], K.col[1]], paw]);
  // the tail: a piece of a third of its length, pointing back (+z) (a white flag under a deer's)
  const tl = K.tail / 3;
  const tail = painted(kit, [[new T.CylinderGeometry(K.tailR * 0.8, K.tailR, tl, 5).rotateX(Math.PI / 2).translate(0, 0, tl / 2), K.tailWhite ? '#f4ece0' : K.col[0], K.tailWhite ? '#fffaf2' : K.col[1]]]);
  return { body, head, legU, legL, tail };
}
function shade(hex, k) { const n = parseInt(hex.slice(1), 16), r = Math.round(((n >> 16) & 255) * k), g = Math.round(((n >> 8) & 255) * k), b = Math.round((n & 255) * k); return `#${((1 << 24) | (Math.min(255, r) << 16) | (Math.min(255, g) << 8) | Math.min(255, b)).toString(16).slice(1)}`; }

/** A herd of one kind: createHerd over quadParts (legs four to an animal, the tail three). */
export function quadHerd(kit, kind, cap, opts = {}) {
  const K = QUADS[kind], parts = quadParts(kit, K, opts);
  const herd = createHerd(kit, parts, cap, { name: `quad-${kind}`, caps: { legU: cap * 4, legL: cap * 4, tail: cap * 3 }, ink: opts.ink ?? true, shadow: opts.shadow ?? true });
  herd.K = K; herd.kind = kind;
  return herd;
}

/**
 * The state one animal keeps between frames (its gait's phase, its springs). `quadPose(herd, A, P, t, dt)` writes its
 * parts. P: { x, y, z, yaw, speed, look (yaw offset of the head), headDown 0..1, crouch 0..1, rear 0..1, lunge 0..1,
 * paw 0..1 (scraping a front foot), lash 0..1 (the tail), fall 0..1 (on its side), sink (metres into the ground), tint, scale }.
 */
export function quadState(seed = Math.random()) {
  return { phase: seed * TAU, run: 0, lean: 0, leanV: 0, headX: 0, headV: 0, tailX: 0, tailV: 0, yawPrev: null, turn: 0, breath: seed * 9, bob: 0 };
}
const _m = {};
export function quadPose(T, herd, A, P, t, dt) {
  const K = herd.K;
  const m = _m.root ? _m : Object.assign(_m, { root: new T.Matrix4(), body: new T.Matrix4(), tmp: new T.Matrix4(), tmp2: new T.Matrix4(), part: new T.Matrix4(), v: new T.Vector3(), q: new T.Quaternion(), e: new T.Euler(0, 0, 0, 'YXZ'), s: new T.Vector3(1, 1, 1), white: new T.Color(1, 1, 1) });
  const sc = P.scale ?? 1, speed = Math.max(0, P.speed ?? 0);
  const L = K.len, G = K.girth, D = K.depth, leg = K.leg;
  // gait: a stride a little over the body's length; a gallop past ~2.4 body lengths a second
  const stride = L * 1.2 + leg * 0.8;
  A.phase += (dt * speed / stride) * TAU;
  const runT = clamp((speed / L - 2.2) / 1.5, 0, 1);
  A.run += (runT - A.run) * Math.min(1, dt * 4);
  const move = clamp(speed / (L * 0.6), 0, 1);
  // the turn: the body leans into it, the head leads
  if (A.yawPrev == null) A.yawPrev = P.yaw;
  const yr = dt > 0 ? ang(P.yaw - A.yawPrev) / dt : 0; A.yawPrev = P.yaw;
  A.turn += (clamp(yr, -3, 3) - A.turn) * Math.min(1, dt * 6);
  // springs: the head and the tail lag the body's acceleration
  const kS = (x, v, f, z, tgt) => { const w = TAU * f; v += (w * w * (tgt - x) - 2 * z * w * v) * dt; return [x + v * dt, v]; };
  [A.headX, A.headV] = kS(A.headX, A.headV, 2.4, 0.35, -A.turn * 0.12);
  [A.tailX, A.tailV] = kS(A.tailX, A.tailV, 1.6, 0.25, -A.turn * 0.35 + Math.sin(t * 2 + A.breath) * 0.12 * (1 - move));
  A.breath += dt;
  const ph = A.phase, gal = A.run;
  const bob = move * (Math.abs(Math.sin(ph)) * 0.03 * (1 - gal) + Math.sin(ph) * 0.06 * gal) * L;
  const pitchG = gal * Math.sin(ph + 0.6) * 0.12 * move;
  const crouch = P.crouch ?? 0, rear = P.rear ?? 0, fall = P.fall ?? 0, lunge = P.lunge ?? 0;
  const hipY = leg * (1 - 0.35 * crouch) + D * 0.32;
  // root: at the feet, turned by yaw, laid on its side by `fall`
  m.e.set(0, P.yaw, fall * 1.45 * (A.side ?? 1));
  m.q.setFromEuler(m.e);
  const f0 = [-Math.sin(P.yaw), -Math.cos(P.yaw)];
  m.v.set(P.x + f0[0] * lunge * L * 0.9, (P.y ?? 0) - (P.sink ?? 0) - fall * (hipY - G) * 0.9, P.z + f0[1] * lunge * L * 0.9);
  m.root.compose(m.v, m.q, m.s.set(sc, sc, sc));
  // body: up on the legs, pitched by the gallop, the rear (about the hips), the crouch (head low)
  const breathe = 1 + Math.sin(A.breath * 2.2) * 0.02;
  const pitch = pitchG + rear * 1.05 - crouch * 0.12 + (P.headDown ?? 0) * 0.08 - lunge * 0.1;
  m.body.copy(m.root).multiply(m.tmp.makeTranslation(0, hipY + bob, L * 0.32)).multiply(m.tmp2.makeRotationX(pitch)).multiply(m.tmp.makeTranslation(0, 0, -L * 0.32));
  m.part.copy(m.body).multiply(m.tmp.makeScale(1 + (breathe - 1) * 0.5, breathe, 1));
  const tint = P.tint ?? m.white;
  herd.put('body', m.part, tint);
  // head: forward and up of the body, looking (yaw), down to graze or to charge, raised to listen
  const hd = P.headDown ?? 0, look = clamp(P.look ?? 0, -1.2, 1.2);
  m.part.copy(m.body).multiply(m.tmp.makeTranslation(0, D * 0.3 + K.neck * 0.6 * (1 - hd), -L * 0.5 - K.neck * 0.4))
    .multiply(m.tmp2.makeRotationY(look + A.headX * 0.6));
  m.part.multiply(m.tmp.makeRotationX(-hd * 0.9 + (P.headUp ?? 0) * 0.4 + Math.sin(ph * 2) * 0.05 * move - rear * 0.6));
  herd.put('head', m.part, tint);
  // legs: front pair at the shoulders, hind at the hips; a trot (diagonal pairs) blending to a gallop (pairs)
  const legs = [[-1, -1, 0], [1, -1, 0.5], [-1, 1, 0.5], [1, 1, 0]];
  const lu = leg * 0.5;
  for (let i = 0; i < 4; i++) {
    const [sx, fz, off] = legs[i], front = fz < 0;
    const o = (1 - gal) * off + gal * (front ? (sx < 0 ? 0 : 0.12) : (sx < 0 ? 0.5 : 0.62));
    const a = ph + o * TAU;
    let swing = Math.sin(a) * (0.45 + 0.35 * gal) * move, knee = Math.max(0, Math.cos(a)) * (0.9 + 0.4 * gal) * move;
    if (front && rear > 0) { swing = swing * (1 - rear) - rear * 1.25 + Math.sin(t * 9 + i) * 0.15 * rear; knee = knee * (1 - rear) + rear * 1.1; }
    if (!front && rear > 0) { swing = swing * (1 - rear) + rear * 1.05; }
    if (front && i === 1 && (P.paw ?? 0) > 0) { const pw = Math.sin(t * 9); swing = swing * (1 - P.paw) + P.paw * (0.25 + 0.35 * pw); knee += P.paw * Math.max(0, -pw) * 1.1; }
    if (crouch > 0) { knee += crouch * 1.0; swing += crouch * (front ? -0.5 : 0.6); }
    if (lunge > 0) { swing += lunge * (front ? -0.9 : 0.8); knee *= 1 - lunge * 0.7; }
    if (fall > 0) { swing = swing * (1 - fall) + fall * (front ? -0.25 : 0.25); knee *= 1 - fall; }
    // the hip's place on the body, and the leg turned from the body's pitch back toward the vertical (so a reared
    // bear stands on its hind legs, not on its heels)
    m.part.copy(m.body).multiply(m.tmp.makeTranslation(sx * G * 0.62, -D * 0.2, (front ? -1 : 1) * L * 0.32)).multiply(m.tmp2.makeRotationX(-pitch * (front ? 0.5 : 1) + swing));
    herd.put('legU', m.part, tint);
    m.part.multiply(m.tmp.makeTranslation(0, -lu, 0)).multiply(m.tmp2.makeRotationX(front ? -knee : knee));
    herd.put('legL', m.part, tint);
  }
  // tail: three pieces from the rump, raised or tucked, swaying, lashing
  const lash = P.lash ?? 0, tl = K.tail / 3;
  m.part.copy(m.body).multiply(m.tmp.makeTranslation(0, D * 0.15, L * 0.48));
  const up = (P.tailUp ?? 0.25) + gal * 0.3;
  for (let k = 0; k < 3; k++) {
    const sway = A.tailX + Math.sin(t * (2.2 + lash * 9) + k * 0.9) * (0.1 + lash * 0.5) * (k + 1) * 0.6;
    m.part.multiply(m.tmp.makeRotationY(sway * 0.6)).multiply(m.tmp2.makeRotationX(k ? -0.25 + up * 0.25 : -0.6 + up));
    herd.put('tail', m.part, tint);
    m.part.multiply(m.tmp.makeTranslation(0, 0, tl));
  }
  // where the head and the body are, for the world's points: [x, y, z]
  m.v.set(0, D * 0.3, -L * 0.6).applyMatrix4(m.body);
  A.headAt = [m.v.x, m.v.y, m.v.z];
  m.v.set(0, 0, 0).applyMatrix4(m.body);
  A.bodyAt = [m.v.x, m.v.y, m.v.z];
}

// ---- the beasts that fight ------------------------------------------------------------------------------------------------

/**
 * A beast of a lair, drawn through its kind's herd. Its tells: the boar paws the ground with its head low and snorts;
 * the cat flattens into a crouch with its tail lashing; the bear rears up on its hind legs. Its strike: the boar
 * charges with its head down and tosses it up; the cat springs; the bear comes down on its fore paws.
 */
export function makeBeast(kit, C, K, kind) {
  const T = kit.T, Q = QUADS[kind];
  const A = quadState(Math.random());
  A.side = Math.random() < 0.5 ? -1 : 1;
  const P = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, tint: new T.Color(1, 1, 1) };
  const I = { body: [0, 0, 0], weak: [0, 0, 0], top: [0, 0, 0], r: Q.len * 0.7, seen: true, spheres: [] };
  let snortAt = 0, dustAt = 0, flash = 0;
  function update(S, t, dt) {
    const herd = C.herd(kind);
    const sp = strikePhaseOf(S, K);
    P.x = S.x; P.z = S.z; P.yaw = S.h; P.speed = S.u ?? 0;
    P.y = S.y ?? C.ground(S.x, S.z) ?? 0;
    const tgt = S.target;
    let look = 0;
    if (tgt && (S.act === 'notice' || S.act === 'chase' || sp.ph)) { look = ang(Math.atan2(-(tgt[0] - S.x), -(tgt[2] - S.z)) - S.h); }
    else if (S.act === 'idle') look = Math.sin(t * 0.4 + A.breath) * 0.6;
    P.look = look;
    P.headDown = 0; P.crouch = 0; P.rear = 0; P.lunge = 0; P.paw = 0; P.lash = 0; P.fall = 0; P.sink = 0; P.headUp = 0; P.tailUp = 0.25;
    if (S.act === 'idle') { P.headDown = Math.max(0, Math.sin(t * 0.21 + A.breath)) * (kind === 'urso' ? 0.5 : 0.9); }
    if (S.act === 'notice') {
      const u = clamp(S.at / 1.0, 0, 1);
      P.headUp = 0.6;
      if (kind === 'javali') { P.headDown = 0.6 * u; P.paw = u; }
      if (kind === 'onca') { P.crouch = 0.6 * u; P.lash = u; }
      if (kind === 'urso') { P.rear = Math.sin(Math.PI * clamp(S.at / 1.6, 0, 1)) * 0.9; }
      if (kind === 'javali' && t > snortAt) { snortAt = t + 0.7; C.fx.puff('dust', S.x - Math.sin(S.h) * Q.len * 0.7, P.y + 0.25, S.z - Math.cos(S.h) * Q.len * 0.7, { size: 0.35, life: 0.8 }); }
    }
    if (S.act === 'chase') { P.headDown = kind === 'javali' ? 0.5 : 0.15; P.tailUp = kind === 'onca' ? 0.1 : 0.6; }
    if (S.act === 'flee') { P.tailUp = -0.4; P.headDown = 0.2; }
    if (sp.ph === 'tell') {
      const u = ease(sp.u);
      if (kind === 'javali') { P.headDown = 0.7 + 0.3 * u; P.paw = 1; P.crouch = 0.3 * u; }
      if (kind === 'onca') { P.crouch = u; P.lash = 1; P.headDown = 0.2; }
      if (kind === 'urso') { P.rear = u; P.headUp = 0.5; }
    } else if (sp.ph === 'blow') {
      const u = sp.u;
      if (kind === 'javali') { P.lunge = Math.sin(Math.PI * u) ; P.headDown = 1 - 2 * u; P.headUp = u; }
      if (kind === 'onca') { P.lunge = Math.sin(Math.PI * u) * 1.2; P.crouch = 0; P.y += Math.sin(Math.PI * u) * 0.7; P.rear = 0.4 * Math.sin(Math.PI * u); }
      if (kind === 'urso') { P.rear = 1 - u; P.lunge = u * 0.5; }
      if (u > 0.6 && !S.burst) { S.burst = true; const fx = S.x - Math.sin(S.h) * Q.len, fz = S.z - Math.cos(S.h) * Q.len; C.fx.smoke(fx, P.y + 0.1, fz, 0.6, 'dust'); }
    } else if (sp.ph === 'recover') { P.lunge = 0.5 * (1 - ease(sp.u)); S.burst = false; }
    if (S.act === 'hurt') { flash = 1; }
    flash = Math.max(0, flash - dt * 4);
    if (S.act === 'dying' || S.act === 'dead') { const u = S.dieU ?? 1; P.fall = ease(u * 3); P.sink = seg(u, 0.55, 1) * Q.depth * 2.5; P.speed = 0; }
    P.tint.setRGB(1 + flash * 0.8, 1 + flash * 0.3, 1 + flash * 0.3).multiplyScalar(S.fade < 1 ? 0.6 + 0.4 * S.fade : 1);
    P.scale = 1;
    // dust kicked up at a gallop
    if ((S.u ?? 0) > 3 && t > dustAt) { dustAt = t + 0.12; C.fx.puff('dust', S.x + Math.sin(S.h) * Q.len * 0.4, P.y + 0.1, S.z + Math.cos(S.h) * Q.len * 0.4, { size: 0.5, life: 1 }); }
    quadPose(T, herd, A, P, t, dt);
    I.body = A.bodyAt; I.weak = A.headAt; I.top = [A.bodyAt[0], A.bodyAt[1] + Q.depth + 0.9, A.bodyAt[2]];
    I.spheres.length = 0; I.spheres.push([A.bodyAt[0], A.bodyAt[1], A.bodyAt[2], Math.max(Q.girth, Q.depth) * 1.2 + 0.15], [A.headAt[0], A.headAt[1], A.headAt[2], Q.head * 0.8]);
  }
  return { group: null, update, info: I, dispose() {} };
}
function strikePhaseOf(S, K) {
  if (S.strikeT == null) return { ph: null, u: 0 };
  const s = S.strikeT;
  if (s < K.tell) return { ph: 'tell', u: s / K.tell };
  if (s < K.tell + K.blow) return { ph: 'blow', u: (s - K.tell) / K.blow };
  if (s < K.tell + K.blow + K.recover) return { ph: 'recover', u: (s - K.tell - K.blow) / K.recover };
  return { ph: null, u: 0 };
}

// ---- the stone guardian ----------------------------------------------------------------------------------------------------

/** The guardian's parts: rough stone blocks (a torso with a rune, a head with two eye sockets, heavy arms and legs). */
export function guardianParts(kit) {
  const T = kit.T;
  const stone = (g, a = '#9a96a6', b = '#b4b0c0') => paintBy(kit, g, (x, y, z) => { const n = noise(Math.round(x * 6), Math.round(y * 6), Math.round(z * 6)); return n < 0.25 ? [shade(a, 0.85), shade(b, 0.85)] : n > 0.9 ? ['#6a8a5a', '#7a9a6a'] : [a, b]; });
  const blocky = (w, h, d) => { const g = new T.BoxGeometry(w, h, d, 2, 2, 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + (noise(p.getX(i), p.getY(i), p.getZ(i)) - 0.5) * 0.12; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } g.computeVertexNormals(); return g; };
  return {
    torso: kit.merge([stone(blocky(1.15, 1.0, 0.7).translate(0, 0.5, 0)), stone(blocky(0.8, 0.4, 0.55).translate(0, -0.1, 0)), painted(kit, [[new T.BoxGeometry(0.3, 0.3, 0.05), '#4a8aa0', '#5ab0d0', M(T, 0, 0.55, -0.36, 0, 0, Math.PI / 4)]])]),
    head: stone(blocky(0.55, 0.5, 0.5).translate(0, 0.25, 0), '#a8a4b4', '#c2becc'),
    armU: stone(blocky(0.36, 0.7, 0.36).translate(0, -0.35, 0)),
    armL: kit.merge([stone(blocky(0.34, 0.6, 0.34).translate(0, -0.3, 0)), stone(blocky(0.5, 0.42, 0.46).translate(0, -0.75, 0), '#8a8696', '#a4a0b0')]),
    legU: stone(blocky(0.4, 0.55, 0.42).translate(0, -0.27, 0)),
    legL: stone(blocky(0.42, 0.6, 0.5).translate(0, -0.3, -0.04)),
  };
}

export function makeGuardian(kit, C, K) {
  const T = kit.T;
  const I = { body: [0, 0, 0], weak: [0, 0, 0], top: [0, 0, 0], r: 1.4, seen: true, spheres: [] };
  const m = { root: new T.Matrix4(), t: new T.Matrix4(), r: new T.Matrix4(), p: new T.Matrix4(), b: new T.Matrix4(), v: new T.Vector3(), tint: new T.Color(1, 1, 1) };
  let phase = 0, wake = 0, raise = 0, slam = 0, crumble = 0, crumbled = false, flash = 0, stepAt = 0;
  const pieces = [];
  function update(S, t, dt) {
    const herd = C.herd('guardiao'), sp = strikePhaseOf(S, K), speed = S.u ?? 0;
    const gy = S.y ?? C.ground(S.x, S.z) ?? 0;
    const awake = S.act !== 'idle' && S.act !== 'roam' && S.act !== 'dead';
    wake += ((awake || S.act === 'roam' ? 1 : 0) - wake) * Math.min(1, dt * 1.5);
    let wR = 0, wS = 0;
    if (sp.ph === 'tell') wR = ease(sp.u); else if (sp.ph === 'blow') { wR = 1 - sp.u; wS = sp.u; } else if (sp.ph === 'recover') wS = 1 - sp.u;
    raise += (wR - raise) * Math.min(1, dt * 6); slam += (wS - slam) * Math.min(1, dt * 14);
    phase += dt * speed * 1.6;
    if (S.act === 'hurt') flash = 1;
    flash = Math.max(0, flash - dt * 3);
    const dying = S.act === 'dying' || S.act === 'dead';
    // the crumble: it breaks into its stones once, they fall and lie, and a cloud of dust goes up
    if (dying && !crumbled && (S.dieU ?? 0) > 0.05) {
      crumbled = true;
      for (let i = 0; i < 14; i++) C.fx.chunk('stone', S.x + (Math.random() - 0.5) * 1.2, gy + 0.4 + Math.random() * 2.2, S.z + (Math.random() - 0.5) * 1.2, { scale: 0.6 + Math.random() * 0.9, life: 5 + Math.random() * 3, vy: Math.random() * 2 });
      for (let i = 0; i < 6; i++) C.fx.chunk('pebble', S.x, gy + 1.5, S.z, { life: 4 });
      C.fx.smoke(S.x, gy + 0.6, S.z, 2.2, 'stone');
    }
    if (!dying) crumbled = false;
    crumble = dying ? Math.min(1, (S.dieU ?? 0) * 6) : 0;
    if (crumble >= 1) { I.spheres.length = 0; return; }
    const sc = 1 - crumble;
    m.tint.setRGB(1 + flash, 1 + flash * 0.6, 1 + flash * 0.3);
    // a heavy walk: the body sways side to side, each step lands with a thud of dust
    const sway = Math.sin(phase) * 0.07 * Math.min(1, speed);
    if (speed > 0.3 && Math.sin(phase) * Math.sin(phase - dt * speed * 1.6) <= 0 && t > stepAt) { stepAt = t + 0.3; C.fx.puff('dust', S.x, gy + 0.1, S.z, { size: 0.6, life: 0.9 }); }
    m.root.makeRotationY(S.h).setPosition(S.x, gy, S.z).multiply(m.t.makeScale(sc, sc, sc));
    const asleep = 1 - wake;
    const hip = 1.15 - asleep * 0.45;
    // torso: leans back to raise the arms, forward into the slam; when asleep it sits low, head bowed
    m.b.copy(m.root).multiply(m.t.makeTranslation(0, hip, 0)).multiply(m.r.makeRotationZ(sway)).multiply(m.t.makeRotationX(raise * 0.3 - slam * 0.45 + asleep * 0.25));
    herd.put('torso', m.b, m.tint);
    m.p.copy(m.b).multiply(m.t.makeTranslation(0, 1.05, -0.05)).multiply(m.r.makeRotationX(asleep * 0.5 - raise * 0.2 + slam * 0.2));
    herd.put('head', m.p, m.tint);
    m.v.set(0, 0.25, -0.26).applyMatrix4(m.p);
    const eyeAt = [m.v.x, m.v.y, m.v.z];
    for (const sx of [-1, 1]) {
      const sw = Math.sin(phase + (sx > 0 ? Math.PI : 0)) * 0.4 * Math.min(1, speed);
      m.p.copy(m.b).multiply(m.t.makeTranslation(sx * 0.78, 0.85, 0)).multiply(m.r.makeRotationX(-sw - raise * 2.6 + slam * 1.9 - asleep * 0.2)).multiply(m.t.makeRotationZ(sx * (0.15 + raise * 0.1)));
      herd.put('armU', m.p, m.tint);
      m.p.multiply(m.t.makeTranslation(0, -0.7, 0)).multiply(m.r.makeRotationX(-0.3 - raise * 0.6 + slam * 0.2));
      herd.put('armL', m.p, m.tint);
      m.p.copy(m.root).multiply(m.t.makeTranslation(sx * 0.3, hip - 0.05, 0)).multiply(m.r.makeRotationX(sw * 0.8 + asleep * -1.3));
      herd.put('legU', m.p, m.tint);
      m.p.multiply(m.t.makeTranslation(0, -0.55, 0)).multiply(m.r.makeRotationX(Math.max(0, -sw) * 0.6 + asleep * 1.3));
      herd.put('legL', m.p, m.tint);
    }
    if (slam > 0.85 && !S.burst) { S.burst = true; const f = [-Math.sin(S.h), -Math.cos(S.h)]; C.fx.smoke(S.x + f[0] * 1.2, gy + 0.1, S.z + f[1] * 1.2, 1.4, 'dust'); for (let i = 0; i < 5; i++) C.fx.chunk('pebble', S.x + f[0] * 1.2, gy + 0.2, S.z + f[1] * 1.2, { life: 2 }); }
    if (!sp.ph) S.burst = false;
    // the eyes: dark asleep; lit as it wakes (the tell everyone reads); blazing in the tell
    C.eyes(eyeAt, S.h, (wake * 0.7 + raise * 0.8 + flash * 0.5) * sc, sc);
    I.body = [S.x, gy + hip + 0.5, S.z]; I.weak = [S.x - Math.sin(S.h) * 0.35, gy + hip + 0.55, S.z - Math.cos(S.h) * 0.35]; I.top = [S.x, gy + 3.4, S.z];
    I.spheres.length = 0; I.spheres.push([S.x, gy + hip + 0.5, S.z, 0.95], [eyeAt[0], eyeAt[1], eyeAt[2], 0.4]);
  }
  return { group: null, update, info: I, dispose() {} };
}

// ---- the bats of a cave ----------------------------------------------------------------------------------------------------

export function batParts(kit) {
  const T = kit.T;
  const wing = (sx) => {
    const g = new T.BufferGeometry();
    const v = [0, 0, -0.04, sx * 0.16, 0.02, -0.06, sx * 0.3, 0, 0.02, sx * 0.2, 0, 0.06, sx * 0.1, 0, 0.04, 0, 0, 0.06];
    g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
    g.setIndex(sx > 0 ? [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 5, 4] : [0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 5, 4, 0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);
    g.computeVertexNormals();
    kit.paint(g, '#3a2a3a', '#4a3a4e');
    return g;
  };
  return {
    body: painted(kit, [[new T.SphereGeometry(0.06, 6, 4).scale(0.8, 0.8, 1.3), '#2a2030', '#3a2c40'], [new T.ConeGeometry(0.025, 0.06, 3), '#2a2030', '#3a2c40', M(T, 0.03, 0.05, -0.05)], [new T.ConeGeometry(0.025, 0.06, 3), '#2a2030', '#3a2c40', M(T, -0.03, 0.05, -0.05)], [new T.SphereGeometry(0.012, 4, 3), '#ff4040', '#ff6050', M(T, 0.025, 0.02, -0.08)], [new T.SphereGeometry(0.012, 4, 3), '#ff4040', '#ff6050', M(T, -0.025, 0.02, -0.08)]]),
    wingL: wing(-1), wingR: wing(1),
  };
}

export function makeBats(kit, C, K) {
  const T = kit.T, N = 16;
  const I = { body: [0, 0, 0], weak: [0, 0, 0], top: [0, 0, 0], r: 2, seen: true, spheres: [] };
  const R0 = rnd(Math.random()), bats = Array.from({ length: N }, () => ({ a: R0() * TAU, b: R0() * TAU, r: 0.6 + R0() * 1.6, sp: 2 + R0() * 2.5, fl: R0() * TAU, y: R0() * 1.4, p: null, fall: 0, vy: 0, scat: [R0() - 0.5, R0() - 0.5] }));
  const m = { a: new T.Matrix4(), w: new T.Matrix4(), t: new T.Matrix4(), q: new T.Quaternion(), e: new T.Euler(0, 0, 0, 'YXZ'), v: new T.Vector3(), s: new T.Vector3(1, 1, 1), tint: new T.Color(1, 1, 1) };
  let tight = 0, dive = 0, lift = 0, cx = 0, cy = 0, cz = 0, init = false;
  function update(S, t, dt) {
    const herd = C.herd('morcegos'), sp = strikePhaseOf(S, K);
    const gy = S.y ?? C.ground(S.x, S.z) ?? 0;
    let wT = S.act === 'idle' ? 0.6 : S.act === 'notice' ? 0.3 : 0, wD = 0, wL = S.act === 'idle' ? 2.2 : S.act === 'notice' ? 3.2 : 2;
    if (sp.ph === 'tell') { wT = 1; wL = 3.4; } else if (sp.ph === 'blow') { wT = 0.6; wD = Math.sin(Math.PI * sp.u); }
    if (S.act === 'flee') { wT = -1; wL = 6; }
    tight += (wT - tight) * Math.min(1, dt * 5); dive += (wD - dive) * Math.min(1, dt * 12); lift += (wL - lift) * Math.min(1, dt * 2);
    const tg = S.target;
    const tx = S.x + (tg ? (tg[0] - S.x) * dive : 0), tz = S.z + (tg ? (tg[2] - S.z) * dive : 0), ty = gy + lift - (tg ? dive * (lift - 1.2) : 0);
    if (!init) { cx = tx; cy = ty; cz = tz; init = true; }
    const k = Math.min(1, dt * 4); cx += (tx - cx) * k; cy += (ty - cy) * k; cz += (tz - cz) * k;
    const dying = S.act === 'dying' || S.act === 'dead', du = S.dieU ?? 0;
    let n = 0;
    for (const B of bats) {
      B.a += dt * B.sp * (1 + tight * 0.6); B.fl += dt * (14 + B.sp * 3);
      const rr = B.r * (1 - 0.65 * Math.max(0, tight)) * (1 + Math.max(0, -tight) * 3);
      let x = cx + Math.cos(B.a) * rr + Math.sin(t * 0.7 + B.b) * 0.3, y = cy + B.y * 0.6 + Math.sin(B.a * 1.7 + B.b) * 0.35, z = cz + Math.sin(B.a) * rr;
      if (dying) {
        if (!B.p) { B.p = [x, y, z]; B.vy = 0; }
        B.p[0] += B.scat[0] * dt * 5; B.p[2] += B.scat[1] * dt * 5; B.p[1] += (B.vy += (n % 3 === 0 ? -6 : 3) * dt) * dt;
        [x, y, z] = B.p;
        if (du > 0.6) continue;
      } else B.p = null;
      const yaw = Math.atan2(-(-Math.sin(B.a)), -(Math.cos(B.a))) + (B.sp > 0 ? 0 : Math.PI);
      m.e.set(Math.sin(B.fl) * 0.2, yaw, Math.sin(B.a * 2) * 0.3); m.q.setFromEuler(m.e); m.v.set(x, y, z);
      const sc = 2.2 * (dying ? 1 - du : 1);
      m.a.compose(m.v, m.q, m.s.set(sc, sc, sc));
      herd.put('body', m.a, m.tint);
      const fl = Math.sin(B.fl) * 1.1;
      m.w.copy(m.a).multiply(m.t.makeRotationZ(fl)); herd.put('wingR', m.w, m.tint);
      m.w.copy(m.a).multiply(m.t.makeRotationZ(-fl)); herd.put('wingL', m.w, m.tint);
      n++;
    }
    I.body = [cx, cy, cz]; I.weak = [cx, cy, cz]; I.top = [cx, cy + 1.4, cz];
    I.spheres.length = 0; I.spheres.push([cx, cy, cz, 1.6]);
  }
  return { group: null, update, info: I, dispose() {} };
}
