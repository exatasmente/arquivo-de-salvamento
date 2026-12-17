// The paint of a customer of the new picture: one texture over the whole body (stage 4, part 4). The clothes are paint, never
// another mesh (the person's decision, 2026-11-15: a change of clothes is a texture over one body): the same garments the
// procedural customer wears (models/customer.js, OUTFITS), read off the very canvases it is dressed with (the chest's 64x64
// pattern, the colours of the sleeves, trousers, belt and shoes), laid over the body by where each texel of the body sits.
//
// The bake (tools/clientes/bake.py) leaves, per base body, three maps of the body's uv layout (mapas-<m|f>.png, stacked):
//   1. the texel's place on the body at rest, in the game's frame: x (R, -0.5..0.5 m), y (G high byte, B low byte, 0..2 m);
//   2. z (R, -0.4..0.4 m), the region (G / 16: head, neck, chest, belly, pelvis, upper arm, forearm, hand, thigh, shin, foot,
//      mouth) and the shade (B * 1.25 / 255: the ambient occlusion with the fine detail of the base's face, hands and feet);
//   3. masks of the face: the lips (R), where a beard grows (G), the scalp under the hair (B).
// The chest's pattern goes round the trunk as it went round the procedural tube: u by the angle (the front at the middle), v from
// the shoulders (row 0, y 1.465) to the waist (row 63, y 1.03). Everything is a function of the look and the seed.
//
//   decodeMaps(bitmap, size) -> maps            (once per base)
//   paintBody(maps, P, out) -> ImageData-like   P: see `paintBody`; out: { size } (the painted size: the maps' or half of them)

const R_HEAD = 1, R_NECK = 2, R_CHEST = 3, R_BELLY = 4, R_PELVIS = 5, R_UARM = 6, R_FARM = 7, R_HAND = 8, R_THIGH = 9, R_SHIN = 10, R_FOOT = 11, R_MOUTH = 12;

/** The three stacked maps of a base, decoded once into typed arrays (the bitmap read as it is: no colour management, no premultiply). */
export function decodeMaps(bitmap) {
  const W = bitmap.width, H = bitmap.height, n = W;
  if (H !== n * 3) throw new Error(`mapas: ${W}x${H} is not three stacked squares`);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0);
  const px = g.getImageData(0, 0, W, H).data;
  const N = n * n;
  const m = { size: n, x: new Float32Array(N), y: new Float32Array(N), z: new Float32Array(N), reg: new Uint8Array(N), sh: new Float32Array(N), lip: new Uint8Array(N), beard: new Uint8Array(N), scalp: new Uint8Array(N) };
  for (let i = 0; i < N; i++) {
    const a = i * 4, b = (i + N) * 4, d = (i + 2 * N) * 4;
    m.x[i] = px[a] / 255 - 0.5;
    m.y[i] = ((px[a + 1] * 256 + px[a + 2]) / 65535) * 2;
    m.z[i] = (px[b] / 255) * 0.8 - 0.4;
    m.reg[i] = px[b + 1] >> 4;
    m.sh[i] = (px[b + 2] / 255) * 1.25;
    m.lip[i] = px[d]; m.beard[i] = px[d + 1]; m.scalp[i] = px[d + 2];
  }
  return m;
}

