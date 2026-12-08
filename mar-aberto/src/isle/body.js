// The body every person of the sea shares: the two players, the townsfolk, the crews and (later) the pirates. A chunky
// figure built to be animated: a big round head (about a third of the height) sitting on a short pear of a torso with
// no neck, sturdy short legs on big rounded shoes, short arms ending in mittens, a face of two big eyes that blink and
// look, brows and a mouth that moves with effort. Rigid parts on a rig of bones, modelled here in code, in the world's
// look (the kit's flat colour and ink, no texture).
//
// Variety comes from numbers, never from a new mesh: the skin, the hair's shape, the height and the girth, a hat, and
// the clothes as **paint on the same body** — a region per vertex (skin, top, arm, leg, pelvis, shoe, …) and the
// person's palette and outfit (how long the sleeves, the trousers and the coat are; an apron, stripes, a belt), decided
// per pixel by the shader, so a long coat and shorts are the same legs painted differently.
//
//   BONES, BONE           the rig: names, parents, rest offsets (front is -z, up +y, the feet at the origin)
//   bodyParts(T, opts)    the parts [{ bone, geo, ink }] in their bones' frames (opts.lod 'near' | 'far', which hair,
//                         hat and props)
//   lookOf(o) → paint     a person's palette and outfit from their numbers ({ pal0, pal1, outfit } as packed floats)
//   createJ() / J keys    the joint angles an animation writes (body-motion.js); rig(J, shape, out) → bone matrices
//   paintChunks           the GLSL the materials take (avatar.js with uniforms, the crowd with instance attributes)
//
// Sizes for the player's body (1.70 m without hair): hips at 0.64, the head's middle at 1.42, the eye at 1.44, the
// shoulders at 1.07, the hands hanging at 0.55, the pack's middle (the harness point) at PACK_POINT.

/** Regions of paint (aPaint.x below 32; 32 + a packed sRGB colour is a fixed colour). */
export const RG = { SKIN: 0, HAIR: 1, EYE: 2, PUPIL: 3, MOUTH: 4, BROW: 5, TOP: 6, ARM: 7, LEG: 8, PELVIS: 9, SHOE: 10, HAT: 11, PACK: 12, TRIM: 13, ACCENT: 14, CHEEK: 15 };
/** The outfit's flags (outfit[3]). */
export const OF = { APRON: 1, STRIPES: 2, BELT: 4, STRAPS: 8, SCARF: 16 };

/** The rig. `at` is the bone's rest offset in its parent's frame; `ord` the Euler order of its rotation. */
export const BONES = [
  { name: 'hips', parent: -1, at: [0, 0.64, 0], ord: 'YXZ' },
  { name: 'chest', parent: 0, at: [0, 0.06, 0], ord: 'YXZ' },
  { name: 'head', parent: 1, at: [0, 0.5, 0], ord: 'YXZ' },
  { name: 'eyeL', parent: 2, at: [-0.077, 0.272, -0.168], ord: 'XYZ' },
  { name: 'eyeR', parent: 2, at: [0.077, 0.272, -0.168], ord: 'XYZ' },
  { name: 'pupilL', parent: 3, at: [0, 0, -0.022], ord: 'XYZ' },
  { name: 'pupilR', parent: 4, at: [0, 0, -0.022], ord: 'XYZ' },
  { name: 'browL', parent: 2, at: [-0.081, 0.328, -0.174], ord: 'XYZ' },
  { name: 'browR', parent: 2, at: [0.081, 0.328, -0.174], ord: 'XYZ' },
  { name: 'mouth', parent: 2, at: [0, 0.138, -0.170], ord: 'XYZ' },
  { name: 'hair', parent: 2, at: [0, 0.3, 0], ord: 'XYZ' },
  { name: 'bun', parent: 2, at: [0, 0.34, 0.13], ord: 'XYZ' },
  { name: 'tail', parent: 2, at: [0, 0.29, 0.2], ord: 'XYZ' },
  { name: 'cap', parent: 2, at: [0, 0.36, 0], ord: 'XYZ' },
  { name: 'brim', parent: 2, at: [0, 0.36, 0], ord: 'XYZ' },
  { name: 'kerchief', parent: 2, at: [0, 0.36, 0], ord: 'XYZ' },
  { name: 'shL', parent: 1, at: [-0.25, 0.37, 0], ord: 'XYZ' },
  { name: 'elL', parent: 16, at: [0, -0.23, 0], ord: 'XYZ' },
  { name: 'handL', parent: 17, at: [0, -0.2, 0], ord: 'XYZ' },
  { name: 'shR', parent: 1, at: [0.25, 0.37, 0], ord: 'XYZ' },
  { name: 'elR', parent: 19, at: [0, -0.23, 0], ord: 'XYZ' },
  { name: 'handR', parent: 20, at: [0, -0.2, 0], ord: 'XYZ' },
  { name: 'thighL', parent: 0, at: [-0.11, -0.04, 0], ord: 'XYZ' },
  { name: 'shinL', parent: 22, at: [0, -0.25, 0], ord: 'XYZ' },
  { name: 'footL', parent: 23, at: [0, -0.25, 0], ord: 'XYZ' },
  { name: 'thighR', parent: 0, at: [0.11, -0.04, 0], ord: 'XYZ' },
  { name: 'shinR', parent: 25, at: [0, -0.25, 0], ord: 'XYZ' },
  { name: 'footR', parent: 26, at: [0, -0.25, 0], ord: 'XYZ' },
  { name: 'pack', parent: 1, at: [0, 0.27, 0.17], ord: 'XYZ' },
  { name: 'scarf', parent: 1, at: [0, 0.5, 0], ord: 'XYZ' },
  { name: 'scarfEnd', parent: 29, at: [0.09, -0.02, 0.15], ord: 'XYZ' },
  { name: 'carry', parent: 1, at: [0, 0.2, -0.36], ord: 'XYZ' },
  { name: 'prop', parent: 21, at: [0, -0.07, 0], ord: 'XYZ' },
];
export const BONE = Object.fromEntries(BONES.map((b, i) => [b.name, i]));
export const NB = BONES.length;
/** The harness point (the middle of the pack) in the body's frame at rest: where the balloon's lines and the wing hang. */
export const PACK_POINT = [0, 0.97, 0.27];
/** The eye above the feet, standing (the player's body). */
export const EYE_HEIGHT = 1.44;

