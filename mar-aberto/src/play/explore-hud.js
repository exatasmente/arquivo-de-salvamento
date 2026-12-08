// What exploration draws over the world while one plays: a find's toast with its pictures, the quest being followed (an
// arrow at the edge of the view with the distance), the shovel's warm-cold meter, the clue held in the hand, the plan of
// the puzzle room one stands in (small, enlarged on a tap) and the writing of the alcove. Drawn after the HUD; the model
// `m` is the plain data of explore.model() (its JSON is the signature), `ex` the live module for what moves.

import { C, font, rr, text, button, typeScale, fit } from '../ui/paint.js';
import { drawPlan, drawWriting } from '../ui/puzzle.js';
import { drawClue } from '../ui/clue.js';
import { metres } from '../ui/chart.js';
import { PUZZLE_KINDS } from '../world/explore.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function pill(g, str, cx, cy, o = {}) {
  const size = o.size ?? 16, lead = o.lead ?? 0;
  g.font = font(size, { bold: true });
  const w = Math.min(o.max ?? 460, g.measureText(str).width + (o.pad ?? 28) + lead), h = size * 2.1;
  let x = o.align === 'right' ? cx - w : o.align === 'left' ? cx : cx - w / 2;
  if (o.bound) x = clamp(x, 10, o.bound - 10 - w);
  g.fillStyle = o.fill ?? C.hud; rr(g, x, cy - h / 2, w, h, h / 2); g.fill(); g.strokeStyle = 'rgba(244,236,217,0.3)'; g.lineWidth = 1; g.stroke();
  g.fillStyle = C.hudInk; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(fit(g, str, w - 24 - lead), x + 14 + lead, cy + 1);
  return { x, y: cy - h / 2, w, h };
}

