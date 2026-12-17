// CampaignSystem: what happens between the nights and how the story ends. Four weeks of six nights, a day off after each of the first
// three, and the 28th day after the last night.
//
//   the week      the sixth night closes it (progression.closeWeek: goal met or missed, the salary cut when missed); the balance screen shows it;
//                 two missed goals are the dismissal (ending 2); the fourth week closed with the goals in hand is ending 1.
//   the day off   `dayoff:start { week, day, wallet, contas, contasPorId, sanidade }` -> the day off plays on its own (src/systems/dayoff.js) and pays,
//                 buys and sleeps through the bus (`money:pay`, `money:spend`, `inventory:add`) -> `dayoff:end { sanidade }`: the sleep gives the
//                 sanity back (a floor keeps the week playable, unpaid bills take a little away) and the next night opens.
//   the endings   `ending { id, week, day }` is the one way out of the campaign. Something plays the ending (the game: the cutscene `final<id>`) and
//                 says `ending:done { id }`; the screen of the ending, the card and the "new game" come from here.
//                   1 the 28th day (4 weeks, goals in hand)   2 dismissal (2 missed goals)   3 collapse (sanity at 0 three times in the campaign, or twice
//                   in one week, and no attack within the wait)   4 the Sun reaches the player (any attack)   5 the secret one (turno-dobrado.js).
// Nothing here reads a real clock: the wait of the collapse counts the game's own steps.
import { money } from '../util.js';

export const ENDINGS = {
  1: { titulo: 'O DIA QUE SOBRA', linha: 'A escala mudou. Heitor volta a pé para casa, com a vara na mão.' },
  2: { titulo: 'DEMISSÃO', linha: 'Duas metas perdidas. O gerente recolhe o colete.' },
  3: { titulo: 'COLAPSO', linha: 'O expediente não termina. O relógio volta, os clientes repetem.' },
  4: { titulo: 'DESAPARECIMENTO', linha: 'Na noite seguinte, há um frentista novo na bomba 4, de costas.' },
  5: { titulo: 'A FOLGA DE VALDIR', linha: 'A placa apagou. O carro do fundo acendeu os faróis e foi embora, sem ninguém dentro.' },
};
const TERMINAL = new Set([1, 2, 5]);   // the run is over; 3 and 4 go back to the last saved night
// The liminal expansion's ways to the same endings (same id, same screen, one line of their own: data/liminar/espacos-d.pt-BR.json, `finais`):
// 3 by the false rest (the second night abandoned: the kitchen clock runs backwards) and 4 by the Substitute (`sub` 4: 'Na noite seguinte, o posto abriu como sempre', ending 4b).
// The way is `via`: 'descanso' | '4b'. The ending 4b is final like 1, 2 and 5: the last saved night opens with `sub` at 4 and would end it again.
const FINAIS_PADRAO = {
  descanso: 'O relógio da cozinha andou para trás. Heitor acorda no posto, às 00:00.',
  '4b': 'A noite que o outro fez. Alguém com a sua cara abriu o posto, e ninguém sentiu a sua falta.',
  moeda: 'Na gaveta, uma moeda a mais, que não é troco.',
  semCumprimento: 'O gerente não o cumprimenta.',
  quadro: 'Ao fundo do balcão, um quadro a mais na parede.',
  colete: 'O colete tem a hora errada no cartão.',
};

