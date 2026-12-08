// What the pilot reads, drawn small in the corner in the world's look: height over what is below, speed, the pack's
// charge, the motor's throttle, a warning when the wing is losing its lift, and the wind's arrow. No numbers wall:
// two numbers and three small gauges. On a phone the throttle is a slider on the right and the one round button
// lets go of the balloon or folds the wing.
//
//   drawFlight(g, ui, m, a, h) — m: { mode: 'balloon' | 'wing' | 'down', agl, kmh, charge, thr, warn, stall, wind: { rel, ms },
//     touch, keyWord }, a: { wings(), thr(v) }, h: { pill, roundBtn } the HUD's own helpers.

import { C, font, rr, text } from './paint.js';

const TAU = Math.PI * 2;

/** The wind's arrow in a small dial: it points where the wind pushes, as seen from the nose (up is dead astern's push). */
function windDial(g, cx, cy, r, w) {
  g.fillStyle = C.hud; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
  g.strokeStyle = C.hudLine; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, r - 0.75, 0, TAU); g.stroke();
  // the nose: a small mark at the top
  g.fillStyle = C.hudInk; g.beginPath(); g.moveTo(cx, cy - r + 2); g.lineTo(cx - 4, cy - r + 9); g.lineTo(cx + 4, cy - r + 9); g.closePath(); g.fill();
  g.save(); g.translate(cx, cy); g.rotate(w.rel);
  const len = r * (0.35 + 0.5 * Math.min(1, w.ms / 14));
  g.strokeStyle = '#8fd0e8'; g.fillStyle = '#8fd0e8'; g.lineWidth = 3; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, len * 0.9); g.lineTo(0, -len * 0.9); g.stroke();
  g.beginPath(); g.moveTo(0, -len); g.lineTo(-6, -len + 10); g.lineTo(6, -len + 10); g.closePath(); g.fill();
  g.restore();
  text(g, `${Math.round(w.ms)}`, cx, cy + r + 11, { size: 13, bold: true, color: C.hudInk, align: 'center' });
}

function bar(g, x, y, w, h, k, col, tick = null) {
  g.fillStyle = 'rgba(244,236,217,0.18)'; rr(g, x, y, w, h, h / 2); g.fill();
  if (k > 0.01) { g.fillStyle = col; rr(g, x, y, Math.max(h, w * k), h, h / 2); g.fill(); }
  if (tick != null) { g.fillStyle = C.hudInk; g.fillRect(x + w * tick - 1.5, y - 3, 3, h + 6); }
}

