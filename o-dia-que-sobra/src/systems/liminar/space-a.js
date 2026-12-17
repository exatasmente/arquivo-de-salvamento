// A: the promotion's station. At 03:33 (after the man of 03:33 has come) the door of the old depot leads to the same station in 1998: lit,
// clean, empty, its own wall clock, an attendant of the old uniform with his back turned. Not another plan: the same posto, dressed in
// another time (scenes/liminar/era1998.js), with the light and the picture changed by parameters, and everything given back exactly on the
// way out. Design: the channel's design document, 7.0 and 7.1 (not in this repository).
//
//   armed       spaces.js asks `canArm` once a second: tonight's plan allows A, week 3 or later, the depot event already seen and its door open
//               for the player (secrets.depositoOpen), the window 03:33 to 04:03 on the shop clock; spaces.js adds the rest (no recurring person
//               still to come, the Sun absent, not after 05:20). The sign: both clocks stop for a second, a yellow light under the depot door,
//               a 1998 radio jingle from the back; the door, opened, shows the depot lit warm with a new poster.
//   going in    walking through the open depot door, from the service area into the depot. The door shuts behind; the station is 1998.
//   inside      the clock runs five times faster (spaces.setRate(5)); the six cameras lose their signal every second (cameras.fail 'queda');
//               the outside world is not stepped (game.js); "save now" is refused (index.js); the calmness of the shop gives nothing back.
//   coming out  by the same door: back into the depot from the 1998 side (or by the floor of 05:20 from anywhere, with the cut). The window ends.
//   S6          the register only opens with the old coin (the flag `item:moeda-antiga`, given when the player ACCEPTED Rafael's coin at the counter):
//               paying spends the flag, sets `moeda:usada` and finds `s6`; inside, a time card whose date is opened at run time by vault.js
//               (openCoffee, the same sealed text as the S4). Nothing of the answer is in this file or in its data.
//
// `ctx` carries exactly: world, render, input, opts, rules, kit, interaction, inventory, ui, time, player, progression, sanity, entity, events, customers, traffic, tasks,
// chores, closing, cameras, narrative, office, lighting, weather, goals, hoses, cash, secrets, coffee, campaign, medication, audioSys, nonexistent, branches, prep, mirror,
// save, shift, data (this part's file is data.liminar['espacos-a']). Nothing else is needed from game.js: no part edits game.js or index.js.
// `hub`: { rules (the calendar), threats (the arbiter: begin/end/canStart/attention),
// breakers (mark/by/byChoice), spaces, attach (scenes/liminar/attach.js), plan() (tonight's plan from rules.nightPlan), lim() (progression.st.lim, the run's part) }.
import { parseHM } from './rules.js';
import { openCoffee } from '../vault.js';
import { buildEra1998, DEPOT } from '../../scenes/liminar/era1998.js';

const CAMS = ['cam1', 'cam2', 'cam3', 'cam4', 'cam5', 'cam6'];
/** The new picture inside 1998: almost no grime and a fuller ambient. Only the look's live uniforms (the shared objects every material holds), never
 *  `render.setLook` while playing: a look made again re-fills every material and its textures, and the browser complains of textures it cannot re-allocate. */
const LIVE_1998 = { uGrime: 0.06, uAmbK: 0.95 };
const WARM_LAMP = '#ffd9a0';
const inDepot = (x, z) => x > DEPOT.x + 0.2 && x < 24 && z > 14 && z < 20;

