// The engine's library of looks and shaders. A game imports this file to have them (in its editor too):
// `import '../vendor/engine/library.js';`. Each one is a function of the game's clock (the film mode films what
// the game shows), light on a phone, and makes no flash (no change of the whole picture's brightness from one
// frame to the next). A game's own looks and shaders live in its src/looks/, registered the same way.
import { derivedLook, defineShader, defineLook, PS1, ps1Source } from './looks.js';

/** A hash and a value noise, shared by the shaders below (each shader is its own GLSL program). */
const NOISE = `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}`;

// ---- looks ---------------------------------------------------------------------------------------

export const N64 = derivedLook({
  id: 'n64',
  label: 'N64',
  desc: 'Mais suave que o PS1: vértices firmes, textura sem entortar e filtrada, muitas cores e pouco pontilhado.',
  defaults: { jitter: false, affine: false, textureFilter: 'linear', colorLevels: 63, dither: 0.25 },
});

export const VHS = derivedLook({
  id: 'vhs',
  label: 'Fita VHS',
  desc: 'O PS1 gravado numa fita: cor que vaza para o lado, linhas de varredura, chiado e a imagem que treme de leve na horizontal. Tudo anda com o relógio do jogo.',
  defaults: { jitter: false, affine: false, colorLevels: 63, dither: 0.5 },
  extra: {
    bleed: { type: 'number', label: 'Cor que vaza (px)', min: 0, max: 4, step: 0.25, default: 1.5 },
    saturation: { type: 'number', label: 'Saturação', min: 0, max: 1.5, step: 0.05, default: 0.75 },
    scanlines: { type: 'number', label: 'Linhas de varredura', min: 0, max: 1, step: 0.05, default: 0.35 },
    noise: { type: 'number', label: 'Chiado', min: 0, max: 0.3, step: 0.01, default: 0.06 },
    wobble: { type: 'number', label: 'Tremida horizontal (px)', min: 0, max: 3, step: 0.25, default: 0.75 },
  },
  // No brightness that jumps between frames: the noise is small and averages out, the scanlines stay put.
  post: () => `
float hq(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 post(vec2 uv) {
  float frame = floor(uTime * 30.0);
  float row = floor(uv.y * uRes.y);
  float wob = (hq(vec2(row * 0.37, frame)) - 0.5) * p_wobble / uRes.x;
  vec2 u = uv + vec2(wob, 0.0);
  float px = p_bleed / uRes.x;
  vec3 c = vec3(texture2D(tFrame, u + vec2(px, 0.0)).r, texture2D(tFrame, u).g, texture2D(tFrame, u - vec2(px, 0.0)).b);
  float g = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(g), c, p_saturation);
  c *= 1.0 - p_scanlines * 0.5 * (1.0 - mod(row, 2.0));
  c += (hq(uv * uRes + frame * 1.37) - 0.5) * p_noise;
  return c;
}`,
});

// ---- thermal view ---------------------------------------------------------------------------------
//
// "calor": how a sensor that sees heat draws the world (a robot's camera). The cold world is a dark bluish grey,
// nearly only outline; what is warm comes out in faded ochre, and what is hottest reaches a warm white.
//
// WHERE A THING'S HEAT COMES FROM. Heat is a number from 0 (cold, the default) to 1 (the hottest). The look reads it
// per thing, nearest first:
//   1. `object.userData.heat` on the mesh, or on a group above it (a group's heat covers all its children until a
//      child says its own): `jonas.userData.heat = 0.55; head.userData.heat = 1; hands.userData.heat = 0.9;`
//   2. `material.userData.heat`, set at run time on the material of `r.mat`/`r.glow`/`r.shaded`;
//   3. the `heat` option the material was made with: `r.mat('#556', { heat: 0.35 })`.
// Nothing marked is cold. A game animates heat by writing the number each frame from its own clock (a breath: a small
// translucent puff mesh whose `userData.heat` and `material.opacity` follow the breath cycle). The look keeps no clock
// of its own for heat, so the film mode films what the game shows. A transparent mesh blends its heat into what is
// behind it. Heat fades with distance (the fog), and the outline of the cold world too.
// A mesh already drawn by another look is picked up as soon as this look is on: nothing is registered by hand.
//
// HOW IT IS DRAWN. The scene pass writes, instead of colour: R = heat (0.12 + 0.88 * heat, so a dark fog colour in the
// red channel, under 0.12, never reads as heat), G = the lit brightness, B = the fog share. The pass over the picture
// then draws outline from the depth and the brightness steps, paints the colours, and adds the sensor's noise.
// It reads the picture 7 times and the depth 3 times, in one pass.

