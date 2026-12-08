// The pirates on foot: the body everyone shares (body.js, body-motion.js), painted as pirates (long dark coats, a red
// sash, headscarves, striped shirts, rolled trousers, the captain's broad hat and long coat with brass), a cutlass in
// the hand, all of them one instanced mesh as the townsfolk are (folk.js does the same for the towns; this is its
// fighting cousin, with its own paints). A camp lives when nobody is near: they sit by the fire, one keeps the
// lookout, one walks the edge. In a fight: the guard comes up and the blade goes back (the tell), the swing, the flinch,
// and a fall that stays down.
//
//   const crew = createCrew(kit, { quality, max });  scene.add(crew.group);
//   crew.draw([{ key, x, y, z, yaw, speed, act, captain, target, strikeT, tell, hurtN, down, fade }], t, eye);
import { bodyParts, rig, paintOf, bodyExtra, NB, BONE, PROPS as PROP_DEFS, SKINS, HAIRS } from './body.js';
import { createMotion } from './body-motion.js';
import { inkCount } from './foes-fx.js';
import { hrand } from './foes-rig.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const PROPS = ['cutlass', 'lantern', 'rod'];
const NBC = NB + PROPS.length;
const HIDE_ALL = ['hair', 'bun', 'tail', 'cap', 'brim', 'kerchief', 'scarf', 'scarfEnd'];
const COATS = ['#2a2a36', '#3a2430', '#2e3a46', '#4a2a22', '#3a3a2a'];
const SCARVES = ['#a8302a', '#c04830', '#2a4a8a', '#d0a040', '#7a2a4a'];
const SHIRTS = ['#e8e0cc', '#d8d0bc', '#c8b8a0'];

