// The diary and the harbour's board, drawn: a quest as a card (what it asks, how far along, where, what it pays) with the
// few things one does to it (take, follow, show on the chart, give up, receive), the treasure clues held, and the pieces of
// the story found with the gaps shown. Pure drawing: the game side (src/play/explore.js) does the doing.
//
//   drawLog(g, ui, r, x)     the diary's three pages: Tarefas, Pistas, História
//   drawBoard(g, ui, r, x)   the board of a port: the offers, each with "Pegar"
//   drawClueView(g, ui, r, x) one clue enlarged

import { C, font, rr, text, wrap, button, typeScale } from './paint.js';
import { bearing, metres } from './chart.js';
import { drawClue } from './clue.js';

const cap1 = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const PAGES = [['tasks', 'Tarefas'], ['clues', 'Pistas'], ['story', 'História']];

function rewardLine(q, nameOf) {
  const bits = [];
  if (q.reward?.coins) bits.push(`${q.reward.coins} moedas`);
  for (const [k, n] of Object.entries(q.reward?.items ?? {})) if (n > 0) bits.push(n > 1 ? `${n} ${nameOf(k)}` : nameOf(k));
  return bits.join(' · ') || 'sem recompensa';
}
function whereLine(q, x) {
  const to = q.to; if (!to || typeof to.x !== 'number') return '';
  const from = x.here ?? q.from_pos, b = bearing(from, to), word = b.d < 60 ? 'aqui perto' : `a ${metres(b.d)} para ${x.bearingWord(b.deg)}`;
  return to.approx ? `${word} · uma área de uns ${to.r} m` : word;
}

/** The height one card takes at width w, so a scroll knows its content. */
function cardH(g, T, w, q, mode) {
  g.font = font(T.small);
  const text1 = mode === 'log' ? (q.progress?.text ?? '') : q.text, lines = wrap(g, text1, w - 24, 3).length;
  return 16 + T.label + 6 + lines * (T.small + 4) + 8 + T.small + 8 + T.small + 10 + 44 + 12;
}

function card(g, ui, x0, y0, w, q, mode, X, id) {
  const T = X.T, nameOf = X.nameOf, ready = Boolean(q.progress?.ready), h = cardH(g, T, w, q, mode);
  g.fillStyle = ready ? 'rgba(47, 107, 58, 0.12)' : C.paper2; rr(g, x0, y0, w, h, 12); g.fill();
  g.strokeStyle = ready ? C.green : C.lineSoft; g.lineWidth = ready ? 2 : 1; rr(g, x0 + 0.5, y0 + 0.5, w - 1, h - 1, 12); g.stroke();
  let y = y0 + 14;
  text(g, cap1(X.kinds[q.kind] ?? q.kind), x0 + 12, y, { size: T.small - 1, bold: true, color: C.ink3, max: w - 24 }); y += T.small * 0.5 + 8;
  text(g, q.title, x0 + 12, y + T.label * 0.4, { size: T.label, bold: true, serif: true, max: w - 24 }); y += T.label + 6;
  g.font = font(T.small);
  const body = mode === 'log' ? (q.progress?.text ?? '') : q.text;
  for (const l of wrap(g, body, w - 24, 3)) { text(g, l, x0 + 12, y + T.small * 0.5, { size: T.small, color: ready ? C.green : C.ink2 }); y += T.small + 4; }
  y += 6;
  X.icons.draw(g, 'coin', x0 + 10, y - 2, T.small + 6);
  text(g, rewardLine(q, nameOf), x0 + 12 + T.small + 8, y + T.small * 0.5 + 1, { size: T.small, bold: true, color: C.ink, max: w - 40 }); y += T.small + 8;
  text(g, whereLine(q, X) || ' ', x0 + 12, y + T.small * 0.5, { size: T.small, color: C.ink2, max: w - 24 }); y += T.small + 10;
  // the buttons
  const bh = 44, gap = 8;
  const btns = mode === 'board'
    ? [{ id: `take:${id}`, label: 'Pegar a tarefa', kind: 'primary', act: () => X.take(q) }]
    : [
      ...(ready ? [{ id: `claim:${id}`, label: 'Receber', kind: 'primary', act: () => X.claim(q), disabled: !X.atPort(q), note: !X.atPort(q) }] : []),
      { id: `follow:${id}`, label: X.follow === q.id ? 'Seguindo' : 'Seguir', kind: 'plain', selected: X.follow === q.id, act: () => X.toggleFollow(q) },
      { id: `chart:${id}`, label: 'Na carta', kind: 'plain', act: () => X.showOnChart(q) },
      { id: `quit:${id}`, label: X.sure === q.id ? 'Desistir?' : 'Desistir', kind: 'plain', act: () => X.quit(q) },
    ];
  const bw = (w - 24 - gap * (btns.length - 1)) / btns.length;
  btns.forEach((b, i) => {
    const bx = x0 + 12 + i * (bw + gap), s = ui.hit(b.id, bx, y, bw, bh, { act: b.act, disabled: b.disabled, scroll: X.region });
    button(g, bx, y, bw, bh, b.label, b.kind, { ...s, selected: b.selected, disabled: b.disabled }, { size: T.small + (X.phone ? 0 : 1) });
  });
  return h;
}

