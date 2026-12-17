// "A Voz" with Heitor's own voice (week 4; the first, night 22, is false and, obeyed, arms the space of the door it names).
// The call itself is voz-chamada.js; the Voice (systems/liminar/voice.js) decides the night, the hour, the words and what obeying does.
import { runCall, canCall } from './voz-chamada.js';

export function run(env) { return runCall(env, 'heitor'); }
export const can = canCall;
