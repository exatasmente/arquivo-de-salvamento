# Os modelos do visual novo (etapa 4)

O kit comum que faz, confere e fotografa os modelos que o visual novo (`prerender`) desenha no lugar dos objetos procedurais,
área por área: a loja (parte 1, `tools/loja/`), o pátio com as bombas (parte 2, `tools/patio/`), os veículos (parte 3,
`tools/veiculos/`, que tem o seu próprio `check.mjs` e `shots.mjs`), os clientes (parte 4, `tools/clientes/`, um corpo com
articulação por base, pintado por código no jogo), a casa com a farmácia e a rua (parte 5, `tools/casa/`, também
com `check.mjs` e `shots.mjs` próprios, porque a casa é outra cena) e o Sol (parte 6, `tools/sol/`, que veste o corpo dos clientes;
veja abaixo). Tudo é feito por script no
Blender, sem modelo nem foto de fora e sem imagem gerada: geometria em peças chanfradas, um atlas por modelo, textura pintada por
código (numpy) com oclusão, sujeira de canto, desgaste de quina e poeira; as superfícies grandes com textura que repete e a
oclusão e a sujeira nas cores de vértice. O resultado é determinístico: rodar de novo dá os mesmos bytes.

O modo 1998 não usa nada disto: continua com os objetos procedurais de sempre, ponto a ponto.

## Arquivos

| Arquivo | O que faz |
|---|---|
| `bake.py` | O ponto de entrada no Blender: `--area <área>` lê `tools/<área>/models.py` (`SPECS` e `WORLD`) e grava `assets/<área>/<nome>.glb` |
| `geo.py` | A geometria: caixa chanfrada, torno, loft, cilindro, normais |
| `atlas.py` | O atlas (desdobramento e empacotamento), a rasterização por texel, a oclusão por raios |
| `paint.py` | A pintura: tipos de superfície (laminado, esmalte, aço, borracha, concreto...), oclusão, sujeira, desgaste |
| `tiling.py` | O que as superfícies grandes dividem: ruído que repete, a grade com furos, a oclusão por vértice |
| `shots.mjs` | A folha de contato de uma área (antes e depois, nos níveis, no celular e no 1998) |
| `check.mjs` | A conferência: ida e volta 1998, o que o visual novo desenha, recorte (z-fighting) dos modelos, falha de carga |
| `perf.mjs` | O custo dos modelos: tempo de quadro com e sem eles, na mesma página |

Cada área tem a sua pasta: `models.py` (um construtor por modelo, com as medidas de `src/models/props.js`; `SPECS` e `WORLD`) e o
que fizer as superfícies grandes dela (`tools/loja/shell.py`, `tools/patio/ground.py`, `tools/casa/shell.py`). O lado do jogo é `src/models/swap.js` (o
registro único, a carga e a troca) e a tabela de cada área (`src/models/loja/index.js`, `src/models/patio/index.js`: qual entidade
cada modelo substitui e quais nós andam com o que o jogo move).

## Como rodar

Na pasta do jogo (`o-dia-que-sobra/`), com o Blender 4.5:

```bash
<blender> --background --factory-startup --python tools/models/bake.py -- --area loja           # a loja (uns 6 min)
<blender> --background --factory-startup --python tools/models/bake.py -- --area patio          # o pátio e as bombas (uns 4 min)
<blender> --background --factory-startup --python tools/models/bake.py -- --area patio --only bomba,bico
<blender> --background --factory-startup --python tools/models/bake.py -- --area patio --keep   # deixa o .png de cada textura ao lado
<blender> --background --factory-startup --python tools/models/bake.py -- --area veiculos       # os carros, o caminhão e a moto (uns 2 min)
<blender> --background --factory-startup --python tools/models/bake.py -- --area casa           # a casa, a farmácia e a rua (uns 4 min)
<blender> --background --factory-startup --python tools/models/bake.py -- --area liminar-farol  # o carro do Valdir novo, limpo, nos três estilos (uns 3 min)
```

Os `.png` do `--keep` não vão para o repositório (a textura já está dentro do `.glb`, em JPEG).

As conferências, com o Playwright (`playwright-core`):

```bash
export PLAYWRIGHT_CORE=<playwright-core>
node tools/models/check.mjs
node tools/models/shots.mjs --area patio --out <pasta> --prefix patio-depois --sheet
node tools/models/shots.mjs --area patio --out <pasta> --prefix patio-antes --models 0 --sheet    # sem os modelos: o jogo de antes
node tools/models/perf.mjs --views loja,patio
node tools/casa/check.mjs                                   # só a casa (o check.mjs acima também a roda, no fim)
node tools/casa/shots.mjs --out <pasta> --prefix casa-depois --sheet
```

## Regras que o jogo segue