export function drawFlight(g, ui, m, a, h) {
  const W = ui.W, H = ui.H, sf = ui.safe, touch = m.touch, big = touch ? 18 : 16;
  const lowCharge = m.charge < 0.2;
  // the cluster: height and speed, the charge and the motor
  const cw = touch ? 196 : 214, ch = touch ? 92 : 100;
  const cx = sf.l + 12, cy = touch ? sf.t + 12 : H - sf.b - 14 - ch;
  g.fillStyle = C.hud; rr(g, cx, cy, cw, ch, 14); g.fill(); g.strokeStyle = C.hudLine; g.lineWidth = 1; rr(g, cx + 0.5, cy + 0.5, cw - 1, ch - 1, 14); g.stroke();
  text(g, 'altura', cx + 14, cy + 15, { size: 13, color: 'rgba(244,236,217,0.7)' });
  text(g, `${Math.max(0, Math.round(m.agl))} m`, cx + 14, cy + 38, { size: 26, bold: true, color: C.hudInk });
  text(g, 'velocidade', cx + cw / 2 + 4, cy + 15, { size: 13, color: 'rgba(244,236,217,0.7)' });
  text(g, `${Math.round(m.kmh)}`, cx + cw / 2 + 4, cy + 38, { size: 26, bold: true, color: C.hudInk });
  text(g, 'km/h', cx + cw / 2 + 4 + 14 + String(Math.round(m.kmh)).length * 14, cy + 41, { size: 13, color: 'rgba(244,236,217,0.7)' });
  const bx = cx + 14, bw = cw - 28;
  text(g, 'carga', bx, cy + 62, { size: 13, color: 'rgba(244,236,217,0.7)' });
  bar(g, bx + 50, cy + 56, bw - 50, 11, m.charge, lowCharge ? '#e07a5f' : '#9fd49b');
  if (m.mode === 'wing') { text(g, 'motor', bx, cy + 82, { size: 13, color: 'rgba(244,236,217,0.7)' }); bar(g, bx + 50, cy + 76, bw - 50, 11, m.thr, '#f2c66d'); }
  else text(g, m.keyWord, bx, cy + 82, { size: 13, color: 'rgba(244,236,217,0.7)', max: bw });
  // the wind
  windDial(g, cx + cw + 14 + 28, cy + 28 + (touch ? 0 : ch - 56), 28, m.wind);
  // a warning that does not nag
  if (m.warn > 0.3 || m.stall) {
    const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 120);
    g.globalAlpha = m.stall ? 1 : Math.max(0.5, pulse);
    const msg = m.stall ? 'Asa sem sustentação · solte o nariz' : 'Quase sem sustentação';
    g.font = font(big, { bold: true });
    const tw = Math.min(W - 40, g.measureText(msg).width + 36), px = W / 2 - tw / 2, py = sf.t + (touch ? 60 : 44);
    g.fillStyle = 'rgba(179, 38, 30, 0.88)'; rr(g, px, py, tw, big * 2.2, big * 1.1); g.fill();
    text(g, msg, W / 2, py + big * 1.1 + 1, { size: big, bold: true, color: '#fff7ea', align: 'center', max: tw - 24 });
    g.globalAlpha = 1;
  }
  // a computer: the keys at the foot; a phone: the slider and the one round button
  if (!touch) {
    const parts = m.mode === 'balloon'
      ? [{ k: 'L', t: 'abrir a asa' }, { k: 'W A S D', t: 'guiar' }]
      : m.mode === 'wing'
        ? [{ k: 'mouse', t: 'inclinar' }, { k: 'R F', t: 'motor' }, { k: 'L', t: 'dobrar a asa' }]
        : [];
    if (parts.length) h.pill(g, parts, W / 2, H - sf.b - 24, { size: 15, maxW: W - 40 });
  } else {
    const R = 46, ax = W - sf.r - 20 - R, ay = H - sf.b - 26 - R;
    if (m.mode !== 'down') h.roundBtn(g, ui, 'fly:wings', ax, ay, R, m.mode === 'balloon' ? 'Soltar' : 'Dobrar', { primary: true, act: () => a.wings(), size: 16 });
    if (m.mode === 'wing') {
      const th = Math.max(110, Math.min(220, H * 0.34)), tx = W - sf.r - 22 - 22, y1 = ay - R - 30, y0 = y1 - th;
      text(g, 'motor', tx, y0 - 22, { size: 16, bold: true, color: C.hudInk, align: 'center' });
      g.fillStyle = C.hud; rr(g, tx - 22, y0 - 8, 44, th + 16, 22); g.fill(); g.strokeStyle = C.hudLine; g.lineWidth = 1.5; rr(g, tx - 21.5, y0 - 7.5, 43, th + 15, 22); g.stroke();
      const fillH = m.thr * th;
      if (fillH > 1) { g.fillStyle = m.charge > 0.01 ? 'rgba(242,198,109,0.85)' : 'rgba(244,236,217,0.3)'; rr(g, tx - 8, y1 - fillH, 16, fillH, 8); g.fill(); }
      const hy = y1 - m.thr * th;
      g.fillStyle = C.hudInk; g.beginPath(); g.arc(tx, hy, 17, 0, TAU); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 2; g.stroke();
      ui.hit('fly:thr', tx - 30, y0 - 20, 60, th + 40, { nav: false, drag: (ph, p) => { if (ph !== 'up') a.thr(Math.max(0, Math.min(1, (y1 - p.y) / th))); } });
    }
  }
  return true;
}
