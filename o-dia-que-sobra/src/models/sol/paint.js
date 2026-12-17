// The mascot head of the Sol in the new picture (stage 4, part 6): the 1998 advertisement's sun as a worn foam head, the cloth over
// the foam dyed yellow, the ad's face sewn and printed on its front, and getting worse every week. Painted by code into two canvases
// (512 px; 256 on the light tier), a pure function of the week and the seed: no Math.random, no real clock.
//
//  - The head's sheet covers the whole head by direction from its centre: u = 0.5 + theta / 2pi (theta round the vertical, 0 at the
//    front, + to the figure's left), v = 1 - phi / PHI (phi down from the top; the canvas's top row is the crown). Where a texel lands
//    is worked out on the head's own shape (a rounded box-ellipsoid round the real head, headShape below), so the face is laid in
//    plain metres seen from the front (x, y of the base body): the eyes in front of his eyes, the mouth in front of his mouth.
//  - The net's sheet is the dark mesh glued inside the mouth and the eye holes, laid in the same front metres (u = (x - X0) / SPAN,
//    v = (y - N0) / SPAN). The wearer looks out through it; its tears are cut out of the alpha (the look drops a texel under 0.5), and
//    what shows through them is real: his teeth in the mouth, his own modelled eyes in the eye holes.
//
// What the weeks do (the same head, never a new one): week 1 a clean worn ad head, grime at the bottom and at the temples where it is
// lifted, a small split at the back of the crown, the mesh of the mouth torn a finger wide (1.2 cm, a tooth or three behind it); week 2
// the mouth's mesh torn 4.8 cm, a tear at the side taped over, more stains; week 3 the tear 6.2 cm, the mesh of the figure's left eye
// torn (his eye behind it), a cheek and the back of the rim torn to the foam; week 4 the tear 7.4 cm, both eyes, the foam showing in
// more places, the cloth faded. Never a colour of blood.
//
// The replica in the old storeroom (the costume on its stand, models/patio: tools/sol/fantasia.mjs) is the same head with
// `{ replica: true }`: whole (no tear, no tape, the net uncut), but old: faded, water-stained, dust settled on everything that faces up.
//
//   maskLayout(info) -> layout              (from the base's landmarks: the head's size and centre, where the face goes)
//   headShape(layout) -> { r(dx, dy, dz), front(x, y) }   the base shape: its radius by direction, the front point at (x, y)
//   smileOf(layout, stage, seed) -> { hwM, cl(x), open(x, y), tw, yc, hu, hd, span, top(x), bot(x), torn(x, y), lift(x) }
//   wearOf(seed, stage) -> { tears, tapes }       how worn the head is that week
//   paintMaskHi(front, back, stage, seed, layout)   paints the head's sheet (front) and the net's (back) for a week
//   maskPainter(size, stage, seed, layout, { replica }) -> { step(rows), finish(front, back), done }   the same, a few rows at a time
import { mulberry32 } from '../../rng.js';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const len = (x, y) => Math.sqrt(x * x + y * y);   // (Math.hypot is slow in the hot loops)
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Lattice value noise in [0, 1], seeded. */
function hash2(x, y, s) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
const fbm = (x, y, s, n = 3) => { let v = 0, a = 0.5, f = 1, t = 0; for (let i = 0; i < n; i++) { v += vnoise(x * f, y * f, s + i * 17) * a; t += a; a *= 0.5; f *= 2.03; } return v / t; };

const EYE_DROP = 0.0098;                                         // Valdir's eyes under the base's (VALDIR_BODY's shape keys), m

/**
 * The head's size and where the face goes, from the base body's landmarks (assets/clientes/clientes.json, the man's base). The head
 * is a little bigger than his: 2.5 to 3 cm of room over the crown, the nose and the back of the skull, about a quarter more than the
 * real head each way; its bottom is open round the neck, cut by a plane that is lower under the chin than at the nape.
 */