const HEAT_ID = 'calor';
const heatOf = (o) => {
  for (let n = o; n; n = n.parent) { const h = n.userData?.heat; if (typeof h === 'number' && Number.isFinite(h)) return h; }
  return undefined;
};
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** The PS1 fragment shader turned into the heat pass's writer: the output is the encoded heat, not a colour. */
function heatFragment(p, shader) {
  const src = ps1Source(p, shader);
  const tail = 'gl_FragColor = vec4(c, uAlpha);';
  if (!src.frag.includes(tail)) throw new Error('look calor: the PS1 fragment shader changed, the heat output has to follow');
  const frag = `uniform float uHeat;\n` + src.frag.replace(tail, `float hh = clamp(uHeat, 0.0, 1.0) * (1.0 - 0.6 * vFog * uFogged);
  float enc = hh > 0.0 ? 0.12 + 0.88 * hh : 0.0;
  gl_FragColor = vec4(enc, dot(c, vec3(0.299, 0.587, 0.114)), vFog * uFogged, uAlpha);`);
  // The PS1 vertex shader does not skin or morph (the skeleton's pose would not show). Three's own chunks do it, the same
  // way as its normal path: they are active only for a SkinnedMesh or a mesh with morph targets, and cost nothing otherwise.
  const a = 'vec4 world = model * vec4(position, 1.0);\n  vec3 n = normalize(mat3(model) * normal);';
  if (!src.vert.includes(a)) throw new Error('look calor: the PS1 vertex shader changed, the skinning has to follow');
  const vert = '#include <common>\n#include <skinning_pars_vertex>\n#include <morphtarget_pars_vertex>\n' + src.vert.replace(a, `vec3 objectNormal = vec3(normal);
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  vec3 transformed = vec3(position);
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  vec4 world = model * vec4(transformed, 1.0);
  vec3 n = normalize(mat3(model) * objectNormal);`);
  return { vert, frag };
}

defineLook({
  id: HEAT_ID,
  label: 'Visão de calor',
  desc: 'A visão de um sensor de calor: o mundo frio em azul-acinzentado escuro, quase só contorno; o que tem calor (userData.heat de 0 a 1) em ocre desbotado, chegando ao branco quente no mais quente. Ruído de sensor que anda com o relógio do jogo.',
  params: {
    ...Object.fromEntries(Object.entries(PS1.params).map(([k, d]) => [k, { ...d, ...(k === 'colorLevels' ? { default: 255 } : k === 'dither' ? { default: 0 } : {}) }])),
    corFrio: { type: 'color', label: 'Cor do frio', default: '#131a22' },
    corContorno: { type: 'color', label: 'Cor do contorno do frio', default: '#5f7384' },
    corMorno: { type: 'color', label: 'Cor do calor (ocre)', default: '#a9824a' },
    corQuente: { type: 'color', label: 'Cor do mais quente', default: '#f3e9d3' },
    contorno: { type: 'number', label: 'Força do contorno do frio', min: 0, max: 1, step: 0.05, default: 0.85 },
    espessura: { type: 'number', label: 'Espessura do contorno (px)', min: 0.5, max: 3, step: 0.5, default: 1 },
    relevo: { type: 'number', label: 'Relevo do frio (luz da cena)', min: 0, max: 1, step: 0.05, default: 0.3 },
    ruido: { type: 'number', label: 'Ruído do sensor', min: 0, max: 0.3, step: 0.01, default: 0.05 },
    brilho: { type: 'number', label: 'Brilho do mais quente', min: 0, max: 2, step: 0.05, default: 1 },
    alcance: { type: 'number', label: 'Alcance do brilho (px)', min: 1, max: 6, step: 0.5, default: 3 },
  },
  uniforms: PS1.uniforms,
  size: PS1.size,
  postDepth: true,
  fill(m, spec, U, p, THREE) {
    const was = m.uniforms ?? {};
    PS1.fill(m, spec, U, p, THREE);
    const src = heatFragment(p, spec.shader?.def ?? null);
    m.vertexShader = src.vert;
    m.fragmentShader = src.frag;
    // The heat of the material itself: kept across a refill, like the PS1 keeps a colour a cutscene changed.
    m.uniforms.uHeat = was.uHeat ?? { value: clamp01(spec.opts?.heat ?? 0) };
    m.needsUpdate = true;
  },
  // Before each frame: every mesh gets a hook that puts its heat (or its material's) in the material right before
  // it is drawn. Meshes share materials, so the hook asks for the upload each time the number changes.
  pre({ scene }) {
    scene.traverse((o) => {
      if (!o.isMesh || o.onBeforeRender?.heatHook) return;
      const prev = o.onBeforeRender;
      const hook = function (renderer, sc, camera, geometry, material, group) {
        const u = material?.uniforms?.uHeat;
        if (u) {
          const h = clamp01(heatOf(this) ?? material.userData.heat ?? material.userData.engineSpec?.opts?.heat ?? 0);
          if (u.value !== h) { u.value = h; material.uniformsNeedUpdate = true; }
        }
        prev.call(this, renderer, sc, camera, geometry, material, group);
      };
      hook.heatHook = true;
      o.onBeforeRender = hook;
    });
  },
  post: () => `
float hq(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float linZ(float d) { return uNear * uFar / (uFar - d * (uFar - uNear)); }
float heatOf(float r) { return clamp((r - 0.12) / 0.88, 0.0, 1.0); }
vec3 post(vec2 uv) {
  vec2 px = 1.0 / uRes;
  vec3 c0 = texture2D(tFrame, uv).rgb;
  float d0 = texture2D(tDepth, uv).r;
  bool sky = d0 > 0.999999;
  vec2 e = px * p_espessura;
  vec3 cr = texture2D(tFrame, uv + vec2(e.x, 0.0)).rgb;
  vec3 cd = texture2D(tFrame, uv - vec2(0.0, e.y)).rgb;
  float z0 = linZ(d0);
  float dz = max(abs(z0 - linZ(texture2D(tDepth, uv + vec2(e.x, 0.0)).r)), abs(z0 - linZ(texture2D(tDepth, uv - vec2(0.0, e.y)).r))) / z0;
  float dl = abs(c0.g - cr.g) + abs(c0.g - cd.g);
  float edge = max(smoothstep(0.08, 0.3, dz), 0.7 * smoothstep(0.05, 0.25, dl));
  float fog = sky ? 1.0 : clamp(c0.b, 0.0, 1.0);
  edge *= 1.0 - 0.65 * fog;

  float shade = clamp(c0.g * 1.6, 0.0, 1.0);
  vec3 cold = p_corFrio + (p_corContorno - p_corFrio) * shade * p_relevo * 0.6;
  cold = mix(cold, p_corContorno, edge * p_contorno);
  if (sky) cold = p_corFrio * 0.8;

  float h = sky ? 0.0 : heatOf(c0.r);
  float r = p_alcance * px.x;
  vec2 rv = vec2(r, r * uRes.x / uRes.y);
  float around = (heatOf(texture2D(tFrame, uv + vec2(rv.x, 0.0)).r) + heatOf(texture2D(tFrame, uv - vec2(rv.x, 0.0)).r)
                + heatOf(texture2D(tFrame, uv + vec2(0.0, rv.y)).r) + heatOf(texture2D(tFrame, uv - vec2(0.0, rv.y)).r)) * 0.25;
  vec3 col = mix(cold, p_corMorno * (0.75 + 0.35 * shade), smoothstep(0.0, 0.6, h));
  col = mix(col, p_corQuente, smoothstep(0.55, 1.0, h) * min(p_brilho, 1.0));
  col += p_corMorno * around * (1.0 - h) * p_brilho * 0.6;
  col += p_corQuente * max(p_brilho - 1.0, 0.0) * 0.25 * smoothstep(0.8, 1.0, h);

  // Sensor noise from a hash of the pixel and the game's frame: it has no mean, so the picture does not flash.
  float frame = floor(uTime * 30.0);
  float n = hq(floor(uv * uRes) + vec2(frame * 1.7, frame * 2.3)) - 0.5;
  float rown = hq(vec2(floor(uv.y * uRes.y), frame)) - 0.5;
  col += (n + 0.35 * rown) * p_ruido;
  return col;
}`,
});

