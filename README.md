<div align="center">

<img src="brand/logo/clipy-lockup@2x.png" alt="Clipy" width="360">

**Agents that stick with you.**

A tua equipa de agentes de IA num mapa à tua volta. No computador, com as tuas contas.

<img src="docs/media/intro.gif" alt="As partículas juntam-se e formam o Clipy" width="760">

<sub>Tudo o que vês aqui é a app real, gravada por um script (<code>scripts/record-demo.mjs</code>), com agentes a trabalhar de verdade.</sub>

</div>

---

## O que é

O Clipy corre os agentes de IA que já usas (**Claude Code** e **OpenCode**) e põe-nos num mapa vivo à tua volta. Cada agente é uma personagem de partículas cuja cara mostra o que está a fazer. Falas com eles, vês o trabalho a passar de um para o outro, aprovas o que importa.

### Uma equipa que trabalha

Tu ao centro, as equipas à volta, cada uma com um Chief. Quando pedes algo, o pedido viaja pelo mapa com uma etiqueta do que leva, chega ao agente (que pulsa ao recebê-lo) e a resposta volta pelo mesmo caminho.

<p align="center"><img src="docs/media/team.gif" alt="Três agentes a trabalhar ao mesmo tempo no mapa" width="760"></p>

### Dentro de cada agente

Clica num agente e a câmara voa até ele. À volta ficam os sistemas dele, ligados por linhas retas: à esquerda quem é (ficha, engine, memória, skills, voz, uso, conversas), à direita o que faz (computador, browser, apps, aprovações, rotinas, o que te mostrou, atividade). Quando usa um, vês os dados a entrar pela linha.

<p align="center"><img src="docs/media/systems.gif" alt="O anel de sistemas de um agente enquanto trabalha" width="760"></p>

### Agentes que falam uns com os outros

Um agente pede ajuda a outro com `clipy_ask_agent`; o pedido e a resposta viajam no mapa. Em **canais**, vários agentes conversam contigo e entre eles, passando a vez com `@Nome`.

<p align="center"><img src="docs/media/handoff.gif" alt="O Clipy pede à Nova e a resposta volta" width="760"></p>

### E mais

- **Chat ao estilo do Claude:** markdown, código com copiar, passos de trabalho recolhíveis, raciocínio, aprovações no próprio fio da conversa.
- **“Quer mostrar-te”:** o agente põe no palco uma página, um PDF, uma imagem, código ou o ecrã do computador, à escala real.
- **No telemóvel:** abre uma app (PWA, sem lojas) com as equipas, os canais, as mensagens diretas e as aprovações, ao estilo de uma app de chat. Emparelha por QR, funciona na rede de casa ou pelo Tailscale, e cada telemóvel tem a sua chave que revogas no computador. Em **Definições → Telemóvel**.
- **Perguntas:** o agente pergunta-te com opções (`clipy_ask_user`) e espera pela resposta, no computador ou no telemóvel.
- **Rotinas:** trabalho agendado que cada agente faz sozinho.
- **Cinco temas** com fundo animado: Brasa, Noite estrelada, Pôr do sol, Aurora e Oceano.
- **Tour guiado** pelo próprio Clipy na primeira vez.
- **Local primeiro:** os dados ficam em `~/.clipy`; as chaves de API num ficheiro à parte que a app nunca volta a mostrar.

## Instalar

Descarrega o instalador da [última release](../../releases/latest): `.exe` para Windows, `.dmg` para Mac. Precisas de pelo menos uma engine instalada e com sessão iniciada:

```bash
npm i -g @anthropic-ai/claude-code   # depois: claude  →  /login
npm i -g opencode-ai                 # depois: opencode auth login
```

## Correr a partir do código

Requisitos: Node 24+ e pnpm.

```bash
git clone https://github.com/Duartepxto/Clipy && cd Clipy
pnpm install
pnpm dev                 # servidor (8877) + app (http://127.0.0.1:5277)
pnpm dev:desktop         # a janela de desktop (Electron)
pnpm dev:phone           # a app do telemóvel (http://127.0.0.1:5278, precisa do acesso do telemóvel ligado)
pnpm test                # testes do servidor
pnpm package:win         # instalador Windows  (ou package:mac num Mac)
```

## Estrutura

| Pasta | Conteúdo |
|---|---|
| [`server/`](server/) | Servidor local: drivers do Claude Code e do OpenCode, runtime, MCP próprio, canais, rotinas, API e WebSocket |
| [`app/`](app/) | Interface (React + Vite): mapa, agentes, chat, definições, temas |
| [`phone/`](phone/) | App do telemóvel (PWA em React): lista de equipas, canais, DMs, aprovações e conversa. O desenho de referência está em [`design/phone/`](design/phone/) |
| [`desktop/`](desktop/) | App Electron para Windows e Mac |
| [`shared/`](shared/) | Tipos partilhados entre servidor e app |
| [`brand/`](brand/) | Marca: logótipo, ícones, tokens, fontes e o motor de partículas ([BRAND.md](brand/BRAND.md)) |
| [`design/prototype/`](design/prototype/) | Protótipo de referência |
| [`scripts/`](scripts/) | Desenvolvimento, empacotamento e gravação dos GIFs |

Como funciona por dentro: cada conversa tem a sua sessão de engine (`claude -p` em stream-json, ou `opencode acp`). Os agentes recebem um servidor MCP do Clipy com `clipy_show`, `clipy_status`, `clipy_ask_agent`, `clipy_ask_user`, `clipy_list_agents` e, o Clipy central, `clipy_propose`.

O telemóvel fala com o computador por uma porta própria (8878, só ligada se o pedires) que serve a app e um subconjunto pequeno da API, sempre com a chave do aparelho. Detalhes em [`server/src/phone.ts`](server/src/phone.ts); o teste de ponta a ponta é `node scripts/phone-e2e.mjs` com o servidor de desenvolvimento a correr.

## Roadmap

| Versão | Conteúdo |
|---|---|
| v0.1 · marca | Nome, logótipo em partículas, tokens, mascote vivo ✅ |
| **v0.2 · app de desktop** | Mapa, agentes, chat, canais, definições, temas, tour ✅ |
| **v0.3 · telemóvel** | App própria (lista, não canvas), emparelhar por QR, aprovações e perguntas ✅ (PWA). Falta: apps nativas com Live Activities no ecrã de bloqueio |
| v1.0 | Site, trailer, Codex e mais engines |

## Licença

Apache-2.0. Fontes (Bricolage Grotesque, Geist, Geist Mono) sob SIL OFL 1.1, em `brand/fonts/`.
