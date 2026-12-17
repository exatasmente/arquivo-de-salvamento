// How far a customer's arms go into the clothes and the trunk (stage 4, part 4, round 2), in the pose the customer is in now: the
// model's skin as the game draws it (the shape keys and the bones, three's getVertexPosition), in the manner of the cast builder's
// cast_flaps.measure (the points inside, the worst depth). Loaded by tools/clientes/check.mjs and folha.js in the game's page.
//
//   measure(c, THREE) -> { flap, trunk, fold: { n, worst } }     (n: the arm's points deeper than 4 mm; worst: metres)
//   fold: the armpit's own fold (the upper arm 12 to 16 cm from the shoulder against the chest's side), where skin meets skin as the
//   arm hangs and the bones' linear blend from the T pose takes some volume: reported, not held to the limit.
//
// The arm: the skin whose largest weight is an upper arm's, a forearm's or a hand's, more than 12 cm from the shoulder in the bind
// pose (the T pose; the shoulder's own blend is left out). Against the flap (the coat's, the jaleco's, the jacket's, the dress's hem): a point is inside when it lies behind the
// nearest point of the cloth's outside, seen from the hips' upright axis, within the flap's height. Against the trunk and the thighs:
// behind the nearest skin point of the trunk, seen from that point's bone (the segment from the bone to the next one down the chain).
const ARM = /^(upperarm|lowerarm|hand)_/;
const TRUNK = { spine_01: 'spine_02', spine_02: 'spine_03', spine_03: 'neck_01', pelvis: 'spine_01', thigh_l: 'calf_l', thigh_r: 'calf_r' };
const DEEP = 0.004, NEAR = 0.05, FOLD = 0.16;

const cache = new WeakMap();
function sets(mesh) {
  if (cache.has(mesh)) return cache.get(mesh);
  const g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, pos = g.attributes.position, bones = mesh.skeleton.bones;
  const arm = [], trunk = [], fold = [];
  // (the bind pose is the T pose: the shoulders where the skeleton's bind puts the upper arms)
  const shoulder = {};
  bones.forEach((b, k) => { if (/^upperarm_/.test(b.name)) shoulder[k] = new mesh.skeleton.boneInverses[k].constructor().copy(mesh.skeleton.boneInverses[k]).invert(); });
  const sp = (k) => { const m = shoulder[k].elements; return [m[12], m[13], m[14]]; };
  const armOf = (n) => bones.findIndex((b) => b.name === 'upperarm_' + n.slice(-1));
  for (let i = 0; i < pos.count; i++) {
    let b = 0, w = -1;
    for (let k = 0; k < 4; k++) { const wk = sw.getComponent(i, k); if (wk > w) { w = wk; b = si.getComponent(i, k); } }
    const n = bones[b].name, y = pos.getY(i);
    if (ARM.test(n)) {
      // out from the shoulder along the arm: past the armpit's fold (16 cm), and the fold itself (12 to 16 cm) measured apart
      const [sx, sy, sz] = sp(armOf(n)), d = Math.hypot(pos.getX(i) - sx, y - sy, pos.getZ(i) - sz);
      if (i % 2 === 0) { if (d > FOLD) arm.push(i); else if (d > 0.12) fold.push(i); }
    }
    else if (n in TRUNK && (n.startsWith('thigh') ? y > 0.62 : true)) { if (i % 2 === 0) trunk.push([i, n]); }
  }
  const out = { arm, trunk, fold };
  cache.set(mesh, out);
  return out;
}