- Um modelo só entra numa entidade com o tamanho para o qual foi feito (a tabela da área). Mudou a medida no editor? Aquela entidade
  volta aos objetos procedurais até haver um modelo novo.
- Mecânica, âncoras, colisores e caixas de interação não mudam: o modelo só troca o desenho.
- O que o jogo move é um nó do modelo, preso ao grupo que o jogo move (a gaveta, a folha da porta, o registro das bombas, a porta do
  quadro de força). Os bicos ficam com a malha deles e só vestem a forma e a pintura do modelo (`dressNozzle`); as mangueiras ganham um
  tubo mais fino.
- Etiquetas, adesivos, produtos, o mostrador das bombas, as teclas, as caras do Sol na placa e o painel de preços continuam os do jogo:
  são pistas da história ou o que a mecânica desenha.
- Os arquivos só são baixados quando o visual novo liga; até chegarem todos, e se algum falhar, o posto inteiro fica com os objetos
  procedurais (as áreas trocam juntas: um balde juntado pode ter peças das duas). Os da casa vêm junto com os do posto, e a casa
  segue a mesma regra. No modo filmagem, o `setup` espera por eles (até 20 s).
- Modelo novo ou mudança de medida: rode o `bake.py`, depois o `check.mjs` (recorte e ida e volta).

## Os clientes e o Sol (partes 4 e 6)

Os clientes não passam pelo `bake.py` daqui: `tools/clientes/bake.py` faz um corpo por base (`assets/clientes/corpo-m.glb` e
`corpo-f.glb`, com as formas do corpo, os olhos, as sobrancelhas, os cabelos e as abas da roupa) e os mapas com que o jogo pinta a roupa
e o rosto de cada cliente (`src/models/clientes/`). Os ossos copiam a cada quadro a pose das juntas procedurais, que continuam sendo
quem anda e posa.

O Sol (`src/models/entity.js`, com `src/models/sol/`) veste o mesmo corpo de homem: alto e magro pelas formas e pela escala, cabeça
raspada, o uniforme do frentista antigo pintado (roupa é pintura, não malha). Por cima, a cabeça de mascote da promoção, presa ao
osso da cabeça e feita no próprio jogo, sem arquivo novo:

- a cabeça: espuma gasta sob pano tingido de amarelo, redonda, só um pouco maior que a cabeça dele (1,29 de largura, 1,21 de altura
  e 1,24 de profundidade). Ela é feita em volta da cabeça de verdade: raios a partir do centro acham a pele, os olhos, as
  sobrancelhas e o cabelo raspado do corpo com as formas aplicadas, e o lado de dentro da espuma fica a 6 mm, no mínimo, de cada
  ponto da cabeça. Nenhuma pele aparece por fora. Por baixo, ela é aberta em volta do pescoço. São duas cascas: o pano por fora, a
  espuma escura por dentro (vista pelos furos e por baixo da borda), e a borda de espuma entre as duas. Não tem boné;
- os raios do anúncio, de espuma sob o mesmo pano: nove triângulos curtos, grossos e de ponta redonda, costurados em volta da
  cabeça logo atrás do disco da cara, murchos e caídos com o próprio peso, cada um inclinado de um jeito. Na semana 2, um está dobrado
  e outro tem a raiz remendada com fita; na semana 3, um foi arrancado (sobra o toco com a espuma à mostra); na semana 4, outro está
  quebrado e pendurado. Vista de frente, a cabeça com os raios mede uns 33 cm em cada sentido nas medidas do modelo (uns 38 cm no
  tamanho da figura);
- a cara do anúncio, costurada e pintada na frente: um disco mais claro, bochechas de feltro, os olhos pretos e o sorriso. A folha
  é pintada por código a cada semana (512 px; 256 no nível leve), com as manchas, a sujeira de mão nas têmporas, as costuras, os
  rasgos do pano com a espuma aparecendo e as fitas, mais gasta a cada semana;
- os olhos e o sorriso são furos que atravessam a espuma, fechados por dentro com tela escura (quem veste enxerga pela boca). A
  tela da boca rasga na largura de uma boca: 1,2 cm de rachadura na semana 1, depois 4,8, 6,2 e 7,4 cm (8 cm no máximo), com uma
  franja clara de fios partidos em volta do rasgo. A tela do olho esquerdo dele rasga na semana 3, e a dos dois olhos na semana 4,
  com o olho de verdade por trás (os furos ficam na frente dos olhos dele, a 0,2 mm);
- atrás do rasgo da boca, os dentes dele: uma arcada humana (centrais, laterais, caninos, pré-molares), apinhada, torta, de alturas
  diferentes, com um pouco de gengiva, faltando um ou dois da semana 3, alguns de baixo na semana 4 (de 3 a 11 à vista, nunca mais
  de 14). São de um marfim mais claro que tudo em volta, logo atrás da tela (0,6 mm) e na frente do escuro da boca;
