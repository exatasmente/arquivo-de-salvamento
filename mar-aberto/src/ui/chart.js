// The chart: the book's Carta tab, drawn in the screen system (no world texture, no HTML). Two views one switches
// between. Aqui is the flat sheet round where one is, dragged and zoomed, with the lands found, the names of the
// areas entered, the ports, the ship, the two people and the weather. Mundo is the whole world as a globe one turns
// and zooms, with only what has been found drawn and named, the ice caps and the ship. Water nobody has sailed is
// plainly unknown: bare paper. Picking a port found shows its card (land, continent, sea, distance and bearing from
// the ship) and one obvious button, Viajar, when travel is allowed (the game says when it is not, and why).
//
//   const chart = createChart(c); chart.draw(g, ui, r); chart.wheel(dy); chart.key(dx, dy); chart.reset()
//   drawPassage(g, ui, { from, to, name, a, k, msg }, st)   // the screen between two places of a fast travel
//
// c: { ui(), state(), spec() → { ship, me, peer, t, cargoAt, aboard }, weather(), travel: { why(id), go(id) }, sound(n, g), say(t), icons }

import { C, font, rr, text, fit, wrap, button, keycap, typeScale } from './paint.js';
import { islands, areas, areaAt, continents, wrapDx, wrapX, WORLD, ICE, shoreOf, windAt, weatherAt, allSquallsAt, globeOf, currentAt } from '../world/island.js';
import { portIds, portOf, pierHead } from '../world/trade.js';
import { lookRadius } from '../world/explore.js';

const TAU = Math.PI * 2, HALF_W = WORLD.w / 2, HALF_H = WORLD.h / 2, ICE_FROM = 9300;
const PAPER = '#ece5cf', PAPER_GRID = 'rgba(120, 96, 60, 0.13)', SEA = '#a9d0d6', SHALLOW = '#cfe6e2', ICE_C = '#f6fafb', ICE_EDGE = '#9db9c6';
const FILL = { prado: '#c5d192', mata: '#94ba80', rocha: '#c6bfb1', areia: '#e6cd82', serra: '#b3a392' };
const KIND_CAP = { oceano: 'OCEANO', mar: 'MAR', golfo: 'GOLFO', 'baía': 'BAÍA', estreito: 'ESTREITO', canal: 'CANAL', gelo: 'GELO' };
const DIRS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Metres as a person reads them: "820 m", "12,4 km". */
export const metres = (m) => (m < 1000 ? `${Math.round(m / 10) * 10 || Math.round(m)} m` : `${(Math.round(m / 100) / 10).toFixed(m < 10000 ? 1 : 0).replace('.', ',')} km`);
/** The bearing from a to b, degrees from north clockwise (north is -z, east +x), and its point. */
export function bearing(a, b) {
  const dx = wrapDx(b.x - a.x), dz = b.z - a.z, deg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  return { deg, word: DIRS[Math.round(deg / 45) % 8], d: Math.hypot(dx, dz) };
}
const deg3 = (d) => String(Math.round(d) % 360).padStart(3, '0');

// ---- shapes and the washes of the areas entered ----------------------------------------------------------------

const shapes = new WeakMap();
/** An island's outline as flat [x, z, x, z …] points (cached on the island). */
function outlineOf(isl) {
  let o = shapes.get(isl);
  if (o) return o;
  const n = clamp(Math.round(isl.r / 5), 28, 72); o = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU, s = shoreOf(isl, a); o[i * 2] = isl.x + Math.cos(a) * s; o[i * 2 + 1] = isl.z + Math.sin(a) * s; }
  shapes.set(isl, o); return o;
}
const portHead = (isl) => (isl.dock ? pierHead(isl) : { x: isl.x, z: isl.z });

const AREA_CELL = 256, NX = WORLD.w / AREA_CELL, NZ = WORLD.h / AREA_CELL;
let cellKey = null, cellArea = null, washKey = '', washCv = null;
/** The area id of each 256 m cell of the world (computed once per sea). */
function cells() {
  const tag = globeOf()?.tag ?? globeOf()?.seed ?? 0;
  if (cellKey === tag && cellArea) return cellArea;
  cellArea = new Int16Array(NX * NZ);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) cellArea[j * NX + i] = areaAt(-HALF_W + (i + 0.5) * AREA_CELL, -HALF_H + (j + 0.5) * AREA_CELL)?.id ?? 0;
  cellKey = tag; washKey = ''; return cellArea;
}
/** A 160 x 80 mask: the sea washed where the area has been entered; stretched with smoothing it gives soft edges. */
function wash(st) {
  const known = st.areas ?? { 0: 1 }, key = `${cellKey}|${Object.keys(known).join(',')}`;
  const ca = cells();
  if (washCv && washKey === `${cellKey}|${Object.keys(known).join(',')}`) return washCv;
  washCv ??= Object.assign(document.createElement('canvas'), { width: NX * 4, height: NZ * 4 });
  const small = document.createElement('canvas'); small.width = NX; small.height = NZ;
  const sg = small.getContext('2d'); sg.fillStyle = SEA;
  const list = areas();
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const id = ca[j * NX + i]; if (known[id] && list[id]?.kind !== 'gelo') sg.fillRect(i, j, 1, 1); }
  // stretched with smoothing and a soft blur where the browser has one: the edges of an area are a wash, not a square
  const g = washCv.getContext('2d'); g.clearRect(0, 0, washCv.width, washCv.height); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  try { g.filter = 'blur(5px)'; } catch { /* no filter */ }
  g.drawImage(small, 0, 0, washCv.width, washCv.height); g.filter = 'none';
  washKey = key; return washCv;
}

// ---- the label placer: ranked lettering that never overlaps ----------------------------------------------------

function placer() {
  const rects = [];
  const free = (r) => { for (const q of rects) if (r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y) return false; return true; };
  return { free, take(r) { rects.push(r); }, rects };
}
/** Draws `str` centred at (x, y) when there is room; `o.space` letters apart. Returns whether it was drawn. */
function label(g, P, str, x, y, o) {
  const size = o.size, style = `${o.italic ? 'italic ' : ''}${o.bold ? 700 : 500} ${Math.round(size)}px Georgia, "Times New Roman", serif`;
  g.font = style;
  const sp = o.space ?? 0, chars = sp ? [...str] : null;
  const w = sp ? chars.reduce((a, ch) => a + g.measureText(ch).width + sp, -sp) : g.measureText(str).width;
  const r = { x: x - w / 2 - 3, y: y - size * 0.62, w: w + 6, h: size * 1.24 };
  if (o.area && (r.x > o.area.x + o.area.w || r.x + r.w < o.area.x || r.y > o.area.y + o.area.h || r.y + r.h < o.area.y)) return false;
  if (!P.free(r)) return false;
  P.take(r);
  g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = Math.max(3, size * 0.28); g.strokeStyle = o.halo ?? 'rgba(233, 223, 194, 0.88)';
  const draw = (fill) => {
    if (!sp) { if (fill) g.fillText(str, x - w / 2, y); else g.strokeText(str, x - w / 2, y); return; }
    let cx = x - w / 2; for (const ch of chars) { if (fill) g.fillText(ch, cx, y); else g.strokeText(ch, cx, y); cx += g.measureText(ch).width + sp; }
  };
  draw(false); g.fillStyle = o.color ?? C.ink2; draw(true);
  return true;
}

// ---- the world drawn flat: what Aqui and the passage share -----------------------------------------------------

/** A place of the sea on the sheet: the shorter way round the seam. */
const project = (cx, cz, s, ox, oy) => (x, z) => [ox + wrapDx(x - cx) * s, oy + (z - cz) * s];

