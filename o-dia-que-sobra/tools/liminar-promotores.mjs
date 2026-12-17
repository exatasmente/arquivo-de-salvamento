// The cutouts of the promotion (the liminal expansion, part 2; design 5): what the design asks this check to prove, on the desktop and on the phone.
//   - the rack from night 17 (three tarps), how many leave a night (week 4: two, never more than three out), the premiere of night 18 by its event;
//   - looked at, a cutout does not jump; looked away from, with the light on, it jumps one stop, with the rustle; the shop put out stops it; the
//     Sun hunting stops it; the camera showing it does not;
//   - at the counter: the scanner stops (and the till and the fuel do not), the card on the register, +1 of attention after 20 minutes, and the line
//     of a customer who does not exist does not leave the list without being settled;
//   - picked up (slow, no running), let go on the floor, picked again, given back to the rack: it sleeps there, facing the wall;
//   - the next night: one stop further; "save now" in the middle of the trail and with a board in the hands.
//   node tools/liminar-promotores.mjs        (PLAYWRIGHT_CORE, LOOK=1998 without a GPU; KIND=desktop|mobile, both by default)
import { reporter, openGame, step, standalone, isMain } from './liminar-lib.mjs';

/** Helpers put in the page once: a quiet night (no events, no Sun, no faults, no customers), where the player stands and looks, a primed board. */
function helpers() {
  const G = window.__odq.game, P = G.liminar.promoters;
  window.__sfx = [];
  G.bus.on('sfx', (n, o) => window.__sfx.push({ n, pos: o?.pos || null }));
  window.__T = {
    G, P,
    quiet() {
      G.events.reset(); G.liminar.threats.beginNight();
      G.entity.reset(); G.entity.S.cool = 1e9;
      G.chores.clear(); G.customers.clear(); G.customers.enable(false);
      for (const id of G.world.posto.lampIds || []) G.world.posto.setBurnt(id, false);
    },
    at(x, z, yawDeg, pitchDeg = 0) { G.player.place({ x, z }, yawDeg * Math.PI / 180); G.player.st.pitch = pitchDeg * Math.PI / 180; },
    need() { const L = G.liminar; return 90 - 12 * ((L.plan.week || 4) - 2); },
    prime(t, k) { P.force(t, k); P.state.c[t].timer = window.__T.need() - 0.4; },
    run(sec) { for (let i = 0; i < Math.round(sec * 60); i++) G.step(1 / 60); },
    stop: (t) => P.state.c[t].parada,
  };
}

