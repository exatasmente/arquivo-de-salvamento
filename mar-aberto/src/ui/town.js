// The towns in the game: what the world draws (its towns, the trading ships, the freight board, the stall's tags) is fed
// from the state here, and what stands in them to be used (a paper on the board, a tag on the stall, the scales, the
// quay's sign) is handed to the focus as entries. A press does the main thing, holding it does more of it.
//
//   const town = createTown({ world, G, state, seat, clock, send, say, sound, me, inv });
//   town.frame(eye) -> entries for the focus (kinds 'paper', 'tag', 'scales', 'quay')

import { portIds, portOf, portView, boardOf, tradersOf, townOf, levelOf, atPort, cargoIn } from '../world/trade.js';
import { ITEMS } from '../world/craft.js';
import { islands, wrapDx } from '../world/island.js';

const nameOf = (k) => ITEMS[k]?.name ?? k;
const REASONS = {
  coins: 'faltam moedas', full: 'não cabe mais', stock: 'o porto não tem tanto', glut: 'o porto não quer mais', far: 'o barco está longe do cais',
  many: 'o barco já leva carga demais', offer: 'essa carga já foi tomada', item: 'o porto não negocia isso', cargo: 'essa carga não está a bordo', t: 'sem relógio',
};

/** How far from where one stands a port is fed to the world and looked at (the world loads by block: about four of them). */
const NEAR = 4096;

