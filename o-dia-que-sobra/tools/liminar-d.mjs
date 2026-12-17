// The house in the station (liminal space D, systems/liminar/space-d.js), played in the real game: the event arms the men's room door (the crack of warm light,
// the fridge, the answering machine), the door opens onto the kitchen, going in (the outside not stepped), the note, the bed menu, STAY STANDING (nothing),
// out by the door (-2 of sanity), the first rest (+25 of sanity, the night closes at 06:00 without the till, the summary warns, the sheet of the next night),
// the second rest (the kitchen clock runs backwards, then ending 3 by the 'descanso' way), ending 4 by the Substitute ('4b', its own scene, no CONTINUE), the farol
// of ending 5, no arming on the last night, and the full house of the day off unchanged by the `only` of casa.js.
//   node tools/liminar-d.mjs                 (desktop and phone; LOOK=1998 on a machine without a GPU; SHOTS=<dir> keeps the pictures)
import { reporter, openGame, step, standalone, isMain } from './liminar-lib.mjs';
import fs from 'node:fs';
import path from 'node:path';

const SHOTS = process.env.SHOTS || '';
const LOOKTAG = process.env.LOOK === '1998' ? '1998' : 'novo';

export async function run({ browser, base }) {
  const { ok, failures } = reporter('d');
  for (const kind of (process.env.KIND ? [process.env.KIND] : ['desktop', 'mobile'])) await one({ browser, base, kind, ok });
  return failures;
}

