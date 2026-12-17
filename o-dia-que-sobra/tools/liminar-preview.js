// Preview of the liminal expansion's spaces and pieces without playing the campaign.
//  - "No jogo": the real game opened on a night, then each space (A, B, C, D) and piece put in front of the player with the game's own switches
//    (the same ones the browser checks use): the sign before the door, inside, the plan of the shop at each level, the cutouts, the Voice's intercom. The Substitute has no
//    switch of its own that is not a night of the campaign: it is in the film views.
//  - "Vistas de filme": every `liminar.*` view of the film mode, scrubbed by hand, with its actions (`luz-apagada`, `sirene`).
// Open it over http from the folder above the game (the repository), e.g.  python3 -m http.server  then  /o-dia-que-sobra/tools/liminar-preview.html
// ?day=23&seed=1&look=1998|novo&space=a-sinal   (opens already staged), ?view=liminar.corredor-ponto&t=0.5
const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
for (const k of ['day', 'seed', 'look']) if (q.get(k)) $(k).value = q.get(k);
const info = (t) => { $('info').textContent = t; };
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- the staging of each space and piece: [label, async function(G, win)]
const night = (G, m = 120) => { plain(G); G.ui.closeModal(); G.entity.S.state = 'ausente'; G.sanity.reset(30, 3); G.time.set(m); G.customers.clear?.(); G.liminar.threats.reset(); };
const step = (G, n) => { for (let i = 0; i < n; i++) G.step(1 / 60); };
// every stage starts from the plain night: out of any space (the way out is the game's own), nothing armed, the shop's plan at 0, no cutout out, the intercom quiet
function plain(G) {
  const S = G.liminar.spaces;
  if (S.inside) { S.exit('prévia'); let i = 0; while (S.inside && i++ < 600) G.step(1 / 60); }
  for (const id of ['a', 'b', 'd']) S.disarm?.(id);
  S.get('c')?.force(0);
  G.liminar.promoters?.reset?.();
  G.liminar.attach.get('interfone')?.show(false); G.liminar.voice?.intercom?.setRinging(false);
  G.goals.reset(); G.player.st.pitch = 0;
  step(G, 60);
}
const STAGES = {
  'a-sinal': ['A: o sinal na porta do depósito', (G) => { night(G); G.liminar.spaces.arm('a', { until: 330, ignoreRecurring: true }); G.player.place({ x: 18.6, z: 17.5 }, -Math.PI / 2); step(G, 10); }],
  'a-dentro': ['A: dentro do posto de 1998', (G) => { night(G, 90); const S = G.liminar.spaces; S.arm('a', { until: 330, ignoreRecurring: true }); S.enter('a'); step(G, 90); G.player.place({ x: 11.8, z: 5.2 }, Math.PI); }],
  'b-sinal': ['B: a porta do estoque armada', (G) => { night(G, 70); G.liminar.spaces.get('b').armNow(true); G.player.place({ x: 13, z: 11.0 }, Math.PI); step(G, 30); }],
  'b-dentro': ['B: dentro do corredor do ponto', (G) => { night(G, 70); const S = G.liminar.spaces; S.get('b').armNow(true); S.enter('b'); step(G, 90); }],
  'c-0': ['C: a loja como sempre', (G) => { night(G); G.liminar.spaces.get('c').force(0); G.player.place({ x: 11.6, z: 3.7 }, Math.PI); step(G, 10); }],
  'c-1': ['C: loja que estica, nível 1', (G) => { night(G); G.liminar.spaces.get('c').force(1); G.player.place({ x: 11.6, z: 3.7 }, Math.PI); step(G, 10); }],
  'c-2': ['C: loja que estica, nível 2', (G) => { night(G); G.liminar.spaces.get('c').force(2); G.player.place({ x: 11.6, z: 3.7 }, Math.PI); step(G, 10); G.player.st.pitch = -0.08; }],
  'd-sinal': ['D: a fresta sob a porta do banheiro', (G) => { night(G); G.liminar.spaces.get('d').beginNight(G.liminar.plan); G.liminar.spaces.get('d').armNow(true); G.player.place({ x: 18, z: -1.0 }, Math.PI); step(G, 150); }],
  'd-dentro': ['D: a casa dentro do posto', (G) => { night(G); const S = G.liminar.spaces, sp = S.get('d'); sp.beginNight(G.liminar.plan); sp.armNow(true); G.player.place({ x: 18, z: 0.8 }, Math.PI); G.interaction.targets.get('liminar-d-porta').tap(); step(G, 100); G.player.place({ x: 18, z: 3.6 }, Math.PI); step(G, 120); }],
  'recortes': ['Promotores: um recorte fora do lugar', (G) => { night(G); const P = G.liminar.promoters; P.beginNight({ ...G.liminar.plan, day: 21, estreia: null }); P.force('frentista', 5); P.force('motorista', 3); G.player.place({ x: 9.4, z: 3.5 }, Math.PI * 0.93); step(G, 10); G.player.st.pitch = -0.12; }],
  'balcao': ['Promotores: o recorte no balcão', (G) => { night(G); const P = G.liminar.promoters; P.beginNight({ ...G.liminar.plan, day: 21, estreia: null }); P.force('caixa', 6); G.player.place({ x: 12.4, z: 10.6 }, 0.1); step(G, 10); G.player.st.pitch = -0.15; }],
  'interfone': ['Voz: o interfone das bombas', (G) => { night(G); G.liminar.attach.get('interfone')?.show(true); G.liminar.voice.intercom.setRinging(true); G.player.place({ x: 12.5, z: -5.6 }, 0); G.player.st.pitch = 0; step(G, 20); }],
};
const holder = $('spaces');
for (const [k, [label]] of Object.entries(STAGES)) { const b = document.createElement('button'); b.textContent = label; b.dataset.k = k; b.onclick = () => stage(k); holder.appendChild(b); }