export async function run({ browser, base }) {
  const { ok, failures } = reporter('promotores');
  const kinds = process.env.KIND ? [process.env.KIND] : ['desktop', 'mobile'];
  for (const kind of kinds) {
    const tag = `[${kind}] `;
    // ------------------------------------------------------------------ night 17: the rack, three tarps, nothing out; the beat of the open storeroom
    {
      const { page, errs, ctx } = await openGame(browser, base, { kind, day: 17, seed: 3 });
      await page.evaluate(helpers);
      await step(page, 10);
      const r = await page.evaluate(() => {
        const { G, P, at, run, quiet } = window.__T, d = P.describe();
        const covered = P.rack.rack.slots.map((s) => s.state);
        quiet(); G.world.setDoor('porta-deposito', 1);
        at(22.2, 15.6, 0); G.time.set(185); G.events.trigger('recortes-lonas'); run(0.3);
        const ev = G.events.active;
        at(22.2, 16.6, 180, -6); run(3);
        return { on: d.ligado, active: d.ativo, covered, out: Object.values(d.recortes).filter((c) => c.visivel).length, ev, seen: G.progression.hasSeen('recortes-lonas') };
      });
      ok(r.on && !r.active, `${tag}night 17: the rack stands, nothing moves (${r.on}, ${r.active})`);
      ok(r.covered.every((s) => s === 'coberto') && r.out === 0, `${tag}night 17: three tarps, no board out (${r.covered})`);
      ok(r.ev === 'recortes-lonas' && r.seen, `${tag}night 17: the beat runs and is seen when the rack is looked at (${r.ev}, ${r.seen})`);
      ok(errs.length === 0, `${tag}night 17: console clean (${errs.slice(0, 2).join(' | ')})`);
      await ctx.close();
    }
    // ------------------------------------------------------------------ night 18: the premiere waits for its event, then the first board leaves; the one-line hint
    {
      const { page, errs, ctx } = await openGame(browser, base, { kind, day: 18, seed: 3 });
      await page.evaluate(helpers);
      const r = await page.evaluate(() => {
        const { G, P, at, run, quiet } = window.__T; quiet();
        const t = P.state.leaving[0], out = {};
        out.leaving = [...P.state.leaving]; out.gate = P.state.gate;
        at(11, 17, 90); P.state.c[t].timer = 999; run(2);                     // facing away, light on, the clock long full: the gate holds it
        out.held = P.state.c[t].parada;
        // by itself, at 04:00 (the night's plan drawn again, as the shift opens it; the night's other story event, 01:30, counted as already seen)
        G.progression.seen('figura-vaga'); G.events.reset(); G.time.set(239.9); G.events.schedule({ day: 18, seed: G.progression.st.seed, tutorialDone: true });
        out.others = [];
        for (let i = 0; i < 60 * 900 && G.time.minutes < 300 && G.events.active !== 'promotor-primeiro'; i++) { G.step(1 / 60); const a = G.events.active; if (a && a !== 'promotor-primeiro' && !out.others.includes(a)) out.others.push(a); }
        out.natural = G.events.active === 'promotor-primeiro'; out.startMin = Math.round(G.time.minutes);
        if (!out.natural) { G.events.trigger('promotor-primeiro'); }
        run(0.5);
        out.ev = G.events.active; out.gateAfter = P.state.gate;
        run(1.5);
        out.after = P.state.c[t].parada;
        out.rustle = window.__sfx.some((s) => s.n === 'papel_range');
        out.hintBefore = G.progression.hasFlag('liminar:promotor-dica');
        at(11, 17, -90); run(1.5);                                              // now look at the stock room's corner
        out.hint = G.progression.hasFlag('liminar:promotor-dica');
        out.seen = G.progression.hasSeen('promotor-primeiro');
        return out;
      });
      ok(r.leaving.length === 1 && r.gate === true, `${tag}night 18: one board drawn to leave, held for the premiere (${r.leaving}, gate ${r.gate})`);
      ok(r.held === 0, `${tag}night 18: before the event it stays in the rack`);
      ok(r.natural, `${tag}night 18: the premiere starts by itself in its window, from 04:00 (others first: ${r.others || 'none'}; at ${r.startMin})`);
      ok(r.ev === 'promotor-primeiro' && r.gateAfter === false && r.after === 1 && r.rustle, `${tag}night 18: the event lets it go: stop 1, with the rustle (${r.ev}, ${r.after}, ${r.rustle})`);
      ok(!r.hintBefore && r.hint && r.seen, `${tag}night 18: the hint and the beat come when it is first seen out of place (${r.hint}, ${r.seen})`);
      ok(errs.length === 0, `${tag}night 18: console clean (${errs.slice(0, 2).join(' | ')})`);
      await ctx.close();
    }
    // ------------------------------------------------------------------ night 20 (week 4): the rule
    const { page, errs, ctx } = await openGame(browser, base, { kind, day: 20, seed: 1 });
    await page.evaluate(helpers);
    await page.evaluate(() => { const { G } = window.__T; G.time.set(60); });
    await step(page, 10);
    const a = await page.evaluate(() => {
      const { G, P, at, run, quiet, prime, stop } = window.__T; quiet();
      const out = { leaving: [...P.state.leaving], need: window.__T.need() };
      const t = out.leaving[0];
      // looked at: the stop it would land on is in view (4.6 m away, a clear line): no jump however long
      at(11, 17, -90); P.state.c[t].timer = out.need - 0.4;
      run(3); out.looked = stop(t);
      // looked away: it jumps one stop, and the rustle sounds where it landed
      window.__sfx.length = 0;
      at(11, 17, 90); run(1.2); out.away = stop(t);
      out.rustle = window.__sfx.find((s) => s.n === 'papel_range')?.pos;
      out.lim = G.progression.st.lim.prom.find((p) => p.tipo === t)?.parada;
      out.cover = P.rack.covered(t);
      // the timer runs only while nobody looks: half the time away, then looked at, then away again: no jump until the whole time has passed unseen
      quiet(); P.force(t, 0);
      at(11, 17, -90); run(1); const c0 = P.state.c[t].timer;
      at(11, 17, 90); run(2); const c1 = P.state.c[t].timer;
      out.clock = [Math.round(c0 * 10) / 10, Math.round(c1 * 10) / 10];
      // the player's dark shop: a board at stop 3 does not jump to 4; on again, it does
      quiet(); prime(t, 3); at(11, 17, 90);
      G.liminar.breakers.toggle('loja'); run(2); out.dark = stop(t);
      G.liminar.breakers.toggle('loja'); run(1.2); out.lit = stop(t);
      // a dead tube in the stock room stops it too (stop 2 is also reached by the shop's light through the passage: the stock room's own lamp decides)
      quiet(); prime(t, 1); at(5.5, 15, 90);
      const lamps = (G.world.posto.lampIds || []).filter((id) => G.world.light(id)?.area === 'estoque');
      for (const id of lamps) G.world.posto.setBurnt(id, true); run(2); out.burnt = [lamps.join('+'), stop(t)];
      for (const id of lamps) G.world.posto.setBurnt(id, false); run(1.2); out.unburnt = stop(t);
      // the Sun hunting freezes them
      quiet(); prime(t, 3); at(11, 17, 90); G.entity.S.state = 'perseguicao'; G.entity.S.cool = 1e9;
      for (let i = 0; i < 120; i++) { G.entity.S.state = 'perseguicao'; G.liminar.threats.update(0); G.liminar.promoters.update(1 / 60); }
      out.sun = stop(t); G.entity.reset(); G.entity.S.cool = 1e9;
      // the camera showing it does not hold it: at the monitor, looking at the screen (cam 1 has the shop), the board at stop 3 jumps to 4
      quiet(); prime(t, 3); at(14.7, 9.55, 0, -20); run(1.2); out.cam = stop(t);
      return out;
    });
    ok(a.leaving.length === 2, `${tag}week 4: two boards leave the rack tonight (${a.leaving})`);
    ok(a.looked === 0, `${tag}looked at, it does not jump (${a.looked})`);
    ok(a.away === 1 && a.lim === 1 && a.cover === false, `${tag}looked away, with light: one stop, kept in the run, its tarp fallen (${a.away}, ${a.lim}, ${a.cover})`);
    ok(Array.isArray(a.rustle) && Math.hypot(a.rustle[0] - 15.5, a.rustle[2] - 18) < 0.1, `${tag}the rustle sounds at the stop it landed on (${a.rustle})`);
    ok(a.clock[0] === 0 && a.clock[1] > 1.5, `${tag}its clock runs only unseen (${a.clock})`);
    ok(a.dark === 3 && a.lit === 4, `${tag}the shop put out by the player stops it; lit again, it jumps (${a.dark} -> ${a.lit})`);
    ok(a.burnt[1] === 1 && a.unburnt === 2, `${tag}a dead tube in the stock room stops it (${a.burnt})`);
    ok(a.sun === 3, `${tag}the Sun hunting freezes it (${a.sun})`);
    ok(a.cam === 4, `${tag}the camera on the monitor does not hold it (${a.cam})`);

    // ------------------------------------------------------------------ the counter
    const b = await page.evaluate(() => {
      const { G, P, at, run, quiet } = window.__T; quiet();
      const out = {}, lei = G.interaction.targets.get('leitor');
      G.inventory.setCarry({ kind: 'item', cust: -1, index: 0 });
      out.before = lei.enabled();
      P.force('caixa', 6); run(0.2);
      out.blocked = P.blocked(); out.scanner = lei.enabled(); out.card = P.scene.signShown;
      out.promo = G.interaction.targets.get('liminar-promocao').enabled();
      out.till = G.tasks.hooks.canCharge();
      G.inventory.clearCarry();
      // the attention: 20 minutes of the game's clock at the counter, once a night
      const att0 = G.liminar.threats.attentionTonight;
      const sol0 = G.progression.st.ties?.sol ?? null;
      at(5, 15, 90);
      const m0 = G.time.minutes; while (G.time.minutes < m0 + 21) { G.step(1 / 60); G.entity.S.cool = 1e9; if (G.entity.S.state !== 'ausente') G.entity.reset(); }
      out.att = G.liminar.threats.attentionTonight - att0; void sol0;
      const m1 = G.time.minutes; while (G.time.minutes < m1 + 21) { G.step(1 / 60); G.entity.S.cool = 1e9; if (G.entity.S.state !== 'ausente') G.entity.reset(); }
      out.att2 = G.liminar.threats.attentionTonight - att0;
      // a customer who does not exist comes in with the counter stopped: it waits, its line stays
      quiet(); G.customers.enable(true);
      const c = G.customers.spawnWalker({ seed: 77, ent: { level: 0 } });
      out.ent = Boolean(c && c.isEnt);
      run(40);
      out.entStill = Boolean(c) && G.customers.list.includes(c) && !c.done;
      out.entState = c?.state;
      G.customers.enable(false);
      return out;
    });
    ok(b.before === true && b.blocked && b.scanner === false, `${tag}a board at the counter stops the scanner (${b.before} -> ${b.scanner})`);
    ok(b.card && b.promo, `${tag}the card on the register, and the scanner says PROMOÇÃO ENCERRADA (${b.card}, ${b.promo})`);
    ok(b.till === true, `${tag}the till and the fuel go on (canCharge ${b.till})`);
    ok(b.att === 1 && b.att2 === 1, `${tag}20 minutes at the counter: attention +1, once a night (${b.att}, ${b.att2})`);
    ok(b.ent && b.entStill, `${tag}a customer who does not exist waits behind it; its line does not leave the list unsettled (${b.ent}, ${b.entStill}, ${b.entState})`);

    // ------------------------------------------------------------------ the hands: pick up, let go, pick again, give back; it sleeps
    const c = await page.evaluate(() => {
      const { G, P, at, run, quiet, stop } = window.__T; quiet();
      const out = {}, t = 'caixa';
      const pickT = G.interaction.targets.get('liminar-recorte-' + t);
      at(11.45, 6.3, 180); run(0.1);
      out.canPick = pickT.enabled(); pickT.tap();
      out.carry = G.inventory.carry?.kind; out.heavy = G.player.st.carryHeavy; out.unblocked = !P.blocked();
      out.hand = P.scene.holding;
      at(9.0, 5.0, 180); G.inventory.drop();
      out.dropped = { stop: stop(t), shown: P.scene.shown(t), carry: G.inventory.carry, heavy: G.player.st.carryHeavy, at: P.scene.where(t) };
      at(out.dropped.at.x, out.dropped.at.z - 1.2, 180); run(0.1);
      G.interaction.targets.get('liminar-recorte-' + t).tap();
      out.again = G.inventory.carry?.kind;
      // to the rack, in the storeroom
      G.world.setDoor('porta-deposito', 1); at(22.2, 17.4, 180); run(0.2);
      const back = G.interaction.targets.get('liminar-gabarito');
      out.canBack = back.enabled(); back.tap();
      out.back = { stop: stop(t), carry: G.inventory.carry, heavy: G.player.st.carryHeavy, dev: G.progression.st.lim.dev, shown: P.scene.shown(t), ry: P.scene.where(t).ry, sleep: P.describe().recortes[t].dorme };
      // asleep: light, unseen, the clock full: it stays
      at(11, 17, 90); P.state.c[t].timer = 999; quiet(); run(2); out.slept = stop(t);
      return out;
    });
    ok(c.canPick && c.carry === 'recorte' && c.heavy && c.unblocked && c.hand === 'caixa', `${tag}picked up: in the hands, slow, the counter free again (${c.carry}, ${c.heavy}, ${c.unblocked})`);
    ok(c.dropped.shown && !c.dropped.carry && !c.dropped.heavy && c.dropped.stop >= 1, `${tag}let go: on the floor, hands empty (${JSON.stringify(c.dropped)})`);
    ok(c.again === 'recorte', `${tag}picked up again from the floor`);
    ok(c.canBack && c.back.stop === 0 && !c.back.carry && !c.back.heavy && c.back.dev >= 1 && c.back.shown && c.back.sleep, `${tag}given back: in the rack, asleep (${JSON.stringify(c.back)})`);
    ok(Math.abs(Math.cos(c.back.ry)) > 0.99 && Math.cos(c.back.ry) > 0, `${tag}back in the rack facing the wall (ry ${c.back.ry})`);
    ok(c.slept === 0, `${tag}asleep, it does not leave (${c.slept})`);

    // ------------------------------------------------------------------ save now in the middle of the trail and with a board in the hands; the next night
    const d = await page.evaluate(async () => {
      const { G, P, at, run, quiet } = window.__T; quiet();
      const out = {};
      const [t1, t2] = P.state.leaving.filter((t) => t !== 'caixa').concat(['frentista', 'motorista']).filter((v, i, a) => a.indexOf(v) === i);
      P.force(t1, 4); P.state.c[t1].timer = 12.5;
      P.force(t2, 2);
      at(12.5, 14.5, 0); run(0.1);
      G.interaction.targets.get('liminar-recorte-' + t2).tap();
      out.carry = G.inventory.carry?.tipo;
      out.why = G.snapshot.whyNotNow({ progression: G.progression, shift: G.shift, cash: G.cash, medication: G.medication, extra: G.extraNow, liminar: G.liminar });
      out.saved = G.saveNow();
      G.showTitle(); await G.continueRun(); for (let i = 0; i < 20; i++) G.step(1 / 60);
      out.state = G.state;
      out.t1 = [P.state.c[t1].parada, Math.round(P.state.c[t1].timer * 10) / 10, P.scene.shown(t1)];
      out.t2 = [P.state.c[t2].parada, P.scene.shown(t2), G.inventory.carry?.kind || null, G.player.st.carryHeavy];
      out.caixa = [P.state.c.caixa.parada, P.describe().recortes.caixa.dorme];
      // the night ends: out on the trail, one stop further by the next night
      const before = G.progression.st.lim.prom.map((p) => ({ ...p }));
      P.settle();
      const after = G.progression.st.lim.prom.map((p) => ({ ...p }));
      out.night = { before, after };
      P.beginNight({ ...G.liminar.plan, day: 21, estreia: null });
      out.next = [P.state.c[t1].parada, P.scene.shown(t1), P.scene.smile(t1)];
      return out;
    });
    ok(d.carry && d.saved !== false, `${tag}save now accepted with a board in the hands (${d.why || 'no reason against'})`);
    ok(d.state === 'play' && d.t1[0] === 4 && d.t1[1] >= 12.5 && d.t1[1] < 13.5 && d.t1[2], `${tag}after load: the board on the trail where it stood, its clock kept (${d.t1})`);
    ok(d.t2[0] === 2 && d.t2[1] && d.t2[2] === null && d.t2[3] === false, `${tag}after load: the board that was in the hands is back on the floor where it was picked up, the hands free (${d.t2})`);
    const b4 = d.night.before.find((p) => p.parada === 4), a4 = d.night.after.find((p) => p.tipo === b4?.tipo);
    ok(b4 && a4 && a4.parada === 5 && a4.noitesFora === b4.noitesFora + 1, `${tag}the next night: one stop further, one night more out (${JSON.stringify(b4)} -> ${JSON.stringify(a4)})`);
    ok(d.next[0] === 5 && d.next[1], `${tag}the next night opens with it there (${d.next})`);

    // ------------------------------------------------------------------ the two pictures: 1998 never fetches a model; 1998 -> new -> 1998 draws the very same meshes
    // (what is drawn, mesh by mesh, under the cutouts, the one in the hands and the rack; a pixel compare is not possible here: the picture's grain
    // changes with every frame drawn)
    if (kind === 'desktop' && process.env.LOOK === '1998') {
      const drawn = () => page.evaluate(() => {
        const { P } = window.__T, out = [];
        const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
        const roots = [P.rack.root]; window.__odq.render.scene.traverse((o) => { if (/^recorte-(frentista|caixa|motorista)$/.test(o.name)) roots.push(o); });
        window.__odq.render.scene.traverse((o) => { if (o.isMesh && shown(o) && (roots.some((r) => { for (let p = o; p; p = p.parent) if (p === r) return true; return false; }))) out.push((o.userData.storeModel ? 'M:' : 'P:') + o.uuid); });
        return out.sort();
      });
      await page.evaluate(() => { const { P, at } = window.__T; P.force('frentista', 4); P.force('motorista', 3); P.force('caixa', 6); P.force('frentista', 0); at(22.2, 16.2, 180, -12); });
      const before = await drawn();
      const m0 = await page.evaluate(() => ({ active: window.__T.P.models.active, fetched: performance.getEntriesByType('resource').some((e) => e.name.includes('liminar-promotores')) }));
      await page.evaluate(() => window.__T.G.setLookMode('novo', false));
      const on = await page.waitForFunction(() => window.__T.P.models.active, null, { timeout: 30000 }).then(() => true, () => false);
      const mid = await drawn();
      await page.evaluate(() => window.__T.G.setLookMode('1998', false));
      const after = await drawn();
      ok(!m0.active && !m0.fetched && before.length > 0 && before.every((k) => k.startsWith('P:')), `${tag}in 1998 the rack and the boards are the painted pieces, no model fetched (${before.length} meshes, ${JSON.stringify(m0)})`);
      ok(on && mid.some((k) => k.startsWith('M:')), `${tag}in the new picture the models arrive and take their place (${mid.filter((k) => k.startsWith('M:')).length} model meshes)`);
      ok(JSON.stringify(before) === JSON.stringify(after), `${tag}1998 -> new -> 1998: the very same meshes drawn (${before.length} / ${after.length})`);
    }
    ok(errs.length === 0, `${tag}console clean (${errs.slice(0, 3).join(' | ')})`);
    await ctx.close();
  }
  return failures;
}
if (isMain(import.meta.url)) await standalone(run);
