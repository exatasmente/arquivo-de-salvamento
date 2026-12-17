// ShiftSystem: opens and closes the night. The shift runs from 00:00 to 06:00 (90 s per hour). No new
// customers arrive after 05:00, when the closing hour begins (closing.js: the clock slows to 3 real minutes, the shop door, the yard light and
// the sign are shut off). At 05:50 the manager phones (the narrative system rings it). The till is closed once the closing is done (or at 06:00,
// when the clock stops): the register counts the drawer, the player checks it (setting aside a torn note or an old coin), then the report is shown
// against it; a difference counts. Closing the till ends the night: the tasks not done are added up, the
// manager closes the call, the night is saved on the card, and the summary shows the whole performance. The campaign rides on this:
// the night's points go to the week, the sixth night closes the week (goal, salary) before the save, and the last night (24) does not
// close at 06:00 the first time: the clock stops at 05:59 and the event `turno-dobrado` takes over (see events/turno-dobrado.js).
import { mulberry32 } from '../rng.js';
import { money } from '../util.js';
import { startOfNight } from './sanity.js';
import { PREP_FROM } from './prep.js';

export function createShift(bus, d) {
  const { time, progression, sanity, customers, tasks, events, narrative, inventory, player, world, ui, save, rules, data, cash, office, chores, medication, coffee, mirror, prep, branches, nonexistent } = d, closeHour = d.closing;
  let open = false, closing = false, rng = mulberry32(1), counting = false, doubled = false;
  const lastNight = rules.campanha.ultimaNoite;
  const endMin = time.parse(rules.expediente.fim), noNewMin = time.parse(rules.expediente.semClientesApos);
  time.setCap(endMin);

  bus.on('tutorial:done', () => { if (open) customers.enable(true, progression.st.seed * 3 + progression.st.day); });
  bus.on('customer:done', (c, errors) => {
    if (!c) return;
    if (errors || c.tipRange || c.isEnt || rng() > 0.4) return;
    const tip = 100 * (1 + Math.floor(rng() * 4)); progression.pay(tip / 100); bus.emit('hint', `Gorjeta: ${money(tip)}`);
  });
  bus.on('time:minute', (m) => {
    if (!open) return;
    if (m === noNewMin) { customers.enable(false); closeHour.start(); }
  });
  bus.on('time:cap', () => {
    if (!open || closing) return;
    if (progression.st.day >= lastNight && !doubled) {   // the last night: 05:59 is the call from the car park, not the end
      doubled = true;
      if (events.trigger('turno-dobrado')) return;
      time.setCap(endMin);                                // no script: the night closes at six like any other
      return;
    }
    customers.enable(false); customers.closeDown();        // whoever is still here goes; the closing is never held by a customer
    ui.setObjective('Seis horas. Feche o caixa, na registradora (o que faltou do fechamento conta como não feito).');
    bus.emit('sfx', 'ui_ok', {});
  });
  bus.on('cash:close-request', () => closeCash());

  const servedAll = () => customers.blocking().length === 0;
  const startMsg = () => closeHour.missing();

  /** Closes the till: the player checks the drawer the register counted, then the register's report against it. */
  async function closeCash() {
    if (!open || closing || counting || cash.closed) return;
    if (!servedAll()) { bus.emit('hint', 'Termine os atendimentos antes de fechar o caixa.'); return; }
    const why = startMsg(); if (why) { bus.emit('hint', why); return; }
    counting = true;
    // the register counts the drawer; the player checks it and sets aside what is not money, then closes
    const declared = await ui.drawerCheck({
      title: 'FECHAR O CAIXA', who: 'A registradora contou a gaveta. Confira e separe o que não é dinheiro.',
      stock: cash.snapshot(), suspects: cash.suspects(), report: cash.report(),
    });
    if (declared === null) { counting = false; return; }
    const res = cash.close(declared);
    if (branches) await branches.cashGap(res);   // R3: the note that was not real (the difference is settled before it is counted against the night)
    progression.divergence(res.divergence);
    if (res.miscount) progression.countError();
    progression.st.night.caixa = declared;
    const rep = cash.report();
    const verdict = res.miscount ? data.dialogue.caixa.contagem : res.drawerGap === 0 ? data.dialogue.caixa.certo : res.drawerGap > 0 ? data.dialogue.caixa.sobra : data.dialogue.caixa.falta;
    await new Promise((resolve) => {
      ui.menu({
        title: 'CAIXA FECHADO', subtitle: 'Relatório contra a gaveta',
        lines: [
          `Fundo de caixa ${money(rep.fundo)} + vendas ${money(rep.vendas)} = esperado ${money(res.expected)}`,
          res.miscount ? `Você fechou com ${money(res.declared)}. Em dinheiro de verdade, a gaveta tem ${money(res.real)}.` : `Na gaveta, em dinheiro: ${money(res.real)}.`,
          res.divergence ? `Divergência de ${money(res.divergence)} ${res.drawerGap > 0 ? '(sobrou)' : '(faltou)'}.` : 'Sem divergência.',
          verdict,
        ],
        items: [{ label: () => 'CONTINUAR', act: () => { ui.closeModal(); resolve(); } }],
      });
    });
    tasks.done('fechar-caixa'); progression.ok('tarefa');
    counting = false;
    await this_.close(res);
  }

  const this_ = {
    get open() { return open; },
    /** Starts a night. opts: { day, seed, tutorial, event } */
    begin({ day, seed, tutorial, event }) {
      closing = false; counting = false; open = true; doubled = false; rng = mulberry32(seed * 11 + day);
      progression.startNight(day, seed);
      sanity.reset(startOfNight(rules, day, progression.st.sanBase), seed);
      customers.clear(); chores.clear(); tasks.clear(); events.reset(); cash.reset(); office.reset(); closeHour.begin();
      customers.beginNight(seed, day); nonexistent?.beginNight(seed, day);
      inventory.slots.splice(0, 4, 'lanterna', 'pilha', 'pilha', progression.st.pilhasExtra > 0 ? 'pilha' : null); if (progression.st.pilhasExtra > 0) progression.st.pilhasExtra--; inventory.flash.charge = inventory.flash.max; inventory.flash.on = false; inventory.clearCarry();
      medication.beginNight(); coffee.reset(); mirror.reset();
      player.st.carryHeavy = false; player.st.pushing = false; player.st.liftTo = 0; player.st.lift = 0;
      const sp = world.anchor('spawn');
      player.place(sp.pos, Math.atan2(-sp.dir.x, -sp.dir.z));
      // the night opens at 23:00 with the preparation (prep.js); the clock reaches 00:00 in 3 real minutes, the till opens and the customers come then
      time.setCap(day >= lastNight ? endMin - 1 : endMin); time.setRate(1); time.start(PREP_FROM);
      customers.enable(false);
      tasks.begin({ seed, day, tutorial });
      narrative.begin({ tutorial });
      prep.begin({ tutorial, seed });
      events.schedule({ day, seed, force: event, tutorialDone: !tutorial });
      branches?.beginNight(day);
      bus.emit('shift:open', day);
    },
    update() {},
    async close(res) {
      if (closing) return; closing = true; time.pause(); narrative.endNight(); customers.enable(false);
      const g = data.dialogue.gerenteFim;
      await ui.dialogue(data.dialogue.gerente, [res && res.divergence ? g.divergente : g.ok], 79);
      // the tasks left undone count against the night
      bus.emit('night:settle');      // (the liminal parts charge what the night owes before it is counted)
      progression.undone(tasks.undone());
      const n = progression.night, day = progression.st.day;
      const recorrentes = [...(customers.nightRecurring || [])];
      const summary = {
        day, seed: progression.st.seed, points: n.pontos, abastecimentos: n.abastecimentos, vendas: n.vendas, atendimentos: n.atendimentos, tarefas: n.tarefas, naoFeitas: n.naoFeitas,
        erros: n.erros, reclamacoes: n.reclamacoes, divergencia: n.divergencia, caixa: n.caixa, ocorrencias: n.ocorrencias, carteira: Math.round(progression.st.wallet * 100) / 100,
        lista: tasks.list.map((t) => ({ texto: t.text.replace(/\s*\[.*$/, ''), feita: t.done })), registros: office.summary(), recorrentes,
      };
      progression.st.tutorialDone = true; ui.setObjective(null); customers.clear(); chores.clear(); tasks.clear(); closeHour.finish();
      // the campaign: the night's points go to the week; the sixth night closes it (goal, salary, dismissal), all before the save
      progression.closeNight(n.pontos);
      const week = day % rules.campanha.noitesPorSemana === 0 ? progression.closeWeek() : null;
      progression.st.sanidade = Math.round(sanity.value);
      progression.st.fase = week ? (week.demitido || week.ultima ? 'fim' : 'folga') : 'noite';
      progression.st.fim = week ? (week.demitido ? 2 : week.ultima ? 1 : 0) : 0;
      summary.week = progression.calendar(day).week;
      const ok = save.saveNight(summary);
      open = false;
      const cal = progression.calendar(day), r = progression.weekRules(cal.week);
      const choice = await ui.showSummary({ ...summary, saved: ok, next: day + 1, flags: progression.st.flags, cal, weekClosed: Boolean(week), weekPts: week ? week.pts : progression.st.weekPts, meta: r.meta, last: cal.last });
      bus.emit('shift:closed', summary, week, choice);
    },
    abort() { prep.abort(); closeHour.abort(); open = false; doubled = false; closing = false; counting = false; time.pause(); narrative.endNight(); customers.clear(); customers.enable(false); chores.clear(); tasks.clear(); events.reset(); },
  };
  return this_;
}