function scrollList(g, ui, r, id, items, X) {
  const gap = 10; let content = 0;
  const heights = items.map((it) => { const h = it.h(g); content += h + gap; return h; });
  content -= gap;
  const off = ui.scroll(id, r.x, r.y, r.w, r.h, Math.max(0, content));
  X.region = id;
  g.save(); g.beginPath(); g.rect(r.x - 2, r.y - 2, r.w + 4, r.h + 4); g.clip();
  let y = r.y - off;
  items.forEach((it, i) => { if (y + heights[i] > r.y - 4 && y < r.y + r.h + 4) it.draw(g, y); y += heights[i] + gap; });
  g.restore();
  if (content > r.h) { const k = r.h / content, th = Math.max(30, r.h * k), ty = r.y + (off / (content - r.h)) * (r.h - th); g.fillStyle = C.lineSoft; rr(g, r.x + r.w + 2, ty, 4, th, 2); g.fill(); }
}

export function drawLog(g, ui, r, X) {
  const T = X.T, phone = ui.phone;
  const bw = Math.min(150, (r.w - 16) / 3), by = r.y;
  PAGES.forEach(([id, label], i) => { const bx = r.x + i * (bw + 8), s = ui.hit(`log:${id}`, bx, by, bw, 44, { act: () => X.setPage(id) }); button(g, bx, by, bw, 44, label, 'plain', { ...s, selected: X.page === id }, { size: T.label, bold: X.page === id }); });
  const area = { x: r.x, y: r.y + 54, w: r.w - 8, h: r.h - 54 };
  if (X.page === 'tasks') {
    if (!X.quests.length) { text(g, 'Nenhuma tarefa por enquanto.', r.x + r.w / 2, area.y + 40, { size: T.body, bold: true, color: C.ink2, align: 'center' }); text(g, 'O quadro de avisos de cada porto oferece algumas.', r.x + r.w / 2, area.y + 70, { size: T.small, color: C.ink3, align: 'center', max: r.w - 20 }); return; }
    scrollList(g, ui, area, 'logq', X.quests.map((q) => ({ h: (gg) => cardH(gg, T, area.w, q, 'log'), draw: (gg, y) => card(gg, ui, area.x, y, area.w, q, 'log', X, q.id) })), X);
  } else if (X.page === 'clues') {
    if (!X.clues.length) { text(g, 'Nenhuma pista ainda.', r.x + r.w / 2, area.y + 40, { size: T.body, bold: true, color: C.ink2, align: 'center' }); text(g, 'Mapas e garrafas aparecem nos baús e nas tarefas.', r.x + r.w / 2, area.y + 70, { size: T.small, color: C.ink3, align: 'center', max: r.w - 20 }); return; }
    const ph = phone ? 150 : 130;
    scrollList(g, ui, area, 'logc', X.clues.map((cl) => ({
      h: () => ph + 12,
      draw: (gg, y) => {
        g.fillStyle = C.paper2; rr(g, area.x, y, area.w, ph + 12, 12); g.fill();
        drawClue(g, area.x + 8, y + 6, phone ? area.w * 0.46 : 220, ph, cl, { small: true, pic: X.picture?.(cl) });
        const tx = area.x + 16 + (phone ? area.w * 0.46 : 220), tw = area.w - (tx - area.x) - 12;
        text(g, cl.done ? 'Tesouro achado' : cl.kind === 'bottle' ? 'Mapa da garrafa' : 'Mapa', tx, y + 22, { size: T.label, bold: true, serif: true, max: tw });
        g.font = font(T.small); wrap(g, cl.done ? 'Já foi desenterrado.' : cl.how === 'named' ? `Rumo ${X.bearingWord(cl.bearing)}, ${cl.paces} passos.` : 'Um trecho da costa e uma cruz.', tw, 2).forEach((l, i) => text(g, l, tx, y + 46 + i * (T.small + 3), { size: T.small, color: C.ink2 }));
        const s1 = ui.hit(`clue:${cl.id}`, tx, y + ph - 40, tw, 44, { act: () => X.openClue(cl), scroll: X.region });
        button(g, tx, y + ph - 40, tw, 44, 'Ver de perto', 'primary', s1, { size: T.small + 1 });
      },
    })), X);
  } else {
    const found = new Set(X.story.found.map((p) => p.n));
    scrollList(g, ui, area, 'logs', X.story.all.map((p) => {
      const has = found.has(p.n);
      const lines = (gg) => { gg.font = font(T.small, { serif: true }); return has ? wrap(gg, p.text, area.w - 28, 14) : []; };
      return {
        h: (gg) => (has ? 16 + T.label + 8 + lines(gg).length * (T.small + 5) + 10 : 52),
        draw: (gg, y) => {
          const L = lines(gg), h = has ? 16 + T.label + 8 + L.length * (T.small + 5) + 10 : 52;
          gg.fillStyle = has ? '#efe3c0' : 'rgba(0,0,0,0.05)'; rr(gg, area.x, y, area.w, h, 12); gg.fill();
          if (!has) { gg.setLineDash([6, 5]); gg.strokeStyle = C.line; gg.lineWidth = 1.5; rr(gg, area.x + 1, y + 1, area.w - 2, h - 2, 12); gg.stroke(); gg.setLineDash([]); text(gg, `Página ${p.n} · ainda não achada`, area.x + 14, y + 26, { size: T.small, color: C.ink3 }); return; }
          text(gg, `${p.n}. ${p.title}`, area.x + 14, y + 20, { size: T.label, bold: true, serif: true, max: area.w - 28 });
          L.forEach((l, i) => text(gg, l, area.x + 14, y + 20 + T.label * 0.8 + 10 + i * (T.small + 5), { size: T.small, serif: true, color: C.ink }));
        },
      };
    }), X);
  }
}

