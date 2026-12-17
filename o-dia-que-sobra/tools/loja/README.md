# A loja e o balcão no visual novo (etapa 4, parte 1)

Os modelos da loja: a sala (piso, paredes, forro), os dois balcões, a registradora, o monitor das câmeras, o leitor, as gôndolas e
prateleiras, as geladeiras, a cafeteira, a moldura do cartaz, as luminárias, o relógio, a porta de vidro e os caixilhos das janelas.

| Arquivo | O que faz |
|---|---|
| `models.py` | Cada modelo, com as medidas de `src/models/props.js` (mesmo tamanho, posição e frente); `WORLD` chama a sala |
| `shell.py` | A sala: piso, paredes com rodapé e requadros, forro com perfis; texturas que repetem e oclusão nos vértices |

O kit (assar, conferir, fotografar) é o comum, em `tools/models/` (veja o `README.md` de lá):

```bash
<blender> --background --factory-startup --python tools/models/bake.py -- --area loja
node tools/models/shots.mjs --area loja --out <pasta> --prefix loja-depois --sheet
```

O lado do jogo é `src/models/loja/index.js` (qual entidade cada modelo substitui) e `src/models/swap.js` (a carga e a troca).
