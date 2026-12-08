// From a skeleton and a table to what the core takes (body-core.js createCore): the bodies with their masses, their shapes and what of them touches, the joints with
// the ranges the bones are held to and the strength of their muscles. Game-independent: the skeleton is a dump of a model (rest places in metres, the frame of each
// limited joint as joints.js has it), the table is the character's.
//
//   const spec = buildSpec(skeleton, cfg)
//     skeleton { rest: { bone: { p: [x, y, z], q } }, frames: { bone: { d0, f, s, mir, base } }, parents: { bone: parentBone } }
//     cfg      { bodies: [{ bone, mass, to?: bone | [x, y, z] (where its far end is: a bone's head, or an offset from its own), r?, box?: [x, y, z], com?: [x, y, z] (offset from the middle),
//                           spheres: [[bone | [x, y, z] (absolute, at rest), r, { mu?, tag?, off?: [x, y, z] }]] }],
//                limits: { base: { fwd, side, twist } }, wide?: { bone: { fwd, side, twist } } (a joint that stands for more than one bone),
//                drive: { base: { kp, kd, tmax } }, capsules: { id: { a, b, r, to? } } (as joints.js takes them), capsuleBody?: { id: bone }, pairs: [[id, id]], scale }
//   spec.bones   the bone of each body, in the bodies' order (parents first); spec.jointOf[bone] the joint that holds this body to its parent's
export function buildSpec(S, cfg) {
  const head = (n) => S.rest[n].p, add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const bones = cfg.bodies.map((b) => b.bone), idx = Object.fromEntries(bones.map((n, i) => [n, i]));
  /** The body a bone belongs to: its own, or the nearest one above it. */
  const bodyOf = (n) => { let b = n; while (b && idx[b] === undefined) b = S.parents[b]; return b ? idx[b] : -1; };
  const at = (p) => (typeof p === 'string' ? head(p) : p);
  const quatY = (q) => { const [x, y, z, w] = q; return [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)]; };       // (a bone's own +Y at rest)
  const sc = cfg.scale ?? 1;
  const caps = {};
  for (const [id, c] of Object.entries(cfg.capsules ?? {})) {
    const a = head(c.a), b = c.to !== undefined ? add(a, quatY(S.rest[c.a].q).map((v) => v * c.to * sc)) : head(c.b), body = cfg.capsuleBody?.[id] ? idx[cfg.capsuleBody[id]] : bodyOf(c.a);
    if (body < 0) continue;
    (caps[body] ??= []).push({ id, a, b, r: c.r * sc + (cfg.capsuleMargin ?? 0) });
  }
  const bodies = cfg.bodies.map((b, i) => {
    const a = head(b.bone), e = b.to === undefined ? a : typeof b.to === 'string' ? head(b.to) : add(a, b.to), mid = [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2, (a[2] + e[2]) / 2], ax = sub(e, a), len = Math.hypot(...ax);
    return {
      name: b.bone, mass: b.mass, com: b.com ? add(mid, b.com) : mid, ...(b.box ? { box: b.box } : { axis: len > 1e-6 ? ax : [0, 1, 0], len: Math.max(len, 0.08), r: b.r ?? 0.06 }),
      spheres: (b.spheres ?? []).map(([p, r, o = {}]) => ({ p: o.off ? add(at(p), o.off) : at(p), r, mu: o.mu, tag: o.tag ?? (typeof p === 'string' ? p : null) })),
      capsules: caps[i] ?? [],
    };
  });
  const joints = [], jointOf = {};
  cfg.bodies.forEach((b, i) => {
    const p = bodyOf(S.parents[b.bone]); if (p < 0) return;
    const F = S.frames[b.bone], base = F?.base ?? b.bone, lim = cfg.wide?.[b.bone] ?? cfg.limits?.[base], d = cfg.drive[base] ?? cfg.drive.default;
    jointOf[b.bone] = joints.length;
    joints.push({ name: b.bone, parent: p, child: i, at: head(b.bone), frame: F && lim ? { d0: F.d0, f: F.f, s: F.s, mir: F.mir } : null, lim: lim ?? null, kp: d.kp, kd: d.kd, tmax: d.tmax });
  });
  return { bodies, joints, pairs: (cfg.pairs ?? []).map(([a, b]) => [a, b]), bones, jointOf, bodyOf, h: cfg.h, gravity: cfg.gravity, maxTurn: cfg.maxTurn };
}
