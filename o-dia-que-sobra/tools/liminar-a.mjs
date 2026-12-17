// The promotion's station (liminal space A, part 4a): it arms only AFTER the man of 03:33 has come; the sign (the clocks stop one second);
// going in by the depot door; the clock x5 inside (spaces.setRate) and back to 1 on the way out; the breakers (and who put them off), the
// pumps, the shelves, the lamps and the picture kept and given back exactly; the cameras without signal; a customer's patience does not run;
// "save now" refused; the drawer of 1998 refused without the coin (the coin refused at the counter closes the S6) and paid with it
// (`secret:found s6`, the flag spent, the date of the time card is the one vault.js opens); the floor of 05:20 takes the player out.
// Desktop and phone. CAPTURES=<dir> saves pictures of the space (no answer is ever printed).
import fs from 'node:fs';
import path from 'node:path';
import { reporter, openGame, step, standalone, isMain } from './liminar-lib.mjs';

const CAP = process.env.CAPTURES || '';

/** A picture from the eye at (x, z) looking at the point (tx, ty, tz). */
async function shot(page, name, [x, z, tx, ty, tz]) {
  if (!CAP) return;
  await page.evaluate(([x, z, tx, ty, tz]) => {
    const G = window.__odq.game, THREE = G.world.r.THREE;
    const dx = tx - x, dz = tz - z, eye = 1.6;
    G.player.place(new THREE.Vector3(x, 0, z), Math.atan2(-dx, -dz));
    for (let i = 0; i < 30; i++) G.step(1 / 60);
    G.player.st.pitch = Math.atan2(ty - eye, Math.hypot(dx, dz));
    G.step(1 / 60); G.draw();
  }, [x, z, tx, ty, tz]);
  fs.mkdirSync(CAP, { recursive: true });
  const kind = (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) ? '-celular' : '';
  await page.screenshot({ path: path.join(CAP, `liminar-4a-${name.replace('.png', '')}${kind}${process.env.LOOK === '1998' ? '-modo1998' : ''}.png`) });
}

