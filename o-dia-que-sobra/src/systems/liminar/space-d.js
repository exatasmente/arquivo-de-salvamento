// D: the house inside the station (design 7.4, with the common mechanics of 7.0). Heitor's kitchen and bedroom behind the men's room door, and the false rest.
//
//   When it is armed: week 4 on, night 19 on (not the last night, which has its own scene), sanity under 40, 01:30 to 05:00, the Sun away, at most once a night; or a
//   Voice of Heitor obeyed (part 3: `spaces.arm('d', { by: 'voz' })`). The night's own arming is the event `casa-armar` (data/liminar/eventos-casa.json,
//   events/casa-armar.js): it arms, it never runs anything.
//   The sign (all before the door is opened): a warm crack of light under the men's room door and on the floor in front of it, the hum of a household fridge, and the
//   answering machine's beep now and then. The door, opened, shows the kitchen; it can be shut again (2 of sanity, and the house is gone for the night).
//
//   Inside (scenes/liminar/casa-anexo.js, the day off's house without the street and the pharmacy): the kitchen and the bedroom. The clock does not hurry; nothing
//   outside moves; saving is refused (spaces.js); from 05:20 the floor takes the player out (spaces.js). Three things to do:
//     - read the note on the kitchen table ("Só mais uma noite.");
//     - leave by the front door, which is the way in (-2 of sanity: the light of home is strange);
//     - lie down on the bed. The label already says the price ("Deitar (a noite acaba aqui)") and a menu asks DEITAR · FICAR DE PÉ. Lying down is the FALSE REST:
//       sanity +25, the clock jumps to 06:00 and the night counts as abandoned: what is open is not done (-6 each, by the shift's own close), the till is not closed, the manager
//       saw the station empty (trust -2), the Sun's attention +1. The warning goes to the summary of the night and to the clipboard of the next one, not to the 05:50 call.
//       The SECOND abandoned night of the campaign is ending 3: the kitchen clock runs backwards and Heitor wakes at the station at 00:00 again.
//
// `ctx` carries exactly: world, render, input, opts, rules, kit, interaction, inventory, ui, time, player, progression, sanity, entity, events, customers, traffic, tasks,
// chores, closing, cameras, narrative, office, lighting, weather, goals, hoses, cash, secrets, coffee, campaign, medication, audioSys, nonexistent, branches, prep, mirror,
// save, shift, data (this part's file is data.liminar['espacos-d']). Nothing else is needed from game.js: no part edits game.js or index.js (but `sheetLines` below, see index.js).
// `hub`: { rules (the calendar), threats (the arbiter), breakers, spaces, attach, plan(), lim() }. D is a space: it registers with spaces.js and follows the contract at the top of it.
// game.js does not call `cameras.update` nor `cameras.draw` while the player is in it (`hidesCameras`).
import { parseHM, afterFloor } from './rules.js';
import { buildCasaAnexo, X, Z, ENTRY, DOOR as DOORSPOT, DOOR_BOX } from '../../scenes/liminar/casa-anexo.js';

export const DOOR = 'porta-banheiro-m';
const SIDE_Z = DOORSPOT.z;                         // the wall of the men's room door (the pump area is z < 3, the room z > 3)
const RETURN = { x: DOORSPOT.x, z: 1.9, yaw: 0 }; // where the player comes out: in front of the door, facing away from it (the pumps)
const REST_BLACK = 2.2;                            // seconds of the fade to black when lying down
const CLOCK_BACK = 3.4;                            // seconds the kitchen clock runs backwards (the second rest)

/** The event's way in (events/casa-armar.js): the house of this page, once built. */
let live = null;
export const houseHook = {
  canArm: () => Boolean(live && live.canArmNow()),
  arm: (forced = false) => Boolean(live && live.armNow(forced)),
};
const lockedWrapped = new WeakSet();
const smooth = (u) => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k); };

