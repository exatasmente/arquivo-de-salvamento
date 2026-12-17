// The punch card corridor (space B): a staff corridor, beige, of tiles and fluorescent tubes, built far from the station (in the empty ground
// north of it, inside the player's walkable square) and shown only while the player is in it. One SEGMENT of 24 m: the wall with the door the
// player came in by at its start, the inner 23.8 m, and at its end the same wall and the same door again. The "it repeats" is a teleport from the
// far door to the start, with no new scenery: a second copy of the segment stands right behind the far door, so that what is seen through it is
// the start again (its card already one hour on), and crossing it lands the player at the same spot of the first copy.
//
// Two layers, as the store of stage 4: the procedural shell (boxes and planes with tiny canvas textures, the 1998 mode) and the baked models of
// the new picture (tools/liminar-corredor/, assets/liminar-corredor/*.glb), switched by visibility only. What moves or changes stays the game's own
// in both pictures: the card in the punch clock and its display, the wall clock's hands, the Sun's poster, the door leaves, the tubes' glow, the
// mural. The .glb files are fetched only when the corridor is first built in the new picture; if any fails, the procedural shell stays.
//
// Also here: the STUB that the stockroom door shows when the corridor is armed (a few metres of the same corridor behind the door frame, ending in
// a painted view of the rest), so that the other side is seen before the door is crossed.
//
// Everything is a function of its arguments: no clock, no unseeded random.
import { paintSol, canvasTexture, mulberry32 } from '../paint.js';

export const SEG = 24;                 // the period of the corridor (inner length + one wall)
export const WT = 0.2;                 // wall thickness
export const INNER = SEG - WT;         // 23.8 m
export const X0 = 44;                  // the inner start of the first copy (x); x grows down the corridor
export const ZC = 52;                  // the corridor's axis (z): north of the station's ground (it ends at z 40)
export const HW = 1.3;                 // half width (2.6 m)
export const H = 2.8;                  // height
export const DOOR_W = 1.0, DOOR_H = 2.1;
export const LAMPS = [2, 6, 10, 14, 18, 22];          // the tubes, metres from the segment's start
export const PAINTED = [[6, 1], [12, 1], [18, 1], [4, -1], [11, -1], [20, -1]];   // the doors that never open: [x along, side (+1 north, -1 south)]
export const PUNCH = { x: 1.35, side: 1 }, RACK = { x: 2.15, side: 1 }, POSTER = { x: 8.2, side: -1 }, MURAL = { x: 14.6, side: -1 };
/** The corridor's area (world.areas while the player is in it): low danger, its own footsteps. */
export const AREA = { id: 'corredor', min: [X0 - WT - 0.1, 0, ZC - HW - 0.05], max: [X0 + 2 * SEG, H, ZC + HW + 0.05], perigo: 'baixo' };
/** The models of the new picture (assets/liminar-corredor/<name>.glb). */
export const GLB = ['corredor', 'relogio-ponto', 'rack-cartoes', 'relogio-parede', 'porta-pintada'];

const pad = (n) => String(((n % 24) + 24) % 24).padStart(2, '0');

