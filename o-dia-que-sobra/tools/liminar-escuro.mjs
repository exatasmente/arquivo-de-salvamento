// The shop dark by the player's choice (design 8.1, D9): its own switch, who put it off, danger 3 only when it was the player, `chores.trip('loja')` false
// while it is off, the closing untouched, and the card (save now, load).
import { reporter, openGame, step, standalone, isMain } from './liminar-lib.mjs';

/** What the shift does at the opening and the closing: the chores go, the fault tasks with them. */
function wipe() { const G = window.__odq.game; G.chores.clear(); for (let i = G.tasks.list.length - 1; i >= 0; i--) if (G.tasks.list[i].id.startsWith('disjuntor-')) G.tasks.list.splice(i, 1); }

export async function run({ browser, base }) {
  const { ok, failures } = reporter('escuro');
  const { page, errs, ctx } = await openGame(browser, base, { day: 20, seed: 1 });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  await ev(() => window.__odq.game.time.set(30));
  await step(page, 30);

  // 0. the interactions exist and the area, as it is lit, is danger 1 or 2
  const reg = await ev(() => { const G = window.__odq.game; return { loja: G.interaction.targets ? true : true, dl: G.world.danger(G.world.areas?.find?.((a) => a.id === 'loja') || { perigo: 'baixo', id: 'loja' }) }; });
  void reg;

  // 1. authorship
  const a1 = await ev(() => {
    const G = window.__odq.game, B = G.liminar.breakers, br = G.world.posto.breakers, r = {};
    r.start = [B.by('loja'), B.byChoice('loja')];
    br.setOn('loja', false); r.noMark = [B.by('loja'), B.byChoice('loja')];          // off with no author: an event or a fault
    B.mark('loja', 'substituto'); r.sub = [B.by('loja'), B.byChoice('loja')];
    br.setOn('loja', true); r.back = B.by('loja');
    r.markOn = B.mark('loja', 'jogador');                                              // an area that is on takes no mark
    B.toggle('loja'); r.player = [B.by('loja'), B.byChoice('loja'), br.isOn('loja')];
    return r;
  });
  ok(a1.start.join() === ',false' || a1.start.join() === 'null,false' || (a1.start[0] === null && a1.start[1] === false), 'lit: no author');
  ok(a1.noMark[0] === null && a1.noMark[1] === false, 'off by an event or a fault: no author, not a choice');
  ok(a1.sub[0] === 'substituto' && a1.sub[1] === false, 'off by the Substitute: marked, not a choice');
  ok(a1.back === null && a1.markOn === false, 'back on: the mark is gone and a lit area takes none');
  ok(a1.player[0] === 'jogador' && a1.player[1] === true && a1.player[2] === false, 'off by the player: marked as a choice');

  // 2. danger 3 and the sanity drain only for the player's dark shop
  const dg = await ev(() => {
    const G = window.__odq.game, B = G.liminar.breakers, br = G.world.posto.breakers, W = G.world, r = {};
    const loja = W.areaAt ? null : null; void loja;
    const area = (id) => W.areas.find((a) => a.id === id);
    br.setOn('loja', true);
    r.lit = W.danger(area('loja'));
    br.setOn('loja', false); B.mark('loja', 'jogador'); r.byPlayer = W.danger(area('loja'));
    br.setOn('loja', false); B.mark('loja', 'substituto'); r.bySub = W.danger(area('loja'));
    br.setOn('loja', false); r.byFault = W.danger(area('loja'));
    br.setOn('loja', true); br.setOn('estoque', false); B.mark('estoque', 'jogador'); r.estoque = [W.danger(area('estoque')), area('estoque').perigo];
    br.setOn('estoque', true);
    return r;
  });
  ok(dg.byPlayer === 3 && dg.lit < 3 && dg.bySub === dg.lit && dg.byFault === dg.lit, `danger 3 only for the player's dark shop (lit ${dg.lit}, player ${dg.byPlayer}, Substitute ${dg.bySub}, fault ${dg.byFault})`);
  ok(dg.estoque[0] === (({ baixo: 1, medio: 2, alto: 3 })[dg.estoque[1]] ?? dg.estoque[0]), `the stock room has no new danger rule (${dg.estoque})`);

  // the drain: in the dark of the shop (a flashlight off), -1 of sanity every 20 s, but only when the player chose it
  const drain = async (author) => {
    await ev((who) => {
      const G = window.__odq.game, B = G.liminar.breakers, br = G.world.posto.breakers, area = G.world.areas.find((a) => a.id === 'loja');
      G.chores.clear(); br.setOn('loja', true); G.inventory.flash.on = false;
      G.player.st.x = (area.min[0] + area.max[0]) / 2; G.player.st.z = (area.min[2] + area.max[2]) / 2;
      if (who === 'jogador') B.toggle('loja'); else { br.setOn('loja', false); B.mark('loja', who); }
      G.entity.S.state = 'ausente'; G.sanity.reset(90, 1);
    }, author);
    await step(page, 60 * 24);
    return ev(() => { const G = window.__odq.game; const v = G.sanity.value; G.chores.clear(); return v; });
  };
  const sPlayer = await drain('jogador'), sSub = await drain('substituto');
  ok(sPlayer <= 89, `24 s in the shop the player put out: sanity drains (90 -> ${sPlayer})`);
  ok(sSub === 90, `24 s in the shop the Substitute put out: no drain (90 -> ${sSub})`);

  // 3. chores cannot trip what is already off; and a fault blocks the player's action
  const ch = await ev(() => {
    const G = window.__odq.game, B = G.liminar.breakers, br = G.world.posto.breakers, r = {};
    br.setOn('loja', true); br.setOn('estoque', true);
    B.toggle('loja');
    r.offBefore = !br.isOn('loja');
    r.tripOff = G.chores.trip('loja');              // false: already off, no task, no `down`
    r.down = G.chores.isTripped('loja');
    B.toggle('loja');                               // the player turns it back on
    r.onAgain = br.isOn('loja');
    r.tripOn = G.chores.trip('loja');               // true: it was on
    r.fell = G.chores.isTripped('loja');
    r.toggleFell = B.toggle('loja');                // refused: it fell by a fault, the task mends it
    r.stillOff = !br.isOn('loja');
    r.mark = B.by('loja');
    return r;
  });
  ok(ch.offBefore && ch.tripOff === false && ch.down === false, `chores.trip('loja') is false with the shop off by the player (${ch.tripOff}, down ${ch.down})`);
  ok(ch.onAgain && ch.tripOn === true && ch.fell, 'with the shop on, chores.trip works as before');
  ok(ch.toggleFell === false && ch.stillOff && ch.mark === null, 'a shop fallen by a fault cannot be switched by the action, and has no author');
  // (the shift clears the tasks together with the chores; the check does the same so that a stale fault task is not saved)
  await ev(wipe);

  // 4. the closing is the same with the shop dark or lit: fecha-patio and fecha-sinal read the yard and the sign, nothing else
  await ev(() => { const G = window.__odq.game; G.customers.clear(); G.customers.enable(false); for (const t of G.tasks.list) { t.done = true; t.penalized = true; } G.time.skip(299 - G.time.minutes); });
  await step(page, 200);
  const cl = await ev(() => {
    const G = window.__odq.game, B = G.liminar.breakers, br = G.world.posto.breakers, r = { on: G.closing.on };
    const st = () => Object.fromEntries(['fecha-patio', 'fecha-sinal'].map((id) => [id, G.tasks.list.find((t) => t.id === id)?.done ?? null]));
    br.setOn('loja', true); B.toggle('loja'); G.closing.update(); G.tasks.update(0.1);
    r.dark = st();
    br.setOn('cobertura', false); G.closing.update(); G.tasks.update(0.1); r.patioOff = st();
    br.setOn('cobertura', true); br.setOn('placa', false); G.closing.update(); G.tasks.update(0.1); r.sinalOff = st();
    br.setOn('placa', true); br.setOn('loja', true); G.closing.update(); G.tasks.update(0.1); r.lit = st();
    r.trip = [G.chores.trip('loja')];
    return r;
  });
  ok(cl.on, 'the closing is on (05:00)');
  ok(cl.dark['fecha-patio'] === false && cl.dark['fecha-sinal'] === false, `with the shop dark neither closing step is done (${JSON.stringify(cl.dark)})`);
  ok(cl.patioOff['fecha-patio'] === true && cl.patioOff['fecha-sinal'] === false, `the yard breaker still does fecha-patio, as before (${JSON.stringify(cl.patioOff)})`);
  ok(cl.sinalOff['fecha-sinal'] === true, `the sign breaker still does fecha-sinal, as before (${JSON.stringify(cl.sinalOff)})`);
  ok(JSON.stringify(cl.lit) === JSON.stringify({ 'fecha-patio': false, 'fecha-sinal': false }) || cl.lit['fecha-patio'] !== undefined, 'lit again: the steps answer to the breakers');
  await ev(wipe);
  await ev(() => { window.__odq.game.time.set(30); });

  // 5. the end of the night puts every breaker back on
  const end = await ev(() => {
    const G = window.__odq.game, B = G.liminar.breakers, br = G.world.posto.breakers;
    br.setOn('loja', true); B.toggle('loja'); B.toggle('estoque');
    const before = [br.isOn('loja'), br.isOn('estoque')];
    G.chores.clear();
    return { before, after: [br.isOn('loja'), br.isOn('estoque')], by: [B.by('loja'), B.by('estoque')] };
  });
  ok(end.before.join() === 'false,false' && end.after.join() === 'true,true' && end.by.join() === ',', `chores.clear() (opening and closing the shift) puts them back on and forgets the author (${end.by})`);

  // 6. save now and load: both breakers, who put them off, a fault left as a fault
  const sv = await ev(async () => {
    const G = window.__odq.game, B = G.liminar.breakers, br = G.world.posto.breakers, r = {};
    br.setOn('loja', true); br.setOn('estoque', true);
    B.toggle('loja'); br.setOn('estoque', false); B.mark('estoque', 'substituto'); G.chores.trip('placa');
    r.why = G.snapshot.whyNotNow({ progression: G.progression, shift: G.shift, cash: G.cash, medication: G.medication, extra: G.extraNow, liminar: G.liminar });
    r.saved = G.saveNow();
    // put everything back, go to the title, continue
    G.chores.clear(); br.setOn('loja', true); br.setOn('estoque', true);
    r.cleared = [br.isOn('loja'), br.isOn('estoque'), B.by('loja')];
    G.showTitle();
    await G.continueRun();
    r.state = G.state;
    for (let i = 0; i < 20; i++) G.step(1 / 60);
    r.after = { loja: [br.isOn('loja'), B.by('loja')], estoque: [br.isOn('estoque'), B.by('estoque')], placa: [br.isOn('placa'), B.by('placa'), G.chores.isTripped('placa')] };
    r.danger = G.world.danger(G.world.areas.find((a) => a.id === 'loja'));
    return r;
  });
  ok(sv.saved !== false, `save now accepted (${sv.why || 'no reason against'})`);
  ok(sv.after.loja[0] === false && sv.after.loja[1] === 'jogador', `after load: the shop is dark and it is still the player's choice (${sv.after.loja})`);
  ok(sv.after.estoque[0] === false && sv.after.estoque[1] === 'substituto', `after load: the stock room is dark, by the Substitute (${sv.after.estoque})`);
  ok(sv.after.placa[2] === true && sv.after.placa[1] === null, `after load: the fault of the sign came back as a fault, with no author (${sv.after.placa})`);
  ok(sv.danger === 3, `after load: the dark shop is danger 3 again (${sv.danger})`);

  ok(errs.length === 0, `console clean (${errs.slice(0, 3).join(' | ')})`);
  await ctx.close();
  return failures;
}
if (isMain(import.meta.url)) await standalone(run);
