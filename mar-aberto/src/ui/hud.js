// What is drawn over the world while one plays: the word of what the look rests on (small, at the foot, never over
// the middle of the view), what was just said, the build strip with the mallet, the helm's panel, and on a phone the
// controls: the left thumb's ring, the round action button carrying the verb, a smaller one for the second verb,
// jump / swim, the pack and the pause buttons. Everything faint when idle, backed so it reads over any scenery.
//
//   drawHud(g, ui, m, a) — m: the game's model of the moment (see game.js hudModel), a: what the buttons do.

import { C, font, rr, text, keycap, button, fit, wrap } from './paint.js';
import { drawHelm } from './helm.js';
import { drawFlight } from './flyhud.js';

const TAU = Math.PI * 2;

/** A dark pill with words and key caps: [{ t, k?, bold? }]. Centred at cx. Returns its rect. */
function pill(g, parts, cx, cy, { size = 16, maxW = 600, align = 'center' } = {}) {
  g.font = font(size, { bold: true });
  const pad = 14, gap = 8, h = size * 2.1;
  const ws = parts.map((p) => (p.k ? keycap(g, p.k, 0, 0, { size: size * 0.8, measure: true }) + 5 : 0) + (g.font = font(size, { bold: p.bold }), g.measureText(p.t).width));
  let w = ws.reduce((a, b) => a + b, 0) + gap * (parts.length - 1) + pad * 2;
  const k = w > maxW ? maxW / w : 1; w = Math.min(w, maxW);
  const x = align === 'right' ? cx - w : align === 'left' ? cx : cx - w / 2;
  g.fillStyle = C.hud; rr(g, x, cy - h / 2, w, h, h / 2); g.fill();
  g.strokeStyle = 'rgba(244,236,217,0.25)'; g.lineWidth = 1; rr(g, x + 0.5, cy - h / 2 + 0.5, w - 1, h - 1, h / 2); g.stroke();
  let xx = x + pad;
  parts.forEach((p, i) => {
    if (p.k) xx += keycap(g, p.k, xx, cy, { size: size * 0.8, dark: true }) + 5;
    g.font = font(size, { bold: p.bold }); g.fillStyle = p.dim ? 'rgba(244,236,217,0.7)' : C.hudInk; g.textAlign = 'left'; g.textBaseline = 'middle';
    const room = (ws[i] - (p.k ? keycap(g, p.k, 0, 0, { size: size * 0.8, measure: true }) + 5 : 0)) * k;
    g.font = font(size, { bold: p.bold }); g.fillText(fit(g, p.t, Math.max(20, room)), xx, cy + 1); xx += room + gap;
  });
  return { x, y: cy - h / 2, w, h };
}

/** A round button over the world, with a word or two inside. */
function roundBtn(g, ui, id, cx, cy, r, label, o = {}) {
  const st = ui.hit(id, cx - r, cy - r, r * 2, r * 2, o);
  const on = st.pressed;
  g.fillStyle = o.idle && !on ? 'rgba(18,22,42,0.32)' : on ? C.accent : o.primary ? 'rgba(181, 72, 47, 0.86)' : C.hud;
  g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
  g.strokeStyle = o.idle ? 'rgba(244,236,217,0.3)' : 'rgba(244,236,217,0.75)'; g.lineWidth = o.primary ? 3 : 2; g.beginPath(); g.arc(cx, cy, r - 1, 0, TAU); g.stroke();
  if (st.focus) { g.strokeStyle = C.hudInk; g.setLineDash([5, 4]); g.beginPath(); g.arc(cx, cy, r + 5, 0, TAU); g.stroke(); g.setLineDash([]); }
  if (o.icon) { o.icon(g, cx, cy, r, o.idle ? 'rgba(244,236,217,0.5)' : C.hudInk); return; }
  if (!label) return;
  const size = o.size ?? Math.max(16, Math.min(18, r * 0.42));
  g.font = font(size, { bold: true });
  const lines = wrap(g, label, r * 1.7, 2);
  g.fillStyle = o.idle ? 'rgba(244,236,217,0.55)' : C.hudInk; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, cx, cy + (i - (lines.length - 1) / 2) * size * 1.08 + 1));
}
const packIcon = (g, cx, cy, r, ink) => { g.strokeStyle = ink; g.lineWidth = 2.5; rr(g, cx - r * 0.42, cy - r * 0.3, r * 0.84, r * 0.72, 6); g.stroke(); g.beginPath(); g.arc(cx, cy - r * 0.3, r * 0.22, Math.PI, 0); g.stroke(); g.beginPath(); g.moveTo(cx - r * 0.42, cy + r * 0.02); g.lineTo(cx + r * 0.42, cy + r * 0.02); g.stroke(); };
const handIcon = (g, cx, cy, r, ink) => { g.strokeStyle = ink; g.lineWidth = 3; g.lineCap = 'round'; for (const [dx, h] of [[-0.24, 0.34], [-0.08, 0.44], [0.08, 0.44], [0.24, 0.34]]) { g.beginPath(); g.moveTo(cx + dx * r, cy + 0.1 * r); g.lineTo(cx + dx * r, cy - h * r); g.stroke(); } rr(g, cx - 0.34 * r, cy - 0.02 * r, 0.68 * r, 0.42 * r, 0.16 * r); g.stroke(); g.lineCap = 'butt'; };
const wingIcon = (g, cx, cy, r, ink) => { g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 2.5; g.lineJoin = 'round'; g.beginPath(); g.moveTo(cx, cy - r * 0.38); g.lineTo(cx + r * 0.62, cy + r * 0.3); g.lineTo(cx, cy + r * 0.12); g.lineTo(cx - r * 0.62, cy + r * 0.3); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(cx, cy + r * 0.12); g.lineTo(cx, cy + r * 0.5); g.stroke(); };
const pauseIcon = (g, cx, cy, r, ink) => { g.fillStyle = ink; for (const dy of [-0.3, 0, 0.3]) { rr(g, cx - r * 0.4, cy + dy * r - 1.5, r * 0.8, 3, 1.5); g.fill(); } };

