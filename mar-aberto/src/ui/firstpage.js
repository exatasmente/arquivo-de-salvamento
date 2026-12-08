// The first page, drawn by the screen system on the game's canvas before any sea is known: a sky and a sea painted
// behind, and on a sheet of paper who one is (two figures), the colour of the coat (six swatches) and where to play.
// On an upright phone the choices and the buttons sit in the lower half, where one thumb reaches. A pointer, a touch,
// the arrow keys with Enter, or a pad.
//
//   const page = createFirstPage({ invited, local, onStart, note, only, redraw }) -> { draw(g, ui), sig(), close(), isOpen }
//   onStart({ mode: 'online' | 'local', island, avatar, tone, fresh })

import { TONES, TONE_NAMES, AVATAR_NAMES, avatarSvg } from './glyphs.js';
import { C, rr, text, sheet, button } from './paint.js';

const KEY = 'mar-aberto.me.v1';
const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && [0, 1].includes(v.avatar) && v.tone >= 0 && v.tone < 6) return v; } catch { /* none */ } return { avatar: 0, tone: 0 }; };
const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* none */ } };

export function createFirstPage({ invited, local, onStart, note = null, only = null, redraw = () => {} }) {
  let me = load(), open = true, busy = false;
  const finish = async (kind, island, fresh) => {
    if (busy) return; busy = true;
    save(me); open = false; redraw();
    if (kind === 'new') { const { newIsland } = await import('../net.js'); onStart({ mode: 'online', island: newIsland(), avatar: me.avatar, tone: me.tone, fresh: true }); } else onStart({ mode: kind, island, avatar: me.avatar, tone: me.tone, fresh });
  };
  if (local) { save(me); open = false; setTimeout(() => onStart({ mode: 'local', island: null, avatar: me.avatar, tone: me.tone, fresh: false }), 0); }

  // the two figures as pictures, made once per coat colour
  const imgs = new Map();
  let loaded = 0;
  const figure = (a, t) => {
    const k = `${a}:${t}`;
    if (!imgs.has(k)) { const im = new Image(); im.onload = () => { loaded++; redraw(); }; im.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(avatarSvg(a, t, 160).replace(/<svg(?![^>]*xmlns)/, '<svg xmlns="http://www.w3.org/2000/svg"')); imgs.set(k, im); }
    return imgs.get(k);
  };

  const buttons = only ? only : invited
    ? [['Entrar no mar', () => finish('online', invited, false)], ['Jogar neste aparelho', () => finish('local', null, false)], ['Novo mar', () => finish('new')]]
    : [['Novo mar', () => finish('new')], ['Jogar neste aparelho', () => finish('local', null, false)]];

  function backdrop(g, W, H) {
    const sky = g.createLinearGradient(0, 0, 0, H * 0.58); sky.addColorStop(0, '#ffd9a0'); sky.addColorStop(1, '#8fd0e8'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
    const sea = g.createLinearGradient(0, H * 0.58, 0, H); sea.addColorStop(0, '#3a9ab0'); sea.addColorStop(1, '#1f5878'); g.fillStyle = sea; g.fillRect(0, H * 0.58, W, H * 0.42);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2;
    for (let i = 0; i < 9; i++) { const y = H * 0.62 + i * H * 0.04, ph0 = i * 40; g.beginPath(); for (let x = 0; x <= W; x += 20) g.lineTo(x, y + Math.sin((x + ph0) / 38) * 3); g.stroke(); }
    g.fillStyle = '#fff6d8'; g.beginPath(); g.arc(W * 0.8, H * 0.2, Math.min(W, H) * 0.07, 0, 7); g.fill();
  }

  function figureCard(g, ui, a, x, y, w, h, size) {
    const s = ui.hit(`fp:fig${a}`, x, y, w, h, { act: () => { me = { ...me, avatar: a }; } });
    const on = me.avatar === a, lw = on ? 4 : 1.5;
    g.fillStyle = on ? C.paper : s.pressed ? C.paper3 : C.paper2; rr(g, x, y, w, h, 14); g.fill();
    g.strokeStyle = on ? C.accent : s.hover ? C.ink3 : C.line; g.lineWidth = lw; rr(g, x + lw / 2, y + lw / 2, w - lw, h - lw, 14); g.stroke();
    if (s.focus) { g.strokeStyle = C.ink; g.lineWidth = 2.5; g.setLineDash([6, 4]); rr(g, x - 5, y - 5, w + 10, h + 10, 18); g.stroke(); g.setLineDash([]); }
    const im = figure(a, me.tone), ps = Math.max(40, Math.min(w - 16, h - size * 2.4));
    if (im.complete && im.naturalWidth) g.drawImage(im, x + (w - ps) / 2, y + 8, ps, ps);
    text(g, AVATAR_NAMES[a], x + w / 2, y + h - size * 0.95, { size, bold: on, align: 'center', max: w - 10 });
  }
  function swatches(g, ui, x, y, w, sw) {
    const gap = Math.max(6, (w - TONES.length * sw) / (TONES.length - 1));
    TONES.forEach((col, t) => {
      const sx = x + t * (sw + gap), s = ui.hit(`fp:tone${t}`, sx, y, sw, sw, { act: () => { me = { ...me, tone: t }; } }), on = me.tone === t;
      g.fillStyle = col; g.beginPath(); g.arc(sx + sw / 2, y + sw / 2, sw / 2 - 3, 0, 7); g.fill();
      g.strokeStyle = on ? C.ink : s.hover ? C.ink2 : 'rgba(31,41,84,0.35)'; g.lineWidth = on ? 4 : 1.5; g.beginPath(); g.arc(sx + sw / 2, y + sw / 2, sw / 2 - (on ? 2 : 3), 0, 7); g.stroke();
      if (s.focus) { g.strokeStyle = C.ink; g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath(); g.arc(sx + sw / 2, y + sw / 2, sw / 2 + 4, 0, 7); g.stroke(); g.setLineDash([]); }
    });
  }
  function actions(g, ui, x, y, w, bh, gap) {
    buttons.forEach(([label, act], i) => {
      const by = y + i * (bh + gap) + (i ? 6 : 0), h = i === 0 ? bh + 6 : bh, s = ui.hit(`fp:b${i}`, x, by, w, h, { act });
      button(g, x, by, w, h, label, i === 0 ? 'primary' : 'plain', s, { size: i === 0 ? 20 : 17 });
    });
    ui.want('fp:b0');
  }

  function draw(g, ui) {
    if (!open) return false;
    const W = ui.W, H = ui.H, sf = ui.safe, phone = ui.phone;
    backdrop(g, W, H);
    const lbl = phone ? 17 : 15, nb = buttons.length, bh = phone ? 52 : 48, gap = 10, actH = nb * bh + (nb - 1) * gap + 6;
    if (H > W || W < 640) {
      // one column: the title up top, everything one presses in the lower part
      const x = sf.l + 16, w = W - sf.l - sf.r - 32, y = sf.t + 16, h = H - sf.t - sf.b - 32;
      sheet(g, x, y, w, h, { r: 22 });
      const inner = Math.min(w - 32, 460), ix = x + (w - inner) / 2;
      text(g, 'Mar Aberto', W / 2, y + 46, { size: phone ? 34 : 38, bold: true, serif: true, align: 'center' });
      if (note) text(g, note, W / 2, y + 88, { size: lbl, align: 'center', color: C.red, max: inner });
      const ay = y + h - 20 - actH;
      if (!only) {
        const sw = Math.min(48, (inner - 5 * 8) / 6), ty = ay - 28 - sw;
        text(g, TONE_NAMES[me.tone], W / 2, ty - 18, { size: lbl, align: 'center', color: C.ink2 });
        const top = y + (note ? 110 : 86), room = ty - 44 - top, fh = Math.max(120, Math.min(360, room)), fw = Math.min((inner - 12) / 2, fh * 0.85), fy = top + Math.max(0, room - fh);
        figureCard(g, ui, 0, W / 2 - fw - 6, fy, fw, fh, lbl);
        figureCard(g, ui, 1, W / 2 + 6, fy, fw, fh, lbl);
        swatches(g, ui, ix, ty, inner, sw);
      }
      actions(g, ui, ix, ay, inner, bh, gap);
    } else {
      // lying: the figures on the left half of the sheet, the coat and the buttons on the right
      const w = Math.min(W - sf.l - sf.r - 48, 900), h = Math.min(H - sf.t - sf.b - 48, 520), x = (W - w) / 2, y = (H - h) / 2;
      sheet(g, x, y, w, h, { r: 22 });
      text(g, 'Mar Aberto', x + 32, y + 48, { size: 40, bold: true, serif: true });
      if (note) text(g, note, x + 32, y + 90, { size: lbl, color: C.red, max: w - 64 });
      const half = (w - 96) / 2, fy = y + (note ? 116 : 100), fh = Math.min(h - (fy - y) - 32, 300), fw = Math.min((half - 12) / 2, fh * 0.85);
      const rx = x + 64 + half, ay = y + h - 32 - actH;
      if (!only) {
        figureCard(g, ui, 0, x + 32, fy, fw, fh, lbl);
        figureCard(g, ui, 1, x + 32 + fw + 12, fy, fw, fh, lbl);
        const sw = Math.min(44, (half - 5 * 8) / 6);
        text(g, TONE_NAMES[me.tone], rx, fy + 12, { size: lbl, color: C.ink2 });
        swatches(g, ui, rx, fy + 34, half, sw);
      }
      actions(g, ui, rx, ay, half, bh, gap);
    }
    return true;
  }
  const sig = () => `fp|${open}|${me.avatar}|${me.tone}|${loaded}`;
  return { draw, sig, close() { open = false; redraw(); }, get isOpen() { return open; } };
}
