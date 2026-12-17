// "A Voz" with the sister's voice (week 3; the first, night 16, is false and comes after Rafael is back).
// The call itself is voz-chamada.js; the Voice (systems/liminar/voice.js) decides the night, the hour, the words and what obeying does.
import { runCall, canCall } from './voz-chamada.js';

export function run(env) { return runCall(env, 'irma'); }
export const can = canCall;