export function maskLayout(info) {
  const LM = info.landmarks, HB = info.headBox;
  const top = LM.headTop[1] + 0.034, bottom = LM.chin[1] - 0.03, front = LM.nose[2] + 0.027, back = HB.back - 0.03;
  const C = [0, (top + bottom) / 2, (front + back) / 2];
  // (his eyes, with Valdir's shape keys in, sit about 1 cm under the base's landmark: the eye holes go in front of them; the check
  // measures the holes against his modelled eyes)
  const eyeY = LM.eye[1] - EYE_DROP, mouthY = LM.mouth[1];
  const eyeX = Math.abs((LM.eyeL ?? [0.034])[0]);
  const yc = mouthY - 0.0012;
  return {
    C, ax: HB.halfW + 0.0293, ay: (top - bottom) / 2, az: (front - back) / 2, p: 2.3, q: 2.5,
    T: 0.014,                                                   // the foam's thickness
    PHI: 2.85,                                                  // the sheet goes down to 163 degrees from the crown
    rim: { y: LM.chin[1] - 0.008, k: 0.25 },                    // the open bottom: y = rim.y - rim.k (z - C.z)
    eyeX, eyeY, erx: 0.0115, ery: 0.0185, browY: eyeY + 0.033,
    cheekX: eyeX + 0.03, cheekY: (eyeY + mouthY) / 2 - 0.004, cheekR: 0.0145,
    disc: { y: (eyeY + mouthY) / 2 + 0.004, r: 0.088 },
    mouthY, yc,
    X0: -0.1, N0: yc - 0.035, SPAN: 0.2,                        // the net's sheet in front metres
  };
}

/** The head's base shape (a rounded box-ellipsoid round the centre, fuller up and down than an ellipsoid: q > p): its radius along a
 *  unit direction, and the front point at (x, y). (|x/ax|^p + |z/az|^p)^(q/p) + |y/ay|^q = 1. */
export function headShape(lay) {
  const { C, ax, ay, az, p, q } = lay;
  const r = (dx, dy, dz) => Math.pow(Math.pow(Math.pow(Math.abs(dx / ax), p) + Math.pow(Math.abs(dz / az), p), q / p) + Math.pow(Math.abs(dy / ay), q), -1 / q);
  const front = (x, y) => {
    const h = 1 - Math.pow(Math.abs((y - C[1]) / ay), q); if (h <= 0) return null;
    const w = Math.pow(h, p / q) - Math.pow(Math.abs(x / ax), p);
    return w <= 0 ? null : [x, y, C[2] + az * Math.pow(w, 1 / p)];
  };
  return { r, front };
}

/** The mouth of a week. The opening is the ad's smile, cut through the head and closed with mesh: a crescent 9.4 cm wide whose
 *  middle line rises to the ends (cl), 2.5 cm tall at the middle. The mesh tears across its middle line, never wider than a mouth opens
 *  (2 x tw: a 1.2 cm split in week 1, then 4.8, 6.2 and 7.4 cm), and his teeth show there. Shared by the paint and by the teeth.
 *   open(x, y)     inside the crescent (the hole in the head)
 *   tw, yc         the tear's half width and its middle's height at x = 0; lift(x) how much the middle line rises at x
 *   top(x), bot(x) the tear's edges at x (top < bot where it is not torn); torn(x, y) */
