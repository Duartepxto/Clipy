<div align="center">

<picture>
  <source media="(prefers-color-scheme: light)" srcset="brand/logo/clipy-lockup-ink@2x.png">
  <img src="brand/logo/clipy-lockup@2x.png" alt="Clipy" width="300">
</picture>

**Agentes que ficam contigo.** · *Agents that stick with you.*

A tua equipa de agentes de IA num mapa à tua volta. O Claude Code e o OpenCode que já usas,
a trabalhar no teu computador, com as tuas contas. Falas com eles, vês o trabalho a passar
de um para o outro e aprovas o que importa. No Windows, no Mac, no Android e no iPhone.

[![Release](https://img.shields.io/github/v/release/Duartepxto/Clipy?label=vers%C3%A3o&color=ffb04d&labelColor=1a1712)](../../releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/Duartepxto/Clipy/ci.yml?branch=main&label=CI&labelColor=1a1712)](../../actions/workflows/ci.yml)
[![Licença](https://img.shields.io/badge/licen%C3%A7a-Apache--2.0-f1e7d0?labelColor=1a1712)](LICENSE)

<img src="docs/media/intro.gif" alt="O clipe forma-se em arame, abre os olhos e apresenta-se; depois abre o mapa da equipa" width="780">

<sub>Tudo o que vês aqui é a app real, gravada por um script (<code>scripts/record.mjs</code>) com agentes a trabalhar de verdade.</sub>

**[Transferir](https://duartepxto.github.io/clipy-site/)** · [Trailer](site/public/media/trailer.mp4) · [Site](https://duartepxto.github.io/clipy-site/) · [Novidades](CHANGELOG.md) · [Correr a partir do código](#correr-a-partir-do-código)

</div>

---

## O que é

### Uma equipa à tua volta

Tu ao centro, as equipas à volta, cada uma com um Chief. Cada agente é uma personagem de
partículas na sua cor que olha para o teu rato, e a cara diz o que está a fazer: a trabalhar,
a responder, precisa de ti, terminou, parado. Quando pedes algo, um enxame de partículas leva o
pedido pela linha até ao agente, com uma pílula a dizer o que leva; quem recebe dá uma volta e
acende-se, e a resposta volta pelo mesmo caminho. Por baixo de quem fala aparece a legenda.

<p align="center"><img src="docs/media/map.gif" alt="Três agentes a trabalhar ao mesmo tempo no mapa, com os pedidos a viajar pelas linhas" width="780"></p>

### Cada agente, os seus sistemas

Clica num agente e a câmara voa até ele. À volta gira o revólver: perfil, engine, computador,
apps, aprovações, rotinas, memória e atividade. Roda com a roda do rato ou as setas; o sistema
escolhido abre no sítio do chat, todos com o mesmo desenho, e ao fechar o chat volta.

<p align="center"><img src="docs/media/revolver.gif" alt="O revólver de sistemas a rodar à volta do Max, com cada painel a abrir no sítio do chat" width="780"></p>

### O que fazem, à vista

Ficheiros, editor, comandos, browser e telemóvel estão em ícones no topo do chat. Abrem no
lugar do agente, que fica no canto com a cara do que está a fazer; o chat não sai do sítio.

<p align="center"><img src="docs/media/tools.gif" alt="As ferramentas do Max: ficheiros, comandos e browser a ocupar o lugar do agente" width="780"></p>

### Tu aprovas o que importa

Vês cada passo do trabalho. Antes de mexer em ficheiros ou correr comandos, o agente pede:
permitir, recusar ou permitir sempre (revogável). Cada agente tem o seu nível (pede tudo,
edita sozinho ou autónomo) e, quando precisa de uma decisão, pergunta-te com opções.

<p align="center"><img src="docs/media/chat.gif" alt="O Max pede para criar um ficheiro; aprovado, cria-o e responde" width="780"></p>

### Mostram-te o que fizeram

Um agente que fez algo diz-te. **Ver** põe-no ao lado dele, à escala real: uma página, um PDF,
uma imagem ou o ecrã do computador. Se for mesmo importante, pede-te para olhar.

<p align="center"><img src="docs/media/show.gif" alt="O Max mostra o painel do lançamento ao lado da conversa" width="780"></p>

### Falam uns com os outros

Um agente pede trabalho a outro com `clipy_ask_agent`, e tu vês o pedido e a resposta a
viajar no mapa. Em **canais**, vários agentes trabalham contigo e passam a vez com `@Nome`.
O Clipy, o agente central, propõe equipas novas num cartão que aprovas.

<p align="center"><img src="docs/media/handoff.gif" alt="O Clipy pergunta à Nova e a resposta volta pelo mapa" width="780"></p>

### Tudo à volta de ti

A roda no canto leva-te ao Clipy, e as definições giram à volta dele tal como os sistemas de
cada agente: sobre ti, engines, chaves, telemóvel, aparência, chat e avisos, agentes, uso,
dados e sobre. Cada página abre na coluna; nada abre por cima do mapa.

<p align="center"><img src="docs/media/settings.gif" alt="As definições a rodar à volta do Clipy, cada uma a abrir na coluna" width="780"></p>

### Fala com eles

O ícone do telefone no chat liga uma **chamada de voz**: falas, o agente responde em voz alta
à medida que escreve, com a legenda por baixo dele no mapa. Quando precisa de ti lê o pedido e
tu dizes "sim", "não" ou "sempre". Podes silenciar, cortar-lhe a palavra e ver a conversa sem
desligar. No Android usa o reconhecimento de voz do telemóvel; no computador transcreve com uma
chave OpenAI ou Groq (a Groq é grátis) em **Definições → Chaves**.

### Um Android dentro da app

O ícone do telemóvel no agente abre um **emulador Android** (ou o teu telemóvel por USB): vês o
ecrã, tocas e deslizas com o rato, instalas o Clipy e ligas o aparelho ao computador num clique.
Se não tens emulador, o Clipy cria um Pixel com Android 15 quando lhe pedires.

### Contigo, no bolso

Em **Definições → Telemóvel**, três passos: um QR abre a [página da app Android](https://duartepxto.github.io/clipy-site/android/)
para a instalares, ligas o acesso, e outro QR liga-a a este computador: a app lê-o com a câmara, sem escreveres nada. No iPhone, a mesma app abre no navegador e fica no
ecrã principal. Equipas, canais, conversas e aprovações, sem lojas nem contas: fala diretamente
com o teu computador, em casa ou pelo Tailscale, com uma chave por aparelho que revogas quando
quiseres. Em **Mostrado** vês tudo o que os agentes te quiseram mostrar (ficheiros, imagens, páginas)
e, se deixares, **o ecrã do computador ao vivo**, para acompanhares o que estão a fazer.

<p align="center"><a href="docs/media/showcase-phone.mp4">▶ Vídeo: a app do telemóvel a funcionar, num só take</a></p>

<p align="center"><img src="docs/media/phone.gif" alt="No telemóvel: abrir o Max, aprovar um pedido e ver a resposta" width="300"></p>

### A caixa de escrever

Anexos, pasta e comandos rápidos no **+**, ditado, modo de aprovação, modelo, esforço e um
anel de contexto e uso. Os textos passam a ícones quando falta espaço.

<p align="center"><img src="docs/media/composer.gif" alt="Os menus da caixa de escrever: adicionar, modo e contexto" width="780"></p>

### Cinco céus

Brasa, Noite estrelada, Pôr do sol, Aurora e Oceano, com fundo animado.

<p align="center"><img src="docs/media/themes.gif" alt="O mapa a mudar entre os cinco temas" width="780"></p>

### Conversas como deve ser

Cada agente tem as suas conversas: procura, fixa no topo, muda o nome, apaga, exporta em Markdown
ou copia, tudo no seletor e no menu **…** do chat. Se outra conversa do mesmo agente estiver a
trabalhar, aparece um aviso para lá saltares. Na barra de cima, **N a trabalhar** junta todas as
conversas ativas de todos os agentes, para abrires ou parares cada uma. E **Alterações** mostra,
pedido a pedido, que ficheiros o agente mudou, com o antes e o depois.

### E mais

- **Rotinas:** trabalho agendado (todos os dias, de x em x tempo, ou uma vez) que cada agente faz sozinho.
- **Memória, skills e apps (MCP)** por agente; histórico de alterações com desfazer.
- **Fica na bandeja:** fechar a janela não pára os agentes nem as rotinas.
- **Primeiro arranque e tour** apresentados pelo próprio Clipy.
- **Local primeiro:** os dados ficam em `~/.clipy`; as chaves de API num ficheiro à parte que a app nunca volta a mostrar. Sem conta, sem telemetria.

## Instalar

| | |
|---|---|
| **Windows** | [`Clipy-Setup.exe`](https://github.com/Duartepxto/clipy-site/releases/latest/download/Clipy-Setup.exe) (ou `Clipy-Setup-x.y.z.exe` na [release](../../releases/latest)) |
| **Mac** | [Apple Silicon](https://github.com/Duartepxto/clipy-site/releases/latest/download/Clipy-mac-AppleSilicon.dmg) ou [Intel](https://github.com/Duartepxto/clipy-site/releases/latest/download/Clipy-mac-Intel.dmg) |
| **Android** | [Página da app](https://duartepxto.github.io/clipy-site/android/) com a APK, ou pelo QR em Definições → Telemóvel |
| **iPhone** | Pelo QR "Navegador / iPhone": abre no Safari e adiciona ao ecrã principal |

Precisas de pelo menos uma engine instalada e com sessão iniciada:

```bash
npm i -g opencode-ai                 # depois: opencode auth login (os modelos gratuitos funcionam sem conta)
npm i -g @anthropic-ai/claude-code   # depois: claude  →  /login
```

> Os instaladores ainda não são assinados: no Windows, carrega em *Mais informações → Executar
> mesmo assim*; no Mac, abre com o botão direito → *Abrir*.

## Correr a partir do código

Requisitos: Node 24+ e pnpm.

```bash
git clone https://github.com/Duartepxto/Clipy && cd Clipy
pnpm install
pnpm dev                 # servidor (8877) + app (http://127.0.0.1:5277)
pnpm dev:desktop         # a janela de desktop (Electron)
pnpm dev:phone           # a app do telemóvel (5278; liga o acesso do telemóvel nas Definições)
pnpm dev:site            # o site (http://127.0.0.1:5280)
pnpm test                # testes do servidor
pnpm android             # a app Android (precisa do Android Studio) → phone/public/clipy.apk
pnpm package:win         # instalador Windows  (ou package:mac num Mac)
```

### Gravar os GIFs e o trailer

```bash
pnpm build
node scripts/record.mjs prep          # uma equipa de demonstração, à parte dos teus dados
node scripts/record.mjs               # grava todas as cenas → docs/media/*.gif e site/public/media/*.mp4
node scripts/render-trailer.mjs       # o trailer (1080p60, com banda sonora sintetizada) → site/public/media/trailer.mp4
```

### Ícones e logótipo

```bash
pnpm --filter @clipy/brand build:icons   # app, barra, bandeja, instalador, favicons, PWA, iPhone, Android e logótipo
```

## Estrutura

| Pasta | Conteúdo |
|---|---|
| [`server/`](server/) | Servidor local: drivers do Claude Code e do OpenCode, runtime, MCP próprio, canais, rotinas, telemóvel, API e WebSocket |
| [`app/`](app/) | A app (React + Vite): mapa, revólver, chat, painéis, definições, temas |
| [`phone/`](phone/) | A app do telemóvel (PWA em React). Desenho de referência em [`design/phone/`](design/phone/) |
| [`android/`](android/) | A app Android: uma casca nativa leve que liga ao teu computador |
| [`site/`](site/) | O site e o trailer (Vite) |
| [`desktop/`](desktop/) | App Electron para Windows e Mac |
| [`shared/`](shared/) | Tipos partilhados entre servidor e apps |
| [`brand/`](brand/) | Marca: logótipo, ícones, tokens, fontes, as personagens de partículas e o clipe em arame ([BRAND.md](brand/BRAND.md), [regras de design](brand/DESIGN-RULES.md)) |
| [`scripts/`](scripts/) | Desenvolvimento, empacotamento, gravações e trailer |

**Por dentro:** cada conversa tem a sua sessão de engine (`claude -p` em stream-json, ou
`opencode acp`). Os agentes recebem um servidor MCP do Clipy com `clipy_show`, `clipy_status`,
`clipy_ask_agent`, `clipy_ask_user`, `clipy_list_agents` e, o Clipy central, `clipy_propose`.
O telemóvel fala com o computador por uma porta própria (8878, só ligada se o pedires) que
serve a app, a APK e um subconjunto pequeno da API, sempre com a chave do aparelho
([`server/src/phone.ts`](server/src/phone.ts)).

## Versões

| Versão | Conteúdo |
|---|---|
| v0.1 · marca | Nome, logótipo, tokens, personagens de partículas |
| v0.2 · a app | Mapa, revólver, chat, aprovações, canais, telemóvel (PWA), site e trailer |
| v0.3 · arrumada | Um só desenho para todos os painéis, definições à volta do Clipy, ferramentas no lugar do agente, envios em partículas, app Android, ícones novos, site novo |
| v0.4 · voz e emulador | Chamadas de voz com os agentes, emulador Android na app, app Android que lê o QR, convite para ligar o telemóvel |
| **v0.5 · como no Orbit** | Conversas (procurar, fixar, renomear, apagar, exportar, menu …), Alterações, "a trabalhar" na barra, Mostrado e ecrã ao vivo no telemóvel, site online com página da app Android |
| a seguir | Notificações push, Live Activities, Codex e mais engines, trailer novo |

O detalhe de cada versão está no [CHANGELOG](CHANGELOG.md).

## Licença

Apache-2.0. Fontes (Bricolage Grotesque, Geist, Geist Mono) sob SIL OFL 1.1, em `brand/fonts/`.
A app Android inclui o [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0) para ler o QR.
