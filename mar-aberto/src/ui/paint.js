// The game's one visual language for every screen: ink on paper. Colours, the type scale, spacing, and the few
// drawing helpers the screens share (a sheet, a button in its states, a picture of a thing, a bar, text that fits).
// Everything is in CSS pixels on a 2D context the overlay has already scaled to the device.

export const C = {
  paper: '#f4ecd9', paper2: '#eadfc4', paper3: '#dccba6', line: '#c3aa7c', lineSoft: 'rgba(120, 96, 60, 0.28)',
  ink: '#1f2954', ink2: '#454c70', ink3: '#7b7f98',
  accent: '#b5482f', accentHi: '#c75a3f', accentLo: '#8e3622', onAccent: '#fff7ea',
  red: '#b3261e', green: '#2f6b3a', gold: '#b8891f',
  dim: 'rgba(10, 12, 26, 0.6)',
  hud: 'rgba(18, 22, 42, 0.66)', hudHi: 'rgba(18, 22, 42, 0.82)', hudLine: 'rgba(244, 236, 217, 0.5)', hudInk: '#f4ecd9',
};
export const SANS = '"Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif';
export const SERIF = 'Georgia, "Times New Roman", serif';

/** The type scale in CSS px: never under 16 on a phone, 14 on a computer. */
export function typeScale(phone) {
  return phone
    ? { small: 16, body: 17, label: 18, title: 22, head: 26, display: 34 }
    : { small: 14, body: 15, label: 16, title: 20, head: 24, display: 40 };
}
/** Spacing steps. */
export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const MIN_TARGET = 44;

export const font = (size, { bold = false, serif = false, weight } = {}) => `${weight ?? (bold ? 700 : 400)} ${Math.round(size)}px ${serif ? SERIF : SANS}`;

export function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); }

/** Text cut with an ellipsis to fit `w`. */
export function fit(g, text, w) {
  text = String(text ?? '');
  if (g.measureText(text).width <= w) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (g.measureText(text.slice(0, m) + '…').width <= w) lo = m; else hi = m - 1; }
  return text.slice(0, lo) + '…';
}
/** Words wrapped into lines no wider than `w` (at most `max` lines; the last one cut). */
export function wrap(g, text, w, max = 9) {
  const out = []; let line = '';
  for (const word of String(text ?? '').split(/\s+/)) {
    if (!word) continue;
    const t = line ? `${line} ${word}` : word;
    if (g.measureText(t).width <= w || !line) line = t; else { out.push(line); line = word; }
  }
  if (line) out.push(line);
  if (out.length > max) { out.length = max; out[max - 1] = fit(g, out[max - 1] + ' …', w); }
  return out;
}
export function text(g, str, x, y, { size = 15, bold = false, serif = false, color = C.ink, align = 'left', base = 'middle', max = 0 } = {}) {
  g.font = font(size, { bold, serif }); g.fillStyle = color; g.textAlign = align; g.textBaseline = base;
  g.fillText(max ? fit(g, str, max) : String(str ?? ''), x, y);
}

/** A sheet of paper with an ink edge. */
export function sheet(g, x, y, w, h, { r = 16, fill = C.paper, edge = C.ink, lw = 2, shadow = true } = {}) {
  if (shadow) { g.fillStyle = 'rgba(0, 0, 0, 0.28)'; rr(g, x + 3, y + 5, w, h, r); g.fill(); }
  g.fillStyle = fill; rr(g, x, y, w, h, r); g.fill();
  if (lw) { g.strokeStyle = edge; g.lineWidth = lw; rr(g, x + lw / 2, y + lw / 2, w - lw, h - lw, r); g.stroke(); }
}

/**
 * A button in one of its looks: 'primary' (the screen's one obvious action), 'plain' (on paper), 'tab', 'chip',
 * 'hud' (round or pill, over the world). `st` = { hover, pressed, selected, disabled, focus }.
 */