export function smileOf(lay, stage, seed) {
  const S = Math.max(1, Math.min(4, stage | 0));
  const hwM = 0.047, kc = 4.4, H0 = 0.0125;
  const yc = lay.yc;
  const lift = (x) => kc * x * x;
  const cl = (x) => yc + lift(x);
  const hh = (x) => { const q = 1 - (x / hwM) ** 2; return q <= 0 ? 0 : H0 * Math.pow(q, 0.6); };
  const open = (x, y) => Math.abs(x) < hwM && Math.abs(y - cl(x)) < hh(x);
  const tw = [0.016, 0.024, 0.031, 0.037][S - 1];
  const hu = [0.0022, 0.0042, 0.0058, 0.0072][S - 1], hd = [0.0022, 0.0045, 0.0064, 0.0084][S - 1];
  // week 1: a short split on the figure's left half only (x 0.004..0.016)
  const span = S === 1 ? [0.004, 0.016] : [-tw, tw];
  const prof = (x) => { const d = (2 * x - span[0] - span[1]) / (span[1] - span[0]); return Math.abs(d) >= 1 ? 0 : Math.pow(1 - d * d, 0.45); };
  // ragged edges: the mesh tore, it was not cut (a slow wave and a fine zigzag, each edge its own)
  const jag = (x, k) => (vnoise(x * 700, 3.1 + k, seed + 11) - 0.5) * 0.0024 + (hash2(Math.floor(x * 2400), 7 + k, seed) - 0.5) * 0.001;
  const top = (x) => { const p = prof(x); return p <= 0 ? -1 : cl(x) + hu * p + jag(x, 0) * p; };
  const bot = (x) => { const p = prof(x); return p <= 0 ? 1 : cl(x) - hd * p + jag(x, 5) * p; };
  const torn = (x, y) => y < top(x) && y > bot(x);
  return { S, hwM, cl, hh, open, lift, tw, yc, hu, hd, span, top, bot, torn };
}

/** The eye holes (cut through the head, mesh behind): an oval in front of each of his eyes. Signed distance (m, < 0 inside). */
const ellipse = (x, y, rx, ry) => (len(x / rx, y / ry) - 1) * Math.min(rx, ry);
function segment(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, t = clamp01(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)); return len(px - ax - dx * t, py - ay - dy * t); }
export const eyeHole = (lay, x, y, side) => ellipse(x - side * lay.eyeX, y - lay.eyeY, lay.erx, lay.ery);

/** The worn things of the head, the same head every week (a later week only adds to them and lets them grow). Places by direction. */
function featuresOf(seed) {
  const R = mulberry32(seed * 977 + 3), rnd = (a, b) => a + (b - a) * R();
  const dir = (th, ph) => [Math.sin(ph) * Math.sin(th), Math.cos(ph), Math.sin(ph) * Math.cos(th)];
  const stains = Array.from({ length: 18 }, () => { const th = rnd(-Math.PI, Math.PI), ph = rnd(0.25, 2.4); return { d: dir(th, ph), r: rnd(0.008, 0.026), k: rnd(0.5, 1) }; });
  // the cloth torn to the foam: [theta, phi, radius, the week it starts]
  const tears = [[2.6, 0.55, 0.011, 1], [-1.85, 1.25, 0.013, 2], [0.95, 1.78, 0.011, 3], [-2.75, 2.2, 0.016, 3], [-0.62, 0.72, 0.012, 4], [1.75, 2.0, 0.017, 4]]
    .map(([th, ph, r, from], i) => ({ th: th + rnd(-0.05, 0.05), ph: ph + rnd(-0.04, 0.04), d: dir(th, ph), r, from, ph0: rnd(0, 6.28), k: i }));
  // grey cloth tape: [theta, phi, length, width, angle, the week it starts]; the first over the side tear, one over a split seam at the
  // crown, one at the back of the rim
  const tapes = [[-1.85, 1.22, 0.05, 0.016, 0.5, 2], [0.12, 0.42, 0.055, 0.017, 1.35, 3], [2.85, 2.05, 0.048, 0.016, -0.3, 4]]
    .map(([th, ph, l, w, a, from]) => ({ th, ph, l, w, a, from, c: Math.cos(a), s: Math.sin(a) }));
  // hands that lift it on and off: the temples
  const hands = [-1, 1].map((sd) => ({ th: sd * 1.5, ph: 1.42 }));
  const smudges = Array.from({ length: 10 }, () => ({ d: dir(rnd(-2.5, 2.5), rnd(0.6, 2.2)), r: rnd(0.006, 0.013) }));
  return { stains, tears, tapes, hands, smudges };
}

