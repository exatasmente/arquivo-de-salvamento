# Os recortes da promoção no visual novo (expansão liminar, parte 2)

Os três recortes de papelão da promoção de 1998 (frentista, caixa, motorista), o gabarito de ferro onde eles ficam no depósito e a lona
que cobre cada vaga (com a lona caída como nó `chao`).

| Arquivo | O que faz |
|---|---|
| `models.py` | Os construtores e a pintura. O contorno, as duas estampas, o gabarito e a lona vêm do bloco `SHAPES` de `src/models/liminar/recortes.js`, os mesmos números das peças procedurais do visual 1998 |

Um recorte é **plano**: uma placa de 3 cm cortada no contorno de uma pessoa, impressa dos dois lados, com a borda de papelão ondulado
aparecendo, e um apoio atrás. Não há corpo modelado. A boca não é pintada no modelo: o jogo a desenha num plano próprio, nos dois visuais
(é o sorriso que alarga a cada noite fora).

```bash
<blender> --background --factory-startup --python tools/models/bake.py -- --area liminar-promotores
```

Os `.glb` vão para `assets/liminar-promotores/`. O lado do jogo é `src/models/liminar/recortes.js`: no visual 1998 nada muda (as peças
procedurais continuam), e no visual novo o modelo entra no lugar da peça procedural quando carrega.
