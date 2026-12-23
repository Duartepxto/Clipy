# Clipy — marca

> **Agents that stick with you.** · *Agentes sempre à mão.*

Guia da marca interativo: [`brand/index.html`](index.html) (servir a pasta `brand/` e abrir no browser): capa animada, ideia, símbolo, cor, tipografia, personagens, interface, aplicações (outdoor, cartões, crachá, ícone, redes) e voz.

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

## Cor — papel, aço e âmbar

Tokens em [`tokens.css`](tokens.css).

| Token | Hex | Papel |
|---|---|---|
| `--c-night` | `#0a0908` | Fundo da app (tema Ember, `app/src/themes.css`): preto **quente**, nunca cinzento neutro |
| `--c-surface-1/2/3` | `#191813` `#22201a` `#2c2a22` | Superfícies |
| `--c-line` / `-strong` | `#2e2b24` `#423e34` | Bordas 1 px |
| `--c-text` / `-2` / `-3` | `#f4efe4` `#b8b1a3` `#989183` | Texto (≥ 4,5:1 até ao nível 3) |
| `--c-paper` / `--c-ink` | `#f4efe4` `#17150f` | Papel e tinta: as páginas claras da marca |
| `--c-clip` | `#d9dde2` | Aço do clipe e o arame da seleção |
| `--c-amber` | `#ffb04d` | **A cor do Clipy**: ação e "precisa de ti", e nada mais |
| `--c-red` | `#ff6170` | Parado / erro |
| `--c-mint` `--c-sky` `--c-coral` `--c-lime` `--c-rose` | `#7cf0c8` `#7db4ff` `#ff8a5c` `#c6e86b` `#ff8a94` | Identidade dos agentes (quem, nunca como está) |

## O arame (motivo gráfico)

O clipe é um só traço com voltas redondas, e esse traço repete-se em toda a marca:
a seleção na app é uma volta de arame (contorno de `--wire` 1,5 px em `--c-clip`, cantos `--r-loop`),
os separadores podem acabar numa volta, e as ligações no mapa são arame fino.
Botões secundários são voltas vazias; o único botão cheio de cada vista é âmbar.

## Tipografia

- **Bricolage Grotesque 700:** marca e títulos, tracking −3 a −4%.
- **Instrument Sans:** interface e texto, 14–15/1.55.
- **JetBrains Mono:** só código, comandos e dados técnicos.
- **Instrument Serif itálico:** tempero de marketing, uma palavra de cada vez ("stick", "segura"). Nunca na app.

Todas em `fonts/` (subconjunto latino) sob SIL OFL 1.1, com as licenças em `fonts/OFL-*.txt`.

## O que nos separa do Orbit

O Orbit (app de um amigo, com a mesma família de ideias) é cinzento neutro quase preto, Geist,
e "o canvas é a app": tudo acontece no mapa, sem barras laterais nem abas. O Clipy escolhe o contrário de propósito:

- **Começa no teu dia, não no mapa.** "Hoje" é o ecrã inicial; o mapa da equipa é uma vista.
- **Navegação visível:** barra lateral com Hoje · Equipa · Rotinas · Definições, e abas com nome dentro do agente.
- **Quente e de papel:** preto quente, creme, aço e âmbar; páginas claras na marca.
- **Letra própria:** Bricolage + Instrument Sans, nada de Geist.
- **O arame** como assinatura visual.

## Voz

Curta, direta e na primeira pessoa quando quem fala é o agente. Diz o que
aconteceu e o que precisa de ti.

- ✅ “O Max precisa de ti: pode apagar a pasta `dist/`?”
- ❌ “Pedido de permissão pendente: FS_DELETE”
