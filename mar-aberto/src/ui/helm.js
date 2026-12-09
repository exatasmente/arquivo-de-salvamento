// The instrument panel at the helm, drawn readable at the foot of the screen: compass, wind with the no-go arc, speed,
// depth under the keel, the rudder, the engine telegraph, fuel, the sails and the sheet, the anchor's lamp and a
// weather glass, each with the key that works it. On a phone the same panel carries the controls themselves: the
// wheel is dragged round, the telegraph's lever is dragged, and buttons hoist and lower the sails, trim the sheet,
// let the anchor go, hold the heading and leave the wheel.
//
//   drawHelm(g, ui, m, act, { touch }) where m is the game's reading (see game.js helmModel) and act its controls.

import { C, font, rr, text, keycap, bar, button, fit } from './paint.js';

const TAU = Math.PI * 2;
const deg3 = (rad) => String(Math.round((((rad * 180) / Math.PI) % 360 + 360) % 360)).padStart(3, '0');
const num1 = (v) => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',');

function dialBack(g, cx, cy, r) {
  g.fillStyle = C.paper; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
  g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, r - 1, 0, TAU); g.stroke();
}
/** The compass: the card turns under the lubber line at the top; the heading is written under it. */
export function compass(g, cx, cy, r, h) {
  dialBack(g, cx, cy, r);
  g.save(); g.translate(cx, cy); g.rotate(-h);
  for (let k = 0; k < 36; k++) { const a = (k / 36) * TAU, l = k % 9 === 0 ? r * 0.2 : r * 0.1; g.strokeStyle = C.ink2; g.lineWidth = k % 9 === 0 ? 2 : 1; g.beginPath(); g.moveTo(Math.sin(a) * (r - 3), -Math.cos(a) * (r - 3)); g.lineTo(Math.sin(a) * (r - 3 - l), -Math.cos(a) * (r - 3 - l)); g.stroke(); }
  g.font = font(r * 0.3, { bold: true }); g.textAlign = 'center'; g.textBaseline = 'middle';
  ['N', 'L', 'S', 'O'].forEach((t, k) => { const a = (k / 4) * TAU; g.fillStyle = k === 0 ? C.red : C.ink; g.fillText(t, Math.sin(a) * r * 0.6, -Math.cos(a) * r * 0.6); });
  g.restore();
  g.fillStyle = C.red; g.beginPath(); g.moveTo(cx, cy - r + 2); g.lineTo(cx - 6, cy - r - 7); g.lineTo(cx + 6, cy - r - 7); g.closePath(); g.fill();
}
/** The wind off the bow: the ship from above, bow up; the arrow comes from where the wind does; the no-go arc shaded. */
export function windDial(g, cx, cy, r, rel, noGo) {
  dialBack(g, cx, cy, r);
  g.fillStyle = 'rgba(179, 38, 30, 0.22)'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r - 3, -Math.PI / 2 + rel - noGo, -Math.PI / 2 + rel + noGo); g.closePath(); g.fill();
  g.fillStyle = C.ink2; g.beginPath(); g.moveTo(cx, cy - r * 0.42); g.quadraticCurveTo(cx + r * 0.22, cy - r * 0.05, cx + r * 0.14, cy + r * 0.38); g.lineTo(cx - r * 0.14, cy + r * 0.38); g.quadraticCurveTo(cx - r * 0.22, cy - r * 0.05, cx, cy - r * 0.42); g.fill();
  const ax = cx + Math.sin(rel) * (r - 4), ay = cy - Math.cos(rel) * (r - 4), bx = cx + Math.sin(rel) * r * 0.45, by = cy - Math.cos(rel) * r * 0.45;
  g.strokeStyle = C.accent; g.lineWidth = 3; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
  g.save(); g.translate(bx, by); g.rotate(rel + Math.PI); g.fillStyle = C.accent; g.beginPath(); g.moveTo(0, -8); g.lineTo(6, 3); g.lineTo(-6, 3); g.closePath(); g.fill(); g.restore();
}
/** A gauge with a needle from 0 to `max`, the number written in it. */
export function gauge(g, cx, cy, r, v, max, label, { warn = false } = {}) {
  dialBack(g, cx, cy, r);
  const SW = 0.75 * Math.PI, ang = (x) => -SW + Math.max(0, Math.min(1, x / max)) * 2 * SW;
  for (let k = 0; k <= 6; k++) { const a = ang((k / 6) * max); g.strokeStyle = C.ink3; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx + Math.sin(a) * (r - 3), cy - Math.cos(a) * (r - 3)); g.lineTo(cx + Math.sin(a) * (r - 9), cy - Math.cos(a) * (r - 9)); g.stroke(); }
  const a = ang(v); g.strokeStyle = warn ? C.red : C.ink; g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.sin(a) * (r - 6), cy - Math.cos(a) * (r - 6)); g.stroke();
  g.fillStyle = C.ink; g.beginPath(); g.arc(cx, cy, 3, 0, TAU); g.fill();
  text(g, label, cx, cy + r * 0.48, { size: Math.max(11, r * 0.34), bold: true, color: warn ? C.red : C.ink, align: 'center' });
}

