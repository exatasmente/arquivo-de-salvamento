# Mar Aberto

Um jogo do canal, no visual PS1, feito sobre a engine comum dos jogos (`vendor/engine/`, uma cópia fixa: não se
edita aqui).

Duas pessoas no mesmo mar de ilhas. Andam, constroem, tomam o timão de um veleiro e navegam pelo vento e pelas
tempestades até outras ilhas; descem, exploram o que há nelas (ruínas, grutas, naufrágios, torres, acampamentos),
pescam, comerciam nos portos, remendam o casco, encaram piratas e bichos — e o navio pode virar um dirigível, uma
base móvel que viaja com elas.

## O que é o quê

- `index.html` abre o jogo. Sozinho, roda em qualquer servidor estático (é o que o canal publica).
- `src/main.js` é a entrada; `src/game.js` é o jogo em volta do mundo: andar, construir, o barco, a carta, o HUD.
- `src/world/` são as regras: puras e determinísticas, as mesmas na página e no servidor.
- `src/isle/` é o mundo desenhado: as ilhas, o mar, o clima, os personagens, os navios.
- `src/build/` são as construções e os navios; `src/ui/` são as telas; `src/audio/`, o som.
- `server/` é o servidor do mar compartilhado: serve os arquivos e guarda cada mar num arquivo, para ele estar lá
  quando só uma das duas pessoas volta.

## Rodar

Sozinho, um servidor estático qualquer na pasta (o jogo não tem etapa de build):

```bash
npm run serve
```

Isso sobe o servidor da ilha compartilhada em `http://127.0.0.1:8790/` — ele serve o jogo e, em `/ws`, guarda o mar.
Variáveis: `PORT` (padrão 8790), `MAR_ABERTO_DATA_DIR` (onde ficam os mares salvos) e `MAR_ABERTO_HOST` (padrão
`127.0.0.1`; `0.0.0.0` publica na rede local).

## Testes

```bash
npm test
```

## Ferramentas

`tools/` tem os checks do jogo (o mundo, os navios, a exploração, os combates) rodando o jogo num browser
controlado, e as lâminas de laboratório do mundo. Elas precisam do `playwright-core`:

```bash
npm install
npm run check
```