export function createCampaign(bus, { progression, sanity, entity, ui, save, secrets, rules, data, hooks }) {
  const C = rules.campanha, st = progression.st;
  let endingNow = 0, endingVia = null, collT = 0, atDayOff = false, shownFor = 0, extraOn = false, pending4b = 0;
  const FIN = () => ({ ...FINAIS_PADRAO, ...(data?.liminar?.['espacos-d']?.finais || {}) });

  // ------------------------------------------------------------------ the endings
  function ending(id, via = null) {
    if (endingNow || !ENDINGS[id]) return false;
    endingNow = id; endingVia = via === 'descanso' && id === 3 ? 'descanso' : via === '4b' && id === 4 ? '4b' : null; collT = 0; shownFor = 0; pending4b = 0;
    bus.emit('ending', { id, week: st.week, day: st.day, via: endingVia });
    return true;
  }
  /** The Substitute's counter reached 4 when the night opened (systems/liminar/substitute.js): the ending 4b is asked once the night is playing. */
  bus.on('liminar:fim-4b', () => { if (!endingNow) pending4b = 1.2; });
  /** The extra lines of the screen of an ending, from what the run did (design 8.2): none for a run that never met the expansion. */
  function extraLines(id, via) {
    const L = st.lim || {}, F = FIN(), out = [];
    if (via === 'descanso') out.push(F.descanso);
    if (via === '4b') out.push(F['4b']);
    if (id === 1) {
      if ((L.vistos?.a || 0) > 0) out.push(F.moeda);
      if ((L.abandonos || 0) > 0) out.push(F.semCumprimento);
      if ((L.prom || []).some((p) => p.parada >= 6)) out.push(F.quadro);
    }
    if (id === 2 && (L.sub || 0) >= 2) out.push(F.colete);
    return out;
  }
  bus.on('ending:done', (e) => { if (e && e.id === endingNow && shownFor !== endingNow) { shownFor = endingNow; showEnd(endingNow); } });

  function showEnd(id) {
    const card = save.card, first = card.addEnding(id), E = ENDINGS[id], via = endingVia;
    const total = card.endings.length;
    const final = TERMINAL.has(id) || via === '4b';
    if (final) { save.wipe(); }
    hooks.onEndScreen?.(id);
    const lines = [E.linha, ...extraLines(id, via), '', `Finais encontrados: ${total} de 5.`,
      `Semana ${st.week} · noite ${st.day} · carteira ${money(st.wallet * 100)} · metas perdidas ${st.misses}.`,
      `Semente do jogo: ${hooks.seed()}.`];
    if (first) lines.splice(1, 0, 'Um final novo.');
    const items = [{ label: () => 'NOVO JOGO', act: () => { endingNow = 0; hooks.newGame(); } }];
    if (!final && save.hasRun()) items.push({ label: () => 'CONTINUAR DA ÚLTIMA NOITE SALVA', act: () => { endingNow = 0; hooks.continueRun(); } });
    items.push({ label: () => 'CARTÃO DE MEMÓRIA', act: () => ui.cardScreen(save.card, () => showEnd2(id, lines, items)) });
    items.push({ label: () => 'VOLTAR AO TÍTULO', act: () => { endingNow = 0; hooks.showTitle(); } });
    ui.endingScreen({ title: E.titulo, subtitle: `FIM ${id}`, lines, items });
  }
  /** Back to the screen of the ending from the card screen. */
  function showEnd2(id, lines, items) { ui.endingScreen({ title: ENDINGS[id].titulo, subtitle: `FIM ${id}`, lines, items }); }

  // ------------------------------------------------------------------ the end of the night
  /** Called when the summary of a night closes. week: the result of closeWeek() on the sixth night, or null. choice: 'next' | 'title'. */
  async function onClosed(summary, week, choice) {
    if (endingNow) return;
    if (choice === 'title') { hooks.showTitle(); return; }
    if (!week) { hooks.startNight(summary.day + 1); return; }
    await balance(week);
    if (week.demitido) ending(2);
    else if (week.ultima) ending(1);
    else if (extraDue(week)) startExtra();
    else startDayOff(week.week);
  }
  /** R4: the extra shift on the Sunday after the first week replaces its day off (it was accepted at the 05:50 call of the sixth night, and not done yet). */
  const extraDue = (w) => Boolean(w) && w.week === 1 && !w.demitido && !w.ultima && progression.hasFlag('r4:aceitou') && !progression.hasFlag('r4:feito');
  async function startExtra() {
    atDayOff = true; st.paidSum = 0; st.billsPaid = []; extraOn = true;
    await hooks.enterExtra();
  }
  /** The Sunday is over: the pay comes, the bills of the week go out of the wallet (what cannot be paid weighs, as in the day off) and the sanity does not recover. */
  function endExtra() {
    if (!extraOn) return;
    extraOn = false;
    hooks.onExtraEnd?.();
    const r = progression.weekRules(1);
    for (const c of r.contas) bus.emit('money:pay', { valor: c.valor, motivo: c.id });
    bus.emit('dayoff:end', { sanidade: Math.max(0, st.sanidade - 5) });
  }
  async function balance(w) {
    const D = data.dialogue.balanco, fill = (t, o) => t.replace(/\{(\w+)\}/g, (_, k) => o[k] ?? '');
    const lines = [fill(D.meta, { meta: w.meta, pts: w.pts }),
      w.bateu ? fill(D.bateu, { sal: money(w.salario * 100) }) : fill(D.perdeu, { sal: money(w.salario * 100), cheio: money(w.cheio * 100) })];
    if (!w.bateu) lines.push(w.misses >= C.metasPerdidasDemissao ? D.perdidas2 : w.ultima ? D.perdidas1Ultima : fill(D.perdidas1, {}));
    if (w.corte) lines.push(D.corte);
    const extra = extraDue(w);
    if (!w.demitido && !w.ultima) lines.push(extra ? D.domingoExtra : D.folga);
    lines.push(`Carteira: ${money(st.wallet * 100)}.`);
    await ui.showBalance({ title: fill(D.titulo, { w: w.week }), sub: progression.weekRules(w.week).nome, lines, ok: w.demitido ? 'CONTINUAR' : w.ultima ? 'CONTINUAR' : extra ? 'IR AO POSTO' : 'IR PARA CASA' });
  }

  // ------------------------------------------------------------------ the day off
  async function startDayOff(week) {
    const r = progression.weekRules(week);
    atDayOff = true; st.paidSum = 0; st.billsPaid = [];
    const contas = r.contas.map((c) => ({ ...c })), porId = Object.fromEntries(contas.map((c) => [c.id, c.valor]));
    await hooks.enterDayOff();
    const irma = progression.hasFlag('r5:mandou') ? 'mandou' : progression.hasFlag('r5:metade') ? 'metade' : progression.hasFlag('r5:nao') ? 'nao' : null;   // R5: the sister's bill, answered at the week 2 day off
    bus.emit('dayoff:start', { week, day: progression.calendar(week * C.noitesPorSemana).calDay + 1, wallet: st.wallet, contas, contasPorId: porId, sanidade: st.sanidade, irma });
  }
  bus.on('dayoff:end', (e = {}) => {
    if (!atDayOff) return;
    atDayOff = false;
    const week = progression.weekOf(st.day), r = progression.weekRules(week), owed = r.contas.reduce((a, c) => a + c.valor, 0) - st.paidSum;
    const late = owed > 0 ? Math.min(3, Math.ceil(owed / 60)) * C.atrasoSanidade : 0;
    const got = Number.isFinite(e.sanidade) ? e.sanidade : st.sanidade + 40;
    st.sanBase = Math.max(0, Math.min(100, Math.max(rules.sanidade.pisoSemana, got) - late));
    st.atraso = late ? st.atraso + 1 : st.atraso; st.fase = 'noite'; st.fim = 0;
    const next = st.day + 1;
    save.saveRun({ day: next, week: progression.weekOf(next) });
    hooks.leaveDayOff();
    hooks.startNight(next);
  });

  // ------------------------------------------------------------------ collapse and the attack
  bus.on('sanity:zero', () => {
    if (!hooks.playing() || endingNow) return;
    if (progression.collapsed() && !collT) collT = C.colapso.esperaSegundos;   // a collapse that the Sun does not interrupt
  });

  return {
    ending, onClosed, startDayOff, startExtra, endExtra, showEnd, ENDINGS,
    get extraOpen() { return extraOn; },
    get endingId() { return endingNow; },
    /** How the ending came when it has a way of its own: 'descanso' (3) or '4b' (4); null for the usual ones. */
    get endingVia() { return endingVia; },
    get dayOffOpen() { return atDayOff; },
    /** One game step while a night is played (the attack, if it comes, takes the ending 4 before the wait of the collapse is over). */
    update(dt) {
      if (endingNow) return;
      if (collT > 0) { collT -= dt; if (collT <= 0) { collT = 0; ending(3); } }
      if (pending4b > 0 && hooks.playing()) { pending4b -= dt; if (pending4b <= 0) { pending4b = 0; ending(4, '4b'); } }
    },
    attacked() { ending(4); },
    caught() { entity.catchNow(); },
    secretReady: () => secrets.ready(),
    resetNight() { endingNow = 0; endingVia = null; collT = 0; pending4b = 0; },
    reset() { endingNow = 0; endingVia = null; collT = 0; pending4b = 0; atDayOff = false; extraOn = false; },
    /** The title's "continue": the run said where it stopped. */
    resume(run) {
      if (run.fase === 'folga' && run.snap?.type !== 'folga' && progression.hasFlag('r4:aceitou') && !progression.hasFlag('r4:feito') && progression.weekOf(run.day - 1) === 1) { st.day = run.day - 1; startExtra(); return true; }
      if (run.fase === 'folga') { st.day = run.day - 1; startDayOff(progression.weekOf(st.day)); return true; }
      if (run.fase === 'fim' && run.fim) { ending(run.fim); return true; }
      return false;
    },
  };
}
