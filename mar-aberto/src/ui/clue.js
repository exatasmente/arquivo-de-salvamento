// A treasure clue as a picture: a stretch of coast with a cross for a map from a bottle, a compass with a heading and a
// count of paces for a map that starts from a named place. Used in the diary, enlarged in a page of its own, and small
// in the hand. Plain canvas drawing in the ink of the rest of the interface; the words are the clue's own.

import { C, font, rr, text, wrap, fit } from './paint.js';
import { islands, wrapDx } from '../world/island.js';
import { siteById, bearingWord } from '../world/explore.js';

const TAU = Math.PI * 2;

/** Draws the clue in the rect (x, y, w, h). `o.small` leaves the words out; `o.size` is the text size. */
export function drawClue(g, x, y, w, h, clue, o = {}) {
  g.save();
  g.fillStyle = '#efe3c0'; rr(g, x, y, w, h, 12); g.fill();
  g.strokeStyle = '#8a6a3a'; g.lineWidth = 2; rr(g, x + 1, y + 1, w - 2, h - 2, 12); g.stroke();
  g.beginPath(); rr(g, x + 3, y + 3, w - 6, h - 6, 10); g.clip();
  // stains of age, a few
  g.fillStyle = 'rgba(150, 110, 50, 0.08)'; for (const [fx, fy, fr] of [[0.2, 0.8, 0.3], [0.85, 0.2, 0.25], [0.6, 0.9, 0.2]]) { g.beginPath(); g.arc(x + w * fx, y + h * fy, Math.min(w, h) * fr, 0, TAU); g.fill(); }
  const size = o.size ?? 15, tx = o.small ? 0 : size * 3.2, ph = h - tx, pad = 14;
  if (o.pic) {
    // the world's own picture of the paper, fitted whole into the room there is
    const k = Math.min((w - 8) / o.pic.width, (ph - 8) / o.pic.height);
    g.drawImage(o.pic, x + (w - o.pic.width * k) / 2, y + 4 + (ph - 8 - o.pic.height * k) / 2, o.pic.width * k, o.pic.height * k);
  } else if (clue.how === 'coast') {
    const pts = clue.coast, mk = clue.mark, isl = islands()[clue.island];
    const rel = (p) => [wrapDx(p[0] - pts[4][0]), p[1] - pts[4][1]];
    const all = [...pts.map(rel), rel(mk)];
    const minX = Math.min(...all.map((p) => p[0])), maxX = Math.max(...all.map((p) => p[0])), minZ = Math.min(...all.map((p) => p[1])), maxZ = Math.max(...all.map((p) => p[1]));
    const sx = (w - pad * 2) / Math.max(1, maxX - minX), sz = (ph - pad * 2) / Math.max(1, maxZ - minZ), s = Math.min(sx, sz);
    const ox = x + w / 2 - ((minX + maxX) / 2) * s, oy = y + ph / 2 - ((minZ + maxZ) / 2) * s;
    const P = (p) => { const r = rel(p); return [ox + r[0] * s, oy + r[1] * s]; };
    // the land: filled on the side of the island's middle
    const poly = pts.map(P), ctr = isl ? P([isl.x, isl.z]) : null;
    g.fillStyle = 'rgba(147, 170, 110, 0.5)';
    g.beginPath(); g.moveTo(poly[0][0], poly[0][1]);
    for (const p of poly) g.lineTo(p[0], p[1]);
    const far = ctr ? [ctr[0], ctr[1]] : [x + w / 2, y + ph / 2], dxm = far[0] - poly[4][0], dzm = far[1] - poly[4][1], m = Math.hypot(dxm, dzm) || 1, reach = Math.max(w, ph);
    g.lineTo(poly[8][0] + (dxm / m) * reach, poly[8][1] + (dzm / m) * reach); g.lineTo(poly[0][0] + (dxm / m) * reach, poly[0][1] + (dzm / m) * reach); g.closePath(); g.fill();
    g.strokeStyle = C.ink; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath(); poly.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke();
    // waves on the sea side
    g.strokeStyle = 'rgba(53, 100, 120, 0.5)'; g.lineWidth = 1.6;
    for (let i = 1; i < 8; i += 2) { const p = poly[i], q = [p[0] - (dxm / m) * 16, p[1] - (dzm / m) * 16]; g.beginPath(); g.moveTo(q[0] - 7, q[1]); g.quadraticCurveTo(q[0] - 3.5, q[1] - 4, q[0], q[1]); g.quadraticCurveTo(q[0] + 3.5, q[1] + 4, q[0] + 7, q[1]); g.stroke(); }
    const [cx, cy] = P(mk); g.strokeStyle = C.red; g.lineWidth = 5; g.lineCap = 'round'; const k = Math.max(9, Math.min(16, Math.min(w, ph) * 0.07));
    g.beginPath(); g.moveTo(cx - k, cy - k); g.lineTo(cx + k, cy + k); g.moveTo(cx + k, cy - k); g.lineTo(cx - k, cy + k); g.stroke();
  } else {
    // a compass, the heading, and the way
    const R = Math.min(w, ph) * 0.34, cx = x + w / 2, cy = y + ph / 2, a = (clue.bearing ?? 0) * Math.PI / 180;
    g.strokeStyle = C.ink2; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke();
    g.lineWidth = 1.5; for (let i = 0; i < 16; i++) { const t = (i / 16) * TAU, l = i % 4 === 0 ? 0.82 : 0.92; g.beginPath(); g.moveTo(cx + Math.sin(t) * R * l, cy - Math.cos(t) * R * l); g.lineTo(cx + Math.sin(t) * R, cy - Math.cos(t) * R); g.stroke(); }
    text(g, 'N', cx, cy - R - 12, { size: Math.max(14, size), bold: true, serif: true, align: 'center' });
    g.strokeStyle = C.red; g.fillStyle = C.red; g.lineWidth = 5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.sin(a) * R * 0.9, cy - Math.cos(a) * R * 0.9); g.stroke();
    g.beginPath(); g.moveTo(cx + Math.sin(a) * R * 1.02, cy - Math.cos(a) * R * 1.02); g.lineTo(cx + Math.sin(a - 0.25) * R * 0.78, cy - Math.cos(a - 0.25) * R * 0.78); g.lineTo(cx + Math.sin(a + 0.25) * R * 0.78, cy - Math.cos(a + 0.25) * R * 0.78); g.closePath(); g.fill();
    g.fillStyle = C.ink; g.beginPath(); g.arc(cx, cy, 6, 0, TAU); g.fill();
    // footprints along the heading
    g.fillStyle = 'rgba(31, 41, 84, 0.55)';
    for (let i = 1; i <= 4; i++) { const d = R * (1.15 + i * 0.1), fx = cx + Math.sin(a) * d, fy = cy - Math.cos(a) * d; if (fx < x + 8 || fx > x + w - 8 || fy < y + 8 || fy > y + ph - 8) break; g.beginPath(); g.ellipse(fx + (i % 2 ? 4 : -4), fy, 3, 5, a, 0, TAU); g.fill(); }
  }
  g.restore();
  if (!o.small) {
    const from = clue.from ? siteById(clue.from)?.name : null;
    const words = clue.how === 'named' ? `Parta de “${from ?? 'um lugar'}”, rumo ${bearingWord(clue.bearing)}, e conte ${clue.paces} passos.` : clue.text;
    g.font = font(size);
    const lines = wrap(g, words, w - 28, 3);
    lines.forEach((l, i) => text(g, l, x + w / 2, y + h - tx / 2 - ((lines.length - 1) / 2 - i) * size * 1.25, { size, color: C.ink, align: 'center', serif: true }));
  }
}