/** The name of a sea or a land as one enters it: the kind small and spaced, the name large in the world's lettering, fading in and out. */
function drawTitle(g, ui, t) {
  const W = ui.W, sf = ui.safe, big = t.big, phone = ui.phone;
  const cy = Math.max(sf.t + 96, ui.H * (big ? 0.2 : 0.14)), nameSize = big ? (phone ? 38 : 56) : (phone ? 24 : 30), capSize = phone ? 16 : 17;
  g.save(); g.globalAlpha = t.a; g.textBaseline = 'middle'; g.lineJoin = 'round';
  // the kind, letters apart
  g.font = font(capSize, { bold: true, serif: true });
  const chars = [...(t.cap || '')], sp = 5, cw = chars.reduce((acc, ch) => acc + g.measureText(ch).width + sp, -sp);
  let x = W / 2 - cw / 2; g.textAlign = 'left';
  g.lineWidth = 5; g.strokeStyle = 'rgba(10, 18, 40, 0.5)'; g.fillStyle = C.paper;
  for (const ch of chars) { g.strokeText(ch, x, cy - nameSize * 0.78); g.fillText(ch, x, cy - nameSize * 0.78); x += g.measureText(ch).width + sp; }
  g.font = font(nameSize, { bold: true, serif: true }); g.textAlign = 'center';
  const name = fit(g, t.name, W - 40);
  g.lineWidth = Math.max(6, nameSize * 0.2); g.strokeText(name, W / 2, cy); g.fillText(name, W / 2, cy);
  if (big) { const nw = Math.min(g.measureText(name).width, W - 40); g.strokeStyle = 'rgba(244, 236, 217, 0.85)'; g.lineWidth = 2; g.beginPath(); g.moveTo(W / 2 - nw / 2, cy + nameSize * 0.7); g.lineTo(W / 2 + nw / 2, cy + nameSize * 0.7); g.stroke(); }
  g.restore();
}

