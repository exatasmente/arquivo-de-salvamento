// The pack every person wears, opened: a cord pulled, a round balloon bursting out of its top and swelling in pulses
// (wrinkled, then taut), lifting the person on its lines; at the top it vents and is sucked back in while two wings
// telescope out of the sleeves (the spars first, the cloth snapping taut between them), a tail boom swings out with the
// propeller; then the motor hang-glider: the cloth ripples with speed and flaps at a stall, the tips flex with the load,
// the propeller spins with the throttle (a blurred disc when fast) and puffs; at the landing the wings fold back into the
// pack. The closed pack itself is part of the body (body.js, the 'pack' bone); this draws what comes out of it.
//
//   const pack = createPack(kit, { colour, trim, echo });  avatar.packG.add(pack.group)   (the glider's frame: origin at
//   the harness point, -z ahead, +y up)
//   pack.update(dt, t, flight, { k, eyeDist, fovPx })      flight: body-motion.js's out.flight (null: all folded away)
//   pack.local → { balloon, nose, tipL, tipR, tail } in the glider's frame (null where not out)
//
// Far away (over FAR_AT metres) the glider and the balloon are drawn as one clear shape in the person's colour, never
// smaller than a few pixels, so the other person is found in the sky 2 km away.
import { FLIGHT_TIMES } from './body-motion.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const seg = (u, a, b) => ease((u - a) / (b - a));
const lerp = (a, b, u) => a + (b - a) * u;
export { FLIGHT_TIMES };
export const FAR_AT = 140;
/** The glider's size: span, the nose ahead of the harness, the keel above it. */
export const WING = { span: 6.4, nose: [0, 0.8, -1.55], tip: [3.2, 0.66, 0.72], tail: [0, 0.74, 1.35], keel: 0.75, line: 4.3, radius: 1.75 };

