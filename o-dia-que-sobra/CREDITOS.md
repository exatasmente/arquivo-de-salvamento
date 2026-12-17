# Créditos

## Fontes da interface

Os arquivos estão em `assets/fonts/`, cada um com a sua licença ao lado. Origem de todos: `github.com/google/fonts`. Licença: SIL Open Font License 1.1.
São carregadas por `@font-face` a partir do próprio repositório (nenhuma vem de uma rede). Cada papel é uma variável de `style.css`
(`--f-marca`, `--f-texto`, `--f-mono`) com fontes do sistema como reserva.

- **Baloo 2** (`Baloo2.ttf`, variável, pesos 400 a 800), papel `--f-marca`: o logotipo, os títulos e as linhas dos menus.
  Copyright 2019 The Baloo 2 Project Authors (https://github.com/EkType/Baloo2). Licença em `OFL-Baloo2.txt`.
- **Nunito** (`Nunito.ttf` e `Nunito-Italic.ttf`, variáveis, pesos 200 a 1000), papel `--f-texto`: o texto corrido, as dicas e as falas.
  Copyright 2014 The Nunito Project Authors (https://github.com/googlefonts/nunito). Licença em `OFL-Nunito.txt`.
- **VT323** (`VT323-Regular.ttf`), papel `--f-mono`: a fita da caixa, o relógio, o monitor e toda a interface do modo 1998.
  Copyright 2011, The VT323 Project Authors (peter.hull@oikoi.com). Licença em `OFL-VT323.txt`.

## O resto da interface

O logotipo, o Sol, os ícones de pixel do cartão de memória, as teclas e os botões da legenda, a placa do carregamento, o cartão de ponto, a fita e o
painel de disjuntores são desenhados em código (SVG e CSS), sem imagem de fora.

## Os modelos do visual novo (loja, pátio e bombas)

A sala, os balcões, a registradora, o monitor, as gôndolas, as geladeiras, a cafeteira, as luminárias, o relógio, a porta e as janelas da
loja (`assets/loja/*.glb`), e as bombas, os bicos, a cobertura, as colunas, o piso do pátio, as guias, a fachada, a placa alta, o quadro de
força, as lixeiras e o calibrador (`assets/patio/*.glb`) são feitos e pintados por script no Blender (`tools/models/`, `tools/loja/`,
`tools/patio/`), sem modelo, foto ou imagem de fora. Carregados pelo
`GLTFLoader` do three.js (`vendor/three/GLTFLoader.js`, com `BufferGeometryUtils.js` e `SkeletonUtils.js`), licença MIT em `vendor/three/LICENSE`.

Os veículos do visual novo (os três estilos de carro, o caminhão-baú e a moto de entrega, `assets/veiculos/*.glb`) também são feitos e
pintados por script no Blender (`tools/veiculos/`), com formas genéricas, de nenhuma marca ou modelo de verdade, sem modelo, foto ou imagem
de fora.

A casa, a farmácia e a rua do visual novo (os cômodos com as mobílias, as fachadas, as calçadas e o asfalto, as portas, o relógio da
cozinha e os postes, `assets/casa/*.glb`) também são feitos e pintados por script no Blender (`tools/casa/`), sem modelo, foto ou imagem
de fora.

## Os clientes do visual novo

Os dois corpos base dos clientes (`assets/clientes/corpo-m.glb` e `corpo-f.glb`, com os olhos, as sobrancelhas e os penteados) são
montados por script no Blender (`tools/clientes/bake.py`), e a roupa, o rosto e o cabelo de cada cliente são pintados pelo jogo a partir da
semente (`src/models/clientes/`), por cima de um só corpo. A partir de bases CC0, lidas de fora deste repositório (nada delas é copiado aqui
além do que vai dentro dos `.glb`), pelo mesmo aplicador de corpo dos outros jogos do canal:
  - **Universal Base Characters** (os corpos base masculino e feminino, o esqueleto de 65 ossos, que o jogo reduz a 23, os olhos, as
    sobrancelhas e os penteados `SimpleParted`, `Buzzed`, `BuzzedFemale`, `Long` e `Beard`): Quaternius, CC0 (domínio público; o crédito
    não é exigido, é dado por cortesia). https://quaternius.com. Nenhuma animação de fora: o corpo segue as poses e o passo que o jogo já
    tinha.
  - **MakeHuman 1.x, os alvos de forma** (peso, idade, maxilar, nariz): CC0 1.0 (`LICENSE.ASSETS.md` do repositório
    `makehumancommunity/makehuman`). Crédito por cortesia: MakeHuman, Manuel Bastioni e a equipe do MakeHuman. Chegam ao jogo só como forma
    dos corpos dentro dos `.glb`.
  - **ANSUR II** (levantamento antropométrico do exército dos EUA, 2010–2012, publicado pela Penn State OpenLab): só as médias e os
    desvios derivados, para as medidas dos corpos; nenhum dado individual entra no jogo.
  - **A API de corpos e o construtor de elenco do canal** (código do canal, lido de fora deste repositório e não copiado): os alvos de
    forma dos `.glb` são os próprios parâmetros da API (peso, músculo, ombros, quadril, busto, barriga, idade e os onze do rosto), e a
    calça reta das pernas e as abas de barra (jaleco, jaqueta, sobretudo, vestido) saem das funções do construtor de elenco. Dentro dos
    `.glb` chegam só como forma e malha.
Nenhuma foto, rosto de pessoa real ou imagem gerada por IA.
