// The tavern's table, drawn: the board of the mill game (three squares, 24 points, 44 px and more to press), the pieces
// of the two sides, whose turn it is said big, a mill and a win marked. Nothing but the board and what is legal is drawn;
// the rules (src/world/tavern.js) decide, the game side (src/play/explore-table.js) sends.
//
//   drawTable(g, ui, r, tb, say)   r: the book's inner rect, tb: the table module of the game side

import { C, font, rr, text, button, typeScale, fit } from './paint.js';
import { POINTS, ADJ, pointXY, LINES, millAt } from '../world/explore.js';

const TAU = Math.PI * 2;
const SIDE = [{ fill: '#243064', edge: '#0f1634', hi: '#6b7bc4', name: 'escuras' }, { fill: '#f1d58a', edge: '#9a7424', hi: '#fff3c9', name: 'claras' }];

/** The board in a square: { x, y, s } → the pixel of each point. */
function layout(x, y, s) {
  const m = Math.max(24, s * 0.08), half = s / 2 - m, k = half / 3;
  return (i) => { const p = pointXY(i); return [x + s / 2 + p.x * k, y + s / 2 + p.y * k]; };
}

function boardBack(g, x, y, s, at) {
  g.fillStyle = '#d9b983'; rr(g, x, y, s, s, 18); g.fill();
  g.strokeStyle = '#7a5530'; g.lineWidth = 3; rr(g, x + 1.5, y + 1.5, s - 3, s - 3, 18); g.stroke();
  // the wood's grain, a few faint lines
  g.strokeStyle = 'rgba(122, 85, 48, 0.12)'; g.lineWidth = 1;
  for (let i = 1; i < 9; i++) { g.beginPath(); g.moveTo(x + 8, y + (s * i) / 9); g.bezierCurveTo(x + s * 0.3, y + (s * i) / 9 + 6, x + s * 0.6, y + (s * i) / 9 - 6, x + s - 8, y + (s * i) / 9 + 2); g.stroke(); }
  g.strokeStyle = '#5b3d20'; g.lineWidth = 3.2; g.lineCap = 'round';
  const done = new Set();
  for (let i = 0; i < POINTS; i++) for (const j of ADJ[i]) { const k = i < j ? `${i}.${j}` : `${j}.${i}`; if (done.has(k)) continue; done.add(k); const [ax, ay] = at(i), [bx, by] = at(j); g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); }
}

function piece(g, x, y, r, side, o = {}) {
  const S = SIDE[side];
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(x + 1.5, y + r * 0.28 + 2, r, r * 0.86, 0, 0, TAU); g.fill();
  g.fillStyle = S.fill; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.strokeStyle = S.edge; g.lineWidth = 2.5; g.stroke();
  g.strokeStyle = S.hi; g.lineWidth = 2; g.globalAlpha = 0.65; g.beginPath(); g.arc(x, y, r * 0.62, Math.PI * 1.05, Math.PI * 1.7); g.stroke(); g.globalAlpha = 1;
  if (o.mill) { g.strokeStyle = C.gold; g.lineWidth = 3; g.setLineDash([4, 3]); g.beginPath(); g.arc(x, y, r + 5, 0, TAU); g.stroke(); g.setLineDash([]); }
}