async function one(browser, base, kind, ok) {
  const tag = kind === 'mobile' ? '[celular] ' : '';
  const { page, errs, ctx } = await openGame(browser, base, { kind, day: 21, seed: 1 });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  try {
    // 0. tonight's plan allows A (night 21 is its premiere); the depot was seen on night 17 (debug starts on 21: mark it)
    const p0 = await ev(() => { const G = window.__odq.game; G.progression.seen('deposito-aberto'); return { a: G.liminar.plan.espacos.a, reg: G.liminar.spaces.ids(), open: G.secrets.depositoOpen() }; });
    ok(p0.a && p0.reg.includes('a') && p0.open, `${tag}night 21: A allowed by the plan, registered, the depot door open to the player`);

    // 1. not before the man of 03:33; armed after he came. The breakers as the player left them: the shop put off by him.
    const guard = await ev(() => {
      const G = window.__odq.game, B = G.liminar.breakers, S = G.liminar.spaces;
      G.time.set(214); const why = S.whyNotArm('a'); const can = S.get('a').canArm({ minutes: 214, week: G.progression.st.week });   // 03:34 and he has not come yet
      G.time.set(200); B.toggle('loja'); G.entity.S.state = 'ausente';
      return { why, can };
    });
    ok(guard.why === 'recorrente' && guard.can, `${tag}at 03:34 with the man of 03:33 still to come, the window is open but the space waits (${guard.why})`);
    const arm = await ev(() => {
      const G = window.__odq.game, S = G.liminar.spaces, man = 'O homem das 03:33';
      const out = { before: null, at: null, man: null, frames: 0 };
      for (let i = 0; i < 60 * 120 && !S.isArmed('a'); i++) {
        G.step(1 / 60);
        if (G.time.minutes >= 213 && out.before === null && !G.customers.nightRecurring.includes(man)) out.before = S.whyNotArm('a');
      }
      out.armed = S.isArmed('a'); out.at = G.time.minutes; out.man = G.customers.nightRecurring.includes(man);
      // the sign: the clock stops for one second
      const m0 = G.time.minutes; for (let i = 0; i < 40; i++) G.step(1 / 60); out.stopped = G.time.minutes === m0;
      for (let i = 0; i < 40; i++) G.step(1 / 60); out.moved = G.time.minutes > m0;
      out.sign = G.liminar.attach.describe().find((p) => p.id === 'a98-sinal')?.visivel;
      return out;
    });
    ok(arm.armed && arm.man && arm.at >= 213 && arm.at < 243, `${tag}armed at ${arm.at.toFixed(1)} min (03:33 is 213), after the man of 03:33 came (before him: ${arm.before})`);
    ok(arm.before === 'recorrente' || arm.before === null, `${tag}while he was still to come, the space waited (${arm.before})`);
    ok(arm.stopped && arm.moved, `${tag}the sign: the clock stops for a second, then goes on`);
    ok(arm.sign === true, `${tag}the sign is on: the light under the depot door, the depot lit`);
    await shot(page, 'porta-armada.png', [18.6, 17.5, 21, 0.9, 17.5]).catch(() => {});
    await ev(() => window.__odq.game.world.setDoor('porta-deposito', 1));
    await shot(page, 'deposito-aceso.png', [19.3, 17.5, 24, 1.4, 17.5]).catch(() => {});
    const shut = await ev(() => {
      const G = window.__odq.game, t = G.interaction.targets.get('porta-porta-deposito'), s0 = G.sanity.value;
      t.tap(); for (let i = 0; i < 5; i++) G.step(1 / 60);
      const d = G.sanity.value - s0, closed = !G.world.doorOpen('porta-deposito');
      t.tap(); for (let i = 0; i < 30; i++) G.step(1 / 60);
      return { d, closed, open: G.world.doorOpen('porta-deposito'), armed: G.liminar.spaces.isArmed('a') };
    });
    ok(shut.closed && shut.d === -2 && shut.open && shut.armed, `${tag}shutting the lit door again costs 2 of sanity (${shut.d}); the window stays open`);

    // 2. going in by the door: the state before, then the crossing
    const before = await ev(() => {
      const G = window.__odq.game, P = G.world.posto, br = P.breakers;
      const c = G.customers.list.find((q) => q.name === 'O homem das 03:33') || G.customers.list[0] || null;
      window.__a = { c, light: G.world.r.light };
      return {
        disj: Object.fromEntries(br.areas.map((a) => [a, [br.isOn(a), G.liminar.breakers.by(a)]])),
        pumps: P.pumps.filter(Boolean).map((p) => p.display.text),
        vint: G.world.shelves.filter((s) => !s.atras).map((s) => [s.vintage, s.stock]),
        lamps: G.world.lights.filter((l) => !l.liminar).map((l) => [l.id, l.on, l.color, Boolean(l.burnt)]),
        look: JSON.stringify(G.world.r.lookParams), grime: (() => { let v = null; G.world.r.scene.traverse((o) => { if (v === null && o.material?.uniforms?.uGrime) v = o.material.uniforms.uGrime.value; }); return v; })(), sanity: G.sanity.value, att: G.liminar.threats.attentionTonight, cust: c ? c.age : null,
      };
    });
    const inside = await ev(() => {
      const G = window.__odq.game, THREE = G.world.r.THREE, S = G.liminar.spaces;
      G.player.place(new THREE.Vector3(20.3, 0, 17.5), -Math.PI / 2); G.step(1 / 60);
      G.player.st.x = 21.7; G.step(1 / 60);
      for (let i = 0; i < 40; i++) G.step(1 / 60);
      const P = G.world.posto, br = P.breakers;
      const c = window.__a.c, age0 = c ? c.age : null;
      const m0 = G.time.minutes; for (let i = 0; i < 60; i++) G.step(1 / 60); const dm = G.time.minutes - m0;
      return { age0,
        inside: S.inside, away: G.liminar.inside, dm, rate: S.rate,
        allOn: br.areas.every((a) => br.isOn(a)), pumps: P.pumps.filter(Boolean).slice(0, 4).map((p) => p.display.text),
        vint: G.world.shelves.filter((s) => !s.atras).every((s) => s.vintage), why: G.liminar.whyNotNow(),
        down: ['cam1', 'cam2', 'cam3', 'cam4', 'cam5', 'cam6'].every((id) => G.cameras.condition(id)?.down),
        sanity: G.sanity.value, att: G.liminar.threats.attentionTonight, cust: c ? c.age : null, custHidden: c ? !(c.car?.root ?? c.human?.root).visible : null,
        dress: G.liminar.attach.describe().find((p) => p.id === 'a98-1998')?.visivel, door: G.world.doorOpen('porta-deposito'),
        grime: (() => { let v = null; G.world.r.scene.traverse((o) => { if (v === null && o.material?.uniforms?.uGrime) v = o.material.uniforms.uGrime.value; }); return v; })()
      };
    });
    ok(inside.inside === 'a' && inside.away, `${tag}through the depot door: in 1998`);
    ok(inside.rate === 5 && inside.dm > 2.8 && inside.dm < 3.8, `${tag}the clock x5 inside (${inside.dm.toFixed(2)} min in 1 s; x1 would be 0.67)`);
    ok(inside.allOn && inside.dress && !inside.door, `${tag}every breaker on, the dressing of 1998 shown, the door shut behind`);
    ok(inside.pumps.slice(0, 3).every((t) => /^[01],\d\d$/.test(t)) && inside.pumps[3] === '', `${tag}the pumps show the prices of the time, pump 4 blank (${inside.pumps.join(' | ')})`);
    ok(inside.vint, `${tag}the shelves in the packaging of 1998`);
    ok(inside.down, `${tag}the six cameras without signal`);
    ok(inside.why === 'Não dá para salvar daqui.', `${tag}"save now" refused inside (${inside.why})`);
    ok(inside.sanity === before.sanity - 5 && inside.att === before.att + 1, `${tag}the first visit: sanity -5 (${before.sanity} -> ${inside.sanity}), the Sun's attention +1 (${before.att} -> ${inside.att})`);
    ok(before.cust === null || (inside.cust === inside.age0 && inside.custHidden), `${tag}the man at the counter: hidden, his patience does not run (${inside.age0} -> ${inside.cust} in 1 s inside)`);
    await shot(page, 'promocao-loja.png', [12.8, 9.9, 10.6, 2.0, 11.9]).catch(() => {});
    await shot(page, 'promocao-frentista.png', [12.9, 11.2, 9.6, 1.6, 6.0]).catch(() => {});
    await shot(page, 'promocao-patio.png', [7.0, -3.5, 8.0, 0.8, 2.6]).catch(() => {});
    await shot(page, 'promocao-placa.png', [-25.8, -12.9, -14, 7.2, -20.5]).catch(() => {});
    await shot(page, 'promocao-carro.png', [-13.0, 15.0, -18.9, 0.6, 18.5]).catch(() => {});

    // 3. the drawer of 1998: without the coin (refused at the counter on night 16, or never had) nothing opens
    const g0 = await ev(() => {
      const G = window.__odq.game, t = G.interaction.targets.get('liminar-a-gaveta');
      G.progression.unflag('item:moeda-antiga');
      const lbl = t.label().text, en = t.enabled(); t.tap();
      return { lbl, en, s6: G.save.card.hasSecret('s6'), modal: G.ui.modalOpen };
    });
    ok(g0.en && /SÓ MOEDA/.test(g0.lbl) && !g0.s6 && !g0.modal, `${tag}no coin: "${g0.lbl}", the drawer stays shut, no S6`);
    // with the coin accepted at the counter: pay, the flag spent, s6 found, the time card's date is vault.js's
    await ev(() => { const G = window.__odq.game, t = G.interaction.targets.get('liminar-a-gaveta'); G.progression.flag('item:moeda-antiga'); window.__a.lbl = t.label().text; window.__a.att = G.liminar.threats.attentionTonight; t.tap(); });
    await page.waitForFunction(() => window.__odq.game.ui.modalOpen, null, { timeout: 15000 });
    await page.waitForTimeout(300);
    // (no picture of the card: the date is the S4's answer and never leaves the page)
    const g1 = await ev(async () => {
      const G = window.__odq.game;
      const s4 = await (await import('/o-dia-que-sobra/src/systems/vault.js')).openCoffee();
      const txt = G.ui.el.modal.innerText;
      const r = { lbl: window.__a.lbl, dateShown: Boolean(s4 && s4.data && txt.includes(s4.data)), flag: G.progression.hasFlag('item:moeda-antiga'), used: G.progression.hasFlag('moeda:usada'), s6: G.save.card.hasSecret('s6'), lim: G.progression.st.lim.s6, att: G.liminar.threats.attentionTonight - window.__a.att };
      const btn = [...G.ui.el.modal.querySelectorAll('li[data-cell]')].find((b) => /GUARDAR/.test(b.textContent));
      btn?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' }));
      return r;
    });
    await step(page, 5);
    ok(/moeda antiga/.test(g1.lbl) && g1.s6 && g1.lim && g1.used && !g1.flag, `${tag}with the coin: "${g1.lbl}" -> s6 found, the flag spent, moeda:usada set, lim.s6`);
    ok(g1.dateShown, `${tag}the time card shows the date that vault.js opens (openCoffee), not a text of this part`);
    ok(g1.att <= 1, `${tag}the card adds at most +1 of attention (${g1.att}; the night's ceiling is +2)`);
    const g2 = await ev(() => { const G = window.__odq.game; return { modal: G.ui.modalOpen, lbl: G.interaction.targets.get('liminar-a-gaveta').label().text }; });
    ok(!g2.modal && !/moeda antiga/.test(g2.lbl), `${tag}the card put away; the drawer does not take a second payment ("${g2.lbl}")`);

    // 4. out by the same door: everything given back
    const out = await ev(() => {
      const G = window.__odq.game, THREE = G.world.r.THREE, S = G.liminar.spaces, P = G.world.posto, br = P.breakers;
      G.player.place(new THREE.Vector3(19.6, 0, 17.5), Math.PI / 2); G.step(1 / 60);
      G.player.place(new THREE.Vector3(21.7, 0, 17.5), -Math.PI / 2); G.step(1 / 60);
      for (let i = 0; i < 60 && S.inside; i++) G.step(1 / 60);       // (compared the moment the cut ends: after it the outside world moves again)
      const c = window.__a.c;
      const r = {
        inside: S.inside, armed: S.isArmed('a'), rate: S.rate, light: G.world.r.light === window.__a.light,
        disj: Object.fromEntries(br.areas.map((a) => [a, [br.isOn(a), G.liminar.breakers.by(a)]])),
        pumps: P.pumps.filter(Boolean).map((p) => p.display.text),
        vint: G.world.shelves.filter((s) => !s.atras).map((s) => [s.vintage, s.stock]),
        lamps: G.world.lights.filter((l) => !l.liminar).map((l) => [l.id, l.on, l.color, Boolean(l.burnt)]),
        look: JSON.stringify(G.world.r.lookParams), grime: (() => { let v = null; G.world.r.scene.traverse((o) => { if (v === null && o.material?.uniforms?.uGrime) v = o.material.uniforms.uGrime.value; }); return v; })(), custVisible: c ? (c.car?.root ?? c.human?.root).visible : null,
        inDepot: G.player.st.x > 21.2, dress: G.liminar.attach.describe().find((p) => p.id === 'a98-1998')?.visivel,
      };
      for (let i = 0; i < 10; i++) G.step(1 / 60);
      const m0 = G.time.minutes; for (let i = 0; i < 60; i++) G.step(1 / 60); r.dm = G.time.minutes - m0;
      return r;
    });
    ok(out.inside === null && !out.armed && !out.dress, `${tag}back by the same door: out of 1998, the window spent, the dressing gone`);
    ok(out.rate === null && out.dm > 0.5 && out.dm < 0.85, `${tag}the clock back to x1 (${out.dm.toFixed(2)} min in 1 s)`);
    ok(JSON.stringify(out.disj) === JSON.stringify(before.disj), `${tag}the breakers given back as they were, the shop still off by the player (${JSON.stringify(out.disj.loja)})`);
    ok(JSON.stringify(out.pumps) === JSON.stringify(before.pumps) && JSON.stringify(out.vint) === JSON.stringify(before.vint) && JSON.stringify(out.lamps) === JSON.stringify(before.lamps), `${tag}the pumps, the shelves and the lamps given back exactly${JSON.stringify(out.pumps) !== JSON.stringify(before.pumps) ? ' pumps ' + JSON.stringify([before.pumps, out.pumps]) : ''}${JSON.stringify(out.vint) !== JSON.stringify(before.vint) ? ' shelves ' + JSON.stringify(before.vint.map((v, i) => [i, v, out.vint[i]]).filter(([, a, b]) => JSON.stringify(a) !== JSON.stringify(b))) : ''}${JSON.stringify(out.lamps) !== JSON.stringify(before.lamps) ? ' lamps ' + JSON.stringify(before.lamps.map((v, i) => [v, out.lamps[i]]).filter(([a, b]) => JSON.stringify(a) !== JSON.stringify(b))) : ''}`);
    ok(out.light && out.look === before.look && out.grime === before.grime, `${tag}the light, the look's params and its grime given back (${before.grime} -> ${inside.grime} -> ${out.grime})`);
    ok(before.grime === null || inside.grime < before.grime, `${tag}the new picture: almost no grime in 1998`);
    ok(before.cust === null || out.custVisible, `${tag}the man at the counter is seen again`);
    await shot(page, 'volta-deposito.png', [23.4, 17.5, 21, 1.2, 17.5]).catch(() => {});

    // 5. the floor of 05:20 takes the player out from anywhere, with the cut
    const fl = await ev(() => {
      const G = window.__odq.game, THREE = G.world.r.THREE, S = G.liminar.spaces;
      G.time.set(316); G.entity.S.state = 'ausente';
      const armed = S.arm('a', { until: 330, ignoreRecurring: true });
      G.player.place(new THREE.Vector3(20.3, 0, 17.5), -Math.PI / 2); G.step(1 / 60);
      G.player.st.x = 21.7; G.step(1 / 60);
      for (let i = 0; i < 30; i++) G.step(1 / 60);
      const went = S.inside;
      G.player.place(new THREE.Vector3(12, 0, 10), 0);      // in the shop of 1998 when the floor comes
      let i = 0; while (S.inside && i++ < 60 * 30) G.step(1 / 60);
      for (let k = 0; k < 30; k++) G.step(1 / 60);
      return { armed, went, out: S.inside, min: G.time.minutes, rate: S.rate, inDepot: G.player.st.x > 21.2 && G.player.st.z > 14 };
    });
    ok(fl.armed && fl.went === 'a' && fl.out === null && fl.min >= 320 && fl.rate === null && fl.inDepot, `${tag}the floor of 05:20 takes the player out (at ${fl.min.toFixed(1)} min), the clock back, standing in the depot`);
    ok(errs.length === 0, `${tag}console clean${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`);
  } finally { await ctx.close(); }
}

export async function run({ browser, base }) {
  const { ok, failures } = reporter('a');
  for (const kind of (process.env.KIND ? [process.env.KIND] : ['desktop', 'mobile'])) await one(browser, base, kind, ok);
  return failures;
}
if (isMain(import.meta.url)) await standalone(run);
