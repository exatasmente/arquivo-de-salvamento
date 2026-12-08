// The places' drawings on paper and stone: the eight signs of the old people of the sea (puzzles.js GLYPHS), a clue as
// a picture (a stretch of coast with its cross, or a place, a bearing and paces), and the tavern's mill board as a
// picture for a phone's screen. Plain 2D canvas, drawn once per content and cached by the callers. The shapes of the
// drawings (where the coast goes, where each point of the board is) are pure functions, so they are tested in node.
import { pointXY, LINES, millAt, totalOf, STARTING } from '../world/tavern.js';
import { GLYPHS } from '../world/puzzles.js';
import { bearingWord } from '../world/treasure.js';
import { siteById, KIND_NAMES } from '../world/sites.js';
import { islands, wrapDx } from '../world/island.js';

const TAU = Math.PI * 2;
const INK = '#2a2440', RED = '#b8402c';
const hashOf = (s) => { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rngOf = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// ---- the eight signs ------------------------------------------------------------------------------------------------

/**
 * Draws sign `i` (GLYPHS: sol, lua, onda, peixe, estrela, âncora, concha, vento) centred at (x, y), `s` the half size,
 * as strokes of the context's current stroke style (the caller sets the colour; the width is set here from `s`).
 */
export function drawGlyph(c, i, x, y, s, { width = 0.13 } = {}) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round';
  const stroke = () => c.stroke();
  c.beginPath();
  switch (GLYPHS[i] ? i : 0) {
    case 0: // sol: a disc and its rays
      c.arc(0, 0, 0.38, 0, TAU); stroke();
      c.beginPath();
      for (let k = 0; k < 8; k++) { const a = k * TAU / 8; c.moveTo(Math.cos(a) * 0.55, Math.sin(a) * 0.55); c.lineTo(Math.cos(a) * (k % 2 ? 0.78 : 0.9), Math.sin(a) * (k % 2 ? 0.78 : 0.9)); }
      stroke(); break;
    case 1: // lua: a crescent
      c.arc(0, 0, 0.78, 0.55 * Math.PI, 1.45 * Math.PI); c.arc(0.32, 0, 0.62, 1.32 * Math.PI, 0.68 * Math.PI, true); c.closePath(); stroke(); break;
    case 2: // onda: two waves
      for (const yy of [-0.25, 0.3]) { c.moveTo(-0.85, yy); for (let k = 0; k <= 16; k++) { const u = -0.85 + k * 0.106; c.lineTo(u, yy + Math.sin(k * 0.8) * 0.2); } }
      stroke(); break;
    case 3: // peixe: a body, its tail, an eye
      c.moveTo(-0.45, 0); c.quadraticCurveTo(0.05, -0.55, 0.7, 0); c.quadraticCurveTo(0.05, 0.55, -0.45, 0);
      c.moveTo(-0.45, 0); c.lineTo(-0.85, -0.35); c.lineTo(-0.78, 0); c.lineTo(-0.85, 0.35); c.closePath(); stroke();
      c.beginPath(); c.arc(0.35, -0.08, 0.06, 0, TAU); stroke(); break;
    case 4: // estrela: five points
      for (let k = 0; k <= 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 0.36 : 0.85; k ? c.lineTo(Math.cos(a) * r, Math.sin(a) * r) : c.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      stroke(); break;
    case 5: // âncora: ring, shank, stock, arms
      c.arc(0, -0.68, 0.14, 0, TAU); c.moveTo(0, -0.54); c.lineTo(0, 0.78); c.moveTo(-0.34, -0.36); c.lineTo(0.34, -0.36);
      c.moveTo(-0.66, 0.3); c.quadraticCurveTo(-0.5, 0.82, 0, 0.78); c.quadraticCurveTo(0.5, 0.82, 0.66, 0.3);
      c.moveTo(-0.66, 0.3); c.lineTo(-0.78, 0.44); c.moveTo(0.66, 0.3); c.lineTo(0.78, 0.44); stroke(); break;
    case 6: // concha: a fan and its ribs
      c.moveTo(-0.16, 0.7); c.lineTo(-0.8, 0.0); c.quadraticCurveTo(0, -1.05, 0.8, 0.0); c.lineTo(0.16, 0.7); c.closePath();
      for (let k = 1; k < 5; k++) { const a = Math.PI + k * Math.PI / 5; c.moveTo(0, 0.62); c.lineTo(Math.cos(a) * 0.72, -0.08 + Math.sin(a) * 0.62); }
      stroke(); break;
    default: // vento: three swirls
      for (const [yy, l] of [[-0.42, 0.7], [0.02, 0.9], [0.44, 0.6]]) { c.moveTo(-0.85, yy); c.lineTo(-0.85 + l, yy); c.arc(-0.85 + l, yy - 0.16, 0.16, Math.PI / 2, -Math.PI * 0.9, true); }
      stroke(); break;
  }
  c.restore();
}

/** One sign as a canvas (transparent round it): `size` px, ink `colour`. */
export function glyphCanvas(i, { size = 128, colour = INK, ground = null } = {}) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const c = cv.getContext('2d');
  if (ground) { c.fillStyle = ground; c.beginPath(); c.arc(size / 2, size / 2, size * 0.48, 0, TAU); c.fill(); }
  c.strokeStyle = colour; drawGlyph(c, i, size / 2, size / 2, size * 0.4);
  return cv;
}

