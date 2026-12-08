// The kit: the materials everything in the sea is drawn with, so the islands, the boat and the buildings take the
// same light, the same shadows and the same ink. One material class for the whole day, three's toon material with a
// patch (as the Breu's kit draws the videos' island, `kit.js` and `sets/ilha.js` there):
//   - the light ramp goes from plain Lambert (the golden hour's matte, the Breu's MeshStandard at roughness 0.85) to the
//     videos' four flat bands (90, 160, 215, 255 over the half-Lambert), by a shared uniform: no recompile as the day turns;
//   - the normal goes from the facet's (flat shading, the golden hour) to the smooth one (the toon day);
//   - two colours per vertex or per instance (the golden hour's palette, colA, and the day's, colB) mixed by the same
//     uniform (`uEra`, the light's share of the day);
//   - glass glows warm at night (`uLamps`): the windows of what the two build light up by themselves;
//   - what sways (`sway`: the crowns, the palms' fronds) leans with the wind (`uWind`) and stirs in the gusts.
// The ink is an inverted hull (the Breu's: back faces pushed out along smoothed normals by a width in pixels), one
// shared material, shown while the day is toon.
import { mergeGeometries } from '../../vendor/three/addons/utils/BufferGeometryUtils.js';

const V_HEAD = /* glsl */ `
uniform float uEra;
varying vec3 vKW;
varying vec3 vDual;
#ifdef KIT_DUAL
attribute vec3 colA;
attribute vec3 colB;
#endif
#ifdef KIT_IDUAL
attribute vec3 iColA;
attribute vec3 iColB;
#endif
#ifdef KIT_SWAY
uniform float uTime;
uniform vec3 uWind;
#endif
`;
const V_COLOR = /* glsl */ `
vDual = vec3( 1.0 );
#ifdef KIT_DUAL
vDual *= mix( colA, colB, uEra );
#endif
#ifdef KIT_IDUAL
vDual *= mix( iColA, iColB, uEra );
#endif
`;
// The wind's lean: a point `h` metres above its plant's foot moves downwind by h·min(h, 6) times the wind's strength, and stirs.
const SWAY_FN = /* glsl */ `
vec3 kitSway( vec3 local, mat4 inst ) {
  vec3 o = ( inst * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
  vec3 w = ( inst * vec4( local, 1.0 ) ).xyz;
  float s = length( inst[ 1 ].xyz );
  float h = max( 0.0, w.y - o.y + float( KIT_SWAY ) * s );
  float gust = 0.75 + 0.25 * sin( uTime * 0.85 + o.x * 0.31 + o.z * 0.23 ) + 0.1 * sin( uTime * 1.9 + o.z * 0.7 );
  vec2 d = uWind.xy * uWind.z * h * min( h, 6.0 ) * gust;
  return vec3( d.x, - 0.25 * length( d ) * min( 1.0, h * 0.2 ), d.y );
}
`;
const V_SWAY = /* glsl */ `
#ifdef KIT_SWAY
{
  #ifdef USE_INSTANCING
  mat4 kInst = instanceMatrix;
  #else
  mat4 kInst = mat4( 1.0 );
  #endif
  vec3 kOff = kitSway( transformed, kInst );
  mvPosition = modelViewMatrix * ( kInst * vec4( transformed, 1.0 ) + vec4( kOff, 0.0 ) );
  gl_Position = projectionMatrix * mvPosition;
}
#endif
`;
const V_WORLD = /* glsl */ `
{
  vec4 kw = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
  kw = instanceMatrix * kw;
  #endif
  vKW = ( modelMatrix * kw ).xyz;
}
`;
const F_HEAD = /* glsl */ `
uniform float uEra, uFlat, uToon, uLamps;
uniform vec3 uLampCol;
varying vec3 vKW;
varying vec3 vDual;
`;
// The light ramp: Lambert in the past, the videos' four bands in the future.
const F_RAMP = /* glsl */ `
vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
  float dotNL = dot( normal, lightDirection );
  float c = dotNL * 0.5 + 0.5;
  float w = max( fwidth( c ), 1e-4 ) * 0.75;
  float bands = 0.3529 + 0.2746 * smoothstep( 0.25 - w, 0.25 + w, c ) + 0.2156 * smoothstep( 0.5 - w, 0.5 + w, c ) + 0.1569 * smoothstep( 0.75 - w, 0.75 + w, c );
  return vec3( mix( max( dotNL, 0.0 ), bands, uToon ) );
}
`;