// ---------------------------------------------------------------------------------------------------------- the painted textures (1998)
function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function noise(g, w, h, R, amt, alpha = 1) {
  const id = g.getImageData(0, 0, w, h), d = id.data;
  for (let i = 0; i < w * h; i++) { const k = 1 + (R() - 0.5) * amt; for (let j = 0; j < 3; j++) d[i * 4 + j] = Math.max(0, Math.min(255, d[i * 4 + j] * k)); d[i * 4 + 3] = 255 * alpha; }
  g.putImageData(id, 0, 0);
}
const PAINT = {
  // linoleum: 2 x 2 squares of 60 cm, beige and a slightly darker beige, worn speckle (one repeat is 1.2 m)
  piso(R) { const [c, g] = cnv(64, 64); for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#b8a684' : '#c9b893'; g.fillRect(i * 32, j * 32, 32, 32); } noise(g, 64, 64, R, 0.16); g.fillStyle = 'rgba(70,60,40,0.35)'; for (let k = 0; k < 2; k++) { g.fillRect(k * 32, 0, 1, 64); g.fillRect(0, k * 32, 64, 1); } return c; },
  // a wall: 2 m along by 2.8 m high: the skirting, the white tiles to 1.2 m, a green stripe, the beige paint above
  parede(R) {
    const [c, g] = cnv(64, 128), y = (m) => Math.round(128 - (m / H) * 128);
    g.fillStyle = '#c7b48c'; g.fillRect(0, 0, 64, 128);
    g.fillStyle = '#d9d6c8'; g.fillRect(0, y(1.2), 64, y(0.1) - y(1.2));
    noise(g, 64, 128, R, 0.08);
    g.fillStyle = 'rgba(120,116,100,0.55)'; for (let k = 0; k <= 64; k += 5) g.fillRect(k, y(1.2), 1, y(0.1) - y(1.2));
    for (let m = 0.1; m < 1.2; m += 0.15) g.fillRect(0, y(m), 64, 1);
    g.fillStyle = '#3f5a44'; g.fillRect(0, y(1.26), 64, y(1.2) - y(1.26));
    g.fillStyle = '#4a3a2a'; g.fillRect(0, y(0.1), 64, 128 - y(0.1));
    g.fillStyle = 'rgba(60,48,30,0.25)'; for (let k = 0; k < 5; k++) g.fillRect((R() * 64) | 0, y(1.3 + R() * 1.2), 1, 6 + ((R() * 10) | 0));
    return c;
  },
  // acoustic ceiling tiles of 60 cm
  teto(R) { const [c, g] = cnv(32, 32); g.fillStyle = '#cfccc0'; g.fillRect(0, 0, 32, 32); noise(g, 32, 32, R, 0.12); g.fillStyle = '#8d8a80'; g.fillRect(0, 0, 32, 1); g.fillRect(0, 0, 1, 32); for (let k = 0; k < 18; k++) { g.fillStyle = 'rgba(80,76,66,0.4)'; g.fillRect((R() * 32) | 0, (R() * 32) | 0, 1, 1); } return c; },
  // a painted door that never opens
  pintada(R) { const [c, g] = cnv(32, 64); g.fillStyle = '#9a947f'; g.fillRect(0, 0, 32, 64); noise(g, 32, 64, R, 0.1); g.fillStyle = 'rgba(40,36,30,0.5)'; g.fillRect(3, 4, 26, 1); g.fillRect(3, 30, 26, 1); g.fillRect(3, 34, 26, 1); g.fillRect(3, 60, 26, 1); g.fillStyle = '#6b6658'; g.fillRect(24, 31, 4, 3); g.fillStyle = '#d8d2bd'; g.fillRect(8, 10, 16, 6); g.fillStyle = '#5a5446'; g.fillRect(10, 12, 12, 1); g.fillRect(10, 14, 8, 1); g.fillStyle = 'rgba(30,26,20,0.5)'; g.fillRect(0, 56, 32, 8); return c; },
  // the door the player came in by: the stockroom's metal door, with the Sun's sticker
  folha(R) { const [c, g] = cnv(32, 64); g.fillStyle = '#7d8584'; g.fillRect(0, 0, 32, 64); noise(g, 32, 64, R, 0.12); g.fillStyle = '#5c6362'; g.fillRect(2, 2, 28, 1); g.fillRect(2, 61, 28, 1); g.fillStyle = '#3c4140'; g.fillRect(24, 30, 5, 3); const [s, sg] = cnv(32, 32); paintSol(sg, 32, 0.2); g.drawImage(s, 8, 12, 14, 14); g.fillStyle = 'rgba(30,26,20,0.45)'; g.fillRect(0, 57, 32, 7); return c; },
  moldura(R) { const [c, g] = cnv(16, 16); g.fillStyle = '#5d5444'; g.fillRect(0, 0, 16, 16); noise(g, 16, 16, R, 0.14); return c; },
  metal(R) { const [c, g] = cnv(16, 16); g.fillStyle = '#c2b89b'; g.fillRect(0, 0, 16, 16); noise(g, 16, 16, R, 0.1); return c; },
};

/** The Sun's poster of the corridor (the staff's: no slogan of the shop). */
function paintPoster(g, w, h) {
  g.fillStyle = '#d6aa54'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#6e4a2c'; g.fillRect(0, 0, w, 2); g.fillRect(0, h - 2, w, 2); g.fillRect(0, 0, 2, h); g.fillRect(w - 2, 0, 2, h);
  const [s, sg] = cnv(64, 64); paintSol(sg, 64, 0.35); g.drawImage(s, (w - 44) / 2, 6, 44, 44);
  g.fillStyle = '#46240f'; g.font = 'bold 8px monospace'; g.textAlign = 'center'; g.textBaseline = 'top';
  g.fillText('BATA O PONTO', w / 2, 54); g.fillText('SORRINDO', w / 2, 64);
}
/** The mural: "FUNCIONÁRIO DO MÊS", a frame with no face in it, a blank name plate. */
function paintMural(g, w, h) {
  g.fillStyle = '#7a5a3a'; g.fillRect(0, 0, w, h); g.fillStyle = '#e4dcc4'; g.fillRect(3, 3, w - 6, h - 6);
  g.fillStyle = '#3a2a1a'; g.font = 'bold 8px monospace'; g.textAlign = 'center'; g.textBaseline = 'top'; g.fillText('FUNCIONÁRIO', w / 2, 6); g.fillText('DO MÊS', w / 2, 15);
  g.fillStyle = '#8a8270'; g.fillRect(w / 2 - 14, 26, 28, 30); g.fillStyle = '#b3ab96'; g.fillRect(w / 2 - 12, 28, 24, 26);
  g.fillStyle = '#9b937e'; g.beginPath(); g.ellipse(w / 2, 46, 9, 8, 0, Math.PI, 0); g.fill(); g.beginPath(); g.ellipse(w / 2, 37, 5, 6, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#c9b48a'; g.fillRect(w / 2 - 16, 59, 32, 4);
}
/** The wall clock's face: twelve big numerals (12 at the top), the minute ticks. */
function paintClockFace(g, n) {
  g.fillStyle = '#ece4cc'; g.fillRect(0, 0, n, n);
  const c = n / 2;
  g.fillStyle = '#1c1a16';
  for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2, r0 = i % 5 ? n * 0.44 : n * 0.41; g.save(); g.translate(c, c); g.rotate(a); g.fillRect(-0.6, -n * 0.47, 1.2, n * 0.47 - r0); g.restore(); }
  g.font = `bold ${Math.round(n * 0.14)}px monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 1; i <= 12; i++) { const a = i / 12 * Math.PI * 2; g.fillText(String(i), c + Math.sin(a) * n * 0.33, c - Math.cos(a) * n * 0.33 + 1); }
}
/** The punch card ("H."): the rows stamped tonight, the last one big: the hour the card is at. */
function paintCard(g, w, h, hour, name) {
  g.fillStyle = '#efe6cc'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#b9442c'; g.fillRect(0, 9, w, 1); g.fillStyle = '#7d7462';
  for (let y = 22; y < h - 4; y += 9) g.fillRect(2, y, w - 4, 1);
  g.fillStyle = '#2a241c'; g.font = 'bold 8px monospace'; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(name, 3, 1);
  g.font = '7px monospace'; g.fillText('ENT 22:58', 3, 12);
  g.font = 'bold 20px monospace'; g.textAlign = 'center'; g.fillStyle = '#7a1a10'; g.fillText(`${pad(hour)}:00`, w / 2, h - 30);
}
function paintDigits(g, w, h, hour) {
  g.fillStyle = '#12100c'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#e37a2a'; g.font = `bold ${h - 4}px monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(`${pad(hour)}:00`, w / 2, h / 2 + 1);
}
/** What the stub ends in: the rest of the corridor in one-point perspective, as seen from the stockroom's door (128 x 256). */
function paintVista(g, w, h, R) {
  const vx = w / 2, vy = h * 0.6;                          // the eye at 1.65 m of 2.8: the vanishing point a little low
  g.fillStyle = '#c7b48c'; g.fillRect(0, 0, w, h);
  const far = 0.13;                                          // the far end's size, as a part of the near frame
  const fx0 = vx - w / 2 * far, fx1 = vx + w / 2 * far, fy0 = vy - vy * far, fy1 = vy + (h - vy) * far;
  const poly = (pts, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(...pts[0]); for (const p of pts.slice(1)) g.lineTo(...p); g.closePath(); g.fill(); };
  poly([[0, 0], [w, 0], [fx1, fy0], [fx0, fy0]], '#bdb9ad');                 // ceiling
  poly([[0, h], [w, h], [fx1, fy1], [fx0, fy1]], '#b3a07c');                 // floor
  poly([[0, 0], [fx0, fy0], [fx0, fy1], [0, h]], '#c2ae86');                 // left wall
  poly([[w, 0], [fx1, fy0], [fx1, fy1], [w, h]], '#bba881');                 // right wall
  const tile = 1.2 / H, stripe = 1.26 / H;
  const lerp = (a, b, k) => a + (b - a) * k, yAt = (side, m, k) => lerp(side === 'top' ? 0 : h, side === 'top' ? fy0 : fy1, k);
  for (const [x0, x1] of [[0, fx0], [w, fx1]]) {                            // the tile band and its stripe on both walls
    const yy = (m, k) => lerp(h - m * h, fy1 - m * (fy1 - fy0), k);
    poly([[x0, yy(0.04, 0)], [x1, yy(0.04, 1)], [x1, yy(tile, 1)], [x0, yy(tile, 0)]], '#d6d2c2');
    poly([[x0, yy(tile, 0)], [x1, yy(tile, 1)], [x1, yy(stripe, 1)], [x0, yy(stripe, 0)]], '#3f5a44');
    poly([[x0, h], [x1, fy1], [x1, yy(0.035, 1)], [x0, yy(0.035, 0)]], '#4a3a2a');
  }
  void yAt;
  for (let i = 0; i < 7; i++) {                                              // the tubes, receding
    const k0 = 1 - 1 / (1 + i * 0.55), k1 = 1 - 1 / (1 + i * 0.55 + 0.18);
    const y0 = lerp(0, fy0, k0), y1 = lerp(0, fy0, k1), hx0 = lerp(w * 0.09, w * 0.09 * far, k0), hx1 = lerp(w * 0.09, w * 0.09 * far, k1);
    poly([[vx - hx0, y0], [vx + hx0, y0], [vx + hx1, y1], [vx - hx1, y1]], '#f4f6e4');
  }
  for (const [k, side] of [[0.35, 0], [0.6, 1], [0.78, 0]]) {               // the painted doors along the walls
    const xa = side ? lerp(w, fx1, k) : lerp(0, fx0, k), xb = side ? lerp(w, fx1, k + 0.08) : lerp(0, fx0, k + 0.08);
    const ya = lerp(h, fy1, k), yb = lerp(h, fy1, k + 0.08), ta = lerp(h - 0.75 * h, fy1 - 0.75 * (fy1 - fy0), k), tb = lerp(h - 0.75 * h, fy1 - 0.75 * (fy1 - fy0), k + 0.08);
    poly([[xa, ya], [xb, yb], [xb, tb], [xa, ta]], '#9a947f');
  }
  poly([[fx0, fy0], [fx1, fy0], [fx1, fy1], [fx0, fy1]], '#c2b089');         // the far wall, its door and the clock above it
  g.fillStyle = '#7d8584'; g.fillRect(vx - (fx1 - fx0) * 0.2, fy1 - (fy1 - fy0) * 0.75, (fx1 - fx0) * 0.4, (fy1 - fy0) * 0.75);
  g.fillStyle = '#ece4cc'; g.beginPath(); g.arc(vx, fy0 + (fy1 - fy0) * 0.12, 1.6, 0, 7); g.fill();
  noise(g, w, h, R, 0.07);
}

// ---------------------------------------------------------------------------------------------------------- the builder
/**
 * Builds the corridor once (two copies of the segment and the wall that closes the second) and returns its handles. Nothing is added to the
 * shared lists here: the space (systems/liminar/space-b.js) adds the colliders and the lights through the attach when the player goes in.
 */
export function buildCorridor(r, { seed = 1 } = {}) {
  const T = r.THREE;
  const root = new T.Group(); root.name = 'liminar-corredor'; root.visible = false;
  const proc = new T.Group(); proc.name = 'corredor-1998'; root.add(proc);         // what the models replace
  const dyn = new T.Group(); dyn.name = 'corredor-vivo'; root.add(dyn);            // what changes, in both pictures
  const modern = new T.Group(); modern.name = 'corredor-modelos'; modern.visible = false; root.add(modern);
  const R = mulberry32(seed * 977 + 1515);
  const texOf = {}; const t = (name) => (texOf[name] ??= canvasTexture(r, PAINT[name](mulberry32(name.length * 131 + 7)), true));
  const M = {
    piso: r.mat('#ffffff', { map: t('piso') }), parede: r.mat('#ffffff', { map: t('parede') }), teto: r.mat('#ffffff', { map: t('teto'), emissive: 0.12 }),
    pintada: r.mat('#ffffff', { map: t('pintada') }), moldura: r.mat('#ffffff', { map: t('moldura') }), metal: r.mat('#ffffff', { map: t('metal') }),
    folha: r.mat('#ffffff', { map: t('folha') }), escuro: r.mat('#2a2620'), tubo: r.glow('#eef2dc', { fogged: 0.35 }),
    caixa: r.mat('#c9bb98'), papel: r.mat('#e8dfc4'), preto: r.mat('#161412'),
  };
  // merged by material: each part { geo, matrix }; one mesh per material in the end
  const buckets = new Map();
  const put = (mat, geo, x, y, z, ry = 0, rx = 0) => {
    const m = new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, 0, 'YXZ')), new T.Vector3(1, 1, 1));
    if (!buckets.has(mat)) buckets.set(mat, []);
    buckets.get(mat).push({ geo, matrix: m });
  };
  /** A plane w x h whose texture repeats every (ru, rv) metres; u0 shifts the repeat (walls keep their pattern continuous along x). */
  const plane = (w, h, ru, rv, u0 = 0, v0 = 0) => {
    const g = new T.PlaneGeometry(w, h); const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * w / ru, v0 + uv.getY(i) * h / rv);
    return g;
  };
  const box = (w, h, d) => new T.BoxGeometry(w, h, d);

  /** One segment's shell, its start wall at x0 - WT .. x0 (with the doorway) and its inner 23.8 m. */
  function shell(x0) {
    const L = INNER + WT, cx = x0 - WT + L / 2;
    put(M.piso, plane(L, 2 * HW, 1.2, 1.2), cx, 0, ZC, 0, -Math.PI / 2);
    put(M.teto, plane(L, 2 * HW, 0.6, 0.6), cx, H, ZC, 0, Math.PI / 2);
    put(M.parede, plane(L, H, 2, H, (x0 - WT) / 2), cx, H / 2, ZC + HW, Math.PI);       // north wall, facing -z
    put(M.parede, plane(L, H, 2, H, (x0 - WT) / 2), cx, H / 2, ZC - HW, 0);             // south wall, facing +z
    // the start wall, both faces, with the doorway (z ZC-0.5..ZC+0.5, y 0..2.1)
    for (const [face, ry] of [[x0, Math.PI / 2], [x0 - WT, -Math.PI / 2]]) {
      const side = HW - DOOR_W / 2;
      put(M.parede, plane(side, H, 2, H), face, H / 2, ZC + DOOR_W / 2 + side / 2, ry);
      put(M.parede, plane(side, H, 2, H), face, H / 2, ZC - DOOR_W / 2 - side / 2, ry);
      put(M.parede, plane(DOOR_W, H - DOOR_H, 2, H, 0, DOOR_H / H), face, DOOR_H + (H - DOOR_H) / 2, ZC, ry);
    }
    // the doorway's reveal and its frame (both faces)
    put(M.moldura, box(WT + 0.06, 0.08, DOOR_W + 0.16), x0 - WT / 2, DOOR_H + 0.04, ZC);
    for (const s of [-1, 1]) put(M.moldura, box(WT + 0.06, DOOR_H, 0.08), x0 - WT / 2, DOOR_H / 2, ZC + s * (DOOR_W / 2 + 0.04));
    // the tubes' housings (the glow is in `dyn`)
    for (const a of LAMPS) put(M.metal, box(1.3, 0.06, 0.3), x0 + a, H - 0.03, ZC);
    // the painted doors: a leaf flush with the wall and its frame
    for (const [a, s] of PAINTED) {
      const z = ZC + s * (HW - 0.012), ry = s > 0 ? Math.PI : 0;
      put(M.pintada, plane(0.9, 2.05, 0.9, 2.05), x0 + a, 1.025, z - s * 0.004, ry);
      put(M.moldura, box(1.04, 0.06, 0.05), x0 + a, 2.08, z);
      for (const e of [-1, 1]) put(M.moldura, box(0.06, 2.1, 0.05), x0 + a + e * 0.49, 1.05, z);
    }
    // the punch clock and the rack (their bodies; the card and the display are in `dyn`)
    const zN = ZC + HW;
    put(M.caixa, box(0.34, 0.44, 0.2), x0 + PUNCH.x, 1.36, zN - 0.1);
    put(M.preto, box(0.24, 0.03, 0.06), x0 + PUNCH.x, 1.595, zN - 0.12);
    put(M.metal, box(0.5, 0.62, 0.05), x0 + RACK.x, 1.35, zN - 0.025);
    for (let i = 0; i < 8; i++) { const col = i % 2, row = (i / 2) | 0; put(M.papel, box(0.16, 0.2, 0.01), x0 + RACK.x - 0.12 + col * 0.24, 1.55 - row * 0.14, zN - 0.055); }
    // the wall clock's body, on the far wall (the next copy's start wall), above the door
    const cl = new T.CylinderGeometry(0.29, 0.29, 0.05, 20); cl.rotateZ(Math.PI / 2);
    put(M.preto, cl, x0 + INNER - 0.025, 2.45, ZC);
  }
  shell(X0); shell(X0 + SEG);
  // the wall that closes the second copy (never reached; seen far through the far door): in both pictures, so it is not in `proc`
  { const w = new T.Mesh(plane(2 * HW, H, 2, H), M.parede); w.position.set(X0 + 2 * SEG - WT, H / 2, ZC); w.rotation.y = -Math.PI / 2; w.name = 'corredor-fim'; root.add(w); }
  // the outer faces are never seen: the corridor is always lit from inside and nothing stands outside it

  for (const [mat, parts] of buckets) {
    const g = new T.BufferGeometry();
    const merged = mergeParts(T, parts);
    g.copy(merged);
    const mesh = new T.Mesh(g, mat); mesh.name = 'corredor-casca'; proc.add(mesh);
  }

  // ---- the living part: one dressing per copy ----------------------------------------------------------------------------------
  const decal = (mat) => { mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -2; return mat; };
  function dressing(x0) {
    const zN = ZC + HW, zS = ZC - HW;
    const o = {};
    // the tubes' glow
    for (const a of LAMPS) { const m = new T.Mesh(new T.PlaneGeometry(1.2, 0.18), M.tubo); m.rotation.x = Math.PI / 2; m.position.set(x0 + a, H - 0.065, ZC); dyn.add(m); }
    // the card in the punch clock (sticks out of the slot) and the clock's own display
    const [cc, cg] = cnv(64, 96), ctex = canvasTexture(r, cc, false);
    const card = new T.Mesh(new T.PlaneGeometry(0.15, 0.225), decal(r.mat('#ffffff', { map: ctex, emissive: 0.35, fogged: 0.4 })));
    card.rotation.y = Math.PI; card.position.set(x0 + PUNCH.x, 1.72, zN - 0.115); dyn.add(card);
    const [dc, dg] = cnv(64, 16), dtex = canvasTexture(r, dc, false);
    const disp = new T.Mesh(new T.PlaneGeometry(0.2, 0.05), decal(r.mat('#ffffff', { map: dtex, emissive: 1, fogged: 0.3 })));
    disp.rotation.y = Math.PI; disp.position.set(x0 + PUNCH.x, 1.44, zN - 0.201); dyn.add(disp);
    o.setCard = (hour) => { paintCard(cg, 64, 96, hour, 'H.'); ctex.needsUpdate = true; paintDigits(dg, 64, 16, hour); dtex.needsUpdate = true; };
    // the wall clock's face and hands, on the far wall
    const fx = x0 + INNER;
    const [fc, fg] = cnv(128, 128); paintClockFace(fg, 128);
    const face = new T.Mesh(new T.CircleGeometry(0.26, 24), decal(r.mat('#ffffff', { map: canvasTexture(r, fc, false), emissive: 0.45, fogged: 0.25 })));
    face.rotation.y = -Math.PI / 2; face.position.set(fx - 0.052, 2.45, ZC); dyn.add(face);
    const hand = (len, wd) => { const g = new T.Group(); const m = new T.Mesh(new T.BoxGeometry(0.008, len, wd), M.preto); m.position.y = len / 2 - 0.03; g.add(m); g.position.set(fx - 0.062, 2.45, ZC); dyn.add(g); return g; };
    const hh = hand(0.15, 0.024), mh = hand(0.22, 0.014);
    mh.position.x -= 0.004; mh.rotation.x = 0;
    o.setClock = (h12) => { hh.rotation.x = ((h12 % 12) / 12) * Math.PI * 2; };
    // the Sun's poster and the mural
    const [pc, pg] = cnv(64, 80); paintPoster(pg, 64, 80);
    const poster = new T.Mesh(new T.PlaneGeometry(0.6, 0.75), decal(r.mat('#ffffff', { map: canvasTexture(r, pc, false) })));
    poster.position.set(x0 + POSTER.x, 1.6, zS + 0.006); dyn.add(poster);
    o.setPoster = (v) => { poster.visible = v; };
    const [mc, mg] = cnv(64, 66); paintMural(mg, 64, 66);
    const mural = new T.Mesh(new T.PlaneGeometry(0.8, 0.82), decal(r.mat('#ffffff', { map: canvasTexture(r, mc, false) })));
    mural.position.set(x0 + MURAL.x, 1.55, zS + 0.006); dyn.add(mural);
    // the door leaf of this copy's start wall: hinge on the -z jamb at the wall's outer face, swinging out of this copy (toward -x)
    const pivot = new T.Group(); pivot.position.set(x0 - WT / 2, 0, ZC - DOOR_W / 2); dyn.add(pivot);
    const leaf = new T.Mesh(new T.BoxGeometry(0.045, DOOR_H - 0.02, DOOR_W - 0.02), M.folha); leaf.position.set(0, (DOOR_H - 0.02) / 2, (DOOR_W) / 2); pivot.add(leaf);
    o.setDoor = (k) => { pivot.rotation.y = -k * Math.PI * 0.5; };
    o.setDoor(0);
    return o;
  }
  const main = dressing(X0), copy = dressing(X0 + SEG);

  // ---- the stub behind the stockroom door (posto frame): 2.85 m of the corridor and the painted rest of it ----------------------------
  const stub = new T.Group(); stub.name = 'corredor-vista'; stub.visible = false;
  {
    const z0 = 12.12, z1 = 14.95, d = z1 - z0, cz = (z0 + z1) / 2, x = 13;
    const add = (geo, mat, px, py, pz, ry = 0, rx = 0) => { const m = new T.Mesh(geo, mat); m.position.set(px, py, pz); m.rotation.set(rx, ry, 0, 'YXZ'); stub.add(m); return m; };
    add(plane(2 * HW, d, 1.2, 1.2), M.piso, x, 0.012, cz, 0, -Math.PI / 2);
    add(plane(2 * HW, d, 0.6, 0.6), M.teto, x, H, cz, 0, Math.PI / 2);
    add(plane(d, H, 2, H), M.parede, x - HW, H / 2, cz, Math.PI / 2);
    add(plane(d, H, 2, H), M.parede, x + HW, H / 2, cz, -Math.PI / 2);
    const tube = add(new T.PlaneGeometry(0.18, 1.2), M.tubo, x, H - 0.065, z0 + 1.6, 0, Math.PI / 2); void tube;
    add(new T.BoxGeometry(0.3, 0.06, 1.3), M.metal, x, H - 0.03, z0 + 1.6);
    const [vc, vg] = cnv(128, 256); paintVista(vg, 128, 256, mulberry32(4471));
    add(new T.PlaneGeometry(2 * HW, H), r.mat('#ffffff', { map: canvasTexture(r, vc, false), emissive: 0.2 }), x, H / 2, z1, Math.PI);
    // the sides of the frame seen from the shop: the dark of the gap between the wall and the stub
    add(plane(2 * HW, 0.05, 1, 1), M.escuro, x, 0.006, z0 - 0.01, 0, -Math.PI / 2);
  }

  // ---- the models of the new picture --------------------------------------------------------------------------------------------
  let glb = 'none';      // 'none' | 'loading' | 'ready' | 'failed'
  let mode = r.mode || '1998';
  function apply() {
    const on = mode === 'novo' && glb === 'ready';
    proc.visible = !on; modern.visible = on;
  }
  async function loadModels() {
    if (glb !== 'none') return glb;
    glb = 'loading';
    try {
      const { GLTFLoader } = await import('../../../vendor/three/GLTFLoader.js');
      const got = await Promise.all(GLB.map(async (n) => {
        const g = await new GLTFLoader().loadAsync(new URL(`../../../assets/liminar-corredor/${n}.glb`, import.meta.url).href);
        g.scene.updateMatrixWorld(true);
        const out = [];
        g.scene.traverse((o) => {
          if (!o.isMesh) return;
          const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
          for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) geo.deleteAttribute(k);
          const col = geo.attributes.color;
          if (col) { const c3 = new Float32Array(col.count * 3); for (let i = 0; i < col.count; i++) { c3[i * 3] = col.getX(i); c3[i * 3 + 1] = col.getY(i); c3[i * 3 + 2] = col.getZ(i); } geo.setAttribute('color', new T.BufferAttribute(c3, 3)); }
          const map = o.material?.map ?? null;
          if (map) { map.colorSpace = T.NoColorSpace; map.generateMipmaps = true; map.minFilter = T.LinearMipmapLinearFilter; map.magFilter = T.LinearFilter; map.anisotropy = 4; map.needsUpdate = true; }
          out.push({ geo, mat: r.mat('#ffffff', { map, vertexColors: Boolean(col) }) });
        });
        if (!out.length) throw new Error('no mesh');
        return [n, out];
      }));
      const parts = Object.fromEntries(got);
      const place = (name, x, y, z, ry = 0) => { for (const p of parts[name]) { const m = new T.Mesh(p.geo, p.mat); m.position.set(x, y, z); m.rotation.y = ry; m.name = 'corredor/' + name; modern.add(m); } };
      for (const x0 of [X0, X0 + SEG]) {
        place('corredor', x0, 0, ZC);                                           // the shell: its frame's origin is the segment's inner start on the axis
        place('relogio-ponto', x0 + PUNCH.x, 0, ZC + HW, Math.PI);             // the props face +z in their own frame; on the north wall they face -z
        place('rack-cartoes', x0 + RACK.x, 0, ZC + HW, Math.PI);
        place('relogio-parede', x0 + INNER, 0, ZC, -Math.PI / 2);
        for (const [a, s] of PAINTED) place('porta-pintada', x0 + a, 0, ZC + s * HW, s > 0 ? Math.PI : 0);
      }
      glb = 'ready';
    } catch (e) {
      glb = 'failed';
      console.info(`corredor: os modelos não carregaram (${e?.message ?? e}); fica o corredor procedural`);
    }
    apply();
    return glb;
  }
  return {
    root, proc, dyn, modern, stub, main, copy,
    get models() { return glb; },
    /** '1998' or 'novo': the new picture asks for the models (once) and shows them when they are in. */
    setMode(m) { mode = m === 'novo' ? 'novo' : '1998'; if (mode === 'novo' && glb === 'none') loadModels(); apply(); return mode; },
    loadModels,
    /** The colliders of the corridor (posto shape: { min, max, id }); `far` is the far door's, switched with the door. */
    colliders() {
      const x1 = X0 + INNER, s = HW - DOOR_W / 2;
      const c = (id, min, max) => ({ id: 'corredor-' + id, min, max, enabled: true });
      const list = [
        c('norte', [X0 - WT - 0.3, 0, ZC + HW], [X0 + SEG + 1.6, H, ZC + HW + 0.3]),
        c('sul', [X0 - WT - 0.3, 0, ZC - HW - 0.3], [X0 + SEG + 1.6, H, ZC - HW]),
        c('inicio-n', [X0 - WT, 0, ZC + DOOR_W / 2], [X0, H, ZC + DOOR_W / 2 + s]), c('inicio-s', [X0 - WT, 0, ZC - DOOR_W / 2 - s], [X0, H, ZC - DOOR_W / 2]),
        c('porta-inicio', [X0 - 0.16, 0, ZC - DOOR_W / 2], [X0 - 0.04, DOOR_H, ZC + DOOR_W / 2]),
        c('fundo-n', [x1, 0, ZC + DOOR_W / 2], [x1 + WT, H, ZC + DOOR_W / 2 + s]), c('fundo-s', [x1, 0, ZC - DOOR_W / 2 - s], [x1 + WT, H, ZC - DOOR_W / 2]),
        c('porta-fundo', [x1 + 0.04, 0, ZC - DOOR_W / 2], [x1 + 0.16, DOOR_H, ZC + DOOR_W / 2]),
        c('alem', [X0 + SEG + 1.4, 0, ZC - HW], [X0 + SEG + 1.6, H, ZC + HW]),
        c('ponto', [X0 + PUNCH.x - 0.17, 1.1, ZC + HW - 0.2], [X0 + PUNCH.x + 0.17, 1.6, ZC + HW]),
      ];
      return list;
    },
    /** The corridor's lamps (lighting.js shape): one per tube of the first copy, plus the first two of the second (seen through the far door). */
    lights() {
      const at = [...LAMPS.map((a) => X0 + a), X0 + SEG + LAMPS[0]];
      return at.map((x, i) => ({ id: 'corredor-luz-' + i, area: 'corredor', kind: 'fluorescente', pos: [x, H - 0.25, ZC], color: '#e2ead6', range: 6.5, on: true }));
    },
    dispose() { root.parent?.remove(root); stub.parent?.remove(stub); },
  };
}

/** Merges the parts of one material (THREE geometries with matrices) into one geometry with position, normal and uv. */
function mergeParts(T, parts) {
  const pos = [], nor = [], uv = [];
  const v = new T.Vector3(), nm = new T.Matrix3();
  for (const { geo, matrix } of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    nm.getNormalMatrix(matrix);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix); pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z);
      uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
    }
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}