export function drawExploreHud(g, ui, m, ex, a) {
  if (!m) return false;
  const W = ui.W, H = ui.H, sf = ui.safe, phone = ui.phone, T = typeScale(phone);
  let any = false;

  // a find told
  if (m.toast && m.toast.a > 0) {
    const t = m.toast, w = Math.min(W - 24, phone ? 340 : 400), icons = t.icons.length ? t.icons.length * 40 + 8 : 0;
    g.font = font(T.small); const lines = []; { const words = t.text.split(' '); let l = ''; for (const wd of words) { const n = l ? `${l} ${wd}` : wd; if (g.measureText(n).width > w - 28 - icons && l) { lines.push(l); l = wd; } else l = n; } if (l) lines.push(l); }
    const h = 34 + Math.min(3, lines.length) * (T.small + 4) + 10, x = (W - w) / 2, y = Math.max(sf.t + 120, H * 0.27);
    g.save(); g.globalAlpha = t.a; g.translate(0, (1 - t.a) * -8);
    g.fillStyle = 'rgba(0,0,0,0.3)'; rr(g, x + 2, y + 4, w, h, 14); g.fill();
    g.fillStyle = '#efe3c0'; rr(g, x, y, w, h, 14); g.fill(); g.strokeStyle = '#8a6a3a'; g.lineWidth = 2.5; rr(g, x + 1, y + 1, w - 2, h - 2, 14); g.stroke();
    text(g, t.head, x + 16, y + 20, { size: T.label, bold: true, serif: true, max: w - 30 });
    lines.slice(0, 3).forEach((l, i) => text(g, l, x + 16, y + 42 + i * (T.small + 4), { size: T.small, color: C.ink2, max: w - 28 - icons }));
    t.icons.forEach((k, i) => a.icons().draw(g, k, x + w - 12 - (t.icons.length - i) * 40, y + h / 2 - 20, 38, { label: k }));
    g.restore(); any = true;
  }

  // the quest followed, at the edge of the view
  if (m.follow) {
    const f = m.follow, side = Math.abs(f.rel) > 1.1 ? Math.sign(f.rel) : 0, ahead = Math.abs(f.rel) <= 1.1;
    const x = ahead ? W / 2 + clamp(f.rel / 1.1, -1, 1) * (W / 2 - 70) : side > 0 ? W - 70 : 70, y = sf.t + (phone ? 28 : 26);
    const label = `${f.here ? 'Chegou' : metres(f.d)} · ${f.title}`;
    const r = pill(g, label, x, y, { size: phone ? 16 : 15, max: Math.min(W - 24, 330), lead: 20, bound: W, fill: f.here ? 'rgba(47,107,58,0.85)' : C.hud });
    g.save(); g.translate(r.x + 18, y); g.rotate(ahead ? Math.PI / 2 : side > 0 ? 0 : Math.PI); g.fillStyle = C.hudInk; g.beginPath(); g.moveTo(8, 0); g.lineTo(-5, 7); g.lineTo(-5, -7); g.closePath(); g.fill(); g.restore();
    any = true;
  }

  // the shovel: warm or cold
  if (m.warm) {
    const lv = { frio: 0, morno: 1, quente: 2, aqui: 3 }[m.warm.word] ?? 0, cols = ['#4a90c8', '#8cc0a0', '#e0a030', '#c0392b'], x = sf.l + 14, y = H * 0.4, h = 128, w = 26;
    g.fillStyle = C.hud; rr(g, x - 6, y - 8, w + 12 + (phone ? 70 : 64), h + 16, 14); g.fill();
    for (let i = 0; i < 4; i++) { const sy = y + h - (i + 1) * (h / 4); g.fillStyle = i <= lv ? cols[i] : 'rgba(244,236,217,0.18)'; rr(g, x, sy + 2, w, h / 4 - 4, 6); g.fill(); }
    g.save(); g.translate(x + w + 10, y + h - (lv + 0.5) * (h / 4)); g.fillStyle = C.hudInk; g.beginPath(); g.moveTo(0, 0); g.lineTo(8, -7); g.lineTo(8, 7); g.closePath(); g.fill(); g.restore();
    text(g, m.warm.word === 'aqui' ? 'aqui!' : m.warm.word, x + w + 22, y + h - (lv + 0.5) * (h / 4), { size: 16, bold: true, color: C.hudInk });
    any = true;
  }

  // the clue in the hand
  if (m.hand) {
    const cl = (a.state().clues ?? []).find((x) => x.id === m.hand.id);
    if (cl) {
      const w = phone ? 104 : 120, h = phone ? 80 : 90, x = W - sf.r - 12 - w, y = sf.t + (phone ? 72 : 14);
      const s = ui.hit('hand:clue', x, y, w, h, { act: () => a.openClue(cl) });
      drawClue(g, x, y, w, h, cl, { small: true, pic: a.picture?.(cl) });
      if (s.hover) { g.strokeStyle = C.accent; g.lineWidth = 3; rr(g, x, y, w, h, 12); g.stroke(); }
      any = true;
    }
  }

  // the puzzle room: its plan, and the writing
  if (m.room && !m.room.solved) {
    const r = ex.puz.roomNow();
    if (r) {
      const big = ex.puz.planBig, size = big ? Math.min(W - 24, H - 140, 460) : phone ? 118 : 148;
      const x = big ? (W - size) / 2 : sf.l + 12, y = big ? Math.max(sf.t + 70, (H - size) / 2) : sf.t + (phone ? 70 : 14);
      const s = ui.hit('room:plan', x, y, size, size, { act: () => { ex.puz.planBig = !ex.puz.planBig; a.invalidate(); }, nav: false });
      drawPlan(g, ui, { x, y, w: size, h: size }, r, { small: !big, at: a.pos2(), size: big ? 16 : 14 });
      if (s.hover) { g.strokeStyle = C.accent; g.lineWidth = 3; rr(g, x, y, size, size, 12); g.stroke(); }
      const cap = big ? `${PUZZLE_KINDS[r.plan.kind]} · toque para fechar` : PUZZLE_KINDS[r.plan.kind];
      pill(g, cap, x, y + size + (big ? 20 : 17), { size: big ? 16 : 15, align: 'left', max: Math.max(size, 220) });
      any = true;
    }
    if (m.room.ins) { drawWriting(g, ui, { ins: m.room.ins, big: m.room.big }, phone, () => { ex.puz.big = !ex.puz.big; a.invalidate(); }); any = true; }
  } else if (m.room?.solved) {
    pill(g, `${m.room.name} · sala aberta`, sf.l + 12, sf.t + (phone ? 70 : 28), { size: 15, align: 'left' }); any = true;
  }
  return any;
}