function crowdInk(T, kit, uniforms) {
  return new T.ShaderMaterial({
    side: T.BackSide, fog: true,
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), uColor: kit.ink.uniforms.uColor, uWidth: kit.ink.uniforms.uWidth, ...uniforms },
    vertexShader: /* glsl */ `
      uniform float uWidth; uniform sampler2D uBones; uniform float uRowBase;
      attribute vec3 aSmooth; attribute float aPaintBone; varying float vFogDepth;
      void main() {
        int row = int( uRowBase ) + gl_InstanceID, c = int( aPaintBone + 0.5 ) * 3;
        vec4 r0 = texelFetch( uBones, ivec2( c, row ), 0 ), r1 = texelFetch( uBones, ivec2( c + 1, row ), 0 ), r2 = texelFetch( uBones, ivec2( c + 2, row ), 0 );
        mat4 bm = mat4( r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0 );
        vec4 p = instanceMatrix * ( bm * vec4( position, 1.0 ) ); vec3 n = mat3( instanceMatrix ) * ( mat3( bm ) * aSmooth );
        vec4 mv = modelViewMatrix * p; vec3 nv = normalize( normalMatrix * n );
        mv.xyz += nv * uWidth * max( -mv.z, 0.5 ); vFogDepth = -mv.z; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor, fogColor; uniform float fogNear, fogFar; varying float vFogDepth;
      void main() { gl_FragColor = vec4( uColor, 1.0 );
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, smoothstep( fogNear, fogFar, vFogDepth ) ); }`,
  });
}
function crowdDepth(T, uniforms) {
  const d = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  d.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uBones; uniform float uRowBase; attribute float aPaintBone;
        mat4 bodyBone() { int row = int( uRowBase ) + gl_InstanceID, c = int( aPaintBone + 0.5 ) * 3;
          vec4 r0 = texelFetch( uBones, ivec2( c, row ), 0 ), r1 = texelFetch( uBones, ivec2( c + 1, row ), 0 ), r2 = texelFetch( uBones, ivec2( c + 2, row ), 0 );
          return mat4( r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0 ); }`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = ( bodyBone() * vec4( transformed, 1.0 ) ).xyz;');
  };
  d.customProgramCacheKey = () => 'crew-depth';
  return d;
}

/** How a pirate is painted, from its key: the captain in the long coat and the broad hat; the crew in scarves. */
export function pirateLook(key, captain) {
  const r = (n) => hrand(`${key}:${n}`);
  const coat = captain ? '#1e1e2a' : r(1) < 0.55 ? COATS[Math.floor(r(2) * COATS.length)] : SHIRTS[Math.floor(r(3) * SHIRTS.length)];
  const paint = paintOf({
    skin: SKINS[Math.floor(r(4) * SKINS.length)], hair: HAIRS[Math.floor(r(5) * 3)], top: coat, bottom: captain ? '#2a2420' : ['#3a3f52', '#4a4236', '#5a4a3a'][Math.floor(r(6) * 3)],
    accent: captain ? '#d8a840' : SCARVES[Math.floor(r(7) * SCARVES.length)], shoe: '#2a1e18', hat: captain ? '#1a1a22' : SCARVES[Math.floor(r(8) * SCARVES.length)], pack: '#5a4a3a',
    sleeve: 0.95, legs: captain ? 1 : 0.72, coat: captain ? 0.95 : coat.startsWith('#e') || coat.startsWith('#d') || coat.startsWith('#c') ? 0 : 0.5,
    stripes: !captain && r(9) < 0.35, belt: true, scarf: !captain && r(10) < 0.3, straps: false,
  });
  const hide = new Set(HIDE_ALL);
  if (captain) { hide.delete('brim'); hide.delete('hair'); }
  else if (r(11) < 0.75) hide.delete('kerchief'); else { hide.delete('hair'); hide.delete('tail'); }
  if (paint.outfit[3] & 16) { hide.delete('scarf'); hide.delete('scarfEnd'); }
  return { paint, shape: { k: 1, girth: captain ? 1.12 : 0.95 + r(12) * 0.2, head: 1, hide }, height: captain ? 1.85 : 1.66 + r(13) * 0.18 };
}

export function createCrew(kit, { quality = 'alta', max = 16 } = {}) {
  const T = kit.T;
  const group = new T.Group(); group.name = 'pirates';
  const cap = max;
  const boneData = new Float32Array(NBC * 3 * cap * 4);
  const boneTex = new T.DataTexture(boneData, NBC * 3, cap, T.RGBAFormat, T.FloatType);
  boneTex.minFilter = T.NearestFilter; boneTex.magFilter = T.NearestFilter; boneTex.needsUpdate = true;
  const parts = bodyParts(T, { lod: 'mid', hair: 'all', hat: 'all', scarf: 'all', props: PROPS });
  let n = 0; for (const p of parts) n += p.geo.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), pa = new Float32Array(n * 4), bone = new Float32Array(n);
  let o = 0;
  for (const p of parts) {
    const g = p.geo, c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); pa.set(g.attributes.aPaint.array, o * 4);
    bone.fill(p.prop ? NB + PROPS.indexOf(p.prop) : p.bone, o, o + c);
    o += c; g.dispose();
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
  geo.setAttribute('aPaint', new T.BufferAttribute(pa, 4)); geo.setAttribute('aPaintBone', new T.BufferAttribute(bone, 1));
  kit.smoothNormals(geo);
  geo.boundingSphere = new T.Sphere(new T.Vector3(), 1e6);
  const pal0 = new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4), pal1 = new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4), outfit = new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
  for (const a of [pal0, pal1, outfit]) a.setUsage(T.DynamicDrawUsage);
  geo.setAttribute('iPal0', pal0); geo.setAttribute('iPal1', pal1); geo.setAttribute('iOutfit', outfit);
  const uniforms = { uBones: { value: boneTex }, uRowBase: { value: 0 } };
  const extra = bodyExtra({ crowd: true }); extra.uniforms = uniforms;
  const mat = kit.make({ extra }); mat.defines.BODY_CROWD = '';
  const mesh = new T.InstancedMesh(geo, mat, cap);
  mesh.name = 'pirates-near'; mesh.frustumCulled = false; mesh.count = 0; mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.customDepthMaterial = crowdDepth(T, uniforms);
  const ink = new T.InstancedMesh(geo, crowdInk(T, kit, uniforms), cap);
  ink.instanceMatrix = mesh.instanceMatrix; ink.frustumCulled = false; ink.userData.ink = true; ink.raycast = () => {};
  mesh.add(ink);
  group.add(mesh);

  const anim = new Map(), looks = new Map();
  const M12 = new Float32Array(NB * 12), I = {};
  const mRoot = new T.Matrix4(), tq = new T.Quaternion(), tv = new T.Vector3(), ts = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  let used = 0;
  function draw(list, t, eye = null) {
    used = 0;
    for (const p of list) person(p, t, eye);
    mesh.count = used; mesh.visible = used > 0;
    mesh.instanceMatrix.needsUpdate = true; pal0.needsUpdate = true; pal1.needsUpdate = true; outfit.needsUpdate = true;
    inkCount(mesh); ink.visible = used > 0 && kit.ink.visible;
    if (used) boneTex.needsUpdate = true;
    if (anim.size > list.length * 2 + 20) for (const [k, a] of anim) if (t - a.lastT > 5 || a.lastT > t) anim.delete(k);
  }
  function person(p, t, eye) {
    if (used >= cap) return;
    let A = anim.get(p.key);
    if (!A) { A = { m: createMotion({ k: 1 }), lastT: t, hurtN: p.hurtN ?? 0, seed: hrand(p.key) * 10, struck: -9 }; anim.set(p.key, A); }
    let L = looks.get(p.key); if (!L) { L = pirateLook(p.key, !!p.captain); looks.set(p.key, L); }
    const dt = clamp(t - A.lastT, 0, 0.1); A.lastT = t;
    const k = L.height / 1.75, mm = A.m.m;
    mm.stride = k; mm.lite = eye ? Math.hypot(eye[0] - p.x, eye[2] - p.z) > 18 : false; mm.bare = false;
    const act = p.act ?? 'idle';
    I.pos = [p.x, p.y ?? 0, p.z]; I.yaw = p.yaw ?? 0; I.speed = p.speed ?? 0; I.moving = (p.speed ?? 0) > 0.2; I.exact = false;
    I.sit = act === 'sit'; I.carry = false; I.working = act === 'fish'; I.tool = act === 'fish' ? 'rod' : null;
    I.hold = act === 'sit' || act === 'watch' || act === 'fish' ? (act === 'watch' && L.height > 1.8 ? 'lantern' : null) : 'cutlass';
    I.down = act === 'dying' || act === 'dead' || !!p.down;
    // the strike: the guard comes up and the blade goes back (the tell), the swing lands at `tell`
    const tell = p.tell ?? 0.65;
    I.block = p.strikeT != null && p.strikeT < tell - 0.3;
    I.strike = p.strikeT != null && p.strikeT >= tell - 0.3 && p.strikeT < tell + 0.6 ? 'swing' : null;
    if (act === 'notice') { I.block = Math.sin(t * 6 + A.seed) > 0; }
    // a flinch each time it is hurt
    if ((p.hurtN ?? 0) !== A.hurtN) { A.hurtN = p.hurtN ?? 0; A.m.hurt(p.hurtDir ?? (p.yaw ?? 0) + Math.PI); }
    I.lookLocal = null;
    if (p.target && act !== 'sit') {
      const dx = p.target[0] - p.x, dz = p.target[2] - p.z, a = Math.atan2(-dx, -dz) - mm.yaw, ax = Math.atan2(Math.sin(a), Math.cos(a));
      if (Math.abs(ax) < 1.9) I.lookLocal = [clamp(-ax / 0.9, -1, 1), clamp(Math.atan2(p.target[1] - (p.y ?? 0) - 1.4 * k, Math.hypot(dx, dz)) / 0.6, -1, 1)];
    } else if (act === 'watch') I.lookLocal = [Math.sin(t * 0.3 + A.seed) * 0.8, 0.1];
    const out = A.m.step(dt, I, t);
    const J = out.J;
    rig(J, L.shape, M12);
    const i = used++;
    const off = i * NBC * 12;
    boneData.set(M12, off);
    const prop = I.working ? 'rod' : I.hold;
    for (let j = 0; j < PROPS.length; j++) {
      const q = off + (NB + j) * 12;
      if (PROPS[j] === prop) { const b = BONE[PROP_DEFS[prop].bone ?? 'prop'] * 12; boneData.copyWithin(q, off + b, off + b + 12); }
      else boneData.fill(0, q, q + 12);
    }
    // fading out after a death: it sinks into the ground and shrinks a little
    const fade = clamp(p.fade ?? 1, 0, 1), s = k * (0.6 + 0.4 * fade);
    tv.set(out.root.pos?.[0] ?? p.x, (p.y ?? 0) - (1 - fade) * 0.5, out.root.pos?.[2] ?? p.z); tq.setFromAxisAngle(up, out.root.yaw); ts.set(s, s, s);
    mRoot.compose(tv, tq, ts);
    mesh.setMatrixAt(i, mRoot);
    pal0.array.set(L.paint.pal0, i * 4); pal1.array.set(L.paint.pal1, i * 4); outfit.array.set(L.paint.outfit, i * 4);
    A.at = [tv.x, tv.y + (I.down ? 0.3 : 1.0 * k), tv.z];
    A.headAt = [tv.x, tv.y + (I.down ? 0.25 : 1.5 * k), tv.z];
  }
  return {
    group, draw,
    /** Where pirate `key` was drawn: { body, head } or null. */
    pointsOf(key) { const A = anim.get(key); return A?.at ? { body: A.at, head: A.headAt } : null; },
    get count() { return used; },
    dispose() { geo.dispose(); mat.dispose(); ink.material.dispose(); mesh.customDepthMaterial.dispose(); boneTex.dispose(); },
  };
}