export function drawTable(g, ui, r, tb, say) {
  const v = tb.view(), phone = ui.phone, T = typeScale(phone);
  if (!v) { text(g, 'A mesa está vazia.', r.x + r.w / 2, r.y + 60, { size: T.body, color: C.ink3, align: 'center' }); return; }
  const { t, real, me } = v, wide = r.w > r.h * 1.25, now = performance.now();
  const panelW = wide ? Math.min(300, r.w * 0.34) : 0, headH = wide ? 0 : 36 + 2 * 58, footH = wide ? 0 : 56;
  const s = Math.max(180, Math.min(wide ? r.w - panelW - 16 : r.w, r.h - headH - footH));
  const bx = wide ? r.x : r.x + (r.w - s) / 2, by = r.y + headH + (wide ? (r.h - s) / 2 : 0);
  const at = layout(bx, by, s), pr = Math.max(19, Math.min(30, s * 0.052));
  boardBack(g, bx, by, s, at);

  // the mills standing now, so their pieces are marked
  const inMill = new Set();
  for (const l of LINES) { const s0 = t.cells[l[0]]; if (s0 !== null && l.every((q) => t.cells[q] === s0)) l.forEach((q) => inMill.add(q)); }
  const lastTo = t.last?.to, lastFrom = t.last?.from;
  const legalTo = new Set(v.legal.filter((m) => (v.phase === 'place' || v.sel == null || m.from === v.sel)).map((m) => m.to));
  const canSel = new Set(v.phase && v.phase !== 'place' ? v.legal.map((m) => m.from) : []);
  const pulse = 0.5 + 0.5 * Math.sin(now / 260);

  const press = (i) => {
    if (!v.mine) { say(real.over ? 'A partida acabou.' : v.thinking ? 'O taverneiro está pensando…' : me < 0 ? 'Você está só olhando.' : 'Ainda não é a sua vez.'); return; }
    if (real.removing) { if (v.takes.includes(i)) tb.take(i); else say(t.cells[i] === 1 - me ? 'Essa peça está num moinho: tire outra.' : 'Escolha uma peça do outro para tirar.'); return; }
    if (v.phase === 'place') { if (t.cells[i] === null) tb.place(i); else say('Aí já tem uma peça.'); return; }
    if (t.cells[i] === me) { if (canSel.has(i)) tb.select(i); else say('Essa peça não tem para onde ir.'); return; }
    if (v.sel != null && legalTo.has(i)) { tb.move(v.sel, i); return; }
    say(v.sel == null ? 'Toque numa peça sua primeiro.' : v.phase === 'fly' ? 'Voe para um ponto vazio.' : 'Só se anda um passo, pela linha.');
  };
  let wanted = null;
  for (let i = 0; i < POINTS; i++) {
    const [px, py] = at(i), st2 = ui.hit(`pt:${i}`, px - 24, py - 24, 48, 48, { act: () => press(i) });
    const cell = t.cells[i];
    // the point itself
    if (cell === null) { g.fillStyle = '#5b3d20'; g.beginPath(); g.arc(px, py, 5, 0, TAU); g.fill(); }
    if (cell === null && legalTo.has(i) && (v.phase === 'place' || v.sel != null || v.phase === 'fly')) { g.strokeStyle = C.green; g.lineWidth = 3; g.globalAlpha = 0.5 + 0.5 * pulse; g.beginPath(); g.arc(px, py, pr * 0.78, 0, TAU); g.stroke(); g.globalAlpha = 1; wanted ??= `pt:${i}`; }
    if (cell !== null) {
      piece(g, px, py, pr, cell, { mill: inMill.has(i) });
      if (cell === me && v.sel === i) { g.strokeStyle = C.gold; g.lineWidth = 4; g.beginPath(); g.arc(px, py, pr + 6, 0, TAU); g.stroke(); }
      else if (cell === me && canSel.has(i) && v.sel == null) { g.strokeStyle = C.green; g.lineWidth = 2.5; g.globalAlpha = 0.45 + 0.4 * pulse; g.beginPath(); g.arc(px, py, pr + 5, 0, TAU); g.stroke(); g.globalAlpha = 1; wanted ??= `pt:${i}`; }
      if (v.takes.includes(i)) { g.strokeStyle = C.red; g.lineWidth = 3.5; g.beginPath(); g.arc(px, py, pr + 6, 0, TAU); g.stroke(); g.beginPath(); g.moveTo(px - pr * 0.45, py - pr * 0.45); g.lineTo(px + pr * 0.45, py + pr * 0.45); g.moveTo(px + pr * 0.45, py - pr * 0.45); g.lineTo(px - pr * 0.45, py + pr * 0.45); g.stroke(); wanted ??= `pt:${i}`; }
    }
    if (i === lastTo || i === lastFrom) { g.fillStyle = i === lastTo ? 'rgba(255, 255, 255, 0.0)' : 'rgba(31,41,84,0.35)'; g.strokeStyle = 'rgba(31,41,84,0.55)'; g.lineWidth = 2; g.setLineDash([3, 3]); g.beginPath(); g.arc(px, py, i === lastTo ? pr + 11 : pr * 0.5, 0, TAU); g.stroke(); g.setLineDash([]); }
    if (st2.focus) { g.strokeStyle = C.ink; g.lineWidth = 2.5; g.setLineDash([6, 4]); g.beginPath(); g.arc(px, py, pr + 9, 0, TAU); g.stroke(); g.setLineDash([]); }
    else if (st2.hover && cell === null) { g.strokeStyle = 'rgba(31,41,84,0.4)'; g.lineWidth = 2; g.beginPath(); g.arc(px, py, pr * 0.9, 0, TAU); g.stroke(); }
  }
  if (wanted) ui.want(wanted);

  // the banner: whose turn, what to do
  const who = (sd) => (sd === me ? 'Você' : real.players[sd] == null ? 'O taverneiro' : 'A outra pessoa');
  let banner, tone = C.ink;
  if (real.over) {
    const w = real.over.win;
    banner = w == null ? 'Empate: o tabuleiro travou de cansaço.' : w === me ? 'Você ganhou!' : me < 0 ? `${who(w)} ganhou.` : `${who(w)} ganhou.`;
    tone = w === me ? C.green : C.ink;
  } else if (me < 0) banner = 'Você está só olhando a partida.';
  else if (v.thinking || (real.turn !== me && real.players[real.turn] == null)) banner = 'O taverneiro pensa…';
  else if (real.turn === me) { banner = real.removing ? 'Moinho! Tire uma peça do outro.' : v.phase === 'place' ? 'Sua vez: ponha uma peça.' : v.phase === 'fly' ? 'Sua vez: voe com uma peça.' : 'Sua vez: ande com uma peça.'; tone = real.removing ? C.red : C.green; }
  else banner = 'Vez da outra pessoa.';

  const hand = (sd) => `${t.hand[sd]} por pôr · ${t.cells.filter((q) => q === sd).length} na mesa`;
  const sideRow = (sd, x, y, w) => {
    const turn = !real.over && real.turn === sd;
    g.fillStyle = turn ? 'rgba(47, 107, 58, 0.16)' : 'rgba(0,0,0,0.05)'; rr(g, x, y, w, 52, 12); g.fill();
    if (turn) { g.strokeStyle = C.green; g.lineWidth = 2; rr(g, x + 1, y + 1, w - 2, 51, 12); g.stroke(); }
    piece(g, x + 28, y + 26, 15, sd);
    text(g, `${who(sd)} · ${SIDE[sd].name}`, x + 54, y + 17, { size: T.small, bold: true, max: w - 62 });
    text(g, hand(sd), x + 54, y + 38, { size: T.small, color: C.ink2, max: w - 62 });
  };
  const rec = real.record ?? { a: 0, b: 0, keeper: 0, draw: 0 };
  const action = (x, y, w, h) => {
    if (real.over) { const s2 = ui.hit('tb:again', x, y, w, h, { act: () => tb.again() }); button(g, x, y, w, h, 'Jogar de novo', 'primary', s2, { size: T.label }); return; }
    const sure = tb.T.sure && now < tb.T.sure;
    const s2 = ui.hit('tb:resign', x, y, w, h, { act: () => { if (sure) { tb.T.sure = 0; tb.resign(); } else { tb.T.sure = now + 3500; say('Toque de novo para desistir.'); tb.invalidate?.(); } }, disabled: me < 0 });
    button(g, x, y, w, h, sure ? 'Desistir mesmo?' : 'Desistir', 'plain', s2, { size: T.label });
  };

  if (wide) {
    const px = bx + s + 16, pw = r.x + r.w - px;
    text(g, banner, px, by + 22, { size: T.title, bold: true, serif: true, color: tone, max: pw });
    sideRow(0, px, by + 52, pw); sideRow(1, px, by + 112, pw);
    text(g, `Vitórias: ${rec.a + rec.b} entre vocês · ${rec.keeper} do taverneiro`, px, by + 184, { size: T.small, color: C.ink3, max: pw });
    action(px, by + s - 100, pw, 44);
    const s3 = ui.hit('tb:leave', px, by + s - 48, pw, 44, { act: () => tb.leaveBook?.() });
    button(g, px, by + s - 48, pw, 44, 'Levantar-se da mesa', 'plain', s3, { size: T.label });
  } else {
    text(g, banner, r.x + r.w / 2, r.y + 18, { size: phone ? T.label : T.title, bold: true, serif: true, color: tone, align: 'center', max: r.w });
    sideRow(0, r.x, r.y + 36, r.w); sideRow(1, r.x, r.y + 94, r.w);
    const fy = by + s + 8, bw = (r.w - 8) / 2;
    action(r.x, fy, bw, 44);
    const s3 = ui.hit('tb:leave', r.x + bw + 8, fy, bw, 44, { act: () => tb.leaveBook?.() });
    button(g, r.x + bw + 8, fy, bw, 44, 'Levantar-se', 'plain', s3, { size: T.label });
  }
}