function paper(g, a) {
  g.fillStyle = PAPER; g.fillRect(a.x, a.y, a.w, a.h);
}
function graticule(g, a, v, ox, oy) {
  const steps = [250, 500, 1000, 2000, 5000, 10000], want = 90 / v.s, step = steps.find((q) => q >= want) ?? 10000;
  g.strokeStyle = PAPER_GRID; g.lineWidth = 1; g.beginPath();
  const x0 = Math.floor((v.cx - a.w / 2 / v.s) / step) * step, x1 = v.cx + a.w / 2 / v.s, z0 = Math.floor((v.cz - a.h / 2 / v.s) / step) * step, z1 = v.cz + a.h / 2 / v.s;
  for (let x = x0; x <= x1; x += step) { const X = Math.round(ox + (x - v.cx) * v.s) + 0.5; g.moveTo(X, a.y); g.lineTo(X, a.y + a.h); }
  for (let z = z0; z <= z1; z += step) { const Y = Math.round(oy + (z - v.cz) * v.s) + 0.5; g.moveTo(a.x, Y); g.lineTo(a.x + a.w, Y); }
  g.stroke();
  return step;
}
/** The washes of the entered areas and the ice caps, over paper, for a view {cx, cz, s}. */
function seas(g, a, v, ox, oy, st) {
  const w = wash(st);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  for (let k = -1; k <= 1; k++) {
    const X = ox + (-HALF_W + k * WORLD.w - v.cx) * v.s, W = WORLD.w * v.s, Y = oy + (-HALF_H - v.cz) * v.s, H = WORLD.h * v.s;
    if (X > a.x + a.w || X + W < a.x) continue;
    g.drawImage(w, X, Y, W, H);
  }
  // the ice: always known, a white cap with a ragged edge at both ends of the world
  for (const top of [true, false]) {
    const zEdge = top ? -ICE_FROM : ICE_FROM, yE = oy + (zEdge - v.cz) * v.s, far = top ? a.y - 20 : a.y + a.h + 20;
    if (top ? yE < a.y : yE > a.y + a.h) continue;
    g.beginPath(); g.moveTo(a.x, far);
    for (let X = a.x; X <= a.x + a.w + 8; X += 8) { const wx = v.cx + (X - ox) / v.s; g.lineTo(X, yE + (Math.sin(wx / 310) * 70 + Math.sin(wx / 97) * 26) * v.s * (top ? 1 : -1)); }
    g.lineTo(a.x + a.w + 8, far); g.closePath(); g.fillStyle = ICE_C; g.fill(); g.strokeStyle = ICE_EDGE; g.lineWidth = 1.6; g.stroke();
  }
}
/** The found lands, with a pale shallow round each, to the sheet. */
function lands(g, a, v, ox, oy, st, found, P) {
  const to = project(v.cx, v.cz, v.s, ox, oy), drawn = [];
  for (const isl of found) {
    const [X, Y] = to(isl.x, isl.z), reach = isl.r * 1.6 * v.s + 14;
    if (X + reach < a.x || X - reach > a.x + a.w || Y + reach < a.y || Y - reach > a.y + a.h) continue;
    drawn.push([isl, X, Y]);
  }
  const trace = (isl) => { const o = outlineOf(isl); g.beginPath(); for (let i = 0; i < o.length; i += 2) { const [px, py] = to(o[i], o[i + 1]); if (i) g.lineTo(px, py); else g.moveTo(px, py); } g.closePath(); };
  g.lineJoin = 'round';
  for (const [isl] of drawn) { trace(isl); g.strokeStyle = SHALLOW; g.lineWidth = Math.max(5, 90 * v.s); g.stroke(); }
  for (const [isl] of drawn) {
    trace(isl); g.fillStyle = FILL[isl.kind] ?? FILL.prado; g.fill(); g.strokeStyle = '#3d4466'; g.lineWidth = isl.r * v.s < 3 ? 1.2 : 1.8; g.stroke();
    if (isl.r * v.s > 30 && isl.hills?.length) { g.strokeStyle = 'rgba(70, 60, 50, 0.35)'; g.lineWidth = 1.2; for (const h of isl.hills.slice(0, 14)) { const [hx, hy] = to(h.x, h.z), hr = h.r * v.s * 0.55; if (hr < 4) continue; g.beginPath(); g.arc(hx, hy, hr, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); } }
    if (isl.r * v.s < 2.2) { const [X, Y] = to(isl.x, isl.z); g.fillStyle = '#3d4466'; g.beginPath(); g.arc(X, Y, 2.6, 0, TAU); g.fill(); }
  }
  return drawn;
}
function shipMark(g, X, Y, h, size = 1) {
  g.save(); g.translate(X, Y); g.rotate(-(h ?? 0)); g.scale(size, size);
  g.fillStyle = '#7a2a20'; g.strokeStyle = C.paper; g.lineWidth = 2.4; g.beginPath(); g.moveTo(0, -15); g.lineTo(9, 10); g.lineTo(0, 6); g.lineTo(-9, 10); g.closePath(); g.stroke(); g.fill();
  g.restore();
}
function dotMark(g, X, Y, col, r0) { g.fillStyle = col; g.beginPath(); g.arc(X, Y, r0, 0, TAU); g.fill(); g.strokeStyle = C.paper; g.lineWidth = 2.5; g.stroke(); }
function portMark(g, X, Y, sel, size) {
  const r0 = size;
  if (sel) { g.strokeStyle = C.accent; g.lineWidth = 3; g.beginPath(); g.arc(X, Y, r0 + 7, 0, TAU); g.stroke(); }
  g.fillStyle = C.paper; g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.arc(X, Y, r0, 0, TAU); g.fill(); g.stroke();
  g.fillStyle = C.accent; g.beginPath(); g.arc(X, Y, r0 * 0.46, 0, TAU); g.fill();
}
function arrow(g, X, Y, dx, dz, len, col, w) {
  const m = Math.hypot(dx, dz) || 1, ux = dx / m, uz = dz / m, ex = X + ux * len, ey = Y + uz * len;
  g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(X - ux * len * 0.5, Y - uz * len * 0.5); g.lineTo(ex - ux * len * 0.5, ey - uz * len * 0.5); g.stroke();
  g.beginPath(); g.moveTo(ex - ux * len * 0.5, ey - uz * len * 0.5); g.lineTo(ex - ux * len * 0.5 - ux * 6 - uz * 4, ey - uz * len * 0.5 - uz * 6 + ux * 4); g.moveTo(ex - ux * len * 0.5, ey - uz * len * 0.5); g.lineTo(ex - ux * len * 0.5 - ux * 6 + uz * 4, ey - uz * len * 0.5 - uz * 6 - ux * 4); g.stroke(); g.lineCap = 'butt';
}
/** The weather on the sheet: squalls as grey rain, fog stippled, the wind as arrows (red when it is hard), and
 *  the current as its own arrows, in teal on a grid offset half a step from the wind's, so the two are never
 *  mistaken for each other: the wind's arrows say where the air goes, the current's where the water goes. */
function weatherLayer(g, a, v, ox, oy, t) {
  const to = project(v.cx, v.cz, v.s, ox, oy);
  try {
    for (const q of allSquallsAt(t)) {
      if (q.life < 0.12) continue;
      const [X, Y] = to(q.x, q.z), R = q.r * v.s;
      if (X + R < a.x || X - R > a.x + a.w || Y + R < a.y || Y - R > a.y + a.h) continue;
      g.fillStyle = `rgba(80, 100, 130, ${0.14 * q.life + 0.05})`; g.beginPath(); g.arc(X, Y, R, 0, TAU); g.fill();
      g.strokeStyle = `rgba(50, 90, 150, ${0.55 * q.life})`; g.lineWidth = 1.6;
      for (let i = 0; i < 26; i++) { const aa = i * 2.399, rr_ = Math.sqrt((i + 0.5) / 26) * R * 0.9, px = X + Math.cos(aa) * rr_, py = Y + Math.sin(aa) * rr_; g.beginPath(); g.moveTo(px, py); g.lineTo(px - 5, py + 11); g.stroke(); }
    }
  } catch { /* no squalls to draw */ }
  const gx = Math.max(110, Math.min(190, a.w / 6)), gy = gx;
  for (let X = a.x + gx / 2; X < a.x + a.w; X += gx) for (let Y = a.y + gy / 2; Y < a.y + a.h; Y += gy) {
    const wx = v.cx + (X - ox) / v.s, wz = v.cz + (Y - oy) / v.s;
    if (Math.abs(wz) > ICE_FROM) continue;
    let w = null, wd = null; try { w = windAt(wrapX(wx), wz, t); wd = weatherAt(wrapX(wx), wz, t); } catch { continue; }
    const sp = Math.hypot(w[0], w[1]);
    arrow(g, X, Y, w[0], w[1], 12 + Math.min(14, sp), sp > 10 ? 'rgba(179, 38, 30, 0.8)' : 'rgba(69, 76, 112, 0.42)', sp > 10 ? 2.4 : 1.5);
    if ((wd?.fog ?? 0) > 0.45) { g.fillStyle = 'rgba(120, 120, 130, 0.35)'; for (let i = 0; i < 9; i++) g.fillRect(X - 20 + ((i * 37) % 40), Y - 16 + ((i * 53) % 32), 2.5, 2.5); }
  }
  // The current, on its own grid between the wind's arrows: teal, and longer the faster the water runs.
  for (let X = a.x + gx; X < a.x + a.w; X += gx) for (let Y = a.y + gy; Y < a.y + a.h; Y += gy) {
    const wx = v.cx + (X - ox) / v.s, wz = v.cz + (Y - oy) / v.s;
    if (Math.abs(wz) > ICE_FROM) continue;
    let c = null; try { c = currentAt(wrapX(wx), wz, t); } catch { continue; }
    const sp = Math.hypot(c[0], c[1]);
    if (sp < 0.05) continue;
    arrow(g, X, Y, c[0], c[1], 10 + sp * 22, 'rgba(18, 110, 130, 0.72)', 2);
  }
}

