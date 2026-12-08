// The core of the active body: rigid bodies held by joints, driven toward a pose by PD controllers, on a floor and among boxes. Position-based
// (XPBD with small steps: one pass of the constraints per step of 1/240 s, the velocity read back from the places), with nothing random and no clock:
// the same inputs give the same run, bit for bit. Game-independent and without three: plain numbers and Float64Arrays.
//
// The frame of a body: its turn `q` is the turn FROM THE REST POSE (identity = as the skeleton stands at rest with the model's axes on the world's),
// so every point of a body is given where it is at rest (metres, the model's frame: +Y up) and the turn of a joint is simply parent^-1 * child,
// which is how joints.js reads a bone's angles: the ranges of a joint here ARE the ranges the bones are held to.
//
//   const m = createCore({ bodies, joints, pairs, links?, h?, gravity? })
//     bodies  [{ name, mass, com: [x, y, z], axis?: [x, y, z], len?, r?, box?: [x, y, z], spheres: [{ p: [x, y, z], r, mu?, tag? }], capsules?: [{ id, a, b, r }] }]
//             `com` the centre of mass at rest; the inertia is a rod's along `axis` (length `len`, radius `r`) or a box's (`box`: the three sides)
//             `spheres` what touches the world (at rest, the model's frame); `capsules` what touches the other bodies' (a body may carry more than one)
//     joints  [{ name, parent, child (indices), at: [x, y, z], frame?: { d0, f, s, mir }, lim?: { fwd, side, twist } (degrees), kp, kd, tmax }]
//             a ball joint at `at` (rest); `frame` and `lim` as joints.js has them; kp N m/rad, kd N m s/rad, tmax N m (the most its muscles give)
//     pairs   [[capsuleId, capsuleId]] capsules that may not be inside each other
//     maxTurn the fastest a body may turn (rad/s, default 18: a limb swung hard)
//   m.place(i, pos, quat, vel?, omega?)       put a body (world metres; quat [x, y, z, w])
//   m.target[j*4..]   the turn each joint is driven to (parent^-1 * child), m.strength[j] 0..1 how much of its kp and tmax it has now
//   m.world           { floor, boxes: [{ min: [x, z], max: [x, z], top }], mu, depen (m/s: how fast what starts inside a thing is let out of it, default 1.5) }
//   m.upright[k]      { body, q: [x, y, z, w], kp, tmax, on, axis? (not about it), only? (about it alone) } a body driven to a turn of the world (standing: bounded by what the feet can give)
//   m.links[k]        { a, la: [x, y, z] (local to a), b (-1: the world), lb: [x, y, z] (local to b, or world), rest, k (N/m), fmax (N), mode (0 both ways, 1 pushes only, 2 pulls only), kd, on, force (read back) }
//   m.step()          one step of h; m.t the time; m.pos, m.quat, m.vel, m.omega (Float64Arrays), m.touch (per sphere: 0 none, 1 floor, 2 top of a box, 3 side), m.torque (per joint, N m, of the last step)
//   m.com(out), m.momentum(), m.point(i, local, out), m.local(i, world, out), m.angles(j) -> { fwd, side, twist, over } degrees
const DEG = Math.PI / 180;