// ---- the joint angles ------------------------------------------------------------------------------------------------
/** The keys of J, the pose an animation writes; each a number (radians, metres, or 0 … 1). */
export const J_KEYS = [
  // the whole body about its feet: offsets, a turn, a tip (lying, tumbling), a squash (+ shorter and wider)
  'rootX', 'rootY', 'rootZ', 'rootPitch', 'rootRoll', 'rootYaw', 'squash',
  'hipY', 'hipX', 'hipZ', 'hipYaw', 'chestX', 'chestY', 'chestZ', 'headX', 'headY', 'headZ',
  'lsx', 'lsy', 'lsz', 'lel', 'lwx', 'lwz', 'rsx', 'rsy', 'rsz', 'rel', 'rwx', 'rwz',
  'lhx', 'lhz', 'lkn', 'lfx', 'rhx', 'rhz', 'rkn', 'rfx',
  'blink', 'lookX', 'lookY', 'mouthOpen', 'mouthWide', 'browUp', 'browIn',
  'hairX', 'hairZ', 'bunX', 'bunZ', 'tailX', 'tailZ', 'hatX', 'hatZ', 'packX', 'packZ', 'scarfX', 'scarfZ', 'endX', 'endZ',
  'propX', 'propY', 'propZ',
];
export const JK = Object.fromEntries(J_KEYS.map((k, i) => [k, i]));
export const createJ = () => new Float32Array(J_KEYS.length);

// ---- the rig: J → a 3×4 matrix per bone (row-major, the body's frame) --------------------------------------------------
const _r = new Float64Array(9);
function rot(rx, ry, rz, ord, o) {
  if (rx === 0 && ry === 0 && rz === 0) { o[0] = 1; o[1] = 0; o[2] = 0; o[3] = 0; o[4] = 1; o[5] = 0; o[6] = 0; o[7] = 0; o[8] = 1; return o; }
  const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry), e = Math.cos(rz), f = Math.sin(rz);
  if (ord === 'XYZ') {
    const ae = a * e, af = a * f, be = b * e, bf = b * f;
    o[0] = c * e; o[1] = -c * f; o[2] = d;
    o[3] = af + be * d; o[4] = ae - bf * d; o[5] = -b * c;
    o[6] = bf - ae * d; o[7] = be + af * d; o[8] = a * c;
  } else {   // YXZ
    const ce = c * e, cf = c * f, de = d * e, df = d * f;
    o[0] = ce + df * b; o[1] = de * b - cf; o[2] = a * d;
    o[3] = a * f; o[4] = a * e; o[5] = -b;
    o[6] = cf * b - de; o[7] = df + ce * b; o[8] = a * c;
  }
  return o;
}
/** out = A · B for 3×4 affine matrices stored at offsets. */
function mul(A, ai, B, bi, out, oi) {
  const a0 = A[ai], a1 = A[ai + 1], a2 = A[ai + 2], a3 = A[ai + 3], a4 = A[ai + 4], a5 = A[ai + 5], a6 = A[ai + 6], a7 = A[ai + 7], a8 = A[ai + 8], a9 = A[ai + 9], a10 = A[ai + 10], a11 = A[ai + 11];
  const b0 = B[bi], b1 = B[bi + 1], b2 = B[bi + 2], b3 = B[bi + 3], b4 = B[bi + 4], b5 = B[bi + 5], b6 = B[bi + 6], b7 = B[bi + 7], b8 = B[bi + 8], b9 = B[bi + 9], b10 = B[bi + 10], b11 = B[bi + 11];
  out[oi] = a0 * b0 + a1 * b4 + a2 * b8; out[oi + 1] = a0 * b1 + a1 * b5 + a2 * b9; out[oi + 2] = a0 * b2 + a1 * b6 + a2 * b10; out[oi + 3] = a0 * b3 + a1 * b7 + a2 * b11 + a3;
  out[oi + 4] = a4 * b0 + a5 * b4 + a6 * b8; out[oi + 5] = a4 * b1 + a5 * b5 + a6 * b9; out[oi + 6] = a4 * b2 + a5 * b6 + a6 * b10; out[oi + 7] = a4 * b3 + a5 * b7 + a6 * b11 + a7;
  out[oi + 8] = a8 * b0 + a9 * b4 + a10 * b8; out[oi + 9] = a8 * b1 + a9 * b5 + a10 * b9; out[oi + 10] = a8 * b2 + a9 * b6 + a10 * b10; out[oi + 11] = a8 * b3 + a9 * b7 + a10 * b11 + a11;
}
const L12 = new Float64Array(12);
/** The local matrix of a bone: translate · rotate · scale. */
function local(tx, ty, tz, rx, ry, rz, ord, sx, sy, sz) {
  rot(rx, ry, rz, ord, _r);
  L12[0] = _r[0] * sx; L12[1] = _r[1] * sy; L12[2] = _r[2] * sz; L12[3] = tx;
  L12[4] = _r[3] * sx; L12[5] = _r[4] * sy; L12[6] = _r[5] * sz; L12[7] = ty;
  L12[8] = _r[6] * sx; L12[9] = _r[7] * sy; L12[10] = _r[8] * sz; L12[11] = tz;
  return L12;
}
const ROOT12 = new Float64Array(12);
const WORLD = new Float64Array(NB * 12);
const AT = BONES.map((b) => b.at), PARENT = BONES.map((b) => b.parent), XYZ = BONES.map((b) => b.ord === 'XYZ');
/** Each bone's own shape: 1 the torso and pelvis (wider with the girth), 2 a limb (thicker), 0 none. */
const OWN = BONES.map((b) => (b.name === 'chest' || b.name === 'hips' ? 1 : /^(sh|el|thigh|shin)/.test(b.name) ? 2 : 0));
const maskOf = (shape) => {
  const h = shape.hide;
  if (!h || !h.size) return null;
  const key = [...h].join(',');
  if (shape._maskKey !== key) { shape._maskKey = key; shape._mask = Uint8Array.from(BONES, (b) => (h.has(b.name) ? 1 : 0)); }
  return shape._mask;
};
/**
 * The bones' matrices in the body's frame (the feet at the origin, before the person's place and turn) from a pose J
 * and a shape { k: height / 1.70, girth: 0.85 … 1.25, head: the head's own scale (children 1.15), hide: Set of bone
 * names drawn at zero size }. `out` (Float32Array NB·12) receives what each bone's geometry is drawn with: the bone's
 * matrix times its own shape scale (the torso and the pelvis wider with the girth, not their children).
 */
