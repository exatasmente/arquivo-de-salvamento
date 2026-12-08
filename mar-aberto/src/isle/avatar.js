// The two people of the sea, on the body every person shares (body.js), moved by body-motion.js (every action with
// anticipation and follow-through, and springs on top) and wearing the pack (pack.js: the balloon and the glider).
// Two of them, told apart at a glance: 0 is the taller, in a long coat, short hair under a cap; 1 is shorter, in a short
// jacket, the hair tied up in a bun, a scarf. Six tones, a change of paint on the same body (the coat, the trousers, the
// accent), and the pack's cloth in the coat's colour so the two are told apart in the sky. `echo: true` draws the pale
// see-through figure the other time shows of someone. Drawn with the kit: the light, the shadow and the ink.
//
// The pose comes in at about ten a second (set) or every frame; the body follows it smoothly in update(t, eye).
// The calls (the contract's "CHARACTER's calls"): set(pose), wave(), strike(kind), hurt(dir), snap(t), points,
// eyeHeight, pose, root, dispose().
import { bodyParts, rig, paintOf, bodyExtra, BONE, NB, HOLD_PROP, PACK_POINT, EYE_HEIGHT, boneToBody } from './body.js';
import { createMotion, FLIGHT_TIMES } from './body-motion.js';
import { createPack } from './pack.js';

export const TONES = [
  { coat: '#c0564a', legs: '#3a3f52', accent: '#f2dcb0' },   // brick
  { coat: '#4a7ac0', legs: '#34364a', accent: '#f0c878' },   // blue
  { coat: '#6a9a58', legs: '#4a4236', accent: '#f0ead8' },   // olive
  { coat: '#e0a84a', legs: '#3e4250', accent: '#8a3a30' },   // mustard
  { coat: '#8a5aa0', legs: '#34343e', accent: '#f4e6d0' },   // plum
  { coat: '#ece4d2', legs: '#525868', accent: '#4a7aa8' },   // cream
];
/** The two bodies: their build, hair, hat and cut of clothes (the colours come from the tone). */
export const PLAYERS = [
  { k: 1.0, girth: 1.0, hair: 'crop', hat: 'cap', scarf: false, skin: '#e4b48e', hairCol: '#3a2c26', sleeve: 1, legs: 1, coat: 0.5, belt: true },
  { k: 0.93, girth: 0.96, hair: 'bun', hat: null, scarf: true, skin: '#a8744f', hairCol: '#2a1c16', sleeve: 0.62, legs: 1, coat: 0, stripes: false },
];
export { FLIGHT_TIMES, PACK_POINT };
/** In flight `pos` is the harness: this far straight above the feet (the game's `HARNESS`). */
export const HARNESS = 1.1;
const TOOLS = ['axe', 'shovel', 'pick', 'rod', 'hammer'];
const HOLDS = ['tool', 'cutlass', 'harpoon', 'lantern', 'shovel', 'map', 'axe', 'pick', 'rod', 'hammer'];
const SMALL = new Set(['eyeL', 'eyeR', 'pupilL', 'pupilR', 'browL', 'browR', 'mouth']);

