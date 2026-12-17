// "A Voz" with the manager's voice (week 2; the first, night 11, is false; the first true call of all, night 14, is his too).
// The call itself is voz-chamada.js; the Voice (systems/liminar/voice.js) decides the night, the hour, the words and what obeying does.
import { runCall, canCall } from './voz-chamada.js';

export function run(env) { return runCall(env, 'gerente'); }
export const can = canCall;
