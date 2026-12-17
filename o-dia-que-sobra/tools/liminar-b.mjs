// The punch card corridor (liminal space B, systems/liminar/space-b.js), played in the real game: the event arms the stockroom door, the sign, the
// door that shows the other side and can be shut again (2 of sanity), going in, the two clocks, the siren on the right lap (delta 2: lap 1; delta 4:
// lap 2), going out through the unlocked door, missing the window (the next siren is six laps later, so the floor of 05:20 takes the player out),
// the outside not stepped inside (a customer's patience does not run), saving refused inside, and no sound loop left playing.
//   node tools/liminar-b.mjs                 (desktop and phone; LOOK=1998 on a machine without a GPU; SHOTS=<dir> keeps the pictures)
import { reporter, openGame, step, standalone, isMain } from './liminar-lib.mjs';
import fs from 'node:fs';
import path from 'node:path';

const SHOTS = process.env.SHOTS || '';

export async function run({ browser, base }) {
  const { ok, failures } = reporter('b');
  for (const kind of (process.env.KIND ? [process.env.KIND] : ['desktop', 'mobile'])) await one({ browser, base, kind, ok });
  return failures;
}

async function one({ browser, base, kind, ok }) {
  const tag = `${kind}`;
  const { page, errs, ctx } = await openGame(browser, base, { kind, day: 20, seed: 3 });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const shot = async (name) => {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    await ev(() => window.__odq.game.draw?.());
    await page.screenshot({ path: path.join(SHOTS, `liminar-4b-${name}-${kind}.png`) });
  };
  // the night as the corridor wants it: week 4, the sticker on the stockroom door (night 7), sanity under 70, 01:10, the Sun away
  await ev(() => {
    const G = window.__odq.game, P = G.progression;
    P.flag('adesivo:porta-estoque'); P.seen('adesivo-estoque');
    G.world.posto.stickers?.show('porta-estoque', true);
    G.sanity.reset(62, 3); G.time.set(70); G.entity.S.state = 'ausente';
    const sp = G.liminar.spaces.get('b'); sp.beginNight(G.liminar.plan);
    window.__sfx = []; G.bus.on('sfx', (n) => window.__sfx.push(n));
    window.__loops = []; G.bus.on('loop', (k, n, o) => window.__loops.push(`${k}:${o && o.on === false ? 'off' : 'on'}`));
    window.__cor = []; G.bus.on('liminar:corredor', (w, d) => window.__cor.push(w));
  });
  await step(page, 30);
  const reg = await ev(() => { const G = window.__odq.game; return { ids: G.liminar.spaces.ids(), ev: G.data.events.some((e) => e.id === 'corredor-armar' && e.roteiro) }; });
  ok(reg.ids.includes('b') && reg.ev, `${tag}: B is registered and the event corredor-armar is in the merged events (${reg.ids.join(',')})`);

  // 1. arming: the conditions, then the event's own script
  const arm = await ev(async () => {
    const G = window.__odq.game, sp = G.liminar.spaces.get('b'), m = await import('/o-dia-que-sobra/src/systems/events/corredor-armar.js');
    const rec = G.data.events.find((e) => e.id === 'corredor-armar');
    const out = { pend: G.liminar.spaces.whyNotArm('b'), can: m.can() };
    // the S4 guard may keep it waiting (a recurring person still to come): the forced way (the film mode, ?event=) skips it
    if (out.can) m.run({ forced: false }); else m.run({ forced: true });
    out.armed = G.liminar.spaces.isArmed('b'); out.locked = G.world.isLocked('porta-estoque'); out.ultB = G.progression.st.lim.ultB; out.rec = Boolean(rec);
    const lowSan = G.sanity.value; G.sanity.reset(85, 3); sp.beginNight(G.liminar.plan); out.highSanity = sp.canArmNow(); G.sanity.reset(lowSan, 3); sp.beginNight(G.liminar.plan);
    return out;
  });
  ok(arm.armed && arm.locked, `${tag}: the event arms the corridor and the stockroom door no longer opens by itself (why not: ${arm.pend}, can: ${arm.can})`);
  ok(arm.highSanity === false, `${tag}: with sanity 85 it would not arm`);
  ok(arm.ultB === 20, `${tag}: the run remembers the night it was armed (ultB ${arm.ultB}), so the next night it cannot`);

  // 2. the sign, then the door shows the other side
  await ev(() => { const G = window.__odq.game; G.player.place({ x: 13, z: 10.2 }, Math.PI); });
  await step(page, 60 * 2);
  const sign = await ev(() => ({ sfx: window.__sfx.slice(), cor: window.__cor.slice() }));
  ok(sign.cor.includes('sinal') && sign.sfx.includes('corredor_clac') && sign.sfx.includes('lampada_estalo'), `${tag}: the sign (three pulses of the lamp, the clack) plays when the player is near`);
  const lab = await ev(() => { const G = window.__odq.game; const t = G.interaction.targets.get('liminar-b-porta'), g = G.interaction.targets.get('porta-porta-estoque'); return { mine: t.enabled() && t.label().text, game: g.enabled() }; });
  ok(lab.mine === 'Abrir a porta' && lab.game === false, `${tag}: the door's action is the corridor's ("${lab.mine}"), the game's own steps aside`);
  await ev(() => window.__odq.game.interaction.targets.get('liminar-b-porta').tap());
  await step(page, 60);
  const open = await ev(() => { const G = window.__odq.game; return { open: G.world.doorOpen('porta-estoque'), stub: G.liminar.spaces.get('b').debug.state.stub }; });
  ok(open.open && open.stub, `${tag}: the door opens onto the corridor (the stub behind the frame is shown)`);
  await shot('porta-aberta');
  // shutting it costs 2 of sanity and the corridor is gone for the night
  const shut = await ev(() => { const G = window.__odq.game, s0 = G.sanity.value; G.interaction.targets.get('liminar-b-porta').tap(); return { d: Math.round((G.sanity.value - s0) * 10) / 10, armed: G.liminar.spaces.isArmed('b'), locked: G.world.isLocked('porta-estoque') }; });
  ok(shut.d === -2 && !shut.armed && !shut.locked, `${tag}: shutting it costs 2 of sanity and disarms it (${shut.d}, armed ${shut.armed})`);

  // 3. going in (armed again, the forced way), the outside not stepped, the first clocks
  await ev(() => {
    const G = window.__odq.game, sp = G.liminar.spaces.get('b');
    G.entity.S.state = 'ausente'; sp.beginNight(G.liminar.plan); G.time.set(70); window.__armed = sp.armNow(true);
    G.player.place({ x: 13, z: 11.0 }, Math.PI);
    G.interaction.targets.get('liminar-b-porta').tap();
    const calls = { customers: 0, events: 0 };
    const wrap = (o, k) => { const f = o[k]; o[k] = function (...a) { calls[k]++; return f.apply(this, a); }; };
    wrap(G.customers, 'update'); wrap(G.events, 'update'); window.__calls = calls;
    // a customer waiting in the shop: its patience must not run while the player is in the corridor
    window.__pat = G.customers.list.map((c) => ({ c, age: c.age ?? c.patience ?? null }));
  });
  await step(page, 40);
  await ev(() => { const G = window.__odq.game; G.player.st.z = 12.5; });
  await step(page, 50);
  const inside = await ev(() => { const G = window.__odq.game, sp = G.liminar.spaces.get('b'); return { inside: G.liminar.inside, who: G.liminar.spaces.inside, st: sp.debug.state, x: G.player.st.x, z: G.player.st.z, posto: G.world.group.visible, save: G.liminar.whyNotNow(), area: G.lighting.area, loops: window.__loops.slice() }; });
  ok(inside.inside && inside.who === 'b' && inside.st.inside, `${tag}: crossing the open door is going in (at x ${inside.x.toFixed(1)}, z ${inside.z.toFixed(1)})`);
  ok(!inside.posto && inside.area === 'corredor', `${tag}: the station is not drawn and the player is in the corridor's area (${inside.area})`);
  ok(inside.save === 'Não dá para salvar daqui.', `${tag}: saving inside is refused`);
  ok(inside.loops.includes('liminar-corredor:on'), `${tag}: the corridor's hum starts`);
  ok(inside.st.lap === 0 && inside.st.H === 1 && [2, 4].includes(inside.st.delta), `${tag}: card at H = ${inside.st.H}, clock at H + ${inside.st.delta}`);
  await step(page, 60 * 2);
  await shot('entrada');
  const c0 = await ev(() => ({ ...window.__calls }));
  await step(page, 60 * 3);
  const c1 = await ev(() => ({ calls: { ...window.__calls }, pat: window.__pat.map((p) => ({ before: p.age, now: p.c.age ?? p.c.patience ?? null })) }));
  ok(c1.calls.customers === c0.customers && c1.calls.events === c0.events, `${tag}: the outside is not stepped inside (customers ${c0.customers} -> ${c1.calls.customers})`);
  ok(c1.pat.every((p) => p.before === p.now), `${tag}: no customer's patience ran (${c1.pat.length} in the station)`);

  // 4. delta 2: the siren on lap 1, then out through the door
  await ev(() => { const G = window.__odq.game; G.liminar.spaces.get('b').debug.setDelta(2); window.__sfx.length = 0; });
  const t0 = await ev(() => window.__odq.game.time.minutes);
  await ev(() => { const G = window.__odq.game; G.player.place({ x: 66.6, z: 52 }, -Math.PI / 2); });
  await step(page, 40);
  const farOpen = await ev(() => window.__odq.game.liminar.spaces.get('b').debug.state.farK);
  ok(farOpen > 0.9, `${tag}: the far door opens as the player comes near (${farOpen.toFixed(2)})`);
  await shot('porta-do-fundo');
  await ev(() => { const G = window.__odq.game; G.player.st.x = 68.6; });
  await step(page, 3);
  const l1 = await ev(() => { const G = window.__odq.game, sp = G.liminar.spaces.get('b'); return { st: sp.debug.state, x: G.player.st.x, t: G.time.minutes, sfx: window.__sfx.slice() }; });
  ok(l1.st.lap === 1 && l1.x < 45, `${tag}: crossing the far door is a lap, back at the start (x ${l1.x.toFixed(2)})`);
  ok(Math.round(l1.t - t0) === 60, `${tag}: a lap costs an hour of the shift (${(l1.t - t0).toFixed(1)} min)`);
  ok(l1.st.coincide && l1.st.janela > 24 && l1.sfx.filter((n) => n === 'corredor_sirene').length === 2, `${tag}: delta 2: on lap 1 card ${l1.st.cartao} = clock ${l1.st.relogio}, the siren twice, the door unlocked (${l1.st.janela} s)`);
  await ev(() => { const G = window.__odq.game; G.player.place({ x: 44.6, z: 52 }, Math.PI / 2); });
  await step(page, 20);
  await shot('sirene-meia-volta');
  const lb = await ev(() => { const G = window.__odq.game, t = G.interaction.targets.get('liminar-b-saida'); return t.label().text; });
  ok(lb === 'Sair pela porta', `${tag}: the door behind says "${lb}"`);
  await ev(() => window.__odq.game.interaction.targets.get('liminar-b-saida').tap());
  await step(page, 60);
  const out = await ev(() => { const G = window.__odq.game; return { inside: G.liminar.inside, x: G.player.st.x, z: G.player.st.z, posto: G.world.group.visible, armed: G.liminar.spaces.isArmed('b'), st: G.liminar.spaces.get('b').debug.state, loops: window.__loops.slice(), area: G.world.areas.some((a) => a.id === 'corredor'), cols: G.world.colliders.some((c) => String(c.id).startsWith('corredor-')) }; });
  ok(!out.inside && out.st.exit === 'porta' && Math.abs(out.x - 13) < 1 && out.z < 12, `${tag}: out through the door he came in by, in the shop (${out.x.toFixed(1)}, ${out.z.toFixed(1)})`);
  ok(out.posto && !out.armed && !out.area && !out.cols, `${tag}: the station is back, the corridor disarmed for the night, nothing of it left in the shared lists`);
  ok(out.loops[out.loops.length - 1] === 'liminar-corredor:off', `${tag}: no sound loop left playing (${out.loops.join(' ')})`);
  const after = await ev(() => { const G = window.__odq.game; return G.liminar.spaces.get('b').canArmNow(); });
  ok(after === false, `${tag}: once a night`);

  // 5. missing the window: delta 2, walk on after the siren; no siren for the next laps, and the floor of 05:20 takes the player out
  const miss = await ev(async () => {
    const G = window.__odq.game, sp = G.liminar.spaces.get('b'), R = await import('/o-dia-que-sobra/src/systems/liminar/rules.js');
    G.entity.S.state = 'ausente'; sp.beginNight(G.liminar.plan); G.time.set(70); window.__armed = sp.armNow(true);
    G.player.place({ x: 13, z: 11.0 }, Math.PI); G.interaction.targets.get('liminar-b-porta').tap();
    return { next: R.nextSiren(2, 1), next4: R.nextSiren(4, 2), laps4: R.sirenLaps(4, 10) };
  });
  ok(miss.next === 7 && miss.next4 === 8 && miss.laps4.join() === '2,8', `${tag}: rules: a missed siren comes again six laps later (delta 2: 7; delta 4: ${miss.laps4.join(',')})`);
  await step(page, 30);
  await ev(() => { window.__odq.game.player.st.z = 12.5; });
  await step(page, 50);
  await ev(() => { window.__odq.game.liminar.spaces.get('b').debug.setDelta(2); window.__sfx.length = 0; });
  const laps = [];
  for (let i = 0; i < 6; i++) {
    const r = await ev(() => { const G = window.__odq.game; if (!G.liminar.inside) return null; G.player.place({ x: 68.6, z: 52 }, -Math.PI / 2); G.liminar.spaces.get('b').debug.scene.copy.setDoor(1); return true; });
    if (!r) break;
    await ev(() => { const G = window.__odq.game, sp = G.liminar.spaces.get('b'); for (const c of G.world.colliders) if (c.id === 'corredor-porta-fundo') c.enabled = false; void sp; });
    await step(page, 4);
    laps.push(await ev(() => { const G = window.__odq.game, s = G.liminar.spaces.get('b').debug.state; return { lap: s.lap, co: s.coincide, t: Math.round(G.time.minutes), inside: G.liminar.inside }; }));
    await step(page, 30);
  }
  await step(page, 60);
  const end = await ev(() => { const G = window.__odq.game; return { inside: G.liminar.inside, exit: G.liminar.spaces.get('b').debug.state.exit, t: G.time.minutes, sirens: window.__sfx.filter((n) => n === 'corredor_sirene').length }; });
  const pattern = laps.map((l) => `${l.lap}${l.co ? '!' : ''}@${l.t}`).join(' ');
  ok(laps[0]?.co && laps.slice(1).every((l) => !l.co), `${tag}: after the missed siren the card passes the clock: no siren again (${pattern})`);
  ok(!end.inside && end.exit === 'piso' && end.t >= 320 && end.t < 325, `${tag}: the night is lost: at 05:20 the floor takes the player out (${end.exit} at ${end.t.toFixed(1)})`);
  ok(end.sirens === 2, `${tag}: one siren in all (played twice): ${end.sirens}`);

  // 6. delta 4: the siren on lap 2
  const d4 = await ev(() => {
    const G = window.__odq.game, sp = G.liminar.spaces.get('b');
    G.entity.S.state = 'ausente'; sp.beginNight(G.liminar.plan); G.time.set(70); window.__armed = sp.armNow(true);
    G.player.place({ x: 13, z: 11.0 }, Math.PI); G.interaction.targets.get('liminar-b-porta').tap();
    return true;
  });
  void d4;
  await step(page, 30); await ev(() => { window.__odq.game.player.st.z = 12.5; }); await step(page, 50);
  await ev(() => window.__odq.game.liminar.spaces.get('b').debug.setDelta(4));
  const seq = [];
  for (let i = 0; i < 2; i++) {
    await ev(() => { const G = window.__odq.game; G.player.place({ x: 68.6, z: 52 }, -Math.PI / 2); for (const c of G.world.colliders) if (c.id === 'corredor-porta-fundo') c.enabled = false; });
    await step(page, 4);
    seq.push(await ev(() => { const s = window.__odq.game.liminar.spaces.get('b').debug.state; return `${s.lap}:${s.cartao}/${s.relogio}${s.coincide ? '!' : ''}`; }));
  }
  ok(!seq[0].endsWith('!') && seq[1].endsWith('!'), `${tag}: delta 4: the siren on lap 2 (${seq.join(' ')})`);
  await ev(() => window.__odq.game.liminar.spaces.exit('porta'));
  await step(page, 40);

  ok(errs.length === 0, `${tag}: console clean (${errs.slice(0, 3).join(' | ')})`);
  await ctx.close();
}
if (isMain(import.meta.url)) await standalone(run);