const hash = (i, s) => { let h = Math.imul(i ^ s, 0x27d4eb2d); h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/**
 * Paints one customer. P = {
 *   seed, skin [r,g,b], hair [r,g,b], scalp: 'hair' | 'skin' | 'half' (bald, buzz), beard: 'none' | 'stubble' | 'full' | 'goatee',
 *   torso: { data (64x64 RGBA of the chest's canvas), top (y where the garment ends at the neck), bottom (y of its hem) } | null,
 *   sleeve: { color, to (y down to which the sleeve covers the arm at rest), cuff? } | null (bare arms),
 *   pants [r,g,b] | null (bare legs: a skirt), pelvis [r,g,b] (what covers the hips), belt [r,g,b] | null, shoe [r,g,b],
 *   lift (a multiplier: the night reads them), legs: { l|r: { top, bottom } } (the trousers' axes, game frame; clientes.json),
 *   neck?: { drop, r } (the collar's opening: how far below the garment's top, and its radius; default 0.03 and 0.082),
 *   shirt?: { shade, collar, buttons, pocket, hem, buckle, neckSkin } (opt-in, for a figure whose shirt has to read as a shirt from
 *     a couple of metres: how much of the body's own shade the cloth keeps (0..1), a collar band round the opening, a placket with
 *     buttons, a pocket on the figure's right, a deeper sleeve hem, a buckle on the belt and the shirt bloused over it, the neck's skin
 *     without grain or the bright of the bare occlusion; nothing of this without the key) }
 * Trousers read as trousers (round 2): a value well apart from the skin's, the side seams, a crease down the front, the fly, the front
 * pockets, the waistband and a deeper hem.
 */
const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
/** The trousers' colour kept apart from the skin (a value close to it reads as bare legs under the paint). */
export function apartFromSkin(pants, skin) {
  const ls = lum(skin), lp = lum(pants), dist = Math.hypot(pants[0] - skin[0], pants[1] - skin[1], pants[2] - skin[2]);
  if (Math.abs(lp - ls) >= 55 && dist >= 80) return pants;
  // darker for a light skin, lighter (toward a cool grey) for a dark one
  if (ls >= 110) { const k = Math.max(0.3, (ls - 60) / Math.max(1, lp)); return pants.map((x) => x * Math.min(k, 0.62)); }
  return pants.map((x, i) => x + ([150, 152, 160][i] - x) * 0.55);
}
export function paintBody(maps, P, out) {
  const n = maps.size, k = Math.max(1, Math.round(n / out.size)), S = Math.floor(n / k);
  const data = new Uint8ClampedArray(S * S * 4);
  const { x: X, y: Y, z: Z, reg: REG, sh: SH, lip: LIP, beard: BEARD, scalp: SCALP } = maps;
  const skin = P.skin, hair = P.hair, lift = P.lift ?? 1;
  const lipC = [skin[0] * 0.8, skin[1] * 0.6, skin[2] * 0.58];       // (a lip a little darker and rosier than the skin, never red)
  const scalpC = P.scalp === 'skin' ? skin : P.scalp === 'half' ? skin.map((v, i) => v + (hair[i] - v) * 0.55) : hair;
  const beardK = { none: 0, stubble: 0.4, full: 0.8, goatee: 0.8 }[P.beard] ?? 0;
  const F = P.face ?? null;                                       // the face's heights (game frame): { mouth, nose }
  const T = P.torso, td = T?.data, top = T?.top ?? 1.465, bot = T?.bottom ?? 1.03;
  const sl = P.sleeve, pants = P.pants ? apartFromSkin(P.pants, skin) : null, pelvis = P.pelvis ? (P.pants ? apartFromSkin(P.pelvis, skin) : P.pelvis) : pants ?? skin;
  const belt = P.belt, shoe = P.shoe, legs = P.legs;
  // the trousers' details: k multiplies the cloth's colour (seams darker, the crease lighter); x, y, z of the texel at rest
  const trouserLines = (x, y, z) => {
    let k = 1;
    if (y < 0.13) k *= y < 0.122 ? 0.8 : 0.66;                                  // the hem, its stitch
    if (legs && y < 0.86) {
      const L = x > 0 ? legs.l : legs.r, t = Math.max(0, Math.min(1, (L.top[1] - y) / (L.top[1] - L.bottom[1])));
      const ax = L.top[0] + (L.bottom[0] - L.top[0]) * t, az = L.top[2] + (L.bottom[2] - L.top[2]) * t;
      const th = Math.atan2((x - ax) * Math.sign(x || 1), z - az);              // 0 at the front, +pi/2 at the outer side
      if (Math.abs(th - Math.PI / 2) < 0.07) k *= 0.62;                          // the side seam
      else if (Math.abs(th) < 0.05 && y > 0.16) k *= 1.12;                       // the crease
    }
    if (z > 0 && y > 0.84 && y < 0.975) {
      const ax = Math.abs(x);
      if (Math.abs(ax - 0.016) < 0.0035 && y > 0.87) k *= 0.62;                 // the fly's stitch
      if (ax < 0.004 && y < 0.9) k *= 0.7;                                       // the seam down to the crotch
      // the front pockets: a slant from the waistband to the side
      const px = 0.085 + (0.975 - y) * 0.55;
      if (Math.abs(ax - px) < 0.005 && y > 0.885) k *= 0.6;
    }
    if (y > 0.972 && y < 1.0) k *= y > 0.996 || y < 0.976 ? 0.7 : 0.9;          // the waistband
    return k;
  };
  // the shirt's marks (P.shirt): k multiplies the cloth's colour, or a colour replaces it (a button, the buckle); null: nothing here
  const SH2 = P.shirt ?? null, nR = P.neck?.r ?? 0.082;
  const shirtMark = (x, y, z) => {
    const ax = Math.abs(x), front = z > 0.015;
    // the collar, buttoned up (P.neck with a negative drop: the shirt goes up the neck): a stand round the neck with a dark top edge,
    // and in front its two points lying on the chest, outlined
    if (SH2.collar) {
      const cTop = top - (P.neck?.drop ?? 0.03);
      if (y > top - 0.004 && y <= cTop) return y > cTop - 0.006 ? { k: 0.5 } : { k: 0.84 };
      if (front && y <= top && y > top - 0.075) {
        const sx = Math.sign(x || 1), px = ax, py = y - top;      // the figure's side of the point, mirrored to +x
        // the point's triangle: from the neck's front (0.006, 0) out to (0.062, 0) and down to (0.036, -0.068)
        const A = [0.006, 0], B = [0.062, 0], C = [0.036, -0.068];
        const edge = (P0, P1) => { const ex = P1[0] - P0[0], ey = P1[1] - P0[1], l = Math.hypot(ex, ey); return ((px - P0[0]) * ey - (py - P0[1]) * ex) / l; };
        const e1 = edge(A, B), e2 = edge(B, C), e3 = edge(C, A), side = Math.sign(e1 + e2 + e3) || 1;
        const d = Math.min(e1 * side, e2 * side, e3 * side);
        if (d >= 0) return d < 0.0045 && e1 * side > 0.0045 ? { k: 0.5 } : { k: 0.9 + 0 * sx };
      }
    }
    // the seams: across the shoulders at the back (the yoke) and down each side
    if (SH2.collar) {
      const ang = Math.atan2(x, z + 0.02);
      if (z < -0.02 && Math.abs(y - (top - 0.075)) < 0.0028) return { k: 0.6 };
      if (Math.abs(Math.abs(ang) - Math.PI / 2) < 0.045 && y < top - 0.05) return { k: 0.62 };
      // the cloth gathers into the belt: soft folds over the hips, front and back
      if (y > 1.03 && y < 1.13) { const f = Math.sin(ang * 9 + y * 40); if (f > 0.6) return { k: 1 - 0.16 * (f - 0.6) / 0.4 * (1.13 - y) / 0.1 }; }
    }
    if (front && SH2.buttons && y > bot && y < top - 0.04) {
      // the placket: a strip down the middle with a seam on each side, and its buttons
      const by = top - 0.075, step = 0.072, n = Math.round((by - y) / step), yb = by - n * step;
      if (n >= 0 && yb > bot + 0.025 && Math.hypot(x, y - yb) < 0.0062) return Math.hypot(x, y - yb) > 0.0042 ? { k: 0.45 } : { c: [204, 194, 160] };
      if (ax > 0.0105 && ax < 0.0155) return { k: 0.58 };
      if (ax <= 0.0105) return { k: 0.93 };
    }
    if (front && SH2.pocket && x < -0.035 && x > -0.11 && y < top - 0.1 && y > top - 0.2) {
      // the pocket on the figure's right (the badge is on the other side): its outline and the flap
      const e = Math.min(x + 0.11, -0.035 - x, top - 0.1 - y, y - (top - 0.2));
      if (e < 0.005) return { k: 0.52 };
      if (Math.abs(y - (top - 0.128)) < 0.0025) return { k: 0.6 };
      return { k: y > top - 0.128 ? 0.9 : 0.97 };
    }
    // the shirt bloused over the belt
    if (SH2.buckle && y > 1.017 && y < 1.034) return { k: 0.72 + 0.28 * ((y - 1.017) / 0.017) };
    return null;
  };
  const seed = (P.seed | 0) * 7919 + 13;
  const col = [0, 0, 0];
  const set = (c) => { col[0] = c[0]; col[1] = c[1]; col[2] = c[2]; };
  const torsoAt = (x, y, z) => {
    // round the trunk: the front (x 0, z > 0) at u 0.5, the figure's left (+x) to the right of it, as on the procedural tube
    const u = (Math.atan2(x, z + 0.02) + Math.PI) / (2 * Math.PI);
    const v = Math.max(0, Math.min(63, Math.floor(((top - y) / (top - Math.max(1.03, bot))) * 64)));
    const pr = T.print;
    if (pr && Math.abs(u - 0.5) < pr.half && y < pr.from) {
      const fu = u * 170, fv = y * 90, dot = (Math.floor(fv) % 2 ? (fu + 0.5) % 1 : fu % 1) < 0.4 && fv % 1 < 0.42;
      const c = dot ? pr.dot : pr.ground; col[0] = c[0]; col[1] = c[1]; col[2] = c[2];
      return;
    }
    const a = (v * 64 + Math.min(63, Math.floor(u * 64))) * 4;
    col[0] = td[a]; col[1] = td[a + 1]; col[2] = td[a + 2];
  };
  const markShirt = (x, y, z) => { const m = shirtMark(x, y, z); if (!m) return; if (m.c) set(m.c); else for (let c = 0; c < 3; c++) col[c] *= m.k; };
  // the belt; with P.shirt.buckle a dull buckle in front and a lighter stitch along its edges
  const setBelt = (x, y, z) => {
    set(belt);
    if (!SH2?.buckle) return;
    if (z > 0.015 && Math.abs(x) < 0.024) { const inner = Math.abs(x) < 0.013 && Math.abs(y - 1.0) < 0.0075; if (!inner) set([150, 138, 104]); return; }
    if (Math.abs(y - 0.9885) < 0.0015 || Math.abs(y - 1.0115) < 0.0015) for (let c = 0; c < 3; c++) col[c] *= 1.9;
  };
  for (let yy = 0; yy < S; yy++) for (let xx = 0; xx < S; xx++) {
    const i = (yy * k) * n + xx * k, o = (yy * S + xx) * 4;
    const r = REG[i];
    if (!r) { data[o] = skin[0] * 0.6; data[o + 1] = skin[1] * 0.6; data[o + 2] = skin[2] * 0.6; data[o + 3] = 255; continue; }
    const x = X[i], y = Y[i], z = Z[i];
    let grain = 0.035, cloth = false;
    set(skin);
    if (r === R_HEAD) {
      const sc = SCALP[i] / 255, be = (BEARD[i] / 255) * beardK, li = LIP[i] / 255;
      if (li > 0) for (let c = 0; c < 3; c++) col[c] += (lipC[c] - col[c]) * li * 0.7;
      if (be > 0) {
        // a goatee: the chin under the lips and a moustache over them, nothing on the cheeks
        let shape = 1;
        if (P.beard === 'goatee' && F) {
          const ax = Math.abs(x), chin = y < F.mouth - 0.006 && ax < 0.03, tache = y > F.mouth + 0.003 && y < F.nose - 0.01 && ax < 0.034 - (y - F.mouth) * 0.2;
          shape = chin ? smooth(0.03, 0.022, ax) : tache ? 0.9 : 0;
        }
        const dots = P.beard === 'stubble' ? (hash(i, seed) < 0.55 ? 1 : 0.3) : 0.82 + hash(i, seed) * 0.18;
        const kk = be * shape * dots;
        for (let c = 0; c < 3; c++) col[c] += (hair[c] * 0.95 + skin[c] * 0.05 - col[c]) * kk;
      }
      if (sc > 0 && P.scalp !== 'skin') for (let c = 0; c < 3; c++) col[c] += (scalpC[c] - col[c]) * sc;
      grain = 0.02;
    } else if (r === R_MOUTH) { const v = (skin[0] + skin[1] + skin[2]) / 3; col[0] = v * 0.2; col[1] = v * 0.17; col[2] = v * 0.16; grain = 0; }
    else if (r === R_NECK || r === R_CHEST || r === R_BELLY || (r === R_PELVIS && y > 0.97)) {
      // the garment covers the trunk and the tops of the shoulders, all but a round opening for the neck
      const neckHole = y > top - (P.neck?.drop ?? 0.03) && Math.hypot(x, (z + 0.02) * 1.15) < (P.neck?.r ?? 0.082);
      if (td && !neckHole && y >= bot) { torsoAt(x, Math.min(y, top - 0.001), z); cloth = true; if (SH2) markShirt(x, y, z); }
      else if (td && y >= bot) { /* the neck: skin */ if (SH2?.neckSkin) grain = -1; }
      else if (r !== R_NECK) { set(pelvis); cloth = true; if (pants) { const k = trouserLines(x, y, z); for (let c = 0; c < 3; c++) col[c] *= k; } }
      if (belt && y > 0.985 && y < 1.015 && !(td && bot < 0.985)) { setBelt(x, y, z); cloth = true; }
    } else if (r === R_PELVIS) {
      if (td && y >= bot) { torsoAt(x, y, z); cloth = true; if (SH2) markShirt(x, y, z); } else { set(pelvis); cloth = true; if (pants) { const k = trouserLines(x, y, z); for (let c = 0; c < 3; c++) col[c] *= k; } }
      if (belt && y > 0.985 && y < 1.015 && !(td && bot < 0.985)) { setBelt(x, y, z); cloth = true; }
    } else if (r === R_UARM || r === R_FARM) {
      if (sl && y >= sl.to) {
        set(sl.color); cloth = true;
        if (sl.cuff && y < sl.to + 0.02) for (let c = 0; c < 3; c++) col[c] *= 0.8;
        else if (!sl.cuff && SH2?.hem && y < sl.to + 0.026) for (let c = 0; c < 3; c++) col[c] *= y > sl.to + 0.02 ? 0.5 : 0.8;   // a turned-up hem and its stitch
        else if (!sl.cuff && y < sl.to + 0.012) for (let c = 0; c < 3; c++) col[c] *= 0.72;   // the hem of a short sleeve
      }
    } else if (r === R_THIGH || r === R_SHIN) {
      if (pants) { set(pants); cloth = true; const k = trouserLines(x, y, z); for (let c = 0; c < 3; c++) col[c] *= k; }
    } else if (r === R_FOOT) {
      if (y < 0.105 || !pants) { set(shoe); cloth = true; grain = 0.05; if (y > 0.088 && pants) for (let c = 0; c < 3; c++) col[c] *= 0.75; } else { set(pants); cloth = true; for (let c = 0; c < 3; c++) col[c] *= 0.8; }
    }
    // cloth hangs over the hollows of the body: half the occlusion of the bare body, so a shirt or trousers do not show what is under them
    // (and on the chest and belly a quarter: a blouse over a bust shows cloth, not the shape under it)
    let ao = cloth && (r === R_CHEST || r === R_BELLY) ? 0.75 + 0.25 * Math.min(1.1, SH[i]) : cloth ? 0.5 + 0.5 * Math.min(1.1, SH[i]) : SH[i];
    if (SH2 && cloth && r !== R_THIGH && r !== R_SHIN && r !== R_FOOT) ao = 1 - (SH2.shade ?? 0.25) * (1 - Math.min(1.05, SH[i]));
    if (grain < 0) { ao = Math.min(0.92, 0.55 + 0.4 * SH[i]); grain = 0; }  // (P.shirt.neckSkin: the neck flat, no grain, never brighter than the face)
    let s = ao * lift * (1 + (hash(i, seed + 1) - 0.5) * 2 * grain);
    if (cloth) s *= 0.97 + 0.03 * Math.sin(y * 90 + x * 13);           // a faint weave
    data[o] = col[0] * s; data[o + 1] = col[1] * s; data[o + 2] = col[2] * s; data[o + 3] = 255;
  }
  return { data, width: S, height: S };
}