/** Everything of Aqui in one go (also the passage's backdrop): the sheet for the view v inside the rect a. */

/** A sighted place's sign on the chart: a small ink figure in a round plate, by kind; dimmer when it is done. */
function siteSign(g, X, Y, kind, done, r) {
  g.save(); g.globalAlpha = done ? 0.5 : 1; g.translate(X, Y);
  g.fillStyle = 'rgba(244, 236, 217, 0.95)'; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
  g.strokeStyle = done ? C.ink3 : C.ink; g.fillStyle = done ? C.ink3 : C.ink; g.lineWidth = 1.6; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke();
  const k = r / 8.5; g.scale(k, k); g.lineWidth = 1.7;
  const line = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  switch (kind) {
    case 'ruin': line(-4, 4, -4, -3, -1.5, -3, -1.5, 4); line(1.5, 4, 1.5, -4, 4, -4, 4, 4); line(-5, 4.5, 5, 4.5); break;
    case 'cave': g.beginPath(); g.arc(0, 2, 4.6, Math.PI, 0); g.lineTo(4.6, 4.5); g.lineTo(-4.6, 4.5); g.closePath(); g.fill(); break;
    case 'wreck': line(-5, 1, 5, 1, 3, 4.5, -3, 4.5, -5, 1); line(0, 1, 0, -5); line(0, -5, 4, -2, 0, -2); break;
    case 'tower': line(-3, 5, -3, -3, -4, -3, -4, -5, 4, -5, 4, -3, 3, -3, 3, 5, -3, 5); break;
    case 'lookout': line(-5, 5, 0, -4, 5, 5, -5, 5); line(0, -4, 0, -7); break;
    case 'stones': for (const [x, y] of [[-4, 2], [0, -1], [4, 2]]) { g.beginPath(); g.rect(x - 1.6, y - 3.5, 3.2, 7); g.fill(); } break;
    case 'shrine': g.beginPath(); g.moveTo(0, -5); g.lineTo(4.5, 0); g.lineTo(0, 5); g.lineTo(-4.5, 0); g.closePath(); g.stroke(); g.beginPath(); g.arc(0, 0, 1.4, 0, TAU); g.fill(); break;
    case 'spring': g.beginPath(); g.moveTo(0, -5); g.quadraticCurveTo(5, 1, 0, 5); g.quadraticCurveTo(-5, 1, 0, -5); g.fill(); break;
    case 'camp': line(-5, 4, 0, -4, 5, 4, -5, 4); line(0, -4, 0, 4); break;
    case 'castaway': g.beginPath(); g.arc(0, -3.5, 1.7, 0, TAU); g.fill(); line(0, -1.5, 0, 3); line(-3.5, -2, 0, 0, 3.5, -4); line(0, 3, -2.5, 6); line(0, 3, 2.5, 6); break;
    case 'pirate': line(-4, -5, -4, 5); g.beginPath(); g.moveTo(-4, -5); g.lineTo(4, -3); g.lineTo(-4, -1); g.closePath(); g.fill(); break;
    case 'lair': line(-4, -4, -2, 4); line(0, -5, 0, 5); line(4, -4, 2, 4); break;
    case 'bottle': line(-1.4, -5, -1.4, -2.5, -3.4, 0, -3.4, 4.5, 3.4, 4.5, 3.4, 0, 1.4, -2.5, 1.4, -5, -1.4, -5); break;
    default: line(-4, -4, 4, 4); line(4, -4, -4, 4);
  }
  g.restore();
}
/** Where a quest leads: a flag, and when the place is not seen yet an area (dashed ring) of the size the quest admits. */
function questSign(g, X, Y, rad, followed, ready) {
  g.save();
  if (rad > 10) { g.setLineDash([7, 6]); g.strokeStyle = followed ? '#7a2a20' : 'rgba(122, 42, 32, 0.7)'; g.lineWidth = followed ? 3 : 2; g.fillStyle = 'rgba(122, 42, 32, 0.08)'; g.beginPath(); g.arc(X, Y, rad, 0, TAU); g.fill(); g.stroke(); g.setLineDash([]); }
  const col = ready ? C.green : '#7a2a20';
  g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 2.2; g.lineCap = 'round';
  g.beginPath(); g.moveTo(X, Y + 3); g.lineTo(X, Y - 15); g.stroke(); g.beginPath(); g.moveTo(X, Y - 15); g.lineTo(X + 11, Y - 11); g.lineTo(X, Y - 7); g.closePath(); g.fill();
  if (followed) { g.strokeStyle = 'rgba(122, 42, 32, 0.5)'; g.lineWidth = 2.5; g.beginPath(); g.arc(X, Y - 6, 15, 0, TAU); g.stroke(); }
  g.restore();
}

