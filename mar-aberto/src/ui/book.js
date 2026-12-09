// O caderno: one book with tabs, drawn over the dimmed world. Mochila (the things one carries, and beside them a
// chest, the hold, the stash or the other person's pack when one opened it facing them), Fazer (what is made by
// hand, and a station's recipes when opened at it), Carta (the chart, dragged and pinched) and Pausa (the link, the
// sound, the look's speed, the free sea, the controls, leaving). The rules are the ops that were: move, give, craft.
//
//   const book = createBook(c); book.open('pack' | 'make' | 'chart' | 'pause' | 'yard', { other, station, yard }); book.draw(g, ui)
//   book.back() (Esc: a sub-page, then the book) · book.isOpen · book.tab · book.sig()

import { C, S, font, rr, text, fit, wrap, sheet, button, keycap, bar, typeScale } from './paint.js';
import { ITEMS, RECIPES, STATIONS, CARRY, STASH, countIn, missing, payment } from '../world/craft.js';
import { NODE_KINDS } from '../world/nodes.js';
import { holdOf } from '../world/rules.js';
import { drawYard } from './plans.js';
import { createChart } from './chart.js';
import { drawLog, drawBoard, drawClueView } from './quests.js';
import { drawTable } from './table.js';

const SHOWN = (k) => ITEMS[k] && ['raw', 'made', 'tool', 'station', 'rare'].includes(ITEMS[k].kind);
const nameOf = (k) => ITEMS[k]?.name ?? k;
const cap1 = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const KIND_WORD = { rare: 'Coisa rara, para a casa e o navio', raw: 'Colhido na natureza', made: 'Feito de outras coisas', tool: 'Ferramenta (basta uma)', station: 'Estação de trabalho' };
const WHY = { station: 'falta a estação', need: 'falta material', full: 'não cabe mais', have: 'você já tem', recipe: 'não deu', far: 'longe demais', hold: 'o porão está cheio', bag: 'não deu', alone: 'a outra pessoa não está no mar' };
const OTHER = { hold: 'Porão do barco', stash: 'Baú da fogueira', peer: 'Mochila da outra pessoa' };

/** The book's frame: the dimmed world, a sheet, its tabs (at the foot on an upright phone), the close button. */
export function frame(g, ui, { tabs, tab, onTab, onClose, title }) {
  const W = ui.W, H = ui.H, sf = ui.safe, phone = ui.phone, upright = ui.portrait && phone;
  const T = typeScale(phone);
  g.fillStyle = C.dim; g.fillRect(0, 0, W, H);
  let x, y, w, h;
  if (upright || (phone && H < 520)) { x = sf.l + 6; y = sf.t + 6; w = W - sf.l - sf.r - 12; h = H - sf.t - sf.b - 12; }
  else { w = Math.min(W - 40, 1100); h = Math.min(H - 40, 720); x = (W - w) / 2; y = (H - h) / 2; }
  sheet(g, x, y, w, h, { r: phone ? 14 : 18 });
  const bar_ = upright ? 64 : 56;
  // the tabs
  const tabY = upright ? y + h - bar_ : y + 6, tabH = bar_ - (upright ? 10 : 8);
  if (upright) { g.fillStyle = C.paper2; rr(g, x + 2, tabY - 2, w - 4, bar_, 12); g.fill(); g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(x + 10, tabY - 2); g.lineTo(x + w - 10, tabY - 2); g.stroke(); }
  const closeW = upright ? 48 : 52;
  const tabsW = upright ? w - 16 - closeW - 6 : Math.min(w - 120, tabs.length * (phone ? 132 : 150));
  const tw = tabsW / tabs.length;
  tabs.forEach((t, i) => {
    const tx = x + 8 + i * tw, s = ui.hit(`tab:${t.id}`, tx, tabY + 4, tw - 6, tabH, { act: () => onTab(t.id), group: 'tabs' });
    button(g, tx, tabY + 4, tw - 6, tabH, '', 'tab', { ...s, selected: t.id === tab }, { draw: (gg, bx, by, bw, bh, ink) => {
      gg.font = font(phone ? T.small : T.label, { bold: t.id === tab }); gg.fillStyle = ink; gg.textAlign = 'center'; gg.textBaseline = 'middle';
      const label = fit(gg, t.label, bw - 8);
      if (!phone && t.key) { const lw = gg.measureText(label).width, kw = keycap(gg, t.key, 0, 0, { size: 12, measure: true }), x0 = bx + bw / 2 - (lw + kw + 8) / 2; gg.font = font(T.label, { bold: t.id === tab }); gg.fillStyle = ink; gg.textAlign = 'left'; gg.fillText(label, x0, by + bh / 2 + 1); keycap(gg, t.key, x0 + lw + 8, by + bh / 2, { size: 12 }); }
      else gg.fillText(label, bx + bw / 2, by + bh / 2 + 1);
    } });
  });
  // close
  const cx = upright ? x + w - 8 - closeW : x + w - 8 - closeW, cy = tabY + 4;
  const cs = ui.hit('book:close', cx, cy, closeW, tabH, { act: onClose });
  button(g, cx, cy, closeW, tabH, '', 'plain', cs, { draw: (gg, bx, by, bw, bh, ink) => { gg.strokeStyle = ink; gg.lineWidth = 2.5; const m = Math.min(bw, bh) * 0.22, mx = bx + bw / 2, my = by + bh / 2; gg.beginPath(); gg.moveTo(mx - m, my - m); gg.lineTo(mx + m, my + m); gg.moveTo(mx + m, my - m); gg.lineTo(mx - m, my + m); gg.stroke(); } });
  // the title (an upright phone: at the top, where the tabs are not)
  let top = y + (upright ? 12 : bar_ + 4);
  if (upright && title) { text(g, title, x + 18, y + 30, { size: T.head, bold: true, serif: true }); top = y + 56; }
  if (!upright) { g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(x + 12, y + bar_ + 2); g.lineTo(x + w - 12, y + bar_ + 2); g.stroke(); }
  const bottom = upright ? tabY - 8 : y + h - 12;
  return { x: x + 14, y: top, w: w - 28, h: bottom - top, upright, phone, T };
}