/** How worn the head is in a week: the tears of the cloth down to the foam, and the tapes over them. */
export function wearOf(seed, stage) {
  const S = Math.max(1, Math.min(4, stage | 0)), F = featuresOf(seed);
  return { tears: F.tears.filter((t) => t.from <= S).length, tapes: F.tapes.filter((t) => t.from <= S).length };
}

/** Where each texel of a sheet lands on the head (direction, the front metres), worked out once per size and kept. */
const GEO = new Map();
function geoOf(W, H, lay) {
  const key = `${W}:${lay.C.join(',')}:${lay.ax}:${lay.ay}:${lay.az}`;
  if (GEO.has(key)) return GEO.get(key);
  const shape = headShape(lay), n = W * H;
  const out = { th: new Float32Array(W), ph: new Float32Array(H), dx: new Float32Array(n), dy: new Float32Array(n), dz: new Float32Array(n), x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), n1: new Float32Array(n), fine: new Float32Array(n), done: new Uint8Array(H) };
  for (let i = 0; i < W; i++) out.th[i] = ((i + 0.5) / W - 0.5) * 2 * Math.PI;
  for (let j = 0; j < H; j++) out.ph[j] = ((j + 0.5) / H) * lay.PHI;
  out.row = (j) => {
    if (out.done[j]) return;
    const ph = out.ph[j], sp = Math.sin(ph), cp = Math.cos(ph);
    for (let i = 0; i < W; i++) {
      const th = out.th[i], q = j * W + i, dx = sp * Math.sin(th), dy = cp, dz = sp * Math.cos(th), r = shape.r(dx, dy, dz);
      out.dx[q] = dx; out.dy[q] = dy; out.dz[q] = dz;
      out.x[q] = lay.C[0] + dx * r; out.y[q] = lay.C[1] + dy * r; out.z[q] = lay.C[2] + dz * r;
      // the cloth's own noise by the place on the head (a fleece, a little uneven in its dye)
      out.n1[q] = fbm(th * 9 + 40, ph * 9, 701) * 0.65 + fbm(dx * 30 + dz * 11, dy * 30, 703) * 0.35;
      out.fine[q] = (vnoise(th * 260, ph * 200, 707) - 0.5) * 0.06 + (hash2(i, j, 709) - 0.5) * 0.04;
    }
    out.done[j] = 1;
  };
  if (GEO.size > 3) GEO.clear();
  GEO.set(key, out);
  return out;
}

/** Paints the head's sheet (front) and the net's (back) for a week, at once. Both canvases are square (512 or 256 px). */
export function paintMaskHi(front, back, stage, seed, lay) {
  const p = maskPainter(front.width, stage, seed, lay);
  p.step(front.width * 2);
  return p.finish(front, back);
}

/**
 * The same painting a few rows at a time (a week painted ahead while the game runs): maskPainter(size, stage, seed, layout) ->
 * { step(rows) -> done, finish(front, back) }. The head's rows first, then the net's.
 */
