// The Voice of the intercom (systems/liminar/voice.js, systems/events/voz-*.js), seen in the real game: the four calls of the calendar (nights 11,
// 14, 16, 22). The three premieres are false and each errs one detail; night 14 is true and errs none. CONFERIR holds the line 40 s (and it drops
// when nobody comes back); obeying a false call sends the player where it said and costs what the design says; night 22, obeyed, arms the door it
// names; "save now" during a call is allowed and the call starts again from its beginning. The intercom is a piece of the station from week 2.
//   PLAYWRIGHT_CORE=<playwright-core> LOOK=1998 node tools/liminar-voz.mjs        (KIND=mobile for the phone; SHOTS=<folder> keeps screenshots)
import path from 'node:path';
import { reporter, openGame, step, standalone, isMain } from './liminar-lib.mjs';

const SHOTS = process.env.SHOTS || '';

export async function run({ browser, base }) {
  const { ok, failures } = reporter('voz');
  const kind = process.env.KIND || 'desktop';
  const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(1800); await page.screenshot({ path: path.join(SHOTS, `liminar-voz-${name}${kind === 'mobile' ? '-celular' : ''}.png`) }); } };
  const allErrs = [];

  /** Opens night `day`, sets sanity and the clock, and steps until the night's call rings (at most `cap` real seconds). */
  async function ringing(day, { minute, sanity = 70, before, early } = {}) {
    const { page, errs, ctx } = await openGame(browser, base, { day, seed: 1 });
    allErrs.push(errs);
    const ev = (fn, arg) => page.evaluate(fn, arg);
    if (early) await ev(early);
    // every babble the game asks for, with its seed (the same person must sound the same: one seed for all the lines of a call)
    await ev(() => { const A = window.__odq.game.liminar.ctx.audioSys, raw = A.babble.bind(A); window.__babble = []; A.babble = (seed, text, o) => { window.__babble.push({ seed, text }); return raw(seed, text, o); }; });
    // (the night's event scripts load when the plan is made at 00:00: one real pause lets the imports land before the loop below, which never yields)
    await ev(() => { const G = window.__odq.game; G.time.set(1); for (let i = 0; i < 30; i++) G.step(1 / 60); });
    await page.waitForTimeout(400);
    await ev(([m, s]) => { const G = window.__odq.game; G.sanity.add(s - G.sanity.value); G.time.set(m); G.entity.S.state = 'ausente'; }, [minute, sanity]);
    if (before) await ev(before);
    const r = await ev(() => {
      const G = window.__odq.game, V = G.liminar.voice;
      for (let i = 0; i < 60 * 60; i++) { G.step(1 / 60); const d = V.describe(); if (d.chamada && (d.chamada.tocando || G.narrative.extraRinging)) break; }
      return V.describe();
    });
    return { page, ctx, ev, d: r, errs };
  }
  const advance = (page) => page.evaluate(() => {
    const G = window.__odq.game, dlg = document.getElementById('dlg');
    for (let i = 0; i < 40 && G.ui.dialogueOpen; i++) dlg.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    return G.ui.dialogueOpen;
  });
  const cells = (page) => page.evaluate(() => [...document.querySelectorAll('#modal [data-cell]')].map((c) => c.textContent.trim()));
  const modalText = (page) => page.evaluate(() => document.getElementById('modal')?.textContent || '');
  const pick = (page, t) => page.evaluate((t) => { const c = [...document.querySelectorAll('#modal [data-cell]')].find((x) => x.textContent.trim().startsWith(t)); if (!c) return false; const r = c.getBoundingClientRect(); c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); return true; }, t);
  const tap = (page, id) => page.evaluate((id) => { const t = window.__odq.game.interaction.targets.get(id); if (!t || !t.enabled()) return false; t.tap(); return true; }, id);
  /** The words the game shows for today's day and the hour now (to tell a right detail from a wrong one). */
  const truth = (page) => page.evaluate(() => {
    const G = window.__odq.game, TX = G.data.liminar.voz, m = G.time.minutes, h = Math.floor(m / 60), H = TX.horas;
    return { dia: TX.dias[G.progression.calendar().dia], horas: [m % 60 >= 30 ? `quase ${H[h + 1]}` : (h === 0 ? 'meia-noite e pouco' : `${H[h]} e pouco`)], hora: m };
  });
  /** The seeds of the babble of the call's lines (the dialogue only), and the seed the person has. */
  const callSeeds = (page) => page.evaluate(() => {
    const G = window.__odq.game, n = G.liminar.voice.describe().noite, lines = n.linhas || [];
    return { seeds: [...new Set(window.__babble.filter((b) => lines.includes(b.text)).map((b) => b.seed))], heard: window.__babble.filter((b) => lines.includes(b.text)).length, n: lines.length, own: G.data.liminar.voz.semente[n.voz] };
  });
  const look = (page, x, z, yaw, pitch = -0.05) => page.evaluate(([x, z, yaw, pitch]) => { const G = window.__odq.game; Object.assign(G.player.st, { x, z, yaw, pitch }); for (let i = 0; i < 3; i++) G.step(1 / 60); }, [x, z, yaw, pitch]);

  // ---- 1. night 11: the manager, false, on the intercom; the detail is the day; CONFERIR, come back, IR AGORA, the stock room costs 3
  {
    const { page, ctx, ev, d } = await ringing(11, { minute: 80 });
    ok(d.interfone.visivel === true, 'week 2: the intercom stands on the pump island');
    ok(d.noite?.voz === 'gerente' && d.noite.verdadeira === false && d.noite.estreia && d.noite.aparelho === 'interfone', `night 11: the manager's premiere, false, on the intercom (${JSON.stringify(d.noite && { v: d.noite.voz, t: d.noite.verdadeira, a: d.noite.aparelho })})`);
    ok(d.chamada?.tocando === true, `at 01:30 the intercom rings (state ${d.noite?.estado}, why ${d.porque})`);
    const sfx = await ev(() => window.__odq.game.interaction.targets.get('liminar-interfone').label().text);
    ok(sfx === 'Atender o interfone', `the intercom says what E does (${sfx})`);
    await look(page, 12.35, -6.55, 0, 0.12);
    await shot(page, 'interfone-tocando');
    ok(await tap(page, 'liminar-interfone'), 'E answers the intercom');
    await ev(() => window.__odq.advance(150));      // (the dialogue types its line on the game's steps; with a modal open nothing else moves)
    await shot(page, 'dialogo');
    const said = await ev(() => window.__odq.game.liminar.voice.describe().noite);
    const tr = await truth(page);
    ok(said.dito?.errado === true && said.dito.detalhe === 'dia' && said.dito.valor !== tr.dia, `the false call errs the day: says "${said.dito?.valor}", the clipboard says "${tr.dia}"`);
    ok(said.linhas.some((l) => l.includes(`Hoje é ${said.dito.valor}`)) && said.linhas.some((l) => /estoque/.test(l)), `the words: ${said.linhas.join(' / ')}`);
    await advance(page);
    const sd1 = await callSeeds(page);
    ok(sd1.heard === sd1.n && sd1.seeds.length === 1 && sd1.seeds[0] === sd1.own, `the manager sounds the same in every line: one babble seed (${JSON.stringify(sd1)})`);
    let cs = await cells(page), mt = await modalText(page);
    ok(cs.join('|') === 'IR AGORA|CONFERIR|DESLIGAR', `the menu after the dialogue (${cs.join(' | ')})`);
    ok(mt.includes('Confira o dia e a hora antes de ir.'), 'the first call carries the one-line lesson');
    await shot(page, 'menu');
    await pick(page, 'CONFERIR');
    const h = await ev(() => { const G = window.__odq.game; for (let i = 0; i < 60 * 30; i++) G.step(1 / 60); return { d: G.liminar.voice.describe(), lab: G.interaction.targets.get('liminar-interfone').label().text, modal: G.ui.modalOpen }; });
    ok(h.d.chamada?.espera === true && !h.modal && h.lab === 'Voltar ao interfone', `CONFERIR: 30 s later the line is still open and the intercom says "${h.lab}"`);
    ok(await tap(page, 'liminar-interfone'), 'coming back to the intercom');
    cs = await cells(page);
    ok(cs.join('|') === 'IR AGORA|DESLIGAR', `back at the device: the menu again, without CONFERIR (${cs.join(' | ')})`);
    const s0 = await ev(() => window.__odq.game.sanity.value);
    await pick(page, 'IR AGORA');
    const o = await ev(() => { const G = window.__odq.game; G.step(1 / 60); return G.liminar.voice.describe(); });
    ok(o.noite.estado === 'done' && o.noite.escolha === 'ir' && o.obediencia?.areas?.includes('estoque'), `IR AGORA: the call ends and the stock room is where it sent (${JSON.stringify(o.obediencia)})`);
    const arr = await ev(() => { const G = window.__odq.game; Object.assign(G.player.st, { x: 13, z: 16 }); for (let i = 0; i < 10; i++) G.step(1 / 60); return { s: G.sanity.value, d: G.liminar.voice.describe() }; });
    ok(arr.d.obedeceu && Math.round(s0 - arr.s) >= 3, `in the stock room: nothing there, sanity ${s0} -> ${arr.s}`);
    await shot(page, 'estoque-nada');
    const ev0 = await ev(() => window.__odq.game.events.active);
    ok(ev0 === null, `the event of the call is over (${ev0})`);
    await ctx.close();
  }

  // ---- 2. night 14: the first true call, on the office phone; it errs nothing and warns of the blackout; staying in the shop pays
  {
    const { page, ctx, ev, d } = await ringing(14, {
      minute: 80,
      early: () => { // as if night 11 had been played; and the sign's event (it waits for the player to go and look, and this check keeps him in the shop) seen before
        const G = window.__odq.game; G.progression.flag('liminar:voz-dica'); G.progression.seen('a-placa');
        G.events.schedule({ day: 14, seed: G.progression.st.seed, tutorialDone: true });
      },
    });
    ok(d.noite?.verdadeira === true && d.noite.aparelho === 'telefone', `night 14: true, on the office phone (${JSON.stringify(d.noite && { t: d.noite.verdadeira, a: d.noite.aparelho, why: d.porque })})`);
    const rang = await ev(() => window.__odq.game.narrative.extraRinging);
    ok(rang, 'the office phone rings');
    await ev(() => { const G = window.__odq.game; Object.assign(G.player.st, { x: 5, z: 16 }); });
    ok(await tap(page, 'telefone'), 'E answers the phone');
    const said = await ev(() => window.__odq.game.liminar.voice.describe().noite);
    const tr = await truth(page);
    const right = said.dito?.detalhe === 'dia' ? said.dito.valor === tr.dia : tr.horas.includes(said.dito?.valor);
    ok(said.dito?.errado === false && right && said.dito.fato === 'apagao', `the true call errs nothing (${said.dito?.detalhe} "${said.dito?.valor}", the game: ${tr.dia} / ${tr.horas}) and warns of the blackout`);
    ok(said.linhas.some((l) => /cobertura vai apagar/.test(l)), `the words: ${said.linhas.join(' / ')}`);
    await advance(page);
    const sd2 = await callSeeds(page);
    ok(sd2.heard === sd2.n && sd2.seeds.length === 1 && sd2.seeds[0] === sd2.own && sd2.own === 77, `the manager of night 14 has the voice of night 11 (${JSON.stringify(sd2)})`);
    ok(!(await modalText(page)).includes('Confira o dia'), 'the lesson line is only on the first call ever');
    await pick(page, 'IR AGORA');
    const s0 = await ev(() => window.__odq.game.sanity.value);
    const bo = await ev(() => {
      const G = window.__odq.game; Object.assign(G.player.st, { x: 9, z: 7 });
      let seen = null; const trail = [];
      for (let i = 0; i < 60 * 300 && !seen; i++) { G.step(1 / 60); Object.assign(G.player.st, { x: 9, z: 7 }); if (G.events.active === 'apagao-cobertura') seen = G.time.minutes; if (i % 600 === 0) trail.push(`${Math.round(G.time.minutes)}:${G.events.active}:${G.events.state.hold}:${G.ui.modalOpen}`); }
      window.__vozTrail = trail;
      for (let i = 0; i < 5; i++) G.step(1 / 60);
      return { seen, s: G.sanity.value, d: G.liminar.voice.describe() };
    });
    ok(bo.seen !== null && bo.d.obedeceu?.fato === 'apagao', `the blackout came at ${bo.seen && Math.round(bo.seen)} min with the player in the shop: the warning paid (${JSON.stringify(bo.d.obedeceu)})`);
    ok(bo.s - s0 >= 3, `sanity ${s0} -> ${bo.s}`);
    if (bo.seen === null) console.log('      trail', await ev(() => window.__vozTrail.join(' ')), JSON.stringify(bo.d.noite.cumprida), JSON.stringify(bo.d.log));
    // the blackout comes once: whoever started it (the plan, or the Voice by events.trigger), it does not run again from the plan until 04:00
    const once = await ev(() => {
      const G = window.__odq.game; let starts = 1, prev = G.events.active;
      for (let i = 0; i < 60 * 260 && G.time.minutes < 240; i++) { G.step(1 / 60); const a = G.events.active; if (a === 'apagao-cobertura' && prev !== a) starts++; prev = a; }
      return { starts, t: G.time.minutes, plan: G.events.plan.filter((p) => p.id === 'apagao-cobertura').length, byVoice: G.liminar.voice.describe().log.some((l) => l.includes('o apagão que a voz avisou')) };
    });
    ok(once.starts === 1 && once.plan === 0 && once.t >= 200, `the blackout ran once until ${Math.round(once.t)} min, ${once.byVoice ? 'started by the Voice' : 'started by the plan'}; no entry left in the plan (${JSON.stringify(once)})`);
    await ctx.close();
  }

  // ---- 2b. night 14, the sign's event still to come (it waits for the player and may hold the event system until 05:45): the blackout is
  //          not promised, and the true call says another real fact; with the sign's event on, the Voice does not ring at all
  {
    const { page, ctx, ev, d } = await ringing(14, { minute: 80, early: () => window.__odq.game.progression.flag('liminar:voz-dica') });
    const pend = await ev(() => { const G = window.__odq.game; return { plan: G.events.plan.some((p) => p.id === 'a-placa'), seen: G.progression.hasSeen('a-placa'), active: G.events.active }; });
    if (d.chamada) {
      ok(pend.plan && !pend.seen && d.podeApagao === false, `the sign's event pending (${JSON.stringify(pend)}): the blackout cannot be promised`);
      await ev(() => { const G = window.__odq.game; Object.assign(G.player.st, { x: 5, z: 16 }); });
      ok(await tap(page, 'telefone'), 'E answers the phone');
      const n = await ev(() => window.__odq.game.liminar.voice.describe().noite);
      ok(n.dito?.errado === false && n.dito.fato !== 'apagao' && !n.linhas.some((l) => /cobertura/.test(l)), `the true call says another fact: ${n.dito?.fato} (${n.linhas.join(' / ')})`);
      await advance(page); await pick(page, 'DESLIGAR');
    } else ok(pend.active === 'a-placa' && d.porque === 'evento', `the sign's event on: the Voice waits and promises nothing (${JSON.stringify(pend)} ${d.porque})`);
    const act = await ev(() => { const G = window.__odq.game; G.events.trigger('a-placa'); return { active: G.events.active, can: G.liminar.voice.describe().podeApagao }; });
    ok(act.active === 'a-placa' && act.can === false, `with the sign's event on, the blackout cannot be promised either (${JSON.stringify(act)})`);
    await ctx.close();
  }

  // ---- 2c. the wrong hour stays wrong over the whole check: for every minute of the window and both draws, the hour said is two hours or more
  //          away from the clock from the call to the end of CONFERIR and the walk back
  {
    const { page, ctx, errs } = await openGame(browser, base, { day: 16, seed: 1 });
    allErrs.push(errs);
    const r = await page.evaluate(() => {
      const V = window.__odq.game.liminar.voice, span = V.checkMinutes, bad = []; let worst = 1e9;
      for (let m = 90; m <= 270; m++) for (const pick of [0.2, 0.8]) {
        const w = V.wrongHourAt(m, pick);
        for (let t = m; t <= m + span; t += 1) { const gap = Math.abs(w.centro - t); worst = Math.min(worst, gap); if (gap < 100) bad.push(`${m}/${pick}: ${w.hora} at ${t}`); }
      }
      return { span: Math.round(span), worst: Math.round(worst), bad: bad.slice(0, 4), at179: [V.wrongHourAt(179, 0.2).hora, V.wrongHourAt(179, 0.8).hora] };
    });
    ok(r.bad.length === 0, `the wrong hour is never within 100 min of the clock over the ${r.span} min of the check (closest ${r.worst} min; at 02:59 it says "${r.at179.join('" or "')}") ${r.bad.join('; ')}`);
    await ctx.close();
  }

  // ---- 3. night 16: the sister, false, on the intercom; the detail is the hour; desktop: CONFERIR and nobody comes back (the line drops);
  //         phone: IR AGORA to the parking lot (-6, the Sun's attention +1)
  {
    const { page, ctx, ev, d } = await ringing(16, { minute: 140, sanity: 70, before: () => window.__odq.game.progression.seen('rafael-volta') });
    ok(d.noite?.voz === 'irma' && d.noite.verdadeira === false && d.chamada?.tocando, `night 16: the sister's premiere, false, ringing (${d.noite?.voz} ${d.porque})`);
    ok(await tap(page, 'liminar-interfone'), 'E answers');
    const said = await ev(() => window.__odq.game.liminar.voice.describe().noite);
    const tr = await truth(page);
    ok(said.dito?.errado === true && said.dito.detalhe === 'hora' && !tr.horas.includes(said.dito.valor), `the false call errs the hour: says "${said.dito?.valor}" at ${Math.floor(tr.hora / 60)}:${String(Math.floor(tr.hora % 60)).padStart(2, '0')}`);
    await advance(page);
    const sd3b = await callSeeds(page);
    ok(sd3b.heard === sd3b.n && sd3b.seeds.length === 1 && sd3b.seeds[0] === sd3b.own && sd3b.own !== (await ev(() => window.__odq.game.data.liminar.voz.semente.gerente)), `the sister has one voice of her own (${JSON.stringify(sd3b)})`);
    // the whole check: the line open until its last second, the clock read at the end; the hour said is still wrong
    await pick(page, 'CONFERIR');
    const end = await ev(() => { const G = window.__odq.game; for (let i = 0; i < 60 * 39; i++) G.step(1 / 60); return { d: G.liminar.voice.describe(), m: G.time.minutes }; });
    const tr2 = await truth(page);
    ok(end.d.chamada?.espera === true && !tr2.horas.includes(said.dito.valor) && Math.abs(said.dito.centro - end.m) >= 100, `at the end of CONFERIR (${Math.floor(end.m / 60)}:${String(Math.floor(end.m % 60)).padStart(2, '0')}, the clock says "${tr2.horas[0]}") "${said.dito.valor}" is still wrong, ${Math.round(Math.abs(said.dito.centro - end.m))} min off`);
    if (kind !== 'mobile') {
      const dr = await ev(() => { const G = window.__odq.game; for (let i = 0; i < 60 * 3; i++) G.step(1 / 60); return G.liminar.voice.describe(); });
      ok(dr.noite.estado === 'done' && dr.noite.escolha === 'caiu' && !dr.chamada, `nobody came back in 40 s: the line dropped (${dr.noite.escolha})`);
    } else {
      ok(await tap(page, 'liminar-interfone'), 'back at the intercom in the last second');
      await pick(page, 'IR AGORA');
      const a0 = await ev(() => { const G = window.__odq.game; return { s: G.sanity.value, t: G.progression.ties?.get ? G.progression.ties.get('sol') : G.liminar.threats.attentionTonight }; });
      const arr = await ev(() => { const G = window.__odq.game; Object.assign(G.player.st, { x: -12, z: 0 }); for (let i = 0; i < 10; i++) G.step(1 / 60); return { s: G.sanity.value, att: G.liminar.threats.attentionTonight, d: G.liminar.voice.describe() }; });
      ok(arr.d.obedeceu?.voz === 'irma' && Math.round(a0.s - arr.s) >= 6 && arr.att >= 1, `the parking lot: nobody, sanity ${a0.s} -> ${arr.s}, the Sun's attention tonight ${arr.att}`);
    }
    await ctx.close();
  }

  // ---- 4. night 22: Heitor's own voice, false (a pump that is not there), on the office phone; obeyed, it arms the door it names
  {
    const { page, ctx, ev, d } = await ringing(22, {
      minute: 80,
      before: () => { // the spaces are other parts: if none of the three doors is built yet, a stand-in takes its place (it only has to be armable)
        const G = window.__odq.game, S = G.liminar.spaces;
        if (!['d', 'b', 'a'].some((id) => S.get(id))) S.register({ id: 'd', kind: 'lugar', hidesCameras: true, enter() {}, exit() {} });
        G.customers.nightRecurring.push(...G.liminar.ctx.data.cast.recorrentes.map((r) => r.nome));      // (the S4 guard: tonight's regulars count as come)
      },
    });
    ok(d.noite?.voz === 'heitor' && d.noite.verdadeira === false && d.noite.aparelho === 'telefone', `night 22: Heitor's own voice, false, on the phone (${d.noite?.voz} ${d.porque})`);
    const plan = await ev(() => window.__odq.game.liminar.plan);
    ok(plan.soVoz === true, 'night 22 is the night of the Voice alone (the plan of the base)');
    await ev(() => { const G = window.__odq.game; Object.assign(G.player.st, { x: 5, z: 16 }); });
    ok(await tap(page, 'telefone'), 'E answers the phone');
    const said = await ev(() => window.__odq.game.liminar.voice.describe().noite);
    ok(said.dito?.errado === true && said.dito.detalhe === 'bomba' && /cinco|seis/.test(said.dito.valor) && said.promessa?.esp, `the false call names a pump that is not there ("${said.dito?.valor}") and a door (${said.promessa?.esp}): ${said.linhas.join(' / ')}`);
    await advance(page);
    await pick(page, 'IR AGORA');
    const arm = await ev(() => {
      const G = window.__odq.game, V = G.liminar.voice, o = V.describe().obediencia, P = { d: [18, 6], b: [13, 16], a: [22.5, 17] }[o.esp];
      Object.assign(G.player.st, { x: P[0], z: P[1] }); for (let i = 0; i < 10; i++) G.step(1 / 60);
      return { esp: o.esp, armed: G.liminar.spaces.isArmed(o.esp), by: G.liminar.spaces.describe().armados, d: V.describe() };
    });
    ok(arm.armed && arm.by.some((a) => a.id === arm.esp && a.por === 'voz'), `at the door it named (${arm.esp}) the space is armed by the Voice (${JSON.stringify(arm.by)}; ${arm.d.log.slice(-1)})`);
    await ctx.close();
  }

  // ---- 5. "save now" while the intercom rings: allowed, and after loading the call rings again from its beginning
  {
    const { page, ctx, ev, d } = await ringing(11, { minute: 80 });
    ok(d.chamada?.tocando, 'night 11 again: ringing');
    const sv = await ev(async () => {
      const G = window.__odq.game, r = {};
      r.why = G.snapshot.whyNotNow({ progression: G.progression, shift: G.shift, cash: G.cash, medication: G.medication, extra: G.extraNow, liminar: G.liminar });
      r.saved = G.saveNow();
      G.showTitle(); await G.continueRun();
      r.state = G.state; r.after = G.liminar.voice.describe();
      for (let i = 0; i < 60 * 40; i++) { G.step(1 / 60); if (G.liminar.voice.describe().chamada?.tocando) break; }
      r.again = G.liminar.voice.describe();
      return r;
    });
    ok(sv.why === null && sv.saved !== false, `save now during the call is allowed (${sv.why})`);
    ok(sv.after.noite?.estado === 'wait' && sv.again.chamada?.tocando === true, `after loading, the call starts again from the beginning (${sv.after.noite?.estado} -> ringing ${sv.again.chamada?.tocando}; why ${sv.again.porque})`);
    await ctx.close();
  }

  // ---- 6. week 1 never sees the intercom; the plan has no Voice before night 11
  {
    const { page, ctx } = await openGame(browser, base, { day: 3, seed: 1 });
    const w1 = await page.evaluate(() => { const G = window.__odq.game; return { vis: G.liminar.voice.describe().interfone.visivel, plan: G.liminar.plan.voz, col: G.world.colliders.find((c) => c.id === 'liminar-interfone')?.enabled }; });
    ok(w1.vis === false && w1.plan === null && w1.col === false, `week 1: no intercom, no collider, no Voice (${JSON.stringify(w1)})`);
    await ctx.close();
  }

  // ---- 7. the two pictures: the 1998 mode draws the procedural intercom; the new one fetches the model and swaps it in by visibility; back in 1998
  //         the picture is the same, pixel for pixel (no game time passes between the two 1998 pictures)
  {
    const { page, ctx, errs } = await openGame(browser, base, { day: 11, seed: 1 });
    allErrs.push(errs);
    await page.evaluate(() => { const G = window.__odq.game; G.time.set(30); Object.assign(G.player.st, { x: 12.35, z: -5.9, yaw: 0, pitch: 0.06 }); window.__odq.advance(3); });
    // the part of the screen the intercom covers (the interface has its own little animations elsewhere, which move without the game's time)
    const clip = await page.evaluate(() => {
      const R = window.__odq.render, T = R.THREE, bb = new T.Box3().setFromObject(window.__odq.game.liminar.voice.intercom.old), c = R.renderer.domElement.getBoundingClientRect(), xs = [], ys = [];
      for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) { const v = new T.Vector3(x, y, z).project(R.camera); xs.push((v.x + 1) / 2 * c.width); ys.push((1 - v.y) / 2 * c.height); }
      const x0 = Math.max(0, Math.min(...xs) - 30), y0 = Math.max(0, Math.min(...ys) - 30);
      return { x: Math.floor(x0), y: Math.floor(y0), width: Math.floor(Math.min(c.width, Math.max(...xs) + 30) - x0), height: Math.floor(Math.min(c.height, Math.max(...ys) + 30) - y0) };
    });
    // only the canvas: the interface over it (the night's banner, the hints) fades by the real clock, so it is hidden for the two pictures compared
    const frame = async () => {
      const id = await page.addStyleTag({ content: 'body *:not(#app):not(#c) { visibility: hidden !important; } #app, #c { visibility: visible !important; }' });
      await page.evaluate(() => window.__odq.advance(0)); await page.waitForTimeout(250);
      const png = await page.screenshot({ clip });
      await id.evaluate((el) => el.remove());
      return png;
    };
    const m0 = await page.evaluate(() => window.__odq.render.mode);
    const a = await frame();
    const sw = await page.evaluate(async () => {
      const G = window.__odq.game, I = G.liminar.voice.intercom;
      G.setLookMode('novo', false);
      const st = await I.loadModel();
      window.__odq.advance(0);
      return { st, old: I.old.visible, modern: I.modern.visible, meshes: I.modern.children.length, tris: I.modern.children.reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0) };
    });
    ok(sw.st === 'pronto' && sw.modern && !sw.old && sw.meshes > 0, `the new picture fetches the model and swaps it in (${JSON.stringify(sw)})`);
    ok(sw.tris <= 900, `the model is light: ${Math.round(sw.tris)} triangles`);
    await page.waitForTimeout(600);
    await page.evaluate(() => window.__odq.advance(0));
    await shot(page, 'interfone-novo');
    const back = await page.evaluate(() => { const G = window.__odq.game, I = G.liminar.voice.intercom; G.setLookMode('1998', false); window.__odq.advance(0); return { old: I.old.visible, modern: I.modern.visible }; });
    const c = await frame();
    ok(back.old && !back.modern, 'back in the 1998 mode the procedural intercom is drawn again');
    ok(m0 !== '1998' || Buffer.compare(a, c) === 0, `1998 -> new -> 1998: the same picture of the intercom, pixel for pixel (${m0}; ${clip.width}x${clip.height})`);
    await shot(page, 'interfone-1998');
    await ctx.close();
  }

  const errs = allErrs.flat();
  ok(errs.length === 0, `console clean (${errs.slice(0, 3).join(' | ')})`);
  return failures;
}
if (isMain(import.meta.url)) await standalone(run);
