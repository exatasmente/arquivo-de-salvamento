// What a fight draws over the world, all in the canvas: the two people's health (small, only while hurt), the flash and
// the dimming of a hit and of being down, the other person's marker and the ring that fills while one lifts them, the
// tell over a foe about to strike, the weapon in the hand with its readiness, the ship's hull as one more instrument
// (with mending and the flare), the tug, the word when the ship sinks, and the signs at the screen's edge of a sail
// or a great shape ahead. Nothing here is a wall of words.
//
//   drawFight(g, ui, m, a): m is fight.hud() (plain, rounded data); a: { cycle, swing, eat, mend, flare }.
import { C, font, rr, text, keycap, bar, button, fit, wrap } from './paint.js';

const TAU = Math.PI * 2;
const pill = (g, str, cx, cy, { size = 16, color = C.hudInk, back = C.hud, max = 520, bold = true } = {}) => {
  g.font = font(size, { bold }); const s = fit(g, str, max), w = Math.min(max, g.measureText(s).width + 28), h = size * 2.1;
  g.fillStyle = back; rr(g, cx - w / 2, cy - h / 2, w, h, h / 2); g.fill();
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, cx, cy + 1);
  return { x: cx - w / 2, y: cy - h / 2, w, h };
};
/** A small round gauge: an arc of `k` of a full turn in a dark disc. */
function ring(g, cx, cy, r, k, col, back = 'rgba(18,22,42,0.55)', lw = 4) {
  g.fillStyle = back; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
  g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.beginPath(); g.arc(cx, cy, r - lw, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0.001, k)); g.stroke();
}
const heart = (g, cx, cy, s, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(cx, cy + s * 0.9); g.bezierCurveTo(cx - s * 1.6, cy - s * 0.2, cx - s * 0.7, cy - s * 1.1, cx, cy - s * 0.4); g.bezierCurveTo(cx + s * 0.7, cy - s * 1.1, cx + s * 1.6, cy - s * 0.2, cx, cy + s * 0.9); g.fill(); };
const weaponIcon = (g, id, cx, cy, s, ink) => {
  g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 3; g.lineCap = 'round';
  if (id === 'cutlass') { g.beginPath(); g.moveTo(cx - s * 0.5, cy + s * 0.5); g.quadraticCurveTo(cx + s * 0.5, cy + s * 0.2, cx + s * 0.55, cy - s * 0.55); g.stroke(); g.beginPath(); g.moveTo(cx - s * 0.62, cy + s * 0.28); g.lineTo(cx - s * 0.3, cy + s * 0.62); g.stroke(); }
  else if (id === 'harpoon') { g.beginPath(); g.moveTo(cx - s * 0.55, cy + s * 0.55); g.lineTo(cx + s * 0.4, cy - s * 0.4); g.stroke(); g.beginPath(); g.moveTo(cx + s * 0.62, cy - s * 0.62); g.lineTo(cx + s * 0.18, cy - s * 0.46); g.lineTo(cx + s * 0.46, cy - s * 0.18); g.closePath(); g.fill(); }
  else if (id === 'lantern') { g.strokeRect(cx - s * 0.28, cy - s * 0.3, s * 0.56, s * 0.7); g.beginPath(); g.arc(cx, cy - s * 0.3, s * 0.2, Math.PI, 0); g.stroke(); g.beginPath(); g.arc(cx, cy + s * 0.05, s * 0.12, 0, TAU); g.fill(); }
  else if (id === 'horn') { g.beginPath(); g.moveTo(cx - s * 0.5, cy + s * 0.2); g.lineTo(cx + s * 0.1, cy - s * 0.1); g.lineTo(cx + s * 0.55, cy - s * 0.5); g.lineTo(cx + s * 0.5, cy + s * 0.45); g.lineTo(cx + s * 0.1, cy + s * 0.2); g.closePath(); g.stroke(); }
  else { g.beginPath(); g.arc(cx, cy, s * 0.38, 0, TAU); g.stroke(); }
};

