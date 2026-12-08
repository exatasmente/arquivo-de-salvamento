// The townspeople, and the crews of the trading ships: the body every person shares (body.js), many at once. All the
// near people are ONE instanced mesh (one draw, one ink, one shadow), skinned on the GPU: every person's bones are a row
// of a float texture, written each frame from body-motion.js; the far ones (past FAR metres) are a second, coarse mesh
// with no springs. Every person gets their own height, girth, skin, hair, hat and clothes as numbers: the clothes are
// paint on the same body (body.js), never a new mesh. The motion is the players' (the walk, the springs, the work), with
// each role's work over it: sweeping, carrying a crate, hauling, hammering, selling over a counter, wiping a table,
// fishing, mending nets, reading the board, watching a ship come in, waving, sitting on a bench, children running.
//
//   const folk = createFolk(kit, { quality, max });  scene.add(folk.group);
//   folk.draw([{ key, x, y, z, yaw, moving, speed, act, carry, child, hold, …the person's look }], t, eye);
//
// Where each one is comes from townplan.js (a pure function of the clock); here only how they move: the walk's phase,
// the turn of the body, the head turned to a player who comes near and a hand raised to them.
import { bodyParts, rig, paintOf, bodyExtra, NB, JK, BONE, PROPS as PROP_DEFS, SKINS, HAIRS, TOPS, BOTTOMS, HATS, SHOES, PACKS } from './body.js';
import { createMotion } from './body-motion.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = (list, u) => list[Math.floor((((u % 1) + 1) % 1) * list.length) % list.length];
const ACCENTS = ['#f2dcb0', '#f0c878', '#e8e0cc', '#8a3a30', '#4a7aa8', '#c0564a', '#f4e6d0'];
/** The props of the crowd: each its own slot after the rig's bones, so one shows and the others are drawn at zero. */
const PROPS = ['broom', 'hammer', 'rod', 'crate', 'cutlass', 'lantern'];
const NBC = NB + PROPS.length;
const HIDE_ALL = ['hair', 'bun', 'tail', 'cap', 'brim', 'kerchief', 'scarf', 'scarfEnd'];
export const FOLK_FAR = { alta: 45, celular: 35 };