export function createPack(kit, { colour = '#c0564a', trim = '#f2dcb0', echo = null } = {}) {
  const T = kit.T;
  const group = new T.Group(); group.name = 'pack-open';
  const own = [];   // geometries and materials to dispose
  const C = new T.Color(colour), Ct = new T.Color(trim), cream = new T.Color('#f4ecd8');
  const dark = echo ?? kit.mat('#2e2a28');

  // ---- the balloon: an icosphere whose gores alternate the person's colour and cream; its vertices moved each frame ----
  const bGeo = new T.IcosahedronGeometry(1, 2);
  const bBase = bGeo.attributes.position.array.slice();
  const nb = bGeo.attributes.position.count;
  {
    const cA = new Float32Array(nb * 3);
    for (let f = 0; f < nb / 3; f++) {
      let x = 0, z = 0, y = 0; for (let j = 0; j < 3; j++) { x += bBase[(f * 3 + j) * 3]; y += bBase[(f * 3 + j) * 3 + 1]; z += bBase[(f * 3 + j) * 3 + 2]; }
      const gore = Math.floor(((Math.atan2(z, x) / (Math.PI * 2)) + 1) * 8) % 2;
      const c = y > 0.82 ? Ct : gore ? C : cream;
      for (let j = 0; j < 3; j++) cA.set([c.r, c.g, c.b], (f * 3 + j) * 3);
    }
    bGeo.setAttribute('colA', new T.BufferAttribute(cA, 3)); bGeo.setAttribute('colB', new T.BufferAttribute(cA.slice(), 3));
  }
  const noise = new Float32Array(nb); for (let i = 0; i < nb; i++) { const x = bBase[i * 3], y = bBase[i * 3 + 1], z = bBase[i * 3 + 2]; noise[i] = Math.sin(x * 12.9 + y * 78.2 + z * 37.7) * 0.5 + Math.sin(x * 4.1 - z * 6.3) * 0.5; }
  const bMat = echo ?? kit.dual({ vertex: true });
  const balloon = new T.Mesh(bGeo, bMat); balloon.name = 'balloon'; balloon.frustumCulled = false; balloon.castShadow = true;
  if (!echo) kit.outline(balloon);
  const throat = new T.Mesh(new T.TorusGeometry(0.16, 0.035, 5, 12).rotateX(Math.PI / 2), dark);
  const linesGeo = new T.BufferGeometry(); linesGeo.setAttribute('position', new T.BufferAttribute(new Float32Array(8 * 3 * 2), 3));
  const lines = new T.LineSegments(linesGeo, new T.LineBasicMaterial({ color: '#3a3230' })); lines.frustumCulled = false;
  const bGroup = new T.Group(); bGroup.add(balloon, throat, lines); group.add(bGroup);
  own.push(bGeo, throat.geometry, linesGeo, lines.material);

  // ---- the wing: a sail of NU × NV quads over two leading-edge spars, a keel, a crossbar, battens ------------------------
  const NU = 16, NV = 5;
  const sGeo = new T.BufferGeometry();
  const sPos = new Float32Array((NU + 1) * (NV + 1) * 3), sCol = new Float32Array((NU + 1) * (NV + 1) * 3);
  const idx = [];
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + NV + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) {
    const u = i / NU * 2 - 1, c = j === 0 || (Math.abs(u) > 0.86) ? Ct : (Math.abs(u) < 0.07 ? Ct : C);
    sCol.set([c.r, c.g, c.b], (i * (NV + 1) + j) * 3);
  }
  sGeo.setIndex(idx);
  sGeo.setAttribute('position', new T.BufferAttribute(sPos, 3));
  sGeo.setAttribute('colA', new T.BufferAttribute(sCol, 3)); sGeo.setAttribute('colB', new T.BufferAttribute(sCol.slice(), 3));
  sGeo.setAttribute('normal', new T.BufferAttribute(new Float32Array(sPos.length), 3));
  const sMat = echo ?? kit.make({ dual: true, side: T.DoubleSide });
  const sail = new T.Mesh(sGeo, sMat); sail.name = 'sail'; sail.frustumCulled = false; sail.castShadow = true; sail.receiveShadow = true;
  // the battens and the trailing edge as ink lines over the cloth
  const bat = new T.BufferGeometry(); bat.setAttribute('position', new T.BufferAttribute(new Float32Array(((NU / 2 + 1) * NV * 2 + NU * 2) * 3), 3));
  const batten = new T.LineSegments(bat, new T.LineBasicMaterial({ color: '#2a2a3a' })); batten.frustumCulled = false;
  const wGroup = new T.Group(); wGroup.add(sail, batten); group.add(wGroup);
  own.push(sGeo, bat, batten.material);
  if (!echo) own.push(sMat);
  // spars: unit cylinders laid between two points each frame
  const rodGeo = new T.CylinderGeometry(1, 1, 1, 6).translate(0, 0.5, 0);
  own.push(rodGeo);
  const rods = {};
  for (const [name, r] of [['keel', 0.028], ['leL', 0.03], ['leR', 0.03], ['xL', 0.02], ['xR', 0.02], ['mast', 0.03], ['aL', 0.018], ['aR', 0.018], ['bar', 0.02], ['boom', 0.03]]) {
    const o = new T.Mesh(rodGeo, dark); o.name = `rod-${name}`; o.userData.r = r; o.frustumCulled = false; o.castShadow = true; o.matrixAutoUpdate = false;
    wGroup.add(o); rods[name] = o;
  }
  const up = new T.Vector3(0, 1, 0), tv = new T.Vector3(), tq = new T.Quaternion(), ts = new T.Vector3();
  const lay = (rod, a, b) => {
    tv.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = tv.length();
    if (L < 1e-4) { rod.visible = false; return; }
    rod.visible = true; tv.multiplyScalar(1 / L); tq.setFromUnitVectors(up, tv);
    const r = rod.userData.r; ts.set(r, L, r);
    rod.matrix.compose(new T.Vector3(a[0], a[1], a[2]), tq, ts); rod.matrixWorldNeedsUpdate = true;
  };
  // the propeller: two blades on a hub at the boom's end, and its blur at speed
  const prop = new T.Group(); prop.name = 'propeller';
  const blades = new T.Group();
  const bladeGeo = new T.BoxGeometry(0.07, 0.42, 0.018).translate(0, 0.23, 0);
  own.push(bladeGeo);
  for (const a of [0, Math.PI]) { const b = new T.Mesh(bladeGeo, echo ?? kit.mat('#8a6a48')); b.rotation.z = a; b.rotation.y = 0.3; blades.add(b); }
  const hub = new T.Mesh(new T.SphereGeometry(0.06, 8, 6).scale(1, 1, 1.5), echo ?? kit.mat(trim));
  const motor = new T.Mesh(new T.CylinderGeometry(0.09, 0.11, 0.2, 10).rotateX(Math.PI / 2).translate(0, 0, -0.12), dark);
  const disc = new T.Mesh(new T.CircleGeometry(0.46, 24), new T.MeshBasicMaterial({ color: '#e8e4dc', transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }));
  disc.renderOrder = 3;
  own.push(hub.geometry, motor.geometry, disc.geometry, disc.material);
  prop.add(blades, hub, motor, disc); group.add(prop);
  if (!echo) for (const o of [hub, motor, ...blades.children]) kit.outline(o);
  if (!echo) for (const o of Object.values(rods)) { o.castShadow = true; }
  // exhaust puffs and the water that streams off a swimmer lifted out
  const puffGeo = new T.IcosahedronGeometry(0.09, 0); own.push(puffGeo);
  const puffs = new T.InstancedMesh(puffGeo, echo ?? kit.mat('#b8b4ae'), 8); puffs.frustumCulled = false; puffs.count = 0; group.add(puffs);
  const dropGeo = new T.IcosahedronGeometry(0.03, 0); own.push(dropGeo);
  const drops = new T.InstancedMesh(dropGeo, echo ?? kit.mat('#bfe6f4', { emissive: '#bfe6f4', glow: 0.3 }), 28); drops.frustumCulled = false; drops.count = 0; group.add(drops);
  const puffSt = Array.from({ length: 8 }, () => ({ age: 9, x: 0, y: 0, z: 0 }));
  const dropSt = Array.from({ length: 28 }, (_, i) => ({ x: Math.sin(i * 2.3) * 0.25, y: -0.9 + (i % 7) * 0.16, z: Math.cos(i * 1.7) * 0.14, d: (i % 9) * 0.05, s: 0.6 + (i % 5) * 0.15 }));
  // the far shape: a delta and a ball in the person's colour, unlit
  const farMat = new T.MeshBasicMaterial({ color: C, fog: false }); own.push(farMat);
  const farWing = new T.Mesh(new T.BufferGeometry().setFromPoints([new T.Vector3(0, 0.8, -1.6), new T.Vector3(-3.2, 0.66, 0.72), new T.Vector3(3.2, 0.66, 0.72), new T.Vector3(0, 0.8, -1.6), new T.Vector3(3.2, 0.66, 0.72), new T.Vector3(-3.2, 0.66, 0.72)]), farMat);
  const farBall = new T.Mesh(new T.IcosahedronGeometry(1, 1), farMat);
  farWing.frustumCulled = false; farBall.frustumCulled = false; farWing.visible = false; farBall.visible = false;
  own.push(farWing.geometry, farBall.geometry);
  group.add(farWing, farBall);

  const local = { balloon: null, nose: null, tipL: null, tipR: null, tail: null };
  let spin = 0, puffAt = 0, rip = 0;
  const S = { bx: 0, bz: 0, bvx: 0, bvz: 0, cloth: 0, clothV: 0, flex: 0, flexV: 0 };

  /** The wing's point at (u in -1 … 1 across, v in 0 … 1 from the leading edge back) when out by `d` (per side). */
  function wingAt(u, v, d, o) {
    const s = Math.sign(u) || 1, a = Math.abs(u);
    // out: along the leading edge from the nose to the tip, then back to the trailing edge (scalloped between battens)
    const lx = lerp(WING.nose[0], WING.tip[0] * s, a), ly = lerp(WING.nose[1], WING.tip[1], a), lz = lerp(WING.nose[2], WING.tip[2], a);
    const tx = lerp(0, WING.tip[0] * s, a), ty = lerp(WING.tail[1], WING.tip[1], a), tz = lerp(WING.tail[2], WING.tip[2], a) - 0.12 * Math.abs(Math.sin(a * Math.PI * 4)) * (1 - a);
    const ox = lerp(lx, tx, v), oy = lerp(ly, ty, v), oz = lerp(lz, tz, v);
    // folded: rolled up along the sleeve on the pack's side
    const fx = s * 0.21, fy = -0.15 + 0.4 * (1 - v) * 0.6 + a * 0.15, fz = 0.04 + v * 0.06;
    // the spar goes first; the tip last (it telescopes out)
    const dd = clamp(d * 1.35 - a * 0.35, 0, 1);
    o[0] = lerp(fx, ox, dd); o[1] = lerp(fy, oy, dd); o[2] = lerp(fz, oz, dd);
    return dd;
  }
  const P3 = [0, 0, 0];

  function update(dt0, t, F, ctx = {}) {
    const dt = clamp(dt0, 0, 0.1);
    const st = F?.state ?? null, ft = F?.t ?? 0;
    // how far each thing is out (0 … 1)
    let bal = 0, bh = 0.25, wr = 0, wing = 0, cloth = 0, boom = 0;
    if (st === 'inflate') { bal = ft < 0.35 ? 0 : 0.12 + 0.88 * seg(ft, 0.35, 1.35) + 0.07 * Math.sin(ft * 22) * (1 - seg(ft, 0.6, 1.4)) * (ft > 0.35 ? 1 : 0); bh = lerp(0.3, WING.line + WING.radius, seg(ft, 0.38, 1.3)); wr = 1 - seg(ft, 0.6, 1.45); }
    else if (st === 'balloon') { bal = 1; bh = WING.line + WING.radius; wr = 0; }
    else if (st === 'unfold') { bal = 1 - seg(ft, 0.05, 0.6); bh = lerp(WING.line + WING.radius, 0.3, seg(ft, 0.05, 0.65)); wr = seg(ft, 0.05, 0.3); wing = seg(ft, 0.2, 0.8); cloth = seg(ft, 0.5, 0.95); boom = seg(ft, 0.35, 0.9); }
    else if (st === 'glide' || st === 'landing') { wing = 1; cloth = 1; boom = 1; }
    else if (F && !st) { const f = F.fold ?? 1; wing = 1 - seg(f, 0, 0.85); cloth = 1 - seg(f, 0, 0.5); boom = 1 - seg(f, 0.1, 0.7); }
    // a cloth that snaps taut: a spring towards how far out it is, overshooting
    {
      const n = Math.round(dt * 120);
      for (let i = 0; i < n; i++) { S.clothV += (260 * (cloth - S.cloth) - 9 * S.clothV) / 120; S.cloth += S.clothV / 120; }
      if (cloth === 0 && S.cloth < 0.02) { S.cloth = 0; S.clothV = 0; }
    }
    const taut = clamp(S.cloth, 0, 1.15);
    const far = (ctx.eyeDist ?? 0) > FAR_AT;
    const speed = F?.speed ?? 0, thr = F?.throttle ?? 0;

    // ---- the balloon ----------------------------------------------------------------------------------------------------
    bGroup.visible = bal > 0.01 && !far;
    if (bal > 0.01) {
      const acc = F?.acc ?? [0, 0, 0], yaw = F?.yaw ?? 0;
      const aF = -acc[0] * Math.sin(yaw) - acc[2] * Math.cos(yaw), aR = acc[0] * Math.cos(yaw) - acc[2] * Math.sin(yaw);
      // it leads the turn: pushed the way the harness accelerates, back by its lines (a slow pendulum upside down)
      const n = Math.round(dt * 120);
      for (let i = 0; i < n; i++) { S.bvx += (-6 * S.bx - 1.2 * S.bvx + clamp(aR, -8, 8) * 0.8) / 120; S.bvz += (-6 * S.bz - 1.2 * S.bvz - clamp(aF, -8, 8) * 0.8) / 120; S.bx += S.bvx / 120; S.bz += S.bvz / 120; }
      const r = WING.radius * bal, climb = clamp((F?.vspeed ?? 0) / 6, -0.5, 1);
      const sway = [S.bx * bh * 0.5 + 0.15 * Math.sin(t * 0.7) * bal, S.bz * bh * 0.5 + 0.12 * Math.sin(t * 0.53 + 1) * bal];
      const p = bGeo.attributes.position.array;
      const pulse = st === 'inflate' ? 0.05 * Math.sin(ft * 18) * (1 - seg(ft, 0.7, 1.4)) : 0;
      for (let i = 0; i < nb; i++) {
        let x = bBase[i * 3], y = bBase[i * 3 + 1], z = bBase[i * 3 + 2];
        // the throat: the bottom pulled in to the mouth
        const pinch = y < -0.55 ? 1 - 0.75 * ((-0.55 - y) / 0.45) : 1;
        const wob = 1 + wr * noise[i] * 0.22 * (0.7 + 0.3 * Math.sin(t * 9 + noise[i] * 7)) + pulse;
        x *= pinch * wob; z *= pinch * wob; y = y * wob * (1 + 0.06 * climb);
        p[i * 3] = x * r + sway[0]; p[i * 3 + 1] = y * r * (1 - 0.15 * (1 - bal)) + bh; p[i * 3 + 2] = z * r + sway[1];
      }
      bGeo.attributes.position.needsUpdate = true; bGeo.computeVertexNormals(); bGeo.computeBoundingSphere();
      throat.position.set(sway[0], bh - r * 0.98, sway[1]); throat.scale.setScalar(Math.max(0.2, bal));
      // the lines: from the throat's ring to the harness
      const lp = linesGeo.attributes.position.array, mouthY = bh - r * 0.98;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        lp.set([sway[0] + Math.cos(a) * 0.16 * Math.max(0.3, bal), mouthY, sway[1] + Math.sin(a) * 0.16 * Math.max(0.3, bal), (k % 2 ? 0.12 : -0.12), 0.18, (k < 4 ? 0.02 : -0.02)], k * 6);
      }
      linesGeo.attributes.position.needsUpdate = true;
      lines.visible = bh > 0.8;
      local.balloon = [sway[0], bh, sway[1]];
    } else { local.balloon = null; S.bx = S.bz = S.bvx = S.bvz = 0; }

    // ---- the wing -------------------------------------------------------------------------------------------------------
    wGroup.visible = wing > 0.01 && !far;
    if (wing > 0.01) {
      const p = sGeo.attributes.position.array;
      const stall = st === 'glide' || st === 'landing' ? clamp((6 - speed) / 4, 0, 1) : 0;
      rip += dt * (6 + speed * 1.4 + stall * 14);
      const amp = clamp(speed / 14, 0, 1) * 0.035 + stall * 0.09 + (1 - clamp(taut, 0, 1)) * 0.12;
      // the tips flex up with the load (a bank, a pull) and spring about it
      const load = (st === 'glide' ? 1 / Math.max(0.4, Math.cos(F?.bank ?? 0)) : 1) - 1 + clamp(-(F?.vspeed ?? 0) * 0.02, -0.1, 0.2);
      { const n = Math.round(dt * 120); for (let i = 0; i < n; i++) { S.flexV += (90 * (load * 0.35 - S.flex) - 4 * S.flexV) / 120; S.flex += S.flexV / 120; } }
      for (let i = 0; i <= NU; i++) {
        const u = i / NU * 2 - 1, a = Math.abs(u);
        for (let j = 0; j <= NV; j++) {
          const v = j / NV;
          const dd = wingAt(u, v, wing, P3);
          // the cloth: sagging and wrinkled until it is taut, then a billow, a ripple running back, a flap at the stall
          const billow = (0.1 * taut - 0.35 * (1 - clamp(taut, 0, 1))) * Math.sin(Math.PI * v) * (1 - a * a) * (v > 0 ? 1 : 0);
          const wave = amp * v * Math.sin(v * 9 - rip * 1.0 + u * 5) * (j ? 1 : 0);
          const flex = S.flex * a * a;
          const o = (i * (NV + 1) + j) * 3;
          p[o] = P3[0]; p[o + 1] = P3[1] + (billow + wave + flex) * dd; p[o + 2] = P3[2];
        }
      }
      sGeo.attributes.position.needsUpdate = true; sGeo.computeVertexNormals(); sGeo.computeBoundingSphere();
      // the battens (every second span line) and the trailing edge
      const bp = bat.attributes.position.array; let q = 0;
      for (let i = 0; i <= NU; i += 2) for (let j = 0; j < NV; j++) { const a = (i * (NV + 1) + j) * 3, b = a + 3; bp.set([p[a], p[a + 1] + 0.005, p[a + 2], p[b], p[b + 1] + 0.005, p[b + 2]], q); q += 6; }
      for (let i = 0; i < NU; i++) { const a = (i * (NV + 1) + NV) * 3, b = ((i + 1) * (NV + 1) + NV) * 3; bp.set([p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2]], q); q += 6; }
      bat.attributes.position.needsUpdate = true; batten.visible = taut > 0.6;
      // the frame: leading edges, keel, crossbar, the mast down to the harness, the control bar's A-frame
      const at = (u, v) => { const o = [0, 0, 0]; wingAt(u, v, wing, o); const ii = Math.round((u + 1) / 2 * NU), jj = Math.round(v * NV), k = (ii * (NV + 1) + jj) * 3; o[1] = p[k + 1]; return o; };
      const nose = at(0, 0), tipL = at(-1, 0), tipR = at(1, 0), tail = at(0, 1);
      lay(rods.leL, nose, tipL); lay(rods.leR, nose, tipR); lay(rods.keel, nose, tail);
      const xl = at(-0.55, 0.0), xr = at(0.55, 0.0), mid = [lerp(nose[0], tail[0], 0.42), lerp(nose[1], tail[1], 0.42), lerp(nose[2], tail[2], 0.42)];
      lay(rods.xL, mid, xl); lay(rods.xR, mid, xr);
      const top = [0, lerp(0.2, WING.keel, wing), lerp(0.05, -0.05, wing)];
      lay(rods.mast, [0, 0.12, 0.02], top);
      const bw = 0.36 * wing, by = lerp(0.1, -0.6, wing), bz = lerp(-0.1, -0.5, wing);
      lay(rods.aL, top, [-bw, by, bz]); lay(rods.aR, top, [bw, by, bz]); lay(rods.bar, [-bw - 0.04, by, bz], [bw + 0.04, by, bz]);
      for (const r of [rods.aL, rods.aR, rods.bar]) r.visible = wing > 0.3;
      local.nose = nose; local.tipL = tipL; local.tipR = tipR; local.tail = tail;
    } else { local.nose = local.tipL = local.tipR = local.tail = null; }

    // ---- the boom and the propeller -------------------------------------------------------------------------------------
    prop.visible = boom > 0.01 && !far; rods.boom.visible = false;
    if (boom > 0.01) {
      // the boom swings out from along the pack (pointing down) to straight back, above the legs
      const a = lerp(-Math.PI / 2 + 0.2, 0.08, ease(boom)), L = lerp(0.25, 1.85, boom);
      const base = [0, -0.1, 0.18], end = [0, base[1] + Math.sin(a) * L, base[2] + Math.cos(a) * L];
      lay(rods.boom, base, end); rods.boom.visible = wGroup.visible;
      prop.position.set(end[0], end[1], end[2]);
      prop.rotation.set(-a, 0, 0);
      const w = (st === 'glide' || st === 'landing' ? thr * 70 + speed * 1.5 : 0) * boom;
      spin += w * dt; blades.rotation.z = spin;
      const blur = clamp((w - 25) / 30, 0, 1);
      disc.material.opacity = blur * 0.45; blades.visible = blur < 0.85;
      // a puff now and then, more with the throttle
      puffAt -= dt * (st === 'glide' ? thr * 7 : 0);
      if (puffAt < 0 && thr > 0.08) { puffAt = 1; const pf = puffSt.find((x) => x.age > 0.9); if (pf) { pf.age = 0; pf.x = end[0] + 0.05; pf.y = end[1] - 0.05; pf.z = end[2] - 0.15; } }
    } else { disc.material.opacity = 0; }
    {
      let n = 0;
      for (const pf of puffSt) {
        if (pf.age > 0.9) continue;
        pf.age += dt; pf.z += dt * (1.5 + speed * 0.6); pf.y += dt * 0.25;
        const s = Math.sin(clamp(pf.age / 0.9, 0, 1) * Math.PI) * (0.6 + pf.age);
        puffs.setMatrixAt(n++, new T.Matrix4().compose(new T.Vector3(pf.x, pf.y, pf.z), new T.Quaternion(), new T.Vector3(s, s, s)));
      }
      puffs.count = far ? 0 : n; puffs.instanceMatrix.needsUpdate = true;
    }
    // ---- water off a swimmer lifted out --------------------------------------------------------------------------------
    {
      let n = 0;
      if (st === 'inflate' && F.from === 'water' && ft > 0.4 && !far) {
        const lt = ft - 0.45;
        for (const d of dropSt) {
          const u2 = lt - d.d; if (u2 < 0 || u2 > 0.9) continue;
          const y = d.y - 4.9 * u2 * u2 * d.s - u2 * 2.2;
          drops.setMatrixAt(n++, new T.Matrix4().compose(new T.Vector3(d.x * (1 + u2), y, d.z * (1 + u2)), new T.Quaternion(), new T.Vector3(1, 1.8, 1)));
        }
      }
      drops.count = n; drops.instanceMatrix.needsUpdate = true;
    }
    // ---- far away: one clear shape, never smaller than a few pixels -------------------------------------------------------
    farWing.visible = far && (wing > 0.5);
    farBall.visible = far && bal > 0.3;
    if (far) {
      const px = ctx.pxPerMetre ?? 0;
      const grow = px > 0 ? Math.max(1, 14 / (WING.span * px)) : 1;
      farWing.scale.setScalar(grow);
      farBall.scale.setScalar(Math.max(WING.radius * bal, px > 0 ? 6 / px : 0));
      farBall.position.set(0, (WING.line + WING.radius) * Math.max(1, grow * 0.6), 0);
    }
  }

  return {
    group, update, local,
    dispose() { for (const o of own) o.dispose?.(); puffs.dispose(); drops.dispose(); },
  };
}