export function rig(J, shape, out) {
  const k = shape.k ?? 1, g = shape.girth ?? 1, hk = shape.head ?? 1, mask = maskOf(shape);
  const sq = J[JK.squash];
  // the root: offsets, the whole body's turn and tip, the height's scale and the squash (volume kept, roughly)
  const sy = k * (1 - sq), sxz = k * (1 + sq * 0.5);
  rot(J[JK.rootPitch], J[JK.rootYaw], J[JK.rootRoll], 'YXZ', _r);
  ROOT12[0] = _r[0] * sxz; ROOT12[1] = _r[1] * sy; ROOT12[2] = _r[2] * sxz; ROOT12[3] = J[JK.rootX];
  ROOT12[4] = _r[3] * sxz; ROOT12[5] = _r[4] * sy; ROOT12[6] = _r[5] * sxz; ROOT12[7] = J[JK.rootY];
  ROOT12[8] = _r[6] * sxz; ROOT12[9] = _r[7] * sy; ROOT12[10] = _r[8] * sxz; ROOT12[11] = J[JK.rootZ];
  const gs = 0.85 + 0.15 * g, gh = 0.8 + 0.2 * g;
  for (let i = 0; i < NB; i++) {
    const at = AT[i];
    let tx = at[0], ty = at[1], tz = at[2], rx = 0, ry = 0, rz = 0, s = 1, sx = 1, syb = 1;
    switch (i) {
      case 0: ty += J[JK.hipY]; rx = J[JK.hipX]; ry = J[JK.hipYaw]; rz = J[JK.hipZ]; break;
      case 1: rx = J[JK.chestX]; ry = J[JK.chestY]; rz = J[JK.chestZ]; break;
      case 2: rx = J[JK.headX]; ry = J[JK.headY]; rz = J[JK.headZ]; s = hk; break;
      case 3: case 4: syb = Math.max(0.08, 1 - 0.92 * J[JK.blink]); break;
      case 5: case 6: tx += J[JK.lookX] * 0.02; ty += J[JK.lookY] * 0.024; break;
      case 7: case 8: { const sd = i === 7 ? -1 : 1; ty += J[JK.browUp] * 0.022; rz = sd * (-J[JK.browIn] * 0.35 + J[JK.browUp] * 0.12); tx -= sd * J[JK.browIn] * 0.008; break; }
      case 9: sx = 0.75 + 0.55 * J[JK.mouthWide]; syb = 0.35 + 1.5 * J[JK.mouthOpen]; break;
      case 10: rx = J[JK.hairX]; rz = J[JK.hairZ]; break;
      case 11: rx = J[JK.bunX]; rz = J[JK.bunZ]; break;
      case 12: rx = J[JK.tailX]; rz = J[JK.tailZ]; break;
      case 13: case 14: case 15: rx = J[JK.hatX]; rz = J[JK.hatZ]; break;
      case 16: tx *= gs; rx = J[JK.lsx]; ry = J[JK.lsy]; rz = -J[JK.lsz]; break;
      case 17: rx = J[JK.lel]; break;
      case 18: rx = J[JK.lwx]; rz = -J[JK.lwz]; break;
      case 19: tx *= gs; rx = J[JK.rsx]; ry = -J[JK.rsy]; rz = J[JK.rsz]; break;
      case 20: rx = J[JK.rel]; break;
      case 21: rx = J[JK.rwx]; rz = J[JK.rwz]; break;
      case 22: tx *= gh; rx = J[JK.lhx]; rz = -J[JK.lhz]; break;
      case 23: rx = -J[JK.lkn]; break;
      case 24: rx = J[JK.lfx]; break;
      case 25: tx *= gh; rx = J[JK.rhx]; rz = J[JK.rhz]; break;
      case 26: rx = -J[JK.rkn]; break;
      case 27: rx = J[JK.rfx]; break;
      case 28: tz *= gh; rx = J[JK.packX]; rz = J[JK.packZ]; break;
      case 29: rx = J[JK.scarfX] * 0.3; rz = J[JK.scarfZ] * 0.3; break;
      case 30: rx = J[JK.endX]; rz = J[JK.endZ]; break;
      case 32: rx = J[JK.propX]; ry = J[JK.propY]; rz = J[JK.propZ]; break;
      default: break;
    }
    if (mask && mask[i]) s = 0;
    local(tx, ty, tz, rx, ry, rz, XYZ[i] ? 'XYZ' : 'YXZ', sx * s, syb * s, s);
    if (PARENT[i] < 0) mul(ROOT12, 0, L12, 0, WORLD, i * 12);
    else mul(WORLD, PARENT[i] * 12, L12, 0, WORLD, i * 12);
  }
  // each bone's own shape on top of its matrix (not passed to its children)
  const limb = 0.82 + 0.18 * g, gz = 0.9 + 0.1 * g;
  for (let i = 0; i < NB; i++) {
    const o = i * 12, t = OWN[i], ox = t === 1 ? g : t === 2 ? limb : 1, oz = t === 1 ? gz : t === 2 ? limb : 1;
    out[o] = WORLD[o] * ox; out[o + 1] = WORLD[o + 1]; out[o + 2] = WORLD[o + 2] * oz; out[o + 3] = WORLD[o + 3];
    out[o + 4] = WORLD[o + 4] * ox; out[o + 5] = WORLD[o + 5]; out[o + 6] = WORLD[o + 6] * oz; out[o + 7] = WORLD[o + 7];
    out[o + 8] = WORLD[o + 8] * ox; out[o + 9] = WORLD[o + 9]; out[o + 10] = WORLD[o + 10] * oz; out[o + 11] = WORLD[o + 11];
  }
  return out;
}
/** A point in a bone's frame → the body's frame, by the last rig() (bone matrices without the own shape). */
export function boneToBody(i, p, o = [0, 0, 0]) {
  const m = i * 12;
  o[0] = WORLD[m] * p[0] + WORLD[m + 1] * p[1] + WORLD[m + 2] * p[2] + WORLD[m + 3];
  o[1] = WORLD[m + 4] * p[0] + WORLD[m + 5] * p[1] + WORLD[m + 6] * p[2] + WORLD[m + 7];
  o[2] = WORLD[m + 8] * p[0] + WORLD[m + 9] * p[1] + WORLD[m + 10] * p[2] + WORLD[m + 11];
  return o;
}