export function createSpaceD(bus, ctx, hub) {
  const { world, render, interaction, inventory, time, player, progression, sanity, entity, ui, events, campaign, shift, data, rules } = ctx;
  const T = render.THREE;
  const cal = hub.rules?.casa || {};
  const TX = (ctx.data?.liminar || {})['espacos-d'] || {};
  const tx = (k, d) => TX.textos?.[k] ?? d;
  const NUM = { descansoSanidade: 25, saidaSanidade: -2, atencao: 1, confianca: -2, fecharPorta: -2, ...(TX.numeros || {}) };
  const sfx = (n, o = {}) => bus.emit('sfx', n, o);
  const DOOR_POS = [DOORSPOT.x, 1.2, DOORSPOT.z];
  const LAST = rules?.campanha?.ultimaNoite ?? 24;

  let scene = null;             // the house (scenes/liminar/casa-anexo.js), built the first time it is armed or entered
  let piece = null;
  const S = {
    tonight: false, armedBy: null, sign: false, bipT: 0, inside: false, hintT: -1, exitWhy: null,
    rest: null, closePend: false, abandoned: false, noteRead: 0, hora: 0, doorK: 0, rested: 0,
  };
  const armed = () => hub.spaces.isArmed('d');
  const night = () => progression.st.day;
  const lim = () => hub.lim();

  function ensure() {
    if (scene) return scene;
    scene = buildCasaAnexo(render, { seed: progression.st.seed || 1 });
    render.scene.add(scene.root); render.scene.add(scene.stub); render.scene.add(scene.crack);
    return scene;
  }

  // ---- the men's room door while the house is armed: it does not open by itself, and the game's own door action steps aside --------
  const ownsDoor = () => armed() && !S.inside;
  function wrapDoor() {
    const t = interaction.targets.get('porta-' + DOOR);
    if (t && !t.__casa) { const raw = t.enabled; t.enabled = () => !ownsDoor() && raw(); t.__casa = true; }
    if (!lockedWrapped.has(world)) {
      lockedWrapped.add(world);
      const raw = world.isLocked;
      world.isLocked = (id) => (id === DOOR && ownsDoor()) || raw(id);
    }
  }
  const inMens = () => { const a = world.areaAt(player.st.x, 1, player.st.z); return Boolean(a && a.id === 'banheiroM'); };
  const pumpSide = () => player.st.z < SIDE_Z;
  const doorOpen = () => world.doorOpen(DOOR);

  function openDoor() {
    ensure();
    world.setDoor(DOOR, 1);
    sfx('porta_abre', { pos: DOOR_POS });
  }
  function shutDoor() {
    world.setDoor(DOOR, 0);
    sfx('porta_fecha', { pos: DOOR_POS });
    sanity.add(NUM.fecharPorta, 'casa-fechar');
    hub.spaces.disarm('d');
  }
  interaction.register({
    id: 'liminar-d-porta', reach: 2.4, priority: 0.6,
    aim: () => { const b = world.aimBox(DOOR, 0.05); return b ? { box: b } : null; },
    enabled: () => ownsDoor() && !afterFloor(time.minutes),
    label: () => {
      if (inventory.carry) return { text: tx('maosOcupadas', 'Porta (mãos ocupadas)') };
      return { text: doorOpen() ? tx('fechar', 'Fechar a porta') : tx('abrir', 'Abrir a porta') };
    },
    tap: () => {
      if (inventory.carry) { bus.emit('hint', tx('larguePrimeiro', 'Largue o que carrega primeiro.')); return; }
      if (!pumpSide()) return;
      if (doorOpen()) shutDoor(); else openDoor();
    },
  });

  // ---- inside: the front door (the way out), the note, the bed, and a few things to look at ----------------------------------------------------
  const inD = () => S.inside && hub.spaces.inside === 'd' && !S.rest;
  /** A box given in the house's own frame (x 0..9.4, z 0..5.5), moved to where the house stands. */
  const boxAt = (x0, y0, z0, x1, y1, z1) => new T.Box3(new T.Vector3(x0 + X, y0, z0 + Z), new T.Vector3(x1 + X, y1, z1 + Z));
  const doorBox = boxAt(DOOR_BOX.x0, 0, DOOR_BOX.z0, DOOR_BOX.x1, 2.1, DOOR_BOX.z1);
  interaction.register({
    id: 'liminar-d-saida', reach: 2.6, priority: 0.5,
    aim: () => ({ box: doorBox }),
    enabled: () => inD(),
    label: () => ({ text: tx('sair', 'Sair pela porta') }),
    tap: () => { sfx('porta_abre', { pos: [X + 8.2, 1.2, Z + 5.5] }); hub.spaces.exit('porta'); },
  });
  const noteBox = boxAt(5.0, 0.7, 2.0, 5.8, 0.95, 2.6);
  interaction.register({
    id: 'liminar-d-bilhete', reach: 2.4, priority: 0.55,
    aim: () => ({ box: noteBox }),
    enabled: () => inD(),
    label: () => ({ text: tx('bilhete', 'Ler o bilhete') }),
    tap: () => {
      S.noteRead++; sfx('papel_folha', { pos: [X + 5.4, 0.8, Z + 2.3] });
      ui.menu({
        title: tx('bilheteTitulo', 'BILHETE'), lines: [tx('bilheteTexto', 'Só mais uma noite.')],
        items: [{ label: () => tx('bilheteFechar', 'VOLTAR'), act: () => ui.closeModal() }], onBack: () => ui.closeModal(),
      });
    },
  });
  const bedBox = boxAt(0.1, 0, 0.1, 1.6, 0.8, 2.15);
  interaction.register({
    id: 'liminar-d-cama', reach: 2.6, priority: 0.5,
    aim: () => ({ box: bedBox }),
    enabled: () => inD(),
    label: () => ({ text: tx('cama', 'Deitar (a noite acaba aqui)') }),
    tap: () => askRest(),
  });
  const LOOKS = [
    ['geladeira', 'Olhar a geladeira', boxAt(8.3, 0, 0.05, 9.1, 1.8, 0.85)],
    ['janela', 'Olhar a janela', boxAt(5.2, 0.9, 5.2, 6.8, 2.1, 5.5)],
    ['telefone', 'Olhar a secretária', boxAt(3.65, 0.6, 0.6, 4.25, 0.95, 1.2)],
    ['vara', 'Olhar a vara', boxAt(8.9, 0, 2.4, 9.3, 2.05, 2.8)],
    ['mesa', 'Olhar as contas', boxAt(4.85, 0.6, 1.9, 5.0, 0.85, 2.7)],
  ];
  for (const [key, text, box] of LOOKS) {
    interaction.register({
      id: 'liminar-d-' + key, reach: 2.4, priority: 0.2,
      aim: () => ({ box }),
      enabled: () => inD(),
      label: () => ({ text }),
      tap: () => bus.emit('hint', tx(key, '')),
    });
  }
  const clockAt = new T.Vector3(X + 5.4, 1.9, Z + 0.2);
  interaction.register({
    id: 'liminar-d-relogio', reach: 3.4, priority: 0.25,
    aim: () => ({ c: clockAt, r: 0.3 }),
    enabled: () => inD(),
    label: () => ({ text: 'Ver o relógio' }),
    tap: () => bus.emit('hint', tx('relogio', 'O relógio da cozinha marca {h}.').replace('{h}', time.text())),
  });

  // ---- the false rest -----------------------------------------------------------------------------------------------------------------------
  const secondRest = () => (lim()?.abandonos || 0) + 1 >= (cal.colapsoNoitesAbandonadas || 2);
  function askRest() {
    const second = (lim()?.abandonos || 0) >= 1;
    ui.menu({
      title: tx('menuTitulo', 'DEITAR?'), lines: second ? (TX.textos?.menuLinhas2 || []) : (TX.textos?.menuLinhas || []),
      items: [
        { label: () => tx('deitar', 'DEITAR'), act: () => { ui.closeModal(); startRest(); } },
        { label: () => tx('ficar', 'FICAR DE PÉ'), act: () => ui.closeModal() },
      ],
      onBack: () => ui.closeModal(),
    });
  }
  function startRest() {
    if (S.rest || !S.inside) return;
    S.rest = { t: 0, second: secondRest(), applied: false, h0: time.minutes / 60 };
    player.st.frozen = true; interaction.cancel?.();
    sfx('cama_deita', { pos: [X + 1, 0.5, Z + 1.4] }); sfx('sono_pesado', { opts: { dur: 3 } });
    if (S.rest.second) sfx('relogio_volta', { pos: [X + 5.4, 1.9, Z + 0.2] });
    bus.emit('liminar:descanso', { fim3: S.rest.second });
  }
  /** The first rest: the costs are laid at the black, then the way out; the night closes outside (closeNight). */
  function applyRest() {
    const l = lim();
    if (l) l.abandonos = Math.min(9, (l.abandonos || 0) + 1);
    sanity.add(NUM.descansoSanidade, 'descanso-falso');
    progression.ties.add('conf', NUM.confianca);
    hub.threats.attention(NUM.atencao, 'descanso-falso');
    progression.flag('casa:abandono:' + night());
    S.abandoned = true; S.closePend = true; S.rested++;
    for (const h of entity.S.hunts || []) h.done = true;    // the night is over: a hunt that fell in the time lost does not start at the closing
    events.state.cut = 1;
    hub.spaces.exit('descanso');
  }
  function stepRest(dt) {
    const R = S.rest; R.t += dt;
    if (!R.second) {
      events.state.cut = smooth(R.t / REST_BLACK);
      if (R.t >= REST_BLACK + 0.5 && !R.applied) { R.applied = true; applyRest(); }
      return;
    }
    // the second: the kitchen clock runs backwards (the black comes late), then the ending 3
    S.hora = R.h0 * (1 - smooth(R.t / CLOCK_BACK));
    events.state.cut = smooth((R.t - (CLOCK_BACK - 0.6)) / 1.4);
    if (R.t >= CLOCK_BACK + 1.0 && !R.applied) { R.applied = true; campaign.ending(3, 'descanso'); }
  }
  /** Outside again after the first rest: it is 06:00 and the night closes without the till (the manager's line is the closing's, with the text changed for this call). */
  function closeNight() {
    S.closePend = false;
    const END = time.parse(rules.expediente.fim);
    time.set(END); time.skip(0);                       // the clock is at 06:00 with no minute ticking by (no 05:50 call rings); the shift's own handler of the end runs
    player.st.frozen = false;
    const g = data.dialogue?.gerenteFim;
    const keep = g?.divergente;
    if (g) g.divergente = tx('gerenteFecha', keep);
    try { shift.close({ divergence: 1 }); } finally { if (g) g.divergente = keep; }     // (the line is read in the first synchronous part of close)
  }

  // ---- arming ------------------------------------------------------------------------------------------------------------------
  /** The live conditions of 7.4 (the event checks the week, the hour window and the sanity too; these are repeated so that nothing else arms it). */
  function canArmNow() {
    const day = night(), week = progression.st.week, m = time.minutes;
    if (!S.tonight || armed() || S.armedBy || S.inside) return false;
    if (week < (cal.semanaMin || 4) || day < (cal.noiteEstreia || 19) || day >= LAST) return false;
    if (!(sanity.value < (cal.sanidadeMax ?? 40))) return false;
    const [a, b] = (cal.janela || ['01:30', '05:00']).map(parseHM);
    if (m < a || m > b) return false;
    if (entity.state !== 'ausente') return false;
    if (doorOpen() || inMens()) return false;
    return !hub.spaces.whyNotArm('d');
  }
  /** Arms the house now (the event). `forced` (the `?event=` of a test or the film mode) skips the live conditions and the S4 guard. */
  function armNow(forced = false) {
    if (!forced && !canArmNow()) return false;
    if (forced) S.tonight = true;
    const until = parseHM((cal.janela || ['01:30', '05:00'])[1]);
    return hub.spaces.arm('d', { until: Math.max(until, time.minutes + 30), by: 'janela', ignoreRecurring: forced });
  }
  function onArm({ by }) {
    ensure(); wrapDoor();
    S.armedBy = by || 'janela'; S.bipT = 2.5;
    if (doorOpen() && !S.inside) world.setDoor(DOOR, 0);
  }
  function onDisarm() {
    if (!S.inside && doorOpen()) { world.setDoor(DOOR, 0); sfx('porta_fecha', { pos: DOOR_POS }); }
    if (scene) { scene.stub.visible = false; scene.crack.visible = false; setFar(false); }
    S.sign = false; bus.emit('loop', 'liminar-casa-fresta', null, { on: false });
  }
  /** The warm lights of the crack and of the kitchen's glow in the doorway, in the shared list only while shown. */
  let farOn = false;
  function setFar(v) {
    if (!scene) return;
    scene.crackLights[0].on = v && !doorOpen(); scene.stubLights[0].on = v && doorOpen();
    if (v && !farOn) { for (const l of [...scene.crackLights, ...scene.stubLights]) if (!world.lights.includes(l)) world.lights.push(l); farOn = true; }
    if (!v && farOn) { for (const l of [...scene.crackLights, ...scene.stubLights]) { const i = world.lights.indexOf(l); if (i >= 0) world.lights.splice(i, 1); } farOn = false; }
  }

  // ---- going in and out ----------------------------------------------------------------------------------------------------------
  let rainParent = null, rainObj = null;
  function hideOutside(v) {
    world.group.visible = !v;
    rainObj ??= render.scene.getObjectByName('rain');
    if (v && rainObj && rainObj.parent) { rainParent = rainObj.parent; rainParent.remove(rainObj); }
    if (!v && rainObj && rainParent && !rainObj.parent) { rainParent.add(rainObj); rainParent = null; }
  }
  function enter() {
    ensure();
    S.inside = true; S.rest = null; S.hora = time.minutes / 60; S.doorK = 0;
    world.setDoor(DOOR, 0); world.state.doors[DOOR] = 0;
    scene.stub.visible = false; scene.crack.visible = false; setFar(false);
    S.sign = false; bus.emit('loop', 'liminar-casa-fresta', null, { on: false });
    piece = hub.attach.add('casa-d', { colliders: scene.colliders, lights: scene.lights });
    for (const a of scene.areas) if (!world.areas.includes(a)) world.areas.push(a);
    scene.root.visible = true; hideOutside(true);
    player.st.crouch = false; player.place({ x: ENTRY.x, z: ENTRY.z }, ENTRY.yaw);
    scene.update(0, { recados: 1, hora: S.hora, doors: { portaRua: 0 } });
    bus.emit('loop', 'liminar-casa-geladeira', 'geladeira', { pos: [X + 8.7, 1, Z + 1.55], gain: 2 });
    bus.emit('loop', 'liminar-casa-tom', 'casa_tom', { gain: 1 });
    S.hintT = progression.hasFlag('liminar:d:dica') ? -1 : 1.4; S.bipT = 4;
    bus.emit('liminar:casa', 'entrou', {});
  }
  function exit(why) {
    S.exitWhy = why;
    if (piece) { hub.attach.remove('casa-d'); piece = null; }
    if (scene) for (const a of scene.areas) { const i = world.areas.indexOf(a); if (i >= 0) world.areas.splice(i, 1); }
    if (scene) scene.root.visible = false;
    hideOutside(false);
    bus.emit('loop', 'liminar-casa-geladeira', null, { on: false });
    bus.emit('loop', 'liminar-casa-tom', null, { on: false });
    S.inside = false;
    if (why !== 'fim') {
      player.st.crouch = false; player.place({ x: RETURN.x, z: RETURN.z }, RETURN.yaw); player.freeSpot(RETURN.x, RETURN.z);
      world.setDoor(DOOR, 0); world.state.doors[DOOR] = 0;
      sfx('porta_fecha', { pos: DOOR_POS });
      if (why !== 'descanso') sanity.add(NUM.saidaSanidade, 'casa-saida');
    }
    if (why !== 'descanso') { S.rest = null; player.st.frozen = false; }
    if (hub.spaces.isArmed('d')) hub.spaces.disarm('d');
    S.armedBy = null;
    bus.emit('liminar:casa', 'saiu', { why });
  }

  function stepInside(dt, simT) {
    if (S.rest) stepRest(dt); else S.hora = time.minutes / 60;
    scene.update(simT, { recados: 1, hora: S.hora, doors: { portaRua: S.doorK } });
    if (S.hintT > 0 && (S.hintT -= dt) <= 0) { progression.flag('liminar:d:dica'); bus.emit('hint', tx('dica', '')); }
    if (!S.rest && (S.bipT -= dt) <= 0) { S.bipT = 11; sfx('secretaria_fim', { pos: [X + 3.95, 0.8, Z + 0.88], gain: 0.7 }); }
  }
  function stepOutside(dt) {
    if (S.closePend && !hub.spaces.inside) { closeNight(); return; }
    if (!armed()) { if (scene) { scene.stub.visible = false; scene.crack.visible = false; if (farOn) setFar(false); } return; }
    if (!scene) ensure();
    wrapDoor();
    // the sign: the crack, the fridge's hum and the machine's beep, only while the player is near the door
    const p = player.st, d = Math.hypot(p.x - DOORSPOT.x, p.z - DOORSPOT.z);
    const open = (world.state.doors[DOOR] ?? 0) > 0.04;
    scene.crack.visible = !open && d < 22;
    scene.stub.visible = open;
    setFar(d < 22);
    const near = d < 9;
    if (near && !S.sign) { S.sign = true; bus.emit('loop', 'liminar-casa-fresta', 'geladeira', { pos: DOOR_POS, gain: 1.4 }); }
    if (!near && S.sign) { S.sign = false; bus.emit('loop', 'liminar-casa-fresta', null, { on: false }); }
    if (near && (S.bipT -= dt) <= 0) { S.bipT = 9; sfx('secretaria_fim', { pos: DOOR_POS, gain: 0.55 }); }
    // crossing the open door is going in
    const crossing = p.z > SIDE_Z + 0.25 && p.z < SIDE_Z + 1.6 && Math.abs(p.x - DOORSPOT.x) < DOORSPOT.w / 2 + 0.15;
    if (doorOpen() && crossing) {
      if (!hub.spaces.enter('d')) { world.setDoor(DOOR, 0); hub.spaces.disarm('d'); bus.emit('hint', tx('bateu', 'A porta bateu.')); }
      return;
    }
    // from inside the men's room (come in by another way) the doorway stays shut
    if (inMens() && doorOpen()) world.setDoor(DOOR, 0);
  }

  // the summary of the night shows a line when it was abandoned (the tape's footer: `avisos`)
  if (ui && ui.showSummary && !ui.showSummary.__casa) {
    const raw = ui.showSummary;
    const wrapped = function (s) {
      if (!S.abandoned) return raw.call(ui, s);
      const warn = tx('avisoResumo', '');
      const done = raw.call(ui, { ...s, avisos: [warn, ...(s.avisos || [])] });
      // the footer of the tape is cut off at the bottom of the screen: the warning goes up under the heading, where it is read whole
      const tape = document.querySelector('#modal .tape'), p = tape && [...tape.querySelectorAll('.tf p')].find((e) => e.textContent === warn);
      if (p) {
        p.className = 'aviso-d'; p.dataset.avisoD = '1';
        p.style.cssText = 'margin:2px 0 6px;padding:4px 6px;border:2px solid #b3141f;color:#7a0d15;font-size:.74em;line-height:1.15';
        tape.querySelector('.th')?.after(p);
        tape.style.paddingTop = '12px'; tape.style.fontSize = 'calc(19px * var(--ts, 1))';
      }
      return done;
    };
    wrapped.__casa = true; ui.showSummary = wrapped;
  }

  const space = {
    id: 'd', kind: 'lugar', hidesCameras: true,
    beginNight(plan) {
      wrapDoor();
      S.tonight = Boolean(plan && plan.espacos && plan.espacos.d) && !plan.vazio && !plan.soVoz;
      S.armedBy = null; S.sign = false; S.abandoned = false; S.closePend = false; S.noteRead = 0; S.rest = null;
      events.state.cut = 0; player.st.frozen = false;
      if (scene) { scene.stub.visible = false; scene.crack.visible = false; if (farOn) setFar(false); }
    },
    canArm: () => false,              // the night's own arming is the event `casa-armar`; a Voice arms it through spaces.arm
    windowEnd: () => parseHM((cal.janela || ['01:30', '05:00'])[1]),
    onArm, onDisarm, enter, exit,
    update(dt, simT, info) { if (info.inside) { if (S.inside) stepInside(dt, simT); } else stepOutside(dt); },
    canArmNow, armNow,
    /** The clipboard of the night after an abandoned one (index.js asks the spaces too). */
    sheetLines() { return progression.hasFlag('casa:abandono:' + (night() - 1)) ? [tx('prancheta', '')] : []; },
    /** For the checks and the film mode: the house's state and a few levers (no answer of any secret here). */
    debug: {
      get state() { return { inside: S.inside, rest: S.rest ? { t: Math.round(S.rest.t * 10) / 10, second: S.rest.second } : null, closePend: S.closePend, abandoned: S.abandoned, exit: S.exitWhy, note: S.noteRead, hora: S.hora, stub: scene?.stub.visible ?? false, crack: scene?.crack.visible ?? false }; },
      ensure, get scene() { return scene; }, askRest, startRest,
    },
    describe() { return { armado: armed(), por: S.armedBy, dentro: S.inside, abandonada: S.abandoned, descansoEm: S.rest ? Math.round(S.rest.t * 10) / 10 : null, descansos: S.rested, bilhete: S.noteRead }; },
  };
  live = space;
  return space;
}
