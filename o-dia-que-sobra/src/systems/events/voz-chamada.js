// The call of the Voice (the liminal expansion, part 3), as the event system runs it: it rings (the intercom of the pump island or the office
// phone), Heitor answers, a short dialogue with the caller's babble, and the menu IR AGORA · CONFERIR · DESLIGAR. CONFERIR leaves the line open
// for 40 real seconds: the player looks at the clipboard and the wall clock and comes back to the device to decide (the menu again, without
// CONFERIR); if nobody comes back, the line drops.
//
// WHEN a call rings, WHO speaks, what it says and what obeying does are systems/liminar/voice.js's: it prepares the call in `est.voz` and starts
// the event (`events.trigger`), so that no other event runs while the call is on. This script is only the call itself. Started without a call
// prepared (a saved night that comes back with the event running), it ends at once and the Voice rings again from the beginning.
//
// `est.voz` (from voice.js): { voz, ring(onAnswer, onMissed) -> bool, answer() -> { speaker, seed, self, lines, title, menuLines, conferirSeg },
//   hold(on, onBack), decide(choice), abort(), text (data/liminar/voz.pt-BR.json), cancelled, drop }
export function runCall({ ui, est }, voz) {
  const L = est.voz;
  if (!L || L.voz !== voz || L.started) return { update: () => true };
  L.started = true;
  const M = L.text.menu;
  let st = 'ring', holdT = 0, conferred = false, wait = 0, rang = false, call = null, endResolve = null;
  const ended = new Promise((res) => { endResolve = res; });
  const finish = (choice) => { if (st === 'end') return; st = 'end'; L.decide(choice); endResolve(); };
  L.drop = () => { if (st === 'hold') { L.hold(false); finish('caiu'); } };

  function menu() {
    return new Promise((res) => {
      const pick = (k) => () => { ui.closeModal(); res(k); };
      const items = [{ label: () => M.ir, act: pick('ir') }];
      if (!conferred) items.push({ label: () => M.conferir, act: pick('conferir') });
      items.push({ label: () => M.desligar, act: pick('desligar') });
      ui.menu({ title: call.title, lines: conferred ? [M.voltou] : call.menuLines, items });
    });
  }
  async function decide() {
    const k = await menu();
    if (st === 'end') return;
    if (k !== 'conferir') { finish(k); return; }
    conferred = true; st = 'hold'; holdT = call.conferirSeg;
    L.hold(true, () => { if (st !== 'hold') return; L.hold(false); st = 'talk'; decide(); });
  }
  /** The device was picked up: the lines are made now (the detail is said against this minute), then the dialogue and the menu. Resolves when the call ends. */
  async function answer() {
    if (st !== 'ring') return ended;
    st = 'talk';
    call = L.answer();
    await ui.dialogue(call.speaker, call.lines, call.seed, { self: call.self, voiceSeed: call.voiceSeed });      // (one seed per person: the same voice in every line and every call)
    if (st !== 'end') await decide();
    return ended;
  }
  return {
    update(dt) {
      if (st === 'ring' && !rang) {
        rang = L.ring(answer, () => finish('perdida'));
        if (!rang && (wait += dt) > 20) finish('ocupado');
      }
      if (st === 'hold' && (holdT -= dt) <= 0) { L.hold(false); finish('caiu'); }
      return st === 'end' || Boolean(L.cancelled);
    },
    dispose() { if (st !== 'end') { st = 'end'; L.abort(); endResolve(); } },
  };
}
/** The Voice decides when it may ring (voice.js); the script itself never starts by the clock (`gatilho: 'shift'`). */
export const canCall = () => true;
