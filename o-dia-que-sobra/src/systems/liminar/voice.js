// The Voice: a call that asks Heitor to go somewhere, by the office phone or by the intercom of the pump island (the liminal expansion, part 3).
// It speaks with the manager's voice (week 2), the sister's (week 3) and Heitor's own (week 4). A false call errs ONE detail the game has already
// shown (the day, the hour, a pump that does not exist, the name of the station, something the player did), each checkable in seconds on the
// clipboard, the wall clock, the pumps, the sign or the register; a true call errs nothing and warns of something real. The three premieres
// (nights 11, 16, 22) are false; the first true one is night 14 (the canopy's blackout); after that the plan of the night (rules.nightPlan) draws.
// No voice is recorded: the words are the dialogue box's babble (the caller's own timbre), the line's hiss and its dry cut are synthesized
// (audio/liminar/liminar-voz.js).
//
// A call rings when, all together: tonight's plan has one and its window is open; the phone is free (the narrative's free phase, no other ring);
// the arbiter lets the Voice start (the Sun absent, no other pressure, 16 s of calm, no branch, no modal); the player is not hiding; sanity < 90.
// Then this file prepares the call in `events.state.voz` and starts its event (data/liminar/eventos-voz.json, scripts systems/events/voz-*.js),
// so that nothing else of the event system runs while it lasts. Obeying a false call is never death: the stock room (-3), the parking lot (-6,
// the Sun's attention +1, and her approach forced when sanity is under 60) or, for Heitor's own voice, the door it names armed (spaces.js).
// Obeying a true one gives the edge (being where it said when the thing happens); ignoring it only loses it. "Save now" during a call is
// allowed and the call starts again from its beginning.
//
// `ctx` carries exactly: world, render, input, opts, rules, kit, interaction, inventory, ui, time, player, progression, sanity, entity, events, customers, traffic, tasks,
// chores, closing, cameras, narrative, office, lighting, weather, goals, hoses, cash, secrets, coffee, campaign, medication, audioSys, nonexistent, branches, prep, mirror,
// save, shift, data (this part's file is data.liminar['voz']). Nothing else is needed from game.js: no part edits game.js or index.js.
// `hub`: { rules (the calendar), threats (the arbiter: begin/end/canStart/attention),
// breakers (mark/by/byChoice), spaces, attach (scenes/liminar/attach.js), plan() (tonight's plan from rules.nightPlan), lim() (progression.st.lim, the run's part) }.
// Everything is a function of the seed, the night and the game clock; nothing reads a real clock or draws an unseeded number.
import { mulberry32 } from '../../rng.js';
import { buildIntercom, INTERFONE_POS } from '../../models/liminar/interfone.js';

export const VOICE_EVENTS = { gerente: 'voz-gerente', irma: 'voz-irma', heitor: 'voz-heitor' };
export const DETAILS = ['dia', 'hora', 'bomba', 'posto', 'feito'];
const SPACE_DOORS = ['d', 'b', 'a'];
const fill = (s, v) => String(s ?? '').replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined ? v[k] : m));
const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;