/** The near people's ink: the kit's ink (an inverted hull along smoothed normals), skinned the same way. */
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
        vec4 mv = modelViewMatrix * p;
        vec3 nv = normalize( normalMatrix * n );
        mv.xyz += nv * uWidth * max( -mv.z, 0.5 );
        vFogDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor, fogColor; uniform float fogNear, fogFar; varying float vFogDepth;
      void main() {
        gl_FragColor = vec4( uColor, 1.0 );
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, smoothstep( fogNear, fogFar, vFogDepth ) );
      }`,
  });
}
/** The shadow's depth material, skinned the same way. */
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
  d.customProgramCacheKey = () => 'crowd-depth';
  return d;
}

export function createFolk(kit, { quality = 'alta', max = 48 } = {}) {
  const T = kit.T;
  const phone = quality === 'celular';
  const FAR = phone ? FOLK_FAR.celular : FOLK_FAR.alta, LITE = phone ? 12 : 18;
  const group = new T.Group(); group.name = 'folk';
  const capNear = max + 8, capFar = max + 8, rows = capNear + capFar;
  // the bones of everybody: three texels (a 3×4 matrix) per bone, a row per person
  const boneData = new Float32Array(NBC * 3 * rows * 4);
  const boneTex = new T.DataTexture(boneData, NBC * 3, rows, T.RGBAFormat, T.FloatType);
  boneTex.minFilter = T.NearestFilter; boneTex.magFilter = T.NearestFilter; boneTex.needsUpdate = true;
  const geoOf = (lod) => {
    const parts = bodyParts(T, { lod, hair: 'all', hat: 'all', scarf: 'all', props: lod === 'far' ? ['crate'] : PROPS });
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
    return geo;
  };
  const tiers = {};
  for (const [lod, cap, base] of [['near', capNear, 0], ['far', capFar, capNear]]) {
    const geo = geoOf(lod === 'near' ? 'mid' : 'far');
    const pal0 = new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4), pal1 = new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4), outfit = new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    for (const a of [pal0, pal1, outfit]) a.setUsage(T.DynamicDrawUsage);
    geo.setAttribute('iPal0', pal0); geo.setAttribute('iPal1', pal1); geo.setAttribute('iOutfit', outfit);
    const uniforms = { uBones: { value: boneTex }, uRowBase: { value: base } };
    const extra = bodyExtra({ crowd: true }); extra.uniforms = uniforms;
    const mat = kit.make({ extra });
    mat.defines.BODY_CROWD = '';
    const mesh = new T.InstancedMesh(geo, mat, cap);
    mesh.name = `folk-${lod}`; mesh.frustumCulled = false; mesh.count = 0;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.customDepthMaterial = crowdDepth(T, uniforms);
    const ink = new T.InstancedMesh(geo, crowdInk(T, kit, uniforms), cap);
    ink.instanceMatrix = mesh.instanceMatrix; ink.frustumCulled = false; ink.userData.ink = true; ink.castShadow = false; ink.receiveShadow = false; ink.raycast = () => {};
    mesh.add(ink);
    group.add(mesh);
    tiers[lod] = { mesh, ink, cap, base, pal0, pal1, outfit, used: 0, mat };
  }

  // ---- each person's look, from their numbers -----------------------------------------------------------------------
  const looks = new Map();
  function lookOf(p) {
    const key = `${p.coat}:${p.legs}:${p.skin}:${p.hair}:${p.hat}:${p.body}:${p.dress ? 1 : 0}:${p.apron ? 1 : 0}:${p.child ? 1 : 0}`;
    let L = looks.get(key);
    if (L) return L;
    const u = (v, d) => (Number.isFinite(v) ? v : d);
    const coat = u(p.coat, 0.3), legs = u(p.legs, 0.5), hair = u(p.hair, 0.2), hat = u(p.hat, 0), b1 = (p.body ?? 0) === 1;
    const sailor = (coat * 13) % 1 < 0.18, h2 = (coat * 7 + legs * 3) % 1;
    const paint = paintOf({
      skin: pick(SKINS, u(p.skin, 0.4)), hair: pick(HAIRS, hair), top: pick(TOPS, coat), bottom: pick(BOTTOMS, legs), accent: pick(ACCENTS, coat * 5),
      shoe: pick(SHOES, legs * 3), hat: pick(HATS, hat * 7), pack: pick(PACKS, coat * 11),
      sleeve: p.child ? 0.5 : h2 < 0.3 ? 0.45 : 0.95, legs: p.child ? 0.6 : sailor ? 0.72 : 1, coat: p.dress ? 0.95 : (!b1 && !p.child && h2 > 0.55 ? 0.45 : 0),
      apron: !!p.apron, stripes: sailor, belt: h2 > 0.4 && h2 < 0.7, scarf: (hair * 17) % 1 < 0.2,
    });
    // hair and hat: a cap, a straw brim, a kerchief, or the hair (cropped, a bun, a tail)
    const style = hat < 0.3 ? 'cap' : hat < 0.5 ? 'brim' : hat < 0.65 && b1 ? 'kerchief' : null;
    const hairStyle = (hair * 29) % 1 < 0.08 && !b1 ? 'bald' : b1 ? ((hair * 11) % 1 < 0.5 ? 'bun' : 'tail') : 'crop';
    const hide = new Set(HIDE_ALL);
    if (hairStyle !== 'bald') hide.delete('hair');
    if (!style && hairStyle === 'bun') hide.delete('bun');
    if (hairStyle === 'tail') hide.delete('tail');
    if (style) hide.delete(style);
    if (paint.outfit[3] & 16) { hide.delete('scarf'); hide.delete('scarfEnd'); }
    L = { paint, shape: { k: 1, girth: 1, head: 1, hide } };
    looks.set(key, L); if (looks.size > 600) looks.clear();
    return L;
  }

  // ---- the motion ---------------------------------------------------------------------------------------------------
  const anim = new Map();
  const M12 = new Float32Array(NB * 12);
  const mRoot = new T.Matrix4(), tq = new T.Quaternion(), tv = new T.Vector3(), ts = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  const I = {};
  let drawn = 0;

  function draw(list, t, eye = null) {
    tiers.near.used = 0; tiers.far.used = 0;
    for (const p of list) person(p, t, eye);
    for (const k of ['near', 'far']) {
      const R = tiers[k];
      R.mesh.count = R.used; R.ink.count = R.used; R.mesh.visible = R.used > 0;
      R.mesh.instanceMatrix.needsUpdate = true;
      R.pal0.needsUpdate = true; R.pal1.needsUpdate = true; R.outfit.needsUpdate = true;
      R.ink.visible = kit.ink.visible;
    }
    if (list.length) boneTex.needsUpdate = true;
    drawn = tiers.near.used + tiers.far.used;
    if (anim.size > list.length * 2 + 40) for (const [k, a] of anim) if (t - a.lastT > 5 || a.lastT > t) anim.delete(k);
  }

  function person(p, t, eye) {
    const d = eye ? Math.hypot(eye[0] - p.x, eye[1] - (p.y ?? 0), eye[2] - p.z) : 0;
    const R = d < FAR ? tiers.near : tiers.far;
    if (R.used >= R.cap) return;
    let A = anim.get(p.key);
    if (!A) { A = { m: createMotion({ k: 1 }), lastT: t, wave: -99, near: false, seed: (p.key.length * 1.7 + (p.key.charCodeAt(p.key.length - 1) || 0) * 0.37) % 10 }; anim.set(p.key, A); }
    const dt = clamp(t - A.lastT, 0, 0.1); A.lastT = t;
    const L = lookOf(p);
    const child = !!p.child, k = child ? 0.62 : (p.height ?? 1.7) / 1.75;
    const act = p.act ?? 'stand';
    const mm = A.m.m;
    mm.stride = k; mm.lite = d > LITE; mm.bare = R === tiers.far;
    // what the motion is told: the place, the walk, and the acts it knows itself
    I.pos = [p.x, p.y ?? 0, p.z]; I.yaw = p.yaw ?? 0; I.moving = !!p.moving; I.speed = p.moving ? Math.max(0.6, p.speed ?? 1.2) : 0; I.exact = true;
    I.sit = act === 'sit'; I.carry = !!p.carry; I.tool = act === 'hammer' ? 'hammer' : act === 'fish' ? 'rod' : null; I.working = act === 'hammer' || act === 'fish';
    I.hold = p.hold ?? (act === 'fight' ? 'cutlass' : null); I.down = act === 'down';
    I.strike = act === 'fight' && Math.sin(t * 1.3 + A.seed) > 0.6 ? 'swing' : null;
    // a player near: the eyes and the head turn to them, a hand goes up once
    I.lookLocal = null;
    if (eye && act !== 'sit' && d < 7 && d > 0.6) {
      const dx = eye[0] - p.x, dz = eye[2] - p.z, a = Math.atan2(-dx, -dz) - mm.yaw, ax = Math.atan2(Math.sin(a), Math.cos(a));
      if (Math.abs(ax) < 1.9) {
        I.lookLocal = [clamp(-ax / 0.9, -1, 1), clamp(Math.atan2(eye[1] - (p.y ?? 0) - 1.4 * k, Math.hypot(dx, dz)) / 0.6, -1, 1)];
        if (!A.near && d < 4.5 && t - A.wave > 25 && !p.moving) { A.wave = t; A.m.wave(t); }
        A.near = true;
      }
    } else if (d > 8) A.near = false;
    const out = A.m.step(dt, I, t);
    const J = out.J;
    // the acts of the towns over the motion (the angles as body.js J)
    const idle = 1 - mm.move, u = t + A.seed;
    const set = (key, v) => { const i = JK[key]; J[i] = J[i] * (1 - idle) + v * idle; };
    switch (act) {
      case 'chat': { const g = Math.max(0, Math.sin(u * 0.9)) * Math.max(0, Math.sin(u * 2.3)); set('rsx', 0.35 + 0.5 * g); set('rel', 0.9 + 0.5 * g); set('rsz', -0.1); J[JK.headX] += 0.08 * Math.sin(u * 1.3); J[JK.mouthOpen] = 0.1 + 0.4 * Math.max(0, Math.sin(u * 9)) * g; break; }
      case 'sweep': { const sw = Math.sin(u * 2.6); set('rsx', 0.75); set('lsx', 1.0); set('rel', 0.5); set('lel', 0.9); set('lsz', -0.25); J[JK.chestY] = 0.35 * sw * idle; set('chestX', -0.25); set('propX', 0.2 + 0.2 * sw); break; }
      case 'haul': { const c = (u * 0.9) % 1, pull = c < 0.6 ? c / 0.6 : 1 - (c - 0.6) / 0.4; set('rsx', 1.5 - 1.0 * pull); set('lsx', 1.5 - 1.0 * pull); set('rel', 0.2 + 0.9 * pull); set('lel', 0.2 + 0.9 * pull); set('chestX', 0.25 - 0.45 * pull); set('lhx', 0.35 * pull); set('lkn', 0.3 * pull); J[JK.browIn] = 0.8; break; }
      case 'sell': { const g = Math.max(0, Math.sin(u * 0.7) - 0.6) * 2.5; set('rsx', 0.6 + 0.7 * g); set('lsx', 0.6); set('rel', 0.5 + 0.4 * g); set('lel', 0.5); set('chestX', -0.12); break; }
      case 'wipe': { set('rsx', 0.75 + 0.15 * Math.sin(u * 3)); set('rsz', 0.15 + 0.25 * Math.cos(u * 3)); set('rel', 0.7); set('lsx', 0.35); set('lel', 1.2); set('chestX', -0.2); break; }
      case 'mend': { const f = Math.sin(u * 5); set('rsx', 0.95 + 0.1 * f); set('lsx', 0.95 - 0.1 * f); set('rel', 1.3); set('lel', 1.3); set('chestX', -0.3); J[JK.headX] -= 0.3 * idle; break; }
      case 'read': case 'watch': J[JK.headX] += 0.12 * idle; if (act === 'watch' && Math.sin(u * 0.4) > 0.6) { set('rsx', 0.5); set('rel', 2.2); set('rsz', 0.2); } break;
      case 'wave': if (Math.sin(u * 0.5) > 0.3) { set('rsx', 0.2); set('rsz', 2.5 + Math.sin(t * 12) * 0.3); set('rel', 0.5); } break;
      case 'play': J[JK.rootY] += Math.abs(Math.sin(mm.phase)) * 0.08 * mm.run; break;
      default: break;
    }
    // the shape: height (in the instance's scale), girth, a child's bigger head; what is hidden
    const shape = L.shape; shape.girth = p.girth ?? 1; shape.head = child ? 1.22 : 1;
    rig(J, shape, M12);
    // the row of this person's bones (the rig's, then one slot per prop: the one held, the others at zero)
    const row = R.base + R.used, i = R.used++;
    const o = row * NBC * 12;
    boneData.set(M12, o);
    const prop = act === 'sweep' ? 'broom' : act === 'hammer' ? 'hammer' : act === 'fish' ? 'rod' : p.carry ? 'crate' : I.hold === 'cutlass' ? 'cutlass' : I.hold === 'lantern' ? 'lantern' : null;
    for (let j = 0; j < PROPS.length; j++) {
      const q = o + (NB + j) * 12;
      if (PROPS[j] === prop && !out.propGone) { const b = BONE[PROP_DEFS[prop].bone ?? 'prop'] * 12; boneData.copyWithin(q, o + b, o + b + 12); }
      else boneData.fill(0, q, q + 12);
    }
    tv.set(p.x, (p.y ?? 0), p.z); tq.setFromAxisAngle(up, out.root.yaw); ts.set(k, k, k);
    mRoot.compose(tv, tq, ts);
    R.mesh.setMatrixAt(i, mRoot);
    R.pal0.array.set(L.paint.pal0, i * 4); R.pal1.array.set(L.paint.pal1, i * 4); R.outfit.array.set(L.paint.outfit, i * 4);
  }

  return {
    group, draw,
    /** How many people were drawn last frame. */
    get count() { return drawn; },
    dispose() { for (const R of Object.values(tiers)) { R.mesh.geometry.dispose(); R.mat.dispose(); R.ink.material.dispose(); R.mesh.customDepthMaterial.dispose(); R.mesh.dispose(); } boneTex.dispose(); },
  };
}