- a camisa do uniforme, pintada com marcas que se leem a uns 2 m (só para ele, por `shirt` em `clientes/paint.js`): gola fechada com as
  pontas, a carreira de botões, o bolso, a barra da manga, a pala e as costuras, o cinto com fivela, a sombra do corpo quase toda tirada
  do pano. O relevo do tronco (peito, omoplatas) também foi alisado nas normais dele, sem mexer nas dos clientes.

A semana muda pelo `setStage` de sempre. As folhas da semana seguinte são pintadas antes, aos poucos, enquanto o jogo roda; a troca de
semana só põe as folhas prontas. Vestir o Sol de uma vez (o modelo, a leitura da cabeça, as cascas e as duas folhas pintadas na hora)
leva de 0,9 a 1,6 s conforme a página (de 935 a 1588 ms em três passadas do `check.mjs`). Isso acontece quando o sistema da entidade é criado, ou num quadro em que ele está
escondido, e não no meio da noite. O Sol não faz sombra. O modo 1998 continua com a figura procedural, ponto a ponto. Se um arquivo
dos clientes falhar, o Sol fica procedural; feito antes de os arquivos chegarem, ele veste o modelo num quadro em que não está sendo
desenhado.

```bash
export PLAYWRIGHT_CORE=<playwright-core>
node tools/clientes/check.mjs                                   # os clientes (carga, 1998, contrato, braços)
node tools/sol/check.mjs [--baseline <pasta>]                   # o Sol: ida e volta 1998, 7 poses x 4 semanas, a cabeça, falha de carga, no jogo
node tools/sol/folha.mjs <pasta> sol-depois                     # folha: poses x semanas, de frente e de costas, e a cabeça de cada semana
node tools/sol/folha.mjs <pasta> sol-antes procedural           # a mesma folha com a figura procedural
LADO=1 node tools/sol/folha.mjs <pasta> sol-depois              # e a cabeça da semana 4 de três quartos e de lado
node tools/sol/shots.mjs <pasta> sol-depois                     # no jogo, de noite: no pátio, de perto, nas câmeras de segurança
BLOCK=1 node tools/sol/shots.mjs <pasta> sol-antes              # o mesmo, sem os modelos
```

O `--baseline` compara a figura do modo 1998 com uma pasta de quadros guardada antes de uma mudança (`hashes.json` e os PNG que o
próprio `check.mjs` grava com `--save <pasta>`).

### A fantasia no depósito

No depósito velho, onde o modo 1998 tem o recorte de papelão do Sol, o visual novo põe uma réplica da fantasia de mascote num cabide
de pé: um mastro de aço em três pés, um cabide de ombro de madeira e um apoio acolchoado no alto, onde a cabeça descansa. A cabeça é a
mesma que o Valdir veste (`dressSol` com `replica: true`, no mesmo corpo): inteira, sem rasgo nem fita, a tela sem corte e sem dente
atrás, só o fundo escuro da boca pela tela; desbotada, com manchas de água e poeira em tudo que olha para cima, os raios de espuma
murchos e empoeirados, nenhum arrancado. O macacão de espuma e pano ocre pende vazio: as dobras do pano pendurado, o zíper aberto nas
costas até a cintura (o forro escuro por dentro), as luvas nos punhos, os pés de espuma no chão debaixo das pernas, uma marca de
água nas canelas. Entre a gola e a borda da cabeça fica um palmo de mastro à vista: não tem ninguém dentro. Nada de raio no macacão.

O modelo é feito por código, sem Blender: `tools/sol/fantasia.js` monta tudo numa página (a cabeça sai do próprio `dressSol`) e
`tools/sol/fantasia.mjs` grava `assets/patio/fantasia.glb` (um nó por peça, no quadro do mundo, no lugar e na volta do recorte, as
texturas dentro: a folha da cabeça em PNG por causa dos furos, a tela e o pano em JPEG). Rodar de novo dá os mesmos bytes. Ele entra no
conjunto do pátio (`PATIO_WORLD`), que já desenha o quadro de força da área de serviço, e carrega com os outros, tudo ou nada; fora das
passadas de sombra (o depósito não tem lâmpada acesa). O recorte fica no modo 1998 pelo balde duplo de sempre (`layer: 'patio'`).
Sem colisor novo, como o recorte.

```bash
node tools/sol/fantasia.mjs [--out <arquivo>] [--preview <prefixo>]   # o modelo; --preview: a fantasia sozinha, de frente, lado, costas, perto
node tools/models/shots.mjs --area patio --views deposito,fantasia --out <pasta> --prefix fantasia --sheet
```