export function maskPainter(size, stage, seed, lay, { replica = false } = {}) {
  const W = size, H = size;
  const S = Math.max(1, Math.min(4, stage | 0));
  const DUST = [158, 148, 128];                                  // (the replica: the dust of years in a shut room)
  const F = featuresOf(seed);
  const sm = smileOf(lay, S, seed);
  const G = geoOf(W, H, lay);
  const fi = new ImageData(W, H), ni = new ImageData(W, H), fd = fi.data, nd = ni.data;
  const RB = 0.13;                                               // metres per radian on the head, about (the wear's sizes)
  const cloth = [204, 146, 46], discCol = [232, 180, 60];
  const INK = { cheek: [212, 104, 38], brow: [104, 56, 24], eye: [22, 16, 12], line: [92, 34, 22], seam: [92, 62, 22] };
  const fadeS = replica ? 0.16 : 0.07 * (S - 1), dirtS = replica ? 0.06 : 0.05 * (S - 1);
  const stains = replica ? F.stains : F.stains.slice(0, 3 + S * 4), smudges = F.smudges.slice(0, replica ? 3 : S * 2 + 2);
  const tears = replica ? [] : F.tears.filter((t) => t.from <= S).map((t) => ({ ...t, r: t.r * (1 + 0.28 * (S - t.from)) }));
  const tapes = replica ? [] : F.tapes.filter((t) => t.from <= S);
  const px = (2 * Math.PI * 0.12) / W;                           // metres per texel round the head, about
  const aa = Math.max(px, 0.0009);
  let cr = 0, cg = 0, cb = 0;
  const ink = (c, d, f = 1) => { const a = clamp01(0.5 - d / aa) * f; if (a > 0) { cr += (c[0] - cr) * a; cg += (c[1] - cg) * a; cb += (c[2] - cb) * a; } };
  const mul = (k) => { cr *= k; cg *= k; cb *= k; };
  // (the angle between two directions, in metres on the head: chord x RB)
  const far = (q, d) => { const a = G.dx[q] - d[0], b = G.dy[q] - d[1], c = G.dz[q] - d[2]; return Math.sqrt(a * a + b * b + c * c) * RB; };
  const wrap = (a) => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a);
  const SEAMS = [Math.PI, 1.72, -1.72];                         // the cloth's panels meet down the back and behind the ears
  let row = 0;
  function headRow(j) {
    G.row(j);
    const ph = G.ph[j], sp = Math.sin(ph);
    for (let i = 0; i < W; i++) {
      const q = j * W + i, o = q * 4, th = G.th[i], x = G.x[q], y = G.y[q], frontSide = G.z[q] > lay.C[2] + 0.02;
      // ---- holes: the mouth and the eyes go through (alpha 0); the net behind them is the other sheet
      let hole = false;
      if (frontSide) {
        if (sm.open(x, y)) hole = true;
        for (let sd = -1; sd <= 1 && !hole; sd += 2) if (eyeHole(lay, x, y, sd) < 0) hole = true;
      }
      // ---- the cloth: a dyed fleece, darker to the bottom and the rim, faded and dirtier each week
      const n1 = G.n1[q];
      let k = 1 + (n1 - 0.5) * 0.16 + G.fine[q];
      k *= 1 - 0.22 * smooth(1.75, 2.55, ph) - 0.06 * smooth(0.6, 0.0, ph);
      cr = cloth[0] * k; cg = cloth[1] * k; cb = cloth[2] * k;
      // the face's disc: a brighter panel sewn into the front (the ad's sun), its seam round it
      let dd = 1;
      if (frontSide) {
        dd = len(x, y - lay.disc.y) - lay.disc.r;
        if (dd < 0.003) { const a = clamp01(0.5 - dd / aa); cr += (discCol[0] * k - cr) * a; cg += (discCol[1] * k - cg) * a; cb += (discCol[2] * k - cb) * a; }
        if (Math.abs(dd) < 0.0016) mul(0.62); else if (dd > 0.0016 && dd < 0.0032) mul(1.06);
      }
      // the panels' seams down the back and the sides: a dark groove with its stitches
      for (const s0 of SEAMS) {
        const d = Math.abs(wrap(th - s0)) * sp * RB; if (d > 0.004 || ph < 0.12) continue;
        if (d < 0.0011) mul(0.58 + 0.16 * (hash2(Math.floor(ph * RB / 0.004), 3, 5) > 0.5 ? 1 : 0)); else if (d < 0.0024) mul(1.05); else mul(0.94);
      }
      // ---- the ad's face, printed and sewn (felt cheeks, printed brows, a dark rim round the eyes and the mouth: the ad's line)
      if (frontSide && !hole) {
        for (let sd = -1; sd <= 1; sd += 2) {
          if (Math.abs(y - lay.cheekY) < 0.02) ink(INK.cheek, len(x - sd * lay.cheekX, y - lay.cheekY) - lay.cheekR * (1 + (vnoise(Math.atan2(y - lay.cheekY, x - sd * lay.cheekX) * 3, sd, seed) - 0.5) * 0.08), 0.92);
          if (Math.abs(x - sd * lay.eyeX) < 0.03 && Math.abs(y - lay.browY) < 0.01) ink(INK.brow, segment(x, y, sd * (lay.eyeX - 0.013), lay.browY - 0.001, sd * (lay.eyeX + 0.013), lay.browY + 0.002) - 0.0017);
          if (Math.abs(x - sd * lay.eyeX) < 0.03 && Math.abs(y - lay.eyeY) < 0.03) ink(INK.eye, eyeHole(lay, x, y, sd) - 0.0026);
        }
        if (Math.abs(x) < sm.hwM + 0.006 && Math.abs(y - sm.cl(x)) < 0.02) {
          // the ad's thick line round the smile: the distance out of the crescent, roughly
          const hhx = sm.hh(Math.max(-sm.hwM, Math.min(sm.hwM, x))), dv = Math.abs(y - sm.cl(x)) - hhx, dh = Math.abs(x) - sm.hwM;
          ink(INK.line, Math.max(dv, dh) - 0.0028);
        }
      }
      // ---- wear: water stains with a tide line, handling smudges, the hands at the temples, grime round the mouth and the bottom
      for (const st of stains) {
        const d0 = far(q, st.d) / st.r; if (d0 > 1.3) continue;
        const d = d0 * (1 + (vnoise(th * 40, ph * 40, seed + 7) - 0.5) * 0.5);
        if (d < 1.08) { const inside = 1 - smooth(0.6, 1.0, d), rim = smooth(0.82, 0.97, d) * (1 - smooth(0.98, 1.08, d)); const kk = 1 - (0.16 * inside + 0.2 * rim) * st.k * (replica ? 1.5 : 1); cr *= kk; cg *= kk - 0.03 * inside; cb *= kk - 0.06 * inside; }
      }
      for (const m of smudges) { const d = far(q, m.d) / m.r; if (d < 1) mul(1 - 0.14 * (1 - d * d) * (0.6 + 0.4 * vnoise(th * 300, ph * 300, seed + 9))); }
      for (const h of F.hands) {
        const a = wrap(th - h.th) * sp * RB, b = (ph - h.ph) * RB; if (Math.abs(a) > 0.06 || Math.abs(b) > 0.06) continue;
        // a palm and four fingers, smeared
        let m = len(a / 0.028, b / 0.022);
        for (let f = 0; f < 4; f++) m = Math.min(m, len((a - (f - 1.5) * 0.011 * Math.sign(h.th)) / 0.0045, (b + 0.03 + Math.abs(f - 1.5) * 0.004) / 0.014));
        if (m < 1) mul(1 - (0.1 + 0.05 * S) * (1 - m) * (0.6 + 0.4 * vnoise(a * 400, b * 400, seed + 13)));
      }
      if (frontSide && Math.abs(x) < 0.07) { const dm = Math.abs(y - sm.cl(x)) - sm.hh(Math.max(-sm.hwM, Math.min(sm.hwM, x))); if (dm < 0.02 && dm > 0) mul(1 - (0.12 + 0.05 * S) * (1 - dm / 0.02) * (0.5 + 0.5 * n1)); }
      mul(1 - (0.1 + dirtS) * smooth(1.9, 2.5, ph) * (0.6 + 0.4 * n1) - dirtS * 0.6 * smooth(0.4, 0.7, n1));
      // ---- the cloth torn to the foam: pale yellow sponge with its pores, a frayed edge of cloth, a shadow round it
      for (const t of tears) {
        const a = wrap(th - t.th) * sp * RB, b = (ph - t.ph) * RB; if (Math.abs(a) > t.r * 1.8 || Math.abs(b) > t.r * 1.8) continue;
        const ang = Math.atan2(b, a), edge = t.r * (0.72 + 0.22 * Math.sin(ang * 3 + t.ph0) + 0.16 * (vnoise(ang * 4 + t.k * 7, t.k, seed + 21) - 0.5) * 2);
        const rr = len(a * 1.0, b * 1.35);
        if (rr < edge) {
          const pore = hash2(Math.floor(a / 0.0009 + 999), Math.floor(b / 0.0009 + 999), seed + t.k), crumb = vnoise(a * 500, b * 500, seed + 23 + t.k);
          const kk = (0.86 + 0.18 * crumb) * (pore < 0.16 ? 0.62 : 1) * (1 - 0.25 * smooth(0.5, 1, rr / edge));
          cr = 226 * kk * (1 - fadeS * 0.5); cg = 206 * kk * (1 - fadeS * 0.6); cb = 140 * kk * (1 - fadeS);
          if (rr > edge - 0.0013 && vnoise(ang * 60, t.k, seed + 29) > 0.45) { cr = 236; cg = 214; cb = 150; }   // threads of the cloth across the edge
        } else if (rr < edge + 0.0014) mul(0.55); else if (rr < edge + 0.0045) mul(0.9);
      }
      // ---- tape: grey cloth tape, a little shiny along its threads, its edges lifting dark
      for (const t of tapes) {
        const a0 = wrap(th - t.th) * sp * RB, b0 = (ph - t.ph) * RB; if (Math.abs(a0) > t.l || Math.abs(b0) > t.l) continue;
        const u = a0 * t.c + b0 * t.s, v = -a0 * t.s + b0 * t.c;
        const ej = (vnoise(u * 900, t.th * 9, 41) - 0.5) * 0.0018;
        if (Math.abs(u) < t.l / 2 + ej && Math.abs(v) < t.w / 2) {
          const g = (148 + 22 * vnoise(u * 3000, v * 300, 43) + 10 * Math.sin(v * 2600)) * (1 - 0.08 * (S - t.from)) * (Math.abs(v) > t.w / 2 - 0.0012 || Math.abs(u) > t.l / 2 + ej - 0.0012 ? 0.7 : 1);
          cr = g * 0.98; cg = g * 0.97; cb = g * 0.92;
        }
      }
      // ---- the weeks fade the dye toward a dirty grey-ochre
      if (fadeS > 0) { const l = (cr + cg + cb) / 3; cr += (l * 1.02 - cr) * fadeS; cg += (l * 0.98 - cg) * fadeS; cb += (l * 0.84 - cb) * fadeS; }
      // ---- the replica: dust settled on what faces up (thick on the crown, a film on the brow), in drifts; a few specks of mildew low down
      if (replica) {
        const up = G.dy[q], drift = vnoise(th * 30, ph * 30, seed + 71);
        const a = clamp01(smooth(-0.1, 0.85, up) * (0.26 + 0.34 * drift) + 0.1);
        cr += (DUST[0] - cr) * a; cg += (DUST[1] - cg) * a; cb += (DUST[2] - cb) * a;
        if (ph > 1.6 && hash2(Math.floor(th * 260), Math.floor(ph * 200), seed + 73) < 0.012 * smooth(1.6, 2.5, ph) * (vnoise(th * 6, ph * 6, seed + 75) > 0.55 ? 6 : 1)) mul(0.55);
      }
      fd[o] = cr; fd[o + 1] = cg; fd[o + 2] = cb; fd[o + 3] = hole ? 0 : 255;
    }
  }
  // ---- the net: dark mesh, a weave of thread a little lighter than its holes; torn by the week, a pale fringe of broken threads round
  // each tear (it is what keeps his teeth from the dark of the opening at night)
  const eyeTorn = replica ? [false, false] : [S >= 4, S >= 3];                              // [the figure's right eye (x < 0), left (x > 0)]
  const eyeTear = (x, y, sd) => {
    const ex = x - sd * lay.eyeX, ey = y - lay.eyeY + 0.002;
    const ang = Math.atan2(ey, ex), j = (vnoise(ang * 4, sd + 3, seed + 31) - 0.5) * 0.36 + (hash2(Math.floor(ang * 30), sd, seed) - 0.5) * 0.1;
    return ellipse(ex, ey, lay.erx * (0.74 + j * 0.5), lay.ery * (0.7 + j));
  };
  function netRow(j) {
    const y = lay.N0 + (1 - (j + 0.5) / H) * lay.SPAN;
    for (let i = 0; i < W; i++) {
      const x = lay.X0 + ((i + 0.5) / W) * lay.SPAN, o = (j * W + i) * 4;
      const tx = x / 0.0016, ty = y / 0.0016, fx = tx - Math.floor(tx), fy = ty - Math.floor(ty);
      const thread = Math.min(Math.abs(fx - 0.5), Math.abs(fy - 0.5)) < 0.18;
      let k = thread ? 1 : 0.42;
      k *= 0.9 + 0.2 * vnoise(x * 300, y * 300, seed + 51);
      let r = 40 * k, g = 37 * k, b = 33 * k, cut = false, fringe = 0;
      // the mouth's tear
      if (!replica && Math.abs(x) < sm.tw + 0.004) {
        const tp = sm.top(x), bt = sm.bot(x);
        if (tp > bt) {
          if (y < tp && y > bt) cut = true;
          else { const d = Math.min(Math.abs(y - tp), Math.abs(y - bt)); if (d < 0.0016) fringe = 1 - d / 0.0016; }
        }
        // the ends of the tear fray too
        const e0 = x - sm.span[0], e1 = sm.span[1] - x;
        if (!cut && Math.abs(y - sm.cl(x)) < 0.003 && ((e0 < 0 && e0 > -0.002) || (e1 < 0 && e1 > -0.002))) fringe = Math.max(fringe, 0.7);
      }
      // the eyes: a felt spark on the mesh (the ad's highlight); torn by the week
      for (let sd = -1; sd <= 1; sd += 2) {
        if (Math.abs(x - sd * lay.eyeX) > 0.02 || Math.abs(y - lay.eyeY) > 0.025) continue;
        if (len(x - sd * lay.eyeX + 0.0035, y - lay.eyeY - 0.0075) < 0.0033) { r = 228; g = 220; b = 196; }
        if (eyeTorn[sd > 0 ? 1 : 0]) { const d = eyeTear(x, y, sd); if (d < 0) cut = true; else if (d < 0.0016) fringe = Math.max(fringe, 1 - d / 0.0016); }
      }
      if (fringe > 0 && !cut) {
        // broken threads: light where a thread ends, the gaps between them still dark
        const strand = vnoise(x * 1800, y * 600, seed + 61) > 0.38 ? 1 : 0.35;
        const a = fringe * strand; r += (196 - r) * a; g += (186 - g) * a; b += (162 - b) * a;
      }
      if (replica) { const k2 = 1.12 + 0.1 * vnoise(x * 90, y * 90, seed + 77); r *= k2; g *= k2 * 0.98; b *= k2 * 0.94; }   // (grey with dust in its weave)
      nd[o] = r; nd[o + 1] = g; nd[o + 2] = b; nd[o + 3] = cut ? 0 : 255;
    }
  }
  const total = H * 2;
  const doRow = (n) => (n < H ? headRow(n) : netRow(n - H));
  return {
    get done() { return row >= total; },
    step(n) { const end = Math.min(total, row + n); while (row < end) doRow(row++); return row >= total; },
    finish(front, back) {
      while (row < total) doRow(row++);
      front.getContext('2d').putImageData(fi, 0, 0); back.getContext('2d').putImageData(ni, 0, 0);
      return { smile: sm };
    },
  };
}
