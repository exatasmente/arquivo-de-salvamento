# A casa no visual novo (etapa 4, parte 5)

Os modelos da casa de Heitor, da farmácia do bairro e do pedaço de rua entre elas, onde o jogo monta a folga e a abertura
(`src/scenes/casa.js`). Três arquivos no referencial do mundo, cada um com as superfícies grandes dos seus cômodos e as mobílias:

- `interior.glb`: o quarto (cama com colcha e travesseiros, criado-mudo com abajur e despertador, guarda-roupa, tapete, cadeira com
  roupa, cortina na vara, janela de ferro) e a cozinha-sala (fogão esmaltado, pia de inox no gabinete de aço, armário de fórmica,
  geladeira de cantos redondos, mesa de fórmica com as contas, telefone com a secretária eletrônica, poltrona, luminária de pé, vara
  de pescar, chapeleira, janela, cortinas); taco no chão, ladrilho hidráulico sob a pia, azulejo atrás do fogão e da geladeira, a
  barra de tinta mais escura até 1,1 m, a laje pintada com a mancha da goteira;
- `farmacia.glb`: o balcão com a vitrine (sete nichos abertos forrados de creme, com caixas: o vidro do kit pinta escuro e o visual não tem
  transparência de verdade), a caixa registradora e o sino, a estante de parede e a gôndola, o painel perfurado das
  pilhas, as janelas de alumínio, os cartazes de cruz; piso cerâmico, azulejo branco até 1,5 m, forro de PVC;
- `rua.glb`: as fachadas da casa e da farmácia (reboco pintado e descascado, beiral, peitoris), o muro, as frentes dos vizinhos, as
  calçadas, a guia, a sarjeta, o asfalto, a terra dos quintais; a placa da farmácia, o toldo, o relógio de luz, a lixeira de tambor,
  a cerca viva.

E quatro modelos postos como os objetos que substituem: `porta-madeira` (a porta da casa, com a folha no nó `folha`),
`porta-farmacia` (a de vidro: o caixilho de alumínio é o modelo, o vidro é o do jogo), `relogio` (o da cozinha) e `poste` (os dois).

| Arquivo | O que faz |
|---|---|
| `models.py` | As mobílias e os quatro modelos, com as medidas de `src/scenes/casa.js` (mesmo tamanho, posição e frente) |
| `shell.py` | As superfícies grandes: texturas que repetem (taco, ladrilho, azulejo, tinta, reboco, calçada, asfalto...) e oclusão e sujeira nos vértices |
| `views.mjs` | As vistas fixas da casa (as do `shots.mjs` e do `check.mjs`) |
| `shots.mjs` | A folha de contato da casa (o `casa-preview` nas vistas fixas, no 1998, nos níveis e no celular) |
| `check.mjs` | A conferência: ida e volta 1998, o que o visual novo desenha e o que o jogo move por cima, o recorte, falha de carga |

O que continua do jogo nos dois visuais: o brilho das lâmpadas (abajur, lâmpada da cozinha, luminária, fluorescentes, postes), a luz
da secretária eletrônica, o adesivo do Sol na geladeira, os ponteiros do relógio, o frasco branco no balcão, os vidros das janelas,
as faixas da rua, as cartelas de pilha e os ganchos delas (o lugar vem da semente), as cruzes acesas da farmácia, a janela acesa do
vizinho e o carro estacionado (que veste o modelo dele). O que anda com o jogo é um nó do modelo preso ao grupo que o jogo move: as
folhas das portas (no pivô) e o fone (no grupo que treme quando toca).

O frasco branco (pista) fica procedural e grava profundidade como qualquer peça, nos dois visuais (o `check.mjs` confere
`frascoDepth`). Já houve um contorno que o tirava da profundidade no visual novo, porque a oclusão de tela do `prerender` tinha a
normal virada e escurecia o que é pequeno e está à frente de algo distante; com a normal certa ele sai branco no nível alto.

O relógio do jogo fica dentro da parede (o mostrador a 8,5 cm do eixo dela, a face da parede a 10 cm): no visual novo o modelo vai
para a face e os ponteiros vão junto (5 cm para a frente, só enquanto o visual novo está ligado). O 1998 não muda.

```bash
<blender> --background --factory-startup --python tools/models/bake.py -- --area casa          # uns 4 min
<blender> --background --factory-startup --python tools/models/bake.py -- --area casa --only interior
node tools/casa/check.mjs
node tools/casa/shots.mjs --out <pasta> --prefix casa-depois --sheet
node tools/casa/shots.mjs --out <pasta> --prefix casa-antes --models 0 --sheet                  # sem os modelos: a casa de antes
```

O lado do jogo é `src/models/casa/index.js` (os arquivos, os nós que andam, a área de cada nó) e `src/models/swap.js`; a troca é
montada em `buildCasa` (a casa não é um layout de entidades): cada peça que um modelo desenha é posta na camada `casa`.
