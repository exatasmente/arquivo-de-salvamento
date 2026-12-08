// The behaviours of a body on two legs, over the core (body-core.js): each reads the state of the body (centre of mass, its speed, the capture point, the feet's base, what
// touches, a wall in the way, the time since the blow) and writes targets and strengths of joints, and a selector gives each its weight by the situation. Nothing here
// knows a game: the roles of the bodies (which is the chest, which are the legs) and the poses come from the character's table.
//
// What is public in the literature and used here: PD targets per joint with a strength (the tone), the balance by the capture point x_cm + v_cm / w0 with w0 = sqrt(g / z_cm)
// (Pratt et al.): inside the feet's base he holds with ankle and hip, outside he steps to where the point will be when the foot lands, and when he has no more steps or a
// wall is there he goes down protected; a state machine with PD in the manner of SIMBICON; the arms and the swing foot led by forces between two parts of his own body
// (nothing pushes the whole of him: a muscle pulls one part against another).
//
//   const c = createHumanoid(core, roles, opts)
//     roles  { pelvis, chest, head, spine: [joint...], legs: [{ thigh, calf, foot, side }], arms: [{ upper, lower, hand, side }], poses: { name: { joint: [fwd, side, twist] } } }
//            (names of bodies; a joint has the name of the body it holds; `side` +1 his left, -1 his right)
//     opts   { floor, yaw, tone: [[t, k]...], maxSteps, blows: [{ t, dir: [x, y, z], impulse (N s), at: 'chest' | 'hips' | 'head', over (s) }], boxes, grabs: [{ a, b }],
//              pushes: [{ from, to (s), dir: [x, y, z], force (N) }] (what goes on pushing his trunk while he keeps his feet), ref (how he stands: see `reference`),
//              struggle: { from, away: [x, z], toward: [x, z] }, ankle (N m, the most the feet give to hold him up) }
//   c.control()   before each step of the core;  c.info  { steps, fallAt, groundedAt, recovered, vcm0, toneMin, headImpact, crowded, phase, mode, weights }
const outsideOf = (pt, pts) => {
  const seg = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dz) / l)) : 0; return Math.hypot(pt[0] - a[0] - dx * t, pt[1] - a[1] - dz * t); };
  if (!pts.length) return 1;
  if (pts.length === 1) return seg(pts[0], pts[0]);
  const srt = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const p of srt) { while (lo.length >= 2 && cr(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); }
  for (const p of [...srt].reverse()) { while (up.length >= 2 && cr(up.at(-2), up.at(-1), p) <= 0) up.pop(); up.push(p); }
  const h = lo.slice(0, -1).concat(up.slice(0, -1));
  if (h.length < 3) return h.length === 2 ? seg(h[0], h[1]) : seg(h[0], h[0]);
  let inside = true, best = Infinity;
  for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; if ((b[0] - a[0]) * (pt[1] - a[1]) - (b[1] - a[1]) * (pt[0] - a[0]) < 0) inside = false; best = Math.min(best, seg(a, b)); }
  return inside ? 0 : best;
};
/** The point of the segments between the points (all of them, pair by pair: enough for a few feet) nearest to pt; pt itself if it is inside their hull. */
const nearestIn = (pt, pts) => {
  if (outsideOf(pt, pts) === 0) return pt;
  let best = null, bd = Infinity;
  for (let i = 0; i < pts.length; i++) for (let j = i; j < pts.length; j++) { const a = pts[i], b = pts[j], dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dz) / l)) : 0, q = [a[0] + dx * t, a[1] + dz * t], d = Math.hypot(pt[0] - q[0], pt[1] - q[1]); if (d < bd) { bd = d; best = q; } }
  return best ?? pt;
};
/** The point furthest along the way from `a` (inside the hull of the points) toward `b` that is still inside it (within a centimetre): `b` itself when it is inside. */
const towardIn = (a, b, pts) => {
  if (outsideOf(b, pts) === 0) return b;
  let lo = 0, hi = 1; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (outsideOf([a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m], pts) < 0.004) lo = m; else hi = m; }
  return [a[0] + (b[0] - a[0]) * lo, a[1] + (b[1] - a[1]) * lo];
};
const sstep = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };

/**
 * How a body stands, read off a core put in the pose it stands in: what the behaviours hold him to (the turn of each joint, the height of the hips, how the chest and the
 * hips are turned, the length of each leg and the height of its ankle over the floor). A run that starts from another pose (the one he really had when he was struck:
 * body-run.js `ref`) is given this from a second core in the standing pose; without it, the pose the run starts in is how he stands.
 */
export function reference(core, roles, { floor = 0 } = {}) {
  const B = core.index, Jx = core.jointIndex, pelvis = B[roles.pelvis], chest = B[roles.chest], tmp = [0, 0, 0], tmp2 = [0, 0, 0];
  core.holdPose();
  const up0 = (i) => [core.quat[i * 4], core.quat[i * 4 + 1], core.quat[i * 4 + 2], core.quat[i * 4 + 3]];
  const legs = roles.legs.map((l) => { const foot = B[l.foot], ankle = core.restLocal(foot, l.end ?? core.joints[Jx[l.foot]].at), hip = core.restLocal(pelvis, core.joints[Jx[l.thigh]].at); core.world3(pelvis, hip, tmp); core.world3(foot, ankle, tmp2); return { len: Math.hypot(tmp[0] - tmp2[0], tmp[1] - tmp2[1], tmp[2] - tmp2[2]) * 1.04, y0: tmp2[1] - floor, hipY: tmp[1] }; });
  const q = core.quat, o = chest * 4, x = q[o], y = q[o + 1], z = q[o + 2], w = q[o + 3];
  return { home: Float64Array.from(core.target), chestQ: up0(chest), pelvisQ: up0(pelvis), z0: core.pos[pelvis * 3 + 1] - floor, hipUp: core.pos[pelvis * 3 + 1] - legs[0].hipY, legLen: legs.map((l) => l.len), y0: legs.map((l) => l.y0), up00: [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)] };
}