// ---- shaders -------------------------------------------------------------------------------------

defineShader({
  id: 'agua',
  label: 'Água',
  desc: 'Uma superfície de água: ondas que andam e um brilho que acompanha as cristas, na cor da água.',
  params: {
    cor: { type: 'color', label: 'Cor da água', default: '#2f6f8f' },
    brilho: { type: 'color', label: 'Cor do brilho', default: '#cfe8ff' },
    escala: { type: 'number', label: 'Tamanho das ondas', min: 0.2, max: 8, step: 0.1, default: 1.5 },
    velocidade: { type: 'number', label: 'Velocidade', min: 0, max: 3, step: 0.05, default: 0.6 },
  },
  surface: `${NOISE}
vec3 surface(vec3 base, vec2 uv, vec3 world, float t) {
  vec2 p = world.xz * s_escala;
  float w = vnoise(p + vec2(t * s_velocidade, t * s_velocidade * 0.6)) * 0.6 + vnoise(p * 2.3 - vec2(t * s_velocidade * 0.8, 0.0)) * 0.4;
  float crest = smoothstep(0.62, 0.8, w);
  return mix(base * s_cor * (0.75 + 0.35 * w), s_brilho, crest * 0.6);
}`,
});

defineShader({
  id: 'vidro-sujo',
  label: 'Vidro sujo',
  desc: 'Um vidro com manchas e poeira que escurecem e tingem a superfície, parado no tempo.',
  params: {
    sujeira: { type: 'color', label: 'Cor da sujeira', default: '#5a5040' },
    quanto: { type: 'number', label: 'Quanto de sujeira', min: 0, max: 1, step: 0.05, default: 0.7 },
    escala: { type: 'number', label: 'Tamanho das manchas', min: 0.5, max: 12, step: 0.25, default: 3 },
  },
  surface: `${NOISE}
vec3 surface(vec3 base, vec2 uv, vec3 world, float t) {
  float n = vnoise(uv * s_escala * 4.0) * 0.6 + vnoise(uv * s_escala * 11.0) * 0.4;
  float d = smoothstep(0.3, 0.7, n) * s_quanto;
  // The smudges darken toward the dirt's colour; the dust between them greys the glass a little.
  return mix(base * 0.85 + s_sujeira * 0.15, s_sujeira * 0.8, d);
}`,
});