// ---- the palettes and outfits ---------------------------------------------------------------------------------------
const hex = (s) => parseInt(s.slice(1), 16);
/** A colour as one float (r·65536 + g·256 + b of its sRGB bytes): exact in a 32-bit float. */
export const packHex = (s) => (typeof s === 'number' ? s : hex(s));
export const SKINS = ['#f2cfb0', '#e4b48e', '#c99470', '#a8744f', '#7e5236', '#5a3a26'];
export const HAIRS = ['#2a1c16', '#4a3022', '#7a5432', '#c89a5a', '#d8d0c0', '#a04628', '#1a1a22'];
export const TOPS = ['#c0564a', '#3f6aa8', '#5e8a4e', '#e0a84a', '#7a5090', '#e8e0cc', '#4a7a7a', '#c07a6a', '#f0dcb8', '#8a3a3a', '#2f4f6f', '#d07a2a'];
export const BOTTOMS = ['#3a3f52', '#4a4236', '#525868', '#6a5a48', '#2e3444', '#7a6a50', '#3a4a3a'];
export const HATS = ['#e8cc84', '#c0564a', '#3f6aa8', '#f2ece0', '#5a6a3a', '#2a2a32'];
export const SHOES = ['#3a2a22', '#5a3a28', '#2a2a30', '#6a4a30'];
export const PACKS = ['#8a6a48', '#6a7a5a', '#7a5a5a', '#5a6a7a'];

/**
 * The paint of a person: { pal0: [skin, hair, top, bottom], pal1: [accent, shoe, hat, pack], outfit: [sleeve, legs,
 * coat, flags] } (colours packed as floats). `o`: { skin, hair, top, bottom, accent, shoe, hat, pack } as '#rrggbb', and
 * { sleeve 0 … 1 (to the wrist), legs 0 … 1 (to the ankle), coat 0 … 1 (the coat's tail down the legs), apron, stripes,
 * belt, scarf } — absent values take plain defaults.
 */
export function paintOf(o = {}) {
  const c = (v, d) => packHex(v ?? d);
  const flags = (o.apron ? OF.APRON : 0) | (o.stripes ? OF.STRIPES : 0) | (o.belt ? OF.BELT : 0) | (o.straps === false ? 0 : OF.STRAPS) | (o.scarf ? OF.SCARF : 0);
  return {
    pal0: [c(o.skin, '#e4b48e'), c(o.hair, '#2a1c16'), c(o.top, '#c0564a'), c(o.bottom, '#3a3f52')],
    pal1: [c(o.accent, '#f2dcb0'), c(o.shoe, '#3a2a22'), c(o.hat, '#e8cc84'), c(o.pack, '#8a6a48')],
    outfit: [o.sleeve ?? 0.9, o.legs ?? 1, o.coat ?? 0, flags],
  };
}

// ---- the parts --------------------------------------------------------------------------------------------------------
/**
 * The geometry of each part, in its bone's frame, with the attribute aPaint (region or 32 + fixed colour, along 0 … 1,
 * front -1 … 1, side x). opts: { lod: 'near' | 'mid' | 'far', hair: 'crop' | 'bun' | 'tail' | 'bald' | 'all', hat: 'cap' |
 * 'brim' | 'kerchief' | null | 'all', scarf: bool | 'all', props: [names] | 'all', pack: true }. Returns [{ bone, geo,
 * ink }] (ink: worth an outline).
 */