export function createSpaceA(bus, ctx, hub) {
  const { world, render, time, player, progression, sanity, entity, interaction, ui, cameras, customers, traffic, secrets, lighting } = ctx;
  const T = ctx.data?.liminar?.['espacos-a'] || {};
  const CAL = hub.rules?.posto || {};
  const win = (CAL.janela || ['03:33', '04:03']).map(parseHM);
  const RATE = CAL.taxaDoTempo || 5;
  const V = { sanidadePrimeira: -5, atencaoPrimeira: 1, atencaoFicha: 1, fecharPortaSanidade: -2, relogioInicio: '23:50', fechamento: '00:00', ...(T.visita || {}) };
  const THREE = render.THREE;
  const P = world.posto, br = P.breakers;

  let era = null;
  const S = { in: false, cams: [], offInter: [], visited: false, ficha: false, prevX: 0, prevZ: 0, out: false, camT: 0, t98: 0, stopT: 0, radio: null, radioClosed: false, saved: null, paying: false };
  const st = () => hub.spaces;
  const isInside = () => st().inside === 'a';
  const armedNow = () => st().isArmed('a');
  const ensure = () => { if (!era) era = buildEra1998({ render, world, attach: hub.attach, T: T.pecas || {} }); era.wantModels(); return era; };

  // ---- the radio: from the back of the station while armed, from the shop inside (until the promotion closes at 00:00 of 1998)
  function radio(where) {
    if (S.radio === where) return;
    if (S.radio) bus.emit('loop', 'liminar-a-radio', 'promocao_radio', { on: false });
    S.radio = where;
    if (where === 'fundos') bus.emit('loop', 'liminar-a-radio', 'promocao_radio', { pos: [22.5, 1.4, 17.5], gain: 0.4 });
    else if (where === 'loja') bus.emit('loop', 'liminar-a-radio', 'promocao_radio', { pos: [13.5, 1.6, 9.8], gain: 0.55 });
  }

  // ---- the depot door is the scene's own (game.js: a tap opens or closes it). Shutting it again on the open window, without going in, costs a little.
  const door = DEPOT.door;
  const keep = (id) => id.startsWith('porta-') || id.startsWith('liminar-a-');
  // (the scene's tap is the only one that sounds the door shutting: the door that closes by itself once its frame is clear does it in silence)
  bus.on('sfx', (name, o = {}) => {
    if (name !== 'porta_fecha' || !armedNow() || isInside() || !o.pos) return;
    if (Math.hypot(o.pos[0] - DEPOT.x, o.pos[2] - DEPOT.z) < 1.5) bus.emit('sanity:add', V.fecharPortaSanidade, 'promocao-porta');
  });

  // ---- S6: the register of 1998 only takes the old coin
  const hasCoin = () => progression.hasFlag('item:moeda-antiga');
  const paid = () => progression.hasFlag('moeda:usada');
  interaction.register({
    id: 'liminar-a-gaveta', reach: 2.2, priority: 3.5,
    aim: () => ({ box: world.aimBox('caixa', 0.06) }),
    enabled: () => isInside() && !st().describe().transicao && !ui.modalOpen && !S.paying,
    label: () => ({ text: hasCoin() ? (T.gaveta?.comMoeda || 'Pagar a gaveta com a moeda antiga') : paid() ? (T.gaveta?.vazia || 'Gaveta da registradora') : (T.gaveta?.semMoeda || 'Gaveta (SÓ MOEDA)') }),
    tap: () => {
      if (!hasCoin()) { bus.emit('sfx', 'porta_range', { pos: world.at('caixa', 1.1).toArray() }); bus.emit('hint', paid() ? (T.gaveta?.vaziaDica || 'A gaveta não abre mais.') : (T.gaveta?.semMoedaDica || 'A gaveta não abre.')); return; }
      payDrawer();
    },
  });
  async function payDrawer() {
    S.paying = true;
    progression.unflag('item:moeda-antiga');
    progression.flag('moeda:usada');
    const l = hub.lim(); if (l) l.s6 = true;
    bus.emit('sfx', 'promocao_gaveta', { pos: world.at('caixa', 1.1).toArray() });
    era?.setCoin(true);
    if (!S.ficha) { S.ficha = true; hub.threats.attention(V.atencaoFicha, 'promocao-ficha'); }
    bus.emit('secret:found', 's6');
    const s4 = await openCoffee();                     // the same sealed date as the café's, opened now and never kept in the clear
    const F = T.ficha || {};
    const lines = [...(F.linhas || [])];
    lines.push(s4 && s4.data ? (F.saida || 'Saída: {data}').replace('{data}', s4.data) : (F.semCripto || '...'));
    if (F.fim) lines.push(F.fim);
    await new Promise((resolve) => ui.menu({ title: F.titulo || 'FICHA DE PONTO', lines, items: [{ label: () => F.guardar || 'GUARDAR', act: () => { ui.closeModal(); resolve(); } }] }));
    bus.emit('liminar:s6', 'ficha');
    S.paying = false;
  }

  // the calm of the lit shop gives nothing back in 1998 (7.1: "sem recuperação lá dentro")
  bus.on('sanity:change', (_v, d, why) => { if (why === 'calma' && d > 0 && isInside()) sanity.add(-d, 'promocao'); });

  // ---- going in: dress the station, keep what it was
  function dressUp() {
    const sv = { breakers: {}, lights: [], power: [], pumps: [], shelves: [], stains: [], bins: [], bag: null, roots: [], hands: [], uni: null, light: null, colliders: [] };
    // the light: every breaker on (the authors kept), every lamp whole and lit, a warmer colour
    if (br) for (const a of br.areas) sv.breakers[a] = { on: br.isOn(a), por: hub.breakers.by(a) };
    if (br) for (const a of br.areas) br.setOn(a, true);
    for (const l of world.lights) {
      if (l.liminar) continue;
      sv.lights.push({ l, on: l.on, pisca: l.pisca, color: l.color, burnt: l.burnt });
      if (!lighting.isOn(l.id)) { sv.power.push(l.id); lighting.setPower(l.id, true); }
      l.on = true; l.pisca = false;
      if (l.kind !== 'placa') l.color = '#' + new THREE.Color(l.color).lerp(new THREE.Color(WARM_LAMP), 0.45).getHexString();
    }
    for (const id of P.lampIds || []) if (world.light(id)?.burnt) P.setBurnt(id, false);
    // the pumps show the prices of the time (pump 4 blank), both faces
    const bombas = T.pecas?.bombas || ['1,05', '1,07', '1,09', ''];
    (P.pumps || []).forEach((p, n) => { if (!p) return; sv.pumps.push([n, p.display.text]); p.setDisplay(bombas[(n - 1) % 4]); });
    // the shelves full of the packaging of 1998
    for (const s of world.shelves) { if (s.atras) continue; sv.shelves.push([s, s.vintage, s.stock]); s.setVintage?.(true); s.setStock?.(s.slots); }
    // no dirt, no full bin, no loose bag
    for (const s of Object.values(P.stains || {})) { sv.stains.push([s, s.dirt]); s.setDirt(0); }
    for (const b of Object.values(P.bins || {})) { sv.bins.push([b, b.full]); b.setFull(false); }
    if (P.bag) { sv.bag = P.bag.root.visible; P.bag.setVisible(false); }
    // nobody: the customers, their cars and the highway's traffic are hidden where they stand (and shown again on the way out)
    const hide = (o) => { if (o && o.visible) { sv.roots.push(o); o.visible = false; } };
    for (const c of customers.list || []) { hide(c.car?.root); hide(c.human?.root); }
    for (const v of traffic.vehicles || []) hide(v.root);
    // the old abandoned car of bay 9 leaves (bay 12's is swapped by the pieces), and so does its solid
    const ab = P.cars?.['carro-abandonado'];
    if (ab) { hide(ab.root); for (const c of world.colliders) if (c.id === 'carro-abandonado' && c.enabled !== false) { sv.colliders.push(c); c.enabled = false; } }
    // the shop clock of today: its hands are hidden behind the calendar of 1998
    for (const ch of P.props?.relogio?.dyn?.children || []) if (ch.visible) { sv.hands.push(ch); ch.visible = false; }
    // the picture: the new look takes the preset; both looks take a warmer ambient and a clearer air (lighting writes it every frame)
    const U = render.mode === 'novo' ? era?.uniforms() : null;
    if (U) { sv.uni = { U, was: {} }; for (const [k, v] of Object.entries(LIVE_1998)) if (U[k]) { sv.uni.was[k] = U[k].value; U[k].value = k === 'uAmbK' ? Math.max(U[k].value, v) : v; } }
    const raw = render.light, warm = new THREE.Color('#a08c6c'), tmp = new THREE.Color();
    render.light = (o) => raw({ ...o, ...(o.ambient !== undefined ? { ambient: tmp.set(o.ambient).lerp(warm, 0.55).getHex() } : {}), ...(o.fog !== undefined ? { fog: 0x140f0a, fogNear: 16, fogFar: 60 } : {}) });
    sv.light = raw;
    // nothing to do in 1998 but walk, open the doors and try the register: the work of today (a burnt lamp, a dirty floor, a shelf) waits outside
    for (const t of interaction.targets.values()) { if (keep(t.id)) continue; const en = t.enabled; S.offInter.push([t, en, Object.prototype.hasOwnProperty.call(t, 'enabled')]); t.enabled = () => false; }
    S.saved = sv;
  }
  function dressDown() {
    const sv = S.saved; if (!sv) return;
    S.saved = null;
    for (const [t, en, own] of S.offInter) { if (own) t.enabled = en; else delete t.enabled; }
    S.offInter = [];
    if (sv.light) render.light = sv.light;
    if (sv.uni) for (const [k, v] of Object.entries(sv.uni.was)) sv.uni.U[k].value = v;
    for (const ch of sv.hands) ch.visible = true;
    for (const c of sv.colliders) c.enabled = true;
    for (const o of sv.roots) o.visible = true;
    if (P.bag && sv.bag !== null) P.bag.setVisible(sv.bag);
    for (const [b, full] of sv.bins) b.setFull(full);
    for (const [s, dirt] of sv.stains) s.setDirt(dirt);
    for (const [s, vin, stock] of sv.shelves) { s.setVintage?.(vin); s.setStock?.(stock); }
    for (const [n, txt] of sv.pumps) P.pumps[n].setDisplay(txt);
    for (const { l, on, pisca, color, burnt } of sv.lights) { l.on = on; l.pisca = pisca; l.color = color; if (burnt && l.fixture?.setBurnt) P.setBurnt(l.id, true); }
    for (const id of sv.power) lighting.setPower(id, false);
    if (br) for (const [a, d] of Object.entries(sv.breakers)) { br.setOn(a, d.on); if (!d.on && d.por) hub.breakers.mark(a, d.por); }
  }

  const placeInDepot = (facingDoor) => {
    player.place(new THREE.Vector3(DEPOT.spot[0], 0, DEPOT.spot[1]), facingDoor ? Math.PI / 2 : player.st.yaw);
    world.setDoor(door, 0);
    S.prevX = player.st.x; S.prevZ = player.st.z;
  };

  const clockHours = () => (parseHM(V.relogioInicio) + S.t98 / 1.5) / 60;     // 1998's own hour, at the shift's usual pace (1 min = 1.5 s)
  const closedAt = (() => { const c = parseHM(V.fechamento), s = parseHM(V.relogioInicio); return (c > s ? c - s : c + 1440 - s) * 1.5; })();

  const space = {
    id: 'a', kind: 'lugar', hidesCameras: false,
    beginNight() { S.visited = false; S.ficha = false; S.stopT = 0; S.out = false; radio(null); if (era) { era.setArmed(false); era.setInside(false); } },
    canArm(info) {
      const plan = hub.plan();
      if (!plan?.espacos?.a || (info.week ?? progression.st.week) < (CAL.semanaMin || 3)) return false;
      const m = info.minutes ?? time.minutes;
      if (m < win[0] || m >= win[1]) return false;
      return progression.hasSeen('deposito-aberto') && secrets.depositoOpen();
    },
    windowEnd: () => win[1],
    onArm() {
      ensure().setArmed(true);
      // the sign: the shop clock and the clipboard's stop for one second
      if (st().rate === null) { st().setRate(0); S.stopT = 1; }
      radio('fundos');
    },
    onDisarm() { if (era && !isInside()) era.setArmed(false); if (!isInside()) radio(null); },
    enter() {
      ensure();
      S.stopT = 0;
      dressUp();
      era.setArmed(true); era.setInside(true); era.setCoin(paid());
      S.t98 = 0; S.radioClosed = false; era.setClock(clockHours());
      placeInDepot(false);
      S.out = false; S.camT = 0;
      st().setRate(RATE);
      S.in = true;
      if (!S.visited) { S.visited = true; bus.emit('sanity:add', V.sanidadePrimeira, 'promocao'); hub.threats.attention(V.atencaoPrimeira, 'promocao'); }
      if (!progression.hasFlag('promocao:dica')) { progression.flag('promocao:dica'); bus.emit('hint', T.dica || 'Lá dentro, o tempo é outro. Cada minuto custa cinco aqui fora.'); }
      radio('loja');
      bus.emit('sfx', 'promocao_corte', {});
    },
    exit(why) {
      S.in = false;
      dressDown();
      if (era) { era.setInside(false); era.setArmed(false); }
      placeInDepot(true);
      radio(null);
      bus.emit('sfx', 'promocao_corte', {});
      st().disarm('a');               // one visit a window
      bus.emit('liminar:promocao-saiu', why);
    },
    update(dt, _simT, info) {
      const x = player.st.x, z = player.st.z;
      if (info.inside) {
        if (!S.in) return;                 // (the first half of the cut: the station is not dressed yet)
        if ((S.camT -= dt) <= 0) { S.camT = 1; for (const h of S.cams) h?.end(); S.cams = CAMS.map((c) => cameras.fail(c, { kind: 'queda', secs: 2 })); }
        S.t98 += dt; era?.setClock(clockHours());
        if (!S.radioClosed && S.t98 >= closedAt) { S.radioClosed = true; radio(null); }
        if (!inDepot(x, z)) S.out = true;
        if (S.out && !inDepot(S.prevX, S.prevZ) && inDepot(x, z) && Math.abs(z - DEPOT.z) < 0.8) st().exit('porta');
        S.prevX = x; S.prevZ = z;
        return;
      }
      // outside
      if (S.stopT > 0 && (S.stopT -= dt) <= 0) { S.stopT = 0; if (st().rate === 0) st().restoreRate(); }
      const armed = armedNow();
      if (era) era.setArmed(armed);
      if (armed && S.radio !== 'fundos') radio('fundos'); else if (!armed && S.radio) radio(null);
      if (armed && !inDepot(S.prevX, S.prevZ) && S.prevX <= DEPOT.x + 0.2 && inDepot(x, z) && Math.abs(z - DEPOT.z) < 0.8 && st().canEnter('a').ok) st().enter('a');
      S.prevX = x; S.prevZ = z;
    },
    snapshotState() { return null; },
    restoreState() {},
    reset() { radio(null); S.stopT = 0; if (era) { era.setArmed(false); era.setInside(false); } if (S.saved) dressDown(); },
    describe() { return { visitou: S.visited, ficha: S.ficha, relogio98: era ? +clockHours().toFixed(3) : null, pecas: era ? era.describe() : null, radio: S.radio }; },
  };
  return space;
}
