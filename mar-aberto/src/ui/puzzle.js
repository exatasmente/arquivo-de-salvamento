// Puzzle rooms, drawn: the eight signs the rooms speak in, the plan of the room one stands in (a small card at the corner,
// enlarged on a tap) and the writing of a lever room, which only the one in the alcove sees. The plan shows what the person
// could see standing there (a mirror room: their own half; a symbols room: their own room), so the two must talk to solve.
//
//   drawGlyph(g, i, cx, cy, r, color)    drawPlan(g, ui, rect, room, o)    drawWriting(g, ui, ex, big, onTap)

import { C, font, rr, text, button, typeScale } from './paint.js';
import { GLYPHS, toWorld, partOf, activeAt, doorOpen, loadOf, beamOf, shownTo } from '../world/explore.js';

const TAU = Math.PI * 2;

/** One of the eight signs (sol, lua, onda, peixe, estrela, âncora, concha, vento), centred, radius r. */
export function drawGlyph(g, i, cx, cy, r, color = C.ink) {
  g.save(); g.strokeStyle = color; g.fillStyle = color; g.lineWidth = Math.max(2, r * 0.16); g.lineCap = 'round'; g.lineJoin = 'round';
  switch (i) {
    case 0: g.beginPath(); g.arc(cx, cy, r * 0.42, 0, TAU); g.fill(); for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; g.beginPath(); g.moveTo(cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62); g.lineTo(cx + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95); g.stroke(); } break;
    case 1: g.beginPath(); g.arc(cx, cy, r * 0.8, 0.55 * Math.PI, 1.55 * Math.PI); g.arc(cx + r * 0.38, cy - r * 0.05, r * 0.66, 1.4 * Math.PI, 0.6 * Math.PI, true); g.closePath(); g.fill(); break;
    case 2: for (const dy of [-0.32, 0.18]) { g.beginPath(); g.moveTo(cx - r * 0.9, cy + r * dy); for (let k = 0; k < 3; k++) { const x0 = cx - r * 0.9 + k * r * 0.6; g.quadraticCurveTo(x0 + r * 0.15, cy + r * (dy - 0.3), x0 + r * 0.3, cy + r * dy); g.quadraticCurveTo(x0 + r * 0.45, cy + r * (dy + 0.3), x0 + r * 0.6, cy + r * dy); } g.stroke(); } break;
    case 3: g.beginPath(); g.ellipse(cx - r * 0.1, cy, r * 0.62, r * 0.38, 0, 0, TAU); g.fill(); g.beginPath(); g.moveTo(cx + r * 0.45, cy); g.lineTo(cx + r * 0.95, cy - r * 0.38); g.lineTo(cx + r * 0.95, cy + r * 0.38); g.closePath(); g.fill(); g.fillStyle = C.paper; g.beginPath(); g.arc(cx - r * 0.4, cy - r * 0.08, r * 0.08, 0, TAU); g.fill(); break;
    case 4: g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k / 10) * TAU, rr2 = k % 2 ? r * 0.4 : r * 0.95; g.lineTo(cx + Math.cos(a) * rr2, cy + Math.sin(a) * rr2); } g.closePath(); g.fill(); break;
    case 5: g.beginPath(); g.moveTo(cx, cy - r * 0.8); g.lineTo(cx, cy + r * 0.8); g.moveTo(cx - r * 0.42, cy - r * 0.3); g.lineTo(cx + r * 0.42, cy - r * 0.3); g.moveTo(cx - r * 0.85, cy + r * 0.2); g.quadraticCurveTo(cx - r * 0.8, cy + r * 0.85, cx, cy + r * 0.8); g.quadraticCurveTo(cx + r * 0.8, cy + r * 0.85, cx + r * 0.85, cy + r * 0.2); g.stroke(); g.beginPath(); g.arc(cx, cy - r * 0.8, r * 0.14, 0, TAU); g.stroke(); break;
    case 6: g.beginPath(); g.moveTo(cx, cy + r * 0.8); g.bezierCurveTo(cx - r * 1.2, cy + r * 0.2, cx - r * 0.9, cy - r * 0.9, cx, cy - r * 0.8); g.bezierCurveTo(cx + r * 0.9, cy - r * 0.9, cx + r * 1.2, cy + r * 0.2, cx, cy + r * 0.8); g.closePath(); g.fill(); g.strokeStyle = C.paper; g.lineWidth = Math.max(1.5, r * 0.1); for (const k of [-0.5, 0, 0.5]) { g.beginPath(); g.moveTo(cx, cy + r * 0.7); g.lineTo(cx + k * r * 0.95, cy - r * 0.55); g.stroke(); } break;
    default: for (const [dy, len] of [[-0.45, 0.9], [0, 0.75], [0.45, 0.9]]) { g.beginPath(); g.moveTo(cx - r * 0.9, cy + r * dy); g.lineTo(cx + r * (len - 0.5), cy + r * dy); g.bezierCurveTo(cx + r * (len + 0.1), cy + r * dy, cx + r * (len + 0.1), cy + r * (dy - 0.35), cx + r * (len - 0.25), cy + r * (dy - 0.35)); g.stroke(); } break;
  }
  g.restore();
}