function paintHere(g, ui, a, v, st, spec, o = {}) {
  const T = typeScale(ui.phone), ox = a.x + a.w / 2, oy = a.y + a.h / 2;
  g.save(); rr(g, a.x, a.y, a.w, a.h, o.r ?? 10); g.clip();
  paper(g, a); const step = graticule(g, a, v, ox, oy); seas(g, a, v, ox, oy, st);
  const found = Object.keys(st.found ?? {}).map((id) => islands()[id]).filter(Boolean), P = placer(), to = project(v.cx, v.cz, v.s, ox, oy), items = [];
  const drawn = lands(g, a, v, ox, oy, st, found, P);
  // the trade routes between ports found, dashed
  const ports = portIds(st).filter((id) => st.found?.[id]);
  if (!o.passage) {
    g.setLineDash([6, 6]); g.strokeStyle = 'rgba(122, 42, 32, 0.4)'; g.lineWidth = 1.4;
    for (const [i0, i1] of spec.routes ?? []) { const p = islands()[i0], q = islands()[i1]; if (!p || !q || !st.found?.[i0] || !st.found?.[i1]) continue; const A = portHead(p), B = portHead(q), [X0, Y0] = to(A.x, A.z), dx = wrapDx(B.x - A.x) * v.s, dz = (B.z - A.z) * v.s; if (Math.hypot(dx, dz) > 6000) continue; g.beginPath(); g.moveTo(X0, Y0); g.lineTo(X0 + dx, Y0 + dz); g.stroke(); }
    g.setLineDash([]);
    weatherLayer(g, a, v, ox, oy, spec.t ?? 0);
  }
  // reserve the places of the marks so no name lies on them
  const mark = (p) => { if (!p) return null; const [X, Y] = to(p.x, p.z); P.take({ x: X - 16, y: Y - 18, w: 32, h: 36 }); return [X, Y]; };
  const shipAt = mark(spec.ship), meAt = mark(spec.me), peerAt = mark(spec.peer);
  // the ports: their marks, the picks
  const picks = [];
  for (const id of ports) {
    const isl = islands()[id]; if (!isl) continue;
    const h = portHead(isl), [X, Y] = to(h.x, h.z);
    if (X < a.x - 10 || X > a.x + a.w + 10 || Y < a.y - 10 || Y > a.y + a.h + 10) continue;
    P.take({ x: X - 12, y: Y - 12, w: 24, h: 24 }); picks.push({ id, X, Y, isl, name: portOf(st, id)?.name ?? isl.name });
  }
  // names by rank: oceans, continents, seas, the selected port, the ports, gulfs and the like, islands
  const list = areas(), known = st.areas ?? { 0: 1 };
  const area = { x: a.x, y: a.y, w: a.w, h: a.h };
  for (const ar of list) {
    if (!known[ar.id] || ar.kind === 'gelo') continue;
    const [X, Y] = to(ar.x, ar.z);
    if (ar.kind === 'oceano') items.push({ pri: 1, str: ar.name.toUpperCase(), X, Y, o: { size: T.title + 2, italic: true, space: 7, color: 'rgba(53, 100, 120, 0.82)', area } });
    else if (ar.kind === 'mar') items.push({ pri: 3, str: ar.name, X, Y, o: { size: T.label + 2, italic: true, space: 1.5, color: 'rgba(53, 100, 120, 0.9)', area } });
    else items.push({ pri: 5, str: ar.name, X, Y, o: { size: T.small + 1, italic: true, color: 'rgba(53, 100, 120, 0.9)', area } });
  }
  for (const ct of continents()) {
    if (!ct.islands.some((id) => st.found?.[id])) continue;
    const [X, Y] = to(ct.x, ct.z); items.push({ pri: 2, str: ct.name.toUpperCase(), X, Y, o: { size: T.title, bold: true, space: 5, color: 'rgba(61, 68, 102, 0.78)', area } });
  }
  for (const pk of picks) items.push({ pri: pk.id === o.sel ? 0 : 4, str: pk.name, X: pk.X, Y: pk.Y + 14 + (T.small + 1) * 0.62, o: { size: T.small + 1, bold: true, color: C.ink, area } });
  for (const [isl, X, Y] of drawn.sort((p, q) => q[0].r - p[0].r)) {
    if (picks.some((pk) => pk.id === isl.id) || isl.r * v.s < 9 || isl.id === 0) continue;
    items.push({ pri: 6, str: isl.name, X, Y, o: { size: T.small, italic: true, color: C.ink2, area } });
  }
  items.sort((p, q) => p.pri - q.pri);
  for (const it of items) label(g, P, it.str, it.X, it.Y, it.o);
  for (const pk of picks) portMark(g, pk.X, pk.Y, pk.id === o.sel, pk.id === o.sel ? 8.5 : 7);
  // the places sighted (a small sign by kind, the name when zoomed in) and where the quests lead
  if (!o.passage && spec.marks) {
    const inside = (X, Y) => X > a.x - 6 && X < a.x + a.w + 6 && Y > a.y - 6 && Y < a.y + a.h + 6;
    for (const q of spec.marks.quests) {
      const [X, Y] = to(q.x, q.z); if (!inside(X, Y)) continue;
      questSign(g, X, Y, q.r * v.s, q.followed, q.ready);
      if (q.followed || v.s > 0.1) label(g, P, q.title, X, Y - 22 - (q.r * v.s > 16 ? q.r * v.s : 0), { size: T.small, bold: true, color: q.followed ? '#7a2a20' : C.ink2, area });
    }
    let named = 0;
    for (const m of spec.marks.places) {
      const [X, Y] = to(m.x, m.z); if (!inside(X, Y)) continue;
      siteSign(g, X, Y, m.kind, m.done, 8.5);
      if (v.s >= 0.07 && named < 14 && label(g, P, m.name, X, Y + 17, { size: T.small, italic: true, color: m.done ? 'rgba(69, 76, 112, 0.6)' : C.ink, area })) named++;
    }
  }
  for (const cg of spec.cargoAt ?? []) { const [X, Y] = to(cg.x, cg.z); if (X < a.x || X > a.x + a.w || Y < a.y || Y > a.y + a.h) continue; g.strokeStyle = C.red; g.lineWidth = 2; g.beginPath(); g.moveTo(X, Y - 10); g.lineTo(X, Y - 32); g.stroke(); g.fillStyle = C.red; g.beginPath(); g.moveTo(X, Y - 32); g.lineTo(X + 14, Y - 27); g.lineTo(X, Y - 22); g.fill(); }
  if (peerAt) dotMark(g, peerAt[0], peerAt[1], '#d07a20', 7);
  if (meAt && !(shipAt && Math.hypot(meAt[0] - shipAt[0], meAt[1] - shipAt[1]) < 6 && spec.aboard)) dotMark(g, meAt[0], meAt[1], '#2a5ab0', 8);
  // the ship, always easy to find: a pulsing ring round it, and at the edge of the sheet an arrow when it is off it
  if (shipAt && !o.passage) {
    const [X, Y] = shipAt, pulse = 0.5 + 0.5 * Math.sin(performance.now() / 400);
    g.strokeStyle = `rgba(122, 42, 32, ${0.25 + 0.3 * pulse})`; g.lineWidth = 3; g.beginPath(); g.arc(X, Y, 20 + 5 * pulse, 0, TAU); g.stroke();
    if (X >= a.x && X <= a.x + a.w && Y >= a.y && Y <= a.y + a.h) shipMark(g, X, Y, spec.ship.h, 1.15);
    else {
      const ex = clamp(X, a.x + 26, a.x + a.w - 26), ey = clamp(Y, a.y + 26, a.y + a.h - 26), ang = Math.atan2(Y - oy, X - ox);
      g.save(); g.translate(ex, ey); g.rotate(ang + Math.PI / 2); g.fillStyle = '#7a2a20'; g.strokeStyle = C.paper; g.lineWidth = 2.4; g.beginPath(); g.moveTo(0, -14); g.lineTo(11, 9); g.lineTo(-11, 9); g.closePath(); g.stroke(); g.fill(); g.restore();
      o.shipEdge = { x: ex, y: ey };
    }
  } else if (shipAt) shipMark(g, shipAt[0], shipAt[1], spec.ship.h, 1.1);
  g.restore();
  return { picks, step, to };
}

// ---- the world as a globe --------------------------------------------------------------------------------------

