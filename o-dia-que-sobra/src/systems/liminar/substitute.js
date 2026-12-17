// The Substitute: Heitor, from behind, doing the work he left for later (design 4). The post does not want to kill the attendant: it wants one that stays.
// He never shows his face, never speaks, never chases and never attacks. He only does the player's tasks, out of sight, and does them wrong.
//
//   a work (his machine): dormindo -> sombra -> obra -> feito -> dormindo   (and, when the player comes in time, sombra -> some)
//     dormindo  nothing. A work may start when, together: week >= 2 and the night is not the doubled one; the closing has not begun; a task he may close
//               (`repor`, `lixo`, a jammed pump 1 to 3, a tripped breaker) has been pending for 20 game minutes; the player is outside the area of that task
//               AND is not looking at it; the Sun is `ausente` or `observacao`; no dialogue or payment is open; 35 minutes have passed since the last work;
//               tonight's ceiling (the plan: week 2 0-1, week 3 1-2, week 4 2-3, from the night's seed) is not reached; and the arbiter (threats.js) lets
//               him start (one pressure at a time, 16 s of calm). He is never in the shop with a customer in it, and waits while a stranger is on the cameras.
//     sombra    8 to 14 real seconds: the area's camera shows Heitor working (cameras.ghost, kind 'voce'). The place itself is empty. If the player comes
//               into the area now, he does nothing and goes away in 12 s, at no cost: that is the defence.
//     obra      5 to 9 s more. If the player comes into the area now he finds him, standing with his back turned, working; within 3 m he does not turn:
//               he is gone (sanity -4, `event:seen`). Nothing changes in the world while the player is in the area or looks at the place: the work waits (45 s at most).
//     feito     the world changes (4.2), the task is checked on the clipboard by itself with an hour that cannot be (rules.impossibleStamp), the punch clock
//               clicks far away and a few short steps go away from the place. Registered as an incident `tarefa-feita-por-outro`.
//   The Sun rules: with her in `aproximacao`, `perseguicao` or `ataque` the work in hand is undone (he goes, the world does not change).
//
// What is wrong afterwards, and how the player undoes it (every undoing pays as an ordinary task, and clears the check):
//   repor  full shelf of the packaging of 1998        -> hold 6 s on "Recolher", carry the refuse to the container, restock it
//   bomba  pump running with no car, nozzle on the floor, a dry stain that grows into a cleaning task -> close the valve (hold), then the squeegee
//   quadro the canopy's breaker off, the board's door open (marked 'substituto' in breakers.js)       -> switch it on again (hold)
//   lixo   the bags are leaning on the storeroom door  -> carry them to the container
// At 06:00 each work that is still wrong is one error (-5), the manager's trust goes down 1 at most once a night, and the hidden counter `sub` (0..5) moves
// (rules.subAfterNight). The counter makes three warnings, never told as a number: the punch is already punched (the night after `sub` 2), the manager's
// line on the 05:50 call (after `sub` 3), and ending 4 by way 4b (after `sub` 4, at the opening of the night). This file only brings the state to the point
// where the ending is asked: it emits `liminar:fim-4b` with `{ sub, dia }` when the night opens with `sub` >= 4. The scene of the ending is part 6's.
//
// `ctx` carries exactly: world, render, input, opts, rules, kit, interaction, inventory, ui, time, player, progression, sanity, entity, events, customers, traffic, tasks,
// chores, closing, cameras, narrative, office, lighting, weather, goals, hoses, cash, secrets, coffee, campaign, medication, audioSys, nonexistent, branches, prep, mirror,
// save, shift, data (this part's file is data.liminar['substituto']). Nothing else is needed from game.js: no part edits game.js or index.js.
// `hub`: { rules (the calendar), threats (the arbiter: begin/end/canStart/attention), breakers, attach, plan(), lim() } (systems/liminar/index.js). The sounds are audio/liminar/liminar-substituto.js; the texts, data/liminar/substituto.pt-BR.json.
import { mulberry32 } from '../../rng.js';
import { buildHuman } from '../../models/human.js';
import { poseWalk } from '../../look.js';
import { subAfterNight, subWarnings, impossibleStamp, parseHM } from './rules.js';
import { shelfStand, workPath, yawTo, camSpot } from '../events/substituto-lib.js';

