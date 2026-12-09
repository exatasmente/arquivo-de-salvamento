// The yard's book: the ready ships (PLANS, read as they are: no id is written here) drawn as plans, a side view and a
// deck plan from their cells, with what each gives and what it costs against what stands on the slip; the pieces one
// puts on the ship by hand (the brushes); and mounting a ship from the predefined pieces (compose), its parameters
// as steppers, its drawing live as they change, its cost the same way. "Pôr na carreira" sends `{ k: 'ship', plan }`
// or `{ k: 'ship', compose }`.
//
//   drawYard(g, ui, r, B, c) — r: the book's room, B: the book's state, c: { state, inv, send, sound, say, icons, brush(bi), brushNow() }

import { C, font, rr, text, wrap, button } from './paint.js';
import { PLANS, PIECE_BY_KIND, piecesOf, compose } from '../world/plans.js';
import { shipOf, costBetween, costOf, PARTS } from '../world/ship.js';
import { ITEMS, payment } from '../world/craft.js';
import { BRUSHES, YARD_WORDS } from './yard.js';

const KNOT = 1.944;
const num1 = (v) => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',');
const nameOf = (k) => ITEMS[k]?.name ?? k;
const cellOf = (k) => k.split(',').map(Number);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The plan of a design: a side view above, the deck seen from above below it, in one box. */
export function blueprint(g, design, x, y, w, h) {
  const cells = design?.cells ?? {}, keys = Object.keys(cells);
  g.fillStyle = '#e9e0c8'; rr(g, x, y, w, h, 8); g.fill();
  g.strokeStyle = 'rgba(31,41,84,0.12)'; g.lineWidth = 1;
  for (let gx = x + 12; gx < x + w; gx += 12) { g.beginPath(); g.moveTo(gx, y + 2); g.lineTo(gx, y + h - 2); g.stroke(); }
  for (let gy = y + 12; gy < y + h; gy += 12) { g.beginPath(); g.moveTo(x + 2, gy); g.lineTo(x + w - 2, gy); g.stroke(); }
  if (!keys.length) return;
  let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity, l1 = 0;
  for (const k of keys) { const [i, l, j] = cellOf(k); i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); l1 = Math.max(l1, l); }
  const parts = design.parts ?? [], masts = parts.filter((p) => p.kind === 'mast').length;
  const nI = i1 - i0 + 1, nL = l1 + 1 + (masts ? 2.2 : 0), nJ = j1 - j0 + 1, pad = 10;
  const sideH = (h - pad * 3) * (nL / (nL + nJ)), planH = h - pad * 3 - sideH;
  const s = Math.min((w - pad * 2) / nI, sideH / nL, planH / nJ), bw = nI * s, x0 = x + (w - bw) / 2;
  const sideBase = y + pad + sideH, planY = sideBase + pad + (planH - nJ * s) / 2;
  const fillOf = (kind) => (kind === 'h' ? '#b9a27a' : '#f4ecd9');
  // side view: every (i, l) that has a cell; the bow to the right
  const side = new Map();
  for (const k of keys) { const [i, l] = cellOf(k), key = `${i},${l}`; if (!side.has(key) || cells[k] === 'h') side.set(key, cells[k]); }
  for (const [key, kind] of side) { const [i, l] = key.split(',').map(Number), cx = x0 + (i - i0) * s, cy = sideBase - (l + 1) * s; g.fillStyle = fillOf(kind); g.fillRect(cx, cy, s, s); g.strokeStyle = C.ink; g.lineWidth = 1.2; g.strokeRect(cx + 0.5, cy + 0.5, s - 1, s - 1); }
  // the waterline
  g.strokeStyle = '#3a7ab0'; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x0 - 6, sideBase - s * 0.55); g.lineTo(x0 + bw + 6, sideBase - s * 0.55); g.stroke(); g.setLineDash([]);
  const topOf = (i, j) => { let t = -1; for (const k of keys) { const [ci, cl, cj] = cellOf(k); if (ci === i && (j == null || cj === j) && cl > t) t = cl; } return t; };
  for (const p of parts) {
    const [i, l] = p.at, cx = x0 + (i - i0 + 0.5) * s, top = sideBase - (topOf(i) + 1) * s;
    g.strokeStyle = C.ink; g.fillStyle = C.ink; g.lineWidth = 1.6;
    if (p.kind === 'mast') { const mh = s * 2.1; g.beginPath(); g.moveTo(cx, top); g.lineTo(cx, top - mh); g.stroke(); g.fillStyle = 'rgba(244,236,217,0.95)'; g.beginPath(); g.moveTo(cx + 1, top - mh + 2); g.lineTo(cx + mh * 0.55, top - 3); g.lineTo(cx + 1, top - 3); g.closePath(); g.fill(); g.stroke(); }
    else if (p.kind === 'engine') { const cy = sideBase - (l + 0.5) * s; g.fillStyle = C.accent; g.beginPath(); g.arc(cx, cy, s * 0.28, 0, 7); g.fill(); }
    else if (p.kind === 'helm') { g.beginPath(); g.arc(cx, top - s * 0.3, s * 0.26, 0, 7); g.stroke(); }
    else if (p.kind === 'bridge') { const cy = sideBase - (l + 1) * s; g.fillStyle = '#7fb0d0'; g.fillRect(cx - s * 0.36, cy + s * 0.22, s * 0.72, s * 0.3); g.strokeRect(cx - s * 0.36, cy + s * 0.22, s * 0.72, s * 0.3); }
    else if (p.kind === 'davit') { g.beginPath(); g.moveTo(cx, top); g.lineTo(cx, top - s * 0.6); g.lineTo(cx - s * 0.3, top - s * 0.6); g.stroke(); }
    else if (p.kind === 'cannon') { g.fillStyle = C.ink; g.fillRect(cx - s * 0.3, top - s * 0.28, s * 0.6, s * 0.2); g.beginPath(); g.arc(cx - s * 0.2, top - s * 0.08, s * 0.1, 0, 7); g.fill(); }
    else if (p.kind === 'harpoonGun') { g.beginPath(); g.moveTo(cx - s * 0.3, top - s * 0.1); g.lineTo(cx + s * 0.35, top - s * 0.4); g.stroke(); g.beginPath(); g.moveTo(cx, top); g.lineTo(cx, top - s * 0.2); g.stroke(); }
  }
  // the deck plan: the top cell of every column
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    let t = -1, kind = null; for (const k of keys) { const [ci, cl, cj] = cellOf(k); if (ci === i && cj === j && cl > t) { t = cl; kind = cells[k]; } }
    if (!kind) continue;
    const cx = x0 + (i - i0) * s, cy = planY + (j - j0) * s; g.fillStyle = fillOf(kind); g.fillRect(cx, cy, s, s); g.strokeStyle = C.ink; g.lineWidth = 1; g.strokeRect(cx + 0.5, cy + 0.5, s - 1, s - 1);
  }
  for (const p of parts) { if (p.kind !== 'mast' && p.kind !== 'helm' && p.kind !== 'bridge') continue; const [i, , j] = p.at, cx = x0 + (i - i0 + 0.5) * s, cy = planY + (j - j0 + 0.5) * s; g.fillStyle = p.kind === 'mast' ? C.ink : p.kind === 'bridge' ? '#3a7ab0' : C.accent; g.beginPath(); g.arc(cx, cy, s * 0.2, 0, 7); g.fill(); }
}

