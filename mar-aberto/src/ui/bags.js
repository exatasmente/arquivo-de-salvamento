// The bags one reaches in the world and the thing in the hand: the stash chest by every fire and the hold's crates
// at the hatch (a press opens the caderno's Mochila with that bag beside one's own), the other person (a press opens
// it to give them things; the second verb waves), and what each of the two holds, seen by both.
//
//   const bags = createBags({ T, world, stage, me, groundY, state, seat, boatObj, boatH, hatchLocal, aboard, peerView, open, wave });
//   bags.frame() -> entries for the focus · bags.peerHand(peerView)

const flat = (yaw, d) => [-Math.sin(yaw) * d, -Math.cos(yaw) * d];

export function createBags(c) {
  const { T, world, stage } = c;
  const scene = world.scene;
  const chests = new Map();
  let crates = null;
  const make = (fn, fallback) => { try { const o = fn?.(); if (o?.object) return o.object; } catch { /* the stand-in */ } return fallback(); };

  function frame() {
    const st = c.state(), out = [];
    if (!st) return out;
    for (const s of st.stations) {
      if (s.kind !== 'fire') continue;
      let ch = chests.get(s.id);
      if (!ch) { ch = make(world.chest, () => stage.chest()); scene.add(ch); chests.set(s.id, ch); }
      const cx = s.x + 1.5, cz = s.z + 0.4;
      ch.position.set(cx, c.groundY(cx, cz) ?? c.groundY(s.x, s.z) ?? 0, cz); ch.rotation.y = 0.4; ch.visible = true;
      out.push({ id: `chest:${s.id}`, kind: 'chest', target: ch, at: [cx, ch.position.y + 0.4, cz], radius: 0.8, reach: 5, name: 'baú', word: 'baú · abrir', act: () => c.open('stash') });
    }
    const bo = c.boatObj();
    if (bo && st.boat && !st.slip) {
      if (!crates) { crates = make(world.crate, () => stage.crates()); scene.add(crates); }
      const w = bo.toWorld(c.hatchLocal());
      crates.position.set(w[0], w[1], w[2]); crates.rotation.y = c.boatH(); crates.visible = true;
      if (c.aboard()) out.push({ id: 'hold', kind: 'hold', target: crates, at: [w[0], w[1] + 0.3, w[2]], radius: 1.0, reach: 5, name: 'porão', word: 'porão · abrir', act: () => c.open('hold') });
    } else if (crates) crates.visible = false;
    const pv = c.peerView?.();
    if (pv) out.push({ id: 'peer', kind: 'peer', target: { peer: true }, at: [pv.pos[0], pv.pos[1] + 1.2, pv.pos[2]], radius: 0.55, reach: 4, name: 'a outra pessoa', word: 'pessoa · dar', verb2: 'acenar', act: () => c.open('peer'), act2: () => c.wave() });
    return out;
  }

  let peerObj = null, peerKind = null;
  function peerHand(pv) {
    const kind = pv?.handKind ?? null;
    if (kind !== peerKind) {
      if (peerObj) scene.remove(peerObj);
      peerObj = null; peerKind = kind;
      if (kind) { const it = (world.item ?? stage.item)(kind); it.set?.(1); peerObj = it.object; peerObj.scale.setScalar(1.3); scene.add(peerObj); }
    }
    if (peerObj) { const f = flat(pv.yaw, 0.45), r = [Math.cos(pv.yaw) * 0.25, -Math.sin(pv.yaw) * 0.25]; peerObj.position.set(pv.pos[0] + f[0] + r[0], pv.pos[1] + 1.15, pv.pos[2] + f[1] + r[1]); }
  }
  return { frame, peerHand };
}
