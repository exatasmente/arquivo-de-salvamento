# Os veículos do visual novo (etapa 4, parte 3)

Os três estilos de carro (`sedan`, `hatch`, `perua`), o caminhão-baú e a moto de entrega, feitos e pintados por script no Blender
sobre o kit comum (`tools/models/`). Formas genéricas, de nenhuma marca ou modelo de verdade: linhas retas do fim dos anos 90, sem
emblema, sem logotipo, placas em branco.

## Arquivos

| Arquivo | O que faz |
|---|---|
| `models.py` | Um construtor por veículo, no referencial de `src/models/car.js` e `src/models/moto.js` (`SPECS`) |
| `shots.mjs` | A folha de contato dos veículos (lado, frente e três quartos de cada estilo, caminhão, moto, vidro escuro, abandonados, carro na bomba à noite) |
| `check.mjs` | A conferência dos veículos: ida e volta 1998, o que o visual novo mostra, recorte, o contrato de `buildCar`, a memória, falha de carga |

O lado do jogo é `src/models/veiculos/index.js` (a tabela) e `src/models/veiculos/wear.js` (como cada carro e cada moto vestem o modelo).

## O que o jogo exige do modelo

- O comprimento e a largura de cada estilo (`size`): o trânsito (`src/systems/traffic.js`) planeja caminho, baia e vaga com eles. O modelo
  fica dentro da pegada que o carro procedural tinha (o `check.mjs` mede).
- As rodas são nós (`roda`) presos aos grupos que o jogo gira (distância percorrida) e esterça; a carroceria fica no chassi, que balança na mola.
- As lentes dos faróis e das lanternas ficam logo atrás dos planos de brilho do jogo (`setLights`, a luz de freio): o brilho continua do jogo.
- A tampa do tanque (`tampa`) e o bocal (`bocal`) são nós no referencial do pivô e da tampa do jogo, desenhados para o lado esquerdo; o jogo
  vira os dois para o lado direito. O adesivo do combustível continua do jogo, na face da tampa.
- A porta (`porta`, `porta-resto`, `porta-vidro`) é nó no referencial da dobradiça; no visual novo a dobradiça fica logo atrás do para-lama
  dianteiro (`DOOR_HINGE`), onde a pintura do modelo desenha a porta.
- O motorista é do jogo e senta em `seat`, dentro da cabine; o vidro é opaco, como era a janela pintada.
- A carroceria (`carroceria`, `porta`, `tampa`, `pintura` na moto) é pintada num neutro claro que o jogo multiplica pela cor do carro: um
  material por estilo e cor, com três níveis de sujeira pela semente. O vidro (`vidro`, `porta-vidro`) tem material próprio (mais escuro no
  carro de vidro escuro). `musgo` só aparece nos abandonados.
- As peças que se movem ou que só alguns carros mostram são feitas longe da carroceria (no ar), para a oclusão delas não sujar a carroceria.

## Como rodar

Na pasta do jogo (`o-dia-que-sobra/`), com o Blender 4.5:

```bash
<blender> --background --factory-startup --python tools/models/bake.py -- --area veiculos              # uns 2 min
<blender> --background --factory-startup --python tools/models/bake.py -- --area veiculos --only sedan
export PLAYWRIGHT_CORE=<playwright-core>
node tools/veiculos/check.mjs
node tools/veiculos/shots.mjs --out <pasta> --prefix carros-depois --sheet
node tools/veiculos/shots.mjs --out <pasta> --prefix carros-antes --models 0 --sheet     # sem os modelos
```