/**
 * The signs as one picture for the stones and plaques of a room: a 4 × 2 grid of `cell` px, each sign carved (a dark
 * groove with a lighter lip under it) on transparent ground. Cell k = GLYPHS index k.
 */
export function glyphAtlas({ cell = 128, colour = '#3a2c44', lip = 'rgba(255, 244, 220, 0.55)' } = {}) {
  const cv = document.createElement('canvas'); cv.width = cell * 4; cv.height = cell * 2;
  const c = cv.getContext('2d');
  for (let k = 0; k < 8; k++) {
    const x = (k % 4 + 0.5) * cell, y = (Math.floor(k / 4) + 0.5) * cell;
    c.strokeStyle = lip; drawGlyph(c, k, x + cell * 0.018, y + cell * 0.022, cell * 0.38, { width: 0.16 });
    c.strokeStyle = colour; drawGlyph(c, k, x, y, cell * 0.38, { width: 0.15 });
  }
  return cv;
}

// ---- paper -----------------------------------------------------------------------------------------------------------

/** An old sheet: the ground, stains, the edge torn or cut, darker toward the rim. Returns the clip path's points. */
function sheet(c, W, H, rnd, { torn = true, tone = '#efe1bd', curl = false } = {}) {
  const pts = [];
  const n = 40, wob = torn ? 0.018 : 0.004;
  for (let k = 0; k < n; k++) { const u = k / n; pts.push([W * (0.02 + 0.96 * u) + (rnd() - 0.5) * W * wob, H * (0.02 + (rnd() - 0.5) * wob * 2)]); }
  for (let k = 0; k < n; k++) { const u = k / n; pts.push([W * (0.98 + (rnd() - 0.5) * wob * 2), H * (0.02 + 0.96 * u) + (rnd() - 0.5) * H * wob]); }
  for (let k = 0; k < n; k++) { const u = k / n; pts.push([W * (0.98 - 0.96 * u) + (rnd() - 0.5) * W * wob, H * (0.98 + (rnd() - 0.5) * wob * 2)]); }
  for (let k = 0; k < n; k++) { const u = k / n; pts.push([W * (0.02 + (rnd() - 0.5) * wob * 2), H * (0.98 - 0.96 * u) + (rnd() - 0.5) * H * wob]); }
  c.save();
  c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
  c.fillStyle = tone; c.fill(); c.clip();
  // stains and the rim's browning
  for (let k = 0; k < 7; k++) { const x = rnd() * W, y = rnd() * H, r = (0.05 + rnd() * 0.16) * W, g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(160, 110, 50, 0.13)'); g.addColorStop(1, 'rgba(160, 110, 50, 0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.72);
  g.addColorStop(0, 'rgba(120, 80, 30, 0)'); g.addColorStop(1, curl ? 'rgba(110, 70, 30, 0.5)' : 'rgba(120, 80, 30, 0.34)');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // fibres
  c.globalAlpha = 0.18; c.strokeStyle = '#a88a58'; c.lineWidth = Math.max(1, W / 500);
  for (let k = 0; k < 120; k++) { const x = rnd() * W, y = rnd() * H, a = rnd() * Math.PI, l = W * 0.015 * (1 + rnd()); c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
  c.globalAlpha = 1;
  c.restore();
  c.strokeStyle = 'rgba(110, 76, 40, 0.55)'; c.lineWidth = Math.max(1.5, W / 300);
  c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.stroke();
  return pts;
}

/** Writes `text` wrapped into the box (x, y, w), lines `px` high; returns the y under the last line. */
function wrap(c, text, x, y, w, px, { font = 'hand', align = 'left', colour = INK } = {}) {
  const F = font === 'hand' ? `600 ${px}px "Segoe Print", "Comic Neue", "Chalkboard SE", "DejaVu Sans", system-ui, sans-serif` : `600 ${px}px Georgia, "DejaVu Serif", serif`;
  c.font = F; c.fillStyle = colour; c.textBaseline = 'top'; c.textAlign = align;
  const words = String(text).split(/\s+/);
  let line = '';
  const ax = align === 'center' ? x + w / 2 : x;
  for (const wd of words) {
    const t = line ? `${line} ${wd}` : wd;
    if (c.measureText(t).width > w && line) { c.fillText(line, ax, y); y += px * 1.25; line = wd; } else line = t;
  }
  if (line) { c.fillText(line, ax, y); y += px * 1.25; }
  return y;
}

/** A compass rose: north up (the world's −z), as the chart draws it. */
function rose(c, x, y, r) {
  c.save(); c.translate(x, y);
  c.strokeStyle = INK; c.fillStyle = INK; c.lineWidth = r * 0.06;
  c.beginPath(); c.arc(0, 0, r * 0.62, 0, TAU); c.stroke();
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 - Math.PI / 2, l = k === 0 ? r : r * 0.78;
    c.beginPath(); c.moveTo(Math.cos(a) * l, Math.sin(a) * l); c.lineTo(Math.cos(a + 1.3) * r * 0.16, Math.sin(a + 1.3) * r * 0.16); c.lineTo(Math.cos(a - 1.3) * r * 0.16, Math.sin(a - 1.3) * r * 0.16); c.closePath();
    k === 0 ? c.fill() : c.stroke();
  }
  c.font = `700 ${r * 0.5}px Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'bottom'; c.fillText('N', 0, -r * 1.02);
  c.restore();
}

/** A small drawing of a kind of place (for a map's "start here"). */
function placeMark(c, kind, x, y, s) {
  c.save(); c.translate(x, y); c.strokeStyle = INK; c.fillStyle = 'rgba(42, 36, 64, 0.12)'; c.lineWidth = s * 0.09; c.lineJoin = 'round';
  c.beginPath();
  if (kind === 'tower' || kind === 'lookout') { c.rect(-s * 0.25, -s * 0.9, s * 0.5, s * 0.9); c.moveTo(-s * 0.38, -s * 0.9); c.lineTo(s * 0.38, -s * 0.9); c.lineTo(s * 0.38, -s * 1.05); c.lineTo(-s * 0.38, -s * 1.05); c.closePath(); }
  else if (kind === 'stones') { for (const dx of [-0.45, 0, 0.45]) c.rect(dx * s - s * 0.1, -s * (dx ? 0.55 : 0.75), s * 0.2, s * (dx ? 0.55 : 0.75)); }
  else if (kind === 'ruin' || kind === 'shrine') { c.moveTo(-s * 0.6, 0); c.lineTo(-s * 0.6, -s * 0.5); c.lineTo(0, -s * 0.85); c.lineTo(s * 0.6, -s * 0.5); c.lineTo(s * 0.6, 0); c.moveTo(-s * 0.2, 0); c.lineTo(-s * 0.2, -s * 0.35); c.lineTo(s * 0.2, -s * 0.35); c.lineTo(s * 0.2, 0); }
  else if (kind === 'cave' || kind === 'lair') { c.moveTo(-s * 0.8, 0); c.quadraticCurveTo(0, -s * 1.3, s * 0.8, 0); c.moveTo(-s * 0.3, 0); c.quadraticCurveTo(0, -s * 0.55, s * 0.3, 0); }
  else if (kind === 'spring') { c.arc(0, -s * 0.2, s * 0.35, 0, TAU); c.moveTo(-s * 0.15, -s * 0.2); c.lineTo(s * 0.15, -s * 0.2); }
  else { c.moveTo(-s * 0.6, 0); c.lineTo(0, -s * 0.8); c.lineTo(s * 0.6, 0); c.closePath(); }
  c.fill(); c.stroke();
  c.restore();
}

/**
 * Where a coast clue's drawing goes on a sheet of W × H: { coast: [[x, y]…], mark: [x, y], land: [dx, dy] (the way to the
 * land, unit) } in pixels, north up, the coast and the cross filling the middle of the sheet with room round them. Pure.
 */
export function coastLayout(clue, W, H) {
  const pts = [...clue.coast, clue.mark].map(([x, z]) => [wrapDx(x - clue.mark[0]), z - clue.mark[1]]);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const span = Math.max(x1 - x0, y1 - y0, 30), k = (Math.min(W, H) * 0.56) / span, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const P = ([x, y]) => [W / 2 + (x - cx) * k, H * 0.47 + (y - cy) * k];
  const coast = pts.slice(0, -1).map(P), mark = P(pts[pts.length - 1]);
  // the land is on the mark's side of the coast's middle
  const mid = coast[4] ?? coast[Math.floor(coast.length / 2)], d = Math.hypot(mark[0] - mid[0], mark[1] - mid[1]) || 1;
  return { coast, mark, land: [(mark[0] - mid[0]) / d, (mark[1] - mid[1]) / d], scale: k };
}

/** Where a named clue's drawing goes: { from: [x, y], to: [x, y] } in pixels, the bearing drawn true (north up). Pure. */
export function namedLayout(clue, W, H) {
  const a = (clue.bearing * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a);
  const L = Math.min(W, H) * 0.5, cx = W / 2, cy = H * 0.46;
  return { from: [cx - dx * L / 2, cy - dy * L / 2], to: [cx + dx * L / 2, cy + dy * L / 2] };
}

/** A clue as a picture: a canvas of `size` px wide (a map is 4:3, a bottle's note narrower). Needs a document. */
export function clueCanvas(clue, { size = 512 } = {}) {
  const bottle = clue.kind === 'bottle', W = size, H = Math.round(size * (bottle ? 0.92 : 0.75));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d'), rnd = rngOf(hashOf(clue.id));
  sheet(c, W, H, rnd, { torn: true, tone: bottle ? '#ece0c4' : '#efe1bd', curl: bottle });
  const px = W / 26;
  if (clue.how === 'coast' && clue.coast?.length) {
    const L = coastLayout(clue, W, H);
    // the sea side hatched with little waves, the land side shaded, the coast inked twice
    c.save();
    c.strokeStyle = 'rgba(42, 60, 110, 0.55)'; c.lineWidth = W / 320;
    for (let k = 0; k < 46; k++) {
      const i = Math.floor(rnd() * L.coast.length), off = (0.04 + rnd() * 0.22) * W, [x, y] = L.coast[i];
      const wx = x - L.land[0] * off + (rnd() - 0.5) * W * 0.05, wy = y - L.land[1] * off + (rnd() - 0.5) * W * 0.05;
      if (wx < W * 0.05 || wx > W * 0.95 || wy < H * 0.06 || wy > H * 0.9) continue;
      c.beginPath(); c.moveTo(wx - W * 0.014, wy); c.quadraticCurveTo(wx - W * 0.007, wy - W * 0.009, wx, wy); c.quadraticCurveTo(wx + W * 0.007, wy - W * 0.009, wx + W * 0.014, wy); c.stroke();
    }
    // the land: a wash, and a few trees drawn as the old maps draw them
    c.fillStyle = 'rgba(150, 120, 60, 0.14)'; c.beginPath();
    L.coast.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    const far = W * 1.2, last = L.coast[L.coast.length - 1], first = L.coast[0];
    c.lineTo(last[0] + L.land[0] * far, last[1] + L.land[1] * far); c.lineTo(first[0] + L.land[0] * far, first[1] + L.land[1] * far); c.closePath(); c.fill();
    c.strokeStyle = INK; c.lineWidth = W / 300;
    for (let k = 0; k < 7; k++) {
      const i = 1 + Math.floor(rnd() * (L.coast.length - 2)), off = (0.1 + rnd() * 0.25) * W, [x, y] = L.coast[i];
      const tx = x + L.land[0] * off + (rnd() - 0.5) * W * 0.08, ty = y + L.land[1] * off;
      if (Math.hypot(tx - L.mark[0], ty - L.mark[1]) < W * 0.07 || tx < W * 0.06 || tx > W * 0.94 || ty < H * 0.1 || ty > H * 0.86) continue;
      c.beginPath(); c.moveTo(tx, ty + W * 0.02); c.lineTo(tx, ty); c.stroke();
      c.beginPath(); c.arc(tx, ty - W * 0.012, W * 0.016, 0, TAU); c.stroke();
    }
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const [w, a] of [[W / 70, 0.18], [W / 190, 1]]) {
      c.strokeStyle = `rgba(42, 36, 64, ${a})`; c.lineWidth = w;
      c.beginPath(); L.coast.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
    }
    // the cross
    const [mx, my] = L.mark, s = W * 0.034;
    c.strokeStyle = RED; c.lineWidth = W / 95;
    c.beginPath(); c.moveTo(mx - s, my - s); c.lineTo(mx + s, my + s); c.moveTo(mx + s, my - s); c.lineTo(mx - s, my + s); c.stroke();
    rose(c, W * 0.87, H * 0.2, W * 0.06);
    const isl = islands()[clue.island];
    if (isl && !bottle) { c.font = `700 ${px * 1.15}px Georgia, "DejaVu Serif", serif`; c.fillStyle = INK; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(isl.name, W * 0.06, H * 0.06); }
  } else if (clue.how === 'named') {
    const L = namedLayout(clue, W, H), from = siteById(clue.from);
    placeMark(c, from?.kind ?? 'stones', L.from[0], L.from[1] + W * 0.02, W * 0.06);
    c.strokeStyle = INK; c.lineWidth = W / 220; c.setLineDash([W / 60, W / 80]);
    c.beginPath(); c.moveTo(L.from[0], L.from[1]); c.lineTo(L.to[0], L.to[1]); c.stroke(); c.setLineDash([]);
    // paces ticked along the way
    const n = 6;
    for (let k = 1; k < n; k++) { const u = k / n, x = L.from[0] + (L.to[0] - L.from[0]) * u, y = L.from[1] + (L.to[1] - L.from[1]) * u; c.beginPath(); c.arc(x, y, W / 260, 0, TAU); c.fillStyle = INK; c.fill(); }
    const [mx, my] = L.to, s = W * 0.034;
    c.strokeStyle = RED; c.lineWidth = W / 95;
    c.beginPath(); c.moveTo(mx - s, my - s); c.lineTo(mx + s, my + s); c.moveTo(mx + s, my - s); c.lineTo(mx - s, my + s); c.stroke();
    rose(c, W * 0.87, H * 0.2, W * 0.06);
    c.font = `700 ${px}px Georgia, "DejaVu Serif", serif`; c.fillStyle = INK; c.textAlign = 'left'; c.textBaseline = 'top';
    c.fillText(from?.name ?? KIND_NAMES[from?.kind] ?? '', W * 0.06, H * 0.06);
    c.font = `600 ${px * 1.05}px "Segoe Print", "Comic Neue", "DejaVu Sans", sans-serif`;
    const lx = (L.from[0] + L.to[0]) / 2, ly = (L.from[1] + L.to[1]) / 2;
    c.textAlign = 'center'; c.fillText(`${clue.paces} passos`, lx + W * 0.08, ly - px * 0.5);
    c.fillText(`${clue.bearing}° · ${bearingWord(clue.bearing)}`, lx + W * 0.08, ly + px * 0.8);
  }
  // the words, small at the foot (a bottle's note is mostly words)
  const top = bottle ? H * 0.66 : H * 0.8;
  wrap(c, clue.text ?? '', W * 0.07, top, W * 0.86, bottle ? px * 0.95 : px * 0.8, { colour: 'rgba(42, 36, 64, 0.88)' });
  return cv;
}

// ---- the mill board -------------------------------------------------------------------------------------------------

/** Where point i of the board is on a picture of `size` px with side `side` near the bottom: [x, y]. Pure. */
export function boardXY(i, size, side = 0) {
  const p = pointXY(i), s = side === 1 ? -1 : 1, k = size * 0.4 / 3;
  return [size / 2 + s * p.x * k, size / 2 + s * p.y * k];
}

/** The line of a mill a side has just closed at point `pt` (the first that holds it), or null. */
export function millLine(cells, side, pt) {
  if (pt == null || !millAt(cells, side, pt)) return null;
  return LINES.find((l) => l.includes(pt) && l.every((q) => cells[q] === side)) ?? null;
}

const SIDE_COL = [['#f4ead2', '#b8a47c'], ['#3a3450', '#18142a']];

/**
 * The board as a picture for a phone (a canvas, `size` px square): the carved lines, the points, the pieces, the last
 * move, a mill glowing, the pieces still in hand and those taken beside it. `side` is one's own (drawn near, below);
 * `hold` a point whose piece is lifted; `moves` points one may go to.
 */
export function boardCanvas(table, { size = 512, side = 0, hold = null, moves = [] } = {}) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const c = cv.getContext('2d'), S = size;
  // the wood, its grain, the carved square's border
  c.fillStyle = '#8a5a34'; c.fillRect(0, 0, S, S);
  const rnd = rngOf(7);
  c.strokeStyle = 'rgba(60, 34, 16, 0.25)'; c.lineWidth = S / 400;
  for (let k = 0; k < 40; k++) { const y = rnd() * S; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(S * 0.3, y + (rnd() - 0.5) * S * 0.03, S * 0.7, y + (rnd() - 0.5) * S * 0.03, S, y); c.stroke(); }
  c.fillStyle = '#a87448'; c.fillRect(S * 0.06, S * 0.06, S * 0.88, S * 0.88);
  c.strokeStyle = '#5a3418'; c.lineWidth = S / 160; c.strokeRect(S * 0.06, S * 0.06, S * 0.88, S * 0.88);
  // the lines: three squares, four across
  const P = (i) => boardXY(i, S, side);
  c.lineCap = 'round';
  const line = (a, b, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(...P(a)); c.lineTo(...P(b)); c.stroke(); };
  for (const [w, col] of [[S / 70, '#4a2810'], [S / 200, '#c89a6a']]) {
    for (let r = 0; r < 3; r++) for (let j = 0; j < 8; j++) line(r * 8 + j, r * 8 + ((j + 1) % 8), w, col);
    for (let j = 1; j < 8; j += 2) { line(j, 8 + j, w, col); line(8 + j, 16 + j, w, col); }
  }
  // a mill just closed glows
  const t = table ?? { cells: Array(24).fill(null), hand: [STARTING, STARTING], last: null };
  const last = t.last, mill = last ? millLine(t.cells, last.side, last.to) : null;
  if (mill && (t.removing || last.take != null)) {
    c.strokeStyle = 'rgba(255, 214, 110, 0.85)'; c.lineWidth = S / 32; c.beginPath(); c.moveTo(...P(mill[0])); c.lineTo(...P(mill[2])); c.stroke();
  }
  // the points: holes; the ones one may go to, lit
  const R = S * 0.035, mv = new Set(moves);
  for (let i = 0; i < 24; i++) {
    const [x, y] = P(i);
    c.fillStyle = '#3a200c'; c.beginPath(); c.arc(x, y, R * 0.45, 0, TAU); c.fill();
    if (mv.has(i)) { c.strokeStyle = 'rgba(255, 228, 140, 0.95)'; c.lineWidth = S / 120; c.beginPath(); c.arc(x, y, R * 1.15, 0, TAU); c.stroke(); }
  }
  // the pieces
  const piece = (x, y, s, r = R, lift = 0) => {
    const [top, rim] = SIDE_COL[s];
    c.fillStyle = 'rgba(20, 10, 4, 0.35)'; c.beginPath(); c.ellipse(x + r * 0.15, y + r * 0.25 + lift * 0.4, r * 1.02, r * 0.9, 0, 0, TAU); c.fill();
    c.fillStyle = rim; c.beginPath(); c.arc(x, y - lift, r, 0, TAU); c.fill();
    c.fillStyle = top; c.beginPath(); c.arc(x, y - r * 0.12 - lift, r * 0.86, 0, TAU); c.fill();
    c.strokeStyle = rim; c.lineWidth = r * 0.12; c.beginPath(); c.arc(x, y - r * 0.12 - lift, r * 0.5, 0, TAU); c.stroke();
  };
  for (let i = 0; i < 24; i++) if (t.cells[i] === 0 || t.cells[i] === 1) { const [x, y] = P(i); piece(x, y, t.cells[i], R, i === hold ? R * 0.9 : 0); }
  // the last move: where it came from, where it went, what was taken
  if (last) {
    const [x, y] = P(last.to); c.strokeStyle = 'rgba(255, 240, 200, 0.9)'; c.lineWidth = S / 200; c.beginPath(); c.arc(x, y, R * 1.35, 0, TAU); c.stroke();
    if (last.from != null) { const [fx, fy] = P(last.from); c.setLineDash([S / 90, S / 90]); c.beginPath(); c.arc(fx, fy, R * 0.9, 0, TAU); c.stroke(); c.setLineDash([]); }
    if (last.take != null) { const [tx, ty] = P(last.take); c.strokeStyle = 'rgba(200, 60, 40, 0.9)'; c.lineWidth = S / 120; c.beginPath(); c.moveTo(tx - R, ty - R); c.lineTo(tx + R, ty + R); c.moveTo(tx + R, ty - R); c.lineTo(tx - R, ty + R); c.stroke(); }
  }
  // beside the board: each side's pieces still in hand (in a row by its edge) and those taken (stacked in the corner)
  for (const s of [0, 1]) {
    const near = s === side, y = near ? S * 0.975 : S * 0.025, hand = t.hand?.[s] ?? 0, taken = STARTING - (t.hand ? totalOf(t, s) : STARTING);
    for (let k = 0; k < hand; k++) piece(S * 0.2 + k * S * 0.05, y, s, R * 0.62);
    for (let k = 0; k < taken; k++) piece(near ? S * 0.94 : S * 0.06, near ? S * 0.86 - k * S * 0.018 : S * 0.14 + k * S * 0.018, s, R * 0.55);
  }
  return cv;
}