/** A design's pieces as one line a person reads: "casco · 2 conveses · cabine · ponte de comando · 2 mastros e velas". */
export function piecesLine(design) {
  return piecesOf(design).map((q) => {
    const P = PIECE_BY_KIND[q.kind] ?? q;
    if (q.n <= 1) return q.name;
    return `${q.n} ${P.many ?? q.name}`;
  }).join(' · ');
}

/** The numbers a plan gives, as [label, value]. */
function numbers(d) {
  const S = shipOf(d);
  return [['tamanho', `${num1(S.length)} m`], ['calado', `${num1(S.draft)} m`], ['porão', String(S.hold)], ['mastros', String(S.masts)], ['motores', String(S.engines)], ['velocidade', `${num1(S.make.top * KNOT)} nós`]];
}

export function drawYard(g, ui, r, B, c, T) {
  const t = T, phone = ui.phone, upright = r.upright, st = c.state(), slip = st.slip, inv = c.inv(), free = st.free;
  // the chips: the plans, the pieces, the mounting
  const sets = [{ id: 'plans', label: 'Planos' }, { id: 'parts', label: 'Peças' }, { id: 'build', label: 'Montar' }];
  B.yardSet ??= 'plans';
  let cx = r.x; const chy = r.y + 4;
  for (const s of sets) { g.font = font(t.body, { bold: true }); const w = Math.max(104, g.measureText(s.label).width + 36), ss = ui.hit(`yset:${s.id}`, cx, chy, w, 44, { act: () => { B.yardSet = s.id; } }); button(g, cx, chy, w, 44, s.label, 'plain', { ...ss, selected: B.yardSet === s.id }, { size: t.body }); cx += w + 8; }
  const top = chy + 56;
  if (B.yardSet === 'parts') return drawParts(g, ui, r, top, c, t);
  if (B.yardSet === 'build') return drawBuild(g, ui, r, top, B, c, t);

  // the list of plans (rows: the picture of the ship, its name, its length and speed)
  if (!B.planSel || !PLANS.some((p) => p.id === B.planSel)) B.planSel = PLANS[0]?.id ?? null;
  const detW = upright ? r.w : Math.min(460, r.w * 0.52), detH = upright ? Math.min(400, r.h - (top - r.y) - 120) : r.h - (top - r.y);
  const lr = upright ? { x: r.x, y: top, w: r.w - 8, h: r.y + r.h - top - detH - 10 } : { x: r.x, y: top, w: r.w - detW - 24, h: r.y + r.h - top };
  const rowH = phone ? 64 : 60, content = PLANS.length * (rowH + 6), off = ui.scroll('plans', lr.x, lr.y, lr.w, lr.h, content);
  g.save(); g.beginPath(); g.rect(lr.x - 4, lr.y - 4, lr.w + 8, lr.h + 8); g.clip();
  PLANS.forEach((p, i) => {
    const y = lr.y + i * (rowH + 6) - off, s = ui.hit(`plan:${p.id}`, lr.x, y, lr.w, rowH, { scroll: 'plans', act: () => { B.planSel = p.id; c.sound('bip', 0.2); } });
    if (y + rowH < lr.y - 4 || y > lr.y + lr.h + 4) return;
    const sel = B.planSel === p.id, on = slip && same(slip.design, p.design), S = shipOf(p.design);
    g.fillStyle = s.pressed ? C.paper3 : sel ? C.paper : s.hover ? '#e3d5b4' : C.paper2; rr(g, lr.x, y, lr.w, rowH, 10); g.fill();
    g.strokeStyle = sel ? C.ink : C.lineSoft; g.lineWidth = sel ? 2.5 : 1; rr(g, lr.x + 1, y + 1, lr.w - 2, rowH - 2, 10); g.stroke();
    if (s.focus) { g.strokeStyle = C.ink; g.setLineDash([5, 4]); g.lineWidth = 2; rr(g, lr.x - 3, y - 3, lr.w + 6, rowH + 6, 12); g.stroke(); g.setLineDash([]); }
    text(g, p.name, lr.x + 14, y + rowH * 0.34, { size: t.label, bold: true, max: lr.w - (on ? 130 : 28) });
    text(g, `${num1(S.length)} m · ${num1(S.make.top * KNOT)} nós · porão ${S.hold}`, lr.x + 14, y + rowH * 0.7, { size: t.small, color: C.ink2, max: lr.w - (on ? 130 : 28) });
    if (on) text(g, 'na carreira', lr.x + lr.w - 12, y + rowH / 2, { size: t.small, bold: true, color: C.green, align: 'right' });
  });
  g.restore();
  if (!ui.focus || !String(ui.focus).startsWith('plan:')) ui.want(`plan:${B.planSel}`);
  const plan = PLANS.find((p) => p.id === B.planSel); if (!plan) return;

  // the plan: the drawing, the name, the numbers, the cost, the one action
  const dx = upright ? r.x : r.x + r.w - detW, dy = upright ? r.y + r.h - detH : top, dw = detW, dh = detH, pad = 14;
  g.fillStyle = C.paper2; rr(g, dx, dy, dw, dh, 12); g.fill();
  text(g, plan.name, dx + pad, dy + pad + 12, { size: t.title, bold: true, serif: true, max: dw - pad * 2 });
  // the ship as the pieces it is made of (the person's hull, deck, cabin, bridge, masts and sails, the guns)
  text(g, piecesLine(plan.design), dx + pad, dy + pad + 30, { size: t.small, color: C.ink2, max: dw - pad * 2 });
  const bpH = upright ? Math.max(90, Math.min(130, dh * 0.3)) : Math.min(210, dh * 0.38);
  blueprint(g, plan.design, dx + pad, dy + pad + 46, dw - pad * 2, bpH);
  let y = dy + pad + 46 + bpH + 10;
  if (!upright && plan.about) { g.font = font(t.small); const lines = wrap(g, plan.about, dw - pad * 2, 2); lines.forEach((l, i) => text(g, l, dx + pad, y + 8 + i * (t.small + 5), { size: t.small, color: C.ink2 })); y += lines.length * (t.small + 5) + 8; }
  // the numbers, three to a row
  const nums = numbers(plan.design), cw = (dw - pad * 2) / 3, nh = upright ? 40 : 44;
  nums.forEach(([l, v], i) => { const nx = dx + pad + (i % 3) * cw, ny = y + Math.floor(i / 3) * nh; text(g, v, nx, ny + 12, { size: t.label, bold: true, max: cw - 6 }); text(g, l, nx, ny + 30, { size: t.small, color: C.ink2, max: cw - 6 }); });
  y += 2 * nh + 4;
  // the cost against what stands on the slip, each as have / need
  const ah = 50, ay = dy + dh - ah - pad;
  const on = slip && same(slip.design, plan.design);
  const cost = slip ? costBetween(slip.design, plan.design) : costOf(plan.design), short = free ? {} : payment(inv, cost).short;
  const items = Object.entries(cost);
  if (free) text(g, 'livre', dx + pad, y + 10, { size: t.body, bold: true, color: C.green });
  else if (!items.length) text(g, on ? 'na carreira' : 'nada a pagar', dx + pad, y + 10, { size: t.body, bold: true, color: C.green });
  else {
    const perRow = 3, iw = (dw - pad * 2) / perRow, ih = 30;
    const room = Math.max(1, Math.floor((ay - 8 - y) / ih)) * perRow;
    // what is missing first, so nothing short is ever out of sight
    items.sort((a, b) => (short[b[0]] ? 1 : 0) - (short[a[0]] ? 1 : 0));
    items.slice(0, room).forEach(([k, n], i) => {
      const ix = dx + pad + (i % perRow) * iw, iy = y + Math.floor(i / perRow) * ih, miss = short[k] ?? 0;
      c.icons.draw(g, k, ix, iy, 24, { label: nameOf(k) });
      text(g, `${inv[k] ?? 0}/${n}`, ix + 30, iy + 12, { size: t.small, bold: true, color: miss ? C.red : C.green, max: iw - 34 });
    });
  }
  const can = Boolean(slip) && !on && (free || !Object.keys(short).length);
  const label = !slip ? 'Carreira vazia' : on ? 'Na carreira' : 'Pôr na carreira';
  const s = ui.hit('plan:put', dx + pad, ay, dw - pad * 2, ah, { disabled: !can, act: () => {
    const res = c.send({ k: 'ship', plan: plan.id });
    if (res.ok) { c.sound('bloco'); c.say(`${plan.name} na carreira.`); } else c.say(res.error === 'need' ? 'Falta material.' : YARD_WORDS[res.error] ?? 'Não deu.');
  } });
  button(g, dx + pad, ay, dw - pad * 2, ah, label, 'primary', s, { size: t.label });
}

