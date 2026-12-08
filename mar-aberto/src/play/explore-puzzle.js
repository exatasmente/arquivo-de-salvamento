// Puzzle rooms for two, on the game's side: each part is a prompt at the part (a plate is stood on, a crate pushed, a lever
// pulled, a mirror or a dial turned, a stone put on the pan), standing is repeated while one is on a plate, the writing is
// given only to the one in the alcove, and a room solved is a moment. The rules are src/world/puzzles.js.

import { puzzleOf, puzOf, partOf, toWorld, toLocal, inscriptionAt, shownTo, doorOpen, activeAt, loadOf, beamOf, solved, GLYPHS, sitesNear, LAPSE, BODY } from '../world/explore.js';
import { wrapDx } from '../world/island.js';

export { GLYPHS };
const REPEAT = 4000;

export function createPuzzles({ A, c, st, pos2, put, say, fail }) {
  const { me } = c;
  const S = { on: null, site: null, sentAt: 0, doorSaid: 0, big: false, planBig: false };
  const WHY = {
    far: 'Chegue mais perto da peça.', door: 'A porta está fechada: alguém precisa segurar a placa.', solved: 'A sala já está resolvida.', chamber: 'Esta caixa não é desta sala.',
    to: 'Aí não dá.', part: 'Isso não se mexe assim.', down: 'Essa alavanca já está puxada.', act: 'Isso não se faz aqui.',
  };
  const glyph = (i) => GLYPHS[i] ?? '?';
  const groundAt = (x, z, y) => c.groundY(x, z) ?? y ?? 0;

  /** The room I stand in (the place within its own radius), or null: { site, plan, puz }. */
  function roomNow() {
    const s0 = st(); if (!s0) return null;
    const p = pos2();
    for (const s of sitesNear(p[0], p[1], 40)) {
      if (!s.puzzle) continue;
      if (Math.hypot(wrapDx(s.x - p[0]), s.z - p[1]) > s.r * 1.05) continue;
      const plan = puzzleOf(s); if (!plan) continue;
      const puz = puzOf(s0, plan);
      return { site: s, plan, puz, whereIs: (part) => whereIs(plan, puz, part), solved: s0.sites?.[s.id]?.puz?.solved !== undefined, t: c.clock(), local: toLocal(s, p[0], p[1]) };
    }
    return null;
  }

  /** Where a part lies now: a crate or a stone lies where it was put. */
  function whereIs(plan, puz, part) {
    if (part.type === 'crate' || part.type === 'stone') { const on = puz.parts[part.id]?.on; if (on) return partOf(plan, on) ?? part; }
    return part;
  }

  /** Acts on a part: sends the op, says why when refused, plays the sound when it went. */
  function act(site, part, what, extra = {}) {
    const r = put({ k: 'puzzle', site: site.id, part: part.id, act: what, ...extra });
    if (!r.ok) { fail(r, WHY); return false; }
    c.sound(part.type === 'lever' ? 'bloco' : part.type === 'mirror' || part.type === 'dial' ? 'bip' : 'tirar', 0.5);
    return true;
  }

  function entries(site, out) {
    const s0 = st(), plan = puzzleOf(site); if (!plan) return;
    const mine = s0.sites?.[site.id] ?? {};
    if (mine.puz?.solved !== undefined) return;
    const puz = puzOf(s0, plan), t = c.clock(), at2 = pos2();
    const shown = plan.kind === 'symbols' ? shownTo(plan, puz, site, at2) : null;
    for (const part of plan.parts) {
      const wp = whereIs(plan, puz, part), w = toWorld(site, wp.x, wp.z), y = groundAt(w.x, w.z, site.y);
      const d = Math.hypot(wrapDx(w.x - me.pos[0]), w.z - me.pos[2]);
      if (d > 6) continue;
      const id = `puz:${site.id}:${part.id}`, base = { kind: 'site', id, reach: 3.6, radius: 0.7, target: { site: site.id, part: part.id } };
      const E = (word, fn, o = {}) => out.push({ ...base, at: [w.x, y + (o.up ?? 0.55), w.z], word, act: fn, ...o });
      switch (part.type) {
        case 'plate': E('placa de pedra · fique em cima', () => say('Fique em cima da placa: ela segura a porta.'), { radius: part.r }); break;
        case 'door': E(`porta de pedra · ${doorOpen(plan, puz, part.id, t) ? 'aberta' : 'fechada'}`, () => say(doorOpen(plan, puz, part.id, t) ? 'A porta está aberta enquanto a placa estiver segura.' : 'A porta de pedra está fechada: uma placa a segura.'), { up: 1.1, radius: 1.2 }); break;
        case 'crate': {
          const on = puz.parts[part.id]?.on;
          E(on ? 'caixa pesada · tirar da placa' : 'caixa pesada · empurrar para a placa', () => act(site, part, 'push', { to: on ? null : `p${part.ch}` }));
          break;
        }
        case 'lever': E(`alavanca do(a) ${glyph(part.glyph)} · ${puz.down?.[part.id] ? 'já puxada' : 'puxar'}`, () => act(site, part, 'pull'), { up: 0.9 }); break;
        case 'inscription': E('inscrição na parede · ler', () => { S.big = !S.big; c.invalidate?.(); }, { up: 1.1, radius: 1.3 }); break;
        case 'mirror': E(`espelho (${(puz.parts[part.id] ?? 0) === 0 ? '/' : '\\'}) · virar`, () => act(site, part, 'turn'), { up: 0.9 }); break;
        case 'source': E('fresta de luz', () => say('Um fio de luz entra por aqui.'), { up: 0.9 }); break;
        case 'target': E(`pedra da luz · ${beamOf(plan, puz).hit ? 'acesa' : 'apagada'}`, () => say('A luz precisa chegar a esta pedra.'), { up: 0.9 }); break;
        case 'pan': E(part.id === 'pb' ? `prato livre · pesa ${loadOf(plan, puz, t)}` : `prato carregado · pesa ${plan.load}`, () => say(part.id === 'pb' ? `Ponha pedras ou fique em cima (uma pessoa pesa ${BODY}).` : 'Os dois pratos precisam pesar o mesmo.'), { radius: part.r }); break;
        case 'stone': { const on = puz.parts[part.id]?.on; E(`pedra de peso ${part.w} · ${on ? 'tirar do prato' : 'pôr no prato'}`, () => act(site, part, 'put', { to: on ? null : 'pb' })); break; }
        case 'display': if (shown?.displays.some((x) => x.id === part.id)) E(`gravura · ${glyph(part.sym)}`, () => say(`Gravado: ${glyph(part.sym)}. Diga à outra pessoa.`), { up: 1.1 }); break;
        case 'dial': if (shown?.dials.some((x) => x.id === part.id)) E(`disco · agora ${glyph(puz.parts[part.id])} · girar`, () => act(site, part, 'turn'), { up: 0.9 }); break;
        default: break;
      }
    }
  }

  // standing on a plate or on the weighing pan: sent now and repeated while one stays
  function release() {
    if (S.on) { put({ k: 'puzzle', site: S.site, part: S.on, act: 'stand', on: false }); S.on = null; S.site = null; }
  }
  function stand(now) {
    const r = !c.G.aboard && !c.G.fly ? roomNow() : null;
    if (!r || r.solved || (r.plan.kind !== 'plates' && r.plan.kind !== 'weights')) { release(); return; }
    let target = null;
    for (const part of r.plan.parts) {
      if (part.type !== 'plate' && !(part.type === 'pan' && part.id === 'pb')) continue;
      const w = toWorld(r.site, part.x, part.z);
      if (Math.hypot(wrapDx(w.x - me.pos[0]), w.z - me.pos[2]) <= part.r + 0.1) { target = part; break; }
    }
    if (!target) { release(); return; }
    if (S.on && S.on !== target.id) release();
    if (S.on !== target.id || now - S.sentAt > REPEAT) {
      const first = S.on !== target.id;
      const res = put({ k: 'puzzle', site: r.site.id, part: target.id, act: 'stand', on: true });
      S.on = res.ok ? target.id : (first ? null : S.on); S.site = r.site.id; S.sentAt = now;
      if (!res.ok && res.error === 'door' && now - S.doorSaid > 8000) { S.doorSaid = now; say(WHY.door); }
      if (res.ok && first) c.sound('bloco', 0.4);
    }
  }

  // moments: a room solved, a lever order that fell back
  function watch() {
    const s0 = st(), p = pos2();
    for (const site of sitesNear(p[0], p[1], 120)) {
      if (!site.puzzle) continue;
      const m = s0.sites?.[site.id]; if (!m?.puz) continue;
      if (m.puz.solved !== undefined && !A.solvedSeen.has(site.id)) {
        const first = A.solvedSeen.size >= 0; A.solvedSeen.add(site.id);
        if (A.solvedInit) { c.sound('luz', 0.8); c.sound('abrir', 0.6); c.pushTitle({ key: `solved${site.id}`, cap: 'SALA ABERTA', name: site.name, big: true }); say('A sala se abriu: o baú está destrancado.'); }
        void first;
      }
      const f = m.puz.fails ?? 0, was = A.lastFails.get(site.id);
      if (was !== undefined && f > was) { say('Ordem errada: as alavancas voltaram.'); c.sound('alerta', 0.4); }
      A.lastFails.set(site.id, f);
    }
    A.solvedInit = true;
  }

  /** What the HUD needs to know of the room I am in (plain data: its JSON is the signature). */
  function model() {
    const r = roomNow(); if (!r) return null;
    const ins = r.plan.kind === 'levers' && !r.solved ? inscriptionAt(r.plan, r.site, pos2()) : null;
    const standing = S.on ?? null;
    return {
      id: r.site.id, kind: r.plan.kind, name: r.site.name, solved: r.solved, standing, planBig: S.planBig, big: S.big && Boolean(ins),
      ins: ins ? ins.seq.map((id) => partOf(r.plan, id).glyph) : null,
      key: r.solved ? 's' : JSON.stringify([r.puz.parts, r.puz.progress, r.puz.down, r.puz.wrong, Math.round(r.local.x), Math.round(r.local.z), Math.floor(r.t / 2) * (r.plan.kind === 'plates' || r.plan.kind === 'weights' ? 1 : 0)]),
    };
  }

  return { entries, stand, watch, model, roomNow, act, release, get big() { return S.big; }, set big(v) { S.big = v; }, get planBig() { return S.planBig; }, set planBig(v) { S.planBig = v; }, whereIs, LAPSE, activeAt, solved };
}