const TEX_W = 2048, TEX_H = 1024;
let tex = null, globeCv = null, globeKey = '';
/** The world's texture, equirectangular (x to the right, north up): paper, the entered washes, the lands found, the ice, a graticule. */
function worldTexture(st) {
  cells();
  const k2 = `${cellKey}|${Object.keys(st.found ?? {}).length}|${Object.keys(st.areas ?? {}).join(',')}`;
  if (tex && tex.key === k2) return tex;
  const cv = tex?.cv ?? Object.assign(document.createElement('canvas'), { width: TEX_W, height: TEX_H }), g = cv.getContext('2d', { willReadFrequently: true });
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = PAPER; g.fillRect(0, 0, TEX_W, TEX_H);
  g.imageSmoothingEnabled = true; g.drawImage(wash(st), 0, 0, TEX_W, TEX_H);
  const sx = TEX_W / WORLD.w, sy = TEX_H / WORLD.h;
  for (const top of [true, false]) {
    g.beginPath(); const y0 = top ? 0 : TEX_H; g.moveTo(0, y0);
    for (let X = 0; X <= TEX_W; X += 4) { const wx = -HALF_W + X / sx, off = (Math.sin(wx / 310) * 70 + Math.sin(wx / 97) * 26) * sy; g.lineTo(X, (top ? HALF_H - ICE_FROM : HALF_H + ICE_FROM) * sy + (top ? off : -off)); }
    g.lineTo(TEX_W, y0); g.closePath(); g.fillStyle = ICE_C; g.fill(); g.strokeStyle = ICE_EDGE; g.lineWidth = 1.5; g.stroke();
  }
  g.strokeStyle = 'rgba(60, 80, 110, 0.2)'; g.lineWidth = 1; g.beginPath();
  for (let i = 0; i < 12; i++) { const X = (i / 12) * TEX_W; g.moveTo(X, 0); g.lineTo(X, TEX_H); }
  for (let j = 1; j < 6; j++) { const Y = (j / 6) * TEX_H; g.moveTo(0, Y); g.lineTo(TEX_W, Y); }
  g.stroke();
  for (const id of Object.keys(st.found ?? {})) {
    const isl = islands()[id]; if (!isl) continue;
    const o = outlineOf(isl);
    g.beginPath(); for (let i = 0; i < o.length; i += 2) { const X = (o[i] + HALF_W) * sx, Y = (o[i + 1] + HALF_H) * sy; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); } g.closePath();
    g.fillStyle = FILL[isl.kind] ?? FILL.prado; g.fill(); g.strokeStyle = '#3d4466'; g.lineWidth = 1; g.stroke();
    if (isl.r * sx < 2) { g.fillStyle = '#3d4466'; g.beginPath(); g.arc((isl.x + HALF_W) * sx, (isl.z + HALF_H) * sy, 1.9, 0, TAU); g.fill(); }
  }
  tex = { key: k2, cv, data: g.getImageData(0, 0, TEX_W, TEX_H).data };
  return tex;
}
/** The globe seen from (lat0, lon0), drawn per pixel into a canvas the size of the sheet at quality q. */
function globeImage(a, R, lat0, lon0, q, T) {
  const iw = Math.max(2, Math.round(a.w * q)), ih = Math.max(2, Math.round(a.h * q));
  const key = `${iw}x${ih}|${Math.round(R)}|${lat0.toFixed(3)}|${lon0.toFixed(3)}|${T.key}`;
  if (globeKey === key && globeCv) return globeCv;
  globeCv ??= document.createElement('canvas'); if (globeCv.width !== iw || globeCv.height !== ih) { globeCv.width = iw; globeCv.height = ih; }
  const g = globeCv.getContext('2d'), img = g.createImageData(iw, ih), d = img.data, src = T.data;
  const s0 = Math.sin(lat0), c0 = Math.cos(lat0), inv = 1 / (R * q), ocx = (a.w / 2) * q, ocy = (a.h / 2) * q;
  for (let j = 0; j < ih; j++) {
    const y = (ocy - j) * inv;
    for (let i = 0; i < iw; i++) {
      const x = (i - ocx) * inv, r2 = x * x + y * y;
      if (r2 >= 1) continue;
      const cc = Math.sqrt(1 - r2), lat = Math.asin(clamp(cc * s0 + y * c0, -1, 1)), lon = lon0 + Math.atan2(x, cc * c0 - y * s0);
      let u = lon / TAU + 0.5; u -= Math.floor(u);
      const fx = u * TEX_W - 0.5, fy = clamp((0.5 - lat / Math.PI) * TEX_H - 0.5, 0, TEX_H - 1.001), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const xa = ((x0 % TEX_W) + TEX_W) % TEX_W, xb = (xa + 1) % TEX_W, ia = (y0 * TEX_W + xa) * 4, ib = (y0 * TEX_W + xb) * 4, ic = ((y0 + 1) * TEX_W + xa) * 4, id = ((y0 + 1) * TEX_W + xb) * 4;
      const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty, lit = 0.74 + 0.26 * cc, o = (j * iw + i) * 4;
      d[o] = (src[ia] * w00 + src[ib] * w10 + src[ic] * w01 + src[id] * w11) * lit;
      d[o + 1] = (src[ia + 1] * w00 + src[ib + 1] * w10 + src[ic + 1] * w01 + src[id + 1] * w11) * lit;
      d[o + 2] = (src[ia + 2] * w00 + src[ib + 2] * w10 + src[ic + 2] * w01 + src[id + 2] * w11) * lit;
      d[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0); globeKey = key; return globeCv;
}
const latOf = (z) => (-z / HALF_H) * (Math.PI / 2), lonOf = (x) => (x / HALF_W) * Math.PI;

// ---- the passage between two places ---------------------------------------------------------------------------

/** The screen of a fast travel: paper and the chart of the course, the ship's line from here to there, a word. */
export function drawPassage(g, ui, P, st, spec) {
  const W = ui.W, H = ui.H, T = typeScale(ui.phone);
  const dx = wrapDx(P.to.x - P.from.x), dz = P.to.z - P.from.z, m = Math.hypot(dx, dz);
  const a = { x: 0, y: 0, w: W, h: H }, cx = wrapX(P.from.x + dx / 2), cz = P.from.z + dz / 2;
  const s = clamp(Math.min((W * 0.62) / Math.max(Math.abs(dx), 400), (H * 0.5) / Math.max(Math.abs(dz), 400)), 0.003, 0.2);
  const v = { cx, cz, s }, ox = W / 2, oy = H / 2;
  g.save(); g.globalAlpha = clamp(P.a, 0, 1);
  paintHere(g, ui, a, v, st, { ...spec, ship: null, me: null, peer: null, cargoAt: [], routes: [] }, { r: 0, passage: true });
  g.fillStyle = 'rgba(233, 223, 194, 0.28)'; g.fillRect(0, 0, W, H);
  const to = project(cx, cz, s, ox, oy), [X0, Y0] = to(P.from.x, P.from.z), [X1, Y1] = to(P.to.x, P.to.z);
  g.setLineDash([10, 8]); g.strokeStyle = '#7a2a20'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(X0, Y0); g.lineTo(X1, Y1); g.stroke(); g.setLineDash([]); g.lineCap = 'butt';
  dotMark(g, X0, Y0, '#2a5ab0', 7); portMark(g, X1, Y1, true, 8);
  const k = clamp(P.k, 0, 1), e = k * k * (3 - 2 * k), px = X0 + (X1 - X0) * e, py = Y0 + (Y1 - Y0) * e;
  shipMark(g, px, py, -Math.atan2(X1 - X0, -(Y1 - Y0)), 1.3);
  const lw = Math.min(W - 40, 520), ly = ui.safe.t + 76;
  g.fillStyle = 'rgba(244, 236, 217, 0.94)'; rr(g, W / 2 - lw / 2, ly - 44, lw, 104, 16); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 2; rr(g, W / 2 - lw / 2 + 1, ly - 43, lw - 2, 102, 16); g.stroke();
  text(g, P.msg ?? 'Em viagem', W / 2, ly - 14, { size: T.small, color: C.ink2, align: 'center', bold: true });
  text(g, P.name, W / 2, ly + 14, { size: T.head, serif: true, bold: true, align: 'center', max: lw - 30 });
  if (m > 0) text(g, `${metres(m)} · rumo ${deg3(((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360)}°`, W / 2, ly + 42, { size: T.small, color: C.ink2, align: 'center' });
  g.restore();
}

// ---- the screen ------------------------------------------------------------------------------------------------

export function createChart(c) {
  const V = { reveal: null, mode: 'here', here: { cx: 0, cz: 0, s: 0.1 }, globe: { lat: 0, lon: 0, k: 1 }, sel: null, list: false, drag: null, init: false, geo: null };
  const T = () => typeScale(c.ui().phone);
  function reset() {
    const sp = c.spec(), me = sp.me, ship = sp.ship, far = ship && me && Math.hypot(wrapDx(ship.x - me.x), ship.z - me.z) > 3000 && !sp.aboard;
    const at = far || !ship ? me : ship;
    V.here.cx = at.x; V.here.cz = at.z; V.here.s = 0.3; V.globe.lat = clamp(latOf(at.z), -1.2, 1.2); V.globe.lon = lonOf(at.x); V.globe.k = c.ui().phone ? 1.15 : 1; V.sel = null; V.list = false; V.init = true;
  }
  const centreOn = (p, s) => { V.here.cx = wrapX(p.x); V.here.cz = p.z; if (s) V.here.s = Math.max(V.here.s, s); V.globe.lat = clamp(latOf(p.z), -1.2, 1.2); V.globe.lon = lonOf(p.x); };
  const zoom = (f) => { if (V.mode === 'here') V.here.s = clamp(V.here.s * f, 0.012, 1.4); else V.globe.k = clamp(V.globe.k * f, 0.7, 4); };

  /** The ports found, with the distance and the bearing from the ship (or from me when it is nowhere). */
  function portList(st, sp) {
    const from = sp.ship ?? sp.me, out = [];
    for (const id of portIds(st)) {
      if (!st.found?.[id]) continue;
      const isl = islands()[id]; if (!isl) continue;
      const h = portHead(isl), b = bearing(from, h);
      out.push({ id, isl, name: portOf(st, id)?.name ?? isl.name, x: h.x, z: h.z, d: b.d, deg: b.deg, word: b.word });
    }
    return out.sort((p, q) => p.d - q.d);
  }

  function card(g, ui, area, st, sp, list) {
    const p = list.find((q) => q.id === V.sel); if (!p) return null;
    const t = T(), phone = ui.phone, upright = ui.portrait && phone;
    const w = upright ? area.w - 20 : Math.min(400, area.w - 80), h = upright ? 218 : 206;
    const x = area.x + 10, y = area.y + area.h - h - 10;
    g.fillStyle = 'rgba(0,0,0,0.25)'; rr(g, x + 3, y + 5, w, h, 14); g.fill();
    g.fillStyle = C.paper; rr(g, x, y, w, h, 14); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 2; rr(g, x + 1, y + 1, w - 2, h - 2, 14); g.stroke();
    ui.hit('chart:card', x, y, w, h, { nav: false });
    const pad = 14, cont = p.isl.continent != null ? continents()[p.isl.continent]?.name : null;
    const ar = areas()[p.isl.area] ?? areaAt(p.isl.x, p.isl.z);
    text(g, p.name, x + pad, y + 26, { size: t.title, serif: true, bold: true, max: w - pad * 2 - 52 });
    const cs = ui.hit('chart:cardx', x + w - 50, y + 4, 46, 46, { act: () => { V.sel = null; c.sound('bip', 0.2); } });
    button(g, x + w - 50, y + 4, 46, 46, '', 'plain', cs, { draw: (gg, bx, by, bw, bh, ink) => { gg.strokeStyle = ink; gg.lineWidth = 2.5; const m = 8, mx = bx + bw / 2, my = by + bh / 2; gg.beginPath(); gg.moveTo(mx - m, my - m); gg.lineTo(mx + m, my + m); gg.moveTo(mx + m, my - m); gg.lineTo(mx - m, my + m); gg.stroke(); } });
    const lh = t.body + 7;
    text(g, cont ? `Continente ${cont} · terra ${cap(p.isl.name)}` : `Ilha ${cap(p.isl.name)}`, x + pad, y + 54, { size: t.body, color: C.ink2, max: w - pad * 2 });
    text(g, ar ? ar.name : '', x + pad, y + 54 + lh, { size: t.body, color: C.ink2, max: w - pad * 2 });
    text(g, `${metres(p.d)} · rumo ${deg3(p.deg)}° (${p.word})${sp.ship ? ' do barco' : ''}`, x + pad, y + 54 + lh * 2, { size: t.body, bold: true, max: w - pad * 2 });
    const why = c.travel.why(p.id), by = y + h - 56, bw = upright ? w - pad * 2 : 168;
    const bs = ui.hit('chart:go', x + pad, by, bw, 48, { disabled: Boolean(why), act: () => { c.travel.go(p.id); } });
    button(g, x + pad, by, bw, 48, 'Viajar', 'primary', bs, { size: t.label + 1 });
    if (why) { g.font = font(t.small); const lines = wrap(g, why, upright ? w - pad * 2 : w - bw - pad * 2 - 10, 2); lines.forEach((l, i) => text(g, l, upright ? x + pad : x + pad + bw + 10, upright ? by - 14 - (lines.length - 1 - i) * (t.small + 3) : by + 24 + (i - (lines.length - 1) / 2) * (t.small + 3), { size: t.small, color: C.red })); }
    ui.want('chart:go');
    return { x, y, w, h };
  }
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

  function portsPanel(g, ui, area, st, sp, list, cardRect) {
    const t = T(), phone = ui.phone, upright = ui.portrait && phone;
    const w = upright ? area.w - 20 : 310, x = area.x + 10, y = area.y + (upright ? 62 : 118), bottom = cardRect ? cardRect.y - 10 : area.y + area.h - 10, h = Math.max(120, bottom - y);
    g.fillStyle = 'rgba(0,0,0,0.25)'; rr(g, x + 3, y + 5, w, h, 14); g.fill();
    g.fillStyle = C.paper; rr(g, x, y, w, h, 14); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 2; rr(g, x + 1, y + 1, w - 2, h - 2, 14); g.stroke();
    ui.hit('chart:listbg', x, y, w, h, { nav: false });
    text(g, 'Portos achados', x + 14, y + 26, { size: t.label, bold: true, serif: true });
    const cs = ui.hit('chart:listx', x + w - 50, y + 4, 46, 46, { act: () => { V.list = false; } });
    button(g, x + w - 50, y + 4, 46, 46, '', 'plain', cs, { draw: (gg, bx, by, bw, bh, ink) => { gg.strokeStyle = ink; gg.lineWidth = 2.5; const m = 8, mx = bx + bw / 2, my = by + bh / 2; gg.beginPath(); gg.moveTo(mx - m, my - m); gg.lineTo(mx + m, my + m); gg.moveTo(mx + m, my - m); gg.lineTo(mx - m, my + m); gg.stroke(); } });
    const lr = { x: x + 8, y: y + 52, w: w - 16, h: h - 60 }, rowH = 52;
    if (!list.length) { text(g, 'Nenhum porto achado ainda.', x + 14, y + 80, { size: t.body, color: C.ink2, max: w - 28 }); return; }
    const off = ui.scroll('ports', lr.x, lr.y, lr.w, lr.h, list.length * (rowH + 4));
    g.save(); g.beginPath(); g.rect(lr.x - 2, lr.y, lr.w + 4, lr.h); g.clip();
    list.forEach((p, i) => {
      const ry = lr.y + i * (rowH + 4) - off; if (ry + rowH < lr.y - 4 || ry > lr.y + lr.h + 4) return;
      const on = V.sel === p.id, s = ui.hit(`port:${p.id}`, lr.x, ry, lr.w, rowH, { scroll: 'ports', act: () => { V.sel = p.id; centreOn({ x: p.x, z: p.z }, 0.1); if (phone) V.list = false; c.sound('bip', 0.2); } });
      g.fillStyle = s.pressed ? C.paper3 : on ? C.paper2 : s.hover ? '#efe3c6' : C.paper; rr(g, lr.x, ry, lr.w, rowH, 10); g.fill();
      g.strokeStyle = on ? C.ink : C.lineSoft; g.lineWidth = on ? 2.5 : 1; rr(g, lr.x + 1, ry + 1, lr.w - 2, rowH - 2, 10); g.stroke();
      if (s.focus) { g.strokeStyle = C.ink; g.setLineDash([5, 4]); g.lineWidth = 2; rr(g, lr.x - 3, ry - 3, lr.w + 6, rowH + 6, 12); g.stroke(); g.setLineDash([]); }
      const ok = !c.travel.why(p.id);
      g.fillStyle = ok ? C.green : C.line; g.beginPath(); g.arc(lr.x + 16, ry + rowH / 2, 5.5, 0, TAU); g.fill();
      text(g, p.name, lr.x + 30, ry + rowH * 0.34, { size: t.body, bold: true, max: lr.w - 40 });
      text(g, `${metres(p.d)} · ${deg3(p.deg)}° ${p.word}`, lr.x + 30, ry + rowH * 0.72, { size: t.small, color: C.ink2, max: lr.w - 40 });
    });
    g.restore();
  }

  function draw(g, ui, r) {
    if (!V.init) reset();
    if (V.reveal) {
      const e = clamp((performance.now() - V.reveal.t0) / 2400, 0, 1), k = 1 - Math.pow(1 - e, 3);
      if (e < 1) { V.mode = 'here'; V.here.cx = V.reveal.x; V.here.cz = V.reveal.z; V.here.s = 0.5 * Math.pow(Math.min(0.5, (0.42 * Math.min(r.w, r.h)) / V.reveal.R) / 0.5, k); } else V.reveal.done = true;
    }
    const t = T(), phone = ui.phone, upright = ui.portrait && phone, st = c.state(), sp = c.spec(), wx = c.weather?.();
    const legendH = upright ? 58 : 32, area = { x: r.x, y: r.y, w: r.w, h: r.h - legendH - 6 };
    const list = portList(st, sp), view = V.here;
    const rect = { x: area.x, y: area.y, w: area.w, h: area.h };
    V.geo = rect;
    // the sheet (dragged, pinched, wheeled)
    let picks = [], to = null;
    if (V.mode === 'here') {
      const out = paintHere(g, ui, rect, view, st, sp, { sel: V.sel }); picks = out.picks.map((p) => ({ id: p.id, X: p.X, Y: p.Y })); to = out.to;
      // the scale bar
      const step = out.step * 1, bw = step * view.s;
      if (bw > 30 && bw < area.w * 0.5) { const bx = area.x + area.w - 14 - bw, by = area.y + area.h - 18; g.strokeStyle = C.ink; g.lineWidth = 2.2; g.beginPath(); g.moveTo(bx, by - 5); g.lineTo(bx, by); g.lineTo(bx + bw, by); g.lineTo(bx + bw, by - 5); g.stroke(); text(g, metres(step), bx + bw / 2, by - 13, { size: t.small, color: C.ink, align: 'center', bold: true }); }
    } else {
      g.save(); rr(g, rect.x, rect.y, rect.w, rect.h, 10); g.clip();
      g.fillStyle = '#d9cfb4'; g.fillRect(rect.x, rect.y, rect.w, rect.h);
      const R = Math.min(rect.w, rect.h) * 0.48 * V.globe.k, gl = V.globe, T2 = worldTexture(st), q = V.drag ? 0.4 : (phone ? 0.6 : 0.8);
      const img = globeImage(rect, R, gl.lat, gl.lon, q, { data: T2.data, key: T2.key });
      const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
      g.imageSmoothingEnabled = true; g.drawImage(img, rect.x, rect.y, rect.w, rect.h);
      g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke();
      // projection of a place of the world to the sheet: [X, Y, visible]
      const s0 = Math.sin(gl.lat), c0 = Math.cos(gl.lat);
      to = (x, z) => { const la = latOf(z), lo = lonOf(x) - gl.lon, cl = Math.cos(la), vis = s0 * Math.sin(la) + c0 * cl * Math.cos(lo); return [cx + R * cl * Math.sin(lo), cy - R * (c0 * Math.sin(la) - s0 * cl * Math.cos(lo)), vis > 0.05]; };
      const P = placer(), items = [], known = st.areas ?? { 0: 1 };
      const mk = (p, f) => { if (!p) return; const [X, Y, vis] = to(p.x, p.z); if (vis) { f(X, Y); P.take({ x: X - 14, y: Y - 14, w: 28, h: 28 }); } };
      for (const pid of portIds(st)) { if (!st.found?.[pid]) continue; const isl = islands()[pid]; if (!isl) continue; const h = portHead(isl), [X, Y, vis] = to(h.x, h.z); if (!vis || X < rect.x - 10 || X > rect.x + rect.w + 10 || Y < rect.y - 10 || Y > rect.y + rect.h + 10) continue; picks.push({ id: pid, X, Y, name: portOf(st, pid)?.name ?? isl.name }); }
      for (const ar of areas()) { if (!known[ar.id] || ar.kind === 'gelo') continue; const [X, Y, vis] = to(ar.x, ar.z); if (!vis) continue; const big = ar.kind === 'oceano'; items.push({ pri: big ? 1 : ar.kind === 'mar' ? 3 : 5, str: big ? ar.name.toUpperCase() : ar.name, X, Y, o: { size: (big ? t.title : ar.kind === 'mar' ? t.label : t.small) + 1, italic: true, space: big ? 6 : 0, color: 'rgba(40, 84, 104, 0.95)', halo: 'rgba(255,255,255,0.35)', area: rect } }); }
      for (const ct of continents()) { if (!ct.islands.some((id) => st.found?.[id])) continue; const [X, Y, vis] = to(ct.x, ct.z); if (vis) items.push({ pri: 2, str: ct.name.toUpperCase(), X, Y, o: { size: t.label, bold: true, space: 4, color: 'rgba(40, 44, 78, 0.9)', halo: 'rgba(255,255,255,0.35)', area: rect } }); }
      for (const pk of picks) if (V.globe.k > 1.25 || pk.id === V.sel) items.push({ pri: pk.id === V.sel ? 0 : 4, str: pk.name, X: pk.X, Y: pk.Y + 14 + (t.small + 1) * 0.62, o: { size: t.small + 1, bold: true, color: C.ink, area: rect } });
      mk(sp.ship, () => {}); mk(sp.me, () => {}); mk(sp.peer, () => {});
      if (sp.marks && V.globe.k > 1.8) for (const m of sp.marks.places) { const [X, Y, vis] = to(m.x, m.z); if (vis) { g.fillStyle = m.done ? 'rgba(69, 76, 112, 0.45)' : C.ink; g.beginPath(); g.arc(X, Y, 2.6, 0, TAU); g.fill(); } }
      if (sp.marks) for (const q of sp.marks.quests) { const [X, Y, vis] = to(q.x, q.z); if (vis) questSign(g, X, Y, 0, q.followed, q.ready); }
      items.sort((p, q2) => p.pri - q2.pri); for (const it of items) label(g, P, it.str, it.X, it.Y, it.o);
      for (const pk of picks) portMark(g, pk.X, pk.Y, pk.id === V.sel, pk.id === V.sel ? 8.5 : 6.5);
      if (sp.peer) { const [X, Y, vis] = to(sp.peer.x, sp.peer.z); if (vis) dotMark(g, X, Y, '#d07a20', 6); }
      if (sp.me) { const [X, Y, vis] = to(sp.me.x, sp.me.z); if (vis) dotMark(g, X, Y, '#2a5ab0', 7); }
      if (sp.ship) {
        const [X, Y, vis] = to(sp.ship.x, sp.ship.z), pulse = 0.5 + 0.5 * Math.sin(performance.now() / 400);
        if (vis) { g.strokeStyle = `rgba(122, 42, 32, ${0.3 + 0.3 * pulse})`; g.lineWidth = 3; g.beginPath(); g.arc(X, Y, 17 + 5 * pulse, 0, TAU); g.stroke(); shipMark(g, X, Y, sp.ship.h, 0.9); }
      }
      g.restore();
    }
    if (V.reveal && to) {
      const e = clamp((performance.now() - V.reveal.t0) / 2400, 0, 1), k = 1 - Math.pow(1 - e, 3), [X, Y] = to(V.reveal.x, V.reveal.z);
      g.save(); rr(g, rect.x, rect.y, rect.w, rect.h, 10); g.clip();
      g.strokeStyle = `rgba(122, 42, 32, ${0.85 - 0.5 * k})`; g.lineWidth = 3; g.setLineDash([9, 7]); g.beginPath(); g.arc(X, Y, V.reveal.R * V.here.s * k, 0, TAU); g.stroke(); g.setLineDash([]);
      g.fillStyle = 'rgba(122, 42, 32, 0.85)'; g.beginPath(); g.arc(X, Y, 5, 0, TAU); g.fill(); g.restore();
      const msg = V.reveal.found > 0 ? `Do alto: ${V.reveal.found} ${V.reveal.found > 1 ? 'terras novas' : 'terra nova'} na carta` : 'Do alto, a carta se desenha';
      g.font = font(t.label, { bold: true, serif: true }); const mw = Math.min(rect.w - 20, g.measureText(msg).width + 36), my = rect.y + rect.h - 52;
      g.globalAlpha = clamp(e * 3, 0, 1); g.fillStyle = 'rgba(31, 41, 84, 0.9)'; rr(g, rect.x + (rect.w - mw) / 2, my, mw, 38, 19); g.fill(); text(g, msg, rect.x + rect.w / 2, my + 20, { size: t.label, bold: true, serif: true, color: C.paper, align: 'center', max: mw - 20 }); g.globalAlpha = 1;
      if (V.reveal.done && performance.now() - V.reveal.t0 > 5200) V.reveal = null;
    }
    g.strokeStyle = C.ink; g.lineWidth = 1.5; rr(g, area.x + 0.75, area.y + 0.75, area.w - 1.5, area.h - 1.5, 10); g.stroke();

    // the sheet takes the drag, the pinch and a tap (a tap on a port picks it)
    const gl = V.globe;
    const tapAt = (x, y) => { let best = null, bd = 30; for (const p of picks) { const d = Math.hypot(p.X - x, p.Y - y); if (d < bd) { bd = d; best = p; } } V.sel = best ? best.id : null; if (best) c.sound('bip', 0.2); };
    ui.hit('chart:area', area.x, area.y, area.w, area.h, { nav: false,
      drag: (ph, p) => {
        if (ph === 'down') { V.drag = { x: p.x, y: p.y, moved: 0 }; return; }
        if (ph === 'move' && V.drag) {
          V.drag.moved += Math.abs(p.dx) + Math.abs(p.dy);
          if (V.mode === 'here') { V.here.cx = wrapX(V.here.cx - p.dx / V.here.s); V.here.cz = clamp(V.here.cz - p.dy / V.here.s, -HALF_H, HALF_H); }
          else { const R = Math.min(rect.w, rect.h) * 0.48 * gl.k; gl.lon -= (p.dx / R) / Math.max(0.35, Math.cos(gl.lat)); gl.lat = clamp(gl.lat + p.dy / R, -1.35, 1.35); }
          return;
        }
        if (ph === 'up' && V.drag) { const moved = V.drag.moved; V.drag = null; if (moved < 8) tapAt(p.x, p.y); }
      },
      pinch: (ph, p) => { if (ph === 'move') zoom(p.k); },
    });

    // the floating controls: the two views, the zoom, me, the ship, the ports
    const bh = 44, m = 10;
    const seg = (id, i, label, mode) => { const x = area.x + m + i * 92, s = ui.hit(id, x, area.y + m, 92, bh, { act: () => { V.mode = mode; V.drag = null; c.sound('bip', 0.2); } }); button(g, x, area.y + m, 92, bh, label, 'plain', { ...s, selected: V.mode === mode }, { size: t.label, bold: V.mode === mode, r: 10 }); };
    seg('chart:here', 0, 'Aqui', 'here'); seg('chart:world', 1, 'Mundo', 'world');
    const rx = area.x + area.w - m - bh; let ry = area.y + m;
    const fb = (id, label, act, o = {}) => { const s = ui.hit(id, rx, ry, bh, bh, { act }); button(g, rx, ry, bh, bh, label, 'plain', s, { size: o.size ?? 22, bold: true, draw: o.draw }); ry += bh + 8; };
    fb('chart:in', '+', () => zoom(1.4)); fb('chart:out', '−', () => zoom(1 / 1.4));
    fb('chart:me', '', () => { if (sp.me) { centreOn(sp.me, 0.12); c.sound('bip', 0.2); } }, { draw: (gg, bx, by, bw, bh2) => { dotMark(gg, bx + bw / 2, by + bh2 / 2, '#2a5ab0', 8); } });
    fb('chart:ship', '', () => { if (sp.ship) { centreOn(sp.ship, 0.12); c.sound('bip', 0.2); } }, { draw: (gg, bx, by, bw, bh2) => { shipMark(gg, bx + bw / 2, by + bh2 / 2 + 2, sp.ship?.h ?? 0, 0.95); } });
    { const x = area.x + m + (upright ? 0 : 0), y = area.y + m + bh + 8, s = ui.hit('chart:ports', x, y, 92, bh, { act: () => { V.list = !V.list; c.sound('bip', 0.2); } }); button(g, x, y, 92, bh, 'Portos', 'plain', { ...s, selected: V.list }, { size: t.label }); }
    if (c.openLog) { const x = area.x + m, y = area.y + m + 2 * (bh + 8), s = ui.hit('chart:log', x, y, 92, bh, { act: () => c.openLog() }); button(g, x, y, 92, bh, 'Diário', 'plain', s, { size: t.label }); }
    ui.want('chart:ship');
    // the name of the area under the middle of the sheet
    {
      const mid = V.mode === 'here' ? { x: view.cx, z: view.cz } : { x: wrapX((gl.lon / Math.PI) * HALF_W), z: (-gl.lat / (Math.PI / 2)) * HALF_H };
      const ar = Math.abs(mid.z) > ICE_FROM ? null : areaAt(mid.x, mid.z), nm = ar && (st.areas ?? {})[ar.id] ? ar.name : 'águas desconhecidas';
      g.font = font(t.label, { bold: true, serif: true });
      const want = g.measureText(nm).width + 28, topRoom = area.w - 2 * (m + 92 * 2 + 20), twoRoom = rx - (area.x + m + 100) - 8;
      const top = topRoom >= Math.min(want, 150), tw = Math.min(want, top ? topRoom : twoRoom);
      if (tw > 90) { const bx = top ? area.x + area.w / 2 - tw / 2 : area.x + m + 100, by = top ? area.y + m : area.y + m + bh + 8 + 5; g.fillStyle = 'rgba(244, 236, 217, 0.92)'; rr(g, bx, by, tw, 34, 17); g.fill(); g.strokeStyle = C.line; g.lineWidth = 1; g.stroke(); text(g, nm, bx + tw / 2, by + 18, { size: t.label, serif: true, bold: true, align: 'center', color: nm === 'águas desconhecidas' ? C.ink3 : C.ink, max: tw - 20 }); }
    }
    if (V.sel != null && !list.some((p) => p.id === V.sel)) V.sel = null;
    const cr = card(g, ui, area, st, sp, list);
    if (V.list) portsPanel(g, ui, area, st, sp, list, cr);

    // the legend and the weather, under the sheet
    const ly = area.y + area.h + 6 + (upright ? 14 : 16);
    const items = [['#2a5ab0', 'você', 'dot'], ['#d07a20', 'a outra pessoa', 'dot'], ['#7a2a20', 'o barco', 'ship'], [C.accent, 'porto', 'port'], ['rgba(69, 76, 112, 0.8)', 'vento', 'arrow'], ['#126e82', 'corrente', 'arrow']];
    let lx = r.x; g.font = font(t.small);
    for (const [col, l, kind] of items) {
      if (lx + g.measureText(l).width + 34 > r.x + r.w) break;
      if (kind === 'ship') shipMark(g, lx + 8, ly, 0, 0.55); else if (kind === 'port') portMark(g, lx + 8, ly, false, 6); else if (kind === 'arrow') { g.strokeStyle = col; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath(); g.moveTo(lx, ly); g.lineTo(lx + 12, ly); g.moveTo(lx + 12, ly); g.lineTo(lx + 8, ly - 3); g.moveTo(lx + 12, ly); g.lineTo(lx + 8, ly + 3); g.stroke(); g.lineCap = 'butt'; } else { g.fillStyle = col; g.beginPath(); g.arc(lx + 8, ly, 6, 0, TAU); g.fill(); }
      text(g, l, lx + 20, ly, { size: t.small, color: C.ink2 }); g.font = font(t.small); lx += g.measureText(l).width + 38;
    }
    if (wx) text(g, wx, upright ? r.x : r.x + r.w, upright ? ly + 24 : ly, { size: t.small, bold: true, align: upright ? 'left' : 'right', max: upright ? r.w : Math.max(120, r.x + r.w - lx - 10) });
  }

  return {
    draw, reset,
    /** The chart unrolls round a place climbed: { x, z, found }. */
    reveal(o) { const R = lookRadius({ y: o.y ?? 12 }); V.reveal = { x: o.x, z: o.z, R: Math.min(R, 3200), found: o.found ?? 0, t0: performance.now(), done: false }; V.mode = 'here'; },
    centre(p, s) { V.mode = 'here'; centreOn(p, s); },
    get revealing() { return Boolean(V.reveal); },
    wheel(dy) { zoom(dy > 0 ? 1 / 1.15 : 1.15); return true; },
    /** Arrows pan the sheet or turn the globe. */
    key(dx, dy) {
      if (V.mode === 'here') { V.here.cx = wrapX(V.here.cx + (dx * 90) / V.here.s); V.here.cz = clamp(V.here.cz + (dy * 90) / V.here.s, -HALF_H, HALF_H); }
      else { V.globe.lon += (dx * 0.18) / Math.max(0.35, Math.cos(V.globe.lat)) / V.globe.k; V.globe.lat = clamp(V.globe.lat - dy * 0.14 / V.globe.k, -1.35, 1.35); }
      return true;
    },
    get view() { return V; },
    sig: () => `${V.reveal ? performance.now() | 0 : ''}|${V.mode}|${V.sel}|${V.list}|${V.here.cx | 0},${V.here.cz | 0},${V.here.s}|${V.globe.lat.toFixed(3)},${V.globe.lon.toFixed(3)},${V.globe.k}`,
  };
}
