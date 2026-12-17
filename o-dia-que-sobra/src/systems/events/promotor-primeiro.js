// "Fora do lugar" (night 18, after 04:00): the premiere of the cutouts (design 5.4). The board the seed drew tonight leaves the rack at the first
// moment nobody looks at the stock room's corner and its light is on (systems/liminar/promoters.js does the jump; the event only lets it go and
// holds the turn while it happens). Then it waits for the player to see it out of place: one line, and the one-line hint the system gives once.
import { promotoresNow } from './promotores-lib.js';
export function run({ bus, progression, event, ui, data, sanity, time }) {
  const T = data.liminar?.promotores?.textos || {};
  let st = 'wait', t = 0;
  const offs = [
    bus.on('liminar:promotor-salto', () => { if (st === 'wait') { st = 'out'; t = 0; } }),
    bus.on('liminar:promotor-visto', () => {
      if (st !== 'out') return;
      st = 'seen'; t = 0;
      if (event.sanidade) sanity.add(event.sanidade, event.id);
      progression.seen(event.id); bus.emit('event:seen', event.id);
      ui.say('Heitor', T.primeiro || '(Aquilo não estava ali.)', { seed: 181, ms: 3000 });
    }),
  ];
  bus.emit('liminar:promotor-primeiro');
  return {
    update(dt) {
      t += dt;
      if (st === 'wait') return t > 120 || time.minutes > 330;
      if (st === 'out') return t > 150 || time.minutes > 340;
      return t > 4;
    },
    dispose() { for (const off of offs) off(); },
  };
}
/** A board is to leave the rack tonight. */
export const can = () => Boolean(promotoresNow().leaving);