/** A grid of things in a scrolled region: [{ kind, n }] → registers a press on each. */
function grid(g, ui, r, list, o) {
  const slot = o.slot, gap = 8, cols = Math.max(1, Math.floor((r.w + gap) / (slot + gap))), sw = (r.w - gap * (cols - 1)) / cols;
  const rows = Math.ceil(list.length / cols), content = rows * (sw + gap) - gap;
  const off = ui.scroll(o.id, r.x, r.y, r.w, r.h, content);
  g.save(); g.beginPath(); g.rect(r.x - 4, r.y - 4, r.w + 8, r.h + 8); g.clip();
  list.forEach((it, i) => {
    const cx = r.x + (i % cols) * (sw + gap), cy = r.y + Math.floor(i / cols) * (sw + gap) - off;
    if (cy + sw < r.y - 4 || cy > r.y + r.h + 4) { ui.hit(`${o.id}:${it.kind}`, cx, cy, sw, sw, { scroll: o.id, act: () => o.press(it), long: o.long ? () => o.long(it) : null, disabled: o.disabled }); return; }
    const s = ui.hit(`${o.id}:${it.kind}`, cx, cy, sw, sw, { scroll: o.id, act: () => o.press(it), long: o.long ? () => o.long(it) : null, disabled: o.disabled });
    const sel = o.sel === it.kind;
    g.fillStyle = s.pressed ? C.paper3 : s.hover ? '#e3d5b4' : C.paper2; rr(g, cx, cy, sw, sw, 10); g.fill();
    g.strokeStyle = sel ? C.ink : C.lineSoft; g.lineWidth = sel ? 3 : 1; rr(g, cx + (sel ? 1.5 : 0.5), cy + (sel ? 1.5 : 0.5), sw - (sel ? 3 : 1), sw - (sel ? 3 : 1), 10); g.stroke();
    if (s.focus) { g.strokeStyle = C.ink; g.lineWidth = 2; g.setLineDash([5, 4]); rr(g, cx - 4, cy - 4, sw + 8, sw + 8, 13); g.stroke(); g.setLineDash([]); }
    o.icons.draw(g, it.kind, cx + sw * 0.12, cy + sw * 0.08, sw * 0.76, { label: nameOf(it.kind), faded: o.disabled });
    if (it.n > 1 || o.always) {
      g.font = font(o.T.small + 1, { bold: true }); const t = String(it.n), tw = g.measureText(t).width + 12, th = o.T.small + 8;
      g.fillStyle = C.ink; rr(g, cx + sw - tw - 4, cy + sw - th - 4, tw, th, th / 2); g.fill();
      g.fillStyle = C.paper; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, cx + sw - tw / 2 - 4, cy + sw - th / 2 - 3);
    }
    if (o.held === it.kind) { g.fillStyle = C.accent; rr(g, cx + 4, cy + 4, 38, 20, 10); g.fill(); text(g, 'mão', cx + 23, cy + 14, { size: 13, bold: true, color: C.onAccent, align: 'center' }); }
  });
  g.restore();
  if (!list.length) text(g, o.empty ?? 'Nada aqui.', r.x + r.w / 2, r.y + Math.min(60, r.h / 2), { size: o.T.body, color: C.ink3, align: 'center' });
  if (content > r.h) { const k = r.h / content, th = Math.max(30, r.h * k), ty = r.y + (off / (content - r.h)) * (r.h - th); g.fillStyle = C.lineSoft; rr(g, r.x + r.w + 2, ty, 4, th, 2); g.fill(); }
  return { cols, sw };
}

