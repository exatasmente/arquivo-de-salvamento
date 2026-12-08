// What a swimmer does to the water: rings spreading round a head treading water, a short trail of them behind one
// swimming, and a burst of rings and drops where someone goes in. One instanced mesh of flat rings for the whole sea;
// each ring rides the surface (sea.surfaceAt) as it spreads and fades. The rings are added light (white over the
// sea), so fading one is dimming its colour.

export function createRipples(T, sea, { quality = 'alta' } = {}) {
  const N = quality === 'celular' ? 32 : 64;
  const geo = new T.RingGeometry(0.88, 1, 28, 1).rotateX(-Math.PI / 2);
  const mat = new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: true });
  const mesh = new T.InstancedMesh(geo, mat, N);
  mesh.name = 'ripples'; mesh.frustumCulled = false; mesh.renderOrder = 2;
  const zero = new T.Matrix4().makeScale(0, 0, 0), m = new T.Matrix4(), c = new T.Color();
  const R = Array.from({ length: N }, () => ({ age: 0, life: 0 }));
  for (let i = 0; i < N; i++) { mesh.setMatrixAt(i, zero); mesh.setColorAt(i, c.setRGB(0, 0, 0)); }
  let next = 0;
  const trackers = new Map();

  /** One ring at (x, z): `r0` its first radius, `grow` m/s, `life` s, `k` how bright (0..1). */
  function ring(x, z, { r0 = 0.35, grow = 0.6, life = 1.6, k = 0.55 } = {}) {
    const r = R[next]; next = (next + 1) % N;
    Object.assign(r, { x, z, r0, grow, life, age: 0, k });
  }

  return {
    mesh, ring,
    /** Where one goes into the water: a burst of rings (the drops are the shore spray's). */
    burst(x, z, k = 1) {
      ring(x, z, { r0: 0.3, grow: 1.6, life: 1.3, k: 0.8 * k });
      ring(x, z, { r0: 0.2, grow: 0.9, life: 1.8, k: 0.6 * k });
      ring(x, z, { r0: 0.1, grow: 0.5, life: 2.2, k: 0.45 * k });
    },
    /**
     * A swimmer seen this frame (`key` names it): treading water, a slow ring now and then round the shoulders;
     * swimming, a ring at each stroke and a trail behind. Returns true the frame `key` goes from not swimming into
     * the water (the caller splashes).
     */
    swimmer(key, x, z, yaw, moving, t) {
      const s = trackers.get(key) ?? { next: 0, seen: -1 };
      const wasIn = s.seen >= 0 && t - s.seen < 0.5;
      s.seen = t;
      trackers.set(key, s);
      if (t >= s.next || t < s.next - 5) {
        if (moving) {
          // at the stroke's kick, a ring at the shoulders that is soon behind (the swimmer moves on)
          ring(x - Math.sin(yaw) * 0.25, z - Math.cos(yaw) * 0.25, { r0: 0.45, grow: 0.7, life: 1.8, k: 0.6 });
          s.next = t + 0.7;
        } else {
          ring(x, z, { r0: 0.4, grow: 0.35, life: 2.6, k: 0.42 });
          s.next = t + 1.3;
        }
      }
      return !wasIn;
    },
    /** Forgets a swimmer that left the water (the next time it goes in splashes again). */
    out(key) { trackers.delete(key); },
    update(t, dt) {
      let any = false;
      for (let i = 0; i < N; i++) {
        const r = R[i];
        if (r.age >= r.life) { if (r.life) { mesh.setMatrixAt(i, zero); r.life = 0; any = true; } continue; }
        r.age += dt;
        const u = Math.min(1, r.age / r.life), rad = r.r0 + r.grow * r.age;
        const y = sea.surfaceAt(r.x, r.z, t) + 0.06;
        m.makeScale(rad, 1, rad).setPosition(r.x, y, r.z);
        mesh.setMatrixAt(i, u < 1 ? m : zero);
        const a = r.k * (1 - u) * (1 - u) * Math.min(1, r.age * 8);
        mesh.setColorAt(i, c.setRGB(a, a, a));
        any = true;
      }
      if (any) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; }
    },
  };
}