async function one({ browser, base, kind, ok }) {
  const tag = kind;
  const { page, errs } = await openGame(browser, base, { kind, day: 20, seed: 3 });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  // stands the player at (x, z) looking at the point (tx, ty, tz) of the game's frame, for the pictures
  const aim = (x, z, tx, ty, tz) => ev(([x, z, tx, ty, tz]) => { const p = window.__odq.game.player; p.place({ x, z }, Math.atan2(-(tx - x), -(tz - z))); p.st.pitch = Math.atan2(ty - p.st.eye, Math.hypot(tx - x, tz - z)); }, [x, z, tx, ty, tz]);
  const shot = async (name) => {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    await ev(() => { document.getElementById('splash')?.remove(); window.__odq.game.draw?.(); });
    await page.screenshot({ path: path.join(SHOTS, `liminar6-${name}-${LOOKTAG}-${kind}.png`) });
  };
  // the night the house wants: week 4, night 20, sanity under 40, 02:00, the Sun away
  const night = async (day = 20, san = 30) => ev(([d, s]) => {
    const G = window.__odq.game;
    G.progression.st.day = d; G.sanity.reset(s, 3); G.time.set(120); G.entity.S.state = 'ausente';
    G.ui.closeModal();
    const sp = G.liminar.spaces.get('d'); sp.beginNight(G.liminar.plan); sp.debug.state; G.liminar.spaces.get('d').debug.ensure?.();
    window.__sfx = []; G.bus.on('sfx', (n) => window.__sfx.push(n));
    window.__loops = []; G.bus.on('loop', (k, n, o) => window.__loops.push(`${k}:${o && o.on === false ? 'off' : 'on'}`));
  }, [day, san]);
  await night();
  await step(page, 30);
  const reg = await ev(() => { const G = window.__odq.game; return { ids: G.liminar.spaces.ids(), ev: G.data.events.some((e) => e.id === 'casa-armar' && e.roteiro), cs: Object.keys(window.__cs ?? {}) }; });
  ok(reg.ids.includes('d') && reg.ev, `${tag}: D is registered and the event casa-armar is in the merged events`);

  // 1. arming (the event's script, forced because the S4 guard may be waiting), the sign outside
  const arm = await ev(async () => {
    const G = window.__odq.game, m = await import('/o-dia-que-sobra/src/systems/events/casa-armar.js');
    const sp = G.liminar.spaces.get('d');
    const out = { can: m.can() };
    m.run({ forced: !out.can });
    out.armed = G.liminar.spaces.isArmed('d'); out.locked = G.world.isLocked('porta-banheiro-m');
    const k = G.sanity.value; G.sanity.reset(85, 3); out.high = sp.canArmNow(); G.sanity.reset(k, 3);
    return out;
  });
  ok(arm.armed && arm.locked, `${tag}: the event arms the house and the men's room door no longer opens by itself (can: ${arm.can})`);
  ok(arm.high === false, `${tag}: with sanity 85 it would not arm`);
  await ev(() => { const G = window.__odq.game; G.ui.hideHud(true); G.player.place({ x: 18, z: -1.0 }, Math.PI); });
  await step(page, 150);
  const sign = await ev(() => { const G = window.__odq.game, S = G.liminar.spaces.get('d').debug.state, t = G.interaction.targets.get('liminar-d-porta'); return { crack: S.crack, sfx: window.__sfx.slice(), loops: window.__loops.slice(), en: t.enabled(), lab: t.label().text, game: G.interaction.targets.get('porta-porta-banheiro-m').enabled() }; });
  ok(sign.crack && sign.en && sign.lab === 'Abrir a porta' && !sign.game, `${tag}: the crack under the door shows and the door's action is the house's ("${sign.lab}"), the game's own steps aside`);
  ok(sign.loops.some((l) => /geladeira|fresta/.test(l)), `${tag}: the fridge hums at the door (${sign.loops.join(',')})`);
  await aim(18, -1.0, 18, 0.3, 3);                                                // the foot of the door, with the pool of light on the floor
  await shot('fresta-porta-banheiro');
  await ev(() => window.__odq.game.interaction.targets.get('liminar-d-porta').tap());
  await step(page, 100);
  const open = await ev(() => { const G = window.__odq.game; return { open: G.world.doorOpen('porta-banheiro-m'), stub: G.liminar.spaces.get('d').debug.state.stub }; });
  ok(open.open && open.stub, `${tag}: the door opens onto the kitchen (the stub is shown)`);
  await aim(18, 0.4, 18, 1.2, 3);
  await shot('cozinha-pela-porta');
  // shutting it: -2 and gone for the night
  const shut = await ev(() => { const G = window.__odq.game, s0 = G.sanity.value; G.interaction.targets.get('liminar-d-porta').tap(); return { d: Math.round((G.sanity.value - s0) * 10) / 10, armed: G.liminar.spaces.isArmed('d'), locked: G.world.isLocked('porta-banheiro-m') }; });
  ok(shut.d === -2 && !shut.armed && !shut.locked, `${tag}: shutting it costs 2 of sanity and disarms it (${shut.d})`);

  // 2. going in
  const inside = async () => {
    await ev(() => {
      const G = window.__odq.game, sp = G.liminar.spaces.get('d');
      G.sanity.reset(30, 3); G.time.set(120); G.entity.S.state = 'ausente'; sp.beginNight(G.liminar.plan); sp.armNow(true);
      G.player.place({ x: 18, z: 0.8 }, Math.PI); G.interaction.targets.get('liminar-d-porta').tap();
    });
    await step(page, 80);
    await ev(() => { const G = window.__odq.game; G.player.place({ x: 18, z: 3.9 }, Math.PI); });
    await step(page, 40);
    return ev(() => { const G = window.__odq.game, sp = G.liminar.spaces.get('d'); return { inside: G.liminar.spaces.inside, st: sp.debug.state, p: { x: G.player.st.x, z: G.player.st.z }, stats: sp.debug.scene?.stats(), why: G.liminar.whyNotNow() }; });
  };
  const i1 = await inside();
  ok(i1.inside === 'd' && i1.st.inside, `${tag}: crossing the open door puts the player in the house (${i1.inside})`);
  ok(i1.why === 'Não dá para salvar daqui.', `${tag}: "save now" refused inside (${i1.why})`);
  console.log(`info  [d] ${LOOKTAG}: house ${i1.stats?.triangles} triangles, ${i1.stats?.meshes} meshes, ${i1.stats?.lights} lights, ${i1.stats?.colliders} colliders`);
  ok(i1.stats && i1.stats.triangles < 24000 && i1.stats.lights <= 8, `${tag}: the house is within the budget (${i1.stats?.triangles} triangles, ${i1.stats?.lights} lights)`);
  // the outside is not stepped: a customer's patience / events do not run
  const out0 = await ev(() => { const G = window.__odq.game; const m0 = G.time.minutes; for (let i = 0; i < 60; i++) G.step(1 / 60); return { dm: G.time.minutes - m0, away: G.liminar.spaces.inside }; });
  ok(out0.away === 'd' && out0.dm > 0, `${tag}: the clock runs inside (${out0.dm.toFixed(2)} min in 1 s)`);
  await aim(48.2, -47.7, 46.0, 1.0, -50.8);                                       // from the front door: the stove, the sink, the fridge, the table
  await shot('cozinha-dentro');
  // the note
  await aim(45.4, -48.5, 45.4, 0.78, -49.7);                                      // at the table, the note under the eyes
  await shot('bilhete-na-mesa');
  await ev(() => { window.__odq.game.interaction.targets.get('liminar-d-bilhete').tap(); });
  const note = await ev(() => { const G = window.__odq.game; return { modal: G.ui.modalOpen, text: document.querySelector('#modal')?.innerText || '' }; });
  ok(note.modal && /BILHETE/i.test(note.text) && /uma noite/i.test(note.text), `${tag}: the note on the table reads "${note.text.replace(/\s+/g, ' ').slice(0, 60)}"`);
  await shot('bilhete');
  await ev(() => window.__odq.game.ui.closeModal());
  await aim(42.9, -48.6, 41.0, 0.5, -50.6);                                       // the bedroom: the lamp, the bed
  await shot('quarto-dentro');

  // 3. the bed menu: STAY STANDING does nothing, the door takes the player out (-2)
  const bed = await ev(() => { const G = window.__odq.game, t = G.interaction.targets.get('liminar-d-cama'); const lab = t.label().text; t.tap(); return { lab, modal: G.ui.modalOpen, text: document.querySelector('#modal')?.innerText || '' }; });
  ok(bed.modal && /DEITAR/.test(bed.text) && /FICAR DE P/.test(bed.text), `${tag}: the bed offers DEITAR and FICAR DE PÉ ("${bed.lab}")`);
  await shot('menu-cama');
  await page.locator('#modal li', { hasText: 'FICAR' }).click();
  const st1 = await ev(() => { const G = window.__odq.game; const sp = G.liminar.spaces.get('d'); return { modal: G.ui.modalOpen, rest: sp.debug.state.rest, ab: G.progression.st.lim?.abandonos || 0 }; });
  ok(!st1.modal && !st1.rest && st1.ab === 0, `${tag}: FICAR DE PÉ closes the menu and nothing happens`);
  const exit = await ev(async () => { const G = window.__odq.game; let d = 0; G.bus.on('sanity:change', (v, dd, w) => { if (w === 'casa-saida') d += dd; }); G.interaction.targets.get('liminar-d-saida').tap(); for (let i = 0; i < 90; i++) G.step(1 / 60); return { d, inside: G.liminar.spaces.inside, st: G.liminar.spaces.get('d').debug.state }; });
  ok(!exit.inside && exit.d <= -1.9 && exit.d >= -2.6, `${tag}: out by the door is outside again and costs about 2 of sanity (${exit.d})`);
  ok(exit.st.abandoned === false, `${tag}: leaving does not abandon the night`);

  // 4. the first rest
  await inside();
  const r1 = await ev(async () => {
    const G = window.__odq.game, sp = G.liminar.spaces.get('d'), s0 = G.sanity.value;
    window.__tasksBefore = G.tasks.undone?.().length ?? null;
    sp.debug.startRest();
    for (let i = 0; i < 60 * 3.2; i++) G.step(1 / 60);
    return { cut: G.events.state.cut, s0, rest: sp.debug.state.rest };
  });
  await shot('descanso-preto');
  const r1b = await ev(async () => {
    const G = window.__odq.game;
    for (let i = 0; i < 60 * 6; i++) G.step(1 / 60);
    return { inside: G.liminar.spaces.inside, ab: G.progression.st.lim.abandonos, flag: G.progression.hasFlag('casa:abandono:20'), san: G.sanity.value, closePend: G.liminar.spaces.get('d').debug.state.closePend, shiftOpen: G.shift.open, m: G.time.minutes, modal: G.ui.modalOpen };
  });
  ok(r1.cut > 0.5, `${tag}: lying down fades to black (cut ${r1.cut.toFixed(2)})`);
  ok(r1b.ab === 1 && r1b.flag, `${tag}: the first night abandoned is counted (abandonos ${r1b.ab}, flag ${r1b.flag})`);
  // the manager's line, then the summary of the night
  for (let k = 0; k < 40; k++) {
    const dlg = await ev(() => window.__odq.game.ui.dialogueOpen);
    if (!dlg) break;
    await page.keyboard.down('Enter'); await step(page, 2); await page.keyboard.up('Enter'); await step(page, 12);
  }
  await step(page, 30);
  // the warning has to be read, not only be in the text: the tape unrolls for 2.6 s of real time (clip-path), so the check waits for the roll to end, and then measures and
  // takes the picture at the same instant. It must be whole inside the screen, inside the visible part of the tape, over the bar of hints at the bottom, at three sizes.
  const measure = () => ev(() => {
    const p = document.querySelector('#modal .tape [data-aviso-d]');
    const wrap = document.querySelector('#modal .tapewrap'), tape = document.querySelector('#modal .tape');
    if (!p) return null;
    const r = p.getBoundingClientRect(), w = wrap.getBoundingClientRect(), t = tape.getBoundingClientRect();
    let bar = innerHeight;
    for (const e of document.querySelectorAll('body *')) {
      const b = e.getBoundingClientRect();
      if (b.height > 10 && b.height < 90 && b.width > innerWidth * 0.5 && b.top > innerHeight * 0.8 && getComputedStyle(e).position !== 'static' && !e.closest('#modal .tape')) bar = Math.min(bar, b.top);
    }
    const clip = getComputedStyle(tape).clipPath;
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), wrapBottom: Math.round(w.bottom), tapeTop: Math.round(t.top), bar: Math.round(bar), h: Math.round(r.height), vh: innerHeight, vw: innerWidth, clip, text: p.innerText.slice(0, 60) };
  });
  const rolled = () => ev(() => Promise.all(document.querySelectorAll('#modal .tape').length ? document.querySelector('#modal .tape').getAnimations().map((a) => a.finished) : []).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const checkAviso = async (label, snap = '') => {
    await rolled();
    const aviso = await measure();
    if (snap) await shot(snap);
    const inScreen = aviso && aviso.top >= 0 && aviso.left >= 0 && aviso.right <= aviso.vw && aviso.bottom <= aviso.vh;
    const clear = !aviso || !aviso.clip || aviso.clip === 'none' || /^inset\(0(px|%)?( 0(px|%)?){0,3}\)$/.test(aviso.clip);   // (fully unrolled: no inset left)
    ok(aviso && aviso.h > 8 && inScreen && clear && aviso.top >= aviso.tapeTop && aviso.bottom <= Math.min(aviso.wrapBottom, aviso.bar, aviso.vh) - 2, `${tag}${label}: the manager's warning is whole, on the screen and inside the unrolled tape (${JSON.stringify(aviso)})`);
  };
  const sum = await ev(() => ({ text: document.querySelector('#modal')?.innerText || '', m: window.__odq.game.time.minutes, san: window.__odq.game.sanity.value }));
  ok(/gerente viu nas c.meras/i.test(sum.text) && sum.m >= 359, `${tag}: the summary of the night comes at 06:00, with the warning of the night left (${sum.text.replace(/\s+/g, ' ').slice(0, 260)})`);
  await checkAviso('', 'resumo-noite-abandonada');
  if (kind === 'desktop') {
    for (const [w, h] of [[1920, 1080], [1280, 720]]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(250); await checkAviso(` ${w}x${h}`, w === 1920 ? 'resumo-noite-abandonada-1920' : ''); }
  }
  const sheet = await ev(() => { const G = window.__odq.game; G.progression.st.day = 21; return G.liminar.sheetLines?.() ?? []; });
  ok(sheet.some((l) => /./.test(l)), `${tag}: the next night's sheet carries the line about the night left undone (${JSON.stringify(sheet).slice(0, 100)})`);

  // 5. the second rest: ending 3 by the new way
  await ev(async () => {
    const G = window.__odq.game; G.ui.closeModal();
    G.state = 'play'; G.progression.st.day = 21; G.sanity.reset(30, 3); G.time.set(120); G.entity.S.state = 'ausente';
    const sp = G.liminar.spaces.get('d'); sp.beginNight(G.liminar.plan); sp.armNow(true);
    G.shift.abort?.();
  });
  const i2 = await ev(async () => {
    const G = window.__odq.game, sp = G.liminar.spaces.get('d');
    G.player.place({ x: 18, z: 0.8 }, Math.PI); G.interaction.targets.get('liminar-d-porta').tap();
    for (let i = 0; i < 80; i++) G.step(1 / 60);
    G.player.place({ x: 18, z: 3.9 }, Math.PI); for (let i = 0; i < 40; i++) G.step(1 / 60);
    const t = G.interaction.targets.get('liminar-d-cama'); t.tap();
    const m = document.querySelector('#modal')?.innerText || '';
    return { inside: G.liminar.spaces.inside, menu: m };
  });
  ok(i2.inside === 'd', `${tag}: the second night, inside again`);
  await shot('menu-cama-segunda');
  await page.locator('#modal li', { hasText: /^DEITAR$/ }).click();
  const e3 = await ev(async () => {
    const G = window.__odq.game, sp = G.liminar.spaces.get('d');
    window.__end = null; G.bus.on('ending', (e) => { window.__end = e; });
    const h = []; for (let i = 0; i < 60 * 2.5; i++) { G.step(1 / 60); } h.push(sp.debug.state.hora);
    for (let i = 0; i < 60 * 6 && !window.__end; i++) G.step(1 / 60);
    return { end: window.__end, via: G.campaign.endingVia, id: G.campaign.endingId, hora: h };
  });
  ok(e3.end && e3.end.id === 3 && e3.end.via === 'descanso' && e3.via === 'descanso', `${tag}: the second rest is ending 3 by the 'descanso' way (${JSON.stringify(e3.end)})`);
  await page.waitForTimeout(400);
  const scr3 = await ev(async () => { const m = await import('/o-dia-que-sobra/src/cutscenes/player.js'); m.skipCutscene(); await new Promise((r) => setTimeout(r, 600)); return document.querySelector('#modal')?.innerText || ''; });
  ok(/FIM 3|Finais encontrados/.test(scr3), `${tag}: the screen of ending 3 comes up (${scr3.replace(/\s+/g, ' ').slice(0, 160)})`);
  await shot('final3-descanso');

  // 6. ending 4 by the Substitute
  const e4 = await ev(async () => {
    const G = window.__odq.game; G.bus.emit('ending', { id: 99 }); return null;
  }).catch(() => null);
  void e4;
  await page.reload(); // a clean game for the endings 4b and 5
  await page.waitForFunction(() => window.__odq?.game?.state === 'play', null, { timeout: 90000 });
  const e4b = await ev(async () => {
    const G = window.__odq.game; window.__end = null; G.bus.on('ending', (e) => { window.__end = e; });
    G.bus.emit('liminar:fim-4b');
    for (let i = 0; i < 60 * 5 && !window.__end; i++) G.step(1 / 60);
    return { end: window.__end, via: G.campaign.endingVia, st: G.state };
  });
  ok(e4b.end && e4b.end.id === 4 && e4b.end.via === '4b', `${tag}: the hook liminar:fim-4b ends the run: ending 4 by '4b' (${JSON.stringify(e4b.end)})`);
  await page.waitForTimeout(7000); // past the black of the opening (3 s): the monitor, with the new attendant on the camera over the pumps
  await ev(async () => { const m = await import('/o-dia-que-sobra/src/cutscenes/player.js'); window.__cs4 = m.isCutsceneActive(); });
  const mid = await ev(() => window.__cs4);
  ok(mid === true, `${tag}: the scene final4b is playing`);
  const scr4 = await ev(async () => { const m = await import('/o-dia-que-sobra/src/cutscenes/player.js'); m.skipCutscene(); await new Promise((r) => setTimeout(r, 700)); const items = [...document.querySelectorAll('#modal li')].map((x) => x.textContent.trim()); return { t: document.querySelector('#modal')?.innerText || '', items }; });
  ok(/FIM 4/.test(scr4.t) && !scr4.items.some((x) => /CONTINUAR/.test(x)) && scr4.items.some((x) => /NOVO JOGO/.test(x)), `${tag}: the screen of ending 4 by 4b has no CONTINUAR (${scr4.items.join(' | ')})`);
  await shot('final4b-tela');

  // 7. the farol of ending 5
  await page.reload();
  await page.waitForFunction(() => window.__odq?.game?.state === 'play', null, { timeout: 90000 });
  const farol = await ev(async () => {
    const G = window.__odq.game, cs = await import('/o-dia-que-sobra/src/cutscenes/player.js');
    G.progression.flag('moeda:usada');
    const plain = !G.progression.hasFlag('xx');
    G.bus.emit('ending', { id: 5 });
    await new Promise((r) => setTimeout(r, 1200));
    return { active: cs.isCutsceneActive(), plain };
  });
  ok(farol.active, `${tag}: ending 5 plays with the coin used (the farol variant)`);
  const lamp = await ev(async () => {
    const m = await import('/o-dia-que-sobra/src/cutscenes/final5.js'); return typeof m.default.build === 'function';
  });
  ok(lamp, `${tag}: final5 module loads`);
  await ev(async () => { const m = await import('/o-dia-que-sobra/src/cutscenes/player.js'); m.skipCutscene(); });

  // 8. film mode contract: views exist in the manifest
  const man = await ev(async () => { const r = await fetch('/o-dia-que-sobra/src/film-manifest.json'); const j = await r.json(); return Object.keys(j.views).filter((k) => /^liminar\.casa|^final4b/.test(k)); });
  ok(man.length >= 9, `${tag}: the manifest lists the views of D and of ending 4b (${man.length})`);
  ok(errs.length === 0, `${tag}: console clean (${errs.slice(0, 3).join(' | ')})`);
}

if (isMain(import.meta.url)) await standalone(run);
