// The `moderno` look (docs/engine.md, "O visual moderno"): modern real-time light for the channel's games, in WebGL2, as
// a proof against the painted concept art. A game opts in with `import '../vendor/engine/moderno.js';` (it is heavier
// than the library's looks, so it is not in library.js). Every technique is a typed param, so the person compares them
// one by one, and `qualidade` (alta, celular) sets the cost of all of them at once.
//
// What it does, in the order of the recipe:
//  1. Out of the pixels: an internal resolution as a fraction of the screen, smooth enlargement, 4x multisampling on the
//     high quality (alpha to coverage on the cut-out leaves) and FXAA over the finished picture.
//  2. Shadows: the flashlight (a spot light, a perspective depth map from it) and the moon (an orthographic depth map
//     that follows the camera, snapped to its texels so it does not crawl), both filtered (hardware PCF, 4 taps).
//  3. Fog by height: the distance fog of the engine's light API plus an analytic exponential mist near the ground, its
//     integral along the view ray, whiter low.
//  4. The flashlight's beam in the air: a half-resolution pass marches the view ray (24 steps; 12 on the phone) through
//     the spot's cone and samples its shadow map, so the leaves cut the beam; on the high quality the same march samples
//     the moon's shadow map too (moonlight shafts through gaps in the canopy).
//  5. A night hemisphere (the sky's ambient from above, a dark ground bounce from below) and aggregate normals on tree
//     crowns (a material made with `crown: { center, from }` lights its cards as one soft mass, with a little light
//     through the leaves).
//  6. Linear light in a half-float picture, exposure, AgX or Neutral tone mapping, a grade (split toning toward cool
//     shadows and warm lights, contrast, saturation, a vignette) and a bloom on what is brighter than the threshold:
//     the warm islands (a lamp's glass, a lit window) glow because their material is `emissive` and the look multiplies
//     it by `brilhoLuzes`.
//  7. Water as a dark mirror: a material made with `mirror: true` (or `{ y }`, the plane's height) reflects the scene
//     drawn from below its plane at half resolution (the high quality), or a gradient of the sky with the moon's and the
//     lamps' streaks (the phone), rippled by the clock.
//
// Everything that moves is a function of the game's clock (`r.time(t)`): no Math.random, no real clock. The noise of the
// march is a fixed pattern per pixel (no flicker), smoothed by the upsampling.
//
// What it costs (the render targets, per render): see TARGETS below and docs/engine.md.
import { defineLook, PS1 } from './looks.js';

const LIGHTS = 8;

/** The two qualities: what each technique costs. */
export const MODERNO_QUALITY = {
  alta: { cap: 1920, capPortrait: 1080, samples: 4, spot: 2048, moon: 2048, moonRadius: 30, beamSteps: 24, beamScale: 0.5, moonRays: true, bloomLevels: 3, mirror: true, mirrorScale: 0.5, merge: false },
  celular: { cap: 960, capPortrait: 540, samples: 0, spot: 1024, moon: 0, moonRadius: 0, beamSteps: 12, beamScale: 0.5, moonRays: false, bloomLevels: 2, mirror: false, mirrorScale: 0, merge: true },
};
const Q = (p) => MODERNO_QUALITY[p.qualidade] ?? MODERNO_QUALITY.alta;

// ---- GLSL shared by the material and the passes ---------------------------------------------------------------------

const COMMON = `
vec3 dec(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}`;

// The night sky (linear light): the fog's colour at the horizon going darker and bluer up high, the moon's halo and disc.
// uSkyK: x = how much gradient and halo, y = the disc's strength, z = cos of the disc's radius, w = cos of its soft edge.
const SKY = `
vec3 skyOf(vec3 d, float disc) {
  vec3 fog = dec(uFogColor);
  vec3 top = fog * 0.28 + vec3(0.0005, 0.0012, 0.004);
  vec3 c = mix(fog, top, smoothstep(0.03, 0.75, d.y) * uSkyK.x);
  vec3 m = normalize(-uLightDir);
  float cm = max(dot(d, m), 0.0);
  vec3 mc = dec(uLightColor);
  c += mc * (pow(cm, 18.0) * 0.10 + pow(cm, 300.0) * 0.35) * uSkyK.x;
  c += vec3(1.0, 0.97, 0.88) * smoothstep(uSkyK.w, uSkyK.z, cm) * 7.0 * uSkyK.y * disc;
  return c;
}`;

const TONEMAP = `
const mat3 LIN_SRGB_TO_REC2020 = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
const mat3 LIN_REC2020_TO_SRGB = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
vec3 agxContrast(vec3 x) { vec3 x2 = x * x; vec3 x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
// AgX (Blender's, through Filament and three.js): linear sRGB in, linear sRGB out.
vec3 agx(vec3 color) {
  const mat3 inset = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995), vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903), vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
  const mat3 outset = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826), vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294), vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
  color = inset * (LIN_SRGB_TO_REC2020 * color);
  color = clamp((log2(max(color, 1e-10)) + 12.47393) / 16.500999, 0.0, 1.0);
  color = outset * agxContrast(color);
  return clamp(LIN_REC2020_TO_SRGB * pow(max(vec3(0.0), color), vec3(2.2)), 0.0, 1.0);
}
// Khronos PBR Neutral.
vec3 neutral(vec3 color) {
  float x = min(color.r, min(color.g, color.b));
  color -= x < 0.08 ? x - 6.25 * x * x : 0.04;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < 0.76) return color;
  float d = 0.24, np = 1.0 - d * d / (peak + d - 0.76);
  color *= np / peak;
  return mix(color, vec3(np), 1.0 - 1.0 / (0.15 * (peak - np) + 1.0));
}`;

// ---- the material ---------------------------------------------------------------------------------------------------

const glslT = { number: 'float', bool: 'float', color: 'vec3', enum: 'float' };