/**
 * Mounting a ship from the predefined pieces (compose): the parameters as rows with steppers and switches, the
 * drawing and the numbers of the ship they compose — live, as each press changes them — and what it costs against
 * what stands on the slip. "Pôr na carreira" sends `{ k: 'ship', compose }`; the rules compose it there.
 */
const BUILD_ROWS = [
  { key: 'length', label: 'Comprimento', min: 4, max: 20, unit: ' células' },
  { key: 'beam', label: 'Boca', min: 1, max: 4, unit: ' células' },
  { key: 'decks', label: 'Conveses', min: 1, max: 3 },
  { key: 'cabin', label: 'Cabine', min: 0, max: (b) => Math.max(0, b.length - 3), unit: ' células' },
  { key: 'masts', label: 'Mastros', min: 0, max: 4 },
  { key: 'guns', label: 'Canhões', min: 0, max: 6 },
  { key: 'engines', label: 'Motores', min: 1, max: 4 },
];
const BUILD_TOGGLES = [
  { key: 'bridge', label: 'Ponte de comando' },
  { key: 'davit', label: 'Turco do bote' },
];
const BUILD_DEFAULT = { length: 8, beam: 2, decks: 1, cabin: 0, bridge: false, masts: 1, guns: 0, engines: 1, davit: false };
function drawBuild(g, ui, r, top, B, c, t) {
  const phone = ui.phone, upright = r.upright, st = c.state(), slip = st.slip, inv = c.inv(), free = st.free;
  // the choice, kept on the book's state so it survives closing the book; clamped to what compose() takes
  if (!B.build) B.build = { ...BUILD_DEFAULT };
  for (const row of BUILD_ROWS) { const max = typeof row.max === 'function' ? row.max(B.build) : row.max; B.build[row.key] = Math.max(row.min, Math.min(max, Number.isInteger(B.build[row.key]) ? B.build[row.key] : BUILD_DEFAULT[row.key])); }
  for (const tog of BUILD_TOGGLES) B.build[tog.key] = Boolean(B.build[tog.key]);
  const b = B.build;
  const set = (key, v) => { b[key] = v; if (key === 'length') b.cabin = Math.min(b.cabin, Math.max(0, b.length - 3)); c.sound('bip', 0.15); };
  const design = compose(b);

  // the parameters, as rows: a stepper for each number, a switch for each yes-or-no
  const detW = upright ? r.w : Math.min(460, r.w * 0.52), detH = upright ? Math.min(400, r.h - (top - r.y) - 120) : r.h - (top - r.y);
  const lr = upright ? { x: r.x, y: top, w: r.w - 8, h: r.y + r.h - top - detH - 10 } : { x: r.x, y: top, w: r.w - detW - 24, h: r.y + r.h - top };
  const rowH = phone ? 56 : 52, rows = BUILD_ROWS.length + BUILD_TOGGLES.length, content = rows * (rowH + 6), off = ui.scroll('build', lr.x, lr.y, lr.w, lr.h, content);
  g.save(); g.beginPath(); g.rect(lr.x - 4, lr.y - 4, lr.w + 8, lr.h + 8); g.clip();
  const all = [...BUILD_ROWS.map((row) => ({ ...row, toggle: false })), ...BUILD_TOGGLES.map((tog) => ({ ...tog, toggle: true }))];
  all.forEach((row, i) => {
    const y = lr.y + i * (rowH + 6) - off;
    if (y + rowH < lr.y - 4 || y > lr.y + lr.h + 4) return;
    const bw = 40, plusX = lr.x + lr.w - bw - 4, minusX = plusX - bw - 4;
    if (row.toggle) {
      const s = ui.hit(`build:${row.key}`, lr.x, y, lr.w, rowH, { scroll: 'build', act: () => { set(row.key, !b[row.key]); } });
      g.fillStyle = s.pressed ? C.paper3 : b[row.key] ? C.paper : s.hover ? '#e3d5b4' : C.paper2; rr(g, lr.x, y, lr.w, rowH, 10); g.fill();
      g.strokeStyle = b[row.key] ? C.ink : C.lineSoft; g.lineWidth = b[row.key] ? 2.5 : 1; rr(g, lr.x + 1, y + 1, lr.w - 2, rowH - 2, 10); g.stroke();
      if (s.focus) { g.strokeStyle = C.ink; g.setLineDash([5, 4]); g.lineWidth = 2; rr(g, lr.x - 3, y - 3, lr.w + 6, rowH + 6, 12); g.stroke(); g.setLineDash([]); }
      text(g, row.label, lr.x + 14, y + rowH * 0.34, { size: t.label, bold: true, max: lr.w - 90 });
      text(g, b[row.key] ? 'sim' : 'não', lr.x + lr.w - 14, y + rowH / 2, { size: t.label, bold: true, color: b[row.key] ? C.green : C.ink2, align: 'right' });
    } else {
      const max = typeof row.max === 'function' ? row.max(b) : row.max;
      g.fillStyle = C.paper2; rr(g, lr.x, y, lr.w, rowH, 10); g.fill();
      g.strokeStyle = C.lineSoft; g.lineWidth = 1; rr(g, lr.x + 1, y + 1, lr.w - 2, rowH - 2, 10); g.stroke();
      text(g, row.label, lr.x + 14, y + rowH * 0.34, { size: t.label, bold: true, max: minusX - lr.x - 100 });
      text(g, `${b[row.key]}${row.unit ?? ''}`, minusX - 10, y + rowH / 2, { size: t.label, bold: true, align: 'right' });
      for (const [k, lab, d] of [[0, '−', -1], [1, '+', 1]]) {
        const bx = k ? plusX : minusX, dis = (d < 0 && b[row.key] <= row.min) || (d > 0 && b[row.key] >= max);
        const s = ui.hit(`build:${row.key}:${k ? 'plus' : 'minus'}`, bx, y + 6, bw, rowH - 12, { scroll: 'build', disabled: dis, act: () => set(row.key, Math.max(row.min, Math.min(max, b[row.key] + d))) });
        button(g, bx, y + 6, bw, rowH - 12, lab, 'plain', s, { size: 20, bold: true });
      }
    }
  });
  g.restore();
  if (!ui.focus || !String(ui.focus).startsWith('build:')) ui.want('build:length:minus');

  // the ship the parameters compose: the drawing, the numbers, the cost, the one action — as a plan's detail
  const dx = upright ? r.x : r.x + r.w - detW, dy = upright ? r.y + r.h - detH : top, dw = detW, dh = detH, pad = 14;
  g.fillStyle = C.paper2; rr(g, dx, dy, dw, dh, 12); g.fill();
  text(g, 'Navio montado', dx + pad, dy + pad + 12, { size: t.title, bold: true, serif: true, max: dw - pad * 2 });
  text(g, piecesLine(design), dx + pad, dy + pad + 30, { size: t.small, color: C.ink2, max: dw - pad * 2 });
  const bpH = upright ? Math.max(90, Math.min(130, dh * 0.3)) : Math.min(210, dh * 0.38);
  blueprint(g, design, dx + pad, dy + pad + 46, dw - pad * 2, bpH);
  let y = dy + pad + 46 + bpH + 10;
  if (!upright) { g.font = font(t.small); const lines = wrap(g, 'Montado das partes que você escolheu: casco, conveses, cabine, ponte, mastros e canhões.', dw - pad * 2, 2); lines.forEach((l, i) => text(g, l, dx + pad, y + 8 + i * (t.small + 5), { size: t.small, color: C.ink2 })); y += lines.length * (t.small + 5) + 8; }
  const nums = numbers(design), cw = (dw - pad * 2) / 3, nh = upright ? 40 : 44;
  nums.forEach(([l, v], i) => { const nx = dx + pad + (i % 3) * cw, ny = y + Math.floor(i / 3) * nh; text(g, v, nx, ny + 12, { size: t.label, bold: true, max: cw - 6 }); text(g, l, nx, ny + 30, { size: t.small, color: C.ink2, max: cw - 6 }); });
  y += 2 * nh + 4;
  const ah = 50, ay = dy + dh - ah - pad;
  const on = slip && same(slip.design, design);
  const cost = slip ? costBetween(slip.design, design) : costOf(design), short = free ? {} : payment(inv, cost).short;
  const items = Object.entries(cost);
  if (free) text(g, 'livre', dx + pad, y + 10, { size: t.body, bold: true, color: C.green });
  else if (!items.length) text(g, on ? 'na carreira' : 'nada a pagar', dx + pad, y + 10, { size: t.body, bold: true, color: C.green });
  else {
    const perRow = 3, iw = (dw - pad * 2) / perRow, ih = 30;
    const room = Math.max(1, Math.floor((ay - 8 - y) / ih)) * perRow;
    items.sort((a, b) => (short[b[0]] ? 1 : 0) - (short[a[0]] ? 1 : 0));
    items.slice(0, room).forEach(([k, n], i) => {
      const ix = dx + pad + (i % perRow) * iw, iy = y + Math.floor(i / perRow) * ih, miss = short[k] ?? 0;
      c.icons.draw(g, k, ix, iy, 24, { label: nameOf(k) });
      text(g, `${inv[k] ?? 0}/${n}`, ix + 30, iy + 12, { size: t.small, bold: true, color: miss ? C.red : C.green, max: iw - 34 });
    });
  }
  const can = Boolean(slip) && !on && (free || !Object.keys(short).length);
  const label = !slip ? 'Carreira vazia' : on ? 'Na carreira' : 'Pôr na carreira';
  const s = ui.hit('build:put', dx + pad, ay, dw - pad * 2, ah, { disabled: !can, act: () => {
    const res = c.send({ k: 'ship', compose: { ...b } });
    if (res.ok) { c.sound('bloco'); c.say('Navio montado na carreira.'); } else c.say(res.error === 'need' ? 'Falta material.' : YARD_WORDS[res.error] ?? 'Não deu.');
  } });
  button(g, dx + pad, ay, dw - pad * 2, ah, label, 'primary', s, { size: t.label });
}