/** The ship's wheel drawn at a turn `a` (radians). */
function wheelPic(g, cx, cy, r, a, hot) {
  g.save(); g.translate(cx, cy); g.rotate(a);
  g.strokeStyle = hot ? C.accent : '#7a4a2a'; g.lineWidth = r * 0.12; g.beginPath(); g.arc(0, 0, r * 0.78, 0, TAU); g.stroke();
  g.lineWidth = r * 0.07;
  for (let k = 0; k < 8; k++) { const b = (k / 8) * TAU; g.beginPath(); g.moveTo(Math.cos(b) * r * 0.14, Math.sin(b) * r * 0.14); g.lineTo(Math.cos(b) * r, Math.sin(b) * r); g.stroke(); g.fillStyle = '#7a4a2a'; g.beginPath(); g.arc(Math.cos(b) * r, Math.sin(b) * r, r * 0.07, 0, TAU); g.fill(); }
  g.fillStyle = '#a06a3a'; g.beginPath(); g.arc(0, 0, r * 0.18, 0, TAU); g.fill();
  g.fillStyle = C.paper; g.beginPath(); g.arc(0, -r * 0.78, r * 0.06, 0, TAU); g.fill();   // the king spoke's mark
  g.restore();
}

const THR_SHORT = ['ré', 'parado', 'devagar', 'meia', 'toda'];
const THR_LONG = ['ré', 'parado', 'devagar', 'meia força', 'toda força'];

/** The telegraph as a column of its five steps; the lit one is where the lever is. Returns the rows' rects. */
function telegraph(g, x, y, w, h, i, live, dark, size = 15) {
  const n = 5, rh = h / n, rows = [];
  for (let k = 0; k < n; k++) {
    const step = n - 1 - k, ry = y + k * rh, on = step === i;
    rows.push({ step, x, y: ry, w, h: rh });
    g.fillStyle = on ? (live ? C.accent : C.ink2) : dark ? 'rgba(244,236,217,0.08)' : C.paper2; rr(g, x, ry + 1.5, w, rh - 3, 6); g.fill();
    text(g, THR_SHORT[step], x + w / 2, ry + rh / 2, { size: Math.min(size, rh * 0.55), bold: on, color: on ? C.onAccent : dark ? C.hudInk : C.ink2, align: 'center', max: w - 6 });
  }
  return rows;
}

/** Reads one model of the helm into a few words of how the sail stands. */
function sailWords(m) { return m.sail < 0.05 ? 'sem vela' : `velas ${Math.round(m.sail * 100)}% · ${m.sailWord}`; }

export function drawHelm(g, ui, m, act, { touch }) {
  const W = ui.W, H = ui.H, sf = ui.safe, phone = ui.phone;
  if (!touch) return drawDesk(g, ui, m, W, H, sf);
  return drawTouch(g, ui, m, act, W, H, sf, phone);
}