defineShader({
  id: 'metal-oxidado',
  label: 'Metal oxidado',
  desc: 'Metal com placas de ferrugem nas áreas que o ruído escolhe, no lugar do mundo (a ferrugem não anda com a peça girada).',
  params: {
    ferrugem: { type: 'color', label: 'Cor da ferrugem', default: '#8a4a22' },
    quanto: { type: 'number', label: 'Quanto de ferrugem', min: 0, max: 1, step: 0.05, default: 0.5 },
    escala: { type: 'number', label: 'Tamanho das placas', min: 0.2, max: 6, step: 0.1, default: 1.2 },
  },
  surface: `${NOISE}
vec3 surface(vec3 base, vec2 uv, vec3 world, float t) {
  vec2 p = (world.xz + world.y * 0.7) * s_escala;
  float n = vnoise(p) * 0.65 + vnoise(p * 3.1) * 0.35;
  float r = smoothstep(1.0 - s_quanto, 1.05 - s_quanto * 0.6, n);
  return mix(base, s_ferrugem * (0.7 + 0.3 * vnoise(p * 9.0)), r);
}`,
});

defineShader({
  id: 'tela-chiado',
  label: 'Tela com chiado',
  desc: 'Uma tela de TV sem sinal: chiado que muda a cada quadro do relógio, com linhas de varredura. O brilho médio fica igual de um quadro a outro (sem clarão).',
  params: {
    intensidade: { type: 'number', label: 'Intensidade do chiado', min: 0, max: 1, step: 0.05, default: 0.8 },
    linhas: { type: 'number', label: 'Linhas de varredura', min: 0, max: 1, step: 0.05, default: 0.4 },
    quadros: { type: 'number', label: 'Quadros de chiado por segundo', min: 1, max: 30, step: 1, default: 15 },
  },
  surface: `${NOISE}
vec3 surface(vec3 base, vec2 uv, vec3 world, float t) {
  float frame = floor(t * s_quadros);
  float n = h21(floor(uv * 160.0) + frame * 17.0);
  float line = 1.0 - s_linhas * 0.5 * (1.0 - mod(floor(uv.y * 120.0), 2.0));
  return mix(base, vec3(0.25 + 0.5 * n) * line, s_intensidade);
}`,
});


// ---- animation looks: `animacao` and `pintado` --------------------------------------------------------------------

// ---- Animação: the look of an animated feature or a graphic novel ------------------------------------------------
//
// Written with defineLook, not derivedLook, because nothing of the PS1's pipeline stays: the light is per pixel (soft
// bands, not per vertex), the vertex shader skins (SkinnedMesh) and morphs, the picture is near native and the ink
// outline needs the depth of every pixel.
//
// THE OUTLINE. The engine's pass over the picture (`post`) only gets the colour of the frame (`tFrame`), no depth, and
// the look's own materials write the depth of each pixel into the ALPHA channel
// of the frame: opaque ones write log2(1 + z) / log2(65) (z is the distance in metres, 8 bits: 1.6 % steps), blended ones
// (the soft shadows under people) keep the alpha that is already there (custom blend factors), so they never show up as
// an edge. The pass reads the four neighbours: a pixel that is farther than a neighbour by more than the threshold
// is the far side of a silhouette, and it is drawn in ink (the line sits outside the nearer thing, one pixel thin). The
// line fades out with the distance of the nearer thing (the fog would hide it anyway). Nothing is asked of the models or
// of the scenes: any mesh made by this render's `mat()` (built in code or loaded from a glTF) has it.
// What it does not see: a crease where two faces meet at the same distance (the corner of a box), and a thing that
// is closer to its background than the threshold (a person leaning on a wall). The `creases` param adds a second,
// colour-based line for those, off by default.
const LOG_Z = 'log2(65.0)';