const DEFAULT_TEXT = {
  avisos: { primeiraObra: 'Esta tarefa está marcada como feita, e você não a fez. Confira.', encontro: 'Quem tem a sua cara não deve estar aqui.', refugo: 'Leve ao contêiner, nos fundos, e reponha de novo.', refugoTrava: 'Leve o refugo ao contêiner, nos fundos.' },
  rotulos: { recolher: 'Recolher a reposição errada (segure)', registro: 'Fechar o registro da bomba {n} (segure)', disjuntor: 'Religar a cobertura das bombas (segure)', saco: 'Pegar o saco deixado na porta do depósito', conteiner: 'Jogar no contêiner', ocupado: 'Suas mãos estão ocupadas' },
  prancheta: { pontoBatido: 'Você já bateu o ponto.' },
  ligacao: { video: 'O vídeo mostra você no estoque e no balcão ao mesmo tempo.' },
  tempos: { sombraMin: 8, sombraMax: 14, obraMin: 5, obraMax: 9, someEm: 12, esperaMax: 45, recolher: 6, registro: 3, disjuntor: 1.6, encontroMetros: 3, encontroSanidade: 4, manchaCresceMin: 8 },
  bomba: { combustivel: 'comum' },
};
const merge = (a, b) => { const o = { ...a }; for (const k of Object.keys(b || {})) o[k] = a[k] && typeof a[k] === 'object' && typeof b[k] === 'object' ? merge(a[k], b[k]) : b[k]; return o; };
const HEITOR = { seed: 41, skin: '#c8a07a', hair: '#1f1a16', outfit: 'civil', glove: 'none', shirt: '#86652a', pants: '#2e3c4e', height: 1.75, build: 'mid' };
const SECS_PER_MIN = 1.5;           // real seconds of a game minute in the shift (the pace of the clock)
const STAGES = ['dormindo', 'sombra', 'obra', 'some'];

