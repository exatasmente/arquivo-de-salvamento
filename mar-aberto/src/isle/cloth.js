// A sail's cloth: a grid of points over a triangle (luff, foot, leech), with a little weight, stitched to its
// neighbours (stretch springs, shear, and a weak bend so it is not limp), cut with a belly (its rest shape is not
// flat, so the wind can fill it either way), pinned where the sail is held (along the mast and the boom, at the
// head and the corners) and pushed panel by panel by the wind the boat feels. Verlet, a few constraint passes,
// stepped in fixed slices of 1/60 s. Purely for the eye: each device runs its own.
//
//   const c = createCloth(T, { nu, nv, rest(u, v) → [x, y, z], pinned(i, j) → bool, colour(u, v) → [golden, day] });
//   c.step(dt, { wind: [x, y, z] (in the cloth's frame, m/s), lift, luff, t, floor }, pinAt(i, j, out) → out);
//   c.geometry (positions and normals kept up to date)

export function createCloth(T, { nu, nv, rest, pinned, colour, iterations = 5, gravity = 0.9 }) {
  const W = nu + 1, H = nv + 1, N = W * H;
  const id = (i, j) => i * H + j;
  const p = new Float32Array(N * 3), q = new Float32Array(N * 3), r0 = new Float32Array(N * 3);
  const pin = new Uint8Array(N);
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const k = id(i, j), [x, y, z] = rest(i / nu, j / nv);
    p.set([x, y, z], k * 3); q.set([x, y, z], k * 3); r0.set([x, y, z], k * 3);
    pin[k] = pinned(i, j) ? 1 : 0;
  }
  // the stitches: [a, b, rest length, stiffness, stretch only?]
  const links = [];
  const link = (a, b, s, stretch) => {
    const dx = r0[a * 3] - r0[b * 3], dy = r0[a * 3 + 1] - r0[b * 3 + 1], dz = r0[a * 3 + 2] - r0[b * 3 + 2];
    links.push([a, b, Math.hypot(dx, dy, dz), s, stretch]);
  };
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    if (i < nu) link(id(i, j), id(i + 1, j), 1, true);
    if (j < nv) link(id(i, j), id(i, j + 1), 1, true);
    if (i < nu && j < nv) { link(id(i, j), id(i + 1, j + 1), 0.6, true); link(id(i + 1, j), id(i, j + 1), 0.6, true); }
    if (i < nu - 1) link(id(i, j), id(i + 2, j), 0.08, false);
    if (j < nv - 1) link(id(i, j), id(i, j + 2), 0.08, false);
  }
  const idx = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = id(i, j), b = id(i + 1, j); idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const geometry = new T.BufferGeometry();
  const posAttr = new T.BufferAttribute(new Float32Array(N * 3), 3);
  geometry.setAttribute('position', posAttr);
  geometry.setIndex(idx);
  if (colour) {
    const ca = new Float32Array(N * 3), cb = new Float32Array(N * 3), c = new T.Color();
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const [a, b] = colour(i / nu, j / nv), k = id(i, j) * 3;
      c.set(a); ca.set([c.r, c.g, c.b], k); c.set(b); cb.set([c.r, c.g, c.b], k);
    }
    geometry.setAttribute('colA', new T.BufferAttribute(ca, 3));
    geometry.setAttribute('colB', new T.BufferAttribute(cb, 3));
  }
  posAttr.array.set(p);
  geometry.computeVertexNormals();
  const nrm = () => geometry.attributes.normal.array;
  const tmp = [0, 0, 0];
  let acc = 0;

  function slice(dt, f, pinAt) {
    const [wx, wy, wz] = f.wind, ws = Math.hypot(wx, wy, wz) || 1e-6, ux = wx / ws, uy = wy / ws, uz = wz / ws;
    // the wind's push on a panel, by the square of the wind; how much the sail draws (lift) and how hard it shakes
    const qd = ws * ws * 0.55, n = nrm(), damp = 0.965, t = f.t;
    const om = 2.2 + ws * 0.55;   // a lazy shiver in a light air, a crack in a breeze
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const k = id(i, j), o = k * 3;
      if (pin[k]) continue;
      const nx = n[o], ny = n[o + 1], nz = n[o + 2], dot = nx * ux + ny * uy + nz * uz, s = dot >= 0 ? 1 : -1;
      const u = i / nu, v = j / nv;
      // drawing: pressed to the side the air leaves by; shaking: a ripple running back from the luff
      let a = qd * (0.25 * Math.abs(dot) + 0.45 * f.lift) * s;
      a += qd * 0.55 * f.luff * Math.sin(6.5 * u - om * t + 2.2 * v) * Math.min(1, u * 3 + 0.2);
      const ax = nx * a, ay = ny * a - gravity, az = nz * a;
      const x = p[o], y = p[o + 1], z = p[o + 2];
      p[o] = x + (x - q[o]) * damp + ax * dt * dt;
      p[o + 1] = y + (y - q[o + 1]) * damp + ay * dt * dt;
      p[o + 2] = z + (z - q[o + 2]) * damp + az * dt * dt;
      q[o] = x; q[o + 1] = y; q[o + 2] = z;
    }
    for (let it = 0; it < iterations; it++) {
      for (const [a, b, L, st, stretch] of links) {
        const oa = a * 3, ob = b * 3;
        const dx = p[ob] - p[oa], dy = p[ob + 1] - p[oa + 1], dz = p[ob + 2] - p[oa + 2], d = Math.hypot(dx, dy, dz) || 1e-6;
        if (stretch && d <= L) continue;
        const c = ((d - L) / d) * 0.5 * st, wa = pin[a] ? 0 : 1, wb = pin[b] ? 0 : 1, w = wa + wb;
        if (!w) continue;
        const ka = (c * 2 * wa) / w, kb = (c * 2 * wb) / w;
        p[oa] += dx * ka; p[oa + 1] += dy * ka; p[oa + 2] += dz * ka;
        p[ob] -= dx * kb; p[ob + 1] -= dy * kb; p[ob + 2] -= dz * kb;
      }
      for (let k = 0; k < N; k++) {
        const o = k * 3;
        if (pin[k]) { const i = Math.floor(k / H), j = k % H; pinAt(i, j, tmp); p[o] = tmp[0]; p[o + 1] = tmp[1]; p[o + 2] = tmp[2]; }
        else if (f.floor != null && p[o + 1] < f.floor) p[o + 1] = f.floor;
      }
    }
  }
  return {
    geometry,
    /** Steps the cloth by `dt` (in fixed slices; at most four a frame) and refreshes the geometry. */
    step(dt, f, pinAt) {
      acc = Math.min(acc + dt, 4 / 60);
      let n = 0;
      while (acc >= 1 / 60) { acc -= 1 / 60; slice(1 / 60, { ...f, t: f.t - acc }, pinAt); n++; }
      if (!n) return;
      posAttr.array.set(p); posAttr.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    },
    /** Puts every point back at its rest shape moved to its pins (after a jump), and shows it at once. */
    reset(pinAt) {
      for (let k = 0; k < N; k++) { const o = k * 3; p[o] = r0[o]; p[o + 1] = r0[o + 1]; p[o + 2] = r0[o + 2]; }
      for (let k = 0; k < N; k++) if (pin[k]) { const i = Math.floor(k / H), j = k % H; pinAt(i, j, tmp); p.set(tmp, k * 3); }
      q.set(p);
      posAttr.array.set(p); posAttr.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    },
    points: N,
  };
}
