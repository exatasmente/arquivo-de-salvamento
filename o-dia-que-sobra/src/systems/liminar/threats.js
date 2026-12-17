// The arbiter: who may act now, among the things the expansion adds to the night (the Voice, the Substitute, the cutouts, the spaces).
// One predator at a time, and the Sun always wins (design, section 2).
//
//   1. The Sun rules. While her machine is in `aproximacao`, `perseguicao` or `ataque` nothing new acts: the phone and the intercom do not ring, the
//      Substitute undoes the work in hand, the cutouts stay where they are, no space opens. While she is in `observacao` only the Voice and the
//      spaces wait (the Substitute and the cutouts go on).
//   2. At most ONE new pressure at a time, and 16 real seconds of calm after one ends (`GAP` of the EventSystem, extended to the systems). An event of
//      events.json that is running counts as a pressure, and a story branch (`events.state.hold`) holds all of them back.
//   3. The Sun's attention that the new things add is capped at +2 a night (`attention`): the other sources are not touched.
//   4. From 05:20 no new pressure starts (`afterFloor`), and the spaces are shut (spaces.js).
//
// `entity.js` is not edited: the arbiter reads her machine (`entity.state`) and reaches her only by the four doors she already has: `ties.sol`
// (the attention, here), `sanity.add`, `lighting` and `entity.truce()`.
import { mayAct, capAttention, afterFloor, solMode } from './rules.js';

export function createThreats(bus, { entity, events, progression, time, ui, cal }) {
  const GAP = cal?.gapSeg ?? 16, TETO = cal?.atencaoTeto ?? 2;
  const S = { clock: 0, lastEnd: -99, cur: null, attention: 0, log: [] };
  const note = (m) => { S.log.push(`${time.text()} ${m}`); if (S.log.length > 60) S.log.shift(); };

  // an event that runs (or has just run) is a pressure too: the systems wait for it and for the 16 s that follow it
  bus.on('event:start', () => { S.eventOn = true; });
  bus.on('event:end', () => { S.eventOn = false; S.lastEnd = S.clock; });

  const sol = () => entity.state;
  /** May `who` ('voz' | 'substituto' | 'promotores' | 'espaco') act, as far as the Sun and the clock go? (no pressure is taken) */
  function allowed(who) {
    if (!mayAct(who, sol())) return { ok: false, why: 'sol' };
    if (afterFloor(time.minutes) && who !== 'substituto' && who !== 'promotores') return { ok: false, why: 'piso' };
    return { ok: true, why: null };
  }
  /** Can `who` START a new pressure now? One at a time, 16 s of calm, no branch on, no modal. */
  function canStart(who) {
    const a = allowed(who);
    if (!a.ok) return a;
    if (S.cur && S.cur.who !== who) return { ok: false, why: 'ocupado' };
    if (S.cur && S.cur.who === who) return { ok: false, why: 'ja' };
    if (S.eventOn || events.active) return { ok: false, why: 'evento' };
    // a branch of the story holds everything; the Voice's own reservation (`hold === 'voz'`, voice.js) holds everyone but the Voice (it has the priority)
    const hold = events.state?.hold;
    if (hold === 'voz') { if (who !== 'voz') return { ok: false, why: 'voz' }; }
    else if (hold) return { ok: false, why: 'ramo' };
    if (ui.modalOpen) return { ok: false, why: 'modal' };
    if (S.clock - S.lastEnd < GAP) return { ok: false, why: 'calma' };
    return { ok: true, why: null };
  }
  /** Takes the one place for `who`; `ttl` (real seconds) frees it by itself if the owner forgets. Returns true when taken. */
  function begin(who, ttl = 120) {
    const c = canStart(who);
    if (!c.ok) return false;
    S.cur = { who, at: S.clock, ttl }; note(`começa ${who}`);
    return true;
  }
  /** The player's own choice (going into a space) takes the place whatever was in it. */
  function force(who, ttl = 120) { if (S.cur && S.cur.who !== who) note(`${who} toma o lugar de ${S.cur.who}`); S.cur = { who, at: S.clock, ttl }; return true; }
  /** `who` is done (the work ended, the call was answered, the jump was made): the 16 s of calm start now. */
  function end(who) {
    if (!S.cur || (who && S.cur.who !== who)) return false;
    S.cur = null; S.lastEnd = S.clock; note(`termina ${who}`);
    return true;
  }
  /** The Sun took the floor: whoever holds the place must let go (it returns who, so that the owner can undo what it was doing). */
  function sunTakes() {
    const c = S.cur; if (!c) return null;
    if (mayAct(c.who, sol())) return null;
    S.cur = null; S.lastEnd = S.clock; note(`a Sol manda: ${c.who} desfaz`);
    bus.emit('liminar:sol-manda', c.who);      // the owner listens and undoes what it was doing (the Substitute's work in hand, the call that was ringing)
    return c.who;
  }

  /** The Sun's attention that a new thing adds (the Voice obeyed, a visit to the promotion's station, a cutout at the counter, the false rest). Returns what was given. */
  function attention(n, why = '') {
    if (!(n > 0)) { if (n) progression.ties.add('sol', n); return n || 0; }
    const give = capAttention(S.attention, n, TETO);
    if (give > 0) { progression.ties.add('sol', give); S.attention += give; }
    note(`atenção ${give}/${n} ${why}`);
    bus.emit('liminar:atencao', give, why);
    return give;
  }

  return {
    allowed, canStart, begin, force, end, sunTakes, attention,
    /** Real seconds of the arbiter's own clock (the game steps it; nothing reads a clock). */
    update(dt) {
      S.clock += dt;
      if (S.cur && S.clock - S.cur.at > S.cur.ttl) { note(`expira ${S.cur.who}`); S.cur = null; S.lastEnd = S.clock; }
      sunTakes();
    },
    get current() { return S.cur ? S.cur.who : null; },
    get attentionTonight() { return S.attention; },
    get teto() { return TETO; },
    get lastEnd() { return S.lastEnd; },
    get clock() { return S.clock; },
    get solMode() { return solMode(sol()); },
    beginNight() { S.cur = null; S.lastEnd = -99; S.attention = 0; S.eventOn = false; S.log.length = 0; },
    reset() { S.cur = null; S.lastEnd = -99; S.attention = 0; S.eventOn = false; },
    snapshotState() { return { atencao: S.attention }; },
    restoreState(s) { S.attention = Math.max(0, Math.min(TETO, Number(s?.atencao) || 0)); S.lastEnd = S.clock; },
    describe() { return { atual: S.cur ? S.cur.who : null, atencaoNaNoite: S.attention, teto: TETO, calmaDesde: Math.round((S.clock - S.lastEnd) * 10) / 10, sol: sol(), log: S.log.slice(-12) }; },
  };
}