export function createSubstitute(bus, ctx, hub) {
  const { world, render, interaction, inventory, ui, time, player, progression, entity, tasks, chores, closing, cameras, kit, customers, sanity } = ctx;
  if (!world || !cameras || !tasks || !chores) return null;
  const THREE = render.THREE;
  const CFG = hub.rules?.substituto || {};
  const T = merge(DEFAULT_TEXT, ctx.data?.liminar?.substituto || {});
  const TM = T.tempos;
  const posto = world.posto;
  const br = posto.breakers;
  const ELIG = new Set(CFG.tarefasElegiveis || ['repor', 'lixo', 'bomba', 'disjuntor']);
  const BOMBAS = CFG.bombasValidas || [1, 2, 3];
  const PEND = CFG.tarefaPendenteMin ?? 20, FOLGA = CFG.folgaEntreObrasMin ?? 35, ULTIMO = CFG.ultimoMinuto ?? 300;
  const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const sfx = (n, o = {}) => bus.emit('sfx', n, o);
  const lim = () => hub.lim();

  // ------------------------------------------------------------------ the state
  const S = {
    st: 'dormindo', t: 0, dur: 0, wait: 0,
    job: null, ghost: null, body: null, bodyGone: false, rng: mulberry32(1), plan: null, day: 0,
    obras: [],                       // the works done tonight (records); the wrong ones among them are charged at 06:00
    lastEnd: -999, pend: new Map(), settled: false, occ: false, open: 0, bags: 0, ensured: false,
  };
  const recById = (id) => S.obras.find((r) => r.id === id);

  // ------------------------------------------------------------------ the world, as the player stands in it
  const areaOf = (x, z) => world.areaAt(x, 1, z)?.id || 'externa';
  const camOf = (area, x) => ({ loja: 'cam1', estoque: 'cam4', servico: 'cam5', deposito: 'cam5', estacionamento: 'cam6' }[area] || (area === 'bombas' ? (x < 12.5 ? 'cam2' : 'cam3') : 'cam1'));
  const centerOf = (id) => world.aimBox(id, 0).getCenter(v3());
  const unseen = (p) => kit.look(p) < 0.4 || !kit.clear(player.eyePos(), p);
  const inside = (job) => kit.area() === job.area || kit.dist(job.stand) < 3.2;
  /** A customer in the shop, or at the pump of the work: he does not act with somebody there. */
  function busy(job) {
    for (const c of customers.list || []) {
      if (c.done) continue;
      if (job.tipo === 'bomba' && c.kind === 'car' && c.pump === job.pump) return true;
      if (job.area === 'loja' && c.kind === 'walk') { const o = c.human?.root?.position; if (o && areaOf(o.x, o.z) === 'loja') return true; }
    }
    return false;
  }
  /** A stranger (one that does not exist) is in the camera's picture: the Substitute waits (the camera shows one stranger at a time). */
  const stranger = () => (customers.list || []).some((c) => c.isEnt && !c.done && (c.human || c.car));

  // ------------------------------------------------------------------ the tasks he may close
  function jobFor(t) {
    if (t.kind === 'repor') {
      const rowId = t.id.slice(6), row = world.shelves.find((s) => s && s.id === rowId), sh = tasks.shelves.get(rowId);
      if (!row || row.atras || !sh || sh.done || sh.units > 0 || !world.interactable(rowId)) return null;
      const box = world.aimBox(rowId, 0), c = box.getCenter(v3()), stand = shelfStand(row, c, box.getSize(v3()));
      return { tipo: 'repor', task: t.id, rowId, area: areaOf(c.x, c.z), stand, look: c };
    }
    if (t.kind === 'lixo') {
      const id = t.id.slice(5), loose = id === 'saco-lixo';
      if (chores.floorBag(id) || (inventory.carry?.kind === 'saco' && inventory.carry.id === id)) return null;
      if (loose ? !posto.bag?.root?.visible : !posto.bins?.[id]?.full) return null;      // the bag was taken already
      const c = centerOf(id), z = c.z + (loose ? -1.1 : 1.1), stand = { x: c.x, z, yaw: yawTo(c.x, z, c.x, c.z) };
      return { tipo: 'lixo', task: t.id, binId: id, area: areaOf(c.x, c.z), stand, look: c };
    }
    if (t.kind === 'bomba') {
      const n = Number(t.id.slice(6)), a = world.anchors['bomba' + n];
      if (!BOMBAS.includes(n) || !a || !posto.pumps?.[n]?.jammed) return null;       // the pump 4 is never chosen
      const stand = { x: a.pos.x, z: a.pos.z, yaw: yawTo(a.pos.x, a.pos.z, a.pos.x + a.dir.x, a.pos.z + a.dir.z) };
      return { tipo: 'bomba', task: t.id, pump: n, area: 'bombas', stand, look: v3(a.pos.x + a.dir.x * 1.1, 1, a.pos.z + a.dir.z * 1.1) };
    }
    if (t.kind === 'disjuntor') {
      const area = t.id.slice(10), a = world.anchors.quadroForca;
      if (!a || !br || hub.breakers.by('cobertura') === 'substituto') return null;
      if (area !== 'cobertura' && !br.isOn('cobertura')) return null;                // the canopy is dark already: there is nothing worse to do
      const stand = { x: a.pos.x, z: a.pos.z, yaw: yawTo(a.pos.x, a.pos.z, a.pos.x + a.dir.x, a.pos.z + a.dir.z) };
      return { tipo: 'quadro', task: t.id, area: 'servico', stand, look: centerOf('quadro-forca') };
    }
    return null;
  }
  /** Game minutes each pending task has been pending (first seen); the ones that are no longer pending are forgotten. */
  function trackPending() {
    const now = time.minutes, live = new Set();
    for (const t of tasks.list) { if (t.done || !ELIG.has(t.kind)) continue; live.add(t.id); if (!S.pend.has(t.id)) S.pend.set(t.id, now); }
    for (const id of [...S.pend.keys()]) if (!live.has(id)) S.pend.delete(id);
  }
  /** The tasks he may close now, oldest first, each with its place (a job); only those pending long enough. */
  function eligible() {
    const out = [], now = time.minutes;
    for (const t of tasks.list) {
      if (t.done || t.failed || !ELIG.has(t.kind) || now - (S.pend.get(t.id) ?? now) < PEND) continue;
      const j = jobFor(t); if (j) out.push({ ...j, since: S.pend.get(t.id) });
    }
    return out.sort((a, b) => a.since - b.since);
  }
  const anyEligibleTask = () => tasks.list.some((t) => !t.done && ELIG.has(t.kind) && jobFor(t));

  // ------------------------------------------------------------------ what he looks like on the camera, and in person
  function dropGhost() { S.ghost?.remove(); S.ghost = null; }
  function dropBody() { if (S.body) { render.scene.remove(S.body.root); S.body = null; } }
  function showGhost(job) {
    dropGhost();
    // the cameras frame little of their areas, so he is drawn at the verified place of the picture that is nearest to the work (camSpot)
    const sp = camSpot(job.cam, job.stand) || job.stand;
    S.ghost = cameras.ghost(job.cam, { kind: 'voce', path: workPath(sp.x, sp.z, sp.yaw), loop: true });
  }
  function showBody(job) {
    const b = buildHuman(render, HEITOR);
    b.root.position.set(job.stand.x, 0, job.stand.z); b.root.rotation.y = job.stand.yaw + Math.PI;
    poseWalk(b.joints, 0, 0);
    render.scene.add(b.root); S.body = b;
  }

  // ------------------------------------------------------------------ the machine
  const isActive = () => Boolean(S.plan?.substituto?.ativo) && !S.plan.vazio;
  const startMin = () => (S.plan.estreia?.id === 'substituto-1' ? parseHM(S.plan.estreia.janela[0]) : 0);
  const sunOk = () => ['ausente', 'observacao'].includes(entity.state);

  function begin(job) {
    if (!hub.threats.begin('substituto', 120)) return false;
    job.cam = camOf(job.area, job.stand.x); S.job = job; S.st = 'sombra'; S.t = 0; S.wait = 0; S.bodyGone = false;
    S.dur = TM.sombraMin + S.rng() * (TM.sombraMax - TM.sombraMin);
    showGhost(job);
    return true;
  }
  function stop(why, spacing = 0) {
    dropGhost(); dropBody();
    S.st = 'dormindo'; S.job = null; S.t = 0;
    if (why !== 'feito') S.lastEnd = time.minutes - (FOLGA - spacing);         // an undone work does not count, but he waits a while before trying again
    hub.threats.end('substituto');
  }
  bus.on('liminar:sol-manda', (who) => { if (who === 'substituto' && S.job) { dropGhost(); dropBody(); S.st = 'dormindo'; S.job = null; S.lastEnd = time.minutes - (FOLGA - 15); } });

  function step(dt) {
    const job = S.job;
    if (S.st === 'dormindo') {
      if (!isActive() || S.settled) return;
      const m = time.minutes;
      if (m < startMin() || m > ULTIMO || S.obras.length >= S.plan.substituto.obras || m - S.lastEnd < FOLGA) return;
      if (closing.on || ui.modalOpen || !sunOk() || !hub.threats.canStart('substituto') || stranger()) return;
      const pick = eligible().filter((j) => !inside(j) && unseen(j.look) && !busy(j));
      if (pick.length) begin(pick[Math.floor(S.rng() * pick.length)]);
      return;
    }
    S.t += dt;
    if (!job) { stop('erro'); return; }
    if (closing.on) { stop('fechamento', 25); return; }          // the closing began: he does nothing from now on (a work in hand is given up)
    if (S.st === 'some') { if (S.t >= TM.someEm) stop('some', 20); return; }
    if (S.st === 'sombra') {
      if (inside(job)) { S.st = 'some'; S.t = 0; return; }       // the player came: he does nothing and goes in 12 s, at no cost
      if (S.t >= S.dur) { S.st = 'obra'; S.t = 0; S.dur = TM.obraMin + S.rng() * (TM.obraMax - TM.obraMin); }
      return;
    }
    // obra: in person only for the one that comes in
    const here = inside(job);
    if (here && !S.body && !S.bodyGone) showBody(job);
    if (S.body && kit.dist(job.stand) < TM.encontroMetros) meet();
    if (!here && S.body) dropBody();
    if (S.t < S.dur) return;
    if (here || !unseen(job.look) || ui.modalOpen || busy(job)) { S.wait += dt; if (S.wait > TM.esperaMax) stop('espera', 10); return; }
    perform(job);
  }
  /** The player came within 3 m of him while he works: he does not turn, he is gone. */
  function meet() {
    dropBody(); S.bodyGone = true;
    sanity.add(-TM.encontroSanidade, 'substituto'); bus.emit('event:seen', 'substituto');
    sfx('substituto_passos', { pos: [S.job.stand.x, 1, S.job.stand.z], n: 3 });
    if (!progression.hasFlag('sub:visto')) { progression.flag('sub:visto'); ui.say('Heitor', `(${T.avisos.encontro})`, { seed: 21, ms: 3600 }); }
  }

  // ------------------------------------------------------------------ the work itself (4.2)
  const stamp = () => impossibleStamp(progression.st.week, time.minutes, S.rng());
  function perform(job) {
    if (closing.on) { stop('fechamento', 25); return; }
    const rec = { id: job.task, tipo: job.tipo, fixed: false, stamp: stamp(), job: { area: job.area, stand: job.stand, rowId: job.rowId, pump: job.pump, binId: job.binId } };
    S.obras.push(rec);
    if (job.tipo !== 'repor') chores.resolve(job.task);       // the chore is closed as if it were done (its target goes), no points
    dress(rec, false);
    tasks.markCrooked(rec.id, rec.stamp);
    bus.emit('incident', 'tarefa-feita-por-outro', { id: rec.id, tipo: rec.tipo });
    // the punch clock, far away, and the short steps going from the place
    if (world.punch?.pos) sfx('substituto_cartao', { pos: world.punch.pos.toArray() });
    sfx('substituto_passos', { pos: [job.stand.x, 1, job.stand.z], n: 5 });
    if (!progression.hasFlag('sub:aviso')) { progression.flag('sub:aviso'); bus.emit('hint', T.avisos.primeiraObra); }
    S.lastEnd = time.minutes;
    stop('feito');
  }

  // ---- the four ways it is wrong, and the four ways it is undone. `dress` makes the wrong world (quiet: when a saved night comes back) and registers the undoing.
  const targets = new Map();      // rec.id -> [interaction ids]
  const reg = (rec, spec) => { const id = interaction.register(spec); if (!targets.has(rec.id)) targets.set(rec.id, []); targets.get(rec.id).push(spec.id || id); return id; };
  const unreg = (rec) => { for (const id of targets.get(rec.id) || []) interaction.unregister(id); targets.delete(rec.id); };
  function holdTarget(rec, o) {
    const P = { p: 0 };
    return reg(rec, {
      id: o.id, reach: o.reach ?? 2.6, priority: o.priority ?? 2.5, aim: o.aim,
      enabled: () => !rec.fixed && !ui.modalOpen && o.enabled(),
      label: () => ({ text: o.text, hold: true }),
      tap: () => bus.emit('hint', 'Segure o botão para desfazer.'),
      hold: {
        start() { P.p = 0; },
        update(dt, t) {
          if (t < 0.15) return;
          P.p = Math.min(1, P.p + dt / o.secs);
          if (o.sfx && Math.floor(t * 3) !== Math.floor((t - dt) * 3)) sfx(o.sfx, o.sfxO || {});
          if (P.p >= 1) { P.p = 0; o.done(); }
        },
        end() { P.p = 0; },
        progress: () => P.p,
      },
    });
  }
  /** The task is the player's again: the check goes, the hour is the real one, it pays as any other. */
  function mine(rec, { keepOpen = false } = {}) {
    rec.fixed = true; unreg(rec);
    tasks.clearCrooked(rec.id);
    if (!keepOpen) { tasks.done(rec.id); progression.ok('tarefa'); sfx('tarefa_ok'); }
    bus.emit('tasks:change');
  }

  function dress(rec, quiet) {
    const j = rec.job;
    if (rec.tipo === 'repor') {
      const row = world.shelves.find((s) => s && s.id === j.rowId), sh = tasks.shelves.get(j.rowId);
      if (!row || !sh) return;
      sh.done = true; sh.units = row.slots; row.setStock(row.slots); row.setVintage?.(true);
      holdTarget(rec, {
        id: 'sub-recolher-' + j.rowId, aim: () => ({ box: world.aimBox(j.rowId, 0.25) }), secs: TM.recolher, text: T.rotulos.recolher, sfx: 'produto_pos',
        enabled: () => !inventory.carry,
        done: () => {
          row.setStock(0); row.setVintage?.(false); sh.done = false; sh.units = 0;
          mine(rec, { keepOpen: true });
          inventory.setCarry({ kind: 'sub-refugo', rec: rec.id }, 'saco'); player.st.carryHeavy = true;
          sfx('lixo'); bus.emit('hint', T.avisos.refugo);
        },
      });
    } else if (rec.tipo === 'lixo') {
      const k = S.bags++, x = 20.5, z = 16.7 + 0.75 * (k % 3), mesh = world.prop('saco'), at = v3(x, 0.35, z), pid = 'sub-saco-' + rec.id;
      mesh.position.set(x, 0, z); mesh.rotation.y = 0.6 + k;
      hub.attach.add(pid, { object3D: mesh });
      reg(rec, {
        id: pid, reach: 2.6, priority: 2.5, aim: () => ({ c: at, r: 0.6 }),
        enabled: () => !rec.fixed && !inventory.carry,
        label: () => ({ text: T.rotulos.saco }),
        tap: () => { hub.attach.remove(pid); unreg(rec); inventory.setCarry({ kind: 'sub-saco', rec: rec.id }, 'saco'); player.st.carryHeavy = true; sfx('lixo'); bus.emit('hint', 'Leve ao contêiner, nos fundos.'); },
      });
    } else if (rec.tipo === 'bomba') {
      const n = j.pump, P = posto.pumps[n], fuel = T.bomba.combustivel in P.hoses ? T.bomba.combustivel : Object.keys(P.hoses)[0];
      const hose = P.hoses[fuel], a = world.anchors['bomba' + n], floor = v3(a.pos.x + 0.5, 0.06, a.pos.z + 0.35);
      P.nozzles[fuel].visible = false;
      const lying = world.prop('bico', { fuel });
      lying.position.copy(floor); lying.rotation.set(Math.PI / 2 - 0.15, 0.7, 0); lying.scale.setScalar(1.4);
      hub.attach.add('sub-bico-' + rec.id, { object3D: lying });
      hose.set(floor.clone().add(v3(0, 0.05, 0)));
      rec.run = { n, fuel, cents: 0 };
      const stain = rec.stain || nearestStain(n);
      if (stain && !rec.grown) { rec.stain = stain; rec.g = rec.g || 0; posto.setDirt(stain, 0.3 + 0.7 * Math.min(1, rec.g)); }
      holdTarget(rec, {
        id: 'sub-registro-' + n, aim: () => ({ box: world.aimBox('registro' + n, 0.12) }), secs: TM.registro, text: T.rotulos.registro.replace('{n}', n), sfx: 'bico_poe', sfxO: { pos: a.pos.toArray() },
        enabled: () => !inventory.carry,
        done: () => { undressBomba(rec); finishStain(rec); mine(rec); sfx('caixa_bip', { pos: a.pos.toArray() }); bus.emit('pump:freed', n); },
      });
    } else if (rec.tipo === 'quadro') {
      if (br.isOn('cobertura')) { br.setOn('cobertura', false); hub.breakers.mark('cobertura', 'substituto'); }
      world.board.want = true;
      if (!quiet) sfx('porta_abre', { pos: world.at('quadroForca', 1.3).toArray(), gain: 0.4 });
      holdTarget(rec, {
        id: 'sub-disj-cobertura', aim: () => ({ box: world.aimBox('disjuntor-cobertura', 0.06) }), secs: TM.disjuntor, text: T.rotulos.disjuntor, sfx: 'disjuntor', priority: 3,
        enabled: () => world.board.open && !inventory.carry && !br.isOn('cobertura'),
        done: () => { br.setOn('cobertura', true); sfx('disjuntor', { pos: world.at('quadroForca', 1.3).toArray() }); mine(rec); },
      });
    }
  }
  function nearestStain(n) {
    const a = world.anchors['bomba' + n]; if (!a) return null;
    const free = Object.keys(posto.stains || {}).filter((id) => id.startsWith('mancha-bombas') && !tasks.list.some((t) => t.id === 'mancha-' + id));
    const d = (id) => Math.hypot(posto.stains[id].root.position.x - a.pos.x, posto.stains[id].root.position.z - a.pos.z);
    free.sort((p, q) => d(p) - d(q));
    return free[0] || null;
  }
  function undressBomba(rec) {
    const R = rec.run; if (!R) return;
    const P = posto.pumps[R.n]; P.nozzles[R.fuel].visible = true; P.hoses[R.fuel].set(null);
    hub.attach.remove('sub-bico-' + rec.id);
    world.pumpDisplay(R.n, 0);
    rec.run = null;
  }
  /** The stain stops growing and becomes the cleaning task now (the chores' own, `drip`). */
  function finishStain(rec) {
    if (rec.grown) return; rec.grown = true;
    if (rec.stain) posto.setDirt(rec.stain, 0);
    chores.drip(rec.job.pump);
  }

  // ------------------------------------------------------------------ every frame: the pump that runs, the stain that grows, a fix that came by itself
  function tickWorld(dt) {
    for (const rec of S.obras) {
      if (rec.fixed) continue;
      if (rec.tipo === 'bomba' && rec.run) {
        rec.run.cents += dt * 190; world.pumpDisplay(rec.run.n, Math.min(world.pumpMaxCents(), Math.floor(rec.run.cents)));
        if (!rec.grown) {
          rec.g = (rec.g || 0) + dt / (SECS_PER_MIN * TM.manchaCresceMin);
          if (rec.stain) posto.setDirt(rec.stain, 0.3 + 0.7 * Math.min(1, rec.g));
          if (rec.g >= 1) finishStain(rec);
        }
      }
      if (rec.tipo === 'quadro' && br.isOn('cobertura')) mine(rec);               // somebody switched it on by another way
    }
  }

  // ------------------------------------------------------------------ the container (the refuse and the bags come here)
  interaction.register({
    id: 'sub-conteiner', reach: 3.2, priority: 3, aim: () => ({ box: world.aimBox('conteiner', 0.2) }),
    enabled: () => ['sub-refugo', 'sub-saco'].includes(inventory.carry?.kind),
    label: () => ({ text: T.rotulos.conteiner }),
    tap: () => {
      const c = inventory.carry; if (!c) return;
      inventory.clearCarry(); player.st.carryHeavy = false; sfx('lixo');
      if (c.kind === 'sub-saco') { const rec = recById(c.rec); if (rec && !rec.fixed) mine(rec); }
    },
  });
  for (const kind of ['sub-refugo', 'sub-saco']) inventory.dropHandlers[kind] = () => bus.emit('hint', T.avisos.refugoTrava);

  // ------------------------------------------------------------------ the warnings of the counter `sub` (4.3)
  const warn = () => subWarnings(S.open);
  function applyOpening() {
    const w = warn();
    if (w.fim4b) { bus.emit('liminar:fim-4b', { sub: S.open, dia: S.day }); return; }       // part 6 listens and asks for the ending (the scene is its)
    if (w.pontoBatido) {
      const t = tasks.list.find((q) => q.id === 'ponto');
      if (t && !t.done) tasks.markCrooked('ponto', -(70 + Math.round(S.rng() * 20)));      // 22:50 to 22:30: the card was punched before the shift began
      const tg = interaction.targets?.get('ponto');
      if (tg && !tg.__sub) { const raw = tg.enabled; tg.enabled = () => !tasks.isCrooked('ponto') && raw(); tg.__sub = true; }
    }
  }
  bus.on('occurrence', (rec) => {
    // "Tarefa feita por outro" registered and valid: the counter goes down 1, once a night
    if (rec && rec.tipo === 'tarefa-feita-por-outro' && rec.valida && !S.occ) { S.occ = true; const l = lim(); if (l) l.sub = Math.max(0, l.sub - 1); }
  });

  // ------------------------------------------------------------------ the night
  function cleanup() {
    dropGhost(); dropBody();
    for (const rec of S.obras) {
      unreg(rec);
      if (rec.tipo === 'bomba') undressBomba(rec);
      if (rec.stain && !rec.grown) posto.setDirt(rec.stain, 0);
      hub.attach.remove('sub-saco-' + rec.id);
    }
    if (['sub-refugo', 'sub-saco'].includes(inventory.carry?.kind)) { inventory.clearCarry(); player.st.carryHeavy = false; }
    S.st = 'dormindo'; S.job = null;
  }
  const wrong = () => S.obras.filter((r) => !r.fixed);

  return {
    beginNight(plan) {
      cleanup();
      S.plan = plan; S.day = plan.day; S.obras = []; S.lastEnd = -999; S.pend.clear(); S.settled = false; S.occ = false; S.bags = 0; S.t = 0; S.ensured = false;
      S.rng = mulberry32((Math.floor(Number(progression.st.seed)) || 1) * 313 + plan.day * 17 + 5);
      S.open = lim()?.sub ?? 0;           // what the night opened with: the warnings say it, and it does not change through the night
      applyOpening();
    },
    update(dt, simT, info) {
      void simT; void info;
      if (!S.plan || time.minutes < 0) return;
      trackPending(); tickWorld(dt);
      // the premiere night: the first work always has a task to close (a bin full of rubbish, if the night did not bring one)
      if (S.plan.estreia?.id === 'substituto-1' && !S.ensured && time.minutes >= startMin() - 20) { S.ensured = true; if (!anyEligibleTask()) chores.spawn('lixo'); }
      step(dt);
    },
    snapshotState() {
      return {
        v: 1, ult: Math.round(S.lastEnd), ab: S.open, oc: S.occ ? 1 : 0, en: S.ensured ? 1 : 0, bg: S.bags,
        r: S.obras.map((r) => ({ id: r.id, t: r.tipo, f: r.fixed ? 1 : 0, s: r.stamp, j: r.job, g: Math.round((r.g || 0) * 100) / 100, gr: r.grown ? 1 : 0, st: r.stain || null })),
      };
    },
    /** The night comes back from the card: the works that were done come back wrong again, and the sombra in progress does not (it starts over). */
    restoreState(s) {
      if (!s || typeof s !== 'object') return;
      cleanup(); S.obras = [];
      S.lastEnd = Number.isFinite(s.ult) ? s.ult : -999; S.open = Number.isFinite(s.ab) ? s.ab : S.open; S.occ = s.oc === 1; S.ensured = s.en === 1; S.bags = Number(s.bg) || 0;
      for (const q of Array.isArray(s.r) ? s.r.slice(0, 6) : []) {
        if (!q || typeof q.id !== 'string' || !['repor', 'bomba', 'quadro', 'lixo'].includes(q.t)) continue;
        const rec = { id: q.id, tipo: q.t, fixed: q.f === 1, stamp: Number(q.s) || 0, job: q.j || {}, g: Number(q.g) || 0, grown: q.gr === 1, stain: typeof q.st === 'string' ? q.st : null };
        S.obras.push(rec);
        if (!rec.fixed) dress(rec, true);
      }
    },
    /** 06:00, before the night is counted: each work that is still wrong is one error; the manager's trust; the counter. */
    settle() {
      if (S.settled) return; S.settled = true;
      const bad = wrong();
      for (const r of bad) progression.error('obra-do-substituto', r.id);
      if (bad.length) progression.ties.add('conf', -1);
      const l = lim();
      if (l) l.sub = subAfterNight(l.sub, { obras: S.obras.length, erradas: bad.length });
      cleanup();
    },
    reset() { cleanup(); S.obras = []; S.plan = null; S.lastEnd = -999; },
    /** The camera's figure while a work is in its sombra or obra (for the tests: the pixel check). */
    get ghost() { return S.ghost; },
    callLines() { return warn().linha0550 ? [T.ligacao.video] : []; },
    sheetLines() { return warn().pontoBatido ? [T.prancheta.pontoBatido] : []; },
    describe() {
      return {
        estado: STAGES.includes(S.st) ? S.st : 'dormindo', obras: S.obras.map((r) => ({ id: r.id, tipo: r.tipo, errada: !r.fixed, hora: r.stamp })),
        sub: lim()?.sub ?? 0, subAbertura: S.open, elegiveis: S.plan ? eligible().map((j) => `${j.tipo}:${j.task}${inside(j) ? ':dentro' : ''}${unseen(j.look) ? '' : ':vendo'}${busy(j) ? ':cliente' : ''}`) : [], pendentes: [...S.pend.entries()].map(([k, v]) => `${k}@${Math.round(v)}`), ultimaObra: S.lastEnd, ocorrenciaNaNoite: S.occ, trabalho: S.job ? { tipo: S.job.tipo, x: S.job.stand.x, z: S.job.stand.z, cam: S.job.cam } : null,
      };
    },
  };
}