export function button(g, x, y, w, h, label, kind, st = {}, o = {}) {
  const r = o.round ? Math.min(w, h) / 2 : (o.r ?? 10), dis = st.disabled, sz = o.size ?? 16;
  let fill, edge, ink, lw = 1.5;
  if (kind === 'primary') {
    fill = dis ? C.paper3 : st.pressed ? C.accentLo : st.hover ? C.accentHi : C.accent; edge = dis ? C.line : C.accentLo; ink = dis ? C.ink3 : C.onAccent; lw = 0;
  } else if (kind === 'tab') {
    fill = st.selected ? C.paper : st.pressed ? C.paper3 : st.hover ? C.paper2 : 'rgba(0,0,0,0)'; edge = st.selected ? C.ink : 'rgba(0,0,0,0)'; ink = st.selected ? C.ink : C.ink2; lw = st.selected ? 2 : 0;
  } else if (kind === 'hud') {
    fill = dis ? 'rgba(18, 22, 42, 0.35)' : st.pressed ? C.accent : st.selected ? C.hudHi : st.hover ? C.hudHi : C.hud; edge = st.pressed ? C.accentLo : st.selected ? C.hudInk : C.hudLine; ink = dis ? 'rgba(244,236,217,0.45)' : C.hudInk; lw = st.selected ? 2.5 : 1.5;
  } else {
    fill = dis ? C.paper2 : st.pressed ? C.paper3 : st.selected ? C.paper : st.hover ? C.paper2 : C.paper; edge = st.selected ? C.ink : C.line; ink = dis ? C.ink3 : C.ink; lw = st.selected ? 2.5 : 1.5;
  }
  const dy = st.pressed && !dis ? 1 : 0;
  if (kind === 'primary' && !dis && !st.pressed) { g.fillStyle = 'rgba(80, 30, 15, 0.35)'; rr(g, x, y + 3, w, h, r); g.fill(); }
  g.fillStyle = fill; rr(g, x, y + dy, w, h, r); g.fill();
  if (lw) { g.strokeStyle = edge; g.lineWidth = lw; rr(g, x + lw / 2, y + dy + lw / 2, w - lw, h - lw, r); g.stroke(); }
  if (st.focus) { g.strokeStyle = kind === 'hud' ? C.hudInk : C.ink; g.lineWidth = 2.5; g.setLineDash([6, 4]); rr(g, x - 4, y - 4 + dy, w + 8, h + 8, r + 4); g.stroke(); g.setLineDash([]); }
  if (o.draw) { o.draw(g, x, y + dy, w, h, ink); return; }
  if (label == null || label === '') return;
  const lines = String(label).split('\n');
  g.font = font(sz, { bold: o.bold ?? (kind === 'primary' || kind === 'tab' || kind === 'hud') }); g.fillStyle = ink; g.textAlign = o.align ?? 'center'; g.textBaseline = 'middle';
  const tx = o.align === 'left' ? x + (o.pad ?? 14) : x + w / 2, lh = sz * 1.15;
  lines.forEach((l, i) => g.fillText(fit(g, l, w - (o.pad ?? 10) * 2), tx, y + dy + h / 2 + (i - (lines.length - 1) / 2) * lh));
}

/** A key cap: "E", "Tab", "Esc", drawn small beside a word. Returns its width. */
export function keycap(g, k, x, y, { size = 13, dark = false, measure = false } = {}) {
  g.font = font(size, { bold: true });
  const w = Math.max(size * 1.7, g.measureText(k).width + size * 0.9), h = size * 1.6;
  if (measure) return w;
  g.fillStyle = dark ? 'rgba(244,236,217,0.16)' : C.paper; rr(g, x, y - h / 2, w, h, 5); g.fill();
  g.strokeStyle = dark ? 'rgba(244,236,217,0.7)' : C.ink2; g.lineWidth = 1.2; rr(g, x + 0.6, y - h / 2 + 0.6, w - 1.2, h - 1.2, 5); g.stroke();
  g.fillStyle = dark ? C.hudInk : C.ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(k, x + w / 2, y + 1);
  return w;
}

/** A bar: how full something is. */
export function bar(g, x, y, w, h, k, { fill = C.ink, back = C.paper3, warn = 0.9 } = {}) {
  g.fillStyle = back; rr(g, x, y, w, h, h / 2); g.fill();
  const f = Math.max(0, Math.min(1, k));
  if (f > 0) { g.fillStyle = f >= warn ? C.accent : fill; rr(g, x, y, Math.max(h, w * f), h, h / 2); g.fill(); }
}

/** The picture of a thing: the world's icon when it has one, else a plain round mark with its first letter. */
export function makeIcons(source) {
  const cache = new Map();
  const TINT = { wood: '#8a5a34', fiber: '#9aa64a', stone: '#8d8d86', clay: '#b5694a', sand: '#d9c088', ore: '#5a6070', resin: '#d9a03a', shell: '#e7c3cf', coconut: '#6b4a2c', berry: '#b0304f', fish: '#6f9ab4', plank: '#c89a62', rope: '#b9a172', cloth: '#d9d4c2', brick: '#b5593b', glass: '#7fc0d6', lime: '#d8d4c4', charcoal: '#2a2a2e', iron: '#7d828c', pitch: '#22201c', meal: '#d6a85a', coin: '#d9ab3e' };
  function get(kind) {
    if (cache.has(kind)) return cache.get(kind);
    let c = null;
    try { c = source?.(kind) ?? null; } catch { c = null; }
    if (c) cache.set(kind, c);
    return c;
  }
  function draw(g, kind, x, y, s, { faded = false, label } = {}) {
    const c = get(kind);
    if (faded) g.globalAlpha = 0.38;
    if (c) g.drawImage(c, x, y, s, s);
    else {
      const col = TINT[kind] ?? '#8a7a64';
      g.fillStyle = col; g.beginPath(); g.arc(x + s / 2, y + s / 2, s * 0.36, 0, 7); g.fill();
      g.strokeStyle = C.ink; g.lineWidth = Math.max(1.5, s * 0.04); g.stroke();
      g.fillStyle = '#fff'; g.font = font(s * 0.34, { bold: true }); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((label ?? kind).slice(0, 1).toUpperCase(), x + s / 2, y + s / 2 + 1);
    }
    g.globalAlpha = 1;
  }
  return { draw, get, clear: () => cache.clear() };
}
