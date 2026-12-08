// The word and the mark of the sea's events, drawn by the game's own writing on the overlay canvas. The rules decide
// what is live (src/world/events.js); this says it: a focus entry for the press that answers the event ("baleia ·
// observar"), a spoken word the once when an event comes, and a small pill at the top naming the event and how far.
//
//   const ev = createEventsUI({ say, send, state, seat, clock, boat, me });
//   ev.frame(activeEvent) → [focus entry];  ev.notice(nearest, clock());  ev.mark(nearest, me) → data;  ev.draw(g, ui, data);
import { wrapDx } from '../world/island.js';

/** How high the event's handle sits, so a look meets it at the water. */
const Y = { bottle: 0.4, wreck: 0.8, distress: 0.8, whale: 0.6, ghost: 0.6 };
/** One spoken word upon the event's first coming, per kind. */
const INTRO = {
  bottle: 'Uma garrafa bóia na água, à vista.',
  wreck: 'Um casco à deriva, com um baú preso nele.',
  distress: 'Um navio acena, pedindo reboque.',
  whale: 'Uma baleia surge ao lado do barco.',
  ghost: 'Um navio fantasma aparece ao longe.',
};
const DONE = {
  bottle: 'A garrafa tinha algumas moedas.',
  wreck: 'O baú tinha moedas e algumas coisas.',
  distress: 'Agradecem e pagam o reboque.',
  whale: 'A baleia mergulha; a maré traz umas moedas.',
  ghost: 'O navio se desfaz, deixando moedas.',
};
const NG = {
  need: 'Falta corda e tábua para ajudar.',
  full: 'A mochila está cheia.',
  far: 'Chegue mais perto.',
  gone: 'Não está mais aí.',
  act: 'Não dá para fazer isso agora.',
  event: 'Não há evento para isso.',
};

export function createEventsUI({ say, send, state, seat, clock, boat, me }) {
  let saidId = null;

  /** The one press that answers the event: the rules' op, then a word for what it did. */
  function act(ev) {
    if (!send) return;
    const r = send({ k: 'event', id: ev.id, act: ev.act, t: clock(), at: me(), live: boat() });
    if (!r) return;
    if (r.ok) { say?.(DONE[ev.kind] ?? 'Feito.'); return; }
    say?.(NG[r.error] ?? (r.error === 'need' ? NG.need : 'Ainda não dá.'));
  }

  /** The focus entry for the active event once it is within the kind's reach (the press answers it). */
  function frame(ev) {
    if (!ev) return [];
    return [{ at: [ev.x, Y[ev.kind] ?? 0.5, ev.z], id: `event:${ev.id}`, kind: 'event', word: `${ev.name} · ${ev.verb}`, reach: ev.reach, radius: 2.4, act: () => act(ev) }];
  }

  /** Words the event once, when it comes; forgets it when it passes. */
  function notice(ev) {
    if (!ev) { saidId = null; return; }
    if (ev.id === saidId) return;
    saidId = ev.id;
    say?.(INTRO[ev.kind] ?? `${ev.name}; ${ev.verb}.`);
  }

  /** The mark's data for one event in sight: { name, verb, d } or null. */
  function mark(ev, mePos) {
    if (!ev) return null;
    let d = null;
    if (Array.isArray(mePos)) d = Math.round(Math.hypot(wrapDx(ev.x - mePos[0]), ev.z - mePos[1]) / 5) * 5;
    return { name: ev.name, verb: ev.verb, d, kind: ev.kind };
  }

  /** The mark on the canvas: a small pill at the top, the event's name and how far. Reads on a phone and a computer. */
  function draw(g, ui, m) {
    if (!m) return false;
    const W = ui?.W, H = ui?.H;
    if (!W || !H) return false;
    const phone = Boolean(ui?.phone);
    const top = Math.max(18, ui?.safe?.t ? ui.safe.t + 14 : 0) + (phone ? 4 : 0);
    const txt = m.d != null ? `${m.name} · ${m.d} m` : m.name;
    g.save();
    g.font = `600 ${phone ? 13 : 12}px Georgia, serif`;
    const w = g.measureText(txt).width + 28;
    const h = phone ? 30 : 26;
    const x = W / 2 - w / 2, y = top;
    g.fillStyle = 'rgba(31, 41, 84, 0.82)';
    g.strokeStyle = '#ffe7a0';
    g.lineWidth = 1.5;
    g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.fill(); g.stroke();
    g.fillStyle = '#fff4d6';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(txt, W / 2, y + h / 2);
    g.restore();
    return true;
  }

  return { frame, notice, mark, draw };
}
