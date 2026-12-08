// The tavern's table on the game's side: the prompt at the table, sitting, the moves as the screen sends them, the keeper's
// short pause (his move is made inside the op that gave him the turn; the screen shows mine first, then his a moment
// later, so it reads as thinking), and standing up. The rules are src/world/tavern.js.

import { movesOf, takesOf, phaseOf, TABLE_REACH, STARTING } from '../world/explore.js';
import { portOf } from '../world/trade.js';

const THINK = 950;
const WHY = {
  turn: 'Ainda não é a sua vez.', phase: 'Agora não se faz essa jogada.', point: 'Esse ponto não existe.', taken: 'Esse ponto já tem uma peça.', empty: 'Não há peça sua ali.',
  step: 'Só se anda um passo, pela linha.', mill: 'Fez um moinho: tire uma peça do outro.', notake: 'Agora não há peça para tirar.', seat: 'Os dois lugares já estão ocupados.',
  over: 'A partida acabou.', far: 'A mesa ficou longe.', table: 'A mesa está vazia.', port: 'Este porto não tem mesa.',
};

export function createTable({ A, c, st, pos2, put, say, fail }) {
  const T = { shown: null, open: false, port: null, hold: null, sel: null, flash: null, lastPly: -1 };
  const tableOf = (port) => st().tables?.[port] ?? null;
  const side = (t) => (t ? t.players.indexOf(c.seat()) : -1);

  function entries(out) {
    const port = c.townNear?.(); if (port == null || !portOf(st(), port)) return;
    const spot = c.tableAt?.(port); if (!spot) return;
    if (T.shown !== port) { try { if (T.shown != null) c.world?.table?.(T.shown, null); c.world?.table?.(port, spot.seats?.length ? spot : null); } catch { /* no board drawn */ } T.shown = port; }
    const t = tableOf(port), other = t && !t.over && t.players.some((p) => p && p !== c.seat());
    const word = !t || t.over ? 'mesa da taverna · sentar para jogar o moinho' : side(t) >= 0 ? 'mesa da taverna · voltar à partida' : other ? 'mesa da taverna · entrar na partida' : 'mesa da taverna · sentar e continuar';
    out.push({ id: `table:${port}`, kind: 'site', at: [spot.pos[0], spot.pos[1] + 0.3, spot.pos[2]], radius: 0.9, reach: 5, word, act: () => sit(port), target: { table: port } });
  }

  function sit(port) {
    const r = put({ k: 'table', act: 'sit', port });
    if (!r.ok) return fail(r, WHY);
    T.open = true; T.port = port; T.hold = null; T.sel = null; T.flash = null;
    c.sound('bip', 0.4); c.openBook('table', { port });
    return true;
  }
  function leave() {
    if (!T.open) return;
    const port = T.port; T.open = false; T.hold = null; T.sel = null;
    const t = tableOf(port);
    if (t && side(t) >= 0) put({ k: 'table', act: 'leave', port });
  }
  /** The book closed on another tab: nothing to do unless it was this one. */
  function closed() { leave(); }

  /** The move I make: sent; and when the keeper answered inside it, my move is shown first and his after a pause. */
  function play(op) {
    const port = T.port, before = structuredClone(tableOf(port)), me = side(before);
    const r = put({ k: 'table', port, ...op });
    if (!r.ok) { fail(r, WHY); c.sound('alerta', 0.2); return false; }
    c.sound('bloco', 0.5);
    const after = tableOf(port);
    if (after && before && after.ply > before.ply + 1 && me >= 0) {
      // the table as it stood after my move alone
      const mid = structuredClone(before);
      if (op.act === 'place') { mid.cells[op.to] = me; mid.hand[me]--; }
      else if (op.act === 'move') { mid.cells[op.from] = null; mid.cells[op.to] = me; }
      else if (op.act === 'take') mid.cells[op.pt] = null;
      mid.turn = 1 - me; mid.removing = false; mid.last = { side: me, ...(op.from != null ? { from: op.from } : {}), to: op.to ?? op.pt };
      T.hold = { table: mid, until: performance.now() + THINK };
    }
    T.sel = null; try { c.world?.tableHold?.(port, null); } catch { /* none */ }
    return true;
  }
  const place = (to) => play({ act: 'place', to });
  const move = (from, to) => play({ act: 'move', from, to });
  const take = (pt) => play({ act: 'take', pt });
  function resign() { const r = put({ k: 'table', port: T.port, act: 'resign' }); if (!r.ok) return fail(r, WHY); c.sound('tirar', 0.4); return true; }
  function again() { const r = put({ k: 'table', port: T.port, act: 'sit' }); if (!r.ok) return fail(r, WHY); T.hold = null; T.sel = null; c.sound('bip', 0.4); return true; }

  function tick(now) {
    if (T.shown != null && c.townNear?.() !== T.shown) { try { c.world?.table?.(T.shown, null); } catch { /* none */ } T.shown = null; }
    if (T.open && c.bookTab?.() !== 'table') leave();
    if (T.hold && now > T.hold.until) { T.hold = null; c.invalidate?.(); }
    if (T.open && T.port != null) {
      const t = tableOf(T.port);
      if (t && t.ply !== T.lastPly) { T.lastPly = t.ply; if (t.over) c.sound(t.over.win === side(t) ? 'luz' : 'alerta', 0.5); }
    }
  }

  /** What the screen draws: the table (the held snapshot while the keeper thinks), whose turn, what is legal. */
  function view() {
    const real = tableOf(T.port); if (!real) return null;
    const t = T.hold ? T.hold.table : real, me = side(real), thinking = Boolean(T.hold);
    const mine = me >= 0 && !thinking && !real.over && real.turn === me;
    const phase = me >= 0 ? phaseOf(t, me) : null;
    let legal = [], takes = [];
    if (mine && real.removing) takes = takesOf(real, me);
    else if (mine && phase === 'place') legal = t.cells.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0).map((to) => ({ to }));
    else if (mine) legal = movesOf(real, me);
    const keeper = (s) => t.players[s] == null;
    return { t, real, me, mine, thinking, phase, legal, takes, sel: T.sel, other: t.players.some((p) => p && p !== c.seat()), keeperSide: me >= 0 ? (keeper(1 - me) ? 1 - me : null) : null, STARTING };
  }
  function select(i) { T.sel = T.sel === i ? null : i; try { c.world?.tableHold?.(T.port, T.sel == null ? null : { from: T.sel, lift: 1 }); } catch { /* none */ } c.invalidate?.(); }

  return { entries, sit, leave, closed, invalidate: () => c.invalidate?.(), leaveBook: () => c.closeBook?.(), place, move, take, resign, again, tick, view, select, get open() { return T.open; }, get port() { return T.port; }, T, side, TABLE_REACH };
}