let win = null;
async function openGame() {
  const live = $('live');
  live.src = `../index.html?debug=day:${$('day').value}&manual&silent&skiptutorial&nointro&seed=${$('seed').value}&wx=limpo&look=${$('look').value}`;
  info('abrindo o jogo...');
  await new Promise((r) => { live.onload = r; });
  for (let i = 0; i < 600; i++) { try { if (live.contentWindow.__odq?.game?.state === 'play') break; } catch { /* not yet */ } await nap(200); }
  win = live.contentWindow;
  win.document.getElementById('splash')?.remove();
  info('o jogo está aberto; escolha um espaço ou peça');
  return win;
}
async function stage(k) {
  if (!win || win.closed) await openGame();
  const G = win.__odq.game;
  info(`montando: ${STAGES[k][0]}...`);
  try { STAGES[k][1](G); G.ui.hideHud(true); G.draw(); info(STAGES[k][0] + '\n' + JSON.stringify({ dentro: G.liminar.spaces.inside, armados: G.liminar.spaces.armedIds(), hora: G.time.text() })); }
  catch (e) { info('erro: ' + e.message); console.error(e); }
}
$('open').onclick = openGame;

// ---- the film views
let film = null, views = {};
async function openFilm() {
  const f = $('reel'); f.src = `../index.html?film&look=${$('look').value}`;
  await new Promise((r) => { f.onload = r; });
  for (let i = 0; i < 300 && typeof f.contentWindow.setup !== 'function'; i++) await nap(100);
  film = f.contentWindow;
  const s = await film.setup({ width: 960, height: 540, seed: Number($('seed').value) || 1, look: $('look').value, liminar: 'd' });
  views = film.__film.listViews();
  const sel = $('view'); sel.innerHTML = '';
  for (const k of s.views.filter((v) => v.startsWith('liminar.'))) { const o = document.createElement('option'); o.value = k; o.textContent = `${k} (${views[k].duration.toFixed(1)} s)`; sel.appendChild(o); }
  if (q.get('view')) sel.value = q.get('view');
  if (q.get('t')) $('t').value = q.get('t');
  await showFrame();
}
async function showFrame() {
  if (!film) return;
  const v = $('view').value, d = views[v]?.duration ?? 1, t = Number($('t').value) * d;
  const actions = [$('a-luz').checked && 'luz-apagada', $('a-sirene').checked && 'sirene'].filter(Boolean);
  $('tt').textContent = `${t.toFixed(1)} s de ${d.toFixed(1)} s`;
  film.shot({ from: v, duration: d, actions });
  $('reelimg').src = film.frame(t);
  info(`${v}\n${views[v]?.desc ?? ''}`);
}
for (const id of ['view', 't', 'a-luz', 'a-sirene']) $(id).addEventListener('input', showFrame);
$('look').addEventListener('change', () => { win = null; openFilm(); });
openFilm().then(() => { if (q.get('space')) stage(q.get('space')); });
window.__preview = { stage, openGame, openFilm, showFrame, STAGES };
