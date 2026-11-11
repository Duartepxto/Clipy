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
| `logo/clipy-lockup.svg` / `@2x.png` | Principal: o clipe metálico com olhos + `clipy`, fundo escuro |
| `logo/clipy-lockup-ink.svg` / `@2x.png` | O mesmo para fundos claros (o README escolhe pelo tema do GitHub) |
| `logo/clipy-wordmark.svg` / `-ink` | Só o nome |
| `icons/clipy-icon.svg` | Ícone da app: fundo preto quente com luz âmbar e o clipe metálico com olhos |
| `icons/clipy-icon-mac.svg` | macOS: o mesmo dentro da grelha da Apple (824 px em 1024, com sombra) |
| `icons/favicon.svg` | 16–32 px: só o clipe, arame mais grosso, sem olhos nem brilhos |
| `icons/clipy-maskable.svg` | PWA/Android: a figura dentro da zona segura |
| `icons/tray.svg` / `tray-template.svg` | Bandeja: clipe claro, e o "template" preto do macOS |
| `icons/installer-side.svg` | Imagem lateral do instalador do Windows (164 × 314) |

O script põe cada tamanho no sítio certo: `desktop/build` (executável, atalhos e
instalador), `desktop/assets` (janela e bandeja da app instalada), `app/public`,
`phone/public` (PWA e iPhone), `site/public`. O Android usa o mesmo desenho em vetor
(`android/app/src/main/res/drawable/ic_launcher_foreground.xml`), com ícone adaptativo
e monocromático.

**Sistema responsivo**: metálico com olhos (≥ 40 px) → só o clipe, arame grosso (≤ 32 px).
A wordmark é Bricolage Grotesque 720 em minúsculas, tracking −2%.

**Não fazer:** desenhar o clipe com arame grosso de cartoon, pôr-lhe
sobrancelhas, boca ou braços, mudar as proporções, ou usar sombras duras.

Gerar tudo outra vez:

```bash
pnpm --filter @clipy/brand build:icons   # ícones e logótipo (precisa só do Node)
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
