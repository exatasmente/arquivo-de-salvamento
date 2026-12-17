# O pátio e as bombas no visual novo (etapa 4, parte 2)

Os modelos do pátio: as quatro bombas (com o registro, que gira, e os suportes dos bicos), os bicos (um nó por combustível), as
luminárias da cobertura, as lixeiras das ilhas, o calibrador (com a mangueira de ar e a torneira com a mangueira de água), a placa
alta do Sol, o quadro de força (com a porta, que abre) e as colunas; e, no referencial do mundo, a cobertura (forro de lâminas,
faixa, laje), o piso de concreto do pátio com o topo das ilhas, as guias (das ilhas e da beira do terreno) e a fachada da loja vista
de fora (com os requadros e os peitoris).

| Arquivo | O que faz |
|---|---|
| `models.py` | Cada modelo, com as medidas de `src/models/props.js` e `src/scenes/posto.js` (mesmo tamanho, posição e frente) |
| `ground.py` | As superfícies grandes (`cobertura.glb`, `chao.glb`, `fachada.glb`): texturas que repetem e oclusão e sujeira nos vértices |

O que continua do jogo nos dois visuais: o mostrador de cada bomba (o plano que recebe o valor), as teclas, os ícones dos
combustíveis e os adesivos do Sol; as duas caras do Sol da placa (o sorriso que o jogo alarga) e o painel de preços; as etiquetas,
as alavancas e as luzes dos disjuntores; os tubos das luminárias; o saco das lixeiras; o crachá sobre a bomba 4.

O kit (assar, conferir, fotografar) é o comum, em `tools/models/`:

```bash
<blender> --background --factory-startup --python tools/models/bake.py -- --area patio
node tools/models/check.mjs
node tools/models/shots.mjs --area patio --out <pasta> --prefix patio-depois --sheet
```

O lado do jogo é `src/models/patio/index.js` (qual entidade cada modelo substitui, os nós que andam) e `src/models/swap.js`.
