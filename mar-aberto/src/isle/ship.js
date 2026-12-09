// The boat in the world is the ship the two built: the BUILD builder's ship (src/build/ship: a lofted hull, its
// houses, its rig and gear, the rooms below, all from the design by WFC) set riding the sea. What this file adds is
// what moves with the world: the hull's motion on the waves (heave, pitch, roll, heel), cloth on every sail the rig's
// anchors give, the bow wave, the wake and the spray, the smoke from the funnel while the engine runs, the lantern,
// the pennant, and the ship standing on a yard's slip out of the water. It keeps the API the game has used for the
// old boat (set, deck, toWorld, toLocal, helmAt, boardAt, dims, state, spray, lanternWorld) and adds setDesign and the
// walk aboard (walk, stand, inside, nav) in the ship's frame.
//
// The ship's frame (the same as the old boat's): +x to starboard, +y up from the still waterline, +z aft; the bow is
// at -z, so a ship with heading h is turned by h about y.
//
//   const b = createWorldShip(kit, sea, { quality, seed });  scene.add(b.group, b.wake, b.sprayMesh, b.smokeMesh);
//   b.setDesign(design);                                    // at the start and when the design changes
//   b.set({ x, z, h, heel, boom, sail, u, rudder, throttle, steaming, slip }, t);   // each frame
//   b.frame(t, lamps, look, weather, eye);                  // each frame, after set
import { parts } from './places.js';
import { createShip, shipCellBox } from '../build/ship/index.js';
import { STARTER } from '../world/ship.js';
import { windAt, terrainY } from '../world/island.js';
import { meet, NO_GO, wing } from '../world/sail.js';
import { glowSprite, createFlag } from './places.js';
import { createCloth } from './cloth.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const norm3 = (a) => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The cloth's colours: seams every few panels, a row of reef points, the two palettes of the day. */
const sailCol = (u, v) => {
  const seam = Math.abs(((v * 7) % 1) - 0.5) > 0.44, reef = Math.abs(v - 0.2) < 0.02 && Math.round(u * 10) % 2 === 0;
  if (reef) return ['#d8c4a8', '#d8d8dc'];
  return seam ? ['#ecd9c0', '#f2f1ea'] : ['#f6e6d0', '#fffaf2'];
};