export function createCore(spec) {
  const WMAX = spec.maxTurn ?? 18;          // rad/s
  const h = spec.h ?? 1 / 240, G = spec.gravity ?? -9.81, B = spec.bodies, J = spec.joints, nb = B.length, nj = J.length;
  const pos = new Float64Array(nb * 3), quat = new Float64Array(nb * 4), vel = new Float64Array(nb * 3), omega = new Float64Array(nb * 3);
  const ppos = new Float64Array(nb * 3), pquat = new Float64Array(nb * 4), invM = new Float64Array(nb), invI = new Float64Array(nb * 6);       // (invI: xx, yy, zz, xy, xz, yz in the body's frame)
  const com0 = new Float64Array(nb * 3);
  for (let i = 0; i < nb; i++) {
    const b = B[i]; invM[i] = 1 / b.mass; quat[i * 4 + 3] = 1; pquat[i * 4 + 3] = 1;
    for (let k = 0; k < 3; k++) { com0[i * 3 + k] = b.com[k]; pos[i * 3 + k] = b.com[k]; }
    let ixx, iyy, izz, ixy = 0, ixz = 0, iyz = 0;
    if (b.box) { const [x, y, z] = b.box, m = b.mass / 12; ixx = 1 / (m * (y * y + z * z)); iyy = 1 / (m * (x * x + z * z)); izz = 1 / (m * (x * x + y * y)); }
    else {
      // a rod along `axis`: about it m r^2 / 2, across it m (3 r^2 + L^2) / 12 (no thinner than 5 cm: a limb that weighs nothing about its own axis spins at a touch)
      const r = Math.max(0.05, b.r ?? 0.06), L = b.len ?? 0.3, a = b.axis ?? [0, 1, 0], al = Math.hypot(a[0], a[1], a[2]) || 1, u = [a[0] / al, a[1] / al, a[2] / al];
      const ia = 1 / (b.mass * r * r / 2), it = 1 / (b.mass * (3 * r * r + L * L) / 12), d = ia - it;
      ixx = it + d * u[0] * u[0]; iyy = it + d * u[1] * u[1]; izz = it + d * u[2] * u[2]; ixy = d * u[0] * u[1]; ixz = d * u[0] * u[2]; iyz = d * u[1] * u[2];
    }
    invI.set([ixx, iyy, izz, ixy, ixz, iyz], i * 6);
  }
  // ---- small maths (no allocation in the step)
  const t3 = new Float64Array(3), u3 = new Float64Array(3), w3 = new Float64Array(3), a3 = new Float64Array(3), b3 = new Float64Array(3), c3 = new Float64Array(3), d3 = new Float64Array(3), q4 = new Float64Array(4), r4 = new Float64Array(4), s4 = new Float64Array(4);
  function rot(q, o, x, y, z, out) {
    const qx = q[o], qy = q[o + 1], qz = q[o + 2], qw = q[o + 3], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    out[0] = x + qw * tx + (qy * tz - qz * ty); out[1] = y + qw * ty + (qz * tx - qx * tz); out[2] = z + qw * tz + (qx * ty - qy * tx);
  }
  function rotInv(q, o, x, y, z, out) {
    const qx = -q[o], qy = -q[o + 1], qz = -q[o + 2], qw = q[o + 3], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    out[0] = x + qw * tx + (qy * tz - qz * ty); out[1] = y + qw * ty + (qz * tx - qx * tz); out[2] = z + qw * tz + (qx * ty - qy * tx);
  }
  /** out = I^-1 v for body i, in the world. */
  function iinv(i, x, y, z, out) {
    rotInv(quat, i * 4, x, y, z, t3);
    const o = i * 6, bx = invI[o] * t3[0] + invI[o + 3] * t3[1] + invI[o + 4] * t3[2], by = invI[o + 3] * t3[0] + invI[o + 1] * t3[1] + invI[o + 5] * t3[2], bz = invI[o + 4] * t3[0] + invI[o + 5] * t3[1] + invI[o + 2] * t3[2];
    rot(quat, i * 4, bx, by, bz, out);
  }
  function turn(i, wx, wy, wz) {
    const o = i * 4, qx = quat[o], qy = quat[o + 1], qz = quat[o + 2], qw = quat[o + 3];
    let nx = qx + 0.5 * (wx * qw + wy * qz - wz * qy), ny = qy + 0.5 * (wy * qw + wz * qx - wx * qz), nz = qz + 0.5 * (wz * qw + wx * qy - wy * qx), nw = qw + 0.5 * (-wx * qx - wy * qy - wz * qz);
    const l = Math.hypot(nx, ny, nz, nw) || 1; quat[o] = nx / l; quat[o + 1] = ny / l; quat[o + 2] = nz / l; quat[o + 3] = nw / l;
  }
  const qmul = (a, ao, b, bo, out, oo) => {
    const ax = a[ao], ay = a[ao + 1], az = a[ao + 2], aw = a[ao + 3], bx = b[bo], by = b[bo + 1], bz = b[bo + 2], bw = b[bo + 3];
    out[oo] = aw * bx + ax * bw + ay * bz - az * by; out[oo + 1] = aw * by - ax * bz + ay * bw + az * bx; out[oo + 2] = aw * bz + ax * by - ay * bx + az * bw; out[oo + 3] = aw * bw - ax * bx - ay * by - az * bz;
  };
  /** a^-1 * b */
  const qimul = (a, ao, b, bo, out, oo) => {
    const ax = -a[ao], ay = -a[ao + 1], az = -a[ao + 2], aw = a[ao + 3], bx = b[bo], by = b[bo + 1], bz = b[bo + 2], bw = b[bo + 3];
    out[oo] = aw * bx + ax * bw + ay * bz - az * by; out[oo + 1] = aw * by - ax * bz + ay * bw + az * bx; out[oo + 2] = aw * bz + ax * by - ay * bx + az * bw; out[oo + 3] = aw * bw - ax * bx - ay * by - az * bz;
  };
  /** a * b^-1 */
  const qmuli = (a, ao, b, bo, out, oo) => {
    const ax = a[ao], ay = a[ao + 1], az = a[ao + 2], aw = a[ao + 3], bx = -b[bo], by = -b[bo + 1], bz = -b[bo + 2], bw = b[bo + 3];
    out[oo] = aw * bx + ax * bw + ay * bz - az * by; out[oo + 1] = aw * by - ax * bz + ay * bw + az * bx; out[oo + 2] = aw * bz + ax * by - ay * bx + az * bw; out[oo + 3] = aw * bw - ax * bx - ay * by - az * bz;
  };
  /** The turn q (at o) as a vector: its axis times its angle, the short way round. */
  const rotvec = (q, o, out) => {
    let x = q[o], y = q[o + 1], z = q[o + 2], w = q[o + 3]; if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
    const s = Math.hypot(x, y, z); if (s < 1e-12) { out[0] = out[1] = out[2] = 0; return 0; }
    const a = 2 * Math.atan2(s, w), k = a / s; out[0] = x * k; out[1] = y * k; out[2] = z * k; return a;
  };
  // ---- the two corrections everything is made of (Mueller et al. 2020, "Detailed rigid body simulation with extended position based dynamics")
  /**
   * The point at `ra` of body a (from its centre, world) and the point at `rb` of body b are `c` too far apart along n (n from a to b): they are brought together, each by
   * its share (b = -1: the world, which does not move). `at` the compliance over h^2, `lmax` the most the multiplier may be. Returns the multiplier (force = it / h^2).
   */
  function fixPos(a, b, rax, ray, raz, rbx, rby, rbz, nx, ny, nz, c, at, lmax) {
    let wa = 0, wb = 0, ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0;
    if (a >= 0) { const cx = ray * nz - raz * ny, cy = raz * nx - rax * nz, cz = rax * ny - ray * nx; iinv(a, cx, cy, cz, u3); ax = u3[0]; ay = u3[1]; az = u3[2]; wa = invM[a] + cx * ax + cy * ay + cz * az; }
    if (b >= 0) { const cx = rby * nz - rbz * ny, cy = rbz * nx - rbx * nz, cz = rbx * ny - rby * nx; iinv(b, cx, cy, cz, u3); bx = u3[0]; by = u3[1]; bz = u3[2]; wb = invM[b] + cx * bx + cy * by + cz * bz; }
    const w = wa + wb + at; if (w < 1e-12) return 0;
    let l = c / w; if (l > lmax) l = lmax; else if (l < -lmax) l = -lmax;
    if (a >= 0) { const o = a * 3, m = invM[a] * l; pos[o] += nx * m; pos[o + 1] += ny * m; pos[o + 2] += nz * m; turn(a, ax * l, ay * l, az * l); }
    if (b >= 0) { const o = b * 3, m = invM[b] * l; pos[o] -= nx * m; pos[o + 1] -= ny * m; pos[o + 2] -= nz * m; turn(b, -bx * l, -by * l, -bz * l); }
    return l;
  }
  /** Body b is to be turned by the vector e (axis times angle) from where it is, against body a (-1: the world): each takes its share. Returns the multiplier (torque = it / h^2). */
  function fixAng(a, b, ex, ey, ez, at, lmax) {
    const th = Math.hypot(ex, ey, ez); if (th < 1e-9) return 0;
    const nx = ex / th, ny = ey / th, nz = ez / th; let wa = 0, wb = 0, ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0;
    if (a >= 0) { iinv(a, nx, ny, nz, u3); ax = u3[0]; ay = u3[1]; az = u3[2]; wa = nx * ax + ny * ay + nz * az; }
    if (b >= 0) { iinv(b, nx, ny, nz, u3); bx = u3[0]; by = u3[1]; bz = u3[2]; wb = nx * bx + ny * by + nz * bz; }
    const w = wa + wb + at; if (w < 1e-12) return 0;
    let l = th / w; if (l > lmax) l = lmax;
    if (a >= 0) turn(a, -ax * l, -ay * l, -az * l);
    if (b >= 0) turn(b, bx * l, by * l, bz * l);
    return l;
  }
  // ---- the joints
  const jA = new Int32Array(nj), jB = new Int32Array(nj), jla = new Float64Array(nj * 3), jlb = new Float64Array(nj * 3);
  const target = new Float64Array(nj * 4), strength = new Float64Array(nj).fill(1), torque = new Float64Array(nj);
  const jf = J.map((j) => (j.frame && j.lim ? { d0: j.frame.d0, f: j.frame.f, s: j.frame.s, mir: Boolean(j.frame.mir), lim: j.lim } : null));
  for (let j = 0; j < nj; j++) {
    const a = J[j].parent, b = J[j].child; jA[j] = a; jB[j] = b; target[j * 4 + 3] = 1;
    for (let k = 0; k < 3; k++) { jla[j * 3 + k] = J[j].at[k] - com0[a * 3 + k]; jlb[j * 3 + k] = J[j].at[k] - com0[b * 3 + k]; }
  }
  /** A joint's turn (parent^-1 * child) read as joints.js reads a bone: the tilts and the twist (radians), and the same turn brought inside the ranges (into `out`, if any of it is out). */
  function readJoint(j, out) {
    const F = jf[j]; qimul(quat, jA[j] * 4, quat, jB[j] * 4, q4, 0);
    let x = q4[0], y = q4[1], z = q4[2], w = q4[3];
    if (F.mir) { y = -y; z = -z; }
    if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
    const d = F.d0, tw = 2 * Math.atan2(x * d[0] + y * d[1] + z * d[2], w), st = Math.sin(tw / 2), ct = Math.cos(tw / 2);
    // swing = R * twist^-1
    r4[0] = -d[0] * st; r4[1] = -d[1] * st; r4[2] = -d[2] * st; r4[3] = ct; q4[0] = x; q4[1] = y; q4[2] = z; q4[3] = w; qmul(q4, 0, r4, 0, s4, 0);
    rotvec(s4, 0, a3);
    const tf = a3[0] * F.s[0] + a3[1] * F.s[1] + a3[2] * F.s[2], ts = -(a3[0] * F.f[0] + a3[1] * F.f[1] + a3[2] * F.f[2]);
    const twp = tw > Math.PI ? tw - 2 * Math.PI : tw < -Math.PI ? tw + 2 * Math.PI : tw, L = F.lim;
    const cf = Math.max(L.fwd[0] * DEG, Math.min(L.fwd[1] * DEG, tf)), cs = Math.max(L.side[0] * DEG, Math.min(L.side[1] * DEG, ts)), cw = Math.max(L.twist[0] * DEG, Math.min(L.twist[1] * DEG, twp));
    const over = Math.max(Math.abs(cf - tf), Math.abs(cs - ts), Math.abs(cw - twp));
    if (out) { out.fwd = tf; out.side = ts; out.twist = twp; out.over = over; out.cf = cf; out.cs = cs; out.cw = cw; }
    return over;
  }
  /** The turn (parent^-1 * child) that has these tilts and this twist, into out[oo..]. */
  function composeJoint(j, tf, ts, tw, out, oo) {
    const F = jf[j], vx = F.s[0] * tf - F.f[0] * ts, vy = F.s[1] * tf - F.f[1] * ts, vz = F.s[2] * tf - F.f[2] * ts, a = Math.hypot(vx, vy, vz);
    if (a > 1e-9) { const k = Math.sin(a / 2) / a; r4[0] = vx * k; r4[1] = vy * k; r4[2] = vz * k; r4[3] = Math.cos(a / 2); } else { r4[0] = r4[1] = r4[2] = 0; r4[3] = 1; }
    const st = Math.sin(tw / 2); s4[0] = F.d0[0] * st; s4[1] = F.d0[1] * st; s4[2] = F.d0[2] * st; s4[3] = Math.cos(tw / 2);
    qmul(r4, 0, s4, 0, out, oo);
    if (F.mir) { out[oo + 1] = -out[oo + 1]; out[oo + 2] = -out[oo + 2]; }
  }
  const JR = { fwd: 0, side: 0, twist: 0, over: 0, cf: 0, cs: 0, cw: 0 }, lim4 = new Float64Array(4), tq = new Float64Array(4), eq = new Float64Array(4);
  // ---- what touches: the spheres of each body against the world, the capsules against each other
  const SPH = []; B.forEach((b, i) => (b.spheres ?? []).forEach((s) => SPH.push({ body: i, l: [s.p[0] - com0[i * 3], s.p[1] - com0[i * 3 + 1], s.p[2] - com0[i * 3 + 2]], r: s.r, mu: s.mu ?? null, tag: s.tag ?? null })));
  const ns = SPH.length, touch = new Uint8Array(ns), sphMu = new Float64Array(ns).fill(-1), load = new Float64Array(ns), easing = new Uint8Array(ns); let eased = false;
  const CAP = []; B.forEach((b, i) => (b.capsules ?? []).forEach((c) => CAP.push({ id: c.id, body: i, la: c.a.map((v, k) => v - com0[i * 3 + k]), lb: c.b.map((v, k) => v - com0[i * 3 + k]), r: c.r })));
  const capOf = Object.fromEntries(CAP.map((c, i) => [c.id, i]));
  const pairs = (spec.pairs ?? []).map(([a, b]) => [capOf[a], capOf[b]]).filter(([a, b]) => a !== undefined && b !== undefined && CAP[a].body !== CAP[b].body);
  const world = { floor: 0, boxes: [], mu: 0.8, margin: 0 };
  const upright = [], links = [];
  const sres = new Float64Array(5), e1 = new Float64Array(6), e2 = new Float64Array(6);
  function segSeg(e, f, res) {
    const d1x = e[3] - e[0], d1y = e[4] - e[1], d1z = e[5] - e[2], d2x = f[3] - f[0], d2y = f[4] - f[1], d2z = f[5] - f[2], rx = e[0] - f[0], ry = e[1] - f[1], rz = e[2] - f[2];
    const a = d1x * d1x + d1y * d1y + d1z * d1z, ee = d2x * d2x + d2y * d2y + d2z * d2z, fq = d2x * rx + d2y * ry + d2z * rz;
    let s, t;
    if (a < 1e-12 && ee < 1e-12) { s = t = 0; } else if (a < 1e-12) { s = 0; t = Math.max(0, Math.min(1, fq / ee)); }
    else {
      const c = d1x * rx + d1y * ry + d1z * rz;
      if (ee < 1e-12) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
      else {
        const b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * ee - b * b;
        s = den > 1e-12 ? Math.max(0, Math.min(1, (b * fq - c * ee) / den)) : 0; t = (b * s + fq) / ee;
        if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -c / a)); } else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (b - c) / a)); }
      }
    }
    res[0] = s; res[1] = t; res[2] = e[0] + d1x * s - (f[0] + d2x * t); res[3] = e[1] + d1y * s - (f[1] + d2y * t); res[4] = e[2] + d1z * s - (f[2] + d2z * t);
  }
  /** A sphere of a body held out of the world along n by `depth`, and the sliding of its point over this step taken back as far as friction can (Coulomb: no more than mu times the push). */
  function contact(k, i, nx, ny, nz, depth, mu) {
    const s = SPH[k], o = i * 3;
    rot(quat, i * 4, s.l[0], s.l[1], s.l[2], a3);
    // (a part that was inside a thing when the run began (`easeIn`: a hand round a rail, a shoulder against a cupboard whose box is bigger than the thing) is let out of it
    // no faster than `world.depen` m/s, not shot out; what a step itself drives in comes out whole, as always. Once it is out it is a part like any other)
    if (easing[k]) { rot(pquat, i * 4, s.l[0], s.l[1], s.l[2], b3); const went = (pos[o] + a3[0] - ppos[o] - b3[0]) * nx + (pos[o + 1] + a3[1] - ppos[o + 1] - b3[1]) * ny + (pos[o + 2] + a3[2] - ppos[o + 2] - b3[2]) * nz, most = Math.max(0, -went) + (world.depen ?? 1.5) * h; if (depth > most) { depth = most; eased = true; } }
    const ln = fixPos(i, -1, a3[0], a3[1], a3[2], 0, 0, 0, nx, ny, nz, depth, 0, Infinity);
    load[k] += ln;
    // where the point was at the start of the step, and how far it has gone along the surface since
    rot(quat, i * 4, s.l[0], s.l[1], s.l[2], a3); rot(pquat, i * 4, s.l[0], s.l[1], s.l[2], b3);
    let dx = pos[o] + a3[0] - ppos[o] - b3[0], dy = pos[o + 1] + a3[1] - ppos[o + 1] - b3[1], dz = pos[o + 2] + a3[2] - ppos[o + 2] - b3[2];
    const dn = dx * nx + dy * ny + dz * nz; dx -= nx * dn; dy -= ny * dn; dz -= nz * dn;
    const dl = Math.hypot(dx, dy, dz); if (dl < 1e-10) return;
    fixPos(i, -1, a3[0], a3[1], a3[2], 0, 0, 0, -dx / dl, -dy / dl, -dz / dl, dl, 0, mu * Math.max(0, ln));
  }
  const api = {
    h, nb, nj, ns, pos, quat, vel, omega, target, strength, torque, touch, load, world, upright, links, bodies: B, joints: J, spheres: SPH, t: 0, steps: 0,
    index: Object.fromEntries(B.map((b, i) => [b.name, i])), jointIndex: Object.fromEntries(J.map((j, i) => [j.name, i])),
    mass: B.reduce((a, b) => a + b.mass, 0),
    place(i, p, q, v = null, w = null) {
      for (let k = 0; k < 3; k++) { pos[i * 3 + k] = p[k]; vel[i * 3 + k] = v ? v[k] : 0; omega[i * 3 + k] = w ? w[k] : 0; }
      const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; for (let k = 0; k < 4; k++) quat[i * 4 + k] = q[k] / l;
    },
    /** A point of a body (given at rest, the model's frame) where it is now in the world. */
    point(i, rest, out = [0, 0, 0]) { rot(quat, i * 4, rest[0] - com0[i * 3], rest[1] - com0[i * 3 + 1], rest[2] - com0[i * 3 + 2], d3); out[0] = pos[i * 3] + d3[0]; out[1] = pos[i * 3 + 1] + d3[1]; out[2] = pos[i * 3 + 2] + d3[2]; return out; },
    /** A point of the world as body i has it (local: from its centre, in its own axes). */
    local(i, p, out = [0, 0, 0]) { rotInv(quat, i * 4, p[0] - pos[i * 3], p[1] - pos[i * 3 + 1], p[2] - pos[i * 3 + 2], d3); out[0] = d3[0]; out[1] = d3[1]; out[2] = d3[2]; return out; },
    /** A local point of body i (from its centre) in the world. */
    world3(i, l, out = [0, 0, 0]) { rot(quat, i * 4, l[0], l[1], l[2], d3); out[0] = pos[i * 3] + d3[0]; out[1] = pos[i * 3 + 1] + d3[1]; out[2] = pos[i * 3 + 2] + d3[2]; return out; },
    /** The velocity of a point of the world carried by body i. */
    velAt(i, p, out = [0, 0, 0]) { const rx = p[0] - pos[i * 3], ry = p[1] - pos[i * 3 + 1], rz = p[2] - pos[i * 3 + 2], o = i * 3; out[0] = vel[o] + omega[o + 1] * rz - omega[o + 2] * ry; out[1] = vel[o + 1] + omega[o + 2] * rx - omega[o] * rz; out[2] = vel[o + 2] + omega[o] * ry - omega[o + 1] * rx; return out; },
    restLocal(i, rest) { return [rest[0] - com0[i * 3], rest[1] - com0[i * 3 + 1], rest[2] - com0[i * 3 + 2]]; },
    com(out = [0, 0, 0], vout = null) {
      let x = 0, y = 0, z = 0, vx = 0, vy = 0, vz = 0, M = 0;
      for (let i = 0; i < nb; i++) { const m = B[i].mass; M += m; x += pos[i * 3] * m; y += pos[i * 3 + 1] * m; z += pos[i * 3 + 2] * m; vx += vel[i * 3] * m; vy += vel[i * 3 + 1] * m; vz += vel[i * 3 + 2] * m; }
      out[0] = x / M; out[1] = y / M; out[2] = z / M; if (vout) { vout[0] = vx / M; vout[1] = vy / M; vout[2] = vz / M; }
      return out;
    },
    /** The energy of the bodies' movement and height (J): for the tests (nothing in the solver may make it grow by itself). */
    energy() {
      let e = 0;
      for (let i = 0; i < nb; i++) {
        const m = B[i].mass, o = i * 3; e += 0.5 * m * (vel[o] ** 2 + vel[o + 1] ** 2 + vel[o + 2] ** 2) - m * G * pos[o + 1];
        // (the turning: w . I w, with I from its inverse along w's own direction: enough for a test)
        const wl = Math.hypot(omega[o], omega[o + 1], omega[o + 2]); if (wl > 1e-9) { iinv(i, omega[o] / wl, omega[o + 1] / wl, omega[o + 2] / wl, w3); const k = (omega[o] * w3[0] + omega[o + 1] * w3[1] + omega[o + 2] * w3[2]) / wl; if (k > 1e-12) e += 0.5 * wl * wl / k; }
      }
      return e;
    },
    /** A push on a body at once: a change of velocity `dv` (m/s) of the whole of it, and `dw` (rad/s) of its turning. */
    kick(i, dv, dw = null) { for (let k = 0; k < 3; k++) { vel[i * 3 + k] += dv[k]; if (dw) omega[i * 3 + k] += dw[k]; } },
    /** An impulse (N s) on a body at a point of the world. */
    impulse(i, p, jv) {
      const o = i * 3, rx = p[0] - pos[o], ry = p[1] - pos[o + 1], rz = p[2] - pos[o + 2];
      vel[o] += jv[0] * invM[i]; vel[o + 1] += jv[1] * invM[i]; vel[o + 2] += jv[2] * invM[i];
      iinv(i, ry * jv[2] - rz * jv[1], rz * jv[0] - rx * jv[2], rx * jv[1] - ry * jv[0], w3); omega[o] += w3[0]; omega[o + 1] += w3[1]; omega[o + 2] += w3[2];
    },
    angles(j) { if (!jf[j]) return null; readJoint(j, JR); return { fwd: JR.fwd / DEG, side: JR.side / DEG, twist: JR.twist / DEG, over: JR.over / DEG }; },
    /** The turn of a joint (parent^-1 * child) that has these tilts and this twist (degrees), as joints.js reads them: for the poses the behaviours ask for. */
    jointQuat(j, fwd, side, twist, out = [0, 0, 0, 1]) { if (!jf[j]) { out[0] = out[1] = out[2] = 0; out[3] = 1; return out; } composeJoint(j, fwd * DEG, side * DEG, twist * DEG, tq, 0); out[0] = tq[0]; out[1] = tq[1]; out[2] = tq[2]; out[3] = tq[3]; return out; },
    /** Each joint's target taken from where the bodies are now (the pose he has is the pose he keeps). */
    holdPose() { for (let j = 0; j < nj; j++) qimul(quat, jA[j] * 4, quat, jB[j] * 4, target, j * 4); },
    step() {
      const hh = h * h;
      // ---- move
      for (let i = 0; i < nb; i++) {
        const o = i * 3, p = i * 4;
        ppos[o] = pos[o]; ppos[o + 1] = pos[o + 1]; ppos[o + 2] = pos[o + 2]; pquat[p] = quat[p]; pquat[p + 1] = quat[p + 1]; pquat[p + 2] = quat[p + 2]; pquat[p + 3] = quat[p + 3];
        vel[o + 1] += G * h;
        pos[o] += vel[o] * h; pos[o + 1] += vel[o + 1] * h; pos[o + 2] += vel[o + 2] * h;
        turn(i, omega[o] * h, omega[o + 1] * h, omega[o + 2] * h);
      }
      // ---- the muscles: each joint toward its target (soft: the compliance is 1 / kp), with no more than its torque
      for (let j = 0; j < nj; j++) {
        const s = strength[j], kp = J[j].kp * s; torque[j] = 0; if (!(kp > 1e-6)) continue;
        qmul(quat, jA[j] * 4, target, j * 4, tq, 0); qmuli(tq, 0, quat, jB[j] * 4, eq, 0); rotvec(eq, 0, c3);
        torque[j] = fixAng(jA[j], jB[j], c3[0], c3[1], c3[2], 1 / (kp * hh), J[j].tmax * Math.max(s, 0.15) * hh) / hh;
      }
      for (const u of upright) {
        if (!u.on || !(u.kp > 0)) { u.torque = 0; continue; }
        q4[0] = u.q[0]; q4[1] = u.q[1]; q4[2] = u.q[2]; q4[3] = u.q[3]; qmuli(q4, 0, quat, u.body * 4, eq, 0); rotvec(eq, 0, c3);
        if (u.axis) { const d = c3[0] * u.axis[0] + c3[1] * u.axis[1] + c3[2] * u.axis[2]; c3[0] -= u.axis[0] * d; c3[1] -= u.axis[1] * d; c3[2] -= u.axis[2] * d; }       // (not about this axis: standing up says nothing of which way he faces)
        if (u.only) { const d = c3[0] * u.only[0] + c3[1] * u.only[1] + c3[2] * u.only[2]; c3[0] = u.only[0] * d; c3[1] = u.only[1] * d; c3[2] = u.only[2] * d; }       // (about this axis alone: which way he faces, held by what his feet's grip can turn)
        u.torque = fixAng(-1, u.body, c3[0], c3[1], c3[2], 1 / (u.kp * hh), u.tmax * hh) / hh;
      }
      // ---- the pulls and the pushes between points (a leg that holds him up, a hand that reaches, a hand that holds on)
      for (const L of links) {
        L.force = 0; if (!L.on) continue;
        api.world3(L.a, L.la, a3); let bx, by, bz; if (L.b >= 0) { api.world3(L.b, L.lb, b3); bx = b3[0]; by = b3[1]; bz = b3[2]; } else { bx = L.lb[0]; by = L.lb[1]; bz = L.lb[2]; }
        const ax = a3[0], ay = a3[1], az = a3[2], dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz), c = d - L.rest;
        if (d < 1e-9 || (L.mode === 1 && c > 0) || (L.mode === 2 && c < 0)) continue;
        const oa = L.a * 3, ob = L.b * 3;
        L.force = fixPos(L.a, L.b, ax - pos[oa], ay - pos[oa + 1], az - pos[oa + 2], L.b >= 0 ? bx - pos[ob] : 0, L.b >= 0 ? by - pos[ob + 1] : 0, L.b >= 0 ? bz - pos[ob + 2] : 0, dx / d, dy / d, dz / d, c, 1 / (L.k * hh), L.fmax * hh) / hh;
      }
      // ---- the joints hold together, and stay inside what a joint does
      for (let j = 0; j < nj; j++) {
        const a = jA[j], b = jB[j];
        rot(quat, a * 4, jla[j * 3], jla[j * 3 + 1], jla[j * 3 + 2], a3); rot(quat, b * 4, jlb[j * 3], jlb[j * 3 + 1], jlb[j * 3 + 2], b3);
        const dx = pos[b * 3] + b3[0] - pos[a * 3] - a3[0], dy = pos[b * 3 + 1] + b3[1] - pos[a * 3 + 1] - a3[1], dz = pos[b * 3 + 2] + b3[2] - pos[a * 3 + 2] - a3[2], d = Math.hypot(dx, dy, dz);
        if (d > 1e-10) fixPos(a, b, a3[0], a3[1], a3[2], b3[0], b3[1], b3[2], dx / d, dy / d, dz / d, d, 0, Infinity);
        if (jf[j] && readJoint(j, JR) > 1e-4) {
          composeJoint(j, JR.cf, JR.cs, JR.cw, lim4, 0); qmul(quat, a * 4, lim4, 0, tq, 0); qmuli(tq, 0, quat, b * 4, eq, 0); rotvec(eq, 0, c3);
          fixAng(a, b, c3[0], c3[1], c3[2], 0, Infinity);
        }
      }
      // ---- the limbs out of the trunk and out of each other
      for (let k = 0; k < pairs.length; k++) {
        const ca = CAP[pairs[k][0]], cb = CAP[pairs[k][1]], a = ca.body, b = cb.body;
        rot(quat, a * 4, ca.la[0], ca.la[1], ca.la[2], a3); e1[0] = pos[a * 3] + a3[0]; e1[1] = pos[a * 3 + 1] + a3[1]; e1[2] = pos[a * 3 + 2] + a3[2];
        rot(quat, a * 4, ca.lb[0], ca.lb[1], ca.lb[2], a3); e1[3] = pos[a * 3] + a3[0]; e1[4] = pos[a * 3 + 1] + a3[1]; e1[5] = pos[a * 3 + 2] + a3[2];
        rot(quat, b * 4, cb.la[0], cb.la[1], cb.la[2], a3); e2[0] = pos[b * 3] + a3[0]; e2[1] = pos[b * 3 + 1] + a3[1]; e2[2] = pos[b * 3 + 2] + a3[2];
        rot(quat, b * 4, cb.lb[0], cb.lb[1], cb.lb[2], a3); e2[3] = pos[b * 3] + a3[0]; e2[4] = pos[b * 3 + 1] + a3[1]; e2[5] = pos[b * 3 + 2] + a3[2];
        segSeg(e1, e2, sres);
        const dist = Math.hypot(sres[2], sres[3], sres[4]), depth = ca.r + cb.r - dist; if (depth <= 0) continue;
        let nx = sres[2], ny = sres[3], nz = sres[4]; if (dist > 1e-6) { nx /= dist; ny /= dist; nz /= dist; } else { nx = 0; ny = 1; nz = 0; }
        const pax = e1[0] + (e1[3] - e1[0]) * sres[0], pay = e1[1] + (e1[4] - e1[1]) * sres[0], paz = e1[2] + (e1[5] - e1[2]) * sres[0], pbx = e2[0] + (e2[3] - e2[0]) * sres[1], pby = e2[1] + (e2[4] - e2[1]) * sres[1], pbz = e2[2] + (e2[5] - e2[2]) * sres[1];
        // (n points from b to a: a is moved along it, b against it)
        fixPos(a, b, pax - pos[a * 3], pay - pos[a * 3 + 1], paz - pos[a * 3 + 2], pbx - pos[b * 3], pby - pos[b * 3 + 1], pbz - pos[b * 3 + 2], nx, ny, nz, depth, 0, Infinity);
      }
      // ---- the world: the floor and the boxes (stood on if he is over their top, stopped by otherwise)
      const fl = world.floor, bxs = world.boxes, mg = world.margin ?? 0;
      for (let k = 0; k < ns; k++) {
        const s = SPH[k], i = s.body, o = i * 3, mu = sphMu[k] >= 0 ? sphMu[k] : s.mu ?? world.mu; touch[k] = 0; load[k] = 0; eased = false;
        rot(quat, i * 4, s.l[0], s.l[1], s.l[2], c3);
        let X = pos[o] + c3[0], Y = pos[o + 1] + c3[1], Z = pos[o + 2] + c3[2];
        for (let q = 0; q < bxs.length; q++) {
          const b = bxs[q], top = b.top ?? fl + 2.8, rb = s.r + mg;
          if (Y > top + rb || Y < fl - 0.5) continue;
          const lo0 = b.min[0] - rb, hi0 = b.max[0] + rb, lo1 = b.min[1] - rb, hi1 = b.max[1] + rb;
          if (X <= lo0 || X >= hi0 || Z <= lo1 || Z >= hi1) continue;
          const dxn = X - lo0, dxp = hi0 - X, dzn = Z - lo1, dzp = hi1 - Z, dy = top + rb - Y, m = Math.min(dxn, dxp, dzn, dzp, dy);
          if (m === dy) { contact(k, i, 0, 1, 0, dy, mu); touch[k] = 2; }
          else if (m === dxn) { contact(k, i, -1, 0, 0, dxn, mu * 0.6); touch[k] = 3; } else if (m === dxp) { contact(k, i, 1, 0, 0, dxp, mu * 0.6); touch[k] = 3; }
          else if (m === dzn) { contact(k, i, 0, 0, -1, dzn, mu * 0.6); touch[k] = 3; } else { contact(k, i, 0, 0, 1, dzp, mu * 0.6); touch[k] = 3; }
          rot(quat, i * 4, s.l[0], s.l[1], s.l[2], c3); X = pos[o] + c3[0]; Y = pos[o + 1] + c3[1]; Z = pos[o + 2] + c3[2];
        }
        if (Y < fl + s.r) { contact(k, i, 0, 1, 0, fl + s.r - Y, mu); if (!touch[k]) touch[k] = 1; }
        if (easing[k] && !eased) easing[k] = 0;
      }
      // ---- the velocities, from where everything went
      for (let i = 0; i < nb; i++) {
        const o = i * 3, p = i * 4;
        vel[o] = (pos[o] - ppos[o]) / h; vel[o + 1] = (pos[o + 1] - ppos[o + 1]) / h; vel[o + 2] = (pos[o + 2] - ppos[o + 2]) / h;
        qmuli(quat, p, pquat, p, q4, 0); const sg = q4[3] < 0 ? -2 / h : 2 / h; omega[o] = q4[0] * sg; omega[o + 1] = q4[1] * sg; omega[o + 2] = q4[2] * sg;
        // (no part of a body turns faster than a limb can be swung: what a hard contact or a joint snapping back would give it beyond that is taken off)
        const wl = Math.hypot(omega[o], omega[o + 1], omega[o + 2]); if (wl > WMAX) { const kk = WMAX / wl; omega[o] *= kk; omega[o + 1] *= kk; omega[o + 2] *= kk; }
      }
      // ---- the joints' own damping (kd: N m s / rad on the turning of the child against the parent), and the links'
      for (let j = 0; j < nj; j++) {
        const kd = J[j].kd * (0.35 + 0.65 * Math.min(1, strength[j])); if (!(kd > 0)) continue;
        const a = jA[j] * 3, b = jB[j] * 3, wx = omega[b] - omega[a], wy = omega[b + 1] - omega[a + 1], wz = omega[b + 2] - omega[a + 2], wl = Math.hypot(wx, wy, wz); if (wl < 1e-9) continue;
        const nx = wx / wl, ny = wy / wl, nz = wz / wl; iinv(jA[j], nx, ny, nz, a3); iinv(jB[j], nx, ny, nz, b3);
        const w = nx * (a3[0] + b3[0]) + ny * (a3[1] + b3[1]) + nz * (a3[2] + b3[2]); if (w < 1e-12) continue;
        const imp = wl * Math.min(kd * h, 1 / w);
        omega[a] += a3[0] * imp; omega[a + 1] += a3[1] * imp; omega[a + 2] += a3[2] * imp; omega[b] -= b3[0] * imp; omega[b + 1] -= b3[1] * imp; omega[b + 2] -= b3[2] * imp;
      }
      for (const L of links) {
        if (!L.on || !(L.kd > 0) || L.force === 0) continue;
        api.world3(L.a, L.la, a3); const pa = [a3[0], a3[1], a3[2]], va = api.velAt(L.a, pa, [0, 0, 0]); let pb, vb;
        if (L.b >= 0) { api.world3(L.b, L.lb, b3); pb = [b3[0], b3[1], b3[2]]; vb = api.velAt(L.b, pb, [0, 0, 0]); } else { pb = L.lb; vb = [0, 0, 0]; }
        const dx = pb[0] - pa[0], dy = pb[1] - pa[1], dz = pb[2] - pa[2], d = Math.hypot(dx, dy, dz); if (d < 1e-9) continue;
        const nx = dx / d, ny = dy / d, nz = dz / d, vr = (vb[0] - va[0]) * nx + (vb[1] - va[1]) * ny + (vb[2] - va[2]) * nz;
        // (an impulse along the link that takes a share of the speed they close or part at; shared by mass alone: enough for a damper)
        const wa = invM[L.a], wb = L.b >= 0 ? invM[L.b] : 0, imp = vr * Math.min(L.kd * h, 1 / (wa + wb)), oa = L.a * 3;
        vel[oa] += nx * imp * wa; vel[oa + 1] += ny * imp * wa; vel[oa + 2] += nz * imp * wa;
        if (L.b >= 0) { const ob = L.b * 3; vel[ob] -= nx * imp * wb; vel[ob + 1] -= ny * imp * wb; vel[ob + 2] -= nz * imp * wb; }
      }
      api.t += h; api.steps++;
    },
    /** The parts that are inside the floor or a box as the bodies lie now (deeper than `deep` metres) are marked to be eased out of it (see `contact`): for a run that starts from a pose read off a model. Returns how many. */
    easeIn(deep = 0.006) {
      const fl = world.floor, mg = world.margin ?? 0; let n = 0;
      for (let k = 0; k < ns; k++) {
        const s = SPH[k], i = s.body, o = i * 3; rot(quat, i * 4, s.l[0], s.l[1], s.l[2], c3);
        const X = pos[o] + c3[0], Y = pos[o + 1] + c3[1], Z = pos[o + 2] + c3[2]; let d = fl + s.r - Y;
        for (const b of world.boxes) { const top = b.top ?? fl + 2.8, rb = s.r + mg; if (Y > top + rb || Y < fl - 0.5) continue; d = Math.max(d, Math.min(X - b.min[0] + rb, b.max[0] + rb - X, Z - b.min[1] + rb, b.max[1] + rb - Z, top + rb - Y)); }
        easing[k] = d > deep ? 1 : 0; n += easing[k];
      }
      return n;
    },
    /** The friction of one sphere for now (-1: its own). */
    setMu(k, mu) { sphMu[k] = mu; },
  };
  return api;
}
