// Lays a run of the active body (body-run.js) on a skinned skeleton, through the body solver (joints.js). A rigid body has its turn as part of its state, so each bone is
// simply given the turn of its body: nothing is searched for (which way an elbow bends, how an arm is rolled about itself), and nothing can flip from a frame to the next.
// A bone that is no body of its own (a collar bone, the neck, the toes) rides on its body as it lies at rest, which is how the bodies were built; the fingers keep the animation's.
//
//   const rig = createMotorRig(T, body, active, { groups: { bone: group }, ride: [bone...] })
//     body    a createBody() of joints.js;  active  a createActive() of body-run.js (its bones are the bodies)
//     groups  which part of him each body's bone belongs to ('legs' | 'torso' | 'arms'): how soon it gives itself up to the physics
//   rig.apply(run, t, invWorld, w)   run a run of `active`, t seconds into it, invWorld the Matrix4 from the world to the model's frame, w { legs, torso, arms } 0..1
export function createMotorRig(T, body, active, { groups, ride = [] }) {
  const bones = active.bones, nb = bones.length, idx = new Map(bones.map((b, i) => [b, i])), pos = new Float64Array(nb * 3), quat = new Float64Array(nb * 4);
  const qi = new T.Quaternion(), qb = new T.Quaternion(), qt = new T.Quaternion(), p = new T.Vector3(), p2 = new T.Vector3(), sc = new T.Vector3(), root = [0, 0, 0];
  const restQ = new Map(body.names.map((n) => [n, body.rest(n).q.clone()]));
  const restLocal = new Map(ride.filter((n) => body.parentOf(n)).map((n) => [n, restQ.get(body.parentOf(n)).clone().invert().multiply(restQ.get(n))]));
  const order = body.names.filter((n) => idx.has(n) || restLocal.has(n));           // (parents first, as the solver has them)
  const groupOf = (n) => { let b = n; while (b && !groups[b]) b = body.parentOf(b); return b ? groups[b] : 'torso'; };
  const G = new Map(order.map((n) => [n, groupOf(n)]));
  return {
    apply(run, t, invWorld, w) {
      const wh = Math.max(w.legs, w.torso); if (!(wh > 1e-4 || w.arms > 1e-4)) return;
      run.bodies(t, pos, quat); run.root(t, root);
      invWorld.decompose(p, qi, sc);
      for (const n of order) {
        const i = idx.get(n), k = i === 0 ? wh : w[G.get(n)]; if (!(k > 1e-4)) continue;
        if (i === undefined) { qt.copy(body.local(n)).slerp(restLocal.get(n), k); body.setLocal(n, qt); continue; }
        // the bone's turn in the model's frame: the model's own turn undone, the body's turn (from rest, in the world), the bone at rest
        qb.set(quat[i * 4], quat[i * 4 + 1], quat[i * 4 + 2], quat[i * 4 + 3]); qt.copy(qi).multiply(qb).multiply(restQ.get(n));
        const cur = body.pose(n);
        if (k < 1) { qb.copy(cur.q).slerp(qt, k); qt.copy(qb); }
        if (i === 0) { p.set(root[0], root[1], root[2]).applyMatrix4(invWorld); if (k < 1) { p2.copy(cur.p).lerp(p, k); p.copy(p2); } body.setWorld(n, qt, p); }
        else body.setWorld(n, qt);
        body.resolve();
      }
    },
  };
}
