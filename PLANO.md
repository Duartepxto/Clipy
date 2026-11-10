# Solar — plano de reconstrução

> Estado: rascunho v1 · 10 nov 2026
> Referência de design: `design/prototype/solar-demo.html` (o Solar Demo).
> Inspiração funcional: [DragonQLF/orbit](https://github.com/DragonQLF/orbit) (Apache-2.0).
> Projeto anterior: [Duartepxto/Solar](https://github.com/Duartepxto/Solar).

## 1. O que é o Solar

Uma equipa de agentes de IA que vivem num mapa à tua volta. Cada agente é um
agente a sério (Claude Code, Codex, OpenCode…) a correr no teu computador, com
instruções, modelo, computador e apps próprios. Falas com eles, vês o que estão
a fazer, aprovas o que importa — no PC e no telemóvel.

## 2. Decisões de base

| Tema | Decisão |
|---|---|
| Stack | Igual ao Orbit: monorepo **pnpm**, **TypeScript**, UI **React + Vite**, servidor **Node 24**, desktop **Electron**, iPhone **SwiftUI** (+ WidgetKit/ActivityKit), Android **Kotlin/Compose**. |
| Backend (runtime) | Partir do runtime OpenMausBot/Orbit (Apache-2.0) — é infraestrutura necessária (drivers de engines, aprovações, browser, computador, rotinas, canais). Copiado **só o necessário**, com atribuição em `NOTICE`/`UPSTREAM.md`. |
| Interface | **Escrita de novo** para o Solar, a seguir o Solar Demo. Não se copia o visual do Orbit (personagens, cores, ecrãs). |
| Dados | `~/.solar`, portas próprias (UI 5299 · runtime 8899), nada importado automaticamente de outras apps. |
| Repositório | **Novo repositório GitHub** (nome a confirmar), histórico limpo com commits pequenos e descritivos. O `Duartepxto/Solar` antigo fica como arquivo. |

## 3. App de desktop (Windows / Mac) — segue o Demo

### 3.1 Mapa (ecrã principal)
- Tu ao centro (Clip), equipas à volta (Research, Engineering, Personal…), cada uma com Chief + membros.
- Agentes em partículas (`Agent.dc.html`) com formas próprias (clip, laptop, braces, lens…) e cara que mostra o estado: a pensar, a usar uma ferramenta, à espera de ti, parado, concluído.
- Linhas entre agentes; partículas viajam quando há passagem de trabalho.
- Etiquetas de estado sob o agente (`testing · 48/118`, `PR #214`, `1 active thread`).
- Topo: `solar — Team map`, **+ New**, **Find anything ⌘K**, notificações, chat, definições.
- Fundo: compositor central (“Ask Max anything…” com escolha do destinatário), Legend, zoom, Fit.

### 3.2 Dentro de cada agente (a parte a melhorar mais)
O Demo já mostra: câmara voa até ao agente, retrato à esquerda (nome, papel, frase, modelo), ferramentas em baixo (Code, Computer, Phone, Notes, Routines) e chat à direita. Melhorias propostas:

1. **Anel de sistemas** — as ferramentas orbitam o agente (não uma barra fixa), cada uma com o seu estado vivo: Code (repo, branch, diff), Computer (miniatura do ecrã), Browser, Phone, Notes/Memória, Routines (próxima execução), Skills, Apps (MCP), Aprovações (nível).
2. **“O agente quer mostrar-te”** (do Orbit) — quando o agente produz algo, aparece um cartão no canvas ao lado dele: página HTML, PDF, imagem, diff, ou **o ecrã ao vivo do computador dele**. *Ver* abre no palco à escala real, com o agente no canto e o chat na coluna; podes **assumir o controlo** do ecrã e responder diretamente.
3. **Linha de trabalho** — timeline real do que fez (preparação, ferramentas, aprovações, esperas, conclusão), sem inventar progresso.
4. **Contexto** — modelo efetivo, instruções, memória, uso de contexto/custo, compactar.
5. **Ficheiros e alterações** — pasta do agente, editor, painel de alterações (ChangesStage).
6. **Terminal** encaixado em baixo quando o agente está a correr comandos.
7. **Personalidade** — cor, forma e cara editáveis; animação idle própria por agente.
8. **Aprovações inline** — pedidos aparecem no chat e por cima do agente no mapa; níveis até Auto.

### 3.3 Chat — inspirado no Claude
O chat do agente (coluna à direita, e ecrã principal no telemóvel) segue o estilo do Claude:
- Respostas do agente **sem balão**, texto corrido a toda a largura, com bom markdown (títulos, listas, tabelas, blocos de código com copiar e destaque de sintaxe).
- Mensagens tuas num **balão discreto** alinhado à direita.
- **Passos de trabalho recolhíveis** entre o texto: “Correu 3 comandos”, “Leu 4 ficheiros”, “Editou App.tsx”. Cada um abre para mostrar detalhes; diffs inline.
- **Raciocínio** reportado pela engine num bloco recolhível (“A pensar…”), nunca inventado.
- **Streaming** suave, com indicador da cara do agente a pensar em vez de um spinner genérico.
- **Compositor** arredondado: anexos, colar imagens, escolha de modelo/esforço, botão Parar enquanto corre, fila de mensagens enquanto trabalha.
- **Ações ao passar o rato**: copiar, repetir, editar e reenviar, ramificar.
- **Artefactos** (ficheiros, páginas, ecrã) abrem no palco ao lado, como os artefactos do Claude.
- Aprovações como cartões inline no fio da conversa, com Aprovar / Recusar / Sempre.

### 3.4 Definições do agente — design novo
O Orbit põe as definições a orbitar o bot. No Solar a ideia é parecida mas diferente: uma **ficha do agente**.
- O agente fica grande à esquerda com **pré-visualização ao vivo**: mudar cor, forma ou cara reflete-se logo nas partículas.
- À direita, a ficha lê-se como frases editáveis: “O **Max** usa **Claude Code** com **Opus**, esforço **alto**, no **teu computador**, e pede aprovação para **apagar ficheiros**.” Cada palavra a negrito é um seletor inline.
- Secções agrupadas por perguntas: **Quem é** (nome, papel, personalidade, instruções), **Com que pensa** (engine, modelo, esforço, conta), **Onde trabalha** (computador, pasta, browser), **O que pode usar** (apps/MCP, skills), **Quando trabalha sozinho** (rotinas), **O que tem de te perguntar** (aprovações), **O que lembra** (memória), **Como fala** (voz).
- Índice compacto que segue o scroll; cada secção mostra um resumo quando está fechada.
- Alterações aplicam-se logo, com “Desfazer” discreto; nada de botão Guardar.
- No telemóvel a mesma ficha vira uma lista vertical das mesmas frases.

### 3.5 Funcionalidades a trazer do Orbit (que o Solar antigo não tinha)
- Agente central que configura a app (cria equipas/agentes num cartão que aprovas; lê logs quando algo falha).
- Equipas com Chief que encaminha pedidos; **canais** (conversa de grupo com regra de resposta).
- Browser do agente (painel ao vivo), computador/VM, servidores de dev detetados.
- Calendário de rotinas no canvas.
- Quick bar global (Alt+O) e modo de voz (Alt+T), chamadas com o agente a “falar” no canvas.
- Onboarding: nome, engines encontradas, permissões, emparelhar telemóvel, primeiro agente, tour curto.
- Múltiplas engines e contas (Claude Code, Codex, OpenCode, Cursor, Qwen, endpoints compatíveis com OpenAI, MCP).
- Atualizações a partir do código-fonte.

## 4. Telemóvel — design próprio (não canvas)

- **Ecrã Hoje**: lista vertical de agentes agrupados por equipa, cada um com cara animada pequena e estado em uma linha; “Precisa de ti” no topo.
- **Agente**: cabeçalho com retrato animado, chips de sistemas em scroll horizontal, chat por baixo.
- **Aprovações**: cartão grande com Aprovar / Recusar, também a partir da notificação.
- **Ecrã de bloqueio (iPhone)**: **Live Activity** + Dynamic Island por agente em execução — cara animada, passo atual, progresso real, botão Aprovar quando precisa de ti. Widgets de ecrã principal e de bloqueio.
- **Android**: notificação contínua (foreground service) com o mesmo conteúdo + ações; widget.
- Emparelhamento por QR com o PC; tudo corre no PC, o telemóvel é cliente.

## 5. Depois da app (planeado já)

### 5.1 Site / landing — **prioridade**
- Uma página, muito animada, fundo escuro do Demo, tipografia Bricolage Grotesque.
- Hero: o mapa de agentes vivo (o mesmo motor de partículas), o cursor acorda os agentes.
- Secções com scroll: *A tua equipa num mapa* → *Dentro de um agente* → *Mostra-te o que fez* (ecrã ao vivo) → *Aprova do bolso* (iPhone com Live Activity animada) → *As tuas engines* → *Local, privado, open-source* → Download (Windows / Mac / iPhone / Android) + GitHub.
- Respeita `prefers-reduced-motion`; rápido (sem frameworks pesados), deploy em GitHub Pages ou Vercel.

### 5.2 Vídeo trailer (60–90 s)
- Feito em código (Remotion ou HyperFrames) para ser reproduzível e atualizável.
- Guião: frio (mapa escuro, um agente acorda) → pedido em linguagem natural → equipa trabalha, partículas passam entre agentes → agente mostra o ecrã → aprovação no telemóvel/lock screen → logo + “Solar”.
- Versões: 16:9 (YouTube/README), 9:16 (redes), GIFs curtos para o README.

### 5.3 GitHub arrumado
- README com GIFs, secções claras, instalação em 3 comandos, badges.
- `docs/` (arquitetura, engines, segurança, telemóvel), `CONTRIBUTING`, templates de issue/PR, CI (lint, testes, build), releases com changelog, licença e `NOTICE` com atribuições (OpenMausBot, Orbit).

## 6. Fases

| # | Fase | Resultado |
|---|---|---|
| 0 | Fundações | Repo novo, monorepo, runtime base a arrancar, CI. |
| 1 | Mapa desktop | Mapa do Demo ligado a agentes reais. |
| 2 | Dentro do agente | Anel de sistemas, chat, timeline, contexto, aprovações. |
| 3 | “Mostrar-te” | Cartões de artefactos, palco, ecrã ao vivo com controlo. |
| 4 | Resto do Orbit | Equipas/Chief, canais, rotinas, quick bar, voz, onboarding. |
| 5 | Telemóvel | iPhone (Live Activity, widgets) e Android. |
| 6 | Site | Landing animada publicada. |
| 7 | Trailer | Vídeo 16:9 + 9:16 + GIFs. |
| 8 | Polimento GitHub | README, docs, release v1. |

O site (fase 6) só depende do design, por isso pode avançar em paralelo assim que a fase 1 der visuais reais.

## 7. Decisões em aberto
- ~~Repositório~~ → decidido: **Clipy** (novo branding). Ordem: branding → app → vídeos, git, site, trailer. Versões/tags ao longo do trabalho.
- O teu amigo está de acordo com o uso do runtime do Orbit (a licença permite, mas é bom avisar).
- ~~Engines v1~~ → decidido: **OpenCode + Claude Code** primeiro; Codex e outras depois.