export function measure(c, T) {
  const res = { flap: { n: 0, worst: 0 }, trunk: { n: 0, worst: 0 }, fold: { n: 0, worst: 0 } };
  const m = c.modelo;
  if (!m?.on) return res;
  c.root.updateMatrixWorld(true);
  let body = null, flap = null;
  m.model.traverse((o) => { if (o.isSkinnedMesh && o.morphTargetDictionary?.boca !== undefined) body = o; if (o.isSkinnedMesh && o.name.startsWith('aba_')) flap = o; });
  if (!body) return res;
  const S = sets(body), v = new T.Vector3();
  const at = (mesh, i) => mesh.localToWorld(mesh.getVertexPosition(i, new T.Vector3()));
  const armP = S.arm.map((i) => at(body, i)), foldP = S.fold.map((i) => at(body, i));
  const bonePos = {};
  for (const b of body.skeleton.bones) bonePos[b.name] = b.getWorldPosition(new T.Vector3());
  const trunkQ = S.trunk.map(([i, n]) => {
    const q = at(body, i), a = bonePos[n], b = bonePos[TRUNK[n]];
    const ab = v.copy(b).sub(a), t = Math.max(0, Math.min(1, q.clone().sub(a).dot(ab) / Math.max(1e-6, ab.lengthSq())));
    const axis = a.clone().addScaledVector(ab, t);
    return { q, n: q.clone().sub(axis).normalize() };
  });
  const test = (P, Q, out, gate) => {
    for (const p of P) {
      if (gate && !gate(p)) continue;
      let best = null, bd = NEAR * NEAR;
      for (const e of Q) { const d = e.q.distanceToSquared(p); if (d < bd) { bd = d; best = e; } }
      if (!best) continue;
      if (best.top && p.y > best.q.y) continue;            // (beside the flap's upper edge, above it: not in it)
      const depth = v.copy(best.q).sub(p).dot(best.n);
      if (depth > out.worst) out.worst = depth;
      if (depth > DEEP) out.n++;
    }
  };
  test(armP, trunkQ, res.trunk);
  test(foldP, trunkQ, res.fold);
  if (flap) {
    const pos = flap.geometry.attributes.position, pel = bonePos.pelvis;
    const Q = [];
    let y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const q = at(flap, i), n = new T.Vector3(q.x - pel.x, 0, q.z - pel.z);
      if (n.lengthSq() < 1e-6) continue;
      n.normalize();
      Q.push({ q, n });
      y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
    }
    for (const e of Q) e.top = e.q.y > y1 - 0.015;
    // (the outside and the lining are 2 mm apart: the nearest of either serves; within the flap's height)
    test(armP, Q, res.flap, (p) => p.y > y0 && p.y < y1 - 0.02);
  }
  for (const k of ['flap', 'trunk', 'fold']) res[k].worst = +res[k].worst.toFixed(4);
  return res;
}

/** Every pose of the game (the six, the extra ones, seated in the car at the end of 'entrando-carro') and four moments of the walk,
 *  for each spec: [{ id, worst: { flap, trunk }, at: { flap, trunk } (the pose of the worst), n }] */
export async function sweep(r, specs) {
  const { buildCustomer, POSES, POSES_EXTRA } = await import('../../src/models/customer.js');
  const T = r.THREE, out = [];
  for (const { id, spec, seed } of specs) {
    const c = buildCustomer(r, spec, { seed });
    c.root.position.set(40, 0, 40); r.scene.add(c.root);
    const row = { id, dressed: Boolean(c.modelo?.on), worst: { flap: 0, trunk: 0, fold: 0 }, at: { flap: '', trunk: '', fold: '' }, n: 0 };
    const take = (name) => {
      r.scene.updateMatrixWorld();
      const m = measure(c, T);
      for (const k of ['flap', 'trunk', 'fold']) if (m[k].worst > row.worst[k]) { row.worst[k] = m[k].worst; row.at[k] = name; }
      row.n += m.flap.n + m.trunk.n;
    };
    for (const p of [...POSES, ...POSES_EXTRA]) {
      for (let t = 0; t <= 1.6; t += 0.1) c.update(t + 10, { pose: p, altura: 0.6 });
      take(p);
    }
    // the walk: four moments of a step
    let t = 30; c.update(t, { pose: 'parado' });
    for (let i = 0; i < 120; i++) {
      t += 1 / 60; c.root.position.z += 1.3 / 60; c.update(t, { andando: 1 });
      if (i >= 60 && i % 9 === 0) take('andando@' + i);
    }
    r.scene.remove(c.root); c.dispose();
    out.push(row);
  }
  return out;
}

/** The specs the check measures: every type of the cast, the recurring ones, a few ordinary customers. */
export async function castSpecs() {
  const cast = await (await fetch(new URL('../../data/cast.json', import.meta.url))).json();
  const specs = [];
  for (const t of cast.tipos) {
    const ps = t.aparencia.pessoas ?? [t.aparencia];
    ps.forEach((a, i) => specs.push({ id: t.id + (i ? `-${i + 1}` : ''), spec: { categoria: t.categoria, ...a }, seed: 100 + specs.length * 7 }));
  }
  for (const rec of cast.recorrentes) if (rec.aparencia?.roupa) specs.push({ id: 'rec-' + rec.id, spec: { categoria: 'recorrente', ...rec.aparencia }, seed: rec.aparencia.seed ?? 3 });
  for (const s of [7, 21, 33, 48]) specs.push({ id: 'civil-' + s, spec: { categoria: 'comum', roupa: 'civil' }, seed: s });
  return specs;
}