/** A computer: a band at the foot, every instrument with its keys. */
function drawDesk(g, ui, m, W, H, sf) {
  const bh = 146, bw = Math.min(W - 24, 1120), x0 = (W - bw) / 2, y0 = H - sf.b - bh - 10;
  g.fillStyle = 'rgba(244, 236, 217, 0.94)'; rr(g, x0, y0, bw, bh, 16); g.fill();
  g.strokeStyle = C.ink; g.lineWidth = 2; rr(g, x0 + 1, y0 + 1, bw - 2, bh - 2, 16); g.stroke();
  const cols = [], gap = 10;
  // one cell per instrument: compass+rudder, wind, speed, depth, telegraph+fuel, sails+sheet, anchor+glass
  const ws = [150, 110, 104, 104, 170, 190, 150], tot = ws.reduce((a, b) => a + b, 0) + gap * (ws.length - 1), k = Math.min(1, (bw - 24) / tot);
  let cx = x0 + 12 + Math.max(0, (bw - 24 - tot * k) / 2);
  for (const w of ws) { cols.push({ x: cx, w: w * k }); cx += (w + gap) * k; }
  const top = y0 + 10, r = 34, cyD = top + r + 4, ky = y0 + bh - 16, sm = 14;
  const cap = (keys, x, y, label) => { let xx = x; for (const kk of keys) xx += keycap(g, kk, xx, y, { size: 12 }) + 3; if (label) text(g, label, xx + 3, y, { size: sm, color: C.ink2 }); };
  // compass + rudder
  { const c = cols[0], mx = c.x + c.w / 2; compass(g, mx, cyD, r, m.heading); text(g, `rumo ${deg3(m.heading)}°${m.holding ? ' · mantido' : ''}`, mx, cyD + r + 12, { size: sm, bold: true, align: 'center', color: m.holding ? C.green : C.ink });
    const bw2 = c.w - 16, bx = c.x + 8, by = cyD + r + 26; g.fillStyle = C.paper3; rr(g, bx, by, bw2, 6, 3); g.fill(); g.fillStyle = C.ink; g.beginPath(); g.arc(bx + bw2 / 2 + (m.rudder * bw2) / 2, by + 3, 6, 0, TAU); g.fill(); g.fillStyle = C.ink3; g.fillRect(bx + bw2 / 2 - 1, by - 3, 2, 12);
    cap(['A', 'D'], c.x, ky, 'leme · X meio · H rumo'); }
  // wind
  { const c = cols[1], mx = c.x + c.w / 2; windDial(g, mx, cyD, r, m.wind.rel, m.wind.noGo); text(g, `vento ${Math.round(m.wind.kn)} nós`, mx, cyD + r + 12, { size: sm, align: 'center' }); text(g, m.windWord, mx, cyD + r + 30, { size: sm, align: 'center', color: m.windWarn ? C.red : C.ink2, max: c.w }); }
  // speed
  { const c = cols[2], mx = c.x + c.w / 2; gauge(g, mx, cyD, r, m.kn, 12, num1(m.kn)); text(g, 'nós', mx, cyD + r + 12, { size: sm, align: 'center' }); }
  // depth — in the air the keel's depth is the ship's height instead
  { const c = cols[3], mx = c.x + c.w / 2;
    if (m.air?.aloft) { gauge(g, mx, cyD, r, Math.min(120, m.air.alt), 120, `${Math.round(m.air.alt)}`); text(g, 'm no ar', mx, cyD + r + 12, { size: sm, align: 'center' }); }
    else { gauge(g, mx, cyD, r, Math.min(30, m.depth), 30, `${num1(m.depth)}`, { warn: m.shoal }); text(g, m.shoal ? 'raso!' : 'm sob a quilha', mx, cyD + r + 12, { size: sm, align: 'center', bold: m.shoal, color: m.shoal ? C.red : C.ink, max: c.w }); } }
  // the view: from the wheel, or from outside (the mouse's wheel takes it nearer and farther)
  cap(['T'], cols[2].x, ky, m.outside ? 'vista · roda afasta' : 'vista de fora');
  // telegraph + fuel
  { const c = cols[4], tw = c.w * 0.52;
    text(g, 'telégrafo', c.x, top + 8, { size: sm, bold: true });
    for (let k = 0; k < 5; k++) { const sx = c.x + (k * tw) / 5; g.fillStyle = k === m.thr ? (m.steaming ? C.accent : C.ink2) : C.paper3; rr(g, sx + 1, top + 22, tw / 5 - 2, 12, 3); g.fill(); }
    text(g, THR_LONG[m.thr], c.x, top + 50, { size: 15, bold: true, color: m.thr === 1 ? C.ink2 : C.ink, max: tw });
    const fx = c.x + c.w * 0.58, fw = c.w * 0.42; text(g, 'motor', fx, top + 8, { size: sm, bold: true }); text(g, m.fuelWord, fx, top + 26, { size: sm, color: m.fuelWarn ? C.red : C.ink2, max: fw });
    bar(g, fx, top + 40, fw - 4, 8, m.fuelK, { warn: 2 }); text(g, `${m.coal} sacos no porão`, fx, top + 62, { size: sm, color: C.ink3, max: fw });
    cap(['R', 'F'], c.x, ky, 'telégrafo'); }
  // sails + sheet
  { const c = cols[5]; text(g, sailWords(m), c.x, top + 8, { size: sm, bold: true, max: c.w }); bar(g, c.x, top + 22, c.w - 4, 8, m.sail, { warn: 2 });
    text(g, m.sheet == null ? 'escota: sozinha' : `escota: ${m.sheet > 0.66 ? 'solta' : m.sheet > 0.33 ? 'a meio' : 'caçada'}`, c.x, top + 46, { size: sm, max: c.w });
    if (m.sheet != null) bar(g, c.x, top + 58, c.w - 4, 6, 1 - m.sheet, { fill: C.ink2, warn: 2 });
    cap(['W', 'S'], c.x, ky - 26, 'velas'); cap(['Z', 'C'], c.x, ky, 'escota · V sozinha'); }
  // anchor + glass + leave
  { const c = cols[6], lx = c.x + 12; g.fillStyle = m.anchored ? '#e8b23a' : C.paper3; g.beginPath(); g.arc(lx, top + 12, 8, 0, TAU); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 1.5; g.stroke();
    text(g, m.anchored ? 'fundeado' : 'navegando', lx + 14, top + 12, { size: sm, bold: true });
    text(g, `barômetro: ${m.glass}`, c.x, top + 38, { size: sm, color: m.glassWarn ? C.red : C.ink2, max: c.w });
    if (m.air?.fit) text(g, m.air.aloft ? `no ar · ${Math.round(m.air.alt)} m · roda sobe/desce` : 'envelope dobrado', c.x, top + 58, { size: sm, color: C.ink2, max: c.w });
    if (m.air?.fit) cap(['Q'], c.x, ky - 52, m.air.aloft ? 'pousar' : 'levantar');
    cap(['J'], c.x, ky - 26, m.anchored ? 'levantar âncora' : 'lançar âncora'); cap(['E'], c.x, ky, 'soltar o timão'); }
  return true;
}

