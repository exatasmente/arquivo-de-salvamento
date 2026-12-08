// A body of the motor thrown and played by the time: the simulation is run on demand, up to the time asked, and its frames are kept. The game asks for the next frame
// (it simulates live, a few steps a frame); the film and a camera that must know where he will be ask ahead (it is baked); both read the same run, which is the same
// every time for the same inputs (fixed step, nothing random, no clock). Game-independent: the character is a skeleton and a table (body-build.js), the behaviours a module.
//
//   const body = createActive({ skeleton, motor, behaviours })      once per character (behaviours: createHumanoid of body-legged.js, or another)
//   const run = body.run(spec)
//     spec  { pose: name of one of skeleton.poses | { pelvis: [x, y, z], q: { bone: [x, y, z, w] } }, pos: [x, z], floor, yaw (the model's +Z turned by this about +Y),
//             (or the pose he really has, read off his bones in the world: { world: true, pelvis: [x, y, z] the head of the hips' bone, q: { bone: the body's turn from rest },
//             v: [x, y, z] the speed of the hips' head (m/s), w: { bone: [x, y, z] how fast each body turns (rad/s) } }: `pos` and `yaw` then say only where and which way he
//             stands; with `ref`, the name of the pose of skeleton.poses he stands in, which the behaviours hold him to)
//             boxes: [{ min: [x, z], max: [x, z], top, tread? (a step he can stand and step on: the behaviours read the floor under him off these) }], stand (the height he
//             stands at, when it is not `floor`: on a stair, whose foot is the floor), margin, v0: [x, y, z], T (seconds, default 7), quality: { substeps (per frame of 1/60: 4, or 2 on a slow device) },
//             ...what the behaviours take (tone, blows, maxSteps, struggle, grabs) }
//     run.at(t, into?)        -> the markers (skeleton points: motor.markers, in its order) at time t, world metres, Float64Array of x, y, z
//     run.bodies(t, pos, quat) -> each body's centre and turn at t (the turn is from the rest pose, in the WORLD: the model's yaw is in it)
//     run.heads(t, into)      -> the head of each body's bone at t (world): where the bone is, for laying the body on a skeleton
//     run.touchAt(t), run.info (the whole run's), run.infoAt(t) (as far as t), run.frames, run.dt, run.T, run.bones, run.cost { steps, ms }
import { createCore } from './body-core.js';
import { buildSpec } from './body-build.js';

const OUT_DT = 1 / 60;
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qrot = (q, v) => { const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)]; };