export function bodyParts(T, opts = {}) {
  const far = opts.lod === 'far', mid = opts.lod === 'mid';
  const out = [];
  // the segment counts: 'near' (the two players) as written, 'mid' (the crowd near) about 0.6 of them, 'far' 0.4
  const seg = (n) => (far ? Math.max(3, Math.round(n * 0.4)) : mid ? Math.max(4, Math.round(n * 0.6)) : n);
  /** Puts the paint attribute on a geometry: region (or a fixed '#colour'), and how `along` and the side are measured. */
  function paint(geo, region, { along = null, front = 0.18 } = {}) {
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g.attributes.uv) g.deleteAttribute('uv');
    const p = g.attributes.position, n = p.count, a = new Float32Array(n * 4);
    const fixed = typeof region === 'string' ? 32 + hex(region) : region;
    for (let i = 0; i < n; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      a[i * 4] = fixed;
      a[i * 4 + 1] = along ? along(x, y, z) : 0;
      a[i * 4 + 2] = Math.max(-1, Math.min(1, -z / front));
      a[i * 4 + 3] = x;
    }
    g.setAttribute('aPaint', new T.BufferAttribute(a, 4));
    return g;
  }
  const M = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz));
  const ball = (r, w = 12, h = 8) => new T.SphereGeometry(r, seg(w), seg(h));
  const at = (g, m) => { g.applyMatrix4(m); return g; };
  const capsule = (r, len, w = 8) => new T.CapsuleGeometry(r, len, far ? 1 : mid ? 2 : 3, seg(w));
  const box = (w, h, d) => new T.BoxGeometry(w, h, d);
  const cyl = (rt, rb, h, n = 12) => new T.CylinderGeometry(rt, rb, h, seg(n));
  const torus = (r, t, n = 14) => new T.TorusGeometry(r, t, far ? 4 : mid ? 5 : 6, seg(n));
  /** A shell of a sphere: the outside of a cap of hair, open where the face is (the two edges meet at the hairline). */
  const shellGeo = (r, w, h, phi0, phiL, th0, thL) => new T.SphereGeometry(r, seg(w), seg(h), phi0, phiL, th0, thL);
  /** Several painted pieces merged as one part of a bone. */
  const part = (bone, pieces, ink = true, name = bone) => {
    const geos = pieces.map((g) => (g.index ? g.toNonIndexed() : g));
    for (const g of geos) { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'aPaint') g.deleteAttribute(k); }
    const geo = geos.length === 1 ? geos[0] : mergeAll(T, geos);
    out.push({ bone: BONE[bone], name, geo, ink });
  };

  // the hips: a rounded pelvis (the trousers' top, or the coat's)
  part('hips', [paint(at(ball(0.2, 14, 8), M(0, -0.02, 0, 1.02, 0.6, 0.8)), RG.PELVIS, { along: (x, y) => (y + 0.14) / 0.24, front: 0.15 })]);
  // the torso: a chest over a waist, with a neck on top and a collar round it; the pack's straps and cord are painted
  {
    const prof = [
      [0.0, -0.115], [0.155, -0.102], [0.198, -0.03], [0.212, 0.05], [0.221, 0.13],
      [0.232, 0.22], [0.24, 0.3], [0.235, 0.365], [0.212, 0.425], [0.155, 0.475], [0.095, 0.51], [0, 0.535],
    ].map(([r, y]) => new T.Vector2(r, y));
    const torso = at(new T.LatheGeometry(prof, seg(14)), M(0, 0, 0, 1, 1, 0.78));
    const pieces = [paint(torso, RG.TOP, { along: (x, y) => (y + 0.115) / 0.65, front: 0.17 })];
    // the neck: the head turns on it, so the shoulders do not turn with the head
    pieces.push(paint(at(cyl(0.088, 0.104, 0.17, 10), M(0, 0.5, 0.008)), RG.SKIN));
    if (!far) pieces.push(paint(at(torus(0.103, 0.028), M(0, 0.503, 0.008, 1, 1, 0.94, Math.PI / 2, 0, 0)), RG.ACCENT));
    if (!far) pieces.push(paint(at(ball(0.026, 6, 4), M(-0.125, 0.33, -0.16)), '#d83a2a'));
    part('chest', pieces);
  }
  // the head: a skull (a cranium, a jaw and a chin) with a face on it — a brow, a nose, the ears and the cheeks;
  // the eyes, the brows and the mouth are their own bones
  {
    const pieces = [
      paint(at(ball(0.222, 18, 14), M(0, 0.278, 0.012, 1.0, 1.06, 1.0)), RG.SKIN),
      paint(at(ball(0.146, 14, 10), M(0, 0.118, -0.032, 1.0, 0.8, 0.96)), RG.SKIN),
      paint(at(ball(0.058, 8, 6), M(0, 0.05, -0.126, 1.0, 0.86, 0.95)), RG.SKIN),
    ];
    if (!far) {
      pieces.push(paint(at(ball(0.05, 12, 9), M(0, 0.238, -0.176, 0.72, 0.86, 1.2)), RG.SKIN));
      for (const s of [-1, 1]) pieces.push(paint(at(ball(0.05, 8, 6), M(s * 0.216, 0.27, 0.004, 0.34, 1.05, 0.6)), RG.SKIN));
    } else {
      // far: the eyes as two dark dots, no bones of their own
      for (const s of [-1, 1]) pieces.push(paint(at(ball(0.05, 4, 3), M(s * 0.079, 0.272, -0.176, 0.85, 1, 0.5)), RG.PUPIL));
    }
    part('head', pieces);
    if (!far) part('head', [-1, 1].map((s) => paint(at(ball(0.036, 8, 5), M(s * 0.114, 0.205, -0.16, 1, 0.6, 0.4, 0, s * 0.55, 0)), RG.CHEEK)), false, 'cheeks');
  }
  if (!far) {
    for (const s of ['L', 'R']) {
      part(`eye${s}`, [
        paint(at(ball(1, 10, 8), M(0, 0, 0, 0.041, 0.049, 0.025)), RG.EYE),
        paint(at(capsule(0.011, 0.058, 6), M(0, 0.031, 0.002, 1, 1, 0.6, 0, 0, Math.PI / 2)), RG.BROW),
      ]);
      part(`pupil${s}`, [paint(at(ball(1, 8, 6), M(0, 0, 0, 0.019, 0.023, 0.011)), RG.PUPIL), paint(at(ball(0.007, 4, 3), M(0.007, 0.009, -0.009)), RG.EYE)], false);
      part(`brow${s}`, [paint(at(capsule(0.015, 0.058, 6), M(0, 0, 0, 1, 1, 0.6, 0, 0, Math.PI / 2)), RG.BROW)], false);
    }
    part('mouth', [paint(at(ball(1, 10, 6), M(0, 0, 0, 0.044, 0.018, 0.018, 0.3, 0, 0)), RG.MOUTH)], false);
  }
  // hair: a cap of hair over the skull with the face left open (a fringe at the brow), a bun on top, a tail at the back
  const want = (v, x) => v === 'all' || v === x;
  const hair = opts.hair ?? 'crop';
  if (hair !== 'bald') {
    const under = opts.hat && opts.hat !== 'all';
    const hr = under ? 0.224 : 0.232;
    const GAP = 1.72, p0 = Math.PI * 1.5 + GAP / 2 - Math.PI * 2, TOP = Math.PI * 0.36;
    const pieces = [
      paint(at(shellGeo(hr, 20, 5, 0, Math.PI * 2, 0, TOP), M(0, -0.022, 0.012)), RG.HAIR),
      paint(at(shellGeo(hr, 20, 7, p0, Math.PI * 2 - GAP, TOP, Math.PI * 0.24), M(0, -0.022, 0.012)), RG.HAIR),
      // the hair goes lower at the back of the head only, so the nape is not bare skin
      paint(at(shellGeo(hr * 1.008, 14, 7, Math.PI * 0.5 - 1.05, 2.1, Math.PI * 0.6, Math.PI * 0.3), M(0, -0.022, 0.012)), RG.HAIR),
    ];
    if (!far && !under) {
      // a fringe: a sweep over the brow, thicker at one side, so the hairline is not a line
      pieces.push(paint(at(ball(0.1, 10, 7), M(-0.048, 0.058, -0.168, 1.2, 0.44, 0.62, -0.42, 0, 0.28)), RG.HAIR));
      pieces.push(paint(at(ball(0.088, 10, 7), M(0.06, 0.048, -0.174, 1.05, 0.4, 0.6, -0.5, 0, -0.34)), RG.HAIR));
      for (const s of [-1, 1]) pieces.push(paint(at(ball(0.05, 6, 5), M(s * 0.108, 0.03, -0.172, 0.75, 1.35, 0.8)), RG.HAIR));
    }
    part('hair', pieces);
  }
  if (want(hair, 'bun') || (hair === 'all')) part('bun', [paint(at(ball(0.105, 10, 7), M(0, 0.03, 0.035)), RG.HAIR), paint(at(torus(0.062, 0.017, 10), M(0, 0.0, 0.02, 1, 1, 1, 1.25, 0, 0)), RG.ACCENT)]);
  if (want(hair, 'tail') || hair === 'all') part('tail', [paint(at(capsule(0.07, 0.2, 8), M(0, -0.16, 0.03, 1, 1, 0.7)), RG.HAIR)]);
  // hats
  const hat = opts.hat ?? null;
  if (want(hat, 'cap')) part('cap', [
    paint(at(shellGeo(0.247, 18, 7, 0, Math.PI * 2, 0, Math.PI * 0.44), M(0, -0.075, 0.012)), RG.HAT),
    paint(at(new T.CylinderGeometry(0.21, 0.21, 0.026, seg(14), 1, false, Math.PI / 2, Math.PI), M(0, -0.022, -0.04, 1.0, 1, 1.0, -0.07, 0, 0)), RG.HAT),
    paint(at(ball(0.03, 6, 4), M(0, 0.172, 0.012)), RG.TOP),
  ]);
  if (want(hat, 'brim')) part('brim', [
    paint(at(cyl(0.205, 0.245, 0.24, 14), M(0, 0.1, 0.008)), RG.HAT),
    paint(at(cyl(0.45, 0.45, 0.024, 18), M(0, -0.028, 0.008)), RG.HAT),
    paint(at(cyl(0.246, 0.246, 0.045, 14), M(0, 0.03, 0.008)), RG.ACCENT),
  ]);
  if (want(hat, 'kerchief')) part('kerchief', [
    paint(at(shellGeo(0.288, 18, 7, 0, Math.PI * 2, 0, Math.PI * 0.5), M(0, -0.13, 0.02, 1.0, 1.0, 1.02, 0.22, 0, 0)), RG.HAT),
    paint(at(ball(0.062, 6, 4), M(0, -0.08, 0.31, 1.3, 0.8, 0.8)), RG.HAT),
  ]);
  // the arms: a shoulder, an upper arm, a forearm (sleeve or skin by the outfit), and a hand with a thumb and fingers
  for (const s of ['L', 'R']) {
    const sd = s === 'L' ? -1 : 1;
    part(`sh${s}`, [
      paint(at(capsule(0.072, 0.12), M(0, -0.11, 0)), RG.ARM, { along: (x, y) => Math.max(0, Math.min(0.5, -y / 0.46)) }),
      paint(at(ball(0.086, 10, 8), M(0, -0.014, 0)), RG.ARM, { along: () => 0 }),
    ]);
    part(`el${s}`, [paint(at(capsule(0.064, 0.11), M(0, -0.1, 0)), RG.ARM, { along: (x, y) => 0.5 + Math.max(0, Math.min(0.5, -y / 0.42)) })]);
    const hand = [paint(at(ball(0.062, 10, 8), M(0, -0.066, 0, 0.94, 1.12, 0.68)), RG.SKIN)];
    if (far) hand.push(paint(at(ball(0.052, 6, 5), M(0, -0.125, -0.004, 1.0, 0.72, 0.85)), RG.SKIN));
    else {
      for (let j = 0; j < 3; j++) hand.push(paint(at(capsule(0.017, 0.036, 6), M((j - 1) * 0.027, -0.126, -0.006, 1, 1, 1, 0.14, 0, 0)), RG.SKIN));
      hand.push(paint(at(capsule(0.019, 0.04, 6), M(-sd * 0.05, -0.096, -0.028, 1, 1, 1, 0.55, 0, -sd * 0.95)), RG.SKIN));
    }
    part(`hand${s}`, hand);
    // the legs: thigh, shin (trousers, a coat's tail or skin by the outfit), a shoe with a sole, a heel and a toe
    part(`thigh${s}`, [paint(at(capsule(0.092, 0.15), M(0, -0.12, 0)), RG.LEG, { along: (x, y) => Math.max(0, Math.min(0.5, -y / 0.5)), front: 0.09 })]);
    part(`shin${s}`, [paint(at(capsule(0.078, 0.15), M(0, -0.12, 0)), RG.LEG, { along: (x, y) => 0.5 + Math.max(0, Math.min(0.5, -y / 0.5)), front: 0.08 })]);
    const shoe = [
      paint(at(ball(0.078, 12, 8), M(0, -0.038, -0.056, 0.86, 0.78, 1.45)), RG.SHOE),
      paint(at(ball(0.05, 8, 6), M(0, -0.074, -0.16, 1.0, 0.62, 0.85)), RG.SHOE),
      paint(at(box(0.12, 0.028, 0.28), M(0, -0.093, -0.06)), '#2a2220'),
    ];
    if (!far) shoe.push(paint(at(ball(0.05, 8, 6), M(0, -0.046, 0.048, 1.0, 0.9, 0.85)), RG.SHOE));
    part(`foot${s}`, shoe);
  }
  // the pack, closed: a rounded rucksack with a lid, two rolled sleeves on its sides and a small propeller hub
  if (opts.pack !== false) {
    const pieces = [
      paint(at(capsule(0.16, 0.1, 10), M(0, -0.02, 0.1, 1.1, 1.0, 0.55)), RG.PACK),
      paint(at(ball(0.17, 10, 6), M(0, 0.15, 0.11, 1.08, 0.42, 0.62)), RG.ACCENT),
    ];
    for (const s of [-1, 1]) pieces.push(paint(at(capsule(0.05, 0.3, 8), M(s * 0.2, 0.0, 0.1)), RG.PACK), paint(at(new T.CylinderGeometry(0.054, 0.054, 0.03, seg(8)), M(s * 0.2, 0.19, 0.1)), RG.TRIM));
    if (!far) {
      pieces.push(paint(at(new T.CylinderGeometry(0.05, 0.06, 0.07, seg(10)), M(0, -0.16, 0.2, 1, 1, 1, Math.PI / 2, 0, 0)), RG.TRIM));
      pieces.push(paint(at(new T.BoxGeometry(0.16, 0.02, 0.025), M(0, -0.16, 0.24, 1, 1, 1, 0, 0, 0.4)), '#c8c0b0'));
    }
    part('pack', pieces);
  }
  // a scarf (round the neck, one end hanging at the back)
  if (opts.scarf === 'all' || opts.scarf) {
    part('scarf', [paint(at(new T.TorusGeometry(0.17, 0.055, 6, seg(14)), M(0, -0.01, 0.0, 1, 1, 0.82, Math.PI / 2, 0, 0)), RG.ACCENT)]);
    part('scarfEnd', [paint(at(capsule(0.045, 0.2, 6), M(0, -0.13, 0.02, 1.2, 1, 0.5)), RG.ACCENT)]);
  }
  // the props one holds (the crowd's: one bone each, hidden when not held)
  for (const name of opts.props === 'all' ? Object.keys(PROPS) : (opts.props ?? [])) {
    const P = PROPS[name]; if (!P) continue;
    out.push({ bone: BONE[P.bone ?? 'prop'], name: `prop:${name}`, geo: mergeAll(T, P.make(T, M, paint, far)), ink: true, prop: name });
  }
  return out;
}

