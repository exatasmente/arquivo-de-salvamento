// "O corredor do ponto" (liminal space B): this event only ARMS the corridor behind the stockroom door; it runs nothing and shows nothing by
// itself (the sign, the door and the corridor are systems/liminar/space-b.js). It exists so that the night's own arming goes through the event
// system like every other strange thing: the 16 s of quiet, the story branches that hold the night, one a night (`maxPorNoite`), and never two
// nights running inside a week (the draw's own rule; across weeks, space-b.js reads `lim.ultB`).
import { corridorHook } from '../liminar/space-b.js';

export function run({ forced }) {
  corridorHook.arm(Boolean(forced));
  return { update: () => true };
}
/** The live conditions of the corridor (week, night, the sticker, sanity, the hour, the Sun away, the S4 guard, the door shut). */
export const can = () => corridorHook.canArm();