export function createActive({ skeleton: S, motor: cfg, behaviours }) {
  const base = buildSpec(S, { ...cfg, scale: S.scale ?? 1 }), nb = base.bodies.length;
  const markerNames = Object.keys(cfg.markers ?? {}), markers = markerNames.map((n) => { const m = cfg.markers[n], bone = typeof m === 'string' ? m : m[0], off = typeof m === 'string' ? [0, 0, 0] : m[1], p = S.rest[bone].p; return { body: base.bodyOf(bone), rest: [p[0] + off[0], p[1] + off[1], p[2] + off[2]] }; });
  const heads = base.bones.map((b) => S.rest[b].p);
  return {
    spec: base, bones: base.bones, markerNames,
    run(spec) {
      const sub = spec.quality?.substeps ?? 4, core = createCore({ ...base, h: OUT_DT / sub });
      const T = spec.T ?? 7, floor = spec.floor ?? 0, yaw = spec.yaw ?? 0, qy = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
      const pose = typeof spec.pose === 'string' ? S.poses[spec.pose] : spec.pose ?? { pelvis: S.rest[base.bones[0]].p, q: {} };
      core.world.floor = floor; core.world.boxes = spec.boxes ?? []; core.world.margin = spec.margin ?? 0.02; if (spec.mu !== undefined) core.world.mu = spec.mu;
      // ---- put where he stands, in the pose he has: the hips where the pose has them, each body hung from its parent's by their joint
      // (`stand`: the height he stands at, when it is not the floor's: on a tread of a stair, the floor being the foot of the flight and the treads boxes marked `tread`)
      const stand = spec.stand ?? floor, v0 = spec.v0 ?? [0, 0, 0], at = [spec.pos[0], stand, spec.pos[1]];
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      /** The bodies of a core put in a pose: the hips where the pose has them, each body hung from its parent's by their joint (and, for a pose read off his bones, going as it went). */
      const put = (c, P, still) => base.bodies.forEach((b, i) => {
        const q = P.world ? P.q[b.name] ?? [0, 0, 0, 1] : qmul(qy, P.q[b.name] ?? [0, 0, 0, 1]), w = (P.world && !still && P.w?.[b.name]) || null; let p, v = still ? [0, 0, 0] : v0;
        if (i === 0) {
          const hd = P.world ? P.pelvis : qrot(qy, P.pelvis), r = qrot(q, [b.com[0] - heads[0][0], b.com[1] - heads[0][1], b.com[2] - heads[0][2]]); p = P.world ? [hd[0] + r[0], hd[1] + r[1], hd[2] + r[2]] : [at[0] + hd[0] + r[0], at[1] + hd[1] + r[1], at[2] + hd[2] + r[2]];
          if (P.world && !still) { const x = cross(w ?? [0, 0, 0], r), pv = P.v ?? [0, 0, 0]; v = [pv[0] + x[0], pv[1] + x[1], pv[2] + x[2]]; }
        } else {
          const j = base.joints[base.jointOf[b.name]], a = c.point(j.parent, j.at), r = qrot(q, [b.com[0] - j.at[0], b.com[1] - j.at[1], b.com[2] - j.at[2]]); p = [a[0] + r[0], a[1] + r[1], a[2] + r[2]];
          // (the joint goes as its parent carries it, and the body turns about the joint)
          if (P.world && !still) { const vj = c.velAt(j.parent, a), x = cross(w ?? [0, 0, 0], r); v = [vj[0] + x[0], vj[1] + x[1], vj[2] + x[2]]; }
        }
        c.place(i, p, q, v, w);
      });
      put(core, pose, false);
      if (pose.world) core.easeIn();          // (the pose he really had may have a hand round a rail or a shoulder against a cupboard: those parts are eased out of the boxes, not shot out)
      // (how he stands, for the behaviours, when the run starts from another pose: read off a second core put in that one)
      let ref = null;
      if (spec.ref && behaviours.reference) { const rc = createCore({ ...base, h: OUT_DT / sub }); put(rc, typeof spec.ref === 'string' ? S.poses[spec.ref] : spec.ref, true); ref = behaviours.reference(rc, cfg.roles, { floor: stand }); }
      const ctl = behaviours(core, cfg.roles, { ...spec, floor, yaw, ...(ref ? { ref } : {}) });
      const frames = Math.floor(T / OUT_DT) + 1, nm = markers.length, ns = core.ns;
      const M = new Float32Array(frames * nm * 3), BP = new Float32Array(frames * nb * 3), BQ = new Float32Array(frames * nb * 4), TC = new Uint8Array(frames * ns), INFO = new Array(frames);
      let done = -1, ms = 0; const tmp = [0, 0, 0];
      const record = (f) => {
        for (let k = 0; k < nm; k++) { core.point(markers[k].body, markers[k].rest, tmp); M[(f * nm + k) * 3] = tmp[0]; M[(f * nm + k) * 3 + 1] = tmp[1]; M[(f * nm + k) * 3 + 2] = tmp[2]; }
        for (let i = 0; i < nb; i++) {
          for (let k = 0; k < 3; k++) BP[(f * nb + i) * 3 + k] = core.pos[i * 3 + k];
          // (the same side of the turn as the frame before: two frames are mixed along the short way)
          let d = 0; if (f > 0) for (let k = 0; k < 4; k++) d += BQ[((f - 1) * nb + i) * 4 + k] * core.quat[i * 4 + k]; const s = d < 0 ? -1 : 1;
          for (let k = 0; k < 4; k++) BQ[(f * nb + i) * 4 + k] = core.quat[i * 4 + k] * s;
        }
        for (let k = 0; k < ns; k++) TC[f * ns + k] = core.touch[k];
        INFO[f] = { ...ctl.info, weights: { ...ctl.info.weights } };
      };
      const advance = (f) => {
        f = Math.min(frames - 1, f); if (f <= done) return;
        const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
        while (done < f) { if (done >= 0) for (let s = 0; s < sub; s++) { ctl.control(); core.step(); } done++; record(done); }
        if (t0) ms += performance.now() - t0;
      };
      const fr = (t) => { const f = Math.max(0, Math.min(frames - 1, t / OUT_DT)), a = Math.floor(f), b = Math.min(frames - 1, a + 1); advance(b); return [a, b, f - a]; };
      const run = {
        dt: OUT_DT, frames, n: nm, T, bones: base.bones, core, ctl,
        at(t, into = new Float64Array(nm * 3)) { const [a, b, k] = fr(t); for (let i = 0; i < nm * 3; i++) into[i] = M[a * nm * 3 + i] + (M[b * nm * 3 + i] - M[a * nm * 3 + i]) * k; return into; },
        bodies(t, pos, quat) {
          const [a, b, k] = fr(t);
          for (let i = 0; i < nb * 3; i++) pos[i] = BP[a * nb * 3 + i] + (BP[b * nb * 3 + i] - BP[a * nb * 3 + i]) * k;
          for (let i = 0; i < nb; i++) { let l = 0; for (let q = 0; q < 4; q++) { const v = BQ[(a * nb + i) * 4 + q] + (BQ[(b * nb + i) * 4 + q] - BQ[(a * nb + i) * 4 + q]) * k; quat[i * 4 + q] = v; l += v * v; } l = Math.sqrt(l) || 1; for (let q = 0; q < 4; q++) quat[i * 4 + q] /= l; }
        },
        /** The head of bone 0 (the hips) at t, world: with the turns of bodies(), all a skeleton needs. */
        root(t, into = [0, 0, 0]) { const pos = new Float64Array(nb * 3), quat = new Float64Array(nb * 4); run.bodies(t, pos, quat); const r = qrot([quat[0], quat[1], quat[2], quat[3]], [heads[0][0] - base.bodies[0].com[0], heads[0][1] - base.bodies[0].com[1], heads[0][2] - base.bodies[0].com[2]]); into[0] = pos[0] + r[0]; into[1] = pos[1] + r[1]; into[2] = pos[2] + r[2]; return into; },
        touchAt(t) { const f = Math.max(0, Math.min(frames - 1, Math.round(t / OUT_DT))); advance(f); return TC.subarray(f * ns, f * ns + ns); },
        infoAt(t) { const f = Math.max(0, Math.min(frames - 1, Math.round(t / OUT_DT))); advance(f); return INFO[f]; },
        get info() { advance(frames - 1); return INFO[frames - 1]; },
        get groundedAt() { return run.info.groundedAt; },
        get prone() { return run.info.prone ?? null; },
        get cost() { return { frames: done + 1, ms, perFrame: done > 0 ? ms / done : 0 }; },
        get raw() { advance(frames - 1); return M; },
        bodyPos: BP, bodyQuat: BQ,
      };
      advance(0);
      return run;
    },
  };
}
