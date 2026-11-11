# Clipy — marca

> **Agents that stick with you.** · *Agentes sempre à mão.*

Livro de marca interativo: [`brand/index.html`](index.html) (servir a pasta `brand/` e abrir no browser).

## Ideia

Um clipe segura as coisas juntas. O Clipy junta os teus agentes (Claude Code,
OpenCode e outros) num mapa à tua volta. **Clipy** é ao mesmo tempo o nome da
app e o agente central, o que organiza o resto.

Personalidade: **presente**, **calmo**, **teu** e **brincalhão**.

## Logótipo

O símbolo é **um clipe a sério**: proporções de um clipe Gem (arame fino,
comprimento ≈ 3,6 × largura, duas voltas numa ponta e uma na outra, a perna
interior acaba a meio). Dois olhos creme espreitam dentro da volta interior.
É um desenho original, sem relação com personagens de outras marcas.

Construção ([`logo/clipy-construction.svg`](logo/clipy-construction.svg)):
voltas de cima concêntricas (r27 · r42), base r34.5, arame 8, folga 7 entre
fios, margem mínima à volta igual a um olho.

| Ficheiro | Uso |
|---|---|
| `logo/clipy-lockup.svg` | Principal: clipe real inclinado + `clipy`, fundo escuro |
| `logo/clipy-lockup-ink.svg` | Uma cor, fundo claro |
| `logo/clipy-mark.svg` | Símbolo real (aço, luz de cima à esquerda) |
| `logo/clipy-mark-flat.svg` / `-ink` | Símbolo plano, uma cor |
| `logo/clipy-wordmark.svg` / `-ink` | Só o nome |
| `icons/clipy-icon.svg` | Ícone de app (Windows, web) |
| `icons/clipy-icon-mac.svg` | Ícone macOS: superelipse de 824 px dentro de 1024, com sombra |
| `icons/favicon.svg` + `icons/png/*` + `icons/clipy.ico` | Tamanhos pequenos: clipe compacto com mais folga entre fios |

**Sistema responsivo**: real (≥ 64 px) → plano (24–64 px) → compacto (≤ 32 px).
A wordmark é Bricolage Grotesque 720 em minúsculas, tracking −2%.

**Não fazer:** desenhar o clipe com arame grosso de cartoon, pôr-lhe
sobrancelhas, boca ou braços, mudar as proporções, ou usar sombras duras.

Gerar tudo outra vez:

```bash
pip install fonttools brotli
pnpm --filter @clipy/brand build
```

## O clipe em arame (abertura, site e trailer)

`mascot/clip-wire.js` desenha o Clipy grande: as partículas voam até ao desenho do
clipe e viram **arame de metal vetorial** (sombreado de cilindro, aresta escura,
brilho no topo e uma luz que corre pelo arame), com **olhos vetoriais** que piscam e
seguem o rato. Nítido a qualquer tamanho, sem grão.

- `createIntro(canvas, { frac, cy, maxH })` — tempo real (app, site).
- `renderIntro(ctx, W, H, t, opts, gaze)` — um fotograma determinístico para o trailer.
- Regra: o clipe grande é sempre arame; as partículas só aparecem a formar ou a desfazer.

## Mascote vivo

`mascot/clipy-particles.js` é o motor de personagens de partículas em canvas 2D,
sem dependências. Vem do protótipo Solar Demo e é a mesma peça na app, no site
e no trailer.

- **Formas:** `clip` · `laptop` · `braces` · `lens` · `globe` · `book` · `doc` · `mail` · `you`
- **Estados:** `idle` (à espera) · `work` (a trabalhar) · `talk` (a falar) ·
  `ask` (precisa de ti, âmbar com anéis) · `sleep` · `happy` (concluído) ·
  `stalled` (parado, vermelho)
- **Regra:** o estado vem sempre da atividade real do agente; nunca se anima
  progresso que não existe. Com `prefers-reduced-motion` o agente fica parado.
- `drawAgent(state, ctx, W, props, t)` desenha um frame para um tempo `t`. É
  determinístico, por isso serve para renderizar o trailer frame a frame.

## Cor

Tokens em [`tokens.css`](tokens.css).

| Token | Hex | Papel |
|---|---|---|
| `--c-night` | `#0f0e0c` | Fundo |
| `--c-surface-1/2/3` | `#161511` `#1d1c17` `#26241e` | Superfícies |
| `--c-line` / `-strong` | `#2a2823` `#3a372f` | Bordas 1 px |
| `--c-text` / `-2` / `-3` | `#f2ede3` `#a09a8d` `#726c61` | Texto |
| `--c-clip` / `--c-eye` | `#f1e7d0` `#fff8ea` | Clipy |
| `--c-amber` | `#ffb04d` | **Única** cor de ação e de "precisa de ti" |
| `--c-red` | `#ff5d6c` | Parado / erro |
| `--c-mint` `--c-sky` `--c-coral` `--c-lime` `--c-rose` | `#7cf0c8` `#7db4ff` `#ff8a5c` `#c6e86b` `#ff8a94` | Identidade dos agentes (não indicam estado) |

## Tipografia

- **Bricolage Grotesque:** títulos e marca, peso 700, tracking −3%.
- **Geist:** interface e texto, 15/1.55.
- **Geist Mono:** dados, etiquetas e código. Etiquetas em maiúsculas a 11 px com +14%.

As três estão em `fonts/` (só o subconjunto latino), sob SIL OFL 1.1. As
licenças estão em `fonts/OFL-*.txt`.

## Voz

Curta, direta e na primeira pessoa quando quem fala é o agente. Diz o que
aconteceu e o que precisa de ti.

- ✅ “O Max precisa de ti: pode apagar a pasta `dist/`?”
- ❌ “Pedido de permissão pendente: FS_DELETE”