const animSource = (p, spec) => {
  const N = p.pointLights, soft = p.pointFalloff === 'suave', spot = p.flashlight, vc = p.vertexColors;
  const shader = spec.shader?.def ?? null, blended = Boolean(spec.opts.transparent);
  const bump = Boolean(spec.opts.bump), nmap = Boolean(spec.opts.normalMap);
  const varyings = `varying vec2 vUv; varying vec3 vWorld; varying vec3 vNormal; varying float vFog; varying float vZ;${vc ? ' varying vec3 vCol;' : ''}`;
  const vert = `
uniform vec2 uRes;
uniform float uFogNear, uFogFar, uRepeat;
${varyings}
#include <skinning_pars_vertex>
#include <morphtarget_pars_vertex>
void main() {
${vc ? `  #ifdef USE_COLOR
    vCol = color;
  #else
    vCol = vec3(1.0);
  #endif
` : ''}  vec3 objectNormal = vec3(normal);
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
  vNormal = normalize(mat3(model) * objectNormal);
  vec4 view = viewMatrix * world;
  vZ = -view.z;
  vFog = clamp((-view.z - uFogNear) / max(uFogFar - uFogNear, 1e-3), 0.0, 1.0);
  vUv = uv * uRepeat;
  gl_Position = projectionMatrix * view;
}`;
  const sUniforms = shader ? Object.entries(shader.params ?? {}).map(([k, d]) => ({ number: 'float', bool: 'float', color: 'vec3', enum: 'float' }[d.type] ? `uniform ${{ number: 'float', bool: 'float', color: 'vec3', enum: 'float' }[d.type]} s_${k};` : '')).filter(Boolean).join(' ') : '';
  const pointLoop = soft
    ? `  for (int i = 0; i < ${N}; i++) {
    vec3 toP = uPointPos[i] - vWorld; float d = length(toP);
    float a = clamp(1.0 - d / max(uPointRange[i], 1e-3), 0.0, 1.0);
    float k = a * (0.4 + 0.6 * a) * clamp(dot(N, toP / max(d, 1e-3)) * 0.75 + 0.25, 0.0, 1.0);
    l += uPointColor[i] * band(clamp(k * 1.25, 0.0, 1.0));
  }`
    : `  for (int i = 0; i < ${N}; i++) {
    vec3 toP = uPointPos[i] - vWorld; float d = length(toP);
    float k = max(dot(N, toP / max(d, 1e-3)), 0.0) * clamp(1.0 - d / max(uPointRange[i], 1e-3), 0.0, 1.0);
    l += uPointColor[i] * band(clamp(k * 1.25, 0.0, 1.0));
  }`;
  const frag = `
uniform sampler2D map; uniform float uHasMap, uEmissive, uFogged, uAlpha;
uniform vec3 uColor, uFogColor, uLightDir, uLightColor, uAmbient, uShadowTint;
${bump ? 'uniform sampler2D bumpMap; uniform float uBumpScale;\n' : ''}${nmap ? 'uniform sampler2D normalMapTex; uniform float uNormalScale;\n' : ''}
uniform vec4 uBand, uTone;
uniform vec3 uPointPos[${N}]; uniform vec3 uPointColor[${N}]; uniform float uPointRange[${N}];
${spot ? 'uniform vec3 uSpotPos, uSpotDir, uSpotColor; uniform float uSpotCos, uSpotRange, uSpotOn;\n' : ''}${shader ? `uniform float uTime; ${sUniforms}\n${shader.surface}\n` : ''}${varyings}
${bump ? `// Relief from a height map by screen derivatives (no tangents): works on skinned and morphed meshes too.
vec3 bumpN(vec3 N, vec3 pos, float h, float scale) {
  vec3 dpx = dFdx(pos), dpy = dFdy(pos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * N - scale * grad);
}
` : ''}${nmap ? `// A tangent-space normal map, the frame rebuilt from the derivatives of the position and the uv.
vec3 mapN(vec3 N, vec3 pos, vec2 uv, vec3 m) {
  vec3 dp1 = dFdx(pos), dp2 = dFdy(pos); vec2 d1 = dFdx(uv), d2 = dFdy(uv);
  vec3 p2 = cross(dp2, N), p1 = cross(N, dp1);
  vec3 T = p2 * d1.x + p1 * d2.x, B = p2 * d1.y + p1 * d2.y;
  float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
  return normalize(mat3(T * inv, B * inv, N) * m);
}
` : ''}// Soft steps: 2 or 3 tones with a wide, smooth edge, mixed with the plain gradient by uBand.z.
float band(float x) {
  float s = uBand.y;
  float r = uBand.x > 2.5 ? 0.5 * (smoothstep(0.30 - s, 0.30 + s, x) + smoothstep(0.64 - s, 0.64 + s, x)) : smoothstep(0.45 - s, 0.45 + s, x);
  return mix(x, r, uBand.z);
}
void main() {
  vec2 uv = vUv;
  vec4 tex = uHasMap > 0.5 ? texture2D(map, uv) : vec4(1.0);
  if (tex.a < 0.5) discard;
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
${bump ? '  N = bumpN(N, vWorld, texture2D(bumpMap, uv).r * uBumpScale * uTone.w, 1.0);\n' : ''}${nmap ? '  { vec3 m = texture2D(normalMapTex, uv).rgb * 2.0 - 1.0; m.xy *= uNormalScale * uTone.w; N = mapN(N, vWorld, uv, normalize(m)); }\n' : ''}  vec3 V = normalize(cameraPosition - vWorld);
  vec3 l = uAmbient + uLightColor * band(clamp(dot(N, normalize(-uLightDir)) * 0.8 + 0.2, 0.0, 1.0));
${pointLoop}
${spot ? `  if (uSpotOn > 0.5) {
    vec3 L = uSpotPos - vWorld; float d = length(L); L /= max(d, 1e-3);
    float cd = dot(-L, uSpotDir);
    float cone = pow(smoothstep(uSpotCos, 1.0, cd), 0.65);
    float att = clamp(1.0 - d / uSpotRange, 0.0, 1.0);
    float ndl = clamp(dot(N, L) * 0.6 + 0.4, 0.0, 1.0);
    l += uSpotColor * cone * (0.25 + 0.75 * att) * sqrt(att) * 1.6 * ndl;
  }
` : ''}  // The rim: a cool edge light on the curved and upright things (not on floors seen at a grazing angle).
  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0) * (1.0 - smoothstep(0.6, 0.95, N.y));
  l += (uAmbient * 1.4 + uLightColor * 0.15) * rim * uBand.w;
  // The shadows lean to a cool tint instead of just getting dark.
  float lum = max(l.r, max(l.g, l.b));
  l *= mix(vec3(1.0), uShadowTint, uTone.x * (1.0 - smoothstep(0.15, 0.75, lum)));
  vec3 base = ${shader ? 'surface(tex.rgb * uColor, uv, vWorld, uTime)' : 'tex.rgb * uColor'}${vc ? ' * vCol' : ''};
  // A soft vertical gradient: a little darker at the ground, a little lighter up high.
  base *= mix(1.0 - 0.12 * uTone.y, 1.0 + 0.07 * uTone.y, smoothstep(0.0, 3.5, vWorld.y));
  vec3 c = base * mix(l, vec3(1.0), uEmissive);
  c = mix(c, uFogColor, vFog * uFogged);
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
${blended ? '  float outA = uAlpha;' : `  float outA = clamp(log2(1.0 + vZ) / ${LOG_Z}, 0.0, 1.0);`}
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), outA);
}`;
  return { vert, frag };
};

