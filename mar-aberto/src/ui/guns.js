// The ship's gun in the hand: the sight in the middle of the view (a ring that fills as the gun is made ready), what
// the gun is and what it has, and on a phone a big drawn button to fire (a drag anywhere on the right aims).
//   drawGuns(g, ui, m, a, { touch }): m is fight.hud().gun; a: { fire, leave }.
import { C, font, rr, text, keycap } from './paint.js';

const TAU = Math.PI * 2;
export function drawGuns(g, ui, m, a, { touch }) {
  const W = ui.W, H = ui.H, sf = ui.safe, cx = W / 2, cy = H / 2, ready = m.ready >= 1;
  // the sight
  g.strokeStyle = 'rgba(18,22,42,0.7)'; g.lineWidth = 6; g.beginPath(); g.arc(cx, cy, 20, 0, TAU); g.stroke();
  g.strokeStyle = ready ? 'rgba(244,236,217,0.95)' : 'rgba(244,236,217,0.4)'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, 20, -Math.PI / 2, -Math.PI / 2 + TAU * m.ready); g.stroke();
  g.strokeStyle = ready ? C.hudInk : 'rgba(244,236,217,0.4)'; g.lineWidth = 2;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.beginPath(); g.moveTo(cx + dx * 26, cy + dy * 26); g.lineTo(cx + dx * 40, cy + dy * 40); g.stroke(); }
  g.fillStyle = ready ? '#ff8a70' : 'rgba(244,236,217,0.5)'; g.beginPath(); g.arc(cx, cy, 2.5, 0, TAU); g.fill();
  // the name and what it has
  const size = touch ? 16 : 15, label = `${m.name}${m.ammo != null ? ` · ${m.ammo >= 99 ? 'balas à vontade' : `${m.ammo} balas`}` : ''}`;
  g.font = font(size, { bold: true }); const w = g.measureText(label).width + 28, y = touch ? sf.t + 30 : H - sf.b - 86;
  g.fillStyle = C.hud; rr(g, cx - w / 2, y - size, w, size * 2, size); g.fill(); text(g, label, cx, y, { size, bold: true, color: C.hudInk, align: 'center' });
  if (m.ammo === 0) text(g, 'sem balas no porão: faça balas na forja', cx, y + 34, { size, bold: true, color: '#ffb59c', align: 'center' });
  if (!touch) {
    const y2 = H - sf.b - 124; g.font = font(14, { bold: true });
    const parts = [['clique', 'dispara'], ['Espaço', 'também']]; let tw = 24; for (const [k, t] of parts) tw += keycap(g, k, 0, 0, { size: 11, measure: true }) + 6 + g.measureText(t).width + 14;
    g.fillStyle = C.hud; rr(g, cx - tw / 2, y2 - 16, tw, 32, 16); g.fill(); let xx = cx - tw / 2 + 12;
    for (const [k, t] of parts) { xx += keycap(g, k, xx, y2, { size: 11, dark: true }) + 6; text(g, t, xx, y2, { size: 14, bold: true, color: C.hudInk }); xx += g.measureText(t).width + 14; }
  } else {
    const r = 54, bx = W - sf.r - 20 - 46 - 6, by = H - sf.b - 26 - 46 - 118;
    const s = ui.hit('gun:fire', bx - r, by - r, r * 2, r * 2, { act: () => a.fire() });
    g.fillStyle = s.pressed ? C.accent : ready ? 'rgba(181,72,47,0.9)' : 'rgba(18,22,42,0.55)'; g.beginPath(); g.arc(bx, by, r, 0, TAU); g.fill();
    g.strokeStyle = C.hudInk; g.lineWidth = 3; g.beginPath(); g.arc(bx, by, r - 2, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(244,236,217,0.95)'; g.lineWidth = 6; g.beginPath(); g.arc(bx, by, r - 9, -Math.PI / 2, -Math.PI / 2 + TAU * m.ready); g.stroke();
    text(g, ready ? 'FOGO' : '…', bx, by, { size: 20, bold: true, color: C.hudInk, align: 'center' });
    const lr = 30, lx = bx - 92, ly = by + 40, s2 = ui.hit('gun:leave', lx - lr, ly - lr, lr * 2, lr * 2, { act: () => a.leave() });
    g.fillStyle = s2.pressed ? C.accent : C.hud; g.beginPath(); g.arc(lx, ly, lr, 0, TAU); g.fill(); g.strokeStyle = C.hudLine; g.lineWidth = 2; g.beginPath(); g.arc(lx, ly, lr - 1, 0, TAU); g.stroke();
    text(g, 'soltar', lx, ly, { size: 15, bold: true, color: C.hudInk, align: 'center' });
  }
  return true;
}
