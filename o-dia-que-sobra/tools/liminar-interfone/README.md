# O interfone da ilha das bombas (expansão liminar, parte 3)

Um modelo só, `interfone` (uns 0,7 mil triângulos, textura de 512): o poste com a caixa de metal, a grade do alto-falante, o botão e o
soquete da luz que pisca quando toca. As medidas são as do desenho procedural do modo 1998, em `src/models/liminar/interfone.js`, que é
também o lado do jogo: ele baixa `assets/liminar-interfone/interfone.glb` na primeira vez que o visual novo precisa do interfone (da
semana 2 em diante) e troca os dois desenhos só por visibilidade. A luz que pisca continua a do jogo nos dois visuais.

```bash
<blender> --background --factory-startup --python tools/models/bake.py -- --area liminar-interfone
```

O kit é o comum (`tools/models/`). Determinístico: rodar de novo dá os mesmos bytes.