/** The pieces: a row each, its picture, its name and cost; a press puts it in the hand on the slip. */
function drawParts(g, ui, r, top, c, t) {
  const inv = c.inv(), free = c.state().free, slip = c.state().slip, now = c.brushNow?.();
  const rowH = ui.phone ? 68 : 64, lr = { x: r.x, y: top, w: r.w - 8, h: r.y + r.h - top };
  const content = BRUSHES.length * (rowH + 6), off = ui.scroll('parts', lr.x, lr.y, lr.w, lr.h, content);
  g.save(); g.beginPath(); g.rect(lr.x - 4, lr.y - 4, lr.w + 8, lr.h + 8); g.clip();
  BRUSHES.forEach((b, i) => {
    const y = lr.y + i * (rowH + 6) - off, s = ui.hit(`part:${b.id}`, lr.x, y, lr.w, rowH, { scroll: 'parts', disabled: !slip, act: () => c.brush(i) });
    if (y + rowH < lr.y - 4 || y > lr.y + lr.h + 4) return;
    const short = free ? {} : payment(inv, b.cost).short, ok = !Object.keys(short).length, held = now === b.id;
    g.fillStyle = s.pressed ? C.paper3 : held ? C.paper : s.hover ? '#e3d5b4' : C.paper2; rr(g, lr.x, y, lr.w, rowH, 10); g.fill();
    g.strokeStyle = held ? C.ink : C.lineSoft; g.lineWidth = held ? 2.5 : 1; rr(g, lr.x + 1, y + 1, lr.w - 2, rowH - 2, 10); g.stroke();
    if (s.focus) { g.strokeStyle = C.ink; g.setLineDash([5, 4]); g.lineWidth = 2; rr(g, lr.x - 3, y - 3, lr.w + 6, rowH + 6, 12); g.stroke(); g.setLineDash([]); }
    c.icons.draw(g, b.part ?? b.cell, lr.x + 8, y + 6, rowH - 12, { label: b.name, faded: !slip });
    const tx = lr.x + rowH + 6;
    text(g, b.name[0].toUpperCase() + b.name.slice(1), tx, y + rowH * 0.34, { size: t.label, bold: true, max: lr.w - rowH - 76 });
    text(g, (free ? 'livre' : Object.entries(b.cost).map(([k, n]) => `${n} ${nameOf(k)}`).join(' · ')) + (b.part && PARTS[b.part]?.many > 1 ? ` · até ${PARTS[b.part].many}` : ''), tx, y + rowH * 0.7, { size: t.small, color: ok ? C.ink2 : C.red, max: lr.w - rowH - 76 });
    text(g, held ? 'na mão' : 'pegar', lr.x + lr.w - 12, y + rowH / 2, { size: t.small, bold: true, color: held ? C.green : C.ink2, align: 'right' });
  });
  g.restore();
  if (!ui.focus || !String(ui.focus).startsWith('part:')) ui.want(`part:${BRUSHES[0].id}`);
}