export function drawFight(g, ui, m, a, { touch, helm, ar }) {
  const W = ui.W, H = ui.H, sf = ui.safe, size = touch ? 16 : 15;
  let any = false;
  // a blow: red at the edges, fading
  if (m.flash > 0) { const gr = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75); gr.addColorStop(0, 'rgba(160,20,20,0)'); gr.addColorStop(1, `rgba(160,20,20,${0.5 * m.flash})`); g.fillStyle = gr; g.fillRect(0, 0, W, H); any = true; }
  // down: the view dims and one can only look
  if (m.drop > 0) { g.fillStyle = `rgba(8,10,24,${0.5 * m.drop})`; g.fillRect(0, 0, W, H); any = true; }
  if (m.down) {
    pill(g, m.down.alone ? `Você está caído · volta a si em ${m.down.left} s` : `Você está caído · a outra pessoa pode levantar você`, W / 2, H - sf.b - (touch ? 110 : 80), { size: touch ? 17 : 16, max: W - 40 });
    if (!m.down.alone) text(g, `ou você acorda sozinho em ${m.down.left} s`, W / 2, H - sf.b - (touch ? 70 : 44), { size: touch ? 16 : 14, color: C.hudInk, align: 'center' });
    any = true;
  }
  // the two's health: shown only while hurt
  const hx = sf.l + 26, hy = sf.t + (m.lost ? 78 : 30);
  for (let i = 0; i < 2; i++) {
    const al = m.show[i]; if (al <= 0 || (i === 1 && !m.online)) continue;
    g.save(); g.globalAlpha = Math.min(1, al * 1.2);
    const cx = hx + i * 44;
    ring(g, cx, hy, 17, m.hp[i], m.hp[i] < 0.34 ? '#ff8a70' : i === 0 ? '#ffd890' : '#a8d8f0');
    heart(g, cx, hy, 5, m.hp[i] < 0.01 ? '#888' : '#f4ecd9');
    g.restore(); any = true;
  }
  // the other person is down: where, and the ring that fills while one stands beside them
  if (m.lift && m.mark) {
    const mk = m.mark, onScreen = !mk.behind && mk.x > 30 && mk.x < W - 30 && mk.y > 30 && mk.y < H - 30, pulse = 0.6 + 0.4 * Math.sin(performance.now() / 260);
    let x = mk.x, y = mk.y;
    if (!onScreen) { const a2 = Math.atan2(mk.y - H / 2, mk.x - W / 2) + (mk.behind ? Math.PI : 0); x = clamp(W / 2 + Math.cos(a2) * W, 40, W - 40); y = clamp(H / 2 + Math.sin(a2) * H, 80, H - sf.b - 90); }
    g.save(); g.globalAlpha = 0.7 + 0.3 * pulse;
    ring(g, x, y, 26, m.lift.ring || 0.001, '#a8f0b8', 'rgba(18,22,42,0.6)', 6);
    g.fillStyle = C.hudInk; g.beginPath(); g.moveTo(x, y + 12); g.lineTo(x - 9, y - 6); g.lineTo(x + 9, y - 6); g.closePath(); g.fill();
    g.restore();
    pill(g, m.lift.beside ? 'Levantando… fique ao lado' : `A outra pessoa caiu · ${mk.d} m`, W / 2, sf.t + 70, { size });
    any = true;
  }
  // a foe about to strike: a mark over it
  for (const k of m.marks) {
    const col = k.k === 'wind' ? '#ff5a4a' : '#ffd24a';
    g.fillStyle = 'rgba(18,22,42,0.7)'; g.beginPath(); g.arc(k.x, k.y, 18, 0, TAU); g.fill();
    g.fillStyle = col; g.font = font(26, { bold: true }); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', k.x, k.y + 2); any = true;
  }
  // signs of danger ahead, at the screen's edge
  m.signs.forEach((s, i) => {
    const x = clamp(W / 2 + Math.sin(s.rel) * (W / 2 - 90), 100, W - 100), y = sf.t + (touch ? 118 : 60) + i * 38, ahead = Math.abs(s.rel) < 0.9;
    const r = pill(g, `${s.label} · ${s.dir} · ${s.m} m`, x, y, { size: touch ? 16 : 14, max: W - 40, back: 'rgba(60,24,18,0.72)' });
    g.fillStyle = '#ffb59c'; g.beginPath();
    if (ahead) { g.moveTo(x, r.y - 3); g.lineTo(x - 6, r.y - 11); g.lineTo(x + 6, r.y - 11); } else if (s.rel > 0) { g.moveTo(r.x + r.w + 3, y); g.lineTo(r.x + r.w + 11, y - 6); g.lineTo(r.x + r.w + 11, y + 6); } else { g.moveTo(r.x - 3, y); g.lineTo(r.x - 11, y - 6); g.lineTo(r.x - 11, y + 6); }
    g.fill(); any = true;
  });
  // the hull, one more instrument
  if (m.hull && !m.down) {
    const h = m.hull, cx = W / 2, cy = sf.t + (touch ? 28 + (m.lost ? 44 : 0) : 26 + (m.lost ? 44 : 0)), w = Math.min(W - 120, 380), word = { hurt: 'avariado', disabled: 'sem governo', towed: 'a reboque', sunk: 'a pique', sound: 'inteiro' }[h.state];
    g.fillStyle = C.hud; rr(g, cx - w / 2, cy - 18, w, 36, 18); g.fill();
    const lab = touch ? 0 : 48;
    if (lab) text(g, 'casco', cx - w / 2 + 14, cy, { size: 14, bold: true, color: C.hudInk });
    bar(g, cx - w / 2 + 14 + lab, cy - 5, w - 14 - lab - (touch ? 110 : 150), 10, h.v, { fill: '#a8d8f0', back: 'rgba(244,236,217,0.2)', warn: 2 });
    text(g, touch ? `${Math.round(h.v * 100)}% ${h.state === 'disabled' ? 'à deriva' : word}` : `${Math.round(h.v * 100)}% · ${word}`, cx + w / 2 - 12, cy, { size: 14, bold: true, color: h.state === 'disabled' || h.state === 'sunk' ? '#ffb59c' : C.hudInk, align: 'right', max: touch ? 96 : 140 });
    let by = cy + 34;
    const btn = (id, label, act) => {
      const bw = 150;
      { const s2 = ui.hit(id, cx - bw / 2, by - 22, bw, 44, { act }); button(g, cx - bw / 2, by - 22, bw, 44, label, 'hud', s2, { size: 16 }); by += 52; }
    };
    if (touch && !helm) {
      if (h.canMend) btn('fight:mend', 'remendar', () => a.mend(), 'N');
      if (h.state === 'disabled') btn('fight:flare', 'sinalizar', () => a.flare(), 'O');
    } else if (touch && helm) { /* the helm panel is over the foot; the strip alone */ }
    if (!touch) {
      const parts = [];
      if (h.canMend) parts.push(['1', 'remendar']);
      if (h.state === 'disabled') parts.push(['2', 'sinalizar o reboque']);
      if (parts.length) { let total = 0; g.font = font(14, { bold: true }); const ws = parts.map(([k, t2]) => keycap(g, k, 0, 0, { size: 11, measure: true }) + 6 + g.measureText(t2).width + 14); total = ws.reduce((x, y) => x + y, 0) + 8; g.fillStyle = C.hud; rr(g, cx - total / 2, by - 20, total, 32, 16); g.fill(); let xx = cx - total / 2 + 12; parts.forEach(([k, t2], i) => { xx += keycap(g, k, xx, by - 4, { size: 11, dark: true }) + 6; text(g, t2, xx, by - 3, { size: 14, bold: true, color: C.hudInk }); xx += g.measureText(t2).width + 14; }); }
    }
    if (h.cost && h.state === 'disabled') text(g, touch ? `reboque: cerca de ${h.cost.coins} moedas` : `reboque até ${h.cost.port}: cerca de ${h.cost.coins} moedas`, cx, by + (touch ? -6 : 22), { size: touch ? 16 : 14, bold: true, color: '#ffe0a0', align: 'center', max: W - 40 });
    any = true;
  }
  if (m.tow) {
    const label = m.tow.phase === 'towing' ? `Rebocando para ${m.tow.port} · ${m.tow.left} s` : m.tow.phase === 'hooking' ? 'O rebocador está prendendo o cabo…' : `O rebocador vem · chega em cerca de ${m.tow.left} s`;
    pill(g, label, W / 2, sf.t + (touch ? 150 : 100), { size, max: W - 40 }); any = true;
  }
  if (m.sitting) { pill(g, 'descansando junto ao fogo · mexa-se para levantar', W / 2, H - sf.b - 90, { size }); any = true; }
  // the ship went down: said once, plainly
  if (m.banner?.kind === 'sunk' && m.banner.a > 0) {
    g.save(); g.globalAlpha = Math.min(1, m.banner.a * 2);
    const w = Math.min(W - 24, 560), x = (W - w) / 2, y = sf.t + (touch ? 74 : 90);
    g.font = font(touch ? 17 : 16);
    const l1 = wrap(g, 'Vocês estão na água com tudo o que carregam, e a mochila voa: o balão leva a pessoa até a costa.', w - 40, 3), l2 = wrap(g, 'O naufrágio está marcado na carta. Num estaleiro o navio é refeito (ou vem o primeiro barco, de graça) e dá para mergulhar atrás da carga.', w - 40, 4), hh = 56 + (l1.length + l2.length) * (touch ? 24 : 22) + 34;
    g.fillStyle = 'rgba(14,20,44,0.86)'; rr(g, x, y, w, hh, 16); g.fill(); g.strokeStyle = C.hudLine; g.lineWidth = 1.5; rr(g, x + 0.75, y + 0.75, w - 1.5, hh - 1.5, 16); g.stroke();
    text(g, 'O navio afundou', W / 2, y + 28, { size: touch ? 24 : 22, bold: true, serif: true, color: C.hudInk, align: 'center' });
    let yy = y + 60; g.font = font(touch ? 17 : 16);
    for (const l of [...l1, ...l2]) { text(g, l, x + 20, yy, { size: touch ? 17 : 16, color: C.hudInk }); yy += touch ? 24 : 22; }
    if (touch) text(g, 'Botão da asa: abrir a mochila', W / 2, yy + 12, { size: 16, bold: true, color: '#ffe0a0', align: 'center' });
    else { const kx = W / 2 - 74; keycap(g, 'L', kx, yy + 12, { size: 14, dark: true }); text(g, 'abre a mochila e voa', kx + 30, yy + 12, { size: 16, bold: true, color: '#ffe0a0' }); }
    g.restore(); any = true;
  }
  // the weapon in the hand, with its readiness
  if (m.arm && !m.down && !m.gun) {
    if (touch) {
      const R2 = 52, px = W - sf.r - 12 - 24, py = sf.t + 12 + 24;
      const cs = ui.hit('fight:cycle', px - 24, py + 56 - 24, 48, 48, { act: () => a.cycle() });
      ring(g, px, py + 56, 24, m.arm.ready, m.arm.id ? '#ffd890' : '#a8d8f0'); weaponIcon(g, m.arm.id, px, py + 56, 13, C.hudInk); if (cs.pressed) { g.strokeStyle = C.accent; g.lineWidth = 3; g.beginPath(); g.arc(px, py + 56, 24, 0, TAU); g.stroke(); }
      if (m.arm.id) {
        const ax = W - sf.r - 20 - 46, ay = H - sf.b - 26 - 46, bx = ax - 100, by2 = ay - 30 - 78, r = 36;
        const s2 = ui.hit('fight:swing', bx - r, by2 - r, r * 2, r * 2, { act: () => a.swing() });
        g.fillStyle = s2.pressed ? C.accent : 'rgba(181,72,47,0.86)'; g.beginPath(); g.arc(bx, by2, r, 0, TAU); g.fill();
        g.strokeStyle = C.hudInk; g.lineWidth = 2.5; g.beginPath(); g.arc(bx, by2, r - 1, 0, TAU); g.stroke();
        g.strokeStyle = 'rgba(244,236,217,0.95)'; g.lineWidth = 5; g.beginPath(); g.arc(bx, by2, r - 6, -Math.PI / 2, -Math.PI / 2 + TAU * m.arm.ready); g.stroke();
        weaponIcon(g, m.arm.id, bx, by2, 17, C.hudInk);
      }
    } else if (!helm) {
      const cx = sf.l + 36, cy = H - sf.b - 78;
      ring(g, cx, cy, 24, m.arm.ready, m.arm.id ? '#ffd890' : '#a8d8f0'); weaponIcon(g, m.arm.id, cx, cy, 14, C.hudInk);
      text(g, m.arm.name, cx + 34, cy - 7, { size: 14, bold: true, color: C.hudInk, max: 130 });
      keycap(g, 'Y', cx + 34, cy + 11, { size: 11, dark: true }); text(g, m.arm.id ? 'troca · clique golpeia' : 'troca de arma', cx + 56, cy + 11, { size: 13, color: C.hudInk, max: 150 });
    }
    any = true;
  }
  return any;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