/** One geometry from many with the same attributes. */
export function mergeAll(T, geos) {
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), pa = new Float32Array(n * 4);
  let o = 0;
  for (const g0 of geos) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (!g.attributes.normal) g.computeVertexNormals();
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.aPaint) pa.set(g.attributes.aPaint.array, o * 4);
    o += g.attributes.position.count;
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.BufferAttribute(pos, 3));
  out.setAttribute('normal', new T.BufferAttribute(nor, 3));
  out.setAttribute('aPaint', new T.BufferAttribute(pa, 4));
  return out;
}

/**
 * The things a hand holds, each in the hand's frame (the grip at the origin; a shaft runs forward along -z out of the
 * fist when the arm hangs). `two`: held with both hands. `bone`: where it hangs when not the hand ('carry').
 */
export const PROPS = {
  axe: { make: (T, M, p) => [p(new T.CylinderGeometry(0.02, 0.024, 0.72, 6).rotateX(Math.PI / 2).translate(0, 0, -0.26), '#b07a4e'), p(new T.BoxGeometry(0.05, 0.09, 0.07).translate(0, 0, -0.58), '#4a4c5c'), p(new T.BoxGeometry(0.03, 0.17, 0.06).translate(0, -0.06, -0.58), '#a8b0c4')] },
  pick: { make: (T, M, p) => [p(new T.CylinderGeometry(0.02, 0.024, 0.78, 6).rotateX(Math.PI / 2).translate(0, 0, -0.29), '#b07a4e'), p(new T.ConeGeometry(0.03, 0.3, 5).applyMatrix4(M(0, -0.13, -0.66, 1, 1, 1, Math.PI, 0, 0)), '#4a4c5c'), p(new T.ConeGeometry(0.026, 0.22, 5).applyMatrix4(M(0, 0.1, -0.66)), '#4a4c5c')] },
  shovel: { make: (T, M, p) => [p(new T.CylinderGeometry(0.02, 0.022, 0.95, 6).rotateX(Math.PI / 2).translate(0, 0, -0.3), '#b07a4e'), p(new T.CylinderGeometry(0.018, 0.018, 0.14, 5).rotateZ(Math.PI / 2).translate(0, 0, 0.18), '#7a4e34'), p(new T.SphereGeometry(0.15, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2.4).applyMatrix4(M(0, 0, -0.86, 0.85, 1.3, 0.35, Math.PI / 2, 0, 0)), '#a8b0c4')] },
  rod: { make: (T, M, p) => [p(new T.CylinderGeometry(0.007, 0.02, 1.9, 5).rotateX(Math.PI / 2).translate(0, 0, -0.85), '#7a4e34'), p(new T.CylinderGeometry(0.04, 0.04, 0.03, 8).rotateZ(Math.PI / 2).translate(0.03, 0, -0.1), '#4a4c5c')] },
  hammer: { make: (T, M, p) => [p(new T.CylinderGeometry(0.018, 0.02, 0.42, 6).rotateX(Math.PI / 2).translate(0, 0, -0.14), '#b07a4e'), p(new T.CylinderGeometry(0.055, 0.055, 0.16, 8).translate(0, 0, -0.36), '#8a6a48')] },
  cutlass: { make: (T, M, p) => [p(new T.CylinderGeometry(0.02, 0.02, 0.13, 6).rotateX(Math.PI / 2).translate(0, 0, 0.0), '#4a3022'), p(new T.TorusGeometry(0.06, 0.01, 4, 8, Math.PI).applyMatrix4(M(0.0, 0.0, -0.03, 1, 1, 1, 0, Math.PI / 2, 0)), '#c8a040'), p(new T.BoxGeometry(0.012, 0.06, 0.62).applyMatrix4(M(0, 0.01, -0.38, 1, 1, 1, -0.05, 0, 0)), '#dde4ee')] },
  harpoon: { make: (T, M, p) => [p(new T.CylinderGeometry(0.018, 0.018, 1.7, 6).rotateX(Math.PI / 2).translate(0, 0, -0.35), '#b07a4e'), p(new T.ConeGeometry(0.045, 0.2, 5).rotateX(-Math.PI / 2).translate(0, 0, -1.28), '#a8b0c4'), p(new T.BoxGeometry(0.1, 0.012, 0.05).translate(0, 0, -1.16), '#a8b0c4')] },
  lantern: { make: (T, M, p) => [p(new T.TorusGeometry(0.05, 0.008, 4, 8, Math.PI).translate(0, -0.05, 0), '#3a3630'), p(new T.BoxGeometry(0.12, 0.16, 0.12).translate(0, -0.17, 0), '#ffd27a'), p(new T.ConeGeometry(0.1, 0.06, 4).rotateY(Math.PI / 4).translate(0, -0.06, 0), '#3a3630'), p(new T.BoxGeometry(0.13, 0.02, 0.13).translate(0, -0.26, 0), '#3a3630')] },
  map: { make: (T, M, p) => [p(new T.BoxGeometry(0.3, 0.005, 0.22).translate(0.05, -0.02, -0.12), '#f0e2b8'), p(new T.CylinderGeometry(0.018, 0.018, 0.24, 6).rotateX(Math.PI / 2).translate(-0.1, -0.01, -0.12), '#e4d2a0'), p(new T.CylinderGeometry(0.018, 0.018, 0.24, 6).rotateX(Math.PI / 2).translate(0.2, -0.01, -0.12), '#e4d2a0')] },
  broom: { make: (T, M, p) => [p(new T.CylinderGeometry(0.017, 0.019, 1.25, 5).translate(0, 0.1, 0), '#c8a46a'), p(new T.ConeGeometry(0.13, 0.32, 6).applyMatrix4(M(0, -0.62, 0, 1, 1, 0.6, Math.PI, 0, 0)), '#dcb878')] },
  crate: { bone: 'carry', make: (T, M, p) => [p(new T.BoxGeometry(0.42, 0.32, 0.36), '#c89a68'), p(new T.BoxGeometry(0.44, 0.04, 0.38).translate(0, 0.1, 0), '#9a6a40'), p(new T.BoxGeometry(0.44, 0.04, 0.38).translate(0, -0.1, 0), '#9a6a40')] },
};
/** The tools the game names (`tool`, `hold`) → a prop. */
export const HOLD_PROP = { axe: 'axe', pick: 'pick', shovel: 'shovel', rod: 'rod', hammer: 'hammer', tool: 'hammer', cutlass: 'cutlass', harpoon: 'harpoon', lantern: 'lantern', map: 'map', broom: 'broom' };