/** A phone: the same panel, its controls drawn to be pressed and dragged. */
function drawTouch(g, ui, m, act, W, H, sf, phone) {
  const portrait = H > W, sm = 16;
  const panelH = portrait ? 420 : 196, y0 = H - sf.b - panelH, x0 = sf.l + 8, x1 = W - sf.r - 8;
  // backing for the instruments, so they read over any sea
  const iy = portrait ? y0 : sf.t + 8, ih = portrait ? 92 : 84, iw = portrait ? x1 - x0 : Math.min(420, (x1 - x0) * 0.46), ix = portrait ? x0 : (W - iw) / 2;
  g.fillStyle = 'rgba(244, 236, 217, 0.93)'; rr(g, ix, iy, iw, ih, 14); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 1.5; rr(g, ix + 0.75, iy + 0.75, iw - 1.5, ih - 1.5, 14); g.stroke();
  const r = 27, n = 4, cw = iw / n, cy = iy + 8 + r;
  compass(g, ix + cw * 0.5, cy, r, m.heading); text(g, `${deg3(m.heading)}°${m.holding ? ' ✓' : ''}`, ix + cw * 0.5, iy + ih - 12, { size: 16, bold: true, align: 'center', color: m.holding ? C.green : C.ink });
  windDial(g, ix + cw * 1.5, cy, r, m.wind.rel, m.wind.noGo); text(g, `${Math.round(m.wind.kn)} nós`, ix + cw * 1.5, iy + ih - 12, { size: 16, align: 'center', color: m.windWarn ? C.red : C.ink });
  gauge(g, ix + cw * 2.5, cy, r, m.kn, 12, num1(m.kn)); text(g, 'nós', ix + cw * 2.5, iy + ih - 12, { size: 16, align: 'center' });
  gauge(g, ix + cw * 3.5, cy, r, Math.min(30, m.depth), 30, num1(m.depth), { warn: m.shoal }); text(g, m.shoal ? 'raso!' : 'fundo', ix + cw * 3.5, iy + ih - 12, { size: 16, align: 'center', bold: m.shoal, color: m.shoal ? C.red : C.ink });

  const btn = (id, rect, label, o = {}) => { const s = ui.hit(id, ...rect, o); button(g, ...rect, label, 'hud', { ...s, selected: o.on }, { size: 16 }); };
  const BUTTONS = [
    ['helm:sailUp', 'vela ▲', { hold: (d) => act.sailHold(d ? 1 : 0), act: () => {} }],
    ['helm:sailDn', 'vela ▼', { hold: (d) => act.sailHold(d ? -1 : 0), act: () => {} }],
    ['helm:anchor', m.anchored ? 'içar' : 'âncora', { act: () => act.anchor(), on: m.anchored }],
    ['helm:leave', 'soltar', { act: () => act.leave() }],
    ['helm:sheetOut', 'folgar', { act: () => act.sheet(1) }],
    ['helm:sheetIn', 'caçar', { act: () => act.sheet(-1) }],
    ['helm:hold', m.holding ? 'rumo ✓' : 'rumo', { act: () => act.hold(), on: m.holding }],
    ['helm:auto', m.sheet == null ? 'auto ✓' : 'auto', { act: () => act.auto(), on: m.sheet == null }],
  ];
  // the airship: lift off or set down, and climb or sink while aloft (each tap is one 5 m step toward the target)
  if (m.air?.fit) BUTTONS.push(['helm:air', m.air.aloft ? 'pousar' : 'levantar', { act: () => (m.air.aloft ? act.land() : act.cast()) }]);
  if (m.air?.aloft) BUTTONS.push(['helm:airUp', 'subir ▲', { act: () => act.airStep?.(5) }], ['helm:airDn', 'descer ▼', { act: () => act.airStep?.(-5) }]);
  const VIEW = ['helm:view', m.outside ? 'ver do timão' : 'ver de fora', { act: () => act.view?.(), on: m.outside }];
  const bh = 44, gap = 8;
  let ly, lh, bx0, bw;
  if (portrait) {
    // two rows of four under the instruments, the lever and the wheel at the foot (a third row when the airship's
    // buttons are there too)
    const by = iy + ih + 10, bwi = (x1 - x0 - gap * 3) / 4, rowsN = Math.ceil(BUTTONS.length / 4);
    BUTTONS.forEach(([id, label, o], i) => btn(id, [x0 + (i % 4) * (bwi + gap), by + Math.floor(i / 4) * (bh + gap), bwi, bh], label, o));
    ly = by + rowsN * (bh + gap) + 4; lh = H - sf.b - 10 - ly;
  } else { ly = y0 + 4; lh = H - sf.b - 10 - ly; }
  // the lever (left), the wheel (right), with room between them for what they do in words
  const lw = 80, lx = x0;
  g.fillStyle = C.hud; rr(g, lx - 2, ly - 2, lw + 4, lh + 4, 12); g.fill();
  const rows = telegraph(g, lx + 4, ly + 24, lw - 8, lh - 28, m.thr, m.steaming, true, 16);
  text(g, 'motor', lx + lw / 2, ly + 12, { size: 16, bold: true, color: C.hudInk, align: 'center' });
  const thrAt = (y) => { for (const rw of rows) if (y >= rw.y && y < rw.y + rw.h) return rw.step; return y < rows[0].y ? 4 : 0; };
  ui.hit('helm:lever', lx - 2, ly - 2, lw + 4, lh + 4, { nav: false, drag: (ph, p) => { if (ph !== 'up') act.thrTo(thrAt(p.y)); } });
  const wr = portrait ? Math.min(66, (lh - 24) / 2, (x1 - x0 - lw) * 0.24) : Math.min(80, lh * 0.5), wcx = x1 - wr - 6, wcy = H - sf.b - wr - 14;
  g.fillStyle = 'rgba(18, 22, 42, 0.35)'; g.beginPath(); g.arc(wcx, wcy, wr + 10, 0, TAU); g.fill();
  wheelPic(g, wcx, wcy, wr, m.wheel * 1.5 * Math.PI, ui.state('helm:wheel').pressed);
  let last = null;
  ui.hit('helm:wheel', wcx - wr - 10, wcy - wr - 10, (wr + 10) * 2, (wr + 10) * 2, { nav: false, drag: (ph, p) => {
    const a = Math.atan2(p.y - wcy, p.x - wcx);
    if (ph === 'down') { last = a; return; } if (ph === 'up') { last = null; return; }
    let d = a - last; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; last = a; act.turn(d);
  } });
  bx0 = lx + lw + 12; bw = wcx - wr - 10 - 12 - bx0;
  if (!portrait && bw > 80) {
    // lying: three columns of three, the view's button with the others
    const all = [...BUTTONS, VIEW], cols3 = bw > 330 ? 3 : 2, bwi = (bw - gap * (cols3 - 1)) / cols3, rowsN = Math.ceil(all.length / cols3);
    const bhh = Math.min(bh, (lh - 6 - gap * (rowsN - 1)) / rowsN), by0 = H - sf.b - 10 - rowsN * (bhh + gap) + gap;
    all.forEach(([id, label, o], i) => btn(id, [bx0 + (i % cols3) * (bwi + gap), by0 + Math.floor(i / cols3) * (bhh + gap), bwi, bhh], label, o));
  }
  // what the sail, the engine and the rudder do, in words: between the lever and the wheel (upright), over the buttons (lying)
  {
    const leme = `leme ${m.rudder > 0.03 ? 'BE' : m.rudder < -0.03 ? 'BB' : 'a meio'}`;
    const cx = bx0 + bw / 2;
    if (portrait) {
      const lines = [m.sail < 0.05 ? 'sem vela' : `velas ${Math.round(m.sail * 100)}%`, m.sail < 0.05 ? '' : m.sailWord, m.fuelWord === 'parado' ? 'motor parado' : m.fuelWord, leme].filter(Boolean);
      const ph = 28, pg = 6, vh = 44, top = ly + 2;
      lines.forEach((l, i) => {
        g.font = font(15, { bold: i === 0 }); const s2 = fit(g, l, bw - 14), tw = Math.min(bw, g.measureText(s2).width + 16);
        g.fillStyle = C.hud; rr(g, cx - tw / 2, top + i * (ph + pg), tw, ph, ph / 2); g.fill();
        text(g, s2, cx, top + i * (ph + pg) + ph / 2, { size: 15, bold: i === 0, color: m.fuelWarn && i === lines.length - 2 ? '#ffb59c' : C.hudInk, align: 'center' });
      });
      // the view's button at the foot of the column
      const vy = Math.max(top + lines.length * (ph + pg) + 4, H - sf.b - 10 - vh);
      btn(VIEW[0], [bx0, vy, bw, vh], VIEW[1], VIEW[2]);
    } else {
      g.font = font(sm, { bold: true }); const s2 = fit(g, `${sailWords(m)} · ${m.fuelWord} · ${leme}`, bw + 30), tw = g.measureText(s2).width + 16; g.fillStyle = C.hud; rr(g, cx - tw / 2, ly - 13, tw, 26, 13); g.fill(); text(g, s2, cx, ly, { size: sm, bold: true, color: C.hudInk, align: 'center' });
    }
  }
  return true;
}