/** The look's shaders for a material: spec = { color, map, opts, shader }. */
export function modernoSource(p, spec) {
  const q = Q(p);
  const N = p.pointLights, spot = p.flashlight;
  const shader = spec.shader?.def ?? null;
  const o = spec.opts ?? {};
  const blended = Boolean(o.transparent);
  const cutout = Boolean(spec.map) && !blended;
  const a2c = cutout && q.samples > 0 && p.multiamostra && o.side === 2;   // (THREE.DoubleSide: the cards)
  const bump = Boolean(o.bump), nmap = Boolean(o.normalMap);
  const crown = Boolean(o.crown), mirror = Boolean(o.mirror);
  const spotSh = spot && p.sombraLanterna, moonSh = p.sombraLua && q.moon > 0;
  const defs = [spot && 'SPOT', spotSh && 'SPOT_SHADOW', moonSh && 'MOON_SHADOW', crown && 'CROWN', mirror && 'MIRROR', a2c && 'A2C', cutout && 'CUTOUT', shader && 'SURFACE']
    .filter(Boolean).map((d) => `#define ${d}`).join('\n');
  const varyings = 'varying vec2 vUv; varying vec3 vWorld; varying vec3 vNormal; varying vec3 vCol; varying float vCrown;';
  const vert = `${defs}
uniform float uRepeat;
${crown ? 'uniform vec4 uCrown; uniform float uCrownK;' : ''}
${varyings}
#include <skinning_pars_vertex>
#include <morphtarget_pars_vertex>
void main() {
  #ifdef USE_COLOR
    vCol = color;
  #else
    vCol = vec3(1.0);
  #endif
  vec3 objectNormal = vec3(normal);
  vec3 transformed = vec3(position);
  #include <morphinstance_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  mat4 model = modelMatrix;
  #ifdef USE_INSTANCING
    model = modelMatrix * instanceMatrix;
  #endif
  vec4 world = model * vec4(transformed, 1.0);
  vWorld = world.xyz;
  vec3 n = mat3(model) * objectNormal;
  vCrown = 0.0;
#ifdef CROWN
  // Aggregate normals (Peterson and Lee): the crown's cards take the normal of a ball around its centre, so the light
  // falls on the mass of leaves and not on each flat card; the foot of the tree (below "from") keeps its own normals.
  float k = uCrownK * smoothstep(uCrown.w, uCrown.w + 1.5, transformed.y);
  vec3 an = mat3(model) * (transformed - uCrown.xyz);
  n = normalize(mix(normalize(n), normalize(an), k));
  vCrown = k;
#endif
  vNormal = n;
  vUv = uv * uRepeat;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
  const sUniforms = shader ? Object.entries(shader.params ?? {}).map(([k, d]) => (glslT[d.type] ? `uniform ${glslT[d.type]} s_${k};` : '')).filter(Boolean).join(' ') : '';
  const pointLoop = `  for (int i = 0; i < ${N}; i++) {
    vec3 toP = uPointPos[i] - vWorld; float d = length(toP);
    float r = max(uPointRange[i], 1e-3);
    float w = clamp(1.0 - pow(d / r, 4.0), 0.0, 1.0);
    float att = w * w / (1.0 + d * d * 0.35);
    float nd = clamp(dot(N, toP / max(d, 1e-3)) * 0.8 + 0.2, 0.0, 1.0);
    l += dec(uPointColor[i]) * nd * att * uK.z;
  }`;
  const frag = `${defs}
uniform sampler2D map; uniform float uHasMap, uEmissive, uFogged, uAlpha;
uniform vec3 uColor, uFogColor, uLightDir, uLightColor, uAmbient, uGround, uMistColor;
uniform vec3 uPointPos[${N}]; uniform vec3 uPointColor[${N}]; uniform float uPointRange[${N}];
uniform vec3 uSpotPos, uSpotDir, uSpotColor; uniform float uSpotCos, uSpotRange, uSpotOn;
uniform float uFogNear, uFogFar, uTime, uPass, uClipY;
// uK: hemisphere, glow, point lights, flashlight · uK2: mist density, mist height, mist colour, light through leaves ·
// uK3: wet sheen, -, shadow softness, - · uWater: mirror strength, ripples, real reflection (0/1), - · uSkyK: the sky's
uniform vec4 uK, uK2, uK3, uWater, uSkyK;
${bump ? 'uniform sampler2D bumpMap; uniform float uBumpScale;' : ''}
${nmap ? 'uniform sampler2D normalMapTex; uniform float uNormalScale;' : ''}
#ifdef SPOT_SHADOW
uniform sampler2DShadow uSpotShadow; uniform mat4 uSpotMat; uniform vec2 uSpotTx;
#endif
#ifdef MOON_SHADOW
uniform sampler2DShadow uMoonShadow; uniform mat4 uMoonMat; uniform vec2 uMoonTx;
#endif
#ifdef MIRROR
uniform sampler2D uRefl; uniform mat4 uReflMat;
#endif
${shader ? `${sUniforms}\n${shader.surface}\n` : ''}
${varyings}
${COMMON}
${SKY}
float pcf(sampler2DShadow s, vec3 c, float tx) {
  float o = tx * uK3.z;
  return 0.25 * (texture(s, vec3(c.xy + vec2(-o, -0.4 * o), c.z)) + texture(s, vec3(c.xy + vec2(o, 0.4 * o), c.z))
               + texture(s, vec3(c.xy + vec2(0.4 * o, -o), c.z)) + texture(s, vec3(c.xy + vec2(-0.4 * o, o), c.z)));
}
#ifdef SPOT_SHADOW
float spotShadow(vec3 P, vec3 N, float ndl) {
  vec4 s0 = uSpotMat * vec4(P, 1.0);
  if (s0.w <= 0.0) return 1.0;
  float tw = uSpotTx.x * s0.w;
  vec4 s = uSpotMat * vec4(P + N * tw * (1.2 + 2.0 * (1.0 - ndl)), 1.0);
  vec3 c = s.xyz / s.w * 0.5 + 0.5;
  if (c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  return pcf(uSpotShadow, vec3(c.xy, c.z - 0.00015), uSpotTx.y);
}
#endif
#ifdef MOON_SHADOW
float moonShadow(vec3 P, vec3 N, float ndl) {
  vec4 s = uMoonMat * vec4(P + N * uMoonTx.x * (1.5 + 2.5 * (1.0 - ndl)), 1.0);
  vec3 c = s.xyz * 0.5 + 0.5;
  vec2 e = min(c.xy, 1.0 - c.xy);
  float edge = smoothstep(0.0, 0.08, min(e.x, e.y));
  if (edge <= 0.0 || c.z > 1.0) return 1.0;
  // the floor: under a closed canopy the sky's light still comes in (sombraPiso), the moon's shadow is never black
  return mix(1.0, mix(uK3.w, 1.0, pcf(uMoonShadow, vec3(c.xy, c.z - 0.0004), uMoonTx.y)), edge);
}
#endif
${bump ? `vec3 bumpN(vec3 N, vec3 pos, float h) {
  vec3 dpx = dFdx(pos), dpy = dFdy(pos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  return normalize(abs(det) * N - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
}` : ''}
${nmap ? `vec3 mapN(vec3 N, vec3 pos, vec2 uv, vec3 m) {
  vec3 dp1 = dFdx(pos), dp2 = dFdy(pos); vec2 d1 = dFdx(uv), d2 = dFdy(uv);
  vec3 p2 = cross(dp2, N), p1 = cross(N, dp1);
  vec3 T = p2 * d1.x + p1 * d2.x, B = p2 * d1.y + p1 * d2.y;
  float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
  return normalize(mat3(T * inv, B * inv, N) * m);
}` : ''}
void main() {
  vec2 uv = vUv;
  vec4 tex = uHasMap > 0.5 ? texture2D(map, uv) : vec4(1.0);
#ifdef CUTOUT
  // the mipmap averages a cut-out's alpha down and the leaves thin out with distance: the alpha is raised by the level read
  { vec2 ts = vec2(textureSize(map, 0)); vec2 ddx = dFdx(uv * ts), ddy = dFdy(uv * ts);
    tex.a *= 1.0 + max(0.5 * log2(max(dot(ddx, ddx), dot(ddy, ddy))), 0.0) * 0.25; }
#endif
#ifdef A2C
  float cover = (tex.a - 0.5) / max(fwidth(tex.a), 1e-4) + 0.5;
#endif
  // The depth pass (a shadow map): cut-outs as they are drawn, nothing that glows, is see-through or is water.
  if (uPass > 0.5 && uPass < 1.5) {
    if (tex.a < 0.5 || uEmissive > 0.5 || uAlpha < 0.5) discard;
#ifdef MIRROR
    discard;
#endif
    gl_FragColor = vec4(1.0);
    return;
  }
  // The reflection pass: only what is above the water's plane, and not the water itself.
  if (uPass > 1.5) {
    if (vWorld.y < uClipY - 0.03) discard;
#ifdef MIRROR
    discard;
#endif
  }
#ifdef A2C
  if (cover <= 0.0) discard;
#else
  if (tex.a < 0.5) discard;
#endif
  vec3 N = normalize(vNormal);
#ifndef CROWN
  if (!gl_FrontFacing) N = -N;
#else
  if (!gl_FrontFacing && vCrown < 0.5) N = -N;
#endif
${bump ? '  N = bumpN(N, vWorld, texture2D(bumpMap, uv).r * uBumpScale);\n' : ''}${nmap ? '  { vec3 m = texture2D(normalMapTex, uv).rgb * 2.0 - 1.0; m.xy *= uNormalScale; N = mapN(N, vWorld, uv, normalize(m)); }\n' : ''}
  vec3 V = normalize(cameraPosition - vWorld);
  float dist = length(cameraPosition - vWorld);
  vec3 base = ${shader ? 'surface(tex.rgb * uColor, uv, vWorld, uTime)' : 'tex.rgb * uColor'} * vCol;
  base = dec(base);

  // the night's hemisphere: the sky's light from above, a dark warm bounce from below
  vec3 sky = dec(uAmbient);
  vec3 l = mix(sky, mix(dec(uGround), sky, N.y * 0.5 + 0.5), uK.x);
  // the moon
  vec3 Lm = normalize(-uLightDir);
  float ndm = dot(N, Lm);
  float wrap = mix(max(ndm, 0.0), clamp((ndm + 0.45) / 1.45, 0.0, 1.0), vCrown);
  float shm = 1.0;
#ifdef MOON_SHADOW
  shm = moonShadow(vWorld, N, max(ndm, 0.0));
#endif
  l += dec(uLightColor) * (wrap + max(-ndm, 0.0) * uK2.w * vCrown) * shm;
${pointLoop}
  vec3 spec = vec3(0.0);
#ifdef SPOT
  if (uSpotOn > 0.5) {
    vec3 L = uSpotPos - vWorld; float d = length(L); L /= max(d, 1e-3);
    float cd = dot(-L, uSpotDir);
    float cone = smoothstep(uSpotCos, mix(uSpotCos, 1.0, 0.5), cd) * (0.75 + 0.5 * smoothstep(mix(uSpotCos, 1.0, 0.6), 1.0, cd));
    float w = clamp(1.0 - pow(d / max(uSpotRange, 1e-3), 4.0), 0.0, 1.0);
    float att = w * w / (1.0 + d * d * 0.06);
    float nds = dot(N, L);
    float ndl = clamp(mix(nds * 0.85 + 0.15, (nds + 0.5) / 1.5, vCrown), 0.0, 1.0) + max(-nds, 0.0) * uK2.w * vCrown;
    float shs = 1.0;
  #ifdef SPOT_SHADOW
    if (cone * att > 0.0) shs = spotShadow(vWorld, N, max(nds, 0.0));
  #endif
    vec3 sc = dec(uSpotColor) * cone * att * shs * uK.w;
    l += sc * ndl;
    // a little wet sheen where the flashlight falls (leaves, mud, bark)
    spec = sc * pow(max(dot(N, normalize(L + V)), 0.0), 40.0) * uK3.x * (1.0 - vCrown * 0.6);
  }
#endif
#ifdef MIRROR
  spec = vec3(0.0);   // (the water's shine is its reflection and its streaks)
#endif
  vec3 c = base * l + spec;
  // what glows (emissive from 0.6: a lamp's glass, a lit window) goes above 1 by brilhoLuzes and blooms; a low emissive
  // (a hand that has to read at night) is a little light of its own
  float glows = smoothstep(0.5, 0.65, uEmissive);
  c = mix(c + base * uEmissive * 0.5, base * uK.y * uEmissive, glows);

#ifdef MIRROR
  // A dark mirror: ripples moved by the clock, the reflection (the scene from below the plane, or the sky's gradient),
  // the moon's and the lamps' streaks, a body of murky water under it.
  vec2 qw = vWorld.xz * 1.6;
  float t = uTime;
  float e = 0.15;
  float n0 = vnoise(qw + vec2(t * 0.35, t * 0.2)) + 0.5 * vnoise(qw * 2.7 - vec2(t * 0.5, -t * 0.3));
  float nx = vnoise(qw + vec2(e, 0.0) + vec2(t * 0.35, t * 0.2)) + 0.5 * vnoise((qw + vec2(e, 0.0)) * 2.7 - vec2(t * 0.5, -t * 0.3));
  float nz = vnoise(qw + vec2(0.0, e) + vec2(t * 0.35, t * 0.2)) + 0.5 * vnoise((qw + vec2(0.0, e)) * 2.7 - vec2(t * 0.5, -t * 0.3));
  vec3 Nw = normalize(vec3(-(nx - n0) / e * 0.06 * uWater.y, 1.0, -(nz - n0) / e * 0.06 * uWater.y));
  vec3 R = reflect(-V, Nw);
  float ndv = max(dot(Nw, V), 0.0);
  float fres = mix(0.22, 1.0, pow(1.0 - ndv, 4.0));
  // (the sky in the water has no moon disc: the moon on the water is its glitter, below)
  vec3 refl = skyOf(normalize(vec3(R.x, abs(R.y), R.z)), 0.0);
  // the far bank's dark line in the fake reflection: low reflected rays meet the forest, not the sky
  refl = mix(refl, dec(uFogColor) * 0.35, (1.0 - smoothstep(0.02, 0.22, R.y)) * (1.0 - uWater.z));
  // the fake reflection does not know the canopy over the water: it stays a dark mirror
  refl *= mix(0.55, 1.0, uWater.z);
  // the moon's glitter: where moonlight reaches the water, and (with the real reflection) where the reflected ray sees sky,
  // not the trees in front of the moon; the fake reflection cannot see the canopy, so it keeps little of it
  float skyRefl = 1.0;
  if (uWater.z > 0.5) {
    vec4 rp = uReflMat * vec4(vWorld, 1.0);
    vec2 ruv = rp.xy / rp.w + Nw.xz * 0.6 * uWater.y * clamp(4.0 / (dist + 1.0), 0.15, 1.0);
    vec4 rc = texture2D(uRefl, ruv);
    refl = mix(refl, rc.rgb, rc.a);
    skyRefl = 1.0 - rc.a;
  }
  vec3 streak = dec(uLightColor) * 8.0 * pow(max(dot(R, Lm), 0.0), 700.0) * smoothstep(0.85, 1.0, shm) * step(0.0, Lm.y) * mix(0.08, skyRefl, uWater.z);
  for (int i = 0; i < ${N}; i++) {
    vec3 toP = uPointPos[i] - vWorld; float d = length(toP);
    float w = clamp(1.0 - d / max(uPointRange[i] * 6.0, 1e-3), 0.0, 1.0);
    streak += dec(uPointColor[i]) * pow(max(dot(R, toP / max(d, 1e-3)), 0.0), 900.0) * 12.0 * w * (1.0 - 0.5 * uWater.z);
  }
  // a ceiling before the tone mapping: a mirror of the sky or of a window never burns to a white patch
  c = mix(c * 0.6, min(refl + streak, vec3(uWater.w)), fres * uWater.x);
#endif

  // fog: the engine's by distance (near, far: the game's light API) and an exponential mist near the ground
  float fx = max(dist - uFogNear, 0.0) / max(uFogFar - uFogNear, 1e-3) * 1.8;
  float fD = 1.0 - exp(-fx * sqrt(fx));
  float b = 1.0 / max(uK2.y, 0.05);
  float cy = max(cameraPosition.y, 0.0), dy = max(vWorld.y, 0.0) - cy;
  float dens0 = uK2.x * exp(-b * cy);
  float I = abs(dy) > 0.01 ? dens0 * (1.0 - exp(-b * dy)) / (b * dy) * dist : dens0 * dist;
  float fH = 1.0 - exp(-I);
  vec3 fc = mix(dec(uFogColor), dec(uMistColor), clamp(fH * 1.4, 0.0, 1.0) * uK2.z);
  float f = 1.0 - (1.0 - fD) * (1.0 - fH);
  c = mix(c, fc, f * uFogged);
#ifdef A2C
  gl_FragColor = vec4(c, clamp(cover, 0.0, 1.0));
#else
  gl_FragColor = vec4(c, ${blended ? 'uAlpha * tex.a' : '1.0'});
#endif
}`;
  return { vert, frag, a2c };
}

// ---- the passes -----------------------------------------------------------------------------------------------------

const FS_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// The beam (and the moon's shafts) at half resolution: the view ray marched from the eye to the surface (or the reach).
const beamFrag = (q, p) => `
uniform sampler2D tDepth; uniform mat4 uInvProj, uCamWorld; uniform vec3 uCamPos;
uniform vec3 uSpotPos, uSpotDir, uSpotColor; uniform float uSpotCos, uSpotRange, uSpotOn;
uniform vec3 uLightDir, uLightColor;
uniform vec4 uBeamK, uMistK; uniform vec3 uBeamTint; uniform float uBeamOuter;
${p.flashlight && p.sombraLanterna ? 'uniform sampler2DShadow uSpotShadow; uniform mat4 uSpotMat;' : ''}
${q.moonRays && p.sombraLua && q.moon ? 'uniform sampler2DShadow uMoonShadow; uniform mat4 uMoonMat;' : ''}
varying vec2 vUv;
${COMMON}
void main() {
  float d = texture2D(tDepth, vUv).r;
  vec4 vp = uInvProj * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); vp /= vp.w;
  vec3 wp = (uCamWorld * vec4(vp.xyz, 1.0)).xyz;
  vec3 dir = wp - uCamPos; float len = length(dir); dir /= max(len, 1e-4);
  float zlin = -vp.z;
  len = min(len, uBeamK.z);
  float j = ign(gl_FragCoord.xy);
  vec3 acc = vec3(0.0);
  vec3 sc = dec(uBeamTint) * dot(dec(uSpotColor), vec3(0.2126, 0.7152, 0.0722)), mc = dec(uLightColor);
  for (int i = 0; i < ${q.beamSteps}; i++) {
    // the steps are denser near the eye (t = len * u^2): the lens and the first metres of the beam, where it is brightest
    float u = (float(i) + j) / ${q.beamSteps}.0;
    float t = len * u * u, dt = len * 2.0 * u / ${q.beamSteps}.0;
    vec3 X = uCamPos + dir * t;
    float dens = uBeamK.w + uMistK.x * exp(-max(X.y, 0.0) / max(uMistK.y, 0.05));
    if (uSpotOn > 0.5) {
      vec3 L = X - uSpotPos; float dl = length(L);
      // the beam seen in the air opens wider than the cone that lights the surfaces (feixeAbertura), with a soft edge
      float cone = smoothstep(uBeamOuter, mix(uSpotCos, 1.0, 0.35), dot(L / max(dl, 1e-4), uSpotDir));
      float w = clamp(1.0 - pow(dl / max(uSpotRange, 1e-3), 4.0), 0.0, 1.0);
      // the dust is lit like 1/d^2 from the lens, softened: bright by the hand and still there 10 m out
      float a = cone * w * w / (0.35 + dl * dl * 0.07);
      if (a > 0.0) {
        float sh = 1.0;
${p.flashlight && p.sombraLanterna ? `        vec4 s = uSpotMat * vec4(X, 1.0);
        vec3 c = s.xyz / s.w * 0.5 + 0.5;
        if (s.w > 0.0 && c.x > 0.0 && c.y > 0.0 && c.x < 1.0 && c.y < 1.0) sh = texture(uSpotShadow, vec3(c.xy, c.z - 0.0003));` : ''}
        acc += sc * a * sh * dens * uBeamK.x * dt;
      }
    }
${q.moonRays && p.sombraLua && q.moon ? `    {
      vec3 c = (uMoonMat * vec4(X, 1.0)).xyz * 0.5 + 0.5;
      float sh = (c.x > 0.0 && c.y > 0.0 && c.x < 1.0 && c.y < 1.0) ? texture(uMoonShadow, vec3(c.xy, c.z - 0.0006)) : 1.0;
      acc += mc * sh * dens * uBeamK.y * dt;
    }` : ''}
  }
  gl_FragColor = vec4(acc, zlin);
}`;

// The glow: down (with the threshold on the first level) and up, each four bilinear taps.
const DOWN_FRAG = `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThreshold, uFirst;
varying vec2 vUv;
vec3 cut(vec3 c) { float l = max(c.r, max(c.g, c.b)); return c * max(l - uThreshold, 0.0) / max(l, 1e-4); }
void main() {
  vec2 o = uTexel;
  vec3 a = texture2D(tSrc, vUv + vec2(-o.x, -o.y)).rgb, b = texture2D(tSrc, vUv + vec2(o.x, -o.y)).rgb;
  vec3 c = texture2D(tSrc, vUv + vec2(-o.x, o.y)).rgb, d = texture2D(tSrc, vUv + vec2(o.x, o.y)).rgb;
  if (uFirst > 0.5) { a = cut(a); b = cut(b); c = cut(c); d = cut(d); }
  gl_FragColor = vec4((a + b + c + d) * 0.25, 1.0);
}`;
const UP_FRAG = `
uniform sampler2D tSrc, tBase; uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec2 o = uTexel * 0.5;
  vec3 s = texture2D(tSrc, vUv + vec2(-o.x, -o.y)).rgb + texture2D(tSrc, vUv + vec2(o.x, -o.y)).rgb
         + texture2D(tSrc, vUv + vec2(-o.x, o.y)).rgb + texture2D(tSrc, vUv + vec2(o.x, o.y)).rgb;
  gl_FragColor = vec4(texture2D(tBase, vUv).rgb + s * 0.25, 1.0);
}`;

// The composite: the sky where nothing was drawn, the beam (depth-aware upsampling), the glow, the exposure, the tone
// mapping and the grade; out in display colour, with the luma in alpha for the FXAA of the last pass.
// The composite: the sky where nothing was drawn, the beam (depth-aware upsampling), the glow, the exposure, the tone
// mapping and the grade. On the high quality it is a pass of its own (out in display colour with the luma in alpha, for
// the FXAA of the last pass); on the phone it is a function the last pass calls itself, after FXAA over the float picture
// (one full-screen pass and one target fewer).
const COMPOSITE_BODY = `
uniform sampler2D tBeam, tBloom; uniform vec2 uBeamRes;
uniform mat4 uInvProj, uCamWorld;
uniform vec3 uFogColor, uLightDir, uLightColor; uniform vec4 uSkyK;
uniform float uBeamOn, uBloomK, uExposure, uTonemap;
uniform vec4 uGrade; uniform vec3 uTintLow, uTintHigh;
${COMMON}
${SKY}
${TONEMAP}
vec3 composite(vec2 uv, vec3 c) {
  float d = texture2D(tDepth, uv).r;
  vec4 vp = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); vp /= vp.w;
  if (d >= 0.999999) c = skyOf(normalize(mat3(uCamWorld) * normalize(vp.xyz)), 1.0);
  if (uBeamOn > 0.5) {
    float z = d >= 0.999999 ? 1e4 : -vp.z;
    vec2 h = 1.25 / uBeamRes;   // (four linear taps 2.5 texels apart: a 4 x 4 blur of the march's fixed noise)
    vec4 b0 = texture2D(tBeam, uv + vec2(-h.x, -h.y)), b1 = texture2D(tBeam, uv + vec2(h.x, -h.y));
    vec4 b2 = texture2D(tBeam, uv + vec2(-h.x, h.y)), b3 = texture2D(tBeam, uv + vec2(h.x, h.y));
    vec4 w = 1.0 / (0.02 + abs(vec4(b0.a, b1.a, b2.a, b3.a) - min(z, 1e3)) / max(z, 0.1));
    c += (b0.rgb * w.x + b1.rgb * w.y + b2.rgb * w.z + b3.rgb * w.w) / (w.x + w.y + w.z + w.w);
  }
  c += texture2D(tBloom, uv).rgb * uBloomK;
  c *= uExposure;
  c = uTonemap < 0.5 ? agx(c) : uTonemap < 1.5 ? neutral(c) : clamp(c, 0.0, 1.0);
  c = pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
  // the grade: cool shadows, warm lights, contrast around a mid grey, saturation
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 g = c + (uTintLow - 0.5) * 0.5 * (1.0 - smoothstep(0.0, 0.45, l)) + (uTintHigh - 0.5) * 0.35 * smoothstep(0.35, 1.0, l);
  g = (g - 0.42) * uGrade.z + 0.42;
  g *= smoothstep(-0.02, 0.16, l) * 0.35 + 0.65;   // the darks go a little deeper (the art's near-black greens)
  g = mix(vec3(dot(g, vec3(0.2126, 0.7152, 0.0722))), g, uGrade.y);
  return clamp(mix(c, g, uGrade.x), 0.0, 1.0);
}`;
const COMPOSITE_FRAG = `
uniform sampler2D tFrame, tDepth;
varying vec2 vUv;
${COMPOSITE_BODY}
void main() {
  vec3 c = composite(vUv, texture2D(tFrame, vUv).rgb);
  gl_FragColor = vec4(c, dot(c, vec3(0.299, 0.587, 0.114)));
}`;

/** FXAA (the console version: 5 taps for the edge, 4 along it) over `tx`, with the luma `lu`. */
const FXAA = `
vec3 fxaa(vec2 uv, vec2 px) {
  vec3 rgbM = tx(uv);
  float lM = lu(uv);
  float lNW = lu(uv + vec2(-1.0, -1.0) * px), lNE = lu(uv + vec2(1.0, -1.0) * px), lSW = lu(uv + vec2(-1.0, 1.0) * px), lSE = lu(uv + vec2(1.0, 1.0) * px);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float red = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), vec2(-8.0), vec2(8.0)) * px;
  vec3 a = 0.5 * (tx(uv + dir * (1.0 / 3.0 - 0.5)) + tx(uv + dir * (2.0 / 3.0 - 0.5)));
  vec3 b = a * 0.5 + 0.25 * (tx(uv - dir * 0.5) + tx(uv + dir * 0.5));
  float lb = lumaOf(b);
  return mix(rgbM, (lb < lMin || lb > lMax) ? a : b, p_suavizar);
}`;
const FINISH = `
  vec2 d = uv - 0.5;
  c *= 1.0 - p_vinheta * smoothstep(0.15, 0.75, dot(d, d) * 2.0);
  c += (fract(52.9829189 * fract(dot(floor(uv * uRes), vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  return c;`;
// The last pass on the high quality: FXAA over the graded picture (its luma in alpha), the vignette, a fixed dither.
const POST_HIGH = `
uniform sampler2D tLDR;
vec3 tx(vec2 uv) { return texture2D(tLDR, uv).rgb; }
float lu(vec2 uv) { return texture2D(tLDR, uv).a; }
float lumaOf(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
${FXAA}
vec3 post(vec2 uv) {
  vec3 c = p_suavizar > 0.0 ? fxaa(uv, 1.0 / uRes) : tx(uv);
${FINISH}
}`;
// The last pass on the phone: FXAA over the float picture (the luma squeezed as the tone mapping will), then the composite.
const POST_PHONE = `
${COMPOSITE_BODY}
vec3 tx(vec2 uv) { return texture2D(tFrame, uv).rgb; }
float lumaOf(vec3 c) { float l = dot(c, vec3(0.299, 0.587, 0.114)) * uExposure; return l / (1.0 + l); }
float lu(vec2 uv) { return lumaOf(tx(uv)); }
${FXAA}
vec3 post(vec2 uv) {
  vec3 c = composite(uv, p_suavizar > 0.0 ? fxaa(uv, 1.0 / uRes) : tx(uv));
${FINISH}
}`;

// ---- the state of one render ----------------------------------------------------------------------------------------
//
// TARGETS (per render; w x h is the internal size):
//   the scene's picture (render.js): w x h RGBA16F (+ depth 24), 4x multisampled on the high quality
//   flashlight shadow: spot x spot depth 24 (+ an R8 colour three needs), 2048 high / 1024 phone
//   moon shadow: moon x moon depth 24 (+ R8), 2048 high, none on the phone
//   reflection: w/2 x h/2 RGBA16F + depth 24 (high only, when a mirror is in view)
//   beam: (w x beamScale) x (h x beamScale) RGBA16F
//   glow: w/2, w/4, w/8 (high; w/2, w/4 phone) RGBA16F, down and up
//   composite: w x h RGBA8

const states = new WeakMap();
function stateOf(renderer, THREE) {
  let S = states.get(renderer);
  if (S) return S;
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  S = {
    THREE, tri, ortho: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    spotCam: new THREE.PerspectiveCamera(60, 1, 0.1, 20), moonCam: new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 200), reflCam: new THREE.PerspectiveCamera(),
    shadowRTs: new Map(), rts: {}, passes: {},
    hidden: [], mirrors: [], frustum: new THREE.Frustum(), m4: new THREE.Matrix4(), v: new THREE.Vector3(), w: new THREE.Vector3(), x: new THREE.Vector3(),
    // what the pass over the picture reads (postUniforms)
    post: { tLDR: { value: null } },
    // the composite's uniforms: one object, read by the composite pass (high) or by the last pass itself (phone)
    comp: {
      tFrame: { value: null }, tDepth: { value: null }, tBeam: { value: null }, tBloom: { value: null }, uBeamRes: { value: new THREE.Vector2(1, 1) },
      uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
      uFogColor: { value: new THREE.Color() }, uLightDir: { value: new THREE.Vector3(0, -1, 0) }, uLightColor: { value: new THREE.Color() }, uSkyK: { value: new THREE.Vector4() },
      uBeamOn: { value: 0 }, uBloomK: { value: 0 }, uExposure: { value: 1 }, uTonemap: { value: 0 },
      uGrade: { value: new THREE.Vector4() }, uTintLow: { value: new THREE.Color() }, uTintHigh: { value: new THREE.Color() },
    },
  };
  states.set(renderer, S);
  return S;
}

/** A depth target for a shadow map of a size, kept for the render (a target a material still samples is never disposed). */
function shadowRT(S, key, size) {
  const k = `${key}:${size}`;
  if (S.shadowRTs.has(k)) return S.shadowRTs.get(k);
  const T = S.THREE;
  const rt = new T.WebGLRenderTarget(size, size, { depthBuffer: true, format: T.RedFormat, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
  rt.depthTexture = new T.DepthTexture(size, size);
  rt.depthTexture.compareFunction = T.LessEqualCompare;
  rt.depthTexture.minFilter = rt.depthTexture.magFilter = T.LinearFilter;
  S.shadowRTs.set(k, rt);
  return rt;
}

/** A colour target of the render, made again when its size or kind changes. */
function colorRT(S, name, w, h, { hdr = true, depth = false, linear = true } = {}) {
  const T = S.THREE;
  let rt = S.rts[name];
  if (rt && rt.kind === `${hdr}:${depth}`) { if (rt.width !== w || rt.height !== h) rt.setSize(w, h); return rt; }
  rt?.dispose();
  const f = linear ? T.LinearFilter : T.NearestFilter;
  rt = new T.WebGLRenderTarget(w, h, { type: hdr ? T.HalfFloatType : T.UnsignedByteType, minFilter: f, magFilter: f, depthBuffer: depth });
  rt.kind = `${hdr}:${depth}`;
  return (S.rts[name] = rt);
}

function pass(S, name, frag, uniforms) {
  const T = S.THREE;
  const was = S.passes[name];
  if (was && was.frag === frag) return was;
  if (was) { was.mat.dispose(); }
  const mat = new T.ShaderMaterial({ uniforms, vertexShader: FS_VERT, fragmentShader: frag, depthTest: false, depthWrite: false });
  const mesh = new T.Mesh(S.tri, mat); mesh.frustumCulled = false;
  const scene = new T.Scene(); scene.add(mesh);
  return (S.passes[name] = { mat, scene, frag, u: uniforms });
}
const run = (renderer, S, ps, rt) => { renderer.setRenderTarget(rt); renderer.render(ps.scene, S.ortho); };

/** The params into the uniforms every material shares (done each frame: a change of params keeps the old objects). */
function applyParams(U, p, THREE) {
  U.uK.value.set(p.hemisferica, p.brilhoLuzes, p.lamparinas, p.lanterna);
  U.uK2.value.set(p.nevoaAltura, p.nevoaTopo, 1, p.translucidez);
  U.uK3.value.set(p.umido, 0, p.sombraMaciez, p.sombraPiso);
  U.uGround.value.set(p.corChao);
  U.uMistColor.value.set(p.corBruma);
  U.uCrownK.value = p.copas;
  const r = Math.max(p.lua, 0.01) * Math.PI / 180;
  U.uSkyK.value.set(p.ceu, p.lua > 0 ? 1 : 0, Math.cos(r * 0.9), Math.cos(r * 1.1));
  U.uWater.value.x = p.espelho; U.uWater.value.y = p.ondas; U.uWater.value.w = p.espelhoTeto;
}

// ---- pre: the shadow maps and the reflection -----------------------------------------------------------------------

function pre({ renderer, scene, camera, U, p, THREE, size }) {
  const S = stateOf(renderer, THREE), q = Q(p);
  applyParams(U, p, THREE);
  camera.updateMatrixWorld();
  const prevRT = renderer.getRenderTarget(), prevBg = scene.background, prevAuto = renderer.autoClear;
  const prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
  // What the shadow passes leave out: everything that is not this look's material (particles, a plain three material).
  const hidden = S.hidden, mirrors = S.mirrors;
  hidden.length = 0; mirrors.length = 0;
  scene.traverseVisible((o) => {
    if (o === scene || !(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
    const m = o.material;
    const spec = !Array.isArray(m) && m?.userData?.engineSpec;
    if (!spec || !o.isMesh) hidden.push(o);
    else if (spec.opts?.mirror) mirrors.push(o);
  });
  try {
    renderer.autoClear = true;
    scene.background = null;
    const spotOn = p.flashlight && p.sombraLanterna && U.uSpotOn.value > 0.5;
    const moonOn = p.sombraLua && q.moon > 0;
    if (spotOn || moonOn) {
      for (const o of hidden) o.visible = false;
      // (no material samples a map while it is being written: that is a feedback loop)
      U.uPass.value = 1; U.uSpotShadow.value = null; U.uMoonShadow.value = null; U.uRefl.value = null;
      if (spotOn) {
        const rt = shadowRT(S, 'spot', q.spot), cam = S.spotCam;
        const fov = Math.min(150, Math.max(20, 2 * Math.acos(Math.min(0.999, U.uSpotCos.value)) * 180 / Math.PI + 8));
        const far = Math.max(2, U.uSpotRange.value);
        if (cam.fov !== fov || cam.far !== far) { cam.fov = fov; cam.far = far; cam.near = 0.1; cam.updateProjectionMatrix(); }
        cam.position.copy(U.uSpotPos.value);
        const dir = U.uSpotDir.value;
        cam.up.set(0, 1, 0); if (Math.abs(dir.y) > 0.98) cam.up.set(0, 0, -1);
        cam.lookAt(S.v.copy(U.uSpotPos.value).add(dir));
        cam.updateMatrixWorld();
        U.uSpotMat.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
        U.uSpotTx.value.set(2 * Math.tan(fov * Math.PI / 360) / q.spot, 1 / q.spot);
        renderer.setRenderTarget(rt); renderer.render(scene, cam);
        U.uSpotShadow.value = rt.depthTexture;
      }
      if (moonOn) {
        const rt = shadowRT(S, 'moon', q.moon), cam = S.moonCam, R = q.moonRadius;
        const D = S.v.copy(U.uLightDir.value).normalize();
        // the box around what the camera sees nearby, snapped to the map's texels so the shadow does not crawl as it moves
        camera.getWorldDirection(S.w); S.w.y = 0; if (S.w.lengthSq() < 1e-6) S.w.set(0, 0, -1); S.w.normalize();
        const center = S.x.copy(camera.position).addScaledVector(S.w, R * 0.45);
        const up0 = Math.abs(D.y) > 0.99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
        const right = new THREE.Vector3().crossVectors(D, up0).normalize(), upv = new THREE.Vector3().crossVectors(right, D).normalize();
        const tx = 2 * R / q.moon;
        const cx = Math.round(center.dot(right) / tx) * tx, cyy = Math.round(center.dot(upv) / tx) * tx, cz = center.dot(D);
        const snapped = new THREE.Vector3().addScaledVector(right, cx).addScaledVector(upv, cyy).addScaledVector(D, cz);
        if (cam.right !== R) { cam.left = -R; cam.right = R; cam.top = R; cam.bottom = -R; cam.near = 1; cam.far = 200; cam.updateProjectionMatrix(); }
        cam.position.copy(snapped).addScaledVector(D, -90); cam.up.copy(upv); cam.lookAt(snapped); cam.updateMatrixWorld();
        U.uMoonMat.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
        U.uMoonTx.value.set(tx, 1 / q.moon);
        renderer.setRenderTarget(rt); renderer.render(scene, cam);
        U.uMoonShadow.value = rt.depthTexture;
      }
      U.uPass.value = 0;
      for (const o of hidden) o.visible = true;
    }
    // the reflection: the scene seen from below the water's plane, at half resolution (only with a mirror in view)
    U.uWater.value.z = 0;
    if (q.mirror && p.espelho > 0 && mirrors.length && size.w) {
      S.frustum.setFromProjectionMatrix(S.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const seen = mirrors.find((o) => { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); return S.frustum.intersectsObject(o); });
      if (seen) {
        const mo = seen.material.userData.engineSpec.opts.mirror;
        const y = typeof mo === 'object' && Number.isFinite(mo.y) ? mo.y : seen.getWorldPosition(S.v).y;
        if (camera.position.y > y + 0.01) {
          const cam = S.reflCam;
          cam.fov = camera.fov; cam.aspect = camera.aspect; cam.near = camera.near; cam.far = camera.far; cam.projectionMatrix.copy(camera.projectionMatrix);
          const pos = S.v.copy(camera.position); pos.y = 2 * y - pos.y;
          camera.getWorldDirection(S.w);
          const target = S.x.copy(camera.position).add(S.w); target.y = 2 * y - target.y;
          const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion); up.y = -up.y;
          cam.position.copy(pos); cam.up.copy(up); cam.lookAt(target); cam.updateMatrixWorld();
          cam.projectionMatrix.copy(camera.projectionMatrix); cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
          U.uReflMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
          const rt = colorRT(S, 'refl', Math.max(2, Math.round(size.w * q.mirrorScale)), Math.max(2, Math.round(size.h * q.mirrorScale)), { depth: true });
          renderer.setClearColor(0x000000, 0);
          U.uPass.value = 2; U.uClipY.value = y; U.uRefl.value = null;
          // (what rides on the camera, the hands and the lamp in them, is not reflected: it would float under the water)
          const onCam = camera.children.filter((o) => o.visible);
          for (const o of [...hidden, ...onCam]) o.visible = false;
          renderer.setRenderTarget(rt); renderer.render(scene, cam);
          for (const o of [...hidden, ...onCam]) o.visible = true;
          U.uPass.value = 0;
          U.uRefl.value = rt.texture; U.uWater.value.z = 1;
        }
      }
    }
  } finally {
    U.uPass.value = 0;
    scene.background = prevBg; renderer.autoClear = prevAuto;
    // The scene's pass clears to the fog's colour in linear light (the engine keeps it as written, in display colour): an
    // edge that multisampling blends with the background then takes the right colour. `mid` puts the game's back.
    if (prevBg?.isColor) {
      S.bgWas = prevBg;
      S.bg ??= new THREE.Color();
      S.bg.setRGB(Math.pow(prevBg.r, 2.2), Math.pow(prevBg.g, 2.2), Math.pow(prevBg.b, 2.2));
      scene.background = S.bg;
    }
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.setRenderTarget(prevRT);
    hidden.length = 0;
  }
}

// ---- mid: the beam, the glow and the composite ---------------------------------------------------------------------

function mid({ renderer, scene, camera, U, p, THREE, size, frame, depth }) {
  const S = stateOf(renderer, THREE), q = Q(p);
  if (S.bgWas && scene.background === S.bg) scene.background = S.bgWas;
  S.bgWas = null;
  const { w, h } = size;
  camera.updateMatrixWorld();
  const camU = () => ({ uInvProj: { value: camera.projectionMatrixInverse }, uCamWorld: { value: camera.matrixWorld } });
  // the beam
  // (the march runs only when there is something in the air to light: the flashlight on, or the moon's shafts)
  const spotBeam = p.flashlight && p.feixe > 0 && U.uSpotOn.value > 0.5;
  const beamOn = spotBeam || (q.moonRays && p.raiosLua > 0 && p.sombraLua && q.moon > 0);
  const bw = Math.max(2, Math.round(w * q.beamScale)), bh = Math.max(2, Math.round(h * q.beamScale));
  if (beamOn) {
    const frag = beamFrag(q, p);
    const ps = pass(S, 'beam', frag, {
      tDepth: { value: null }, ...camU(), uCamPos: { value: new THREE.Vector3() },
      uSpotPos: U.uSpotPos, uSpotDir: U.uSpotDir, uSpotColor: U.uSpotColor, uSpotCos: U.uSpotCos, uSpotRange: U.uSpotRange, uSpotOn: { value: 0 },
      uLightDir: U.uLightDir, uLightColor: U.uLightColor, uBeamK: { value: new THREE.Vector4() }, uMistK: { value: new THREE.Vector4() },
      uBeamTint: { value: new THREE.Color() }, uBeamOuter: { value: 0.9 },
      uSpotShadow: { value: null }, uSpotMat: U.uSpotMat, uMoonShadow: { value: null }, uMoonMat: U.uMoonMat,
    });
    const u = ps.u;
    Object.assign(u, { uSpotPos: U.uSpotPos, uSpotDir: U.uSpotDir, uSpotColor: U.uSpotColor, uSpotCos: U.uSpotCos, uSpotRange: U.uSpotRange, uLightDir: U.uLightDir, uLightColor: U.uLightColor, uSpotMat: U.uSpotMat, uMoonMat: U.uMoonMat });
    u.tDepth.value = depth; u.uInvProj.value = camera.projectionMatrixInverse; u.uCamWorld.value = camera.matrixWorld;
    u.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    u.uSpotOn.value = spotBeam ? 1 : 0;
    u.uBeamTint.value.set(p.corFeixe);
    u.uBeamOuter.value = Math.cos(Math.acos(Math.min(0.9999, U.uSpotCos.value)) + p.feixeAbertura * Math.PI / 180);
    // the base density of the air follows the engine's fog (a far fog is thin air), the mist adds to it near the ground
    const base = 0.9 / Math.max(4, U.uFogFar.value);
    u.uBeamK.value.set(p.feixe * 1.1, q.moonRays ? p.raiosLua * 0.2 : 0, p.feixeAlcance, base);
    u.uMistK.value.set(p.nevoaAltura, p.nevoaTopo, 0, 0);
    u.uSpotShadow.value = U.uSpotShadow.value; u.uMoonShadow.value = U.uMoonShadow.value;
    run(renderer, S, ps, colorRT(S, 'beam', bw, bh));
  }
  // the glow
  let bloomTex = null;
  if (p.bloom > 0) {
    const levels = q.bloomLevels;
    const down = pass(S, 'down', DOWN_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1 }, uFirst: { value: 0 } });
    const up = pass(S, 'up', UP_FRAG, { tSrc: { value: null }, tBase: { value: null }, uTexel: { value: new THREE.Vector2() } });
    let src = frame, sw = w, sh = h;
    const chain = [];
    for (let i = 0; i < levels; i++) {
      const tw = Math.max(1, Math.round(sw / 2)), th = Math.max(1, Math.round(sh / 2));
      const rt = colorRT(S, `down${i}`, tw, th);
      down.u.tSrc.value = src; down.u.uTexel.value.set(1 / sw, 1 / sh); down.u.uThreshold.value = p.bloomLimiar; down.u.uFirst.value = i === 0 ? 1 : 0;
      run(renderer, S, down, rt);
      chain.push(rt); src = rt.texture; sw = tw; sh = th;
    }
    for (let i = levels - 1; i > 0; i--) {
      const small = i === levels - 1 ? chain[i] : S.rts[`up${i}`];
      const big = chain[i - 1];
      const rt = colorRT(S, `up${i - 1}`, big.width, big.height);
      up.u.tSrc.value = small.texture; up.u.tBase.value = big.texture; up.u.uTexel.value.set(1 / small.width, 1 / small.height);
      run(renderer, S, up, rt);
    }
    bloomTex = levels > 1 ? S.rts.up0.texture : chain[0].texture;
  }
  // the composite (its own pass on the high quality; on the phone the last pass does it)
  const c = S.comp;
  // (values copied, not objects swapped: the last pass holds these very objects)
  c.uFogColor.value.copy(U.uFogColor.value); c.uLightDir.value.copy(U.uLightDir.value); c.uLightColor.value.copy(U.uLightColor.value); c.uSkyK.value.copy(U.uSkyK.value);
  c.tFrame.value = frame; c.tDepth.value = depth; c.uInvProj.value.copy(camera.projectionMatrixInverse); c.uCamWorld.value.copy(camera.matrixWorld);
  c.uBeamOn.value = beamOn ? 1 : 0; c.tBeam.value = beamOn ? S.rts.beam.texture : null; c.uBeamRes.value.set(bw, bh);
  c.tBloom.value = bloomTex; c.uBloomK.value = bloomTex ? p.bloom : 0;
  c.uExposure.value = p.exposicao; c.uTonemap.value = ['agx', 'neutral', 'nenhum'].indexOf(p.tonemap);
  c.uGrade.value.set(p.grade, p.saturacao, p.contraste, 0); c.uTintLow.value.set(p.corSombra); c.uTintHigh.value.set(p.corLuz);
  if (!q.merge) {
    const ldr = colorRT(S, 'ldr', w, h, { hdr: false });
    run(renderer, S, pass(S, 'composite', COMPOSITE_FRAG, c), ldr);
    S.post.tLDR.value = ldr.texture;
  }
  renderer.setRenderTarget(null);
}

function leave({ renderer, U }) {
  const S = states.get(renderer);
  if (!S) return;
  // The screen-sized targets and the passes go; the shadow maps stay (a material may still sample one, and they are small).
  for (const k of ['uRefl']) if (U[k]) U[k].value = null;
  for (const rt of Object.values(S.rts)) rt.dispose();
  for (const ps of Object.values(S.passes)) ps.mat.dispose();
  S.rts = {}; S.passes = {}; S.post.tLDR.value = null;
}

// ---- the look -------------------------------------------------------------------------------------------------------

export const MODERNO = defineLook({
  id: 'moderno',
  label: 'Luz moderna',
  desc: 'Luz de jogo de agora sobre arte pintada: imagem lisa em resolução alta, sombra da lanterna e do luar, bruma baixa por altura, o feixe da lanterna visível no ar (e os raios do luar), luz do céu e do chão, copas iluminadas como massa, cor em luz linear com tone mapping AgX, grade fria nas sombras e quente nas luzes, brilho em volta das luzes quentes e água como espelho escuro. Qualidade alta (computador) ou celular.',
  params: {
    qualidade: { type: 'enum', label: 'Qualidade (alta: computador; celular: alvos menores, sem sombra do luar nem reflexo de verdade)', options: ['alta', 'celular'], default: 'alta' },
    pixels: { type: 'number', label: 'Largura interna máxima (px)', min: 640, max: 2560, step: 40, default: 1920 },
    pixelsPortrait: { type: 'number', label: 'Largura interna máxima em retrato (px)', min: 360, max: 1440, step: 30, default: 1080 },
    escala: { type: 'number', label: 'Escala da resolução (fração da tela)', min: 0.5, max: 1, step: 0.05, default: 1 },
    multiamostra: { type: 'bool', label: 'Multiamostragem 4x nas bordas e nas folhas (só na alta; cara, desligada por padrão)', default: false },
    suavizar: { type: 'number', label: 'Suavização das bordas (FXAA)', min: 0, max: 1, step: 0.05, default: 1 },
    pointLights: { type: 'enum', label: 'Luzes pontuais', options: [4, 8], default: 8 },
    flashlight: { type: 'bool', label: 'Lanterna', default: true },
    vertexColors: { type: 'bool', label: 'Cor por vértice', default: false },
    textureFilter: { type: 'enum', label: 'Filtro da textura', options: ['nearest', 'linear'], default: 'linear' },
    exposicao: { type: 'number', label: 'Exposição', min: 0.25, max: 6, step: 0.05, default: 1.25 },
    lanterna: { type: 'number', label: 'Força da lanterna', min: 0, max: 8, step: 0.1, default: 3 },
    lamparinas: { type: 'number', label: 'Força das luzes pontuais (lamparina, janela, fogo)', min: 0, max: 12, step: 0.1, default: 4 },
    brilhoLuzes: { type: 'number', label: 'Brilho do que acende (vidro da lâmpada, janela, brasa)', min: 1, max: 24, step: 0.5, default: 8 },
    sombraLanterna: { type: 'bool', label: 'Sombra da lanterna', default: true },
    sombraLua: { type: 'bool', label: 'Sombra do luar (só na alta)', default: true },
    sombraMaciez: { type: 'number', label: 'Maciez da sombra (texels)', min: 0.5, max: 4, step: 0.25, default: 1.5 },
    sombraPiso: { type: 'number', label: 'Luz que fica na sombra do luar (céu entrando pela copa)', min: 0, max: 1, step: 0.05, default: 0.5 },
    hemisferica: { type: 'number', label: 'Luz hemisférica (céu em cima, chão embaixo)', min: 0, max: 1, step: 0.05, default: 1 },
    corChao: { type: 'color', label: 'Cor da luz que volta do chão', default: '#1c1a12' },
    copas: { type: 'number', label: 'Normais agregadas nas copas (massa de folhas)', min: 0, max: 1, step: 0.05, default: 0.85 },
    translucidez: { type: 'number', label: 'Luz atravessando as folhas', min: 0, max: 1, step: 0.05, default: 0.35 },
    nevoaAltura: { type: 'number', label: 'Bruma baixa (densidade no chão, por metro)', min: 0, max: 0.4, step: 0.005, default: 0.03 },
    nevoaTopo: { type: 'number', label: 'Altura da bruma (m)', min: 0.3, max: 8, step: 0.1, default: 1.2 },
    corBruma: { type: 'color', label: 'Cor da bruma baixa', default: '#2c4a44' },
    feixe: { type: 'number', label: 'Feixe da lanterna no ar', min: 0, max: 4, step: 0.05, default: 1 },
    feixeAlcance: { type: 'number', label: 'Alcance do feixe e dos raios (m)', min: 6, max: 60, step: 1, default: 28 },
    feixeAbertura: { type: 'number', label: 'Abertura do feixe no ar além do cone da luz (graus)', min: 0, max: 30, step: 1, default: 9 },
    corFeixe: { type: 'color', label: 'Cor do feixe no ar', default: '#d4ece6' },
    raiosLua: { type: 'number', label: 'Raios do luar na névoa (só na alta)', min: 0, max: 3, step: 0.05, default: 0.35 },
    espelho: { type: 'number', label: 'Água como espelho escuro', min: 0, max: 1, step: 0.05, default: 1 },
    ondas: { type: 'number', label: 'Ondulação da água', min: 0, max: 1, step: 0.05, default: 0.35 },
    espelhoTeto: { type: 'number', label: 'Teto do reflexo (luz linear, antes do tone mapping)', min: 0.2, max: 4, step: 0.05, default: 1 },
    umido: { type: 'number', label: 'Brilho molhado onde a lanterna bate', min: 0, max: 1, step: 0.05, default: 0.25 },
    ceu: { type: 'number', label: 'Céu em degradê e halo da lua', min: 0, max: 1, step: 0.05, default: 1 },
    lua: { type: 'number', label: 'Tamanho do disco da lua (graus; 0 = sem disco)', min: 0, max: 3, step: 0.1, default: 1.2 },
    tonemap: { type: 'enum', label: 'Tone mapping', options: ['agx', 'neutral', 'nenhum'], default: 'agx' },
    grade: { type: 'number', label: 'Grade de cor (0 = sem)', min: 0, max: 1, step: 0.05, default: 1 },
    corSombra: { type: 'color', label: 'Cor puxada nas sombras', default: '#3a7a5e' },
    corLuz: { type: 'color', label: 'Cor puxada nas luzes', default: '#e0a060' },
    saturacao: { type: 'number', label: 'Saturação', min: 0.4, max: 1.8, step: 0.05, default: 1.05 },
    contraste: { type: 'number', label: 'Contraste', min: 0.7, max: 1.6, step: 0.05, default: 1.2 },
    bloom: { type: 'number', label: 'Brilho em volta das luzes (0 = desligado)', min: 0, max: 2, step: 0.05, default: 0.8 },
    bloomLimiar: { type: 'number', label: 'A partir de que brilho (luz linear, antes da exposição)', min: 0.1, max: 6, step: 0.05, default: 0.9 },
    vinheta: { type: 'number', label: 'Vinheta', min: 0, max: 1, step: 0.05, default: 0.3 },
  },
  uniforms(THREE, p) {
    const U = PS1.uniforms(THREE, p);
    Object.assign(U, {
      uPass: { value: 0 }, uClipY: { value: 0 },
      uK: { value: new THREE.Vector4() }, uK2: { value: new THREE.Vector4() }, uK3: { value: new THREE.Vector4() },
      uWater: { value: new THREE.Vector4() }, uSkyK: { value: new THREE.Vector4() }, uCrownK: { value: 0.85 },
      uGround: { value: new THREE.Color() }, uMistColor: { value: new THREE.Color() },
      uSpotShadow: { value: null }, uSpotMat: { value: new THREE.Matrix4() }, uSpotTx: { value: new THREE.Vector2(0.001, 0.001) },
      uMoonShadow: { value: null }, uMoonMat: { value: new THREE.Matrix4() }, uMoonTx: { value: new THREE.Vector2(0.01, 0.001) },
      uRefl: { value: null }, uReflMat: { value: new THREE.Matrix4() },
    });
    applyParams(U, p, THREE);
    return U;
  },
  fill(m, spec, U, p, THREE) {
    const old = m.uniforms;
    const { color, map, opts, shader } = spec;
    const was = old ?? {};
    const keep = (k, make) => (Object.hasOwn(was, k) && was[k] ? was[k] : { value: make() });
    const mine = {
      map: keep('map', () => map ?? null), uHasMap: keep('uHasMap', () => (map ? 1 : 0)), uRepeat: keep('uRepeat', () => opts.repeat ?? 1),
      uEmissive: keep('uEmissive', () => opts.emissive ?? 0), uFogged: keep('uFogged', () => opts.fogged ?? 1),
      uColor: keep('uColor', () => new THREE.Color(color)), uAlpha: keep('uAlpha', () => opts.opacity ?? 1),
    };
    if (opts.crown) {
      const c = opts.crown.center ?? [0, 0, 0];
      mine.uCrown = { value: new THREE.Vector4(c[0], c[1], c[2], opts.crown.from ?? -1e3) };
    }
    if (shader) for (const [k, d] of Object.entries(shader.def.params ?? {})) {
      if (d.type === 'text') continue;
      const v = shader.params[k];
      mine[`s_${k}`] = keep(`s_${k}`, () => (d.type === 'color' ? new THREE.Color(v) : d.type === 'bool' ? (v ? 1 : 0) : d.type === 'enum' ? d.options.indexOf(v) : v));
    }
    if (opts.bump) { mine.bumpMap = keep('bumpMap', () => opts.bump); mine.uBumpScale = keep('uBumpScale', () => opts.bumpScale ?? 0.02); }
    if (opts.normalMap) { mine.normalMapTex = keep('normalMapTex', () => opts.normalMap); mine.uNormalScale = keep('uNormalScale', () => opts.normalScale ?? 1); }
    applyParams(U, p, THREE);
    const src = modernoSource(p, { ...spec, opts: { ...opts, side: opts.side ?? m.side } });
    m.uniforms = { ...U, ...mine };
    m.vertexShader = src.vert;
    m.fragmentShader = src.frag;
    m.vertexColors = Boolean(opts.vertexColors);
    m.alphaToCoverage = src.a2c;
    // a texture with its own mipmap chain (made per cell of an atlas) keeps it; the others get smooth mipmaps
    const smooth = p.textureFilter === 'linear';
    for (const t of [map, opts.bump, opts.normalMap]) {
      if (!t?.isTexture || (t.mipmaps?.length && !t.generateMipmaps)) continue;
      const minF = smooth ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter, magF = smooth ? THREE.LinearFilter : THREE.NearestFilter;
      if (t.magFilter !== magF || t.minFilter !== minF || t.generateMipmaps !== smooth) { t.magFilter = magF; t.minFilter = minF; t.generateMipmaps = smooth; t.anisotropy = smooth ? 4 : 1; t.needsUpdate = true; }
    }
    m.needsUpdate = true;
    // Three reads the uniforms object the material first got a program with: keep it.
    if (!old || old === m.uniforms) return;
    const fresh = m.uniforms;
    for (const k of Object.keys(old)) delete old[k];
    Object.assign(old, fresh);
    m.uniforms = old;
  },
  size(cssW, cssH, p) {
    const q = Q(p), portrait = cssH > cssW;
    const cap = Math.min(portrait ? p.pixelsPortrait : p.pixels, portrait ? q.capPortrait : q.cap);
    const dpr = Math.max(1, globalThis.devicePixelRatio || 1);
    const w = Math.max(240, Math.min(cap, Math.round(cssW * dpr * p.escala)));
    return { w, h: Math.max(135, Math.round(w * cssH / cssW)) };
  },
  smooth: true,
  postDepth: true,
  target: (p) => ({ hdr: true, linear: true, samples: Q(p).samples && p.multiamostra ? Q(p).samples : 0 }),
  pre,
  mid,
  leave,
  // the composite's uniforms too (the phone's last pass reads them); tFrame and tDepth are the engine's own
  postUniforms: ({ renderer, THREE }) => {
    const S = stateOf(renderer, THREE);
    const { tFrame, tDepth, ...rest } = S.comp;
    return { tLDR: S.post.tLDR, ...rest };
  },
  // The last pass: FXAA, the vignette and a fixed dither; on the phone also the composite (see POST_PHONE).
  post: (p) => (Q(p).merge ? POST_PHONE : POST_HIGH),
});

/**
 * The render targets the look holds for a render, with their memory (bytes as the GPU stores them: RGBA16F 8 per pixel,
 * RGBA8 4, depth 24 bits as 4, R8 1; a multisampled target counts its samples and its resolved copy). `size` and `p` are
 * the render's (r.size, r.lookParams): the scene's own target is made by the engine, from the look's `target`.
 */
export function modernoTargets(renderer, size, p) {
  const q = Q(p), out = [];
  const samples = q.samples && p.multiamostra ? q.samples : 0;
  out.push({ name: 'cena (HDR, profundidade)', w: size.w, h: size.h, format: `RGBA16F + D24${samples ? ` ×${samples} MSAA` : ''}`, bytes: size.w * size.h * 12 * (samples ? samples + 1 : 1) });
  const S = states.get(renderer);
  if (!S) return out;
  for (const [k, rt] of S.shadowRTs) out.push({ name: k.startsWith('spot') ? 'sombra da lanterna' : 'sombra do luar', w: rt.width, h: rt.height, format: 'D24 + R8', bytes: rt.width * rt.height * 5 });
  const names = { refl: 'reflexo da água', beam: 'feixe e raios', ldr: 'composição (LDR)' };
  for (const [k, rt] of Object.entries(S.rts)) {
    const [hdr, depth] = rt.kind.split(':').map((x) => x === 'true');
    out.push({ name: names[k] ?? `brilho ${k}`, w: rt.width, h: rt.height, format: `${hdr ? 'RGBA16F' : 'RGBA8'}${depth ? ' + D24' : ''}`, bytes: rt.width * rt.height * ((hdr ? 8 : 4) + (depth ? 4 : 0)) });
  }
  return out;
}

/** The look's resources for a render (its targets, passes and shadow maps), made on first use: for inspection and tests. */
export const modernoState = (renderer, THREE) => stateOf(renderer, THREE);