export function createVoice(bus, ctx, hub) {
  const { time, progression, sanity, entity, ui, events, narrative, interaction, world, render, player, cash, tasks, nonexistent, data } = ctx;
  const TX = data.liminar?.voz;
  if (!TX || !TX.abre) return null;
  const cfg = hub.rules.voz || {};
  const SEC_RING = TX.tocarSeg ?? 30, OBEY_MIN = Math.round((TX.obedecerSeg ?? 90) / 1.5), SAN_MAX = cfg.sanidadeMax ?? 90;

  // ---- the intercom: a piece of the station, shown from week 2 (the week of the first video never sees it)
  const prop = buildIntercom(render, { pos: INTERFONE_POS });
  const piece = hub.attach.add('interfone', { object3D: prop.root, colliders: [prop.collider], update: (t) => prop.update(t), dispose: () => prop.dispose() }, { visible: false });
  const wantModel = () => { if (piece.visible && render.mode === 'novo') prop.loadModel(); };
  prop.setMode(render.mode);
  render.onMode?.((m) => { prop.setMode(m); wantModel(); });

  let clock = 0;            // real seconds of this system (it is stepped only while the night runs)
  let N = null;             // tonight: { voz, verdadeira, estreia, at, until, device, detail, ..., st: 'wait' | 'live' | 'done' | 'none' }
  let live = null;          // the call in progress (events.state.voz)
  let obey = null;          // what was promised after IR AGORA: { voz, verdadeira, fato, areas, until, at, esp }
  let ring = null;          // the intercom ringing: { until, onAnswer, onMissed }
  let hold = null;          // the line left open: { onBack }
  let stash = null;         // a saved state that arrived before the night opened
  const log = [];
  const note = (m) => { log.push(`${time.text ? time.text() : Math.round(time.minutes)} ${m}`); if (log.length > 24) log.shift(); };
  const areaNow = () => world.areaAt(player.st.x, 1, player.st.z)?.id || 'externa';
  const loopKey = 'liminar-voz', lineKey = 'liminar-voz-linha';

  // ---- the two places a call is taken: the intercom (its own target) and, while the line waits, the office phone's handset on the desk
  interaction.register({
    id: 'liminar-interfone', reach: 2.6, priority: 2,
    aim: () => ({ c: prop.aimCenter, r: 0.22 }),
    enabled: () => piece.visible && live?.device === 'interfone' && Boolean(ring || hold),
    label: () => ({ text: ring ? TX.rotulos.atender : TX.rotulos.voltarInterfone }),
    tap: () => { if (ring) answerIntercom(); else if (hold) back(); },
  });
  interaction.register({
    id: 'liminar-voz-fone', reach: 2.6, priority: 2,
    aim: () => ({ box: world.aimBox('telefone', 0.3) }),
    enabled: () => live?.device === 'telefone' && Boolean(hold),
    label: () => ({ text: TX.rotulos.voltarTelefone }),
    tap: () => back(),
  });
  const devicePos = (dev) => (dev === 'interfone' ? prop.speakerPos : world.at('telefone', 0.9).toArray());
  function stopRing() { if (!ring) return; ring = null; prop.setRinging(false); bus.emit('loop', loopKey, 'interfone_toca', { on: false }); }
  function answerIntercom() {
    const r = ring; if (!r) return;
    stopRing(); bus.emit('sfx', 'interfone_atende', { pos: prop.speakerPos });
    r.onAnswer();
  }
  function back() { const h = hold; if (!h) return; h.onBack(); }

  // ---- tonight's call
  function planNight(plan) {
    const v = plan.voz;
    if (!v) return { st: 'none' };
    const rng = mulberry32((Math.floor(progression.st.seed) || 1) * 7919 + plan.day * 131 + 3);
    const r = [rng(), rng(), rng(), rng(), rng(), rng()];     // always drawn, in this order
    const [a, b] = v.janela;
    return {
      st: 'wait', day: plan.day, week: plan.week, voz: v.voz, verdadeira: v.verdadeira, estreia: v.estreia,
      at: v.estreia ? a : a + Math.floor(r[0] * (b - a) * 0.5), until: b,
      device: TX.aparelhoEstreia?.[String(plan.day)] ?? (r[1] < 0.5 ? 'interfone' : 'telefone'),
      detail: v.verdadeira ? null : (TX.detalheEstreia?.[String(plan.day)] ?? DETAILS[Math.floor(r[2] * DETAILS.length)]),
      trueDetail: r[3] < 0.5 ? 'dia' : 'hora', placePick: r[4], wrongPick: r[5], first: false,
    };
  }
  /** The night's call may ring now? (the arbiter's own reasons come from canStart) */
  function whyNotRing() {
    const m = time.minutes;
    if (!N || N.st !== 'wait') return 'estado';
    if (m < N.at) return 'cedo';
    if (m > N.until) return 'tarde';
    if (N.day === 16 && N.estreia && !progression.hasSeen('rafael-volta') && m < N.at + 60) return 'rafael';
    if (narrative.phase !== 'free' || narrative.ringing || narrative.extraRinging) return 'telefone';
    if (entity.hidden) return 'escondido';
    if (!(sanity.value < SAN_MAX)) return 'sanidade';
    const mine = reserved(); if (mine) events.state.hold = false;      // (our own reservation is not a branch)
    const c = hub.threats.canStart('voz');
    if (mine) events.state.hold = HOLD;
    if (!c.ok) return c.why;
    return null;
  }
  // The event system runs before the expansion in a frame, and starts its next event the very frame the 16 s of calm are over: a call that is
  // ready would lose every race on a night of low sanity. So, once everything else lets the call ring and only the calm is left, the Voice
  // holds its turn (`events.state.hold`, the same lock a story branch uses, marked as ours) and lets it go the moment it rings or cannot.
  const HOLD = 'voz';
  const reserved = () => events.state.hold === HOLD;
  const release = () => { if (reserved()) events.state.hold = false; };
  function tryRing() {
    if (N.st === 'wait' && time.minutes > N.until) { N.st = 'none'; release(); note('a janela passou'); return; }
    const why = whyNotRing();
    if (why === 'calma') { if (!events.state.hold) events.state.hold = HOLD; return; }
    // the precedence (the Voice before the Substitute, the cutouts and the spaces): two game minutes before the window opens, with nobody
    // acting, the turn is held, so that the systems stepped before this one in the same frame do not take the opening minute
    if (why === 'cedo' && time.minutes >= N.at - 2 && !events.state.hold && !events.active && !hub.threats.current) { events.state.hold = HOLD; return; }
    if (why === 'cedo' && reserved()) return;
    if (why !== 'evento') release();
    if (why) return;
    release();
    if (!hub.threats.begin('voz', 240)) return;
    live = makeLive();
    events.state.voz = live;
    if (!events.trigger(VOICE_EVENTS[N.voz])) { live = null; events.state.voz = null; hub.threats.end('voz'); note('o evento não começou'); return; }
    N.st = 'live'; note(`toca ${N.voz} (${N.verdadeira ? 'verdadeira' : 'falsa'}) no ${N.device}`);
  }

  // ---- what is said: the detail against this minute, the request, where it sends
  const dayName = () => TX.dias[progression.calendar().dia] || 'segunda';
  function values(kind, wrong) {
    const m = time.minutes, h = Math.max(0, Math.floor(m / 60)), H = TX.horas;
    if (kind === 'dia') {
      const order = TX.diasOrdem, i = order.indexOf(dayName());
      return { dia: wrong ? order[(i + 1 + Math.floor(N.wrongPick * 2)) % order.length] : dayName() };
    }
    if (kind === 'hora') {
      if (wrong) return wrongHour(m);
      return { hora: m % 60 >= 30 ? `quase ${H[Math.min(H.length - 1, h + 1)]}` : (h === 0 ? 'meia-noite e pouco' : `${H[h]} e pouco`) };
    }
    if (kind === 'bomba') return { n: TX.bombasErradas[Math.floor(N.wrongPick * TX.bombasErradas.length)] };
    if (kind === 'posto') return { posto: TX.postosErrados[Math.floor(N.wrongPick * TX.postosErrados.length)] };
    if (kind === 'feito') return { feito: cash.opened && !cash.closed ? TX.feito.fechou : TX.feito.abriu };
    return {};
  }
  // The wrong hour must stay wrong for as long as the player may take to check it: the clock runs while the line is open (CONFERIR, 40 real
  // seconds, about 27 game minutes) and on the walk back. So the hour said is at least two hours away from the clock both now and at the end of
  // that time: an hour already gone ("meia-noite e pouco" at 02:40, the clock only moves away from it) or one far ahead ("quase cinco" at 01:30).
  const CHECK_MIN = () => (cfg.conferirSeg ?? 40) * 60 / (time.secondsPerHour || 90) + 20;
  const HOUR_GAP = 120;
  function wrongHour(m, pick = N.wrongPick) {
    const H = TX.horas, reach = m + CHECK_MIN();
    const kb = Math.floor((m - HOUR_GAP - 15) / 60);                                        // "<k> e pouco" means k:00 to k:15
    const kf = Math.min(H.length - 1, Math.ceil((reach + HOUR_GAP + 10) / 60));            // "quase <k>" means k-1:45 to k:00
    const fwdOk = kf * 60 - 15 >= reach + HOUR_GAP;
    const back = kb >= 0 && (pick < 0.5 || !fwdOk);
    if (back) return { hora: kb === 0 ? 'meia-noite e pouco' : `${H[kb]} e pouco`, centro: kb * 60 + 8 };
    return { hora: `quase ${H[kf]}`, centro: kf * 60 - 8 };
  }
  /** "feito" errs only while the register says the opposite; after the closing it would not, so it falls back to the day. */
  const detailNow = (kind) => (kind === 'feito' && cash.closed ? 'dia' : kind);
  function pickPlace() {
    const reg = SPACE_DOORS.filter((id) => { const sp = hub.spaces.get(id); return sp && sp.kind !== 'planta'; });
    const pool = reg.length ? reg : SPACE_DOORS;
    return pool[Math.floor(N.placePick * pool.length) % pool.length];
  }
  /** A true call says something the game already knows and that is so: the blackout to come, a hunt, an unknown customer, a late task, the
   *  clipboard. Every branch is a fact the player can check; there is no call "just to know you are fine" (it would carry nothing). */
  function trueFact() {
    const m = time.minutes, V = TX.verdadeira;
    if (blackoutPromisable()) return { fato: 'apagao', text: V.apagao.pedido, areas: V.apagao.destino, until: 345 };      // (the warning holds until the blackout comes)
    const hunt = progression.st.week >= 4 && (entity.S.hunts || []).find((h) => !h.done && h.at >= m && h.at <= m + 45);
    if (hunt) return { fato: 'caca', text: V.caca.pedido, areas: V.caca.destino, at: hunt.at, until: hunt.at + 5 };
    const who = (nonexistent?.plan || []).filter((p) => !p.done && p.at > m + 5).sort((a, b) => a.at - b.at)[0];
    if (who) return { fato: 'cliente', text: fill(V.cliente.pedido, { hora: hm(who.at) }), at: who.at };
    const pend = tasks.pending();
    const t = pend.find((x) => !['fechar-caixa', 'telefone'].includes(x.id) && x.kind !== 'carro' && x.kind !== 'cliente' && x.text);
    if (t) return { fato: 'tarefa', text: fill(V.tarefa.pedido, { tarefa: t.text.replace(/\s*[[(].*$/, '').replace(/:.*$/, '').toLowerCase() }) };
    if (!cash.closed) return { fato: 'caixa', text: V.caixa.pedido };
    return { fato: 'emdia', text: V.emdia.pedido };
  }
  // The blackout is promised only if it can come: in tonight's plan and not yet seen, its own check passing now (the canopy lit, pump 4 free),
  // early enough, and no event on or still to come tonight that waits for the player and holds the event system (the sign's: it may hold until
  // 05:45). Otherwise the true call says another fact.
  const HOLDERS = ['a-placa'];
  function blackoutPromisable() {
    const plan = events.plan || [];
    if (!plan.some((p) => p.id === 'apagao-cobertura') || progression.hasSeen('apagao-cobertura') || events.active === 'apagao-cobertura') return false;
    if (time.minutes > 300) return false;
    if (HOLDERS.some((id) => events.active === id || (plan.some((p) => p.id === id) && !progression.hasSeen(id)))) return false;
    try { return Boolean(blackoutCan && blackoutCan({ world, customers: ctx.customers, progression })); } catch { return false; }
  }
  function compose() {
    const voz = N.voz, lines = [TX.abre[voz]];
    if (!N.verdadeira) {
      const kind = detailNow(N.detail), val = values(kind, true);
      lines.push(fill(TX.detalhe[kind][voz], val));
      if (voz === 'heitor') {
        const esp = pickPlace(), P = TX.falsa.heitor.lugares[esp];
        lines.push(fill(TX.falsa.heitor.pedido, { lugar: P.fala }));
        N.promise = { fato: 'falsa', areas: P.destino, esp };
      } else { lines.push(TX.falsa[voz].pedido); N.promise = { fato: 'falsa', areas: TX.falsa[voz].destino }; }
      N.said = { detalhe: kind, errado: true, valor: Object.values(val)[0], centro: val.centro ?? null };
    } else {
      const kind = N.trueDetail, val = values(kind, false), f = trueFact();
      lines.push(fill(TX.detalhe[kind][voz], val), f.text);
      N.promise = { fato: f.fato, areas: f.areas || null, at: f.at ?? null, until: f.until ?? null };
      N.said = { detalhe: kind, errado: false, valor: Object.values(val)[0], fato: f.fato };
    }
    N.lines = lines;
    return lines;
  }

  // ---- the live call: what the event script (systems/events/voz-chamada.js) asks of this file
  function makeLive() {
    const L = {
      voz: N.voz, device: N.device, text: TX, started: false, cancelled: false, drop: null,
      ring(onAnswer, onMissed) {
        if (L.device === 'telefone') return narrative.ringExtra(SEC_RING, () => { bus.emit('loop', lineKey, 'linha_chiado', { on: true, pos: devicePos('telefone') }); return onAnswer(); }, onMissed);
        ring = { until: clock + SEC_RING, onAnswer: () => { bus.emit('loop', lineKey, 'linha_chiado', { on: true, pos: prop.speakerPos }); onAnswer(); }, onMissed };
        prop.setRinging(true);
        bus.emit('loop', loopKey, 'interfone_toca', { on: true, pos: prop.speakerPos });
        if (!ui.modalOpen) ui.say('Heitor', TX.falas.toca, { seed: 17, ms: 2600 });
        return true;
      },
      answer() {
        const lines = compose();
        N.calledAt = time.minutes;
        const menuLines = [N.lines[N.lines.length - 1]];
        N.first = !progression.hasFlag('liminar:voz-dica');      // (the one-line lesson, once a game: on the first call ever answered)
        if (N.first) { menuLines.push(TX.dica); progression.flag('liminar:voz-dica'); }
        note(`atendeu: ${lines.join(' / ')}`);
        return { speaker: TX.quem[N.voz], seed: TX.semente[N.voz] ?? 77, voiceSeed: TX.semente[N.voz] ?? 77, self: N.voz === 'heitor', lines, title: TX.menu.titulo[N.device], menuLines, conferirSeg: cfg.conferirSeg ?? 40 };
      },
      hold(on, onBack) {
        if (on) { hold = { onBack, since: clock }; if (N.first) bus.emit('hint', TX.dica); ui.say('Heitor', N.device === 'telefone' ? TX.falas.conferirTelefone : TX.falas.conferirInterfone, { seed: 17, ms: 2600 }); note('conferir: a linha fica aberta'); }
        else hold = null;
      },
      decide(choice) { settleCall(choice); },
      abort() { settleCall(L.cancelled ? 'sol' : 'interrompida'); },
    };
    return L;
  }
  function settleCall(choice) {
    if (!live) return;
    const was = live; live = null; events.state.voz = null;
    stopRing(); hold = null;
    bus.emit('loop', lineKey, 'linha_chiado', { on: false });
    if (['ir', 'desligar', 'caiu'].includes(choice)) bus.emit('sfx', 'linha_corte', { pos: devicePos(was.device) });
    hub.threats.end('voz');
    N.choice = choice;
    if (choice === 'sol') { N.st = 'wait'; note('a Sol tomou a vez: a chamada volta depois'); return; }
    N.st = 'done'; note(`fim: ${choice}`);
    if (choice === 'caiu') ui.say('Heitor', TX.falas.caiu, { seed: 17, ms: 2400 });
    if (choice === 'ir' && N.promise && !['cliente', 'tarefa', 'caixa', 'emdia'].includes(N.promise.fato)) {
      obey = { voz: N.voz, verdadeira: N.verdadeira, fato: N.promise.fato, areas: N.promise.areas, esp: N.promise.esp ?? null, at: N.promise.at ?? null, until: N.promise.until ?? time.minutes + OBEY_MIN };
      ui.say('Heitor', TX.falas.ir, { seed: 17, ms: 2000 });
    }
  }
  bus.on('liminar:sol-manda', (who) => {
    if (who !== 'voz' || !live) return;
    if (ring && live.device === 'interfone') { live.cancelled = true; stopRing(); }      // the intercom stops ringing; the event ends and the call waits for later
    else if (hold && live.drop) live.drop();                                          // the open line drops
    // (the office phone cannot be silenced from outside: it rings its 30 s, as every phone event of the game)
  });

  // ---- obeying: the price of a false call, the edge of a true one
  function arrive(o) {
    const F = TX.falsa, V = TX.verdadeira;
    if (!o.verdadeira) {
      if (o.voz === 'gerente') { sanity.add(-3, 'voz'); ui.say('Heitor', F.gerente.chegada, { seed: 17, ms: 3200 }); }
      else if (o.voz === 'irma') {
        sanity.add(-6, 'voz'); hub.threats.attention(1, 'voz-irma');
        if (sanity.value < 60) entity.S.forceApproach = true;
        ui.say('Heitor', F.irma.chegada, { seed: 17, ms: 3200 });
      } else {
        const ok = o.esp ? hub.spaces.arm(o.esp, { by: 'voz', until: time.minutes + 40 }) : false;
        o.armed = ok; ui.say('Heitor', F.heitor.chegada, { seed: 17, ms: 3200 });
        note(`os fundos: ${o.esp} ${ok ? 'armado' : 'não armou (' + hub.spaces.whyNotArm(o.esp) + ')'}`);
      }
    } else { sanity.add(4, 'voz'); ui.say('Heitor', V[o.fato]?.chegada || '', { seed: 17, ms: 3200 }); }
    note(`obedeceu: ${o.voz} ${o.fato}`);
    lastObey = { ...o, em: areaNow() };
  }
  let lastObey = null;
  // A true call must come true. The blackout it warns of is an event of events.json that the event system may push back (a long event before it)
  // or drop (its window plus 30 min passed): once the clock is past the blackout's own hour and a few minutes past the call, with the event system
  // free and the event's own check passing (the canopy on, pump 4 free), the Voice starts it by the public door (`events.trigger`).
  let blackoutCan = null;
  import('../events/apagao-cobertura.js').then((m) => { blackoutCan = m.can; }, () => {});
  const BLACKOUT_AT = 120;
  function keepPromise() {
    if (!N || N.st !== 'done' || N.promise?.fato !== 'apagao' || N.kept) return;
    if (progression.hasSeen('apagao-cobertura') || events.active === 'apagao-cobertura') { N.kept = true; return; }
    const m = time.minutes;
    if (m < Math.max(BLACKOUT_AT, (N.calledAt ?? 0) + 8) || m > 330 || events.active || events.state.hold || ui.modalOpen) return;
    if (!hub.threats.canStart('voz').ok || hub.spaces?.inside) return;      // (the arbiter: the Sun, another pressure, a space, the calm)
    try { if (!blackoutCan || !blackoutCan({ world, customers: ctx.customers, progression })) return; } catch { return; }
    N.kept = true;
    if (events.trigger('apagao-cobertura')) note('o apagão que a voz avisou');
  }
  bus.on('event:start', (id) => {
    if (id === 'apagao-cobertura' && N) N.kept = true;
    if (id === 'apagao-cobertura' && obey?.fato === 'apagao') { const o = obey; obey = null; if (o.areas.includes(areaNow())) arrive(o); else note('o apagão veio longe da loja'); }
  });
  function checkObey() {
    const m = time.minutes, o = obey;
    if (o.fato === 'falsa') { if (o.areas.includes(areaNow())) { obey = null; arrive(o); } else if (m > o.until) { obey = null; note('não foi'); } return; }
    if (o.fato === 'caca' && m >= o.at) { obey = null; if (o.areas.includes(areaNow())) arrive(o); return; }
    if (m > o.until) obey = null;
  }

  function stopAll() {
    release();
    if (live) { const L = live; live = null; events.state.voz = null; if (!L.started) hub.threats.end('voz'); }
    stopRing(); hold = null;
    bus.emit('loop', lineKey, 'linha_chiado', { on: false });
  }

  const api = {
    get state() { return N ? N.st : null; },
    get intercom() { return prop; },
    get piece() { return piece; },
    beginNight(plan) {
      stopAll(); obey = null; lastObey = null; log.length = 0;
      piece.show(plan.week >= (cfg.semanaMin || 2));
      wantModel();
      N = planNight(plan);
      if (stash) { api.restoreState(stash); stash = null; }
    },
    update(dt) {
      clock += dt;
      if (ring && clock >= ring.until) { const r = ring; stopRing(); r.onMissed(); }
      if (obey) checkObey();
      keepPromise();
      if (N && N.st === 'wait') tryRing();
    },
    /** "Save now" during a call: allowed; the call starts again from its beginning (EXACTNESS_NOTES). */
    whyNotNow() { return null; },
    snapshotState() {
      if (!N) return null;
      const st = N.st === 'done' ? 'feita' : N.st === 'none' ? 'nenhuma' : 'espera';
      const out = { st };
      if (obey) out.obey = { voz: obey.voz, v: obey.verdadeira ? 1 : 0, fato: obey.fato, areas: obey.areas, esp: obey.esp, at: obey.at, ate: obey.until };
      return out;
    },
    restoreState(s) {
      if (!N) { stash = s; return; }
      stopAll();
      if (s?.st === 'feita') N.st = 'done'; else if (s?.st === 'nenhuma') N.st = 'none'; else if (N.st !== 'none') N.st = 'wait';
      const o = s?.obey;
      obey = o && typeof o === 'object' && Array.isArray(o.areas) ? { voz: String(o.voz), verdadeira: o.v === 1, fato: String(o.fato), areas: o.areas.map(String).slice(0, 4), esp: SPACE_DOORS.includes(o.esp) ? o.esp : null, at: Number.isFinite(o.at) ? o.at : null, until: Number(o.ate) || 0 } : null;
    },
    reset() { stopAll(); obey = null; N = null; },
    /** For the test tool: the wrong hour a false call would say at game minute `m` (and the minute its words mean), for a given draw. */
    wrongHourAt: (m, pick = 0.2) => wrongHour(m, pick),
    /** The minutes the player may take to check, the line open and the walk back (the wrong hour stays two hours off over all of it). */
    get checkMinutes() { return CHECK_MIN(); },
    describe() {
      return {
        noite: N && { voz: N.voz, verdadeira: N.verdadeira, estreia: N.estreia, toca: N.at, ate: N.until, aparelho: N.device, detalhe: N.detail, estado: N.st, escolha: N.choice ?? null, linhas: N.lines ?? null, dito: N.said ?? null, promessa: N.promise ?? null, cumprida: Boolean(N.kept) },
        chamada: live ? { aparelho: live.device, tocando: Boolean(ring), espera: Boolean(hold) } : null,
        porque: N && N.st === 'wait' ? whyNotRing() : null,
        obediencia: obey, obedeceu: lastObey,
        interfone: { visivel: piece.visible, modo: prop.mode, modelo: prop.modelState },
        podeApagao: blackoutPromisable(),
        log: log.slice(-10),
      };
    },
  };
  return api;
}