const applyStyle = (U, p, THREE) => {
  U.uBand.value.set(p.bands, p.bandSoftness, p.banding, p.rim);
  U.uTone.value.set(p.shadowTintAmount, p.gradient, 0, p.relief ?? 0.7);
  U.uShadowTint.value.set(p.shadowTint);
};

export const ANIMACAO = defineLook({
  id: 'animacao',
  label: 'Animação estilizada',
  desc: 'Como um filme de animação 3D ou uma graphic novel: luz por pixel em faixas suaves de 2 ou 3 tons, sombra que esfria em vez de só escurecer, ilhas quentes de lâmpada contra o azul da noite, contorno de tinta fino, resolução perto da nativa e um brilho leve nas luzes. Serve malha com esqueleto.',
  params: {
    pixels: { type: 'number', label: 'Largura interna máxima (px)', min: 480, max: 1920, step: 40, default: 1280 },
    pixelsPortrait: { type: 'number', label: 'Largura interna máxima em retrato (px)', min: 270, max: 1080, step: 30, default: 720 },
    pointLights: { type: 'enum', label: 'Luzes pontuais', options: [4, 8], default: 8 },
    pointFalloff: { type: 'enum', label: 'Queda da luz pontual', options: ['linear', 'suave'], default: 'suave' },
    flashlight: { type: 'bool', label: 'Lanterna (cone por pixel)', default: true },
    vertexColors: { type: 'bool', label: 'Cor por vértice', default: false },
    textureFilter: { type: 'enum', label: 'Filtro da textura', options: ['nearest', 'linear'], default: 'linear' },
    bands: { type: 'enum', label: 'Tons da luz', options: [2, 3], default: 3 },
    bandSoftness: { type: 'number', label: 'Maciez da passagem entre tons', min: 0.02, max: 0.3, step: 0.01, default: 0.12 },
    banding: { type: 'number', label: 'Faixas (0 = gradiente liso, 1 = só faixas)', min: 0, max: 1, step: 0.05, default: 0.8 },
    rim: { type: 'number', label: 'Luz de contorno fria', min: 0, max: 1, step: 0.05, default: 0.2 },
    shadowTint: { type: 'color', label: 'Cor da sombra', default: '#8fa0ff' },
    shadowTintAmount: { type: 'number', label: 'Quanto a sombra esfria', min: 0, max: 1, step: 0.05, default: 0.7 },
    gradient: { type: 'number', label: 'Gradiente de cor (chão escuro, alto claro)', min: 0, max: 1, step: 0.05, default: 0.6 },
    relief: { type: 'number', label: 'Força do relevo (mapa de altura e de normal; 0 = sem)', min: 0, max: 2, step: 0.05, default: 0.7 },
    saturation: { type: 'number', label: 'Saturação', min: 0.6, max: 1.6, step: 0.05, default: 1.18 },
    contrast: { type: 'number', label: 'Contraste', min: 0.8, max: 1.5, step: 0.05, default: 1.05 },
    lineStrength: { type: 'number', label: 'Contorno (0 = sem contorno)', min: 0, max: 1, step: 0.05, default: 0.9 },
    lineColor: { type: 'color', label: 'Cor da tinta', default: '#0d1020' },
    lineWidth: { type: 'enum', label: 'Espessura do contorno (px)', options: [1, 2], default: 1 },
    lineThreshold: { type: 'number', label: 'Sensibilidade do contorno (menor = mais linhas)', min: 0.005, max: 0.06, step: 0.005, default: 0.02 },
    lineFade: { type: 'number', label: 'Distância em que o contorno some (m)', min: 10, max: 64, step: 2, default: 44 },
    creases: { type: 'number', label: 'Linha nas quinas e dobras (pela cor)', min: 0, max: 1, step: 0.05, default: 0 },
    smoothing: { type: 'number', label: 'Suavizar serrilhado', min: 0, max: 1, step: 0.05, default: 0.7 },
    bloom: { type: 'number', label: 'Brilho nas luzes (0 = desligado)', min: 0, max: 1, step: 0.05, default: 0.4 },
    bloomThreshold: { type: 'number', label: 'A partir de que brilho', min: 0.4, max: 0.95, step: 0.05, default: 0.8 },
    bloomRadius: { type: 'number', label: 'Alcance do brilho (px)', min: 1, max: 5, step: 0.5, default: 3.5 },
  },
  uniforms(THREE, p) {
    const U = PS1.uniforms(THREE, p);
    U.uBand = { value: new THREE.Vector4() };
    U.uTone = { value: new THREE.Vector4() };
    U.uShadowTint = { value: new THREE.Color() };
    applyStyle(U, p, THREE);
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
    if (shader) for (const [k, d] of Object.entries(shader.def.params ?? {})) {
      if (d.type === 'text') continue;
      const v = shader.params[k];
      mine[`s_${k}`] = keep(`s_${k}`, () => (d.type === 'color' ? new THREE.Color(v) : d.type === 'bool' ? (v ? 1 : 0) : d.type === 'enum' ? d.options.indexOf(v) : v));
    }
    // Relief (optional, per material): a height map (`bump`, `bumpScale` = the height of white in metres, 0.02 by default)
    // and/or a tangent-space normal map (`normalMap`, `normalScale`). Without them the shader has none of this code.
    if (opts.bump) { mine.bumpMap = keep('bumpMap', () => opts.bump); mine.uBumpScale = keep('uBumpScale', () => opts.bumpScale ?? 0.02); }
    if (opts.normalMap) { mine.normalMapTex = keep('normalMapTex', () => opts.normalMap); mine.uNormalScale = keep('uNormalScale', () => opts.normalScale ?? 1); }
    applyStyle(U, p, THREE);
    const src = animSource(p, spec);
    m.uniforms = { ...U, ...mine };
    m.vertexShader = src.vert;
    m.fragmentShader = src.frag;
    m.vertexColors = Boolean(opts.vertexColors);
    // A blended material (a soft shadow, glass) must not touch the alpha channel, which carries the depth for the outline.
    if (opts.transparent) {
      m.blending = THREE.CustomBlending;
      m.blendEquation = m.blendEquationAlpha = THREE.AddEquation;
      m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
      m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
    }
    for (const rt of [opts.bump, opts.normalMap]) {
      if (rt?.isTexture && p.textureFilter === 'linear' && (rt.magFilter !== THREE.LinearFilter || !rt.generateMipmaps)) {
        rt.magFilter = THREE.LinearFilter; rt.minFilter = THREE.LinearMipmapLinearFilter; rt.generateMipmaps = true; rt.anisotropy = 4; rt.needsUpdate = true;
      }
    }
    if (map?.isTexture) {
      const f = p.textureFilter === 'linear' ? THREE.LinearFilter : THREE.NearestFilter;
      const mip = p.textureFilter === 'linear';
      const minF = mip ? THREE.LinearMipmapLinearFilter : f;
      if (map.magFilter !== f || map.minFilter !== minF || map.generateMipmaps !== mip) {
        map.magFilter = f; map.minFilter = minF; map.generateMipmaps = mip; map.anisotropy = mip ? 4 : 1; map.needsUpdate = true;
      }
    }
    m.needsUpdate = true;
    // Three reads the uniforms object the material first got a program with: keep it (it would stay on the first one).
    if (!old || old === m.uniforms) return;
    const fresh = m.uniforms;
    for (const k of Object.keys(old)) delete old[k];
    Object.assign(old, fresh);
    m.uniforms = old;
  },
  // The window's width up to the cap: near native, the cap is what keeps a phone at a cost it can pay.
  size(cssW, cssH, p) {
    const cap = cssH > cssW && p.pixelsPortrait ? p.pixelsPortrait : p.pixels;
    const dpr = Math.max(1, globalThis.devicePixelRatio || 1);
    const w = Math.max(240, Math.min(cap, Math.round(cssW * dpr)));
    return { w, h: Math.max(135, Math.round(w * cssH / cssW)) };
  },
  // Up to 9 reads of the picture: the centre and 4 neighbours (smoothing, ink), 4 diagonal bloom taps (only with the bloom on).
  post: () => `
const float LOGZ = ${LOG_Z};
float luma3(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 brightPart(vec3 c) { float l = max(c.r, max(c.g, c.b)); return c * smoothstep(p_bloomThreshold, 1.0, l); }
vec3 post(vec2 uv) {
  vec2 px = 1.0 / uRes;
  vec4 c4 = texture2D(tFrame, uv);
  vec4 n = texture2D(tFrame, uv + vec2(0.0, px.y)), s = texture2D(tFrame, uv - vec2(0.0, px.y));
  vec4 e = texture2D(tFrame, uv + vec2(px.x, 0.0)), w = texture2D(tFrame, uv - vec2(px.x, 0.0));
  vec3 c = c4.rgb;
  // Softens the jagged edges where the colour jumps: blends with the neighbours as much as the jump is big.
  float lc = luma3(c);
  float contrast = max(max(abs(luma3(n.rgb) - lc), abs(luma3(s.rgb) - lc)), max(abs(luma3(e.rgb) - lc), abs(luma3(w.rgb) - lc)));
  c = mix(c, (n.rgb + s.rgb + e.rgb + w.rgb) * 0.25, smoothstep(0.04, 0.3, contrast) * 0.6 * p_smoothing);
  if (p_bloom > 0.0) {
    vec2 o = p_bloomRadius * px;
    vec3 b = brightPart(texture2D(tFrame, uv + vec2(o.x, o.y)).rgb) + brightPart(texture2D(tFrame, uv + vec2(-o.x, o.y)).rgb)
           + brightPart(texture2D(tFrame, uv + vec2(o.x, -o.y)).rgb) + brightPart(texture2D(tFrame, uv + vec2(-o.x, -o.y)).rgb);
    c += b * 0.25 * p_bloom;
  }
  if (p_lineStrength > 0.0) {
    vec4 n2 = n, s2 = s, e2 = e, w2 = w;
    if (p_lineWidth > 0.5) { n2 = texture2D(tFrame, uv + vec2(0.0, 2.0 * px.y)); s2 = texture2D(tFrame, uv - vec2(0.0, 2.0 * px.y)); e2 = texture2D(tFrame, uv + vec2(2.0 * px.x, 0.0)); w2 = texture2D(tFrame, uv - vec2(2.0 * px.x, 0.0)); }
    // This pixel is the far side of an edge when a neighbour is nearer by more than the threshold.
    float dd = max(max(c4.a - n2.a, c4.a - s2.a), max(c4.a - e2.a, c4.a - w2.a));
    float zNear = exp2((c4.a - max(dd, 0.0)) * LOGZ) - 1.0;
    float ink = smoothstep(p_lineThreshold, p_lineThreshold * 2.0, dd) * (1.0 - smoothstep(0.55 * p_lineFade, p_lineFade, zNear));
    if (p_creases > 0.0) {
      float jump = max(max(abs(luma3(n2.rgb) - lc), abs(luma3(s2.rgb) - lc)), max(abs(luma3(e2.rgb) - lc), abs(luma3(w2.rgb) - lc)));
      ink = max(ink, smoothstep(0.14, 0.3, jump) * p_creases * (1.0 - smoothstep(0.55 * p_lineFade, p_lineFade, exp2(c4.a * LOGZ) - 1.0)));
    }
    c = mix(c, p_lineColor, clamp(ink, 0.0, 1.0) * p_lineStrength);
  }
  c = (c - 0.4) * p_contrast + 0.4;
  float g = luma3(c);
  return mix(vec3(g), c, p_saturation);
}`,
});

