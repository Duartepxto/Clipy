<div align="center">

<img src="brand/logo/clipy-lockup@2x.png" alt="Clipy" width="320">

**Agentes que ficam contigo.** · *Agents that stick with you.*

A tua equipa de agentes de IA num mapa à tua volta. O Claude Code e o OpenCode que já usas,
a trabalhar no teu computador, com as tuas contas. Falas com eles, vês o trabalho a passar
de um para o outro e aprovas o que importa. No Windows, no Mac e no telemóvel.

<img src="docs/media/intro.gif" alt="O clipe forma-se em arame, abre os olhos e apresenta-se; depois abre o mapa da equipa" width="760">

<sub>Tudo o que vês aqui é a app real, gravada por um script (<code>scripts/record.mjs</code>) com agentes a trabalhar de verdade.</sub>

[**Transferir**](../../releases/latest) · [Ver o trailer](site/public/media/trailer.mp4) · [Site](site/) · [Correr a partir do código](#correr-a-partir-do-código)

</div>

---

## O que é

### Uma equipa à tua volta

Tu ao centro, as equipas à volta, cada uma com um Chief. Cada agente é uma personagem de
partículas na sua cor, e a cara diz o que está a fazer: a trabalhar, a responder, precisa de
ti, terminou, parado. Quando pedes algo, um risco de luz leva o pedido pela linha até ao
agente, com uma etiqueta a dizer o que leva, e a resposta volta pelo mesmo caminho.

<p align="center"><img src="docs/media/map.gif" alt="Três agentes a trabalhar ao mesmo tempo no mapa, com os pedidos a viajar pelas linhas" width="760"></p>

### Cada agente, os seus sistemas

Clica num agente e a câmara voa até ele. À volta gira o revólver: perfil, engine, computador,
apps, aprovações, rotinas, memória e atividade. Roda com a roda do rato ou as setas; o que fica
à direita abre ao lado, e o revólver encolhe para o canto para o painel ter espaço. Os
sistemas mais usados (ecrã, ficheiros, editor, comandos, browser, telemóvel) estão também em
ícones no topo do chat.

<p align="center"><img src="docs/media/revolver.gif" alt="O revólver de sistemas a rodar à volta do Max, com os painéis a abrir ao lado" width="760"></p>

### Tu aprovas o que importa

Vês cada passo do trabalho. Antes de mexer em ficheiros ou correr comandos, o agente pede:
permitir, recusar ou permitir sempre (revogável). Cada agente tem o seu nível — pede tudo,
edita sozinho ou autónomo — e, quando precisa de uma decisão, pergunta-te com opções.

<p align="center"><img src="docs/media/chat.gif" alt="O Max pede para criar um ficheiro; aprovado, cria-o e responde" width="760"></p>

### Mostram-te o que fizeram

Um agente que fez algo diz-te. **Ver** põe-no ao lado dele, à escala real: uma página, um PDF,
uma imagem ou o ecrã do computador. Se for mesmo importante, pede-te para olhar.

<p align="center"><img src="docs/media/show.gif" alt="O Max mostra o painel do lançamento ao lado da conversa" width="760"></p>

### Falam uns com os outros

Um agente pede trabalho a outro com `clipy_ask_agent`, e tu vês o pedido e a resposta a
viajar no mapa. Em **canais**, vários agentes trabalham contigo e passam a vez com `@Nome`.
O Clipy, o agente central, propõe equipas novas num cartão que aprovas.

<p align="center"><img src="docs/media/handoff.gif" alt="O Clipy pergunta à Nova e a resposta volta pelo mapa" width="760"></p>

### Contigo, no bolso

Emparelha o telemóvel com um QR em **Definições → Telemóvel**. Equipas, canais, conversas e
aprovações numa app de chat feita para o telemóvel, sem lojas nem contas: fala diretamente
com o teu computador, em casa ou pelo Tailscale, com uma chave por aparelho que revogas quando
quiseres.

<p align="center"><img src="docs/media/phone.gif" alt="No telemóvel: abrir o Max, aprovar um pedido e ver a resposta" width="300"></p>

### A caixa de escrever

Anexos, pasta e comandos rápidos no **+**, ditado, modo de aprovação, modelo, esforço e um
anel de contexto e uso, como nas melhores apps de IA. Os textos passam a ícones quando falta
espaço.

<p align="center"><img src="docs/media/composer.gif" alt="Os menus da caixa de escrever: adicionar, modo e contexto" width="760"></p>

### Cinco céus

Brasa, Noite estrelada, Pôr do sol, Aurora e Oceano, com fundo animado.

<p align="center"><img src="docs/media/themes.gif" alt="O mapa a mudar entre os cinco temas" width="760"></p>

### E mais

- **Rotinas:** trabalho agendado (todos os dias, de x em x tempo, ou uma vez) que cada agente faz sozinho.
- **Memória, skills e apps (MCP)** por agente; histórico de alterações com desfazer.
- **Fica na bandeja:** fechar a janela não pára os agentes nem as rotinas.
- **Primeiro arranque e tour** apresentados pelo próprio Clipy.
- **Local primeiro:** os dados ficam em `~/.clipy`; as chaves de API num ficheiro à parte que a app nunca volta a mostrar. Sem conta, sem telemetria.

## Instalar

Descarrega o instalador da [última release](../../releases/latest): `.exe` para Windows, `.dmg`
para Mac. Precisas de pelo menos uma engine instalada e com sessão iniciada:

```bash
npm i -g opencode-ai                 # depois: opencode auth login (os modelos gratuitos funcionam sem conta)
npm i -g @anthropic-ai/claude-code   # depois: claude  →  /login
```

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
pnpm package:win         # instalador Windows  (ou package:mac num Mac)
```

### Gravar os GIFs e o trailer

```bash
pnpm build
node scripts/record.mjs prep          # uma equipa de demonstração, à parte dos teus dados
node scripts/record.mjs               # grava todas as cenas → docs/media/*.gif e site/public/media/*.mp4
node scripts/render-trailer.mjs       # o trailer (1080p60, com banda sonora sintetizada) → site/public/media/trailer.mp4
```

## Estrutura

| Pasta | Conteúdo |
|---|---|
| [`server/`](server/) | Servidor local: drivers do Claude Code e do OpenCode, runtime, MCP próprio, canais, rotinas, telemóvel, API e WebSocket |
| [`app/`](app/) | A app (React + Vite): mapa, revólver, chat, definições, temas |
| [`phone/`](phone/) | A app do telemóvel (PWA em React). Desenho de referência em [`design/phone/`](design/phone/) |
| [`site/`](site/) | O site e o trailer (Vite) |
| [`desktop/`](desktop/) | App Electron para Windows e Mac |
| [`shared/`](shared/) | Tipos partilhados entre servidor e apps |
| [`brand/`](brand/) | Marca: logótipo, ícones, tokens, fontes, as personagens de partículas e o clipe em arame ([BRAND.md](brand/BRAND.md)) |
| [`scripts/`](scripts/) | Desenvolvimento, empacotamento, gravações e trailer |

**Por dentro:** cada conversa tem a sua sessão de engine (`claude -p` em stream-json, ou
`opencode acp`). Os agentes recebem um servidor MCP do Clipy com `clipy_show`, `clipy_status`,
`clipy_ask_agent`, `clipy_ask_user`, `clipy_list_agents` e, o Clipy central, `clipy_propose`.
O telemóvel fala com o computador por uma porta própria (8878, só ligada se o pedires) que
serve a app e um subconjunto pequeno da API, sempre com a chave do aparelho
([`server/src/phone.ts`](server/src/phone.ts)).

## Roadmap

| Versão | Conteúdo |
|---|---|
| v0.1 · marca | Nome, logótipo, tokens, personagens de partículas ✅ |
| **v0.2 · a app** | Mapa, revólver, chat, aprovações, canais, telemóvel (PWA), site e trailer ✅ |
| v0.3 | Apps nativas do telemóvel com Live Activities, notificações push, Codex e mais engines |

## Licença

Apache-2.0. Fontes (Bricolage Grotesque, Geist, Geist Mono) sob SIL OFL 1.1, em `brand/fonts/`.