export function createTown(c) {
  const { world, G } = c;
  /** The ports of the state within a few blocks of me (the ship, when I am aboard): the rest stay the chart's. */
  function nearIds(st) {
    const x = c.me.pos[0], z = c.me.pos[2], out = [];
    for (const id of portIds(st)) { const isl = islands()[id]; if (isl && Math.hypot(wrapDx(isl.x - x), isl.z - z) < NEAR + isl.r) out.push(id); }
    return out;
  }
  let townSig = '', tradeSig = '', lastTown = 0, lotsSig = '', townList = [];
  const boardSig = new Map(), marketSig = new Map();
  const pts = new Map();

  function fail(r) { c.say(r.error && REASONS[r.error] ? REASONS[r.error] : 'não deu'); c.sound?.('bip', 0.2); }

  /** The towns and the trading ships of the state, told to the world when they change. */
  function feed(st, t) {
    if (t - lastTown < 1) return; lastTown = t;
    const ids = nearIds(st);
    const sig = ids.map((id) => `${id}:${levelOf(st, id)}`).join(',') + `|${Object.keys(st.built ?? {}).length}`;
    if (sig !== townSig) {
      townSig = sig;
      const list = [];
      for (const id of ids) {
        const tw = townOf(st, id), pv = portView(st, id, t);
        if (!tw || !pv) continue;
        list.push({ ...tw, name: pv.name, people: pv.people, sells: pv.sells.map((l) => l.item), buys: pv.buys.map((l) => l.item) });
      }
      try { world.towns?.(list); } catch (e) { console.warn('towns', e.message); }
      townList = list; lotsSig = '';
    }
    // the houses' solver gets only the lots of the towns the world draws near
    const drawnNear = townList.filter((tw) => { try { return world.townDrawn?.(tw.id) === 'near'; } catch { return false; } }).map((tw) => tw.id), ls = drawnNear.join(',');
    if (ls !== lotsSig) { lotsSig = ls; c.setLots?.(townList.filter((tw) => drawnNear.includes(tw.id)).flatMap((tw) => tw.lots ?? [])); }
    const ts = tradersOf(st), tsig = ts.map((x) => x.id).join(',');
    if (tsig !== tradeSig) { tradeSig = tsig; try { world.traders?.(ts); } catch (e) { console.warn('traders', e.message); } }
  }

  /** The nearest town's id within a walk of me, or null. */
  function near(st) {
    let best = null, bd = 80;
    for (const id of nearIds(st)) {
      let p = null; try { p = world.townPoints?.(id); } catch { p = null; }
      if (!p) continue; pts.set(id, p);
      const d = Math.hypot(p.square[0] - c.me.pos[0], p.square[2] - c.me.pos[2]);
      if (d < bd) { bd = d; best = id; }
    }
    return best;
  }

  function boardEntries(st, id, t, out) {
    const board = world.townBoard?.(id); if (!board) return;
    const offers = boardOf(st, id, t), sig = offers.map((o) => o.id).join(',');
    if (boardSig.get(id) !== sig) {
      boardSig.set(id, sig);
      for (let i = 0; i < board.slots.length; i++) {
        const o = offers[i];
        board.set(i, o ? { thing: o.item, count: o.n, to: portOf(st, o.to)?.name ?? '?', pay: o.pay } : null);
      }
    }
    offers.forEach((o, i) => {
      const s = board.slots[i]; if (!s) return;
      const to = portOf(st, o.to)?.name ?? '?';
      out.push({
        id: `paper:${id}:${o.id}`, kind: 'paper', at: s.pos, radius: 0.34, reach: 6, target: { town: id, what: 'board', i },
        word: `${o.n} ${nameOf(o.item)} para ${to} · pegar a carga (${o.pay} moedas)`,
        act: () => {
          const r = c.send({ k: 'take', port: id, offer: o.id, t: c.clock() });
          if (r.ok) { c.say(`carga tomada: ${o.n} ${nameOf(o.item)} para ${to}`); c.sound?.('bloco', 0.4); } else fail(r);
        },
      });
    });
  }

  function marketEntries(st, id, t, out) {
    const m = world.townMarket?.(id); if (!m) return;
    const pv = portView(st, id, t); if (!pv) return;
    const sig = `${id}|${[...pv.sells, ...pv.buys].map((l) => `${l.item}:${l.one}`).join(',')}`;
    if (marketSig.get(id) !== sig) {
      marketSig.set(id, sig);
      for (let i = 0; i < 5; i++) {
        const a = pv.sells[i], b = pv.buys[i];
        m.set('sells', i, a ? { item: a.item, price: a.one ?? 0 } : null);
        m.set('buys', i, b ? { item: b.item, price: b.one ?? 0 } : null);
      }
    }
    const deal = (way, item, n) => {
      const mine = c.inv()[item] ?? 0, bag = way === 'sell' && mine < n && st.hold?.[item] >= n && atPort(st, id) ? 'hold' : 'me';
      if (way === 'sell' && bag === 'me' && mine < 1) { c.say(`você não tem ${nameOf(item)}`); return; }
      const k = way === 'sell' ? Math.min(n, bag === 'hold' ? st.hold[item] : mine) : n;
      const r = c.send({ k: way, port: id, item, n: k, bag, t: c.clock() });
      if (r.ok) { c.sound?.('bloco', 0.4); c.say(`${way === 'buy' ? 'comprou' : 'vendeu'} ${k} ${nameOf(item)}`); } else fail(r);
    };
    for (const [side, list, way] of [['sells', pv.sells, 'buy'], ['buys', pv.buys, 'sell']]) {
      list.forEach((l, i) => {
        const pl = m[side]?.[i]; if (!pl) return;
        const at = pl.tag?.pos ?? pl.pos;
        out.push({
          id: `tag:${id}:${side}:${i}`, kind: 'tag', at, radius: 0.3, reach: 6, target: { town: id, what: 'market', i: side === 'sells' ? i : 5 + i },
          word: way === 'buy' ? `${nameOf(l.item)} · comprar (${l.one ?? '?'} moedas)` : `${nameOf(l.item)} · vender (${l.one ?? '?'} moedas)`,
          act: (held) => deal(way, l.item, held ? 5 : 1),
        });
      });
    }
    if (m.scales?.pos) {
      const hand = G.hand;
      out.push({
        id: `scales:${id}`, kind: 'scales', at: m.scales.pos, radius: 0.5, reach: 6, target: { town: id, what: 'market' },
        word: hand && pv.buys.some((l) => l.item === hand) ? `balança · vender ${nameOf(hand)}` : 'balança · segure o que quer vender',
        act: (held) => { if (!hand || !pv.buys.some((l) => l.item === hand)) { c.say('segure uma coisa que o porto compra'); return; } deal('sell', hand, held ? 99 : 1); },
      });
    }
  }

  function quayEntry(st, id, out) {
    const p = pts.get(id); if (!p?.quay) return;
    const mine = (st.cargo ?? []).filter((x) => x.to === id);
    const d = Math.hypot(p.quay[0] - c.me.pos[0], p.quay[2] - c.me.pos[2]);
    if (d > 12 && !c.G.aboard) return;
    const all = st.cargo ?? [];
    if (!all.length) return;
    out.push({
      id: `quay:${id}`, kind: 'quay', at: [p.quay[0], p.quay[1] + 0.9, p.quay[2]], radius: 1.4, reach: 12, target: { town: id, what: 'sign' },
      word: mine.length ? `cais · entregar a carga (${mine.length}) · Q: largar` : `cais · a carga vai para ${all.map((x) => portOf(st, x.to)?.name ?? '?').join(', ')} · Q: largar`,
      act: () => {
        if (!mine.length) { c.say('essa carga não é deste porto'); return; }
        let paid = 0, bad = null;
        for (const x of mine) { const r = c.send({ k: 'deliver', id: x.id, t: c.clock() }); if (r.ok) paid += x.pay; else bad = r; }
        if (paid) { c.say(`carga entregue: ${paid} moedas`); c.sound?.('bloco', 0.5); } else if (bad) fail(bad);
      },
      act2: () => { const x = (mine[0] ?? all[0]); if (x && c.send({ k: 'drop', id: x.id }).ok) c.say('carga largada'); },
    });
  }

  /** At a port's board, a person whose ship lies at another port can go to it: the game sets them down at its landing. */
  function shipEntry(st, id, out) {
    if (!c.shipPort || G.aboard || G.swim || G.helm || st.slip) return;
    const q = c.shipPort(); if (q == null || q === id) return;
    const p = pts.get(id), at = p?.square ? [p.square[0], p.square[1] + 1.3, p.square[2]] : null; if (!at) return;
    const name = portOf(st, q)?.name ?? '?';
    out.push({ id: `ship:${id}`, kind: 'quay', at, radius: 1.3, reach: 12, target: { town: id, what: 'sign' }, word: `praça · ir até o barco, em ${name}`, act: () => c.goToShip(q) });
  }

  function frame() {
    const st = c.state(), out = [];
    if (!st || !world.townPoints) return out;
    const t = c.clock();
    feed(st, t);
    const id = near(st);
    if (id == null) return out;
    boardEntries(st, id, t, out);
    marketEntries(st, id, t, out);
    quayEntry(st, id, out);
    shipEntry(st, id, out);
    return out;
  }
  return { frame, near: () => { const st = c.state(); return st ? near(st) : null; }, cargoIn };
}