/**
 * Call it before each draw (the game's render.js does). The outline keeps the depth in the alpha channel of the frame, and a
 * blended material that is not this look's (the engine's particle emitters, a plain three material) would blend its own
 * alpha into it and draw a false ring. This gives every such material blend factors that leave the alpha alone. The look's
 * own materials are left out (their `fill` did it). Nothing happens twice: a material is only touched while it still has
 * the normal blending.
 */
export function guardAlpha(scene, THREE) {
  scene.traverse((o) => {
    const m = o.material;
    if (!m) return;
    for (const x of Array.isArray(m) ? m : [m]) {
      if (!x.transparent || x.blending !== THREE.NormalBlending || x.userData?.engineSpec) continue;
      x.blending = THREE.CustomBlending;
      x.blendEquation = x.blendEquationAlpha = THREE.AddEquation;
      x.blendSrc = THREE.SrcAlphaFactor; x.blendDst = THREE.OneMinusSrcAlphaFactor;
      x.blendSrcAlpha = THREE.ZeroFactor; x.blendDstAlpha = THREE.OneFactor;
    }
  });
}


// ---- Pintado: soft light for hand-painted textures -----------------------------------------------------------------
// The material, the skinning, the resolution and the pass of `animacao`, with the settings turned to serve a painted
// texture instead of competing with it: wrapped soft light with no bands (the light and wear are painted in the
// texture), no ink outline (the param is there, off), no gradient over the colour, a cool but light shadow, little
// grading, and a light bloom that "reduzir clarões" turns off.
const dflt = (params, defaults) => Object.fromEntries(Object.entries(params).map(([k, d]) => [k, Object.hasOwn(defaults, k) ? { ...d, default: defaults[k] } : d]));
export const PINTADO = defineLook({
  id: 'pintado',
  label: 'Pintado à mão',
  desc: 'Luz macia e envolvente, sem faixas e sem contorno, para não brigar com textura pintada à mão: sombra levemente fria, lâmpadas como ilhas quentes, lanterna com borda suave, correção de cor leve, resolução alta e lisa e brilho leve desligável. Serve malha com esqueleto.',
  params: dflt(ANIMACAO.params, {
    banding: 0, rim: 0.1, shadowTintAmount: 0.45, gradient: 0, saturation: 1.05, contrast: 1, lineStrength: 0, smoothing: 0.5, bloom: 0.25,
  }),
  uniforms: ANIMACAO.uniforms,
  fill: ANIMACAO.fill,
  size: ANIMACAO.size,
  post: ANIMACAO.post,
});