/**
 * The kit. `U` holds the shared uniforms (the world eases them at the change of time). Returns
 * { U, mat, dual, outline, shadow, merge, paint, ink, setInkWidth, T }.
 */
export function createKit(T) {
  const U = {
    uEra: { value: 0 }, uToon: { value: 0 }, uFlat: { value: 1 }, uTime: { value: 0 },
    uLamps: { value: 0 }, uLampCol: { value: new T.Color('#ffc46a') }, uNight: { value: 0 },
    uWind: { value: new T.Vector3(1, 0, 0) },
  };

  const patch = (extra) => (sh, renderer) => {
    Object.assign(sh.uniforms, U);
    const flatK = sh.defines?.KIT_FLAT !== undefined ? '1.0' : 'uFlat';
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${V_HEAD}\n${sh.defines?.KIT_SWAY !== undefined ? SWAY_FN : ''}`)
      .replace('#include <color_vertex>', `#include <color_vertex>\n${V_COLOR}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${V_SWAY}\n${V_WORLD}`);
    if (sh.defines?.KIT_SWAY !== undefined) {
      // the shadow follows the lean: the world position the shadow map is looked up at
      sh.vertexShader = sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        #if defined( USE_SHADOWMAP ) || defined( USE_ENVMAP )
        { vec4 kwp = modelMatrix * ( kInstS * vec4( transformed, 1.0 ) + vec4( kitSway( transformed, kInstS ), 0.0 ) ); worldPosition = kwp; }
        #endif`).replace('#include <worldpos_vertex>', '#include <worldpos_vertex>').replace('void main() {', `void main() {
        #ifdef USE_INSTANCING
        mat4 kInstS = instanceMatrix;
        #else
        mat4 kInstS = mat4( 1.0 );
        #endif`);
    }
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${F_HEAD}`)
      .replace('#include <gradientmap_pars_fragment>', F_RAMP)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vDual;')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\nnormal = normalize( mix( normal, normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) ), ${flatK} ) );`)
      .replace('#include <lights_fragment_begin>', T.ShaderChunk.lights_fragment_begin.replace(
        'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]',
        // a face turned from the sun is dark by the ramp already: the map is not asked there (no acne on the dark side)
        'directLight.color *= ( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) <= -0.02 ) ? 1.0 : ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]'));
    if (sh.defines?.KIT_LAMP !== undefined) {
      // glass: lit from inside at night, a warm pane
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uLampCol * uLamps * 1.15;');
    }
    if (extra) extra(sh, renderer);
  };

  const cache = new Map();
  /**
   * A material of the island's look for a colour (hex or THREE.Color), cached. Options: emissive (a colour, or true for
   * the colour itself), glow (emissive strength, default 1), glass (see-through, faintly blue), rough (ignored: the
   * look is matte in both times), flat (always faceted, also in the future), side, opacity.
   */
  function mat(color, o = {}) {
    const key = JSON.stringify([color?.isColor ? color.getHexString() : color, o.emissive === true ? 1 : o.emissive?.isColor ? o.emissive.getHexString() : o.emissive ?? 0, o.glow ?? 1, !!o.glass, !!o.flat, o.side ?? 0, o.opacity ?? 1]);
    if (cache.has(key)) return cache.get(key);
    const m = make({ color, ...o });
    cache.set(key, m);
    return m;
  }
  function make({ color = '#ffffff', emissive, glow = 1, glass, flat, side, opacity, dual, idual, extra, transparent, sway, lamp } = {}) {
    const m = new T.MeshToonMaterial({ color: new T.Color(color) });
    m.defines = {};
    if (flat) m.defines.KIT_FLAT = '';
    if (sway !== undefined && sway !== false) m.defines.KIT_SWAY = (+sway || 0).toFixed(3);
    if (glass || lamp) m.defines.KIT_LAMP = '';
    if (dual) m.defines.KIT_DUAL = '';
    if (idual) m.defines.KIT_IDUAL = '';
    if (emissive) { m.emissive = new T.Color(emissive === true ? color : emissive); m.emissiveIntensity = glow; }
    if (glass) { m.transparent = true; m.opacity = opacity ?? 0.42; m.depthWrite = false; }
    else if (opacity !== undefined && opacity < 1) { m.transparent = true; m.opacity = opacity; }
    if (transparent) m.transparent = true;
    if (side !== undefined) m.side = side;
    m.onBeforeCompile = patch(extra);
    m.customProgramCacheKey = () => `kit:${Object.entries(m.defines).map(([k, v]) => k + v).join(',')}:${extra ? extra.key : ''}`;
    return m;
  }
  /** A white material whose colours come per vertex (attributes colA, colB) or per instance (iColA, iColB). */
  const duals = new Map();
  function dual({ instanced = false, flat = false, vertex = !instanced, sway } = {}) {
    const key = `${instanced}:${flat}:${vertex}:${sway ?? ''}`;
    if (!duals.has(key)) {
      const m = make({ dual: vertex, idual: instanced, flat, sway });
      // the shadow of what sways leans with it
      if (sway !== undefined) m.userData.depth = swayDepth(sway, instanced);
      duals.set(key, m);
    }
    return duals.get(key);
  }
  /** The shadow-map material of a swaying shape: the plain depth material, its vertices leaned the same way. */
  const depths = new Map();
  function swayDepth(sway, instanced) {
    const key = `${sway}:${instanced}`;
    if (depths.has(key)) return depths.get(key);
    const d = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
    d.defines = { KIT_SWAY: (+sway || 0).toFixed(3) };
    d.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uTime: U.uTime, uWind: U.uWind });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uTime;\nuniform vec3 uWind;\n${SWAY_FN}`)
        .replace('#include <project_vertex>', `#include <project_vertex>\n${V_SWAY}`);
    };
    d.customProgramCacheKey = () => `kitdepth:${sway}`;
    depths.set(key, d);
    return d;
  }

  // ---- the ink (future only) ----------------------------------------------------------------------------------
  const INK_VS = /* glsl */ `
      uniform float uWidth; attribute vec3 aSmooth; varying float vFogDepth;
      #ifdef KIT_SWAY
      uniform float uTime; uniform vec3 uWind;
      ${SWAY_FN}
      #endif
      void main() {
        vec4 p = vec4( position, 1.0 ); vec3 n = aSmooth;
        #ifdef USE_INSTANCING
        p = instanceMatrix * p; n = mat3( instanceMatrix ) * n;
        #endif
        #ifdef KIT_SWAY
        #ifdef USE_INSTANCING
        p.xyz += kitSway( position, instanceMatrix );
        #else
        p.xyz += kitSway( position, mat4( 1.0 ) );
        #endif
        #endif
        vec4 mv = modelViewMatrix * p;
        vec3 nv = normalize( normalMatrix * n );
        mv.xyz += nv * uWidth * max( -mv.z, 0.5 );
        vFogDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`;
  const ink = new T.ShaderMaterial({
    side: T.BackSide, fog: true,
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), uColor: { value: new T.Color('#1f2954') }, uWidth: { value: 0.0025 } },
    vertexShader: INK_VS,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor, fogColor; uniform float fogNear, fogFar; varying float vFogDepth;
      void main() {
        gl_FragColor = vec4( uColor, 1.0 );
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, smoothstep( fogNear, fogFar, vFogDepth ) );
      }`,
  });
  ink.visible = false;
  /** The ink of a swaying shape: the same ink, its hull leaned with the wind. */
  const inks = new Map();
  function swayInk(sway) {
    if (inks.has(sway)) return inks.get(sway);
    const m = ink.clone();
    m.uniforms = { ...ink.uniforms, uTime: U.uTime, uWind: U.uWind };
    m.defines = { KIT_SWAY: (+sway || 0).toFixed(3) };
    inks.set(sway, m);
    return m;
  }
  /** The ink's width in pixels of a frame `h` pixels tall seen with vertical field `fov` (degrees). */
  const setInkWidth = (px, h, fov) => { ink.uniforms.uWidth.value = (px * 2 * Math.tan((fov * Math.PI) / 360)) / Math.max(1, h); };

  /** Smoothed normals (averaged over the vertices at one place) as the attribute aSmooth, for a closed contour. */
  function smoothNormals(geo) {
    if (geo.attributes.aSmooth) return geo;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const p = geo.attributes.position, n = geo.attributes.normal, N = p.count, out = new Float32Array(N * 3);
    // the vertices at one place (to 2 mm), grouped by a numeric hash with an exact check
    const q = new Int32Array(N * 3), group = new Int32Array(N), buckets = new Map(), sums = [];
    for (let i = 0; i < N; i++) {
      const x = Math.round(p.getX(i) * 500), y = Math.round(p.getY(i) * 500), z = Math.round(p.getZ(i) * 500);
      q[i * 3] = x; q[i * 3 + 1] = y; q[i * 3 + 2] = z;
      const h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) | 0;
      let list = buckets.get(h), g = -1;
      if (list) for (const c of list) { const j = sums[c * 4 + 3]; if (q[j * 3] === x && q[j * 3 + 1] === y && q[j * 3 + 2] === z) { g = c; break; } }
      if (g < 0) { g = sums.length / 4; sums.push(0, 0, 0, i); if (list) list.push(g); else buckets.set(h, [g]); }
      group[i] = g;
      sums[g * 4] += n.getX(i); sums[g * 4 + 1] += n.getY(i); sums[g * 4 + 2] += n.getZ(i);
    }
    for (let i = 0; i < N; i++) {
      const g = group[i], sx = sums[g * 4], sy = sums[g * 4 + 1], sz = sums[g * 4 + 2], l = Math.hypot(sx, sy, sz) || 1;
      out[i * 3] = sx / l; out[i * 3 + 1] = sy / l; out[i * 3 + 2] = sz / l;
    }
    geo.setAttribute('aSmooth', new T.BufferAttribute(out, 3));
    return geo;
  }
  /** Gives a mesh (or an instanced mesh) its ink contour: a child drawn in the future only. */
  function outline(mesh, { sway } = {}) {
    smoothNormals(mesh.geometry);
    let hull;
    const m = sway !== undefined ? swayInk(sway) : ink;
    if (mesh.isInstancedMesh) {
      hull = new T.InstancedMesh(mesh.geometry, m, mesh.count);
      hull.instanceMatrix = mesh.instanceMatrix;
      hull.matrixAutoUpdate = false;
      hull.count = mesh.count;
    } else hull = new T.Mesh(mesh.geometry, m);
    hull.userData.ink = true;
    hull.castShadow = false; hull.receiveShadow = false;
    hull.frustumCulled = mesh.frustumCulled;
    hull.raycast = () => {};
    mesh.add(hull);
    return mesh;
  }
  /** Casts and receives the sun's shadow (a swaying material's shadow leans with it). */
  const shadow = (mesh) => { mesh.traverse((o) => { if (o.isMesh && !o.userData.ink) { o.castShadow = true; o.receiveShadow = true; if (o.material?.userData?.depth) o.customDepthMaterial = o.material.userData.depth; } }); return mesh; };
  /** Shows or hides the ink everywhere (the sway inks follow the shared one, and share its colour). */
  function setInk(on) { ink.visible = on; for (const m of inks.values()) m.visible = on; }

  /** Constant past and future colours on every vertex of a geometry (attributes colA, colB). */
  function paint(geo, a, b = a) {
    const n = geo.attributes.position.count, A = new T.Color(a), B = new T.Color(b);
    const ca = new Float32Array(n * 3), cb = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { ca.set([A.r, A.g, A.b], i * 3); cb.set([B.r, B.g, B.b], i * 3); }
    geo.setAttribute('colA', new T.BufferAttribute(ca, 3));
    geo.setAttribute('colB', new T.BufferAttribute(cb, 3));
    return geo;
  }

  /**
   * One geometry from many (non-indexed, the attributes all of them share; normals computed where missing). Each
   * part may be a geometry or [geometry, matrix].
   */
  function merge(parts) {
    const geos = parts.map((p) => {
      const [g0, m] = Array.isArray(p) ? p : [p, null];
      let g = g0.index ? g0.toNonIndexed() : g0.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
      if (m) g.applyMatrix4(m);
      return g;
    });
    const shared = Object.keys(geos[0].attributes).filter((k) => geos.every((g) => g.attributes[k] && g.attributes[k].itemSize === geos[0].attributes[k].itemSize));
    for (const g of geos) for (const k of Object.keys(g.attributes)) if (!shared.includes(k)) g.deleteAttribute(k);
    for (const g of geos) g.morphAttributes = {};
    const out = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    return out;
  }

  return { T, U, mat, make, dual, outline, shadow, merge, paint, ink, setInk, setInkWidth, smoothNormals, swayFn: SWAY_FN };
}