/** The material of an echo: pale, see-through, brighter at the rim, lit by nothing. */
function echoMaterial(T) {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), uColor: { value: new T.Color('#dff0ff') }, uTime: { value: 0 }, uAlpha: { value: 0.5 } },
    vertexShader: /* glsl */ `varying vec3 vN, vV; varying float vY; varying float vFogDepth;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; vec4 mv = viewMatrix * w; vV = mv.xyz; vN = normalize(normalMatrix * normal); vFogDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `uniform vec3 uColor, fogColor; uniform float uTime, uAlpha, fogNear, fogFar; varying vec3 vN, vV; varying float vY; varying float vFogDepth;
      void main() {
        float rim = 1.0 - abs(dot(normalize(vN), normalize(-vV)));
        float band = 0.85 + 0.15 * sin(vY * 30.0 - uTime * 3.0);
        float a = (0.18 + 0.75 * pow(rim, 1.6)) * band * uAlpha;
        gl_FragColor = vec4(uColor * (0.9 + 0.5 * rim), a);
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar, vFogDepth));
      }`,
  });
}

export function createAvatar(kit, { avatar = 0, tone = 0, echo = false } = {}) {
  const T = kit.T;
  const B = PLAYERS[avatar === 1 ? 1 : 0];
  const tn = TONES[((tone | 0) % TONES.length + TONES.length) % TONES.length];
  const ghost = echo ? echoMaterial(T) : null;
  const paint = paintOf({ skin: B.skin, hair: B.hairCol, top: tn.coat, bottom: tn.legs, accent: tn.accent, hat: tn.accent, shoe: '#3a2a22', pack: '#8a6a48', sleeve: B.sleeve, legs: B.legs, coat: B.coat, belt: B.belt, stripes: B.stripes, scarf: B.scarf });
  let mat = ghost;
  if (!ghost) {
    const extra = bodyExtra({ crowd: false });
    extra.uniforms = { uPal0: { value: new T.Vector4(...paint.pal0) }, uPal1: { value: new T.Vector4(...paint.pal1) }, uOutfit: { value: new T.Vector4(...paint.outfit) } };
    mat = kit.make({ extra });
  }
  const root = new T.Group(); root.name = echo ? 'echo' : 'avatar';
  const body = new T.Group(); body.name = 'body'; body.matrixAutoUpdate = false; root.add(body);
  const packG = new T.Group(); packG.name = 'pack'; packG.matrixAutoUpdate = false; root.add(packG);
  const parts = bodyParts(T, { hair: B.hair, hat: B.hat, scarf: B.scarf, props: Object.values(HOLD_PROP).filter((v, i, a) => a.indexOf(v) === i) });
  const meshes = [];
  const props = {};
  for (const p of parts) {
    const mesh = new T.Mesh(p.geo, mat);
    mesh.name = p.name; mesh.matrixAutoUpdate = false; mesh.userData.bone = p.bone;
    mesh.frustumCulled = false;
    if (ghost) { mesh.renderOrder = 15; }
    else {
      const small = SMALL.has(p.name);
      mesh.castShadow = !small; mesh.receiveShadow = !small;
      if (p.ink) kit.outline(mesh);
    }
    if (p.prop) { props[p.prop] = mesh; mesh.visible = false; }
    body.add(mesh); meshes.push(mesh);
  }
  const pack = createPack(kit, { colour: tn.coat, trim: tn.accent, echo: ghost });
  packG.add(pack.group);
  // the fishing line hangs from the rod's tip (a line, and a float where it meets the water)
  const lineGeo = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]);
  const line = new T.Line(lineGeo, new T.LineBasicMaterial({ color: '#f4f0e8', transparent: true, opacity: 0.8 }));
  line.frustumCulled = false; line.visible = false;
  const float = new T.Mesh(new T.SphereGeometry(0.045, 8, 6), ghost ?? kit.mat('#ff4a3a'));
  float.visible = false;
  root.add(line, float);

  const motion = createMotion({ k: B.k });
  const shape = { k: B.k, girth: B.girth, head: 1, hide: new Set() };
  const M12 = new Float32Array(NB * 12);
  const st = { pos: null, yaw: 0, pitch: 0, moving: false, camera: false, holding: false, tool: null, working: false, wheel: false, rowing: false, swimming: false, lastT: null };
  const points = { eye: [0, 0, 0], head: [0, 0, 0], handL: [0, 0, 0], handR: [0, 0, 0], pack: [0, 0, 0], feet: [0, 0, 0], balloon: null, wing: null };
  const tv = new T.Vector3(), tm = new T.Matrix4(), tm2 = new T.Matrix4(), te = new T.Euler(), tq = new T.Quaternion(), one = new T.Vector3(1, 1, 1), zero = new T.Vector3();
  const world = (local, out, from = body) => { tv.set(local[0], local[1], local[2]).applyMatrix4(from.matrixWorld); out[0] = tv.x; out[1] = tv.y; out[2] = tv.z; return out; };
  const bodyPt = (bone, p) => boneToBody(BONE[bone], p, [0, 0, 0]);
  const PK = [0, 0, 0];
  let last = null;

  function update(t, eye = null) {
    const dt = st.lastT === null ? 0 : Math.min(0.1, Math.max(0, t - st.lastT));
    st.lastT = t;
    if (ghost) ghost.uniforms.uTime.value = t % 8192;
    if (!st.pos) { root.visible = false; return; }
    root.visible = true;
    // where the eyes go: a point given (the other person, the camera), in the head's frame as two angles
    st.lookLocal = null;
    if (Array.isArray(st.look) && last) {
      const dx = st.look[0] - points.eye[0], dy = st.look[1] - points.eye[1], dz = st.look[2] - points.eye[2];
      const a = Math.atan2(-dx, -dz) - last.root.yaw, d = Math.hypot(dx, dz);
      const ax = Math.atan2(Math.sin(a), Math.cos(a));
      if (Math.abs(ax) < 2.2) st.lookLocal = [Math.max(-1, Math.min(1, -ax / 0.9)), Math.max(-1, Math.min(1, Math.atan2(dy, d) / 0.6))];
    }
    // in flight the game gives the harness as the feet + HARNESS straight up; the body hangs from its pack point
    const given = st.pos;
    if (st.flight) {
      const k = B.k, sy = Math.sin(st.yaw ?? 0), cy = Math.cos(st.yaw ?? 0);
      st.pos = [given[0] + PACK_POINT[2] * sy * k, given[1] - HARNESS + PACK_POINT[1] * k, given[2] + PACK_POINT[2] * cy * k];
    }
    const out = motion.step(dt, st, t);
    st.pos = given;
    last = out;
    // the body's place: at the feet on the ground, hanging from the harness in the air
    const R = out.root;
    root.position.set(R.pos[0], R.pos[1], R.pos[2]);
    root.rotation.set(0, R.yaw, 0);
    if (R.pivot) {
      const F = out.flight, nose = F && (F.state === 'glide' || F.state === 'landing') ? F.nose : 0;
      te.set(R.pitch + nose * 0.7, 0, R.roll, 'XYZ'); tq.setFromEuler(te);
      tm.compose(zero, tq, one); tm2.makeTranslation(-R.pivot[0] * B.k, -R.pivot[1] * B.k, -R.pivot[2] * B.k);
      body.matrix.multiplyMatrices(tm, tm2);
      const bankShown = F && (F.state === 'glide' || F.state === 'landing' || F.state === 'unfold') ? F.bank : 0;
      te.set(nose, 0, -bankShown, 'XYZ'); packG.matrix.makeRotationFromEuler(te);
    } else body.matrix.identity();
    body.matrixWorldNeedsUpdate = true;
    // what shows: the tool or the thing held, the props hidden; small parts of the face go far away
    const far = eye ? Math.hypot(eye[0] - R.pos[0], eye[1] - R.pos[1], eye[2] - R.pos[2]) : 0;
    const show = st.working && st.tool ? st.tool : st.hold ? HOLD_PROP[st.hold] : st.tool;
    for (const [k, m] of Object.entries(props)) m.visible = k === show && !out.propGone && motion.m.w.swim < 0.5 && !(out.flight?.state);
    rig(out.J, shape, M12);
    if (!R.pivot) {
      // after a landing the wings fold back into the pack where it is on the back
      boneToBody(BONE.pack, [0, 0, 0.1], PK);
      packG.matrix.makeTranslation(PK[0], PK[1], PK[2]);
    }
    packG.matrixWorldNeedsUpdate = true;
    for (const mesh of meshes) {
      const o = mesh.userData.bone * 12, e = mesh.matrix.elements, a = M12;
      e[0] = a[o]; e[4] = a[o + 1]; e[8] = a[o + 2]; e[12] = a[o + 3];
      e[1] = a[o + 4]; e[5] = a[o + 5]; e[9] = a[o + 6]; e[13] = a[o + 7];
      e[2] = a[o + 8]; e[6] = a[o + 9]; e[10] = a[o + 10]; e[14] = a[o + 11];
      e[3] = 0; e[7] = 0; e[11] = 0; e[15] = 1;
      mesh.matrixWorldNeedsUpdate = true;
      if (SMALL.has(mesh.name)) mesh.visible = far < 45;
    }
    // the pack's balloon and glider
    const px = eye && far > 0 ? 800 / (2 * Math.tan((50 * Math.PI) / 360) * far) : 0;
    pack.update(dt, t, out.flight, { k: B.k, eyeDist: far, pxPerMetre: px });
    // the points the game reads
    root.updateMatrixWorld(true);
    world(bodyPt('head', [0, 0.245, -0.18]), points.eye);
    world(bodyPt('head', [0, 0.22, 0]), points.head);
    world(bodyPt('handL', [0, -0.07, 0]), points.handL);
    world(bodyPt('handR', [0, -0.07, 0]), points.handR);
    world(bodyPt('pack', [0, 0, 0.1]), points.pack);
    { const a = bodyPt('footL', [0, -0.1, -0.05]), c = bodyPt('footR', [0, -0.1, -0.05]); world([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], points.feet); }
    const L = pack.local;
    points.balloon = L.balloon ? world(L.balloon, [0, 0, 0], packG) : null;
    points.wing = L.nose ? { nose: world(L.nose, [0, 0, 0], packG), tipL: world(L.tipL, [0, 0, 0], packG), tipR: world(L.tipR, [0, 0, 0], packG), tail: world(L.tail, [0, 0, 0], packG) } : null;
    // the line: from the rod's tip to the water a few metres ahead while fishing, hanging short otherwise
    if (props.rod?.visible) {
      world(bodyPt('prop', [0, 0, -1.75]), PK);
      tv.set(PK[0], PK[1], PK[2]); root.worldToLocal(tv);
      const p = lineGeo.attributes.position.array, wt = motion.m.workT ?? 0, outK = st.working ? Math.min(1, wt / 0.9) : 0;
      const ez = -(0.6 + 4.2 * outK), ey = outK > 0.95 ? -1.2 + 0.03 * Math.sin(wt * 3) : tv.y - 0.6 - outK * 1.2;
      p.set([tv.x, tv.y, tv.z, outK ? 0 : tv.x, ey, outK ? ez : tv.z], 0);
      lineGeo.attributes.position.needsUpdate = true;
      line.visible = true; float.visible = outK > 0.95; float.position.set(0, ey, ez);
    } else { line.visible = false; float.visible = false; }
  }

  return {
    root, update,
    /**
     * The pose (any subset; what is not passed keeps its value). pos the feet [x, y, z] (the harness point in flight);
     * yaw as the game's (0 looks to -z); pitch the look; moving, speed, camera, holding, tool ('axe' | 'shovel' | 'pick'
     * | 'rod' | 'hammer' | null), working, wheel, rudder, rowing, swimming, air, ladder, sit, carry, tilt [roll, pitch],
     * look [x, y, z], effort, hold, strike, hurt, block, down, helped, help, flight, bank, nose, throttle, vspeed, land,
     * hard. See the contract's "CHARACTER's calls".
     */
    set(p = {}) {
      for (const k of ['swimming', 'rowing', 'wheel', 'moving', 'camera', 'holding', 'air', 'ladder', 'sit', 'carry', 'block', 'down', 'help', 'hard']) if (p[k] !== undefined) st[k] = Boolean(p[k]);
      if (p.tool !== undefined) st.tool = TOOLS.includes(p.tool) ? p.tool : null;
      if (p.working !== undefined) st.working = Boolean(p.working);
      if (p.hold !== undefined) st.hold = HOLDS.includes(p.hold) ? p.hold : null;
      if (Array.isArray(p.pos) && p.pos.length === 3 && p.pos.every(Number.isFinite)) st.pos = [...p.pos];
      for (const k of ['yaw', 'pitch', 'speed', 'rudder', 'effort', 'helped', 'bank', 'nose', 'throttle', 'vspeed', 'hurtDir']) if (p[k] !== undefined) st[k] = Number.isFinite(p[k]) ? p[k] : undefined;
      if (p.tilt !== undefined) st.tilt = Array.isArray(p.tilt) && p.tilt.every(Number.isFinite) ? [...p.tilt] : null;
      if (p.look !== undefined) st.look = Array.isArray(p.look) && p.look.every(Number.isFinite) ? [...p.look] : null;
      if (p.strike !== undefined) st.strike = p.strike === 'swing' || p.strike === 'throw' ? p.strike : null;
      if (p.hurt !== undefined) st.hurt = p.hurt;
      if (p.flight !== undefined) st.flight = ['inflate', 'balloon', 'unfold', 'glide', 'landing'].includes(p.flight) ? p.flight : null;
      if (p.land !== undefined) st.land = p.land === 'water' || p.land === 'deck' ? p.land : 'ground';
    },
    /** Where the body is drawn now and what it does: { x, y, z, yaw, moving, swimming, visible, flight }. */
    get pose() { return { x: root.position.x, y: root.position.y, z: root.position.z, yaw: last?.root.yaw ?? st.yaw, moving: st.moving, swimming: st.swimming, visible: root.visible, flight: st.flight ?? null }; },
    /** World points after update: { eye, head, handL, handR, pack, feet, balloon | null, wing: { nose, tipL, tipR, tail } | null }. */
    get points() { return points; },
    /** The eye above the feet, standing. */
    eyeHeight: EYE_HEIGHT * B.k,
    /** Puts the body at the pose at once (a photograph, a fast travel): the springs at rest. */
    snap(t = 0) { motion.reset(); st.lastT = null; update(t); },
    wave() { motion.wave(st.lastT ?? 0); },
    strike(kind = 'swing') { motion.strike(kind === 'throw' ? 'throw' : 'swing', st.lastT ?? 0); },
    hurt(dir) { motion.hurt(Number.isFinite(dir) ? dir : null); },
    /** The motion's state (for a lab or a test). */
    get motion() { return motion; },
    dispose() { for (const m of meshes) m.geometry.dispose(); pack.dispose(); lineGeo.dispose(); line.material.dispose(); float.geometry.dispose(); if (ghost) ghost.dispose(); else mat.dispose(); },
  };
}
