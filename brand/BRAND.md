# Clipy — marca

> **Agents that stick with you.** · *Agentes sempre à mão.*

Livro de marca interativo: [`brand/index.html`](index.html) (servir a pasta `brand/` e abrir no browser).

## Ideia

Um clipe segura as coisas juntas. O Clipy junta os teus agentes (Claude Code,
OpenCode e outros) num mapa à tua volta. **Clipy** é ao mesmo tempo o nome da
app e o agente central, o que organiza o resto.

Personalidade: **presente**, **calmo**, **teu** e **brincalhão**.

## Logótipo

| Ficheiro | Uso |
|---|---|
| `logo/clipy-lockup.svg` | Principal, sobre fundo escuro |
| `logo/clipy-lockup-ink.svg` | Sobre fundo claro |
| `logo/clipy-mark.svg` / `-ink` | Símbolo isolado (≥ 24 px) |
| `logo/clipy-wordmark.svg` / `-ink` | Só o nome |
| `icons/clipy-icon.svg` + `icons/png/*` + `icons/clipy.ico` | Ícone de app (1024 → 16 px) |
| `icons/favicon.svg` | ≤ 32 px, sem olhos |

O símbolo é um clipe de três curvas em U, traço contínuo e pontas redondas, com
dois olhos dentro da curva interior. A wordmark usa Bricolage Grotesque 720, em
minúsculas, com tracking −2%.

**Não fazer:** rodar o clipe, pôr-lhe contorno ou sombra dura, mudar a cor dos
olhos para outra que não a do fundo ou `--c-eye`, ou esticar o símbolo.

Para gerar tudo outra vez:

```bash
pip install fonttools brotli
pnpm --filter @clipy/brand build
```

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