export function createHumanoid(core, roles, opts = {}) {
  // (the same template holds a body on four legs: `roles` with four legs, no arms, no head and no spine: createLegged below)
  const B = core.index, Jx = core.jointIndex, h = core.h, floor = opts.floor ?? 0, boxes = opts.boxes ?? [];
  const pelvis = B[roles.pelvis], chest = B[roles.chest], hasHead = roles.head !== undefined && roles.head !== null, head = hasHead ? B[roles.head] : chest, belly = B[roles.spine[1] ?? roles.spine[0]] ?? chest;
  const legs = roles.legs.map((l) => ({ ...l, thighJ: Jx[l.thigh], calfJ: Jx[l.calf], footJ: Jx[l.foot] ?? Jx[l.calf], foot: B[l.foot], thighB: B[l.thigh], spheres: core.spheres.map((s, k) => (s.body === B[l.foot] ? k : -1)).filter((k) => k >= 0), sole: core.spheres.map((s, k) => (s.body === B[l.foot] && s.tag !== 'ankle' && s.tag !== 'knee' ? k : -1)).filter((k) => k >= 0), ankle: core.restLocal(B[l.foot], l.end ?? core.joints[Jx[l.foot]].at), link: null }));       // (`end`: where the leg ends, for a leg with no foot of its own)
  const arms = roles.arms.map((a) => ({ ...a, upperJ: Jx[a.upper], lowerJ: Jx[a.lower], handJ: Jx[a.hand], hand: B[a.hand], upperB: B[a.upper], spheres: core.spheres.map((s, k) => (s.body === B[a.hand] ? k : -1)).filter((k) => k >= 0), link: null, grab: null }));
  const spine = roles.spine.map((n) => Jx[n]), headJ = hasHead ? Jx[roles.head] : -1;
  // (what of him lies on the floor when he is on his back: the spheres of his hips, his trunk, his head and his upper arms)
  const trunkB = new Set([pelvis, chest, head, ...roles.spine.map((n) => B[n]), ...arms.map((a) => a.upperB)]), trunkSph = core.spheres.map((s, k) => (trunkB.has(s.body) ? k : -1)).filter((k) => k >= 0);
  const tone = opts.tone ?? [[0, 1]], maxSteps = opts.maxSteps ?? 3, ANKLE = opts.ankle ?? 95, P = roles.poses ?? {};
  const blows = [...(opts.blows ?? [])].sort((a, b) => a.t - b.t), st = opts.struggle ?? null;
  const cm = [0, 0, 0], vcm = [0, 0, 0], tmp = [0, 0, 0], tmp2 = [0, 0, 0];
  const nj = core.nj, home = new Float64Array(nj * 4), want = new Float64Array(nj * 4), wantK = new Float64Array(nj), q4 = [0, 0, 0, 1];
  // (how he stands: the pose the run starts in, or the one it is told he stands in when it starts from the pose he really had; the targets start from where he is and are
  // eased to what is asked, so nothing jumps)
  const REF = opts.ref ?? reference(core, roles, { floor: opts.stand ?? floor });
  core.holdPose(); home.set(REF.home); want.set(home); wantK.fill(1);
  // he is held up by what the feet can give: a turn of the chest and of the hips toward how they stood, no stronger than the ankles and the hips are (and none with no foot down)
  const upChest = { body: chest, q: REF.chestQ, kp: 1400, tmax: 0, on: true, axis: [0, 1, 0] }, upPelvis = { body: pelvis, q: REF.pelvisQ, kp: 1400, tmax: 0, on: true, axis: [0, 1, 0] };
  // (and he goes on facing the way he faced: his feet's grip on the floor turns his hips back, with no more than that grip gives (about 60 N m for two feet): with the
  // legs following, nothing else held it, and he turned slowly on the spot, 30 degrees in 4 s, measured 2026-11-26)
  const upFace = { body: pelvis, q: REF.pelvisQ, kp: 500, tmax: 0, on: true, only: [0, 1, 0] };
  core.upright.push(upChest, upPelvis, upFace);
  // The floor's push on him while he is on his feet, by the template every balance controller of this kind uses (the linear inverted pendulum): the legs hold the hips at
  // their height (no more than a share over his weight, and lower as the feet get far from under him), and push him along the floor by M w0^2 (centre of mass - centre of
  // pressure), the centre of pressure being wherever under his feet serves best (the ankle strategy) and never outside them. It acts on the hips; a foot that is down is
  // held where it was planted (it carries him), a foot in the air is carried to where the step lands (a pull between the foot and the hips).
  const WEIGHT = core.mass * 9.81;
  for (const l of legs) {
    l.hip = core.restLocal(pelvis, core.joints[l.thighJ].at); core.world3(l.foot, l.ankle, tmp2); l.len = REF.legLen[legs.indexOf(l)];
    l.link = { a: l.foot, la: l.ankle, b: -1, lb: [tmp2[0], tmp2[1], tmp2[2]], rest: 0, k: 30000, fmax: 0.7 * WEIGHT, mode: 0, kd: 200, on: false, force: 0 }; core.links.push(l.link); l.pinned = false;
  }
  /** The floor under a point: the top of the highest tread it is over (a box marked `tread`: a step of a stair, a landing) that is no higher than `top`, or the floor. */
  const TREADS = boxes.filter((b) => b.tread);
  const groundAt = (x, z, top = Infinity) => { let g = floor; for (const b of TREADS) { const t = b.top; if (t > top || t <= g) continue; if (x > b.min[0] && x < b.max[0] && z > b.min[1] && z < b.max[1]) g = t; } return g; };
  /** The floor he is on now: what his planted feet stand on, or what is under the middle of him (no higher than his hips). With no treads about, the floor itself. */
  const groundNow = () => { if (!TREADS.length) return floor; let s = 0, n = 0; for (const l of legs) if (l.pinned) { s += l.link.lb[1] - l.y0; n++; } return n ? s / n : groundAt(cm[0], cm[2], core.pos[pelvis * 3 + 1] + 0.05); };
  let gnd = floor;
  const headGround = () => (TREADS.length ? groundAt(core.pos[head * 3], core.pos[head * 3 + 2], core.pos[head * 3 + 1] + 0.05) : floor);
  // (a foot is planted ON the floor under it: at the end of a step it is still coming down, and pinned where it was it stood on air, 12 to 20 cm up, measured 2026-11-26)
  const pin = (l) => { const L = l.link; if (!l.pinned) { core.world3(l.foot, l.ankle, tmp); L.lb = [tmp[0], groundAt(tmp[0], tmp[2], tmp[1] + 0.3) + l.y0, tmp[2]]; l.pinned = true; } L.b = -1; L.rest = 0; L.k = 30000; L.fmax = 0.7 * WEIGHT; L.kd = 200; L.on = true; };
  // (a foot in the air is carried by a pull between it and the hip it hangs from: see `swingPull`. It was a link from the foot to the place it was going to, held by the
  // hips THERE, at arm's length: 420 N at 0.8 m below the hips is 340 N m on them, more than what holds the trunk up, and a long step threw his trunk over, 4 to 52 degrees
  // in a third of a second, measured 2026-11-26)
  const carry = (l) => { l.link.on = false; l.pinned = false; l.carryWas = null; };
  const sv = [0, 0, 0], hv = [0, 0, 0], hp = [0, 0, 0];
  /** The foot in the air pulled toward where it is to be now (a spring and a damper on how far and how fast it is off its path), with no more than a leg swings with; the same pull, turned round, on the hips at that leg's joint. */
  const swingPull = (l, tx, ty, tz) => {
    anklePos(l, tmp); core.velAt(l.foot, tmp, sv); core.world3(pelvis, l.hip, hp);
    const was = l.carryWas, tvx = was ? (tx - was[0]) / h : sv[0], tvy = was ? (ty - was[1]) / h : sv[1], tvz = was ? (tz - was[2]) / h : sv[2]; l.carryWas = [tx, ty, tz];
    const K = opts.swingK ?? 4000, C = opts.swingC ?? 110, top = opts.swingForce ?? 420;
    let fx = K * (tx - tmp[0]) + C * (tvx - sv[0]), fy = K * (ty - tmp[1]) + C * (tvy - sv[1]), fz = K * (tz - tmp[2]) + C * (tvz - sv[2]); const fl = Math.hypot(fx, fy, fz); if (fl > top) { fx *= top / fl; fy *= top / fl; fz *= top / fl; }
    core.impulse(l.foot, tmp, [fx * h, fy * h, fz * h]); core.impulse(pelvis, hp, [-fx * h, -fy * h, -fz * h]);
  };
  const loose = (l) => { l.link.on = false; l.pinned = false; };
  for (const a of arms) {
    // (a hand that holds on to a rail or an edge: a pull on the hand, no stronger than a hand holds)
    a.link = { a: a.hand, la: [0, 0, 0], b: -1, lb: [0, 0, 0], rest: 0, k: 3000, fmax: 240, mode: 2, kd: 40, on: false, force: 0 }; core.links.push(a.link);
    // an arm that breaks a fall is a prop between the hand and the shoulder: it pushes them apart when the floor closes them, as hard as an arm that gives way under a load
    // can (a share of his weight each: PARAMETER), and takes the speed out as it folds
    const sh = core.joints[a.upperJ].at, hc = core.bodies[a.hand].com, el = core.joints[a.lowerJ].at, al = Math.hypot(el[0] - sh[0], el[1] - sh[1], el[2] - sh[2]) || 1; a.axis = [(el[0] - sh[0]) / al, (el[1] - sh[1]) / al, (el[2] - sh[2]) / al]; a.len = Math.hypot(hc[0] - sh[0], hc[1] - sh[1], hc[2] - sh[2]);
    a.strut = { a: a.hand, la: [0, 0, 0], b: chest, lb: core.restLocal(chest, sh), rest: a.len * 0.85, k: 9000, fmax: 0, mode: 1, kd: 500, on: false, force: 0 }; core.links.push(a.strut);
  }
  const info = { steps: 0, fallAt: null, groundedAt: null, recovered: null, vcm0: null, expected: opts.expected ?? null, toneMin: 1, headImpact: 0, crowded: false, phase: 'stand', mode: null, grabbed: null, weights: {} };
  const p0 = [core.pos[pelvis * 3], core.pos[pelvis * 3 + 1], core.pos[pelvis * 3 + 2]], z0 = REF.z0;
  info.crowded = boxes.some((b) => !b.tread && p0[0] > b.min[0] - 0.7 && p0[0] < b.max[0] + 0.7 && p0[2] > b.min[1] - 0.7 && p0[2] < b.max[1] + 0.7 && (b.top ?? 9) > floor + 0.4);
  const blocked = (x, z) => boxes.some((b) => !b.tread && x > b.min[0] - 0.15 && x < b.max[0] + 0.15 && z > b.min[1] - 0.15 && z < b.max[1] + 0.15 && (b.top ?? 9) > floor + 0.5);
    const NECK = hasHead ? (core.joints[Jx[roles.head]].tmax) / (opts.neckLever ?? 0.12) : 0;
  const HIPK = opts.hipGive ?? 0.2, HIP = opts.hip ?? 260, COPK = opts.cop ?? 1.5, KZ = opts.kz ?? 400, DZ = opts.dz ?? 40, sup = 1;
  const hipUp = REF.hipUp;
  let lean = 0, phase = 'stand', nextBlow = 0, active = [], swing = null, stepT = 0, stepFrom = null, stepTo = null, settle = 0, calm = 0, lastBlow = -9, fallDir = [0, 1], peakV = 0, wallT = null, supine = true, lastSwing = null, vStart = null, tilt0 = null, stepG = null, rest = 0, stepDir = [0, 1], stepSide = 0.11, lastCop = null;
  const dir0 = blows.length ? (() => { const d = blows[0].dir, l = Math.hypot(d[0], d[2]) || 1; return [d[0] / l, d[2] / l]; })() : [0, 1];
  /** A joint asked for a pose (tilts and twist in degrees, as joints.js reads them) with a share `k` of its strength. */
  const ask = (j, a, k) => { core.jointQuat(j, a[0], a[1], a[2], q4); want[j * 4] = q4[0]; want[j * 4 + 1] = q4[1]; want[j * 4 + 2] = q4[2]; want[j * 4 + 3] = q4[3]; wantK[j] = k; };
  /** A joint asked for the turn it has now (it follows what moves it; eased by the writing below, it resists what is fast). */
  const follow = (j, k) => { const a = core.joints[j].parent * 4, b = core.joints[j].child * 4, A = core.quat, ax = -A[a], ay = -A[a + 1], az = -A[a + 2], aw = A[a + 3], bx = A[b], by = A[b + 1], bz = A[b + 2], bw = A[b + 3], o = j * 4; want[o] = aw * bx + ax * bw + ay * bz - az * by; want[o + 1] = aw * by - ax * bz + ay * bw + az * bx; want[o + 2] = aw * bz + ax * by - ay * bx + az * bw; want[o + 3] = aw * bw - ax * bx - ay * by - az * bz; wantK[j] = k; };
  const UP = [0, 1, 0];
  const askHome = (j, k) => { for (let q = 0; q < 4; q++) want[j * 4 + q] = home[j * 4 + q]; wantK[j] = k; };
  /** A pose of the table laid on the joints it names: `mirror` the sides swapped (a pose is written for a fall to his left). */
  const pose = (name, k, only = null) => { const p = P[name]; if (!p) return; for (const [jn, a] of Object.entries(p)) { const j = Jx[jn]; if (j === undefined || (only && !only(jn))) continue; ask(j, a, (a[3] ?? 1) * k); } };
  const rehome = (js) => { for (const j of js) { const a = core.joints[j].parent, b = core.joints[j].child, A = core.quat, ax = -A[a * 4], ay = -A[a * 4 + 1], az = -A[a * 4 + 2], aw = A[a * 4 + 3], bx = A[b * 4], by = A[b * 4 + 1], bz = A[b * 4 + 2], bw = A[b * 4 + 3]; home[j * 4] = aw * bx + ax * bw + ay * bz - az * by; home[j * 4 + 1] = aw * by - ax * bz + ay * bw + az * bx; home[j * 4 + 2] = aw * bz + ax * by - ay * bx + az * bw; home[j * 4 + 3] = aw * bw - ax * bx - ay * by - az * bz; } };
  /** The upper arm asked to lie along a direction of the world (the shortest turn from how it lies now), the elbow nearly straight. */
  const aim = (a, d, kk) => { aimJoint(a.upperB, a.upperJ, a.axis, d, kk); ask(a.lowerJ, [15, 0, 0], kk); };
  /** A body asked to lie with its own axis (given at rest) along a direction of the world, by the shortest turn from how it lies now: written as the target of its joint. */
  const aimJoint = (body, joint, ax, d, kk) => {
    const dl = Math.hypot(d[0], d[1], d[2]) || 1, Q = core.quat, o = body * 4;
    // the arm's axis now: its axis at rest turned by its body
    const qx = Q[o], qy = Q[o + 1], qz = Q[o + 2], qw = Q[o + 3], tx = 2 * (qy * ax[2] - qz * ax[1]), ty = 2 * (qz * ax[0] - qx * ax[2]), tz = 2 * (qx * ax[1] - qy * ax[0]);
    const cx = ax[0] + qw * tx + (qy * tz - qz * ty), cy = ax[1] + qw * ty + (qz * tx - qx * tz), cz = ax[2] + qw * tz + (qx * ty - qy * tx), ex = d[0] / dl, ey = d[1] / dl, ez = d[2] / dl;
    // the shortest turn from c to e: axis c x e, w = 1 + c.e
    let rx = cy * ez - cz * ey, ry = cz * ex - cx * ez, rz = cx * ey - cy * ex, rw = 1 + cx * ex + cy * ey + cz * ez; const rl = Math.hypot(rx, ry, rz, rw); if (rl < 1e-6) return; rx /= rl; ry /= rl; rz /= rl; rw /= rl;
    // target of the arm in the world = r * q; of the joint = chest^-1 * that
    const wx = rw * qx + rx * qw + ry * qz - rz * qy, wy = rw * qy - rx * qz + ry * qw + rz * qx, wz = rw * qz + rx * qy - ry * qx + rz * qw, ww = rw * qw - rx * qx - ry * qy - rz * qz;
    const p = core.joints[joint].parent * 4, px = -Q[p], py = -Q[p + 1], pz = -Q[p + 2], pw = Q[p + 3], j = joint * 4;
    want[j] = pw * wx + px * ww + py * wz - pz * wy; want[j + 1] = pw * wy - px * wz + py * ww + pz * wx; want[j + 2] = pw * wz + px * wy - py * wx + pz * ww; want[j + 3] = pw * ww - px * wx - py * wy - pz * wz;
    wantK[joint] = kk;
  };
  const footDown0 = (l) => l.sole.some((k) => { core.world3(l.foot, core.spheres[k].l, tmp2); return tmp2[1] - core.spheres[k].r < groundAt(tmp2[0], tmp2[2], tmp2[1] + 0.1) + 0.06; });
  const footDown = (l) => l.spheres.some((k) => core.touch[k] === 1 || core.touch[k] === 2);
  const anklePos = (l, out) => core.world3(l.foot, l.ankle, out);
  /** The chest's own front and up, in the world (how he lies, which way he faces). */
  const chestAxes = () => axesOf(chest);
  const axesOf = (i) => { const q = core.quat, o = i * 4, x = q[o], y = q[o + 1], z = q[o + 2], w = q[o + 3]; return { front: [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)], left: [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)], up: [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)] }; };
  function beginFall(t, why) {
    phase = 'fall'; info.fallAt = t; info.why = why;
    const vl = Math.hypot(vcm[0], vcm[2]); fallDir = vl > 0.25 ? [vcm[0] / vl, vcm[2] / vl] : dir0;
    for (const l of legs) for (const k of l.spheres) core.setMu(k, -1);
    swing = null;
    const ax = axesOf(pelvis), f = [-ax.left[2], 0, ax.left[0]], fl = Math.hypot(f[0], f[2]) || 1, along = (fallDir[0] * f[0] + fallDir[1] * f[2]) / fl, left = (fallDir[0] * f[2] - fallDir[1] * f[0]) / fl;       // (+: the fall goes to his front; to his left)
    info.mode = blocked(cm[0] + fallDir[0] * 0.55, cm[2] + fallDir[1] * 0.55) ? 'wall' : along < -0.45 ? 'back' : along > 0.45 ? 'front' : left > 0 ? 'left' : 'right';
    tryGrab(t);
  }
  /** A hand takes hold of what is within reach (a rail, an edge: `grabs`, segments in the world): a pull on the hand, no stronger than a hand holds (up to 240 N). */
  function tryGrab(t) {
    if (!opts.grabs?.length || info.grabbed !== null) return;
    let best = null;
    for (const a of arms) {
      core.world3(a.upperB, [0, 0, 0], tmp);
      for (const g of opts.grabs) {
        const dx = g.b[0] - g.a[0], dy = g.b[1] - g.a[1], dz = g.b[2] - g.a[2], l = dx * dx + dy * dy + dz * dz, u = l ? Math.max(0, Math.min(1, ((tmp[0] - g.a[0]) * dx + (tmp[1] - g.a[1]) * dy + (tmp[2] - g.a[2]) * dz) / l)) : 0;
        const p = [g.a[0] + dx * u, g.a[1] + dy * u, g.a[2] + dz * u], d = Math.hypot(p[0] - tmp[0], p[1] - tmp[1], p[2] - tmp[2]);
        if (d < (opts.reach ?? 0.78) && (!best || d < best.d)) best = { a, p, d, g, u };
      }
    }
    if (!best) return;
    best.a.grab = { at: t, p: best.p, g: best.g, u: best.u }; best.a.link.lb = best.p; best.a.link.on = true; info.grabbed = { t, side: best.a.side, p: best.p }; info.pull = 0;
  }
  const up00 = REF.up00;
  /** The middle of the feet that stay on the floor (one foot, for a body on two legs), into out [x, ., z]. */
  const baseOf = (out) => { let x = 0, z = 0, n = 0; for (const l of legs) if (l !== swing) { anklePos(l, tmp); x += tmp[0]; z += tmp[2]; n++; } out[0] = x / (n || 1); out[1] = 0; out[2] = z / (n || 1); return out; };
  /**
   * Where the foot in the air is to land, `left` seconds from now: where the capture point will be by then, and a little beyond it (`stepOver`: the foot is narrow, and one
   * put down exactly on the point leaves the point on its edge: sideways he then needed another step, and another, measured 2026-11-26). The point runs away from the centre
   * of pressure under the foot he stands on, which the balance moves toward it as far as that foot reaches (the ankle's work): so it is taken from where that centre of
   * pressure is, not from the ankle. (Taken from the ankle, a push forwards and sideways sent the foot a long way forwards while the standing foot was already braking that
   * part of it: the foot landed ahead of a point that had stopped, the point was then behind his feet, and he stepped back, and forth, until he had no steps left.)
   * No further from where his hips will be than a leg reaches (`stride`), and beside the other foot, not on it.
   */
  const aimStep = (left, cp, w0) => {
    const b = baseOf(tmp2), from = lastCop ?? [b[0], b[2]], g = Math.exp(w0 * Math.max(0, left)), over = opts.stepOver ?? 0.08, d = stepDir;
    const tx = from[0] + (cp[0] - from[0]) * g + d[0] * over, tz = from[1] + (cp[1] - from[1]) * g + d[1] * over;
    const hx = cm[0] + vcm[0] * left, hz = cm[2] + vcm[2] * left; let rx = tx - hx, rz = tz - hz; const rl = Math.hypot(rx, rz) || 1, rch = Math.min(rl, opts.stride ?? 0.5); rx = rx / rl * rch; rz = rz / rl * rch;
    return [hx + rx - d[1] * stepSide, hz + rz + d[0] * stepSide];
  };
  const api = {
    info, legs, arms,
    control() {
      const t = core.t;
      if (vStart === null) { core.com(cm, vcm); vStart = [vcm[0], vcm[2]]; }          // (how he was going before anything struck him: the blow is read as what it adds to that)
      // ---- the blows: an impulse spread over a few hundredths of a second (a body is not hit in no time), on the chest, the hips or the head
      while (nextBlow < blows.length && blows[nextBlow].t <= t + 1e-9) { active.push({ ...blows[nextBlow], left: blows[nextBlow].over ?? 0.08 }); nextBlow++; lastBlow = t; calm = 0; }
      for (const b of active) {
        const over = b.over ?? 0.08, share = Math.min(h, b.left) / over, n = Math.hypot(b.dir[0], b.dir[1], b.dir[2]) || 1, jv = [b.dir[0] / n * b.impulse * share, b.dir[1] / n * b.impulse * share, b.dir[2] / n * b.impulse * share];
        const parts = b.at === 'feet' ? legs.flatMap((l) => [[l.foot, 0.6 / legs.length], [B[l.calf], 0.4 / legs.length]]) /* (his feet caught: a trip) */ : b.at === 'hips' ? [[pelvis, 0.7], [belly, 0.3]] : b.at === 'head' ? [[head, 0.5], [chest, 0.5]] : [[chest, 0.45], [belly, 0.2], [pelvis, 0.35]];       // (what hits him is as big as his trunk: the blow is on all of it, the chest first)
        for (const [i, k] of parts) core.impulse(i, [core.pos[i * 3], core.pos[i * 3 + 1], core.pos[i * 3 + 2]], [jv[0] * k, jv[1] * k, jv[2] * k]);
        b.left -= h;
      }
      if (active.length) active = active.filter((b) => b.left > 1e-9);
      // ---- what goes on pushing him (the thing that struck him stays on him and drives on): a force on his trunk, for as long as he keeps his feet
      if (opts.pushes) for (const p of opts.pushes) {
        if (t < p.from || t > p.to || phase === 'fall') continue;          // (while he is on his feet: once he goes over, the fall is his own)
        const n = Math.hypot(p.dir[0], p.dir[1], p.dir[2]) || 1, f = p.force * Math.min(1, (t - p.from) / 0.08) * h / n;
        for (const [i, k] of [[chest, 0.45], [belly, 0.2], [pelvis, 0.35]]) core.impulse(i, [core.pos[i * 3], core.pos[i * 3 + 1], core.pos[i * 3 + 2]], [p.dir[0] * f * k, p.dir[1] * f * k, p.dir[2] * f * k]);
      }
      // ---- the state
      let k = tone[tone.length - 1][1];
      for (let q = 1; q < tone.length; q++) if (t <= tone[q][0]) { const [t0, k0] = tone[q - 1], [t1, k1] = tone[q]; k = k0 + (k1 - k0) * Math.max(0, (t - t0) / (t1 - t0)); break; }
      info.toneMin = Math.min(info.toneMin, k);
      core.com(cm, vcm);
      const vh = Math.hypot(vcm[0], vcm[2]);
      if (blows.length && t - blows[0].t < 0.2 && t >= blows[0].t) { peakV = Math.max(peakV, Math.hypot(vcm[0] - vStart[0], vcm[2] - vStart[1])); info.vcm0 = peakV; }
      gnd = groundNow();
      const w0 = Math.sqrt(9.81 / Math.max(0.4, cm[1] - gnd)), cp = [cm[0] + vcm[0] / w0, cm[2] + vcm[2] / w0];
      // (the feet he stands on: the ones planted; a foot barely loaded flickers on and off the floor, so it is not asked of the contact)
      const down = legs.filter((l) => l !== swing && (phase === 'fall' ? footDown(l) : l.pinned)), pts = [];
      for (const l of down) for (const s of l.sole) { core.world3(l.foot, core.spheres[s].l, tmp); pts.push([tmp[0], tmp[2]]); }
      const dist = outsideOf(cp, pts);
      const ph = core.pos[pelvis * 3 + 1] - (phase === 'fall' && TREADS.length ? groundAt(core.pos[pelvis * 3], core.pos[pelvis * 3 + 2], core.pos[pelvis * 3 + 1] + 0.05) : gnd), ax = chestAxes(), tilt = Math.acos(Math.max(-1, Math.min(1, ax.up[0] * up00[0] + ax.up[1] * up00[1] + ax.up[2] * up00[2])));       // (how far the chest has gone over from how it stood)
      // ---- the selector
      if (phase === 'stand' || phase === 'step') {
        // (he has lost it: the hips too low, the trunk too far over, or the middle of him further from his feet than a leg can hold)
        // (with a foot in the air, where it is about to land counts: he is not over his feet's reach while the step that catches him is on its way)
        const reach = swing && stepTo ? [...pts, stepTo] : pts, nr = reach.length ? nearestIn([cm[0], cm[2]], reach) : null, off = nr ? Math.hypot(cm[0] - nr[0], cm[2] - nr[1]) : 0;
        if (tilt0 === null) tilt0 = tilt;          // (a run that starts from the pose he had may start bowed or turned: over is over from there)
        if (ph < 0.62 * z0 || (tilt > 0.9 && tilt > tilt0 + 0.35) || off > (opts.hang ?? 0.42) || (!down.length && phase === 'stand' && t > 0.2 && ph < 0.9 * z0)) beginFall(t, off > (opts.hang ?? 0.42) ? 'over' : 'lost');
      }
      if (phase === 'stand') {
        settle -= h;
        if (t > 0.03 && settle <= 0 && (dist > 0.12 || (dist > 0.05 && vh > 0.3))) {
          const dx = cp[0] - cm[0], dz = cp[1] - cm[2], dl = Math.hypot(dx, dz) || 1, far = blocked(cp[0], cp[1]) || blocked(cm[0] + dx / dl * 0.5, cm[2] + dz / dl * 0.5);
          if (info.steps >= maxSteps || far || down.length === 0) beginFall(t, far ? 'wall' : info.steps >= maxSteps ? 'steps' : 'air');
          else {
            // a step of stumbling: the foot that trails goes (not the same one twice running), to where the capture point will be when it lands
            const d = [dx / dl, dz / dl], score = (l) => { anklePos(l, tmp); return (tmp[0] - cm[0]) * d[0] + (tmp[2] - cm[2]) * d[1] + (l === lastSwing ? 0.5 : 0); };
            swing = legs.reduce((a, b) => (score(a) <= score(b) ? a : b)); lastSwing = swing;
            anklePos(swing, tmp); stepFrom = [tmp[0], tmp[2]]; stepG = tmp[1] - swing.y0; stepDir = d;
            // (beside the other foot, not on it: it keeps the side of it it was on)
            baseOf(tmp2); stepSide = (stepFrom[0] - tmp2[0]) * -d[1] + (stepFrom[1] - tmp2[2]) * d[0] < 0 ? -0.11 : 0.11;
            stepTo = aimStep(opts.stepTime ?? 0.24, cp, w0);
            stepT = 0; phase = 'step'; info.steps++;
            tryGrab(t);          // (stumbling, a hand goes to what is within reach: a rail, an edge)
            for (const s of swing.spheres) core.setMu(s, 0.02);
            carry(swing);
          }
        }
        // (he has held: slow, the point inside his feet, for a while)
        if (lastBlow > -1 && vh < 0.3 && dist < 0.02 && t - lastBlow > 0.35) { calm += h; if (calm > 0.4 && info.recovered === null) info.recovered = t; } else calm = 0;
      } else if (phase === 'step') {
        stepT += h; const T = opts.stepTime ?? 0.24, u = Math.min(1, stepT / T), e = u * u * (3 - 2 * u);
        // (where it is to land is worked again as he goes, until the foot is nearly there: the point moves as the standing foot works on it)
        if (u < 0.8) { const w0s = Math.sqrt(9.81 / Math.max(0.4, cm[1] - gnd)), to = aimStep(T - stepT, [cm[0] + vcm[0] / w0s, cm[2] + vcm[2] / w0s], w0s), kk = Math.min(1, h / 0.04); stepTo = [stepTo[0] + (to[0] - stepTo[0]) * kk, stepTo[1] + (to[1] - stepTo[1]) * kk]; }
        // (it lands on what is under where it lands: the floor, or a tread)
        const gTo = groundAt(stepTo[0], stepTo[1], core.pos[pelvis * 3 + 1] - 0.25), gFrom = stepG ?? floor;
        const tx = stepFrom[0] + (stepTo[0] - stepFrom[0]) * e, tz = stepFrom[1] + (stepTo[1] - stepFrom[1]) * e, ty = gFrom + (gTo - gFrom) * e + swing.y0 + (0.13 + Math.max(0, gTo - gFrom) * 0.5) * Math.sin(Math.PI * u);
        swingPull(swing, tx, ty, tz);
        // (the step is over when the foot is down: at the end of its arc it may still be a hand above the floor, and it is given a moment more to come down)
        anklePos(swing, tmp);
        if (u >= 1 && (tmp[1] - gTo - swing.y0 < 0.03 || stepT > T * 1.3)) { for (const s of swing.spheres) core.setMu(s, -1); loose(swing); pin(swing); swing = null; phase = 'stand'; settle = 0.1; }
      }
      // (down: his hips at the floor; or, gone over from a knee or caught on his shins, come to rest low with his hips still a hand off it)
      if (phase === 'fall' && info.groundedAt === null) { if (vh < 0.35 && Math.abs(vcm[1]) < 0.35 && ph < 0.56) rest += h; else rest = 0; }
      if (phase === 'fall' && info.groundedAt === null && (ph < (info.mode === 'wall' ? 0.42 : 0.34) || rest > 0.3) && t - info.fallAt > 0.15) { info.groundedAt = t; supine = info.mode === 'wall' || ax.front[1] > -0.5; /* (face down only if he really is: sitting bowed forward against a wall is not) */ info.prone = !supine; }
      // ---- the behaviours write what each joint is asked
      for (let j = 0; j < nj; j++) askHome(j, 1);
      const W = info.weights; W.balance = W.step = W.protect = W.brace = W.ground = W.grab = 0;
      let feet = 0;
      if (phase === 'stand' || phase === 'step') {
        W.balance = 1; W.step = phase === 'step' ? 1 : 0; feet = down.length / legs.length;
        // the legs he stands on: planted, and giving at the hip and the knee as the hips move over them (the trunk is held up against the world, by the hips)
        // (the template's push on the hips IS what the legs give: a leg that also pulled toward how it stood, as a spring, pushed him back off the foot he had just stepped
        // onto, harder than the template could answer, and he swung over his feet until he ran out of steps (measured 2026-11-26: after one step forward at 1 m/s his speed
        // went from +0.2 to -0.7 m/s). So the hip and the knee of a leg he stands on are asked for the turn they have (eased: they resist being moved fast and give to what
        // lasts), and the foot is kept flat on the floor whatever the shin does)
        for (const l of legs) if (l !== swing) { follow(l.thighJ, HIPK); follow(l.calfJ, 0.3); if (l.footJ !== l.calfJ) aimJoint(l.foot, l.footJ, UP, UP, 0.6); pin(l); }
        if (pts.length) {
          const bx = pts.reduce((a, p) => a + p[0], 0) / pts.length, bz = pts.reduce((a, p) => a + p[1], 0) / pts.length, pa = axesOf(pelvis), fx = -pa.left[2], fz = pa.left[0], e = (cp[0] - bx) * fx + (cp[1] - bz) * fz;
          // (the centre of pressure: beyond the capture point from the middle of his feet, as far as the feet reach: that brings the point back, when it can be brought back)
          // (as far that way as his feet reach, along the line from the middle of them: the nearest point of the feet to a place far outside them is a corner that may lie
          // across his way, and pressing there pushed him sideways out of a base that was long and thin (two feet far apart after a step), measured 2026-11-26)
          const cop = opts.copNearest ? nearestIn([cp[0] + (cp[0] - bx) * COPK, cp[1] + (cp[1] - bz) * COPK], pts) : towardIn(nearestIn([bx, bz], pts), [cp[0] + (cp[0] - bx) * COPK, cp[1] + (cp[1] - bz) * COPK], pts); lastCop = cop;
          // (the height the legs can hold the hips at: what it was, or what the leg reaches from the nearer foot)
          let zt = z0; { let dmin = Infinity; for (const l of down) { anklePos(l, tmp); core.world3(pelvis, l.hip, tmp2); dmin = Math.min(dmin, Math.hypot(tmp[0] - tmp2[0], tmp[2] - tmp2[2])); } const reach = Math.sqrt(Math.max(0.04, legs[0].len ** 2 - dmin * dmin)) + legs[0].y0 + hipUp; zt = Math.min(z0, reach); }
          const pz = core.pos[pelvis * 3 + 1] - gnd, vz = core.vel[pelvis * 3 + 1];
          const Fv = Math.max(0, Math.min(1.6 * WEIGHT, WEIGHT + core.mass * (KZ * (zt - pz) - DZ * vz))) * k * sup;
          let Fx = core.mass * w0 * w0 * (cm[0] - cop[0]) * k * sup, Fz = core.mass * w0 * w0 * (cm[2] - cop[1]) * k * sup; const Fh = Math.hypot(Fx, Fz), top = 0.8 * Fv; if (Fh > top) { Fx *= top / Fh; Fz *= top / Fh; }
          core.impulse(pelvis, [core.pos[pelvis * 3], core.pos[pelvis * 3 + 1], core.pos[pelvis * 3 + 2]], [Fx * h, Fv * h, Fz * h]);
          info.push = [Fx, Fv, Fz]; info.cop = [cop[0], cop[1]];
          lean += (Math.max(-5, Math.min(9, -e * 30)) - lean) * Math.min(1, h / 0.08);
        }
        if (Math.abs(lean) > 0.2) for (const j of spine) { core.jointQuat(j, lean, 0, 0, q4); const o = j * 4, hx = home[o], hy = home[o + 1], hz = home[o + 2], hw = home[o + 3]; want[o] = hw * q4[0] + hx * q4[3] + hy * q4[2] - hz * q4[1]; want[o + 1] = hw * q4[1] - hx * q4[2] + hy * q4[3] + hz * q4[0]; want[o + 2] = hw * q4[2] + hx * q4[1] - hy * q4[0] + hz * q4[3]; want[o + 3] = hw * q4[3] - hx * q4[0] - hy * q4[1] - hz * q4[2]; }
        // (the leg in the air goes where its foot is carried: its joints follow)
        if (swing) { follow(swing.thighJ, 0.15); follow(swing.calfJ, 0.15); if (swing.footJ !== swing.calfJ) aimJoint(swing.foot, swing.footJ, UP, UP, 0.3); }
        // (the arms go out a little against the way he is thrown: they are what he has to turn himself with)
        const sw = Math.min(1, vh / 1.5); if (sw > 0.05 && P.flail) { pose('flail', 1); arms.forEach((a) => { wantK[a.upperJ] = 0.5 + 0.3 * sw; wantK[a.lowerJ] = 0.5; }); }
      } else {
        const u = t - info.fallAt, s2 = sstep(0, 0.35, u), sA = sstep(0, 0.14, u), g = info.groundedAt === null ? 0 : sstep(0, 0.3, t - info.groundedAt), g2 = info.groundedAt === null ? 0 : sstep(0.35, 0.8, t - info.groundedAt);       // (the hips are down first; the trunk and the head come down after them, and the arms are still at work)
        // (the legs that held him let him down: what they push with goes in a third of a second, slower against a wall)
        for (const l of legs) loose(l);
        // (while a foot is still under him the hips go on holding the trunk up, as they did standing: the legs go from under him and he comes down hips first, the trunk and the head after)
        if (info.mode !== 'wall' && info.groundedAt === null && legs.some(footDown)) feet = opts.fallHold ?? 0.6;
        // (his back on a wall: the legs press him to it as they fold, and the trunk is kept up against it: he goes down sitting, not thrown back off it)
        if (info.mode === 'wall') { const up = info.groundedAt === null && legs.some(footDown); feet = up ? 0.7 : 0.55;       // (sitting, his hips still hold his trunk up against the wall)
          const F = WEIGHT * (up ? 0.22 : 0.12) * k * h; core.impulse(pelvis, [core.pos[pelvis * 3], core.pos[pelvis * 3 + 1], core.pos[pelvis * 3 + 2]], [fallDir[0] * F, 0, fallDir[1] * F]); }
        // (the legs that held him let him down: what they hold of his weight goes in a third of a second, slower with his back on a wall)
        if (info.groundedAt === null && legs.some(footDown)) { const side = info.mode === 'left' || info.mode === 'right', left = (1 - sstep(0, info.mode === 'wall' ? 1.3 : side ? (opts.sideDrop ?? 0.2) : 0.4, u)) * (info.mode === 'wall' ? 0.9 : side ? 0.5 : 0.75) * k, vz = core.vel[pelvis * 3 + 1]; core.impulse(pelvis, [core.pos[pelvis * 3], core.pos[pelvis * 3 + 1], core.pos[pelvis * 3 + 2]], [0, Math.max(0, WEIGHT * left - core.mass * 6 * Math.min(0, vz) * left) * h, 0]); }
        // (and only while the chest is still off the floor: with his back down, arms that went on pushing at the floor would turn him over)
        const high = sstep(0.3, 0.45, core.pos[chest * 3 + 1] - (TREADS.length ? groundAt(core.pos[chest * 3], core.pos[chest * 3 + 2], core.pos[chest * 3 + 1] + 0.05) : floor));
        // (the arms break the fall, they do not hold him up: once the hips are down they give way under the trunk and let it down, braking it. Measured 2026-11-26: held at
        // full strength they propped him on hands and feet, both shoulders at their most torque, the hips off the floor, and he tipped over onto his face within a second)
        const lower = info.groundedAt === null ? 1 : 1 - (opts.armYield ?? 0.8) * sstep(0, 0.25, t - info.groundedAt);
        { const give = (1 - g2) * sA * high * lower * k * (opts.arm ?? 1) * WEIGHT; for (const a of arms) { a.strut.fmax = give; a.strut.on = give > 1 && !a.grab; } }
        // (the struggle begins once he is down and the trunk has come to rest on the floor, not while the arms are still letting it down)
        const sFrom = st && info.groundedAt !== null ? Math.max(st.from, info.groundedAt + 0.7) : Infinity, struggling = t >= sFrom, sg = struggling ? sstep(0, 0.4, t - sFrom) : 0;
        W.protect = (1 - sg) * (info.mode === 'wall' ? 0 : 1); W.brace = (1 - sg) * (info.mode === 'wall' ? 1 : 0); W.ground = sg;
        if (!struggling) {
          // going down protected: the legs give way (they hold some, to sit him down), the trunk curls, the chin is tucked, the arms go to where the floor will be
          const name = info.mode === 'wall' ? 'slide' : info.mode === 'front' ? 'fall_front' : info.mode === 'back' ? 'fall_back' : 'fall_side';
          const mir = info.mode === 'right';
          const p = P[name] ?? {};
          for (const [jn0, a] of Object.entries(p)) {
            const jn = mir ? jn0.replace(/_([lr])$/, (m, s) => (s === 'l' ? '_r' : '_l')) : jn0, j = Jx[jn]; if (j === undefined) continue;
            const base = a[3] ?? 1, isLeg = /thigh|calf|foot/.test(jn);
            // (the legs: firm at first, then giving, slower against a wall; once down they hold what is left)
            const isTrunk = /spine/.test(jn);
            // (once his hips are down, the legs and the waist let go most of the fold that sat him down: held, it would sit him up again and fold him over his knees)
            const kk = isLeg ? base * (info.mode === 'wall' ? 1 - 0.55 * sstep(0.1, 1.3, u) : (1 - 0.5 * s2) * (1 - 0.8 * g)) : isTrunk && info.mode !== 'wall' ? base * (1 - 0.6 * g) : base;
            // (the arms that reached for the floor have done their work once the trunk is down: they come up before him, on his back, and are not left pressing the floor
            // behind him, which levers him over onto his face)
            if (/arm|hand/.test(jn) && info.mode !== 'wall' && g2 > 0) { const gp = supine ? P.guard?.[jn] : null; if (gp) { ask(j, gp, 0.3 + 0.4 * g2); continue; } }
            ask(j, mir && !/_[lr]$/.test(jn0) ? [a[0], -a[1], -a[2]] : a, kk);
            // (eased in from how he stood: no target jumps)
            if (s2 < 1) { const o = j * 4; let d = 0; for (let q = 0; q < 4; q++) d += want[o + q] * home[o + q]; const sgn = d < 0 ? -1 : 1; let l = 0; for (let q = 0; q < 4; q++) { want[o + q] = home[o + q] * sgn * (1 - s2) + want[o + q] * s2; l += want[o + q] ** 2; } l = Math.sqrt(l) || 1; for (let q = 0; q < 4; q++) want[o + q] /= l; }
          }
          // the arms go to where the floor will be: each is aimed (the upper arm, in the world) down and a little the way he falls, so that the hand lands under the shoulder
          // and the arm takes the load along itself; sideways, the arm of the side he falls to
          if (info.mode !== 'wall' && g2 < 1 && high > 0.05) for (const a of arms) {
            core.world3(a.upperB, [0, 0, 0], tmp); const side = (tmp[0] - core.pos[chest * 3]) * fallDir[0] + (tmp[2] - core.pos[chest * 3 + 2]) * fallDir[1];
            if ((info.mode === 'left' || info.mode === 'right') && side < 0) continue;
            const out = info.mode === 'left' || info.mode === 'right' ? 1.1 : 0.38;       // (sideways the hand goes well out: he comes down like a felled tree, and the hand has to be there before the head)
            aim(a, [fallDir[0] * out, -1, fallDir[1] * out], 1.3 * sA * lower);
          }
        } else {
          // on the floor, awake: the forearms before the face, pushing at what is on him, the legs kicking at it in turn, and getting away from it as the floor lets him; it tires
          // (in turns of 0.6 s: three shoves with both heels that take him away from it, then a kick at it with one leg, the other the next time. One heel at a time shoved
          // him round as much as along: he ended with his head toward it, measured 2026-11-26)
          const us = t - sFrom, tire = 0.35 + 0.65 * Math.exp(-us / 3.2), cyc = 0.6, turn = Math.floor(us / cyc), every = opts.kickEvery ?? 4, scoots = supine && info.mode !== 'wall' && Boolean(P.scoot_plant) /* (with his back against a wall there is nowhere to get to: he kicks) */, both = scoots && turn % every !== every - 1, leg = (scoots ? Math.floor(turn / every) : turn) % 2, phs = (us / cyc) % 1;
          // (and he keeps his feet toward it: as he lies, from his hips to his head, against the way that leads away from it (`struggle.away`); the heel of the side that
          // turns him back shoves the harder)
          let steer = 0; if (st.away) { const hx = core.pos[head * 3] - core.pos[pelvis * 3], hz = core.pos[head * 3 + 2] - core.pos[pelvis * 3 + 2], hl = Math.hypot(hx, hz) || 1, al = Math.hypot(st.away[0], st.away[1]) || 1; steer = Math.max(-1, Math.min(1, ((hx * st.away[1] - hz * st.away[0]) / (hl * al)) * (opts.scootSteer ?? 2))); }
          pose(supine ? (info.mode === 'wall' && P.guard_sit ? 'guard_sit' : 'guard') : 'crawl', sg * tire);
          let scooting = false, planted = false;
          legs.forEach((l, i) => {
            const kick = !both && i === leg, thrust = kick && phs > 0.3 && phs < 0.62;
            // (sitting up against something, the kick goes out level, at what is in front of him: a leg thrust down at the floor would stand him up)
            const sit = info.mode === 'wall' && chestAxes().up[1] > 0.6 && P.kick_out_sit;
            const a = supine ? (kick ? (thrust ? (sit ? P.kick_out_sit : P.kick_out) : (sit ? P.kick_in_sit ?? P.kick_in : P.kick_in)) : (sit ? P.kick_rest_sit ?? P.kick_rest : P.kick_rest)) : (kick ? P.crawl_push : P.crawl_pull);
            // (on his back, the leg that is not kicking gets him away from it: drawn up with the heel sliding, then straightened with the heel dug in, which shoves him along
            // the floor head first: the heel grips only while it pushes)
            if (supine && !kick && !sit && P.scoot_in && P.scoot_out && (both || (!P.scoot_plant && info.mode !== 'wall') || (info.mode === 'wall' && !P.scoot_plant))) {
              // (three parts: the heel drawn up sliding; the heel pressed into the floor, the knee still bent (`scoot_plant`: the hip pushes it down, which is what gives
              // it grip); then the knee straightened against it. Measured 2026-11-26: straightened in one go from where it was drawn up to, the leg went out through the air a
              // hand above the floor, its heel carrying nothing, and slid 25 cm toward the dog without moving him)
              const pA = opts.scootPlant ?? 0.4, pB = opts.scootShove ?? 0.55, push = phs > pA, shove = phs > pB, b = shove ? P.scoot_out : push ? P.scoot_plant ?? P.scoot_out : P.scoot_in;
              const sk = shove ? Math.max(opts.steerMin ?? 0.3, 1 + steer * l.side * (opts.steerSign ?? 1)) : 1;
              ask(l.thighJ, b.thigh, (b.thigh[3] ?? 1) * tire * sg); ask(l.calfJ, b.calf, Math.min(1, (b.calf[3] ?? 1) * sk) * tire * sg);
              for (const k2 of l.spheres) core.setMu(k2, push ? 0.97 : 0.06);
              scooting = shove; if (push) planted = true;
              return;
            }
            // (the leg that kicks is drawn up with its heel sliding too: gripping, it would pull him toward what he kicks at)
            for (const k2 of l.spheres) core.setMu(k2, supine && kick ? 0.06 : -1);
            if (!a) return;
            ask(l.thighJ, a.thigh, (a.thigh[3] ?? 1) * tire * sg); ask(l.calfJ, a.calf, (a.calf[3] ?? 1) * tire * sg);
          });
          // (as the heel shoves he takes his weight off his back: his hips and his shoulders slide for that moment, and grip again when it is over, so that what the shove
          // gains is kept. Measured 2026-11-26: with his back gripping the floor all the time (0.8 of some 540 N) one heel could not move him, and he crept toward the dog)
          if (trunkSph.length) for (const k2 of trunkSph) core.setMu(k2, scooting ? (opts.scootSlide ?? 0.3) : -1);
          // (and with his heels in the floor he turns himself to keep his feet toward it: a pair of pushes across him, one way at his chest and the other at his hips, no
          // more than his heels' grip turns him with (`floorTurn`, 60 N m: PARAMETER). Left to the shoves alone he came round by 90 degrees and more in 3 s, measured 2026-11-26)
          if (supine && planted && st.away) {
            const hx = core.pos[chest * 3] - core.pos[pelvis * 3], hz = core.pos[chest * 3 + 2] - core.pos[pelvis * 3 + 2], hl = Math.hypot(hx, hz) || 1, ax = hx / hl, az = hz / hl, al = Math.hypot(st.away[0], st.away[1]) || 1, wx = st.away[0] / al, wz = st.away[1] / al;
            const d = ax * wx + az * wz; let px = wx - ax * d, pz = wz - az * d; const pl = Math.hypot(px, pz);
            if (pl > 1e-3) { const F = Math.min(1, (d < 0 ? 1 : pl) * 2) * (opts.floorTurn ?? 60) / Math.max(0.2, hl) * tire * sg * h; px /= pl; pz /= pl; core.impulse(chest, [core.pos[chest * 3], core.pos[chest * 3 + 1], core.pos[chest * 3 + 2]], [px * F, 0, pz * F]); core.impulse(pelvis, [core.pos[pelvis * 3], core.pos[pelvis * 3 + 1], core.pos[pelvis * 3 + 2]], [-px * F, 0, -pz * F]); }
          }
          // (and his elbows go down into the floor beside him as his heels shove: he props himself on them, which is what takes the weight off his back)
          if (supine && planted && P.scoot_elbow) pose('scoot_elbow', sg * tire);
          else if (supine && P.shove) { const pu = (us / 1.2) % 1; if (pu > 0.55 && pu < 0.8) pose('shove', sg * tire); }
          else if (!supine && P.crawl_reach) { arms.forEach((a, i) => { const pa = ((us / 1.0) + i * 0.5) % 1, r = pa < 0.5 ? P.crawl_reach : P.crawl_drag; ask(a.upperJ, r.upper, tire * sg); ask(a.lowerJ, r.lower, tire * sg); for (const s of a.spheres) core.setMu(s, pa < 0.5 ? 0.1 : 0.97); }); }
        }
      }
      // down or going down, the head is kept off the floor whichever way he lies: the neck turns it toward straight up from the way the chest lies (chin tucked on his
      // back, head back on his front)
      if (phase === 'fall' && hasHead) { const cu = chestAxes().up; aimJoint(head, headJ, [0, 1, 0], [cu[0], cu[1] + 1.2, cu[2]], 1); }
      // (and the neck brakes it: near the floor and coming down fast, the neck pulls the head up against the chest with what a neck has, its torque over the length of the
      // lever, about 500 N: a force between the two, none on the whole of him)
      if (phase === 'fall' && hasHead) {
        const hy0 = core.pos[head * 3 + 1] - headGround(), vy = core.vel[head * 3 + 1], safe = opts.headSafe ?? 1.2;
        if (hy0 < 0.45 && vy < -safe) {
          const imp = Math.min(core.bodies[head].mass * (-vy - safe), NECK * k * h), hp = [core.pos[head * 3], core.pos[head * 3 + 1], core.pos[head * 3 + 2]];
          core.impulse(head, hp, [0, imp, 0]); core.impulse(chest, core.point(chest, core.joints[headJ].at, tmp), [0, -imp, 0]);
        }
      }
      // (a hand that holds on: the arm goes with it; it lets go when he is down or after a second and a half)
      for (const a of arms) if (a.grab) {
        // (the hand slides along the bar as he goes on: it is held to the bar, and along it it drags: the place it holds follows it a quarter of a metre behind; held to the one point it
        // took, the bar pulled him back as he passed it, measured in phase 2). What it pulls with is kept for the checks (`info.pull`, N, the most of it)
        const G0 = a.grab.g, gx = G0.b[0] - G0.a[0], gy = G0.b[1] - G0.a[1], gz = G0.b[2] - G0.a[2], gl = Math.hypot(gx, gy, gz) || 1; core.world3(a.hand, [0, 0, 0], tmp);
        const uh = Math.max(0, Math.min(1, ((tmp[0] - G0.a[0]) * gx + (tmp[1] - G0.a[1]) * gy + (tmp[2] - G0.a[2]) * gz) / (gl * gl))), slip = (opts.gripSlip ?? 0.25) / gl;
        if (Math.abs(uh - a.grab.u) > slip) { a.grab.u = uh - Math.sign(uh - a.grab.u) * slip; a.link.lb = [G0.a[0] + gx * a.grab.u, G0.a[1] + gy * a.grab.u, G0.a[2] + gz * a.grab.u]; }
        info.pull = Math.max(info.pull ?? 0, a.link.force);
      }
      for (const a of arms) if (a.grab) { W.grab = 1; wantK[a.upperJ] = 0.15; wantK[a.lowerJ] = 0.15; if (t - a.grab.at > (opts.hold ?? 1.5) || (info.groundedAt !== null && t - info.groundedAt > 0.3)) { a.link.on = false; a.grab = null; } }
      // ---- written to the core: each joint's target eased toward what is asked (no target jumps), its strength times the tone
      const ease = Math.min(1, h / 0.035);
      for (let j = 0; j < nj; j++) {
        const o = j * 4, T4 = core.target; let d = 0; for (let q = 0; q < 4; q++) d += T4[o + q] * want[o + q]; const sgn = d < 0 ? -1 : 1; let l = 0;
        for (let q = 0; q < 4; q++) { T4[o + q] += (want[o + q] * sgn - T4[o + q]) * ease; l += T4[o + q] ** 2; } l = Math.sqrt(l) || 1; for (let q = 0; q < 4; q++) T4[o + q] /= l;
        core.strength[j] += (wantK[j] * k - core.strength[j]) * Math.min(1, h / 0.02);
      }
      // (the head never has less than most of its neck: the chin stays tucked through the knock)
      if (hasHead) core.strength[headJ] = Math.max(core.strength[headJ], 0.85);
      upChest.tmax = ANKLE * feet * k; upPelvis.tmax = HIP * feet * k; upChest.on = upPelvis.on = feet > 0;
      upFace.tmax = (opts.grip ?? 60) * (phase === 'fall' ? 0 : feet) * k; upFace.on = upFace.tmax > 0;
      // ---- what the checks read
      const hy = core.pos[head * 3 + 1] - headGround(); if (hy < 0.24) info.headImpact = Math.max(info.headImpact, -core.vel[head * 3 + 1]);
      info.phase = phase; info.dist = dist; info.speed = vh; info.height = ph; info.tilt = tilt; info.feet = down.length;
    },
  };
  // (a foot that is on the floor carries him from the start; one that was in the air when the run began, in the pose he really had, comes down under where it is)
  legs.forEach((l, i) => { l.y0 = REF.y0[i]; if (footDown0(l)) pin(l); else if (opts.ref) { pin(l); } });
  return api;
}

/** The same behaviours for a body on any number of legs (a machine on four: no arms, no head of its own; its table gives the legs' ends). */
createHumanoid.reference = reference;
export const createLegged = createHumanoid;