// ---- the paint in the shaders ------------------------------------------------------------------------------------------
const PAINT_VS_HEAD = /* glsl */ `
attribute vec4 aPaint;
varying vec3 vCA; varying vec3 vCB; varying vec3 vCC; varying vec4 vRule; varying vec4 vThr;
#ifdef BODY_CROWD
attribute vec4 iPal0; attribute vec4 iPal1; attribute vec4 iOutfit;
#else
uniform vec4 uPal0; uniform vec4 uPal1; uniform vec4 uOutfit;
#endif
vec3 bodyRGB( float f ) {
  f = floor( f + 0.5 );
  vec3 c = vec3( floor( f / 65536.0 ), mod( floor( f / 256.0 ), 256.0 ), mod( f, 256.0 ) ) / 255.0;
  return mix( c * 0.0773993808, pow( c * 0.9478672986 + 0.0521327014, vec3( 2.4 ) ), step( 0.04045, c ) );
}
void bodyPaint() {
  #ifdef BODY_CROWD
  vec4 p0 = iPal0, p1 = iPal1, of = iOutfit;
  #else
  vec4 p0 = uPal0, p1 = uPal1, of = uOutfit;
  #endif
  float r = aPaint.x;
  vec3 skin = bodyRGB( p0.x ), hair = bodyRGB( p0.y ), top = bodyRGB( p0.z ), bottom = bodyRGB( p0.w );
  vec3 accent = bodyRGB( p1.x );
  vRule = vec4( 0.0, aPaint.y, aPaint.z, aPaint.w );
  vThr = of;
  vCB = skin; vCC = top;
  if ( r >= 31.5 ) vCA = bodyRGB( r - 32.0 );
  else if ( r < 0.5 ) vCA = skin;
  else if ( r < 1.5 ) vCA = hair;
  else if ( r < 2.5 ) vCA = vec3( 0.96, 0.95, 0.92 );
  else if ( r < 3.5 ) vCA = vec3( 0.012, 0.011, 0.016 );
  else if ( r < 4.5 ) vCA = vec3( 0.16, 0.035, 0.035 );
  else if ( r < 5.5 ) vCA = hair * 0.55;
  else if ( r < 6.5 ) { vCA = top; vCB = accent; vRule.x = 2.0; }
  else if ( r < 7.5 ) { vCA = top; vCB = skin; vCC = accent; vRule.x = 1.0; }
  else if ( r < 8.5 ) { vCA = bottom; vCB = skin; vCC = top; vRule.x = 3.0; }
  else if ( r < 9.5 ) { vCA = bottom; vCB = accent; vCC = top; vRule.x = 4.0; }
  else if ( r < 10.5 ) vCA = bodyRGB( p1.y );
  else if ( r < 11.5 ) vCA = bodyRGB( p1.z );
  else if ( r < 12.5 ) vCA = bodyRGB( p1.w );
  else if ( r < 13.5 ) vCA = vec3( 0.04, 0.035, 0.03 );
  else if ( r < 14.5 ) vCA = accent;
  else vCA = mix( skin, vec3( 0.8, 0.25, 0.2 ), 0.35 );
}
`;
const PAINT_FS_HEAD = /* glsl */ `
varying vec3 vCA; varying vec3 vCB; varying vec3 vCC; varying vec4 vRule; varying vec4 vThr;
vec3 bodyColor() {
  float rule = vRule.x, a = vRule.y, f = vRule.z, x = vRule.w;
  int fl = int( vThr.w + 0.5 );
  vec3 c = vCA;
  const vec3 apron = vec3( 0.84, 0.78, 0.64 ), strap = vec3( 0.1, 0.06, 0.035 );
  if ( rule > 0.5 && rule < 1.5 ) { c = a < vThr.x ? vCA : vCB; if ( vThr.x > 0.12 && a < vThr.x && a > vThr.x - 0.07 ) c = vCC; }
  else if ( rule > 1.5 && rule < 2.5 ) {
    if ( ( fl & 2 ) != 0 && a > 0.18 && fract( a * 5.0 ) < 0.42 ) c = vCB;
    if ( ( fl & 4 ) != 0 && a < 0.16 && a > 0.06 ) c = vCB;
    if ( ( fl & 1 ) != 0 && f > 0.55 && a < 0.72 ) c = apron;
    if ( ( fl & 8 ) != 0 && abs( abs( x ) - 0.125 ) < 0.03 && a > 0.4 && f > -0.2 ) c = strap;
  } else if ( rule > 2.5 && rule < 3.5 ) {
    c = a < vThr.z ? ( a > vThr.z - 0.045 ? vCC * 0.55 : vCC ) : ( a < vThr.y ? vCA : vCB );
    if ( ( fl & 1 ) != 0 && f > 0.35 && a < 0.45 ) c = apron;
  } else if ( rule > 3.5 ) {
    c = vThr.z > 0.01 ? vCC : vCA;
    if ( ( fl & 1 ) != 0 && f > 0.45 ) c = apron;
    if ( ( fl & 4 ) != 0 && a > 0.72 ) c = vCB;
  }
  return c;
}
`;
/** The crowd's skinning: each vertex's bone matrix from a float texture, a row per person (rows from uRowBase). */
const SKIN_VS_HEAD = /* glsl */ `
uniform sampler2D uBones; uniform float uRowBase;
mat4 bodyBone() {
  int row = int( uRowBase ) + gl_InstanceID, c = int( aPaintBone + 0.5 ) * 3;
  vec4 r0 = texelFetch( uBones, ivec2( c, row ), 0 ), r1 = texelFetch( uBones, ivec2( c + 1, row ), 0 ), r2 = texelFetch( uBones, ivec2( c + 2, row ), 0 );
  return mat4( r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0 );
}
`;
/** The GLSL pieces for avatar.js (uniform paint) and the crowd (instanced paint and skinning). */
export const paintChunks = { PAINT_VS_HEAD, PAINT_FS_HEAD, SKIN_VS_HEAD };

/**
 * The `extra` hook for kit.make: paints the body; `crowd` also skins it by the bone texture. The vertex shader gets the
 * paint, the fragment shader multiplies the colour by it.
 */
export function bodyExtra({ crowd = false } = {}) {
  const f = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${crowd ? 'attribute float aPaintBone;\n' + SKIN_VS_HEAD : ''}\n${PAINT_VS_HEAD}`)
      .replace('#include <color_vertex>', '#include <color_vertex>\nbodyPaint();');
    if (crowd) {
      sh.vertexShader = sh.vertexShader
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize( mat3( bodyBone() ) * objectNormal );')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = ( bodyBone() * vec4( transformed, 1.0 ) ).xyz;');
    }
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${PAINT_FS_HEAD}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= bodyColor();');
    if (f.uniforms) Object.assign(sh.uniforms, f.uniforms);
  };
  f.key = crowd ? 'body-crowd' : 'body';
  return f;
}
