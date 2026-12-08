// The yard as things: the plans table (a press opens the yard's book: the ready ships and the pieces), the slate that
// says what the design gives and why it cannot be launched, and the winch that hauls the boat out and launches it.
// They stand beside every yard that is near.
//
//   const yard = createYardObjects({ T, world, scene, G, groundY, me, state, say, act });
//   yard.frame(eye) -> entries for the focus (kind 'fitting')

import { shipOf, flaw } from '../world/ship.js';
import { FLAW_WORDS } from './yard.js';

const num1 = (v) => String(Math.round(v * 10) / 10).replace('.', ',');

export function createYardObjects(c) {
  const { T, world, G } = c;
  const sites = new Map();       // yard id -> { group, table, winch, slate, sig }

  function build(y) {
    if (typeof world.plansTable !== 'function') return null;
    const group = new T.Group(), table = world.plansTable(), winch = typeof world.winch === 'function' ? world.winch() : null;
    const yaw = y.yaw ?? 0, side = [Math.cos(yaw), -Math.sin(yaw)], gy = c.groundY(y.x, y.z) ?? 0;
    group.position.set(y.x + side[0] * 3.4, gy, y.z + side[1] * 3.4); group.rotation.y = yaw + Math.PI / 2;
    group.add(table.object);
    let wgroup = null;
    if (winch) { wgroup = new T.Group(); wgroup.position.set(y.x - side[0] * 3.4, c.groundY(y.x - side[0] * 3.4, y.z - side[1] * 3.4) ?? gy, y.z - side[1] * 3.4); wgroup.rotation.y = yaw - Math.PI / 2; wgroup.add(winch.object); }
    let slate = null;
    try { slate = world.written('slate', { title: 'Estaleiro', lines: [''] }, { w: table.slate?.w, h: table.slate?.h }); } catch { slate = null; }
    if (slate && table.slate) { slate.object.position.set(...table.slate.pos); if (table.slate.rot) slate.object.rotation.set(...(Array.isArray(table.slate.rot) ? table.slate.rot : [0, table.slate.rot, 0])); table.object.add(slate.object); }
    c.scene.add(group); if (wgroup) c.scene.add(wgroup);
    return { group, wgroup, table, winch, slate, sig: '', y };
  }

  function slateSpec(st) {
    const slip = st.slip;
    if (!slip) return { title: 'Carreira vazia', lines: ['Puxe o barco para cá:', 'ancorado a menos de 45 m,', 'com o bote a bordo.'] };
    const d = slip.design, S = shipOf(d), why = flaw(d), issues = c.issues?.(d) ?? [];
    return {
      title: why ? 'Ainda não desce' : 'Pronto para descer',
      lines: [
        `${num1(S.length)} m × ${num1(S.beam)} m · calado ${num1(S.draft)} m`, `porão ${S.hold} · conveses ${S.decks}`,
        S.masts ? `velas ${S.masts}` : 'sem velas: só remos', S.engines ? `motor ${S.engines}` : 'sem motor', `casco ${num1((S.make.top * 1.944))} nós`,
        ...(why ? [FLAW_WORDS[why] ?? String(why)] : []), ...issues.slice(0, 2),
      ],
    };
  }

  function frame() {
    const st = c.state(), out = [];
    if (!st) return out;
    for (const y of st.stations) {
      if (y.kind !== 'yard') continue;
      const near = Math.hypot(y.x - c.me.pos[0], y.z - c.me.pos[2]) < 16;
      let s = sites.get(y.id);
      if (!near) { if (s) { s.group.visible = false; if (s.wgroup) s.wgroup.visible = false; } continue; }
      if (!s) { s = build(y); if (!s) continue; sites.set(y.id, s); }
      s.group.visible = true; if (s.wgroup) s.wgroup.visible = true;
      // the slate, redrawn when the design or the bag changes
      const spec = slateSpec(st), sig = JSON.stringify(spec);
      if (s.slate && sig !== s.sig) { s.sig = sig; try { s.slate.update(spec); } catch { /* none */ } }
      s.group.updateMatrixWorld(true); if (s.wgroup) s.wgroup.updateMatrixWorld(true);
      // the plans table: a press opens the yard's book (the ready ships, and the pieces one puts by hand)
      { const p = new T.Vector3(); s.table.object.getWorldPosition(p); out.push({ id: `plans:${y.id}`, kind: 'fitting', at: [p.x, p.y + 1.0, p.z], radius: 0.8, reach: 5, target: s.table.object, word: 'mesa de planos · abrir', act: () => c.act.book(y) }); }
      if (s.winch?.handle?.pos) {
        const p = new T.Vector3(...s.winch.handle.pos); s.wgroup.localToWorld(p);
        const slip = st.slip;
        const why = slip ? flaw(slip.design) : c.haulWhy(y);
        out.push({
          id: `winch:${y.id}`, kind: 'fitting', at: [p.x, p.y + 0.2, p.z], radius: 0.7, reach: 5, target: s.winch.object,
          word: slip ? (why ? `guincho · não desce: ${FLAW_WORDS[why] ?? why}` : 'guincho · lançar ao mar') : (why ? `guincho · agora não: ${why}` : 'guincho · puxar o barco'),
          act: () => (slip ? c.act.float() : c.act.haul(y)),
          act2: slip ? null : () => c.act.pick(y), verb2: slip ? null : 'guardar o estaleiro',
        });
      }
    }
    return out;
  }
  return { frame, pointers: (id) => { const s = sites.get(id); return s ? [s.table.object, s.winch?.object].filter(Boolean) : []; } };
}