export function drawBoard(g, ui, r, X) {
  const T = X.T;
  text(g, X.portName, r.x + 4, r.y + 26, { size: T.title, bold: true, serif: true, max: r.w - 8 });
  text(g, 'O que se pede neste porto, além das cargas.', r.x + 4, r.y + 26 + T.title * 0.8 + 6, { size: T.small, color: C.ink3, max: r.w - 8 });
  const area = { x: r.x, y: r.y + T.title + 46, w: r.w - 8, h: r.h - T.title - 46 };
  if (!X.offers.length) { text(g, 'Nada no quadro agora.', r.x + r.w / 2, area.y + 40, { size: T.body, bold: true, color: C.ink2, align: 'center' }); text(g, 'O quadro muda com o tempo; volte mais tarde.', r.x + r.w / 2, area.y + 70, { size: T.small, color: C.ink3, align: 'center', max: r.w - 20 }); return; }
  scrollList(g, ui, area, 'boardq', X.offers.map((q) => ({ h: (gg) => cardH(gg, T, area.w, q, 'board'), draw: (gg, y) => card(gg, ui, area.x, y, area.w, q, 'board', X, q.id) })), X);
}

export function drawClueView(g, ui, r, X) {
  const T = X.T, cl = X.clue;
  if (!cl) { text(g, 'Essa pista não está mais com vocês.', r.x + r.w / 2, r.y + 50, { size: T.body, color: C.ink3, align: 'center' }); return; }
  const bh = 44, h = r.h - bh - 12, w = Math.min(r.w, 560), x = r.x + (r.w - w) / 2;
  drawClue(g, x, r.y, w, h, cl, { size: T.body, pic: X.picture?.(cl) });
  const held = X.hand === cl.id, bw = Math.min(w / 2 - 4, 220);
  const s1 = ui.hit('clue:hand', x, r.y + h + 8, bw, bh, { act: () => X.toggleHand(cl) });
  button(g, x, r.y + h + 8, bw, bh, held ? 'Guardar' : 'Segurar na mão', held ? 'plain' : 'primary', s1, { size: T.label });
  const s2 = ui.hit('clue:back', x + w - bw, r.y + h + 8, bw, bh, { act: () => X.back() });
  button(g, x + w - bw, r.y + h + 8, bw, bh, 'Voltar', 'plain', s2, { size: T.label });
}