export function createBook(c) {
  const B = { open: false, tab: 'pack', other: null, station: null, sel: null, makeSel: null, sub: null, leaveAsk: 0, note: null };
  const T = () => typeScale(c.ui().phone);

  function open(tab = 'pack', o = {}) {
    B.open = true; B.tab = tab; B.reveal = o.reveal ?? null; if (o.reveal) B.chartWas = false; B.port = o.port ?? null; B.other = o.other ?? null; B.station = o.station ?? null; B.yard = o.yard ?? null; B.sub = null; B.leaveAsk = 0; B.note = null;
    if (tab === 'yard' && !B.yard) B.tab = 'pack';
    if (tab === 'make') B.makeSel = null;
    c.sound('bip', 0.35); c.ui().resetScroll?.('mine');
  }
  function close() { if (!B.open) return; B.open = false; c.explore?.()?.table.closed(); B.other = null; B.station = null; B.yard = null; c.sound('bip', 0.25); c.closed?.(); }
  function back() { if (B.sub) { B.sub = null; return; } close(); }
  const say = (t) => { B.note = { t, until: performance.now() + 2600 }; };

  // ----- the things
  const bagOf = (key) => { const st = c.state(); if (key === 'hold') return st.hold ?? {}; if (key === 'stash') return st.stash ?? {}; if (key === 'peer') return st.inv?.[c.seat() === 'a' ? 'b' : 'a'] ?? {}; return c.inv(); };
  const listOf = (bag) => Object.entries(bag).filter(([k, n]) => SHOWN(k) && n > 0).map(([kind, n]) => ({ kind, n }));
  const maxOf = (key) => { const st = c.state(); return key === 'hold' ? holdOf(st) : key === 'stash' ? STASH : CARRY; };
  function move(kind, from, to, all) {
    const have = bagOf(from)[kind] ?? 0, n = all ? have : Math.min(1, have);
    if (!n) return false;
    const r = to === 'peer' ? c.send({ k: 'give', item: kind, n }) : c.send({ k: 'move', from: from === 'peer' ? 'me' : from, to, item: kind, n });
    if (r.ok) c.sound('bip', 0.3); else say(cap1(WHY[r.error] ?? 'não deu'));
    return r.ok;
  }
  function moveAll(from, to) {
    let moved = 0;
    for (const { kind } of listOf(bagOf(from))) { if (from === 'me' && ITEMS[kind]?.kind === 'station' && to !== 'peer' && false) continue; if (move(kind, from, to, true)) moved++; else break; }
    if (moved) c.sound('bloco', 0.4);
  }
  const usesOf = (kind) => [...new Set(RECIPES.filter((r) => r.in[kind]).map((r) => nameOf(Object.keys(r.out)[0])))];
  function aboutOf(kind) {
    const it = ITEMS[kind]; if (!it) return '';
    if (it.kind === 'tool') { const n = Object.values(NODE_KINDS).filter((k) => k.tool === kind || k.fast === kind).map((k) => k.name); return n.length ? `Para colher: ${n.join(', ')}.` : kind === 'rod' ? 'Para pescar da ponta do cais ou do barco.' : ''; }
    if (it.kind === 'station') return kind === 'yard' ? 'Põe-se na beira da água: puxa o barco e o refaz.' : kind === 'post' ? 'Funda um povoado numa ilha sem porto.' : `Põe-se no chão para fazer o que só se faz ${kind === 'kiln' ? 'no forno' : kind === 'loom' ? 'no tear' : kind === 'forge' ? 'na forja' : 'na bancada'}.`;
    if (kind === 'meal') return 'Comida para a viagem.';
    const u = usesOf(kind); return u.length ? `Serve para fazer: ${u.slice(0, 6).join(', ')}${u.length > 6 ? '…' : ''}.` : '';
  }

  function drawPack(g, ui, r) {
    const t = T(), phone = ui.phone, upright = r.upright, other = B.other;
    if (other) return drawTwo(g, ui, r, t);
    const inv = c.inv(), list = listOf(inv), have = countIn(inv), held = c.hand.get();
    if (B.sel && !inv[B.sel]) B.sel = null;
    // the header: how much is carried, the coins, the mallet
    const hy = r.y + 6, coins = c.state().coins ?? 0;
    text(g, `Leva ${have} de ${CARRY}`, r.x, hy + 10, { size: t.label, bold: true });
    bar(g, r.x, hy + 26, Math.min(220, r.w * 0.38), 10, have / CARRY);
    const cx0 = r.x + Math.min(240, r.w * 0.42);
    c.icons.draw(g, 'coin', cx0, hy - 2, 36); text(g, phone ? String(coins) : `${coins} moedas`, cx0 + 40, hy + 16, { size: t.label, bold: true });
    const bw = phone ? 112 : 150, bx = r.x + r.w - bw, bs = ui.hit('pack:build', bx, hy - 2, bw, 44, { act: () => { close(); c.build(); } });
    button(g, bx, hy - 2, bw, 44, phone ? 'Construir' : 'Construir  (B)', 'plain', bs, { size: t.body });
    const top = hy + 52;
    // the grid, and what the selected thing is
    const detW = upright ? r.w : Math.min(330, r.w * 0.36), detH = upright ? (B.sel ? 210 : 0) : r.h - (top - r.y);
    const gr = upright ? { x: r.x, y: top, w: r.w - 8, h: r.y + r.h - top - detH - (B.sel ? 10 : 0) } : { x: r.x, y: top, w: r.w - detW - 24, h: r.y + r.h - top };
    grid(g, ui, gr, list, { id: 'mine', slot: phone ? 78 : 92, icons: c.icons, T: t, sel: B.sel, held, empty: 'Vazia.', press: (it) => { B.sel = B.sel === it.kind ? null : it.kind; c.sound('bip', 0.2); } });
    if (!list.length) ui.want('pack:build');
    else if (!ui.focus || !String(ui.focus).startsWith('mine:')) ui.want(`mine:${list[0].kind}`);
    const kind = B.sel;
    if (!kind) return;
    const dx = upright ? r.x : r.x + r.w - detW, dy = upright ? r.y + r.h - detH : top, dw = detW, dh = detH;
    g.fillStyle = C.paper2; rr(g, dx, dy, dw, dh, 12); g.fill();
    const isz = upright ? 72 : 120, pad = 14;
    c.icons.draw(g, kind, dx + pad, dy + pad, isz, { label: nameOf(kind) });
    const tx = upright ? dx + pad + isz + 12 : dx + pad, ty = upright ? dy + pad + 4 : dy + pad + isz + 8, tw = upright ? dw - isz - pad * 2 - 12 : dw - pad * 2;
    text(g, cap1(nameOf(kind)), tx, ty + 12, { size: t.title, bold: true, serif: true, max: tw });
    text(g, `${KIND_WORD[ITEMS[kind].kind] ?? ''} · ${inv[kind]} na mochila`, tx, ty + 40, { size: t.small, color: C.ink2, max: tw });
    g.font = font(t.body); const lines = wrap(g, aboutOf(kind), tw, upright ? 2 : 5);
    lines.forEach((l, i) => text(g, l, tx, ty + 66 + i * (t.body + 6), { size: t.body, max: tw }));
    // the actions: one obvious one, the others plain
    const acts = [];
    const isSt = ITEMS[kind].kind === 'station';
    if (isSt) acts.push({ id: 'place', label: 'Pôr no chão', act: () => { close(); c.place(kind); } });
    else if (held === kind) acts.push({ id: 'drop', label: 'Largar', act: () => { c.hand.set(null); c.sound('bip', 0.3); } });
    else acts.push({ id: 'hold', label: 'Segurar', act: () => { c.hand.set(kind); c.sound('bip', 0.3); } });
    if (c.peerNear() && !isSt) acts.push({ id: 'give', label: 'Dar 1', act: () => move(kind, 'me', 'peer', false) }, { id: 'giveAll', label: 'Dar todos', act: () => move(kind, 'me', 'peer', true) });
    const ah = 48, ay = dy + dh - ah - pad, aw = (dw - pad * 2 - (acts.length - 1) * 8) / acts.length;
    acts.forEach((a, i) => { const ax = dx + pad + i * (aw + 8), s = ui.hit(`pack:${a.id}`, ax, ay, aw, ah, { act: a.act }); button(g, ax, ay, aw, ah, a.label, i === 0 ? 'primary' : 'plain', s, { size: t.body }); });
  }

  /** Two panes: mine and the other bag; a press moves one across, a long press (or Shift) the pile. */
  function drawTwo(g, ui, r, t) {
    const key = B.other, upright = r.upright, phone = ui.phone, peer = key === 'peer';
    const mine = listOf(c.inv()), theirs = listOf(bagOf(key));
    const gap = 14;
    const top = r.y + 4, H2 = r.y + r.h - top;
    let pa, pb, mv;   // pa: the other (top on a phone), pb: mine
    if (upright) { const ph = (H2 - 56 - gap) / 2; pa = { x: r.x, y: top, w: r.w, h: ph }; mv = { x: r.x, y: top + ph + 6, w: r.w, h: 48 }; pb = { x: r.x, y: top + ph + 62, w: r.w, h: ph }; }
    else { const pw = (r.w - gap) / 2; pb = { x: r.x, y: top, w: pw, h: H2 - 58 }; pa = { x: r.x + pw + gap, y: top, w: pw, h: H2 - 58 }; mv = null; }
    const pane = (p, title, cnt, max, list, id, press, long, ro) => {
      g.fillStyle = C.paper2; rr(g, p.x, p.y, p.w, p.h, 12); g.fill();
      text(g, title, p.x + 12, p.y + 18, { size: t.label, bold: true, max: p.w - 140 });
      if (max) { text(g, `${cnt} de ${max}`, p.x + p.w - 12, p.y + 18, { size: t.small, color: C.ink2, align: 'right' }); bar(g, p.x + 12, p.y + 32, p.w - 24, 6, cnt / max); }
      grid(g, ui, { x: p.x + 10, y: p.y + 46, w: p.w - 24, h: p.h - 54 }, list, { id, slot: phone ? 70 : 84, icons: c.icons, T: t, press, long, disabled: ro, empty: ro ? 'Nada.' : 'Vazio.' });
    };
    pane(pb, 'Sua mochila', countIn(c.inv()), CARRY, mine, 'mine', (it) => move(it.kind, 'me', key, false), (it) => move(it.kind, 'me', key, true), false);
    pane(pa, OTHER[key] ?? 'Outro', countIn(bagOf(key)), peer ? CARRY : maxOf(key), theirs, 'other', (it) => move(it.kind, key, 'me', false), (it) => move(it.kind, key, 'me', true), peer);
    if (mine.length) ui.want(`mine:${mine[0].kind}`);
    // "mover tudo" each way
    const mvBtn = (id, x, y, w, label, act, dis) => { const s = ui.hit(id, x, y, w, 46, { act, disabled: dis }); button(g, x, y, w, 46, label, 'plain', s, { size: t.body }); };
    if (upright) {
      const w2 = (mv.w - 8) / 2;
      mvBtn('mv:up', mv.x, mv.y, w2, peer ? '↑ dar tudo' : '↑ guardar tudo', () => moveAll('me', key), !mine.length);
      mvBtn('mv:down', mv.x + w2 + 8, mv.y, w2, '↓ pegar tudo', () => moveAll(key, 'me'), peer || !theirs.length);
    } else {
      const by = pb.y + pb.h + 10;
      mvBtn('mv:right', pb.x, by, pb.w, peer ? 'Dar tudo  →' : 'Guardar tudo  →', () => moveAll('me', key), !mine.length);
      mvBtn('mv:left', pa.x, by, pa.w, '←  Pegar tudo', () => moveAll(key, 'me'), peer || !theirs.length);
    }
  }

  // ----- making things
  const scaled = (need, n) => Object.fromEntries(Object.entries(need).map(([k, v]) => [k, v * n]));
  function recipeState(rc) {
    const inv = c.inv(), free = c.state().free;
    const miss = free ? {} : missing(inv, rc.in, rc.out, rc.at);
    const tool = Object.keys(rc.out).some((k) => ITEMS[k].kind === 'tool' && inv[k]);
    const outN = Object.values(rc.out).reduce((a, b) => a + b, 0);
    let max = 0;
    if (!tool) {
      const room = Math.floor((CARRY - countIn(inv) + (free ? 0 : countIn(rc.in))) / outN);
      if (free) max = Math.max(0, Math.min(20, Math.floor((CARRY - countIn(inv)) / outN)));
      else while (max < 20 && !Object.keys(missing(inv, scaled(rc.in, max + 1), rc.out, rc.at)).length) max++;
      if (ITEMS[Object.keys(rc.out)[0]].kind === 'tool') max = Math.min(max, 1);
      void room;
    }
    const st = c.state().stations ?? [];
    // The station the book was opened at counts too: a galley stove is a fire, and it is no station of the state.
    const noStation = rc.at && !st.some((s) => s.kind === rc.at) && B.station?.kind !== rc.at;
    return { miss, max: noStation ? 0 : max, tool, free, noStation };
  }
  function craft(rc, n) {
    const s = recipeState(rc);
    if (s.tool) { say('Você já tem.'); return; }
    if (s.max < 1) { say(Object.keys(s.miss).length ? 'Falta material.' : 'Não cabe na mochila.'); return; }
    // From the galley the sea is told so, with where I stand: the stove is a fire aboard, not a station of the state.
    const atGalley = B.station?.id === 'galley' ? { galley: true, at: [c.me().x, c.me().z] } : {};
    const k = Math.max(1, Math.min(n, s.max)), res = c.send({ k: 'craft', recipe: rc.id, n: k, ...atGalley });
    if (!res.ok) { say(cap1(WHY[res.error] ?? 'não deu')); return; }
    c.sound('bloco'); const [ok, on] = Object.entries(rc.out)[0]; say(`Feito: ${on * k} ${nameOf(ok)}.`);
  }
  function drawMake(g, ui, r) {
    const t = T(), phone = ui.phone, upright = r.upright;
    const at = B.station?.kind ?? null;
    const sets = [{ id: null, label: 'À mão' }]; if (at) sets.push({ id: at, label: B.station?.id === 'galley' ? 'Cozinha' : cap1(STATIONS[at] ?? at) });
    if (B.makeSet === undefined || !sets.some((x) => x.id === B.makeSet)) B.makeSet = at ?? null;
    // the chips: by hand, and the station opened at
    let cx = r.x; const chy = r.y + 4;
    for (const s of sets) { g.font = font(t.body, { bold: true }); const w = Math.max(96, g.measureText(s.label).width + 36), st = ui.hit(`set:${s.id}`, cx, chy, w, 44, { act: () => { B.makeSet = s.id; B.makeSel = null; ui.resetScroll?.('recipes'); } }); button(g, cx, chy, w, 44, s.label, 'plain', { ...st, selected: B.makeSet === s.id }, { size: t.body }); cx += w + 8; }
    const list = RECIPES.filter((rc) => (rc.at ?? null) === B.makeSet);
    if (B.makeSel && !list.some((rc) => rc.id === B.makeSel)) B.makeSel = null;
    if (!B.makeSel && list.length && !upright) B.makeSel = list[0].id;
    const top = chy + 56, detW = upright ? r.w : Math.min(360, r.w * 0.4), detH = upright ? (B.makeSel ? 236 : 0) : r.h - (top - r.y);
    const lr = upright ? { x: r.x, y: top, w: r.w - 8, h: r.y + r.h - top - detH - (B.makeSel ? 10 : 0) } : { x: r.x, y: top, w: r.w - detW - 24, h: r.y + r.h - top };
    // the list: rows with the picture, the name and what it takes
    const rowH = phone ? 68 : 64, content = list.length * (rowH + 6), off = ui.scroll('recipes', lr.x, lr.y, lr.w, lr.h, content);
    g.save(); g.beginPath(); g.rect(lr.x - 4, lr.y - 4, lr.w + 8, lr.h + 8); g.clip();
    list.forEach((rc, i) => {
      const y = lr.y + i * (rowH + 6) - off, s = ui.hit(`rc:${rc.id}`, lr.x, y, lr.w, rowH, { scroll: 'recipes', act: () => { B.makeSel = B.makeSel === rc.id && upright ? null : rc.id; c.sound('bip', 0.2); } });
      if (y + rowH < lr.y - 4 || y > lr.y + lr.h + 4) return;
      const rs = recipeState(rc), ok = rs.max > 0 && !rs.tool, sel = B.makeSel === rc.id, [outK, outN] = Object.entries(rc.out)[0];
      g.fillStyle = s.pressed ? C.paper3 : sel ? C.paper : s.hover ? '#e3d5b4' : C.paper2; rr(g, lr.x, y, lr.w, rowH, 10); g.fill();
      g.strokeStyle = sel ? C.ink : C.lineSoft; g.lineWidth = sel ? 2.5 : 1; rr(g, lr.x + 1, y + 1, lr.w - 2, rowH - 2, 10); g.stroke();
      if (s.focus) { g.strokeStyle = C.ink; g.setLineDash([5, 4]); g.lineWidth = 2; rr(g, lr.x - 3, y - 3, lr.w + 6, rowH + 6, 12); g.stroke(); g.setLineDash([]); }
      c.icons.draw(g, outK, lr.x + 8, y + 6, rowH - 12, { faded: !ok, label: nameOf(outK) });
      const tx = lr.x + rowH + 4;
      text(g, `${cap1(nameOf(outK))}${outN > 1 ? ` ×${outN}` : ''}`, tx, y + rowH * 0.32, { size: t.label, bold: true, color: ok ? C.ink : C.ink3, max: lr.w - rowH - 80 });
      const need = Object.entries(rc.in).map(([k, n]) => `${n} ${nameOf(k)}`).join(' · ');
      text(g, need, tx, y + rowH * 0.7, { size: t.small, color: ok ? C.ink2 : C.ink3, max: lr.w - rowH - 80 });
      const badge = rs.tool ? 'já tem' : rs.noStation ? 'sem estação' : ok ? (rs.free ? 'livre' : `dá ${rs.max}`) : 'falta';
      text(g, badge, lr.x + lr.w - 12, y + rowH / 2, { size: t.small, bold: true, color: ok ? C.green : rs.tool ? C.ink3 : C.red, align: 'right' });
    });
    g.restore();
    if (list.length && (!ui.focus || !String(ui.focus).startsWith('rc:'))) ui.want(`rc:${(B.makeSel ?? list[0].id)}`);
    const rc = list.find((x) => x.id === B.makeSel); if (!rc) return;
    // the detail: what it makes, each ingredient as have / need, make 1, 5 or all
    const dx = upright ? r.x : r.x + r.w - detW, dy = upright ? r.y + r.h - detH : top, dw = detW, dh = detH, pad = 14;
    g.fillStyle = C.paper2; rr(g, dx, dy, dw, dh, 12); g.fill();
    const rs = recipeState(rc), [outK, outN] = Object.entries(rc.out)[0], inv = c.inv(), used = payment(inv, rc.in, rc.out, rc.at).use;
    const isz = upright ? 56 : 96;
    c.icons.draw(g, outK, dx + pad, dy + pad, isz, { label: nameOf(outK) });
    text(g, cap1(nameOf(outK)), dx + pad + isz + 12, dy + pad + 18, { size: t.title, bold: true, serif: true, max: dw - isz - pad * 2 - 12 });
    text(g, `faz ${outN} · ${rc.at ? `na ${STATIONS[rc.at]}` : 'à mão, em qualquer lugar'}`, dx + pad + isz + 12, dy + pad + 46, { size: t.small, color: C.ink2, max: dw - isz - pad * 2 - 12 });
    let iy = dy + pad + isz + (upright ? 8 : 16);
    const ih = upright ? 30 : 36;
    for (const [k, n] of Object.entries(rc.in)) {
      const own = inv[k] ?? 0, short = rs.miss[k] ?? 0, via = !rs.free && !short && (used[k] ?? 0) < n ? Object.keys(used).filter((x) => x !== k && !(x in rc.in)).map(nameOf).join(', ') : '';
      c.icons.draw(g, k, dx + pad, iy, ih - 4, { label: nameOf(k) });
      text(g, `${nameOf(k)}${via ? ` (com ${via})` : ''}`, dx + pad + ih + 4, iy + ih / 2 - 2, { size: t.body, max: dw - pad * 2 - ih - 90 });
      text(g, rs.free ? 'livre' : `${own} / ${n}`, dx + dw - pad, iy + ih / 2 - 2, { size: t.body, bold: true, color: short ? C.red : C.green, align: 'right' });
      iy += ih;
    }
    const ah = 48, ay = dy + dh - ah - pad, opts = [{ n: 1, label: 'Fazer 1' }, { n: 5, label: 'Fazer 5' }, { n: rs.max, label: rs.max > 1 ? `Tudo (${rs.max})` : 'Tudo' }];
    const ok = rs.max > 0 && !rs.tool, aw = (dw - pad * 2 - 16) / 3;
    if (rs.tool) text(g, 'Você já tem esta ferramenta.', dx + pad, ay - 16, { size: t.small, color: C.ink2 });
    else if (!ok) text(g, rs.noStation ? `Falta pôr uma ${STATIONS[rc.at]} no chão.` : Object.keys(rs.miss).length ? `Falta: ${Object.entries(rs.miss).map(([k, n]) => `${n} ${nameOf(k)}`).join(', ')}` : 'Não cabe na mochila.', dx + pad, ay - 16, { size: t.small, bold: true, color: C.red, max: dw - pad * 2 });
    opts.forEach((o, i) => { const ax = dx + pad + i * (aw + 8), dis = !ok || (o.n > rs.max && i === 1), s = ui.hit(`make:${i}`, ax, ay, aw, ah, { act: () => craft(rc, Math.max(1, o.n)), disabled: dis }); button(g, ax, ay, aw, ah, o.label, i === 0 ? 'primary' : 'plain', s, { size: t.body }); });
  }

  // ----- the chart: its own module (src/ui/chart.js)
  const chart = createChart({ openLog: () => { B.tab = 'log'; c.sound('bip', 0.25); }, ui: c.ui, state: c.state, spec: c.chart.spec, weather: c.chart.weather, travel: c.chart.travel, sound: c.sound, say: (t) => say(t) });
  function drawChart(g, ui, r) {
    if (!B.chartWas) {
      chart.reset(); B.chartWas = true;
      if (B.reveal) { chart.reveal(B.reveal); B.reveal = null; }
      else if (B.centre) { chart.centre(B.centre, 0.12); B.centre = null; }
    }
    chart.draw(g, ui, r);
  }
  // ----- the diary, the board, the clue and the table: pages of this book that are not in its tab row
  function pageCtx(ui, extra = {}) {
    const ex = c.explore(), t = T(), s = c.state();
    return { picture: (cl) => c.cluePicture?.(cl) ?? null, T: t, phone: ui.phone, icons: c.icons, nameOf, kinds: ex.kinds, bearingWord: ex.bearingWord, here: { x: c.me().x, z: c.me().z }, follow: ex.follow, sure: B.sure, region: null, ...extra };
  }
  function drawLogPage(g, ui, r) {
    const ex = c.explore(), s = c.state();
    const X = pageCtx(ui, {
      page: B.logPage ?? 'tasks', setPage: (p) => { B.logPage = p; B.sure = null; c.sound('bip', 0.2); },
      quests: ex.questLog(), clues: s.clues ?? [], story: ex.story(),
      toggleFollow: (q) => { ex.toggleFollow(q); say(ex.follow === q.id ? 'Agora o rumo aparece na tela.' : 'Parou de seguir.'); },
      quit: (q) => { if (B.sure === q.id) { B.sure = null; ex.quit(q); } else { B.sure = q.id; say('Toque de novo para desistir da tarefa.'); } },
      claim: (q) => { ex.claim(q); }, atPort: (q) => ex.atPort(q),
      showOnChart: (q) => { const tg = ex.targetOf(q); if (!tg) { say('Essa tarefa não tem um lugar na carta.'); return; } B.centre = { x: tg.x, z: tg.z }; B.tab = 'chart'; c.sound('bip', 0.25); },
      openClue: (cl) => { B.clue = cl.id; B.tab = 'clue'; c.sound('bip', 0.25); },
    });
    drawLog(g, ui, r, X);
  }
  function drawBoardPage(g, ui, r) {
    const ex = c.explore(), s = c.state(), port = B.port, isl = c.portOf(s, port);
    const X = pageCtx(ui, {
      portName: isl?.name ?? 'Quadro de avisos', offers: ex.offers(port).map((q) => ({ ...q, progress: null })), here: c.portHead(port) ?? { x: 0, z: 0 },
      take: (q) => { if (ex.takeQuest(q, port)) say('Tarefa tomada: está no diário.'); }, follow: ex.follow,
    });
    drawBoard(g, ui, r, X);
  }
  function drawClueViewPage(g, ui, r) {
    const ex = c.explore(), s = c.state();
    drawClueView(g, ui, r, pageCtx(ui, { clue: (s.clues ?? []).find((x) => x.id === B.clue) ?? null, hand: ex.handClue, toggleHand: (cl) => { ex.handClue = ex.handClue === cl.id ? null : cl.id; say(ex.handClue ? 'A pista está na sua mão.' : 'Pista guardada.'); }, back: () => { B.tab = 'log'; B.logPage = 'clues'; } }));
  }
  const phone = (ui) => ui.phone;

  // ----- the pause page
  function drawPause(g, ui, r) {
    const t = T(), p = c.pause, upright = r.upright;
    if (B.sub === 'controls') return drawControls(g, ui, r, t);
    const local = p.local(), rows = [];
    rows.push({ id: 'go', label: 'Continuar', kind: 'primary', act: () => close() });
    if (!local) {
      rows.push({ id: 'invite', label: 'Copiar o convite', act: async () => { const ok = await p.invite(); say(ok ? 'Link copiado: mande a quem vai velejar com você.' : 'Não consegui copiar.'); } });
      rows.push({ id: 'mine', label: 'Copiar meu link', act: async () => { const ok = await p.mine(); say(ok ? 'Link copiado: não envie a mais ninguém.' : 'Não consegui copiar.'); } });
    }
    rows.push({ id: 'sound', label: 'Som', value: p.muted() ? 'desligado' : 'ligado', toggle: !p.muted(), act: () => p.toggleSound() });
    rows.push({ id: 'sens', label: 'Olhar', value: `velocidade ${Math.round(p.sens() * 100)}%`, stepper: true });
    if (p.flyInvert) rows.push({ id: 'invert', label: 'Voo: nariz', value: p.flyInvert() ? 'invertido' : 'como o olhar', toggle: p.flyInvert(), act: () => p.toggleInvert() });
    rows.push({ id: 'free', label: 'Mar livre', value: p.free() ? 'ligado' : 'desligado', toggle: p.free(), act: () => { const ok = p.toggleFree(); say(ok ? (p.free() ? 'Mar livre ligado.' : 'Agora tudo custa material.') : 'Não deu.'); } });
    if (local) rows.push({ id: 'swap', label: 'Trocar de lado', act: () => { p.swap(); close(); } });
    rows.push({ id: 'controls', label: 'Controles', act: () => { B.sub = 'controls'; ui.resetScroll?.('ctl'); } });
    rows.push({ id: 'leave', label: B.leaveAsk > performance.now() ? 'Toque de novo para sair' : 'Sair do jogo', value: '', danger: true, act: () => { if (B.leaveAsk > performance.now()) p.leave(); else B.leaveAsk = performance.now() + 3500; } });
    const w = Math.min(r.w, 560), x = r.x + (r.w - w) / 2, rh = upright ? 58 : 54, gap = 8;
    const top = r.y + 8, content = rows.length * (rh + gap), off = ui.scroll('pause', x, top, w, r.y + r.h - top, content);
    g.save(); g.beginPath(); g.rect(x - 6, top - 6, w + 12, r.y + r.h - top + 12); g.clip();
    rows.forEach((row, i) => {
      const y = top + i * (rh + gap) - off;
      if (row.stepper) {
        g.fillStyle = C.paper2; rr(g, x, y, w, rh, 10); g.fill();
        text(g, row.label, x + 16, y + rh / 2, { size: t.label, bold: true }); text(g, row.value, x + 110, y + rh / 2, { size: t.body, color: C.ink2, max: w - 250 });
        for (const [k, lab, d] of [[0, '−', -0.1], [1, '+', 0.1]]) { const bx = x + w - 112 + k * 56, s = ui.hit(`sens:${k}`, bx, y + 5, 48, rh - 10, { scroll: 'pause', act: () => p.setSens(Math.max(0.3, Math.min(2.5, Math.round((p.sens() + d) * 10) / 10))) }); button(g, bx, y + 5, 48, rh - 10, lab, 'plain', s, { size: 22, bold: true }); }
        return;
      }
      const s = ui.hit(`pause:${row.id}`, x, y, w, rh, { scroll: 'pause', act: row.act });
      button(g, x, y, w, rh, '', row.kind === 'primary' ? 'primary' : 'plain', s, { draw: (gg, bx, by, bw, bh, ink) => {
        text(gg, row.label, bx + 16, by + bh / 2, { size: t.label, bold: true, color: row.danger && row.kind !== 'primary' ? C.red : ink, max: bw * 0.45 });
        if (row.value) text(gg, row.value, bx + bw - (row.toggle != null ? 74 : 16), by + bh / 2, { size: t.small, color: row.kind === 'primary' ? ink : C.ink2, align: 'right', max: bw * 0.5 });
        if (row.toggle != null) { const tx = bx + bw - 60, ty = by + bh / 2; gg.fillStyle = row.toggle ? C.green : C.paper3; rr(gg, tx, ty - 13, 46, 26, 13); gg.fill(); gg.fillStyle = C.paper; gg.beginPath(); gg.arc(row.toggle ? tx + 33 : tx + 13, ty, 10, 0, 7); gg.fill(); gg.strokeStyle = C.ink2; gg.lineWidth = 1; gg.stroke(); }
      } });
    });
    g.restore();
    ui.want('pause:go');
  }
  function drawControls(g, ui, r, t) {
    const upright = r.upright;
    const back = ui.hit('ctl:back', r.x, r.y + 2, 120, 44, { act: () => { B.sub = null; } }); button(g, r.x, r.y + 2, 120, 44, '‹ Voltar', 'plain', back, { size: t.body }); ui.want('ctl:back');
    const sets = [
      ['Andando', [['W A S D', 'andar'], ['mouse', 'olhar'], ['E', 'usar o que se olha (segure para colher)'], ['Q', 'a outra ação'], ['C', 'pular na água / subir'], ['B', 'martelo: construir'], ['N', 'diário: tarefas, pistas e a história'], ['T', 'arquitetura (ou a peça do navio)'], ['roda, R', 'altura do cômodo'], ['clique · X', 'pôr · tirar cômodo'], ['G', 'acenar'], ['L', 'mochila de voo'], ['Tab', 'mochila'], ['M', 'carta'], ['Esc', 'pausa']]],
      ['No timão', [['A D', 'leme'], ['X', 'leme ao meio'], ['H', 'manter o rumo'], ['W S', 'içar · arriar as velas'], ['Z C', 'folgar · caçar a escota'], ['V', 'escota sozinha'], ['R F', 'telégrafo: mais · menos'], ['J', 'âncora'], ['↑ ↓', 'remos'], ['T', 'vista de fora · vista do timão'], ['roda do mouse', 'aproximar · afastar a vista de fora'], ['E', 'soltar o timão']]],
      ['Voando', [['L', 'soltar o balão · dobrar a asa'], ['W A S D', 'guiar o balão · inclinar a asa'], ['mouse', 'inclinar a asa'], ['R F', 'motor: mais · menos'], ['roda do mouse', 'distância da câmera'], ['G', 'acenar']]],
      ['Celular', [['polegar esquerdo', 'andar (o anel aparece onde ele pousa)'], ['arrastar à direita', 'olhar'], ['tocar numa coisa', 'usar'], ['segurar numa coisa', 'a outra ação'], ['botão redondo', 'o que se olha'], ['no timão', 'arraste o timão e a alavanca do motor'], ['botão da asa', 'abrir a mochila de voo'], ['voando: polegar', 'inclina a asa'], ['voando: barra', 'o motor'], ['voando: botão', 'soltar · dobrar'], ['vista de fora', 'pince com dois dedos para afastar']]],
      ['Controle', [['A', 'usar'], ['X', 'a outra ação'], ['Y', 'mochila'], ['Start', 'pausa'], ['Select', 'carta'], ['RB', 'martelo'], ['RT · LT', 'pôr · tirar'], ['B', 'mochila de voo'], ['voando: RT · LT', 'motor']]],
    ];
    const top = r.y + 58, colW = upright ? r.w : (r.w - 24) / 2, lh = t.body + 12;
    const heights = sets.map(([, l]) => 34 + l.length * lh + 10);
    let content = 0; if (upright) content = heights.reduce((a, b) => a + b, 0); else content = Math.max(...[0, 1].map((cl) => heights.filter((_, i) => i % 2 === cl).reduce((a, b) => a + b, 0)));
    const off = ui.scroll('ctl', r.x, top, r.w, r.y + r.h - top, content);
    g.save(); g.beginPath(); g.rect(r.x, top, r.w, r.y + r.h - top); g.clip();
    const ys = [0, 0];
    sets.forEach(([title, list], i) => {
      const col = upright ? 0 : i % 2, x = r.x + col * (colW + 24); let y = top + ys[col] - off;
      text(g, title, x, y + 14, { size: t.title, bold: true, serif: true }); y += 34;
      for (const [k, d] of list) { g.font = font(t.small, { bold: true }); const kw = keycap(g, k, x, y + lh / 2, { size: t.small - 1 }); text(g, d, x + Math.max(kw + 10, upright ? 150 : 130), y + lh / 2, { size: t.body, max: colW - 140 }); y += lh; }
      ys[col] += heights[i];
    });
    g.restore();
  }

  // ----- the book
  const TABS = [{ id: 'pack', label: 'Mochila', key: 'Tab' }, { id: 'make', label: 'Fazer' }, { id: 'chart', label: 'Carta', key: 'M' }, { id: 'pause', label: 'Pausa', key: 'Esc' }];
  const TITLE = { log: 'Diário', board: 'Quadro de avisos', table: 'Moinho', clue: 'Pista', pack: 'Mochila', make: 'Fazer', chart: 'Carta', pause: 'Pausa', yard: 'Estaleiro' };
  function draw(g, ui) {
    if (!B.open) { B.chartWas = false; return false; }
    if (B.tab !== 'chart') B.chartWas = false;
    if (B.tab === 'table' && !c.explore().table.open) B.tab = 'pack';
    if (B.other && B.other !== 'peer' && !c.reach().includes(B.other)) B.other = null;
    if (B.other === 'peer' && !c.peerNear()) B.other = null;
    const title = B.tab === 'pack' && B.other ? (B.other === 'peer' ? 'Dar' : OTHER[B.other]) : B.tab === 'make' && B.station ? (B.station.id === 'galley' ? 'Cozinha' : cap1(STATIONS[B.station.kind])) : TITLE[B.tab];
    // at the yard its book comes first; an upright phone keeps only it and the pack (the rest wait for the book to close)
    const modal = B.tab === 'board' || B.tab === 'table' || B.tab === 'clue';
    const tabs = modal ? [] : B.yard ? [{ id: 'yard', label: 'Estaleiro' }, ...TABS.filter((x) => !(ui.phone && ui.portrait) || x.id === 'pack')] : TABS;
    const r = frame(g, ui, { tabs, tab: B.tab === 'log' ? 'chart' : B.tab, title, onTab: (id) => { if (id !== B.tab) { B.tab = id; B.sub = null; B.leaveAsk = 0; if (id !== 'pack') B.other = null; c.sound('bip', 0.25); } }, onClose: close });
    if (B.tab === 'pack') drawPack(g, ui, r);
    else if (B.tab === 'make') drawMake(g, ui, r);
    else if (B.tab === 'chart') drawChart(g, ui, r);
    else if (B.tab === 'log') drawLogPage(g, ui, r);
    else if (B.tab === 'board') drawBoardPage(g, ui, r);
    else if (B.tab === 'clue') drawClueViewPage(g, ui, r);
    else if (B.tab === 'table') drawTable(g, ui, r, c.explore().table, say);
    else if (B.tab === 'yard' && B.yard) drawYard(g, ui, r, B, { ...c, say, brush: (bi) => { close(); c.yard.brush(bi); }, brushNow: c.yard.now }, T());
    else drawPause(g, ui, r);
    // what was just said, at the foot of the sheet
    if (B.note && performance.now() < B.note.until) {
      const tt = T(); g.font = font(tt.body, { bold: true }); const w = Math.min(r.w, g.measureText(B.note.t).width + 32), y = r.y + r.h - 26;
      g.fillStyle = C.ink; rr(g, r.x + (r.w - w) / 2, y - 18, w, 36, 18); g.fill(); text(g, B.note.t, r.x + r.w / 2, y, { size: tt.body, bold: true, color: C.paper, align: 'center', max: w - 20 });
    } else B.note = null;
    return true;
  }
  /** What changes the drawing besides input: the bags, the tab, a note that expires, the chart's marks. */
  function sig() {
    const st = c.state(); if (!B.open || !st) return '';
    const live = B.tab === 'chart' ? `${Math.floor(performance.now() / 250)}|${chart.sig()}` : B.tab === 'pause' ? `${Math.floor(performance.now() / 1000)}|${c.pause.muted()}|${c.pause.sens()}|${c.pause.flyInvert?.()}` : '';
    const ex = c.explore?.(), more = B.tab === 'table' ? `${JSON.stringify(ex.table.view()?.t ?? null)}|${ex.table.T.hold ? 1 : 0}|${ex.table.T.sel}|${ex.table.T.sure ? 1 : 0}` : B.tab === 'log' || B.tab === 'board' || B.tab === 'clue' ? `${B.logPage}|${B.sure}|${B.clue}|${ex.follow}|${ex.handClue}|${Math.floor(performance.now() / 1500)}` : '';
    return `${more}|${B.tab}|${B.other}|${B.yard?.id ?? ''}|${JSON.stringify(st.slip?.design ?? null).length}|${st.rev}|${c.seat()}|${c.peerNear()}|${c.hand.get()}|${B.note ? 1 : 0}|${live}`;
  }
  return {
    open, close, back, draw, sig, say,
    get chart() { return chart; },
    get isOpen() { return B.open; }, get tab() { return B.tab; }, get other() { return B.other; }, get state() { return B; },
    wheel(dy) { return B.tab === 'chart' ? chart.wheel(dy) : false; },
    /** Arrows on the chart pan the sheet or turn the globe. */
    chartKey(dx, dy) { return B.tab === 'chart' ? chart.key(dx, dy) : false; },
  };
}