/** A sign in a round plate, with its name under it. */
export function glyphCard(g, i, x, y, w, h, o = {}) {
  g.fillStyle = o.fill ?? C.paper; rr(g, x, y, w, h, 12); g.fill(); g.strokeStyle = o.edge ?? C.ink; g.lineWidth = o.lw ?? 2; rr(g, x + 1, y + 1, w - 2, h - 2, 12); g.stroke();
  const gh = h - (o.name === false ? 0 : (o.size ?? 15) + 8);
  drawGlyph(g, i, x + w / 2, y + gh / 2 + 3, Math.min(w, gh) * 0.36, o.color ?? C.ink);
  if (o.name !== false) text(g, GLYPHS[i] ?? '', x + w / 2, y + h - (o.size ?? 15) * 0.8 - 2, { size: o.size ?? 15, bold: true, color: C.ink2, align: 'center' });
}

const PLAN_INK = '#2d3558';

/**
 * The plan of a room in `rect`. `room` = { site, plan, puz, t, local, solved } (src/play/explore-puzzle.js roomNow) and
 * `me` the world point where I stand. The entrance is at the foot of the card, the back of the room at the top.
 */
export function drawPlan(g, ui, rect, room, o = {}) {
  const { site, plan, puz, t, local } = room, { x, y, w, h } = rect, small = o.small;
  g.save();
  g.fillStyle = 'rgba(244, 236, 217, 0.94)'; rr(g, x, y, w, h, 12); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 2; rr(g, x + 1, y + 1, w - 2, h - 2, 12); g.stroke();
  g.beginPath(); rr(g, x + 3, y + 3, w - 6, h - 6, 10); g.clip();
  const hw = 0.55 * site.r + 0.8, zm = 0.55 * site.r + 1.2, pad = small ? 8 : 16, head = small ? 0 : 0;
  const k = Math.min((w - pad * 2) / (hw * 2), (h - pad * 2 - head) / (zm * 2));
  const ox = x + w / 2, oy = y + h / 2 + head / 2;
  const P = (lx, lz) => [ox - lx * k, oy + lz * k];            // the entrance (z > 0) at the foot; an entering person's right is −x
  const unit = (p) => P(p.x, p.z);
  // the room's floor and its walls
  g.fillStyle = '#e4d6b0'; { const [a, b] = P(hw, zm), [c, d] = P(-hw, -zm); g.fillRect(Math.min(a, c), Math.min(b, d), Math.abs(c - a), Math.abs(d - b)); }
  g.strokeStyle = PLAN_INK; g.lineWidth = 3; { const [a, b] = P(hw, zm), [c, d] = P(-hw, -zm); g.strokeRect(Math.min(a, c), Math.min(b, d), Math.abs(c - a), Math.abs(d - b)); }
  const dotR = Math.max(3.5, k * 0.5), cap = (txt, px, py, o2 = {}) => { if (!small) text(g, txt, px, py, { size: o2.size ?? 14, bold: true, color: o2.color ?? C.ink2, align: 'center' }); };
  const chest = unit(plan.chest);
  const drawChest = () => { g.fillStyle = room.solved ? C.gold : '#9a7a4a'; rr(g, chest[0] - 9, chest[1] - 6, 18, 12, 3); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 1.5; rr(g, chest[0] - 9, chest[1] - 6, 18, 12, 3); g.stroke(); };
  switch (plan.kind) {
    case 'plates': {
      for (const p of plan.parts) {
        const [px, py] = unit(p);
        if (p.type === 'door') { const open = doorOpen(plan, puz, p.id, t); g.strokeStyle = open ? C.green : '#6b3f1d'; g.lineWidth = open ? 3 : 6; if (open) g.setLineDash([5, 5]); g.beginPath(); g.moveTo(px - (p.w / 2) * k, py); g.lineTo(px + (p.w / 2) * k, py); g.stroke(); g.setLineDash([]); }
      }
      for (const p of plan.parts) {
        const [px, py] = unit(room.whereIs ? room.whereIs(p) : p);
        if (p.type === 'plate') { const on = activeAt(plan, puz, p.id, t); g.fillStyle = on ? C.gold : '#cdb98a'; g.beginPath(); g.arc(px, py, p.r * k, 0, TAU); g.fill(); g.strokeStyle = PLAN_INK; g.lineWidth = 2.5; g.stroke(); if (on) { g.strokeStyle = C.paper; g.lineWidth = 2; g.beginPath(); g.arc(px, py, p.r * k * 0.5, 0, TAU); g.stroke(); } }
        if (p.type === 'crate') { g.fillStyle = '#9a6b3a'; g.fillRect(px - 8, py - 8, 16, 16); g.strokeStyle = C.ink; g.lineWidth = 2; g.strokeRect(px - 8, py - 8, 16, 16); g.beginPath(); g.moveTo(px - 8, py - 8); g.lineTo(px + 8, py + 8); g.moveTo(px + 8, py - 8); g.lineTo(px - 8, py + 8); g.stroke(); }
      }
      drawChest(); break;
    }
    case 'levers': {
      const down = puz.down ?? {}, seq = plan.seq;
      for (const p of plan.parts) {
        const [px, py] = unit(p);
        if (p.type === 'lever') { g.fillStyle = down[p.id] ? C.green : '#cdb98a'; g.beginPath(); g.arc(px, py, Math.max(10, k * 0.9), 0, TAU); g.fill(); g.strokeStyle = PLAN_INK; g.lineWidth = 2; g.stroke(); drawGlyph(g, p.glyph, px, py, Math.max(7, k * 0.6), PLAN_INK); }
        if (p.type === 'inscription') { g.fillStyle = '#f7efd6'; rr(g, px - 10, py - 8, 20, 16, 3); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 1.5; rr(g, px - 10, py - 8, 20, 16, 3); g.stroke(); g.strokeStyle = C.ink2; g.beginPath(); g.moveTo(px - 6, py - 3); g.lineTo(px + 6, py - 3); g.moveTo(px - 6, py + 2); g.lineTo(px + 6, py + 2); g.stroke(); }
      }
      cap(`${puz.progress ?? 0} de ${seq.length}`, ox, y + 18, { size: o.size ?? 15 });
      drawChest(); break;
    }
    case 'mirrors': {
      const { cols, rows } = plan.grid, src = plan.parts.find((p) => p.type === 'source'), tgt = plan.parts.find((p) => p.type === 'target');
      const mine = local.x < 0 ? 0 : 1, beam = beamOf(plan, puz);
      // the wall between the two halves
      g.strokeStyle = '#6b3f1d'; g.lineWidth = 5; { const [a, b] = P(0, zm), [c, d] = P(0, -zm); g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
      const ofCol = (cl) => (cl < cols / 2 ? 0 : 1);
      // the beam, only through the half I stand in
      g.strokeStyle = '#e0a020'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); let pen = false;
      const cs = plan.grid.cell, centre = (cl, rw) => P(src.x + (cl - src.col) * cs, src.z - (rw - src.row) * cs);
      for (const [cl, rw] of beam.path) { if (ofCol(cl) !== mine) { pen = false; continue; } const [px, py] = centre(cl, rw); if (!pen) { g.moveTo(px, py); pen = true; } else g.lineTo(px, py); }
      g.stroke();
      for (const p of plan.parts) {
        if (p.type !== 'mirror') continue;
        const [px, py] = unit(p), mineSide = p.side === mine, st = puz.parts[p.id] ?? 0, s = Math.max(9, k * 0.95);
        if (!mineSide) { g.fillStyle = 'rgba(31,41,84,0.18)'; g.beginPath(); g.arc(px, py, 7, 0, TAU); g.fill(); continue; }
        g.strokeStyle = '#3f6d8a'; g.lineWidth = 5; g.beginPath(); if (st === 0) { g.moveTo(px - s, py + s); g.lineTo(px + s, py - s); } else { g.moveTo(px - s, py - s); g.lineTo(px + s, py + s); } g.stroke();
      }
      { const [px, py] = unit(src); g.fillStyle = '#e0a020'; g.beginPath(); g.arc(px, py, 7, 0, TAU); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 2; g.stroke(); }
      { const [px, py] = unit(tgt); g.fillStyle = beam.hit ? '#e0a020' : '#9aa0b8'; g.beginPath(); g.moveTo(px, py - 10); g.lineTo(px + 9, py); g.lineTo(px, py + 10); g.lineTo(px - 9, py); g.closePath(); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 2; g.stroke(); }
      drawChest(); break;
    }
    case 'weights': {
      const stones = plan.parts.filter((p) => p.type === 'stone'), load = loadOf(plan, puz, t);
      for (const p of plan.parts) {
        const [px, py] = unit(p);
        if (p.type === 'pan') { g.fillStyle = '#cdb98a'; g.beginPath(); g.arc(px, py, p.r * k, 0, TAU); g.fill(); g.strokeStyle = PLAN_INK; g.lineWidth = 2.5; g.stroke(); text(g, p.id === 'pa' ? String(plan.load) : String(load), px, py, { size: small ? 14 : 18, bold: true, align: 'center', color: p.id === 'pb' && load === plan.load ? C.green : C.ink }); }
        if (p.type === 'stone') { const on = puz.parts[p.id]?.on; const q = unit(on ? partOf(plan, 'pb') : p); g.fillStyle = on ? '#8d8d86' : '#a9a9a0'; g.beginPath(); g.arc(q[0] + (on ? 7 : 0), q[1] + (on ? -6 : 0), 9, 0, TAU); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 1.5; g.stroke(); text(g, String(p.w), q[0] + (on ? 7 : 0), q[1] + (on ? -6 : 0), { size: 12, bold: true, color: C.paper, align: 'center' }); }
      }
      void stones; drawChest(); break;
    }
    case 'symbols': {
      g.strokeStyle = '#6b3f1d'; g.lineWidth = 5; { const [a, b] = P(0, zm), [c, d] = P(0, -zm * 0.55); g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
      const shown = shownTo(plan, puz, site, [o.at?.[0] ?? 0, o.at?.[1] ?? 0]);
      for (const p of plan.parts) {
        if (p.type !== 'display' && p.type !== 'dial') continue;
        const [px, py] = unit(p), mineRoom = shown && p.room === shown.room, r2 = Math.max(10, k * 0.85);
        g.fillStyle = mineRoom ? (p.type === 'display' ? '#efe3c0' : '#cdd9e2') : 'rgba(31,41,84,0.12)'; g.beginPath(); g.arc(px, py, r2, 0, TAU); g.fill();
        if (mineRoom) { g.strokeStyle = PLAN_INK; g.lineWidth = p.type === 'dial' ? 3 : 1.5; g.stroke(); drawGlyph(g, p.type === 'display' ? p.sym : puz.parts[p.id], px, py, r2 * 0.68, PLAN_INK); }
      }
      drawChest(); break;
    }
    default: break;
  }
  // me
  { const [mx, my] = P(local.x, local.z); g.fillStyle = '#2a5ab0'; g.beginPath(); g.arc(mx, my, dotR, 0, TAU); g.fill(); g.strokeStyle = C.paper; g.lineWidth = 2; g.stroke(); }
  g.restore();
}

/** The lever order, written in the alcove: shown only to the one standing there. A small card, or the whole screen's width on a tap. */
export function drawWriting(g, ui, ex, phone, onTap) {
  const W = ui.W, sf = ui.safe, T = typeScale(phone), n = ex.ins.length, big = ex.big;
  const cw = big ? Math.min(110, (W - 60) / n) : 64, gap = big ? 12 : 8, w = n * cw + (n - 1) * gap + 28, h = big ? cw + 78 : cw + 52;
  const x = (W - w) / 2, y = big ? Math.max(sf.t + 90, ui.H * 0.2) : sf.t + (phone ? 70 : 64);
  const s = ui.hit('writing', x, y, w, h, { act: onTap, nav: false });
  g.fillStyle = 'rgba(0,0,0,0.3)'; rr(g, x + 3, y + 5, w, h, 14); g.fill();
  g.fillStyle = '#efe3c0'; rr(g, x, y, w, h, 14); g.fill(); g.strokeStyle = s.hover ? C.accent : '#8a6a3a'; g.lineWidth = 3; rr(g, x + 1.5, y + 1.5, w - 3, h - 3, 14); g.stroke();
  text(g, 'A ordem das alavancas', x + w / 2, y + 20, { size: big ? T.label : T.small, bold: true, serif: true, align: 'center', max: w - 16 });
  ex.ins.forEach((gl, i) => {
    const cx = x + 14 + i * (cw + gap);
    glyphCard(g, gl, cx, y + 36, cw, cw + (big ? 20 : 0), { size: big ? 16 : 14, name: big });
    text(g, String(i + 1), cx + 9, y + 49, { size: 13, bold: true, color: C.ink3 });
  });
  if (!big && phone) text(g, 'toque para ampliar', x + w / 2, y + h - 11, { size: 14, color: C.ink3, align: 'center' });
}
