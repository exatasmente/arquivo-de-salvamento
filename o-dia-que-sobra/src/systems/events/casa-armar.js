// "A casa atrás da porta" (liminal space D): this event only ARMS the men's room door; it runs nothing and shows nothing by itself (the crack of light, the door,
// the kitchen and the bed are systems/liminar/space-d.js). It exists so that the night's own arming goes through the event system like every other strange thing:
// the 16 s of quiet, the story branches that hold the night, one a night (`maxPorNoite`).
import { houseHook } from '../liminar/space-d.js';

export function run({ forced }) {
  houseHook.arm(Boolean(forced));
  return { update: () => true };
}
/** The live conditions of the house (week 4, from night 19, sanity under 40, 01:30 to 05:00, the Sun away, the S4 guard, the door shut). */
export const can = () => houseHook.canArm();