export function drawHud(g, ui, m, a) {
  const W = ui.W, H = ui.H, sf = ui.safe, touch = m.touch, size = touch ? 16 : 15;
  let any = false;
  // the connection
  if (m.lost) { pill(g, [{ t: 'sem conexão · tentando de novo', bold: true }], W / 2, sf.t + 26, { size }); any = true; }

  // in the air: the pilot's readings take the corner
  if (m.fly) { drawFlight(g, ui, m.fly, a.fly, { pill, roundBtn }); any = true; }

  // the helm takes the foot
  if (m.helm) { drawHelm(g, ui, m.helm, a.helm, { touch }); any = true; }

  // the build strip (the mallet or the yard's brush)
  let footY = H - sf.b - (touch ? 0 : 50);
  if (m.build && !m.helm) {
    const b = m.build;
    if (!touch) {
      const parts = [{ t: b.title, bold: true }, ...b.keys.map((k) => ({ k: k[0], t: k[1] })), { t: b.cost, dim: !b.short }];
      const r = pill(g, parts, W / 2, H - sf.b - 34, { size: 15, maxW: W - 40 });
      if (b.short) { text(g, b.short, W / 2, r.y - 14, { size: 14, bold: true, color: '#ffb59c', align: 'center' }); }
      footY = r.y - 30;
    } else {
      // put and take are the right thumb's two round buttons (below); the rest is a row at the top left
      const bh = 44, gap = 8, x0 = sf.l + 12, y = sf.t + 12, rest = b.buttons.filter((bt) => bt.id !== 'put' && bt.id !== 'take');
      g.font = font(16, { bold: true });
      let x = x0;
      for (const bt of rest) { const w = Math.max(64, g.measureText(bt.label).width + 28), s2 = ui.hit(`build:${bt.id}`, x, y, w, bh, { act: bt.act }); button(g, x, y, w, bh, bt.label, 'hud', s2, { size: 16 }); x += w + gap; }
      const lines = [b.title, b.cost, b.short].filter(Boolean);
      lines.forEach((l, i) => pill(g, [{ t: l, bold: i === 0 }], x0, y + bh + 28 + i * 40, { size: 16, maxW: W - x0 - sf.r - 70, align: 'left' }));
    }
    any = true;
  }

  // a phone: the right thumb's buttons
  if (touch && !m.menu) {
    const R = 46, ax = W - sf.r - 20 - R, ay = H - sf.b - 26 - R;
    const pr = 24, px = W - sf.r - 12 - pr, py = sf.t + 12 + pr;
    roundBtn(g, ui, 'hud:pause', px, py, pr, '', { act: () => a.pause(), icon: pauseIcon });
    if (m.build) {
      const put = m.build.buttons.find((b) => b.id === 'put'), take = m.build.buttons.find((b) => b.id === 'take');
      if (put) roundBtn(g, ui, 'hud:put', ax, ay, R, put.label, { primary: true, act: put.act, size: 16 });
      if (take) roundBtn(g, ui, 'hud:take', ax - 92, ay - 30, 32, take.label, { act: take.act, size: 16 });
      roundBtn(g, ui, 'hud:pack', ax - 100, ay + 36, 26, '', { act: () => a.pack(), icon: packIcon });
      any = true;
    } else if (!m.helm && !m.fly) {
      const f = m.focus;
      // the verb inside the button when it fits in two lines; a hand when it does not (the pill above says it)
      g.font = font(16, { bold: true });
      const fits = f?.verb && wrap(g, f.verb, R * 2 - 14, 3).length <= 2 && f.verb.split(' ').every((w) => g.measureText(w).width <= R * 2 - 14);
      roundBtn(g, ui, 'hud:use', ax, ay, R, fits ? f.verb : '', { primary: Boolean(f?.verb), idle: !f?.verb, hold: (d) => a.use(d), act: () => {}, size: 16, icon: f?.verb && !fits ? handIcon : null });
      if (f?.verb2) roundBtn(g, ui, 'hud:verb2', ax - 92, ay - 30, 32, f.verb2, { act: () => a.verb2(), size: 16 });
      if (m.jump) roundBtn(g, ui, 'hud:jump', ax - 6, ay - 112, 32, m.jump, { act: () => a.jump(), size: 16 });
      if (m.wings) roundBtn(g, ui, 'hud:wings', ax - 118, ay - 96, 30, '', { act: () => a.wings(), icon: wingIcon, idle: !m.wings.ready });
      roundBtn(g, ui, 'hud:pack', ax - 100, ay + 36, 26, '', { act: () => a.pack(), icon: packIcon });
      // what the look rests on, above the thumb's buttons
      if (f?.name) {
        const parts = [{ t: f.name, bold: true }]; if (f.verb) parts.push({ t: f.verb });
        pill(g, parts, W - sf.r - 12, ay - (m.jump ? 176 : 124), { size: 16, maxW: W - sf.l - sf.r - 24, align: 'right' });
      }
      any = true;
    }
  }

  // a computer: the word of the focus at the foot, and the dot in the middle
  if (!touch && !m.menu) {
    if (m.dot) { g.fillStyle = 'rgba(244,236,217,0.9)'; g.beginPath(); g.arc(W / 2, H / 2, 4, 0, TAU); g.fill(); g.strokeStyle = 'rgba(18,22,42,0.8)'; g.lineWidth = 1.5; g.stroke(); any = true; }
    const f = m.focus;
    if (f && !m.helm) {
      const parts = [{ t: f.name, bold: true }];
      if (f.verb) parts.push({ k: f.key ?? 'E', t: f.verb });
      if (f.verb2) parts.push({ k: f.key2 ?? 'Q', t: f.verb2 });
      if (m.jump) parts.push({ k: 'C', t: m.jump });
      const r = pill(g, parts, W / 2, footY - 20, { size, maxW: W - 40 }); footY = r.y - 8; any = true;
    } else if (m.jump && !m.helm) { const r = pill(g, [{ k: 'C', t: m.jump }], W / 2, footY - 20, { size }); footY = r.y - 8; any = true; }
    if (!m.helm && !m.build && !m.fly) { pill(g, [{ k: 'Tab', t: 'mochila' }, { k: 'L', t: 'asa' }, { k: 'M', t: 'carta' }, { k: 'N', t: 'diário' }, { k: 'Esc', t: 'pausa' }], sf.l + 14, H - sf.b - 22, { size: 14, align: 'left' }); any = true; }
  }

  // the name of the sea one has just entered
  if (m.title && m.title.a > 0) { drawTitle(g, ui, m.title); any = true; }

  // what was just said
  if (m.say) {
    const y = touch ? sf.t + 34 + (m.lost ? 44 : 0) + (m.build ? 170 : 0) : (m.helm ? H - sf.b - 182 : footY - 20);
    g.font = font(size, { bold: true });
    const lines = wrap(g, m.say, Math.min(W - 60, 640), 3);
    lines.forEach((l, i) => pill(g, [{ t: l, bold: true }], touch ? (W - sf.r - 70 + sf.l) / 2 : W / 2, y + (touch ? i : i - (lines.length - 1)) * (size * 2.1 + 4), { size }));
    any = true;
  }
  return any;
}