/** The smoke: soft puffs that grow and fade (a points material with a size and an alpha per puff). */
function smokeMaterial(T) {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uColor: { value: new T.Color('#6a6670') }, uScale: { value: 400 } },
    vertexShader: /* glsl */ `
      attribute float aSize; attribute float aAlpha; attribute float aDark; varying float vA; varying float vD;
      uniform float uScale;
      void main() { vA = aAlpha; vD = aDark; vec4 mv = modelViewMatrix * vec4( position, 1.0 ); gl_PointSize = aSize * uScale / max( 0.5, -mv.z ); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; varying float vA; varying float vD;
      void main() { vec2 c = gl_PointCoord - 0.5; float r = length( c ); if ( r > 0.5 ) discard; float a = vA * smoothstep( 0.5, 0.15, r );
        gl_FragColor = vec4( mix( uColor * 1.25, uColor * 0.45, vD ), a );
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * The envelope of a fitted airship: an ellipsoid balloon over the ship, in the ship's frame, with its lines down to
 * the deck. Pure geometry (no scene): the ship hangs it when fitted, and hides it when not. `dims`: { len, beam,
 * mastTop } — the ship's length, its beam, and the height of the foremost mast's top over the waterline.
 */
export function buildEnvelope(T, kit, { len, beam, mastTop }) {
  const group = new T.Group(); group.name = 'envelope';
  const L = Math.max(6, len), r = Math.max(2.2, L * 0.14), cy = (mastTop ?? 8) + r * 0.75 + 1.2;
  const balloon = new T.Mesh(new T.IcosahedronGeometry(1, 2), kit.mat('#c0564a'));
  balloon.name = 'envelope-balloon';
  balloon.scale.set(r, r * 0.82, L * 0.42);
  balloon.position.set(0, cy, 0);
  balloon.castShadow = true; balloon.frustumCulled = false;
  kit.outline?.(balloon);
  group.add(balloon);
  // the lines: from the balloon's belly to four points on the deck
  const pts = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) pts.push(0, cy - r * 0.82, 0, sx * beam * 0.45, 1.2, sz * L * 0.32);
  const lg = new T.BufferGeometry();
  lg.setAttribute('position', new T.BufferAttribute(new Float32Array(pts), 3));
  const lines = new T.LineSegments(lg, new T.LineBasicMaterial({ color: '#3a3230' }));
  lines.name = 'envelope-lines'; lines.frustumCulled = false;
  group.add(lines);
  return group;
}

export function createWorldShip(kit, sea, { quality = 'alta', seed = 0, design: first = STARTER, interior = 14, sync = true, name = 'boat' } = {}) {
  const T = kit.T;
  const phone = quality === 'celular';
  const root = new T.Group(); root.name = name;
  root.rotation.order = 'YXZ';
  const ship = createShip(T, kit, { seed, detail: phone ? 'low' : 'high', interiorRadius: interior, worker: 'auto' });
  root.add(ship.group);
  let design = null, seenAnchors = null, L = null;
  const st = { x: 0, z: 0, h: 0, heel: 0, boom: 0.2, sail: 0, u: 0, w: 0, r: 0, v: 0, t: 0, rudder: 0, oars: 0, throttle: 0, steaming: false, slip: null };

  // ---- what hangs on the ship's anchors: the cloth, the pennant, the lantern's glow ------------------------------
  const sailMat = kit.make({ dual: true, side: T.DoubleSide });
  const NU = phone ? 7 : 11, NV = phone ? 9 : 15;
  let sails = [], pennant = null, lantern = null, halo = null, lanternAt = [0, 2, 3], envelope = null;
  const furlStay = [];
  function clearRig() {
    for (const s of sails) { s.mesh.parent?.remove(s.mesh); s.cloth.geometry.dispose(); }
    sails = [];
    for (const f of furlStay) { f.parent?.remove(f); f.geometry.dispose(); }
    furlStay.length = 0;
    if (pennant) { pennant.group.parent?.remove(pennant.group); pennant.dispose?.(); pennant = null; }
    if (envelope) { envelope.parent?.remove(envelope); envelope.traverse((o) => o.geometry?.dispose?.()); envelope = null; }
  }
  /** Hangs cloth on every sail the drawn ship's rig gives, and the pennant and the lantern; again when the ship changes. */
  function rig() {
    seenAnchors = ship.anchors;
    L = ship.nav.lines ?? null;
    clearRig();
    const A = ship.anchors;
    if (!A) return;
    const booms = ship.group.children.filter((c) => c.name === 'boom');
    A.masts.forEach((m, mi) => {
      for (const s of m.sails) {
        const quad = !!(s.throat && s.peak && s.kind !== 'topsail');
        const top = s.kind === 'topsail';
        const A0 = top ? s.throat : s.tack, C0 = top ? s.peak : s.clew;
        const H0 = quad ? s.throat : s.head, P0 = quad ? s.peak : null;
        const foot = sub3(C0, A0), footLen = len3(foot), fdir = norm3(foot);
        const tw = quad ? 0 : Math.min(0.3, 0.06 * footLen);
        const Htop = quad ? P0 : [H0[0] + fdir[0] * tw, H0[1] + fdir[1] * tw, H0[2] + fdir[2] * tw];
        const luffAt = (v) => lerp3(A0, H0, v), leechAt = (v) => lerp3(C0, Htop, v);
        const nrm = norm3(cross3(sub3(H0, A0), foot));
        const restAt = (u, v) => {
          const p = lerp3(luffAt(v), leechAt(v), u), chord = len3(sub3(leechAt(v), luffAt(v)));
          const b = 0.1 * chord * Math.sin(Math.PI * u) * (1 - 0.3 * v);
          return [p[0] + nrm[0] * b, p[1] + nrm[1] * b, p[2] + nrm[2] * b];
        };
        const loose = s.frame === 'ship';   // a headsail: held along its stay and at its clew only
        const pinned = loose ? (i, j) => i === 0 || (i === NU && j === 0) : top ? (i, j) => i === 0 || j === 0 : (i, j) => i === 0 || j === 0 || j === NV;
        const cloth = createCloth(T, { nu: NU, nv: NV, rest: restAt, pinned, colour: sailCol, iterations: phone ? 4 : 6 });
        const mesh = new T.Mesh(cloth.geometry, sailMat);
        mesh.castShadow = true; mesh.receiveShadow = false; mesh.frustumCulled = false; mesh.name = `sail-${s.kind}`;
        const parent = s.frame === 'boom' ? (ship.boomOf?.(mi) ?? booms[mi]) : ship.group;
        (parent ?? ship.group).add(mesh);
        const sail = { s, mesh, cloth, loose, top, quad, A0, C0, H0, P0, luffAt, leechAt, restAt, stay: norm3(sub3(H0, A0)), ang: 0, boom: s.frame === 'boom' };
        sail.pin = (i, j, out) => pinOf(sail, i, j, out);
        sails.push(sail);
        // a headsail stowed: a roll along its stay when it is down (the main's furl is the ship's own, on the boom)
        if (loose) {
          const l = len3(sub3(H0, A0));
          const g = new T.CylinderGeometry(0.06, 0.045, l, 6).translate(0, l / 2, 0);
          const f = new T.Mesh(g, kit.mat('#f0dcc4'));
          f.position.set(...A0); f.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(...sail.stay));
          ship.group.add(f); furlStay.push(f); sail.furl = f;
        }
      }
    });
    if (A.masts.length) {
      const m = A.masts[0];
      pennant = createFlag(kit, { w: 1.2, h: 0.28, pennant: true, color: ['#ff6f61', '#ff3f5a'], nu: 10, nv: 1 });
      pennant.group.position.set(m.top[0], m.top[1] + 0.12, m.top[2]);
      ship.group.add(pennant.group);
    }
    lanternAt = A.lantern ?? [0, (L ? L.sheerY(L.zStern) : 1) + 1.4, L ? L.zStern - 0.2 : 4];
    if (!halo) {
      halo = glowSprite(T, '#ffc46a', 1.6, 0, { fog: false });
      lantern = new T.Group(); lantern.add(halo); root.add(lantern);
    }
    lantern.position.set(...lanternAt);
    // the envelope: hung when the ship is fitted with one (a ship refitted on the slip gets it again here)
    if (envelope) { envelope.parent?.remove(envelope); envelope.traverse((o) => o.geometry?.dispose?.()); envelope = null; }
    envelope = buildEnvelope(T, kit, { len: len(), beam: half() * 2, mastTop: A.masts[0]?.top?.[1] ?? 8 });
    envelope.visible = Boolean(st.airFit);
    root.add(envelope);
    for (const sl of sails) sl.cloth.reset(sl.pin);
    smokeAt = A.funnel ?? null;
    slipKey = null;
  }
  // where each sail is held, lowered as `sail` comes down (the cloth slides down its luff and gathers)
  const jq = new T.Quaternion(), jv = new T.Vector3(), jAxis = new T.Vector3();
  function pinOf(sl, i, j, out) {
    const h = clamp(st.sail ?? 0, 0, 1), u = i / NU, v = j / NV, hh = Math.max(0.03, h);
    let p;
    if (sl.loose) {
      if (i === NU && j === 0) {
        // the clew, swung about the stay by the sheet
        jAxis.set(...sl.stay); jq.setFromAxisAngle(jAxis, sl.ang);
        jv.set(...sub3(sl.C0, sl.A0)).multiplyScalar(0.55 + 0.45 * h).applyQuaternion(jq);
        out[0] = sl.A0[0] + jv.x; out[1] = sl.A0[1] + jv.y; out[2] = sl.A0[2] + jv.z; return out;
      }
      p = sl.luffAt(j === NV ? hh : Math.max(0, v - (1 - h)));
    } else if (i === 0) p = sl.luffAt(j === NV ? hh : Math.max(0, v - (1 - h)));
    else if (j === 0) p = sl.top ? lerp3(sl.luffAt(0), sl.leechAt(0), u) : lerp3(sl.A0, sl.C0, u);
    else p = lerp3(sl.luffAt(hh), sl.leechAt(hh), u);   // the head (a gaff sail's gaff) comes down with the halyard
    out[0] = p[0]; out[1] = p[1]; out[2] = p[2]; return out;
  }

  // ---- the wake: a churned strip behind the stern and the two arms of the V ----------------------------------------
  const WN = 48, RIB = 3;
  const wPos = new Float32Array(RIB * WN * 2 * 3), wCol = new Float32Array(RIB * WN * 2 * 4), wIdx = [];
  for (let r = 0; r < RIB; r++) for (let i = 0; i < WN - 1; i++) { const a = (r * WN + i) * 2, b = a + 1, c = a + 2, d = a + 3; wIdx.push(a, c, b, b, c, d); }
  const wakeG = new T.BufferGeometry();
  wakeG.setAttribute('position', new T.BufferAttribute(wPos, 3));
  wakeG.setAttribute('color', new T.BufferAttribute(wCol, 4));
  wakeG.setIndex(wIdx);
  const wake = new T.Mesh(wakeG, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  wake.frustumCulled = false; wake.name = 'wake'; wake.renderOrder = 2;
  const trail = [];

  // ---- the water at the hull: the bow wave, foam along the lee rail, the lee deck awash, spray ----------------------
  const foamMat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const strip = (n, mat = foamMat) => {
    const g = new T.BufferGeometry(), idx = [];
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 2 * 3), 3));
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 2 * 4), 4));
    for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    g.setIndex(idx);
    const m = new T.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 3;
    return m;
  };
  const BWN = 12;
  const bowWaves = [strip(BWN), strip(BWN)], leeFoam = strip(16), awash = strip(14, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide }));
  // a churn of white water behind the propeller while the engine pushes
  const churn = strip(10);
  for (const m of [...bowWaves, leeFoam, awash, churn]) root.add(m);
  const SPN = phone ? 80 : 180;
  const spP = new Float32Array(SPN * 3), spV = new Float32Array(SPN * 3), spL = new Float32Array(SPN);
  const spG = new T.BufferGeometry(); spG.setAttribute('position', new T.BufferAttribute(spP, 3));
  const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,0.7)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; })();
  const spray = new T.Points(spG, new T.PointsMaterial({ color: '#ffffff', map: dotTex, size: 0.8, transparent: true, opacity: 0.9, depthWrite: false }));
  spray.frustumCulled = false; spray.name = 'spray';
  for (let i = 0; i < SPN; i++) spP[i * 3 + 1] = -1e4;
  let spNext = 0;
  const foam = new T.Color('#ffffff');
  const putStrip = (m, pts, col) => {
    const P = m.geometry.attributes.position.array, Cc = m.geometry.attributes.color.array;
    pts.forEach(([a, b, alpha, c], i) => { P.set([...a, ...b], i * 6); const k = c ?? foam; Cc.set([k.r, k.g, k.b, alpha, k.r, k.g, k.b, alpha * (col ?? 1)], i * 8); });
    m.geometry.attributes.position.needsUpdate = true; m.geometry.attributes.color.needsUpdate = true;
  };

  // ---- the smoke from the funnel --------------------------------------------------------------------------------
  const SMN = phone ? 48 : 96;
  const smP = new Float32Array(SMN * 3), smV = new Float32Array(SMN * 3), smS = new Float32Array(SMN), smA = new Float32Array(SMN), smD = new Float32Array(SMN), smL = new Float32Array(SMN), smL0 = new Float32Array(SMN);
  for (let i = 0; i < SMN; i++) smP[i * 3 + 1] = -1e4;
  const smG = new T.BufferGeometry();
  smG.setAttribute('position', new T.BufferAttribute(smP, 3));
  smG.setAttribute('aSize', new T.BufferAttribute(smS, 1));
  smG.setAttribute('aAlpha', new T.BufferAttribute(smA, 1));
  smG.setAttribute('aDark', new T.BufferAttribute(smD, 1));
  const smokeMesh = new T.Points(smG, smokeMaterial(T));
  smokeMesh.frustumCulled = false; smokeMesh.name = 'smoke'; smokeMesh.renderOrder = 4;
  let smNext = 0, smAcc = 0, smokeAt = null;

  // ---- the motion -------------------------------------------------------------------------------------------------
  const M = { y: 0, vy: 0, p: 0, vp: 0, ro: 0, vr: 0, last: null, depth: 0, spray: 0, boom: 0.2, swell: 1, lastF: null, alt: 0 };
  const tmpV = new T.Vector3(), inverse = new T.Matrix4();
  const len = () => (L ? L.length : 9), half = () => (L ? L.beam / 2 : 1.5);
  const hbAt = (z) => (L ? Math.max(0, L.hb(clamp(z, L.zBow, L.zStern))) : 1.4);
  const zBow = () => (L ? L.zBow : -4.5), zStern = () => (L ? L.zStern : 4.5);
  const deckYAt = (z) => (L ? L.deckY(clamp(z, L.zBow, L.zStern)) : 0.8);

  function emitSpray(k) {
    const n = Math.round(k * (phone ? 30 : 80));
    const [bx, bz] = [-Math.sin(st.h), -Math.cos(st.h)], [sx, sz] = [Math.cos(st.h), -Math.sin(st.h)];
    for (let j = 0; j < n; j++) {
      const i = spNext; spNext = (spNext + 1) % SPN;
      const side = j % 2 ? 1 : -1, along = zBow() + 0.9 + Math.random() * Math.min(2, 0.15 * len());
      tmpV.set(side * (hbAt(along) + 0.1), 0.3 + Math.random() * 0.4, along).applyMatrix4(root.matrixWorld);
      spP.set([tmpV.x, tmpV.y, tmpV.z], i * 3);
      const out = 1.5 + Math.random() * 2.5 * k, up = 2.5 + Math.random() * 4 * k;
      spV.set([sx * side * out + bx * st.u * 0.5, up, sz * side * out + bz * st.u * 0.5], i * 3);
      spL[i] = 0.7 + Math.random() * 0.6;
    }
  }

  // the ship on a yard's slip: standing level on its cradle, its keel clear of the water and of the ground
  let slipKey = null, cradle = null;
  const SLIP_AFT = 12, placed = { x: 0, z: 0, h: 0 };
  function slipPose(x, z, h) {
    const lv = sea.level, bx = -Math.sin(h), bz = -Math.cos(h);
    let g = -Infinity;
    for (let k = -4; k <= 4; k++) { const f = (k / 4) * len() * 0.45; g = Math.max(g, terrainY(x + bx * f, z + bz * f)); }
    const keel = Math.max(lv + 0.45, g + 0.7);
    return keel + (L ? L.draft : 1.6);
  }
  function buildCradle(x, z, h, y) {
    if (cradle) { cradle.parent?.remove(cradle); cradle.traverse((o) => o.geometry?.dispose()); cradle = null; }
    if (!L) return;
    // one mesh for the whole cradle: a keel block stack every 3 m along the keel on a ground timber, bilge blocks
    // under the turn of the bilge where the ship is broad, and a shore each side every other station
    const B = parts(kit), wood = ['#8a5a44', '#a06a50'], woodL = ['#b07a4e', '#c89060'], woodD = ['#6e4636', '#82543e'];
    const bx = -Math.sin(h), bz = -Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
    const keelY = y - L.draft, span = L.length * 0.84, n = Math.max(5, Math.round(span / 3) + 1);
    const tmpA = new T.Vector3(), tmpB = new T.Vector3(), up = new T.Vector3(0, 1, 0), q = new T.Quaternion();
    const strut = (a, b, r, c) => { const l = a.distanceTo(b); q.setFromUnitVectors(up, tmpB.copy(b).sub(a).normalize()); B.add(new T.CylinderGeometry(r * 0.9, r, l, 5), new T.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new T.Vector3(1, 1, 1)), c); };
    for (let k = 0; k < n; k++) {
      const zl = -span / 2 + (k / (n - 1)) * span, wx = x + bx * (-zl), wz = z + bz * (-zl), gy = terrainY(wx, wz);
      const hgt = Math.max(0.2, keelY - gy);
      // the ground timber across, and the stack of blocks on it with a cap
      B.box(Math.max(1.4, half() * 1.1), 0.18, 0.4, wx, gy - 0.05, wz, woodD, h);
      B.box(0.7, hgt - 0.12, 0.6, wx, gy + 0.12, wz, k % 2 ? wood : woodL, h);
      B.box(0.8, 0.12, 0.7, wx, keelY - 0.12, wz, woodD, h);
      // bilge blocks where the bottom is flat and broad enough
      const yb = -L.draft * 0.55, xb = L.halfAt(zl, yb);
      if (xb > 1.2) for (const sd of [1, -1]) {
        const px = wx + rx * sd * xb * 0.7, pz = wz + rz * sd * xb * 0.7, g2 = terrainY(px, pz), top = y + yb - 0.05;
        if (top - g2 > 0.3) B.box(0.5, top - g2, 0.5, px, g2, pz, wood, h);
      }
      if (k % 2) continue;
      // a shore each side, from the ground out to the turn of the bilge
      for (const sd of [1, -1]) {
        const ys = -L.draft * 0.3, xs = Math.max(0.3, L.halfAt(zl, ys)), out = xs + 1.2 + L.draft * 0.3;
        tmpA.set(wx + rx * sd * out, terrainY(wx + rx * sd * out, wz + rz * sd * out), wz + rz * sd * out);
        strut(tmpA.clone(), new T.Vector3(wx + rx * sd * xs, y + ys, wz + rz * sd * xs), 0.08, woodL);
      }
    }
    const g = B.mesh('cradle');
    cradle = g;
    root.parent?.add(g);
  }

  /**
   * Places the ship at the sea's time t: { x, z, h, u, w, r, heel, rudder, sail, sheet, boom, beta, attack, v } as
   * sail.js gives it, with `throttle` (-0.5..1) and `steaming` (true while the engine has fuel and runs), `oars`,
   * and `slip` (truthy: the ship stands on a yard's slip at x, z, heading h, out of the water). An airship adds
   * `alt` (its height over the waterline, from air.altOf — the shown height eases toward it) and `airFit` (the
   * envelope is bent on: the balloon is drawn over the ship).
   */
  function set(s, t) {
    if (seenAnchors !== ship.anchors) rig();
    Object.assign(st, { heel: 0, boom: 0.2, sail: 0, u: 0, w: 0, r: 0, v: 0, rudder: 0, oars: 0, throttle: 0, steaming: false, slip: null }, s, { t });
    if (s.u == null && s.v != null) st.u = s.v;
    const { x, z, h } = st;
    const dt = M.last == null || t - M.last > 1 || t < M.last ? null : t - M.last;
    M.last = t;
    // the airship's height: the shown altitude eases toward the state's (the climb is gradual to the eye, as the
    // sea's heave is); a ship on the slip is on the ground, whatever the state says
    const altT = st.slip ? 0 : (st.alt ?? 0);
    if (dt == null) M.alt = altT; else M.alt += (altT - M.alt) * (1 - Math.exp(-dt * 1.5));
    if (envelope) envelope.visible = Boolean(st.airFit);
    const bx = -Math.sin(h), bz = -Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
    if (st.slip) {
      st.sail = 0; st.u = 0; st.heel = 0;
      // a ship longer than the slip lies with its stern at the slip's head and the rest out over the water (the bow
      // is to the sea), not run up the bank behind the yard: it is moved bow-wards by what passes 12 m aft of the berth
      const sh = Math.max(0, len() / 2 - SLIP_AFT), px = x + bx * sh, pz = z + bz * sh;
      placed.x = px; placed.z = pz; placed.h = h;
      const y = slipPose(px, pz, h), key = `${px.toFixed(2)},${pz.toFixed(2)},${h.toFixed(3)},${y.toFixed(2)},${L?.length}`;
      root.position.set(px, y, pz); root.rotation.set(0, h, 0); root.updateMatrixWorld(true);
      if (key !== slipKey) { slipKey = key; buildCradle(px, pz, h, y); }
      M.y = y; M.vy = 0; M.p = 0; M.vp = 0; M.ro = 0; M.vr = 0;
      trail.length = 0;
    } else {
      if (slipKey !== null) { slipKey = null; if (cradle) { cradle.parent?.remove(cradle); cradle = null; } }
      const fa = 0.4 * len(), ab = half() * 0.85;
      const at = (f, r) => sea.height(x + bx * f + rx * r, z + bz * f + rz * r, t);
      const hb = at(fa, 0), hs = at(-fa, 0), hp = at(0, -ab), hr = at(0, ab), hc = at(0, 0);
      const yT = (hb + hs + hp + hr + 2 * hc) / 6, pT = Math.atan2(hb - hs, 2 * fa), rT = Math.atan2(hr - hp, 2 * ab) * 0.6;
      // a bigger ship answers the sea slower
      const kk = clamp(9 / len(), 0.45, 1);
      if (dt == null || Math.abs(M.y - yT) > 5) Object.assign(M, { y: yT, vy: 0, p: pT, vp: 0, ro: rT, vr: 0, depth: 0 });
      else {
        const n = Math.max(1, Math.ceil(dt / 0.02)), d = dt / n;
        for (let i = 0; i < n; i++) {
          M.vy += (7 * kk * (yT - M.y) - 3.2 * M.vy) * d; M.y += M.vy * d;
          M.vp += (5 * kk * (pT - M.p) - 2.4 * M.vp) * d; M.p += M.vp * d;
          M.vr += (3 * kk * (rT - M.ro) - 1.3 * M.vr) * d; M.ro += M.vr * d;
        }
        const depth = hb - (M.y + Math.sin(M.p) * fa), rate = (depth - M.depth) / Math.max(dt, 1e-3);
        M.depth = depth;
        const slam = M.alt > 0.5 ? 0 : st.u > 1.2 && depth > 0.04 && rate > 0.3 ? clamp((rate - 0.2) * 0.8 * (st.u / 3.5) * (0.5 + 0.5 * M.swell), 0, 1) : 0;
        if (slam > 0.05 && M.spray < slam) { M.vp += slam * 0.5 * kk; emitSpray(slam); }
        const dust = clamp((st.u - 2.5) / 4, 0, 1) * clamp((M.swell - 1.2) / 1.5, 0, 1);
        if (dust > 0 && Math.random() < dust * dt * 6) emitSpray(dust * 0.35);
        M.spray = Math.max(M.spray * Math.exp(-dt / 0.6), slam, dust * 0.4);
      }
      const idle = 1 - clamp(Math.abs(st.u) / 1.5, 0, 1);
      const roll = M.ro - (st.heel ?? 0) + 0.025 * idle * kk * Math.sin(t * 0.55 + 1) + 0.008 * Math.sin(t * 0.9);
      root.position.set(x, M.y + 0.02 - 0.08 * Math.min(1, Math.abs(st.heel ?? 0) * 2.5) + M.alt, z);
      root.rotation.set(M.p + 0.01 * idle * Math.sin(t * 0.43), h, roll);
      root.updateMatrixWorld(true);
    }

    // the wind the ship feels, in its own frame; how the sails draw and shake
    const w = windAt(x, z, t);
    const ax = w[0] - (bx * st.u + rx * st.w), az = w[1] - (bz * st.u + rz * st.w);
    const c = Math.cos(h), sn = Math.sin(h);
    const local = [ax * c - az * sn, ax * sn + az * c];
    const hoist = clamp(st.sail ?? 0, 0, 1);
    const betaNow = st.beta ?? meet(st, w).beta;
    const attack = st.attack ?? Math.max(0, betaNow - Math.abs(st.boom));
    const luff = Math.max(clamp(1 - attack / 0.12, 0, 1), clamp((NO_GO - betaNow) / 0.25, 0, 1));
    const lift = Math.min(1, wing(attack)[0] / 1.35) * (1 - 0.8 * luff);
    const want = (st.boom ?? 0) * (0.35 + 0.65 * hoist);
    M.boom += clamp(want - M.boom, -(dt ?? 1) * 1.6, (dt ?? 1) * 1.6);
    const boomAng = M.boom;
    for (const sl of sails) {
      if (sl.loose) sl.ang += clamp(boomAng * 0.8 - sl.ang, -(dt ?? 1) * 1.8, (dt ?? 1) * 1.8);
      sl.mesh.visible = hoist > 0.02;
      if (sl.furl) { sl.furl.visible = hoist < 0.98; sl.furl.scale.set(1 - hoist * 0.5, 1, 1 - hoist * 0.5); }
      if (!sl.mesh.visible) continue;
      if (dt == null) { sl.cloth.reset(sl.pin); continue; }
      let wl = [local[0], 0, local[1]];
      if (sl.boom) { const cb = Math.cos(-boomAng), sb = Math.sin(-boomAng); wl = [local[0] * cb + local[1] * sb, 0, -local[0] * sb + local[1] * cb]; }
      sl.cloth.step(dt, { wind: wl, lift: lift * hoist, luff: luff * hoist, t, floor: sl.boom ? 0.03 : null }, sl.pin);
    }
    if (pennant) pennant.update(t, local);
    // the wake: where the stern has been; the propeller's push stirs it even before she gathers way. In the air
    // there is no wake: the stern leaves nothing on the water below.
    const push = st.steaming ? Math.abs(st.throttle ?? 0) : 0;
    const back = len() / 2 + 0.1, sx = x - bx * back, sz = z - bz * back, last = trail[trail.length - 1];
    if (M.alt < 0.5 && !st.slip && (!last || Math.hypot(sx - last.x, sz - last.z) > 0.9 || t - last.t > 1.5)) trail.push({ x: sx, z: sz, t, v: Math.max(Math.abs(st.u), push * 2.4), dx: rx, dz: rz, push });
    while (trail.length > WN || (trail.length && t - trail[0].t > 16) || (trail.length && trail[0].t > t)) trail.shift();
    return api;
  }

  /** Everything that moves with the world each frame: the ship's movers and its rooms near the eye, the wake, the foam, the spray, the smoke, the lantern. */
  // ---- the hull from inside: the shell is drawn from outside only, so from a hold (or through a hatch) the eye saw
  // through it, and inside the waterplane the sea is masked, which left the clear colour (black). The shell's own
  // geometry drawn again from its back, as dark planking lit by the ship's lamps, closes it.
  const SHELL = new Set(['top', 'topB', 'boot', 'bottom', 'trim', 'keel']);
  const innerMat = kit.make({ color: '#8a6448', flat: true, side: T.BackSide });
  let lineEvery = 0;
  function lineHull() {
    const out = ship.group.getObjectByName('ship-outside'); if (!out) return;
    for (const m of out.children) {
      if (!m.isMesh || !SHELL.has(m.name) || m.userData.inner) continue;
      const i = new T.Mesh(m.geometry, innerMat); i.name = `${m.name}-inside`; i.receiveShadow = true; i.raycast = () => {}; i.userData.lining = true;
      m.userData.inner = i; m.add(i);
    }
  }
  /** Lamps below deck, along the middle line, for the world's pool of lights; lit by day too when the eye is aboard or close. */
  const lampV = [];
  function insideLamps(eye) {
    if (!eye) return [];
    inverse.copy(root.matrixWorld).invert(); tmpV.set(eye[0], eye[1], eye[2]).applyMatrix4(inverse);
    const L = len(), near = Math.abs(tmpV.z) < L / 2 + 3 && Math.abs(tmpV.x) < half() + 3 && tmpV.y < deckYAt(tmpV.z) + 3;
    if (!near || st.slip) return [];
    const n = Math.max(1, Math.min(4, Math.round(L / 9))), y = deckYAt(0) - 0.55, out = [];
    for (let i = 0; i < n; i++) {
      const z = zBow() + (i + 0.5) * (zStern() - zBow()) / n;
      lampV[i] ??= new T.Vector3(); lampV[i].set(0, y, z).applyMatrix4(root.matrixWorld);
      out.push({ pos: lampV[i], power: 5, range: Math.max(6, half() * 2.6), color: '#ffcf8a', always: true });
    }
    return out;
  }

  function frame(t, lamps, Lk, wx = {}, eye = null) {
    if (seenAnchors !== ship.anchors) { rig(); lineEvery = 0; }
    if (lineEvery-- <= 0) { lineHull(); lineEvery = 30; }
    if (wx.swell) M.swell = wx.swell;
    const dtf = M.lastF == null ? 1 / 60 : clamp(t - M.lastF, 0, 0.1);
    M.lastF = t;
    // the ship's own movers: booms, the wheel, the rudder, the propeller; the inside drawn when the eye comes near
    let eyeL = null;
    if (eye) { inverse.copy(root.matrixWorld).invert(); tmpV.set(eye[0], eye[1], eye[2]).applyMatrix4(inverse); eyeL = [tmpV.x, tmpV.y, tmpV.z]; }
    ship.update(t, { eye: eyeL, state: { boom: M.boom, rudder: st.rudder ?? 0, sail: clamp(st.sail ?? 0, 0, 1), throttle: st.steaming ? st.throttle ?? 0 : 0 } });
    if (Lk) foam.set(Lk.foam);
    // the wake's ribbons, laid again each frame on the sea's surface
    const n = trail.length;
    for (let i = 0; i < WN; i++) {
      const p = trail[Math.max(0, n - 1 - i)] ?? { x: st.x, z: st.z, t, v: 0, dx: 1, dz: 0, push: 0 };
      const age = Math.max(0, t - p.t), on = i < n ? 1 : 0, sp = clamp(p.v / 2.2, 0, 1);
      const spread = half() * 0.6 + age * p.v * 0.34;
      const R = [
        [0, 0.45 + age * 0.12 + 0.3 * (p.push ?? 0), on * Math.max(sp * 0.5, (p.push ?? 0) * 0.85) * Math.max(0, 1 - age / 5)],
        [spread, 0.16 + age * 0.03, on * sp * 0.75 * Math.max(0, 1 - age / 11)],
        [-spread, 0.16 + age * 0.03, on * sp * 0.75 * Math.max(0, 1 - age / 11)],
      ];
      R.forEach(([o, ww, a], r) => {
        const x0 = p.x + p.dx * (o + ww), z0 = p.z + p.dz * (o + ww), x1 = p.x + p.dx * (o - ww), z1 = p.z + p.dz * (o - ww);
        const k = (r * WN + i) * 2;
        wPos.set([x0, sea.height(x0, z0, t) + 0.05, z0, x1, sea.height(x1, z1, t) + 0.05, z1], k * 3);
        const edge = i === 0 || i === WN - 1 ? 0 : a;
        wCol.set([foam.r, foam.g, foam.b, edge, foam.r, foam.g, foam.b, edge], k * 4);
      });
    }
    wakeG.attributes.position.needsUpdate = true; wakeG.attributes.color.needsUpdate = true;
    wake.visible = !st.slip;
    // the bow wave: a curl from the stem along each side, taller and further aft the faster she goes
    const k = st.slip ? 0 : clamp(Math.abs(st.u) / 4.5, 0, 1), heel = st.heel ?? 0, zb = zBow();
    bowWaves.forEach((m, si) => {
      const side = si ? 1 : -1, pts = [];
      for (let i = 0; i < BWN; i++) {
        const f = i / (BWN - 1), zz = zb + 0.25 + f * (1.2 + 0.36 * len() * k), hbz = hbAt(zz) + 0.02;
        const yW = side * hbz * Math.tan(heel) * 0.9;
        const curl = (0.08 + 0.3 * k) * Math.sin(Math.PI * Math.min(1, f * 1.4)), out = 0.25 + 1.1 * k * f;
        const a = k * (1 - f) ** 0.7 * 0.9;
        pts.push([[side * hbz, yW + 0.16, zz], [side * (hbz + out), yW + 0.1 + curl, zz + 0.2 * f], a]);
      }
      putStrip(m, pts);
    });
    const lee = heel >= 0 ? 1 : -1, ah = Math.abs(heel), lf = st.slip ? 0 : clamp((ah - 0.22) / 0.2, 0, 1) * clamp(k * 2 + 0.3, 0, 1);
    {
      const pts = [], z0 = zb + 0.15 * len(), z1 = zStern() - 0.12 * len();
      for (let i = 0; i < 16; i++) {
        const zz = z0 + (i / 15) * (z1 - z0), hbz = hbAt(zz) + 0.03, yW = lee * hbz * Math.tan(heel) * 0.95;
        pts.push([[lee * hbz, yW + 0.12, zz], [lee * (hbz + 0.35 + 0.4 * k), yW + 0.1, zz], lf * Math.sin(Math.PI * i / 15) * 0.9]);
      }
      putStrip(leeFoam, pts);
    }
    {
      const aw = st.slip ? 0 : clamp((ah - 0.5) / 0.12, 0, 1), pts = [], green = new T.Color(Lk?.sea ?? '#38d4e8').lerp(foam, 0.25);
      const z0 = zb + 0.2 * len(), z1 = zStern() - 0.15 * len();
      for (let i = 0; i < 14; i++) {
        const zz = z0 + (i / 13) * (z1 - z0), hbz = (L ? L.deckHalf(zz) : hbAt(zz) - 0.15) - 0.02, dy = deckYAt(zz);
        const xIn = Math.max(0.2, dy / Math.max(0.05, Math.tan(ah) * 0.95)), y0 = hbz * Math.tan(ah) * 0.95;
        pts.push([[lee * hbz, Math.max(dy + 0.02, y0), zz], [lee * Math.min(hbz, xIn), dy + 0.02, zz], aw * 0.75 * Math.sin(Math.PI * (i + 0.5) / 14), green]);
      }
      putStrip(awash, pts, 0.6);
    }
    // the churn behind the propeller: white water stirred under the stern by the engine's push
    {
      const push = st.slip || !st.steaming ? 0 : Math.abs(st.throttle ?? 0), zs = zStern(), pts = [];
      for (let i = 0; i < 10; i++) {
        const f = i / 9, zz = zs + 0.2 + f * (1.5 + 3 * push), wdt = 0.35 + 0.9 * f * push;
        pts.push([[-wdt, 0.08, zz], [wdt, 0.08, zz], push * 0.85 * Math.sin(Math.PI * Math.min(1, f * 1.2 + 0.1)) * (1 - 0.6 * f)]);
      }
      putStrip(churn, pts);
    }
    // the spray: blown downwind as it falls
    const wnd = windAt(st.x, st.z, t);
    let any = false;
    for (let i = 0; i < SPN; i++) {
      if (spL[i] <= 0) continue;
      spL[i] -= dtf; any = true;
      if (spL[i] <= 0) { spP[i * 3 + 1] = -1e4; continue; }
      spV[i * 3] += (wnd[0] - spV[i * 3]) * 0.9 * dtf; spV[i * 3 + 2] += (wnd[1] - spV[i * 3 + 2]) * 0.9 * dtf; spV[i * 3 + 1] -= 9.8 * dtf;
      spP[i * 3] += spV[i * 3] * dtf; spP[i * 3 + 1] += spV[i * 3 + 1] * dtf; spP[i * 3 + 2] += spV[i * 3 + 2] * dtf;
    }
    if (any) spG.attributes.position.needsUpdate = true;
    spray.material.color.copy(foam);
    // the smoke: puffs out of the funnel by the throttle while the engine runs, rising, blown downwind, spreading
    {
      const thr = st.steaming ? clamp(Math.abs(st.throttle ?? 0), 0, 1) : 0;
      if (smokeAt && thr > 0.01) {
        const funnel = smokeAt.kind === 'funnel', rate = (funnel ? 3 : 2) + (funnel ? 16 : 8) * thr;
        smAcc += dtf * rate;
        while (smAcc >= 1) {
          smAcc -= 1;
          const i = smNext; smNext = (smNext + 1) % SMN;
          tmpV.set(...smokeAt.top).applyMatrix4(root.matrixWorld);
          smP.set([tmpV.x + (Math.random() - 0.5) * 0.1, tmpV.y, tmpV.z + (Math.random() - 0.5) * 0.1], i * 3);
          smV.set([(Math.random() - 0.5) * 0.3, (funnel ? 1.4 : 0.6) + thr * 1.6, (Math.random() - 0.5) * 0.3], i * 3);
          smL0[i] = smL[i] = (funnel ? 3.2 : 1.6) + Math.random() * 1.2;
          smD[i] = clamp(0.25 + 0.6 * thr + (Math.random() - 0.5) * 0.2, 0, 1);
        }
      } else smAcc = 0;
      let anyS = false;
      const big = smokeAt?.kind === 'funnel' ? 1 : 0.45;
      for (let i = 0; i < SMN; i++) {
        if (smL[i] <= 0) { if (smA[i] !== 0) { smA[i] = 0; anyS = true; } continue; }
        smL[i] -= dtf; anyS = true;
        if (smL[i] <= 0) { smP[i * 3 + 1] = -1e4; smA[i] = 0; continue; }
        const age = 1 - smL[i] / smL0[i];
        smV[i * 3] += (wnd[0] * 0.8 - smV[i * 3]) * 0.6 * dtf; smV[i * 3 + 2] += (wnd[1] * 0.8 - smV[i * 3 + 2]) * 0.6 * dtf; smV[i * 3 + 1] *= 1 - 0.35 * dtf;
        smP[i * 3] += smV[i * 3] * dtf; smP[i * 3 + 1] += smV[i * 3 + 1] * dtf; smP[i * 3 + 2] += smV[i * 3 + 2] * dtf;
        smS[i] = big * (0.35 + 2.4 * age);
        smA[i] = 0.75 * Math.min(1, age * 8) * (1 - age) ** 1.5;
      }
      if (anyS) { smG.attributes.position.needsUpdate = true; smG.attributes.aSize.needsUpdate = true; smG.attributes.aAlpha.needsUpdate = true; smG.attributes.aDark.needsUpdate = true; }
      if (Lk) smokeMesh.material.uniforms.uColor.value.set(Lk.fog ?? '#a8a4b0').lerp(new T.Color('#5a5660'), 0.6);
    }
    // the lantern's glow at night
    if (halo) { halo.material.opacity = 0.9 * lamps; halo.scale.setScalar(1.2 + 2.2 * lamps); }
  }

  /** The height one stands at over local (x, z) near the height `y` (on deck when left out), or null where nobody stands. */
  function standAt(x, z, y) {
    const nav = ship.nav;
    if (!nav?.land) return null;
    const b = nav.land(x, z, y ?? deckYAt(z));
    if (!b || Math.hypot(b.x - x, b.z - z) > 0.05) return null;
    return b.y;
  }
  /** Where one may stand nearest local (x, z) for feet near `y`: nav.land's pushed-out [x, y, z] (out of furniture and walls), or null. */
  function standPoint(x, z, y) {
    const b = ship.nav?.land?.(x, z, y ?? deckYAt(z));
    return b ? [b.x, b.y, b.z] : null;
  }
  const toArr = (v) => [v.x, v.y, v.z];
  const api = {
    group: root, wake, sprayMesh: spray, smokeMesh, set, frame, ship,
    /** The ship drawn from `design` (null: the starter). The first is drawn at once; a change is solved by a worker and shows when ready. */
    setDesign(d, { now } = {}) {
      d = d ?? STARTER;
      const at = now ?? !ship.solution();
      design = d;
      ship.set(d, { now: at });
      if (at) rig();
      return api;
    },
    get design() { return design; },
    /** True while a new design is being solved (the old ship still shows). */
    busy: () => ship.busy(),
    /** How much spray is flying off the bow now, 0..1 (for the game's sound). */
    get spray() { return M.spray; },
    /** The walkable height on deck (or a house's floor at deck height) over local [x, z], or null off it. */
    deck: (l) => standAt(l[0], l[1]),
    /** The walk aboard in the ship's frame: the feet [x, y, z] trying to step by (dx, dz) → [x, y, z] (`.off` past a gap in the rail). */
    walk: (feet, dx, dz) => ship.nav.step(feet, [feet[0] + dx, feet[1], feet[2] + dz]),
    /** The height to stand at over local (x, z) for feet near `y`, or null. */
    stand: (x, z, y) => standAt(x, z, y),
    /** The pushed-out place to stand nearest local (x, z): [x, y, z] clear of furniture, or null off the ship. */
    standPoint: (x, z, y) => standPoint(x, z, y),
    /** What the feet [x, y, z] are in: { room, use, level } below deck, { house, style } in a house, null on deck. */
    inside: (feet) => ship.nav.inside(feet),
    /** The ship's own walk (shipNav), in its frame. */
    get nav() { return ship.nav; },
    /** A local point ([x, z] on the deck, or [x, y, z]) in the world, where the ship is now. */
    toWorld(l) {
      // a deck spot lands where one may stand (pushed out of furniture), so nobody is put inside a bench
      const p = l.length === 2 ? (standPoint(l[0], l[1]) ?? [l[0], deckYAt(l[1]), l[1]]) : l;
      tmpV.set(p[0], p[1], p[2]).applyMatrix4(root.matrixWorld);
      return toArr(tmpV);
    },
    /** A world point in the ship's frame, [x, y, z]. */
    toLocal(w) { inverse.copy(root.matrixWorld).invert(); tmpV.set(w[0], w[1], w[2]).applyMatrix4(inverse); return toArr(tmpV); },
    /** Where one stands to steer: local [x, z]. */
    get helmAt() { const h = ship.anchors?.helm; return h ? [h.at[0], h.at[2]] : [0, zStern() - 1]; },
    /** Where one steps aboard from a pier or the water: local [x, z] just inside the gaps in the rail. */
    get boardAt() { return ship.anchors?.boarding?.length ? ship.anchors.boarding : [[-(half() - 0.4), 0], [half() - 0.4, 0]]; },
    /** The old boat's walk on deck: from local [x, z] by (dx, dz) → [x, y, z], on the weather deck. */
    move(l, dx, dz) { const f = standPoint(l[0], l[1]) ?? [l[0], deckYAt(l[1]), l[1]]; const r = ship.nav.step(f, [f[0] + dx, f[1], f[2] + dz]); return [r[0], r[1], r[2]]; },
    get state() { return { ...st }; },
    /** The lamps below deck ({ pos, power, range, color, always }) while the eye is aboard or near. */
    insideLamps: (eye) => insideLamps(eye),
    lanternWorld: () => { tmpV.set(...lanternAt).applyMatrix4(root.matrixWorld); return tmpV.clone(); },
    get dims() { return { length: len(), beam: half() * 2, deck: deckYAt(0), draft: L ? L.draft : 1.6, zBow: zBow(), zStern: zStern(), mastTop: Math.max(0, ...(ship.anchors?.masts ?? []).map((m) => m.top[1])) }; },
    get anchors() { return ship.anchors; },
    /** The davit's hang: { at: [x, y, z] in the ship's frame, heading 'across' | 'along' }, or null. */
    get davit() { return ship.anchors?.davit ?? null; },
    /** The cell of the design a ray meets, in the ship's frame. See world.shipPick. */
    cellBox: (d, cell) => (ship.solution() ? shipCellBox(d, ship.solution(), cell, L) : null),
    /** The waterplane for the sea's mask: half-breadths at the waterline along the hull. */
    waterplane(n = 24) {
      if (!L) return null;
      const out = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const z = L.zBow + ((i + 0.5) / n) * (L.zStern - L.zBow);
        for (let k = 0; k < 3; k++) out[i * 3 + k] = Math.max(0, L.halfAt(z, [-0.5, 0, 0.6][k]) - 0.04);
      }
      return { z0: L.zBow, z1: L.zStern, n, hb: out };
    },
    get onSlip() { return !!st.slip; },
    /** Where the ship is drawn: { x, z, h } (on a slip a long ship lies further out than the berth it was given). */
    get placed() { return st.slip ? { ...placed } : { x: st.x, z: st.z, h: st.h }; },
    dispose() { clearRig(); ship.dispose(); },
  };
  // the first ship at once (the two's boat must be there from the first frame); a trader's by the worker
  api.setDesign(first, { now: sync });
  set({ x: 0, z: 0, h: 0 }, 0);
  return api;
}
