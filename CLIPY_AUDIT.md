# Auditoria técnica e funcional do Clipy

**Data:** 3 de dezembro de 2026 · **Versão declarada:** 0.7.16 · **Commit analisado:** `668e6401dc91f9db34f7a416745a88b6d9525850`.

**Repositório:** `C:\Users\duart\Desktop\Clipy`. A pasta inicialmente aberta no chat continha referências antigas e outros projetos; não foi tratada como o código do Clipy. O repositório correto foi localizado no Ambiente de Trabalho, conforme a indicação do proprietário.

**Conclusão principal:** o Clipy tem uma implementação substancial de um assistente pessoal com equipas de agentes. Há valor suficiente para evoluir o produto de forma incremental. A prioridade deve ser consolidar segurança, integridade dos dados e contratos entre componentes, antes de aumentar a autonomia ou alargar a distribuição. Uma reconstrução total não está justificada pelas evidências recolhidas.

## 1. Âmbito, método e limites da auditoria

### 1.1 O que foi efetivamente verificado

- Leitura de código do servidor, três adaptadores de motores, desktop Electron, sincronização, interfaces React, aplicação Android, tipos partilhados, scripts e CI. Os README e planos foram usados como contexto, não como prova de funcionamento.
- Seguimento dos fluxos de mensagem, delegação, permissões, publicação de artefactos, ficheiros, memória e acessos remotos, incluindo diferenças entre endpoints equivalentes.
- Inventário mecânico de **154 ficheiros e 24 145 linhas** nas pastas de código selecionadas: `server/src`, `server/test`, `app/src`, `phone/src`, `shared`, `desktop`, `scripts`, `site/src` e `android/app/src`, considerando TS/TSX/JS de módulos/CSS/Java e excluindo `node_modules`, `dist` e `build`. Não é a dimensão total do repositório: por exemplo, o motor de marca em `brand/` foi analisado à parte.
- Verificação de tipos dos quatro projetos TypeScript, sem emissão nem incremental: **servidor, app, phone e site passaram** com o compilador já instalado. Ambiente observado: Node `v24.13.0`.
- Execução de **8 testes existentes**, selecionados após inspeção por não escreverem em disco nem iniciarem motores: `conversationItems.test.ts`, `codex-data.test.ts` e `call.test.ts`. **8 passaram, 0 falharam**. O teste de voz utiliza substitutos de `speechSynthesis`; não verifica microfone, reconhecimento real ou qualidade sonora.
- Detector estático Impeccable sobre `app/src` e `phone/src`: 15 avisos, analisados em contexto na secção 9. O código de saída 1 corresponde aos avisos encontrados.
- Comparação limitada com o clone local do Orbit em `C:\Users\duart\Desktop\orbit-ref`, commit `b06dbc75`, nomeadamente regras de produto e contexto incremental. Consulta de documentação oficial externa para fundamentar decisões técnicas e referências de UX.

### 1.2 O que não foi executado

Não se arrancou o Clipy, não se enviaram mensagens a agentes, não se acedeu a contas, não se leu o conteúdo dos dados pessoais em `~/.clipy`, não se instalaram dependências, não se criaram builds e não se publicaram serviços. A única escrita autorizada e realizada no projeto é este relatório.

Os restantes testes criam ficheiros temporários, servidores ou processos; ficaram por executar para respeitar a restrição de escrita. Por exemplo, `server/test/phone.test.ts:37`, `server/test/threads.test.ts:8` e `server/test/sync-workspace.test.mjs:14` criam fixtures. A existência desses testes não é apresentada como uma execução bem-sucedida nesta auditoria.

Não houve validação visual numa sessão real, leitor de ecrã, dispositivo Android, segundo PC ou rede móvel. Não se mediram CPU, RAM, arranque, FPS, tráfego, latência ou custo monetário. Também não se auditou o conteúdo integral das dependências instaladas nem se fez uma consulta de vulnerabilidades de toda a árvore de dependências. Não há fundamento para declarar ausência de vulnerabilidades.

### 1.3 Como interpretar os estados e a severidade

| Marcação | Significado |
|---|---|
| Implementada | Existe um percurso de código identificável entre UI/API e operação; não significa validada em utilização real. |
| Parcial | Existe implementação, mas faltam garantias, cobertura de casos ou paridade entre componentes. |
| Condicional/desativável | Depende de configuração, chave, executável, permissões do SO ou opção do utilizador. |
| Não encontrada | Não foi identificada implementação própria no âmbito inspecionado; não equivale a provar inexistência em serviços externos. |
| Confirmado no código | A conclusão decorre diretamente da implementação, sem exigir executar dados reais. |
| Risco a testar | Há um mecanismo plausível; exploração, frequência ou impacto real não foram demonstrados. |
| P1 | Risco importante para dados, controlo de execução ou distribuição; tratar antes de uma distribuição ampla. |
| P2 | Fiabilidade, manutenção, eficiência ou UX com impacto relevante; consolidar nas próximas fases. |
| P3 | Aperfeiçoamento de menor impacto. |

Não se atribui P0 a uma exploração não reproduzida. As prioridades são de engenharia, não uma classificação CVSS.

## 2. Produto e utilizadores

O Clipy é uma aplicação pessoal que apresenta uma equipa de agentes de IA num mapa, com um agente central que coordena trabalho. Os agentes têm identidade, instruções, modelo, motor, pasta e memória. O utilizador pode conversar, delegar, acompanhar ferramentas, aprovar ações e visualizar resultados. O propósito está materializado em `server/src/runtime.ts:138`, `server/src/seed.ts:50`, `app/src/App.tsx:30` e `app/src/map/MapView.tsx:18`.

O público mais compatível com a implementação atual é um utilizador individual com algum conhecimento técnico, contas de IA e projetos locais. Programadores, estudantes e utilizadores avançados podem beneficiar de agentes especializados. A existência de equipas não constitui um sistema de organizações com vários utilizadores: há um `profile`, um estado global e dispositivos emparelhados, sem RBAC por pessoa (`server/src/store.ts:10`, `shared/types.ts:256`).

Casos de uso encontrados:

1. Pedir trabalho ao agente central ou diretamente a um especialista.
2. Separar investigação, engenharia e assistência pessoal por equipas, pastas e memória.
3. Delegar tarefas entre agentes e receber o resultado na conversa original.
4. Rever comandos, ficheiros alterados, pedidos pendentes e artefactos.
5. Executar rotinas enquanto o processo Clipy está aberto, incluindo na bandeja do sistema.
6. Acompanhar e aprovar pelo telemóvel ou ligar outro desktop ao PC anfitrião.
7. Transportar conversas e cópias de projetos entre computadores através de uma pasta sincronizada cifrada.
8. Ditar mensagens e conversar por voz, com dependências do navegador e/ou de um fornecedor de transcrição.

**Não confundir quatro componentes:** a app desktop é a interface e anfitriã do servidor; a app móvel é um cliente do PC; o desktop ligado é outro cliente do mesmo anfitrião; o workspace sincronizado é uma réplica local de dados/projetos. Estes dois últimos modos têm comportamentos e riscos diferentes.

## 3. Stack tecnológica: função, adequação e alternativas

As versões abaixo são as **faixas declaradas nos manifests**, não uma afirmação de que sejam as versões mais recentes ou todos os binários instalados. Fontes: `package.json:1`, manifests de `app`, `phone`, `site`, `desktop`, `pnpm-workspace.yaml:1`, `android/app/build.gradle.kts:1`.

| Tecnologia | O que é, onde está e função | Avaliação no Clipy | Alternativa a investigar |
|---|---|---|---|
| TypeScript 5.9 | JS com tipos; servidor, React, site e contratos em `shared/` | `strict` e `noEmit` são bons; dados externos continuam largamente sem validação de estrutura. | Manter TS; adicionar schemas runtime em vez de trocar de linguagem. |
| JavaScript ESM/CJS | Módulos de execução do Electron, sync, scripts e motor gráfico da marca | Adequado; parte crítica de sync/Electron fica fora da verificação TS habitual. | Tipar gradualmente JS com JSDoc/checkJs ou migrar apenas módulos críticos. |
| Java 17 + Gradle Kotlin DSL | Shell nativo Android e build | Escolha válida para uma WebView pequena; grande responsabilidade concentrada numa Activity. | Kotlin/AndroidX para manutenção; só avaliar app nativa completa se o cliente web limitar o produto. |
| Node.js >=24 | Runtime local; HTTP, ficheiros, processos, crypto e tarefas | Reduz dependências; I/O síncrono e ciclos de vida globais exigem revisão. | Manter; workers/processos separados para trabalho pesado, se profiling justificar. |
| React 19.2 + React DOM | UI desktop e móvel | Componentes e estado selecionado estão bem usados; ficheiros grandes e protocolos duplicados. | Manter React; não há evidência que justifique substituir por outro framework. |
| Vite 7.2 + plugin React | Servidor de desenvolvimento e bundles web | Apropriado; app importa praticamente todos os painéis de forma imediata. | Code splitting por painéis e medição de bundles, antes de outra ferramenta. |
| HTTP nativo Node | API de estilo REST em `api.ts` e endpoints móveis | Simples e explícito; validação, limites e erros são manuais e variam entre rotas. | Router pequeno e schemas partilhados; não é necessário um backend empresarial. |
| `ws` 8.18 | Eventos em tempo real, browser e relay | Há snapshots e reconexão; backpressure é mais cuidado no remoto do que no WS local. | Manter WS e formalizar sequência/replay; SSE apenas para canais unidirecionais futuros. |
| JSON + JSONL | Estado local e registos por conversa em `store.ts` | Legível e útil para protótipo; sem transações entre ficheiros, índices ou migrações explícitas. | SQLite com índices/FTS e exportação JSON/Markdown. Não introduzir um servidor SQL só por hábito. |
| Markdown | Memória, notas de equipa, relatórios e mensagens | Excelente portabilidade; a edição direta pode contornar as regras da ferramenta de memória. | Manter Markdown como conteúdo; indexar/metadados numa camada própria. |
| Electron 43.5 | Janela, preload, IPC, bandeja, atalhos, captura e armazenamento protegido | `sandbox`, isolamento e Node desligado no renderer são positivos; permissões de sessão e validação IPC inconsistentes. | Manter durante a consolidação. Tauri só merece ensaio se tamanho/RAM forem um problema medido. |
| `safeStorage` do Electron | Proteção local de credenciais de ligação/sync pelo SO | Utilizado nesses modos, com recusa do backend Linux `basic_text`; chaves de API têm tratamento diferente. | Aplicar uma política única de cofre local e referências a segredos. |
| Claude Code CLI | Motor por `stream-json` e protocolo de controlo stdio | Streaming, sessão, ferramentas e uso implementados; Auto remove os controlos de permissão da CLI. | Manter adaptador; testar contrato por versão e rever política de execução. |
| Codex CLI App Server | JSON-RPC por stdio para sessões, turnos, modelos, limites e aprovações | Adaptador mais explícito para sandbox e contagem incremental; depende de protocolo externo e tem RPC sem timeout geral. | Manter interface `EngineSession`; testes de compatibilidade e negociação de capacidades. |
| OpenCode ACP | Agent Client Protocol via stdio | Suporta sessões, ferramentas e pedidos de autorização; opções recusadas podem ser ignoradas e `web=false` não é aplicado de forma equivalente. | Manter suporte como capacidade distinta até haver paridade verificada. |
| MCP HTTP/stdio | Ferramentas internas e conectores de cada agente/partilhados | Tokens por conversa e ferramentas centrais restritas são bons; schemas anunciados não são um validador automático. | Validar argumentos e separar permissões de leitura, escrita e administração. |
| agent-browser 0.43.0 no instalador | Navegador por agente, automação MCP e streaming | Perfil/sessão próprios, controlo humano e limites de ações; não é um isolamento de filesystem do agente. | Testar restrições e compatibilidade; Playwright direto só se compensar assumir a implementação. |
| OpenAI/Groq áudio | APIs HTTPS de transcrição em `voice.ts` | Chave necessária; limite de áudio; falta timeout explícito de fetch e UX clara sobre envio externo. | Transcrição local ou fornecedores selecionáveis como investigação, não promessa imediata. |
| Web Speech, WebAudio, MediaRecorder | Ditado, síntese e captura no browser; controlador partilhado | Reutilização boa; suporte e privacidade variam por plataforma e modo. | Matriz de compatibilidade e seleção explícita do modo de voz. |
| `react-markdown`, remark-gfm, rehype-highlight, highlight.js | Markdown, tabelas e realce no chat desktop | Sem plugin de HTML arbitrário observado; visualizadores de artefactos são uma superfície distinta. | Manter e limitar custo de renderização em mensagens extensas. |
| QRCode e jsQR | Gerar códigos no PC e ler QR no Android | Apropriados; QR transporta informação sensível de emparelhamento e deve expirar. | Manter, testar códigos malformados e passagens entre aplicações. |
| Cloudflare Access/Tunnel, LAN, Tailscale | Rotas de acesso remoto; Access valida JWT, LAN serve HTTP | Separação de portas e validação JWT são boas; disponibilidade/configuração real desconhecidas. Tailscale é endereço de rede, não SDK embutido. | Definir um percurso remoto suportado e um diagnóstico compreensível. |
| AES-256-GCM, HMAC-SHA256, gzip | Objetos/manifests cifrados e integridade de sync | Primitivas adequadas e AAD por objeto; não constituem prova de auditoria criptográfica completa. | Revisão independente do protocolo, retenção e gestão/rotação de chaves. |
| Git | Checkpoints em repositório separado e controlo de versões do projeto | Boa base para ficheiros; rollback é por pasta e não uma transação por turno. | Worktrees/isolamento por tarefa quando há escrita concorrente. |
| esbuild, pnpm 12.15, electron-builder/NSIS/DMG | Workspace, servidor empacotado e distribuição | Estrutura simples; versões/artefactos Android e assinatura ainda precisam de consolidação. | Manter pipeline e acrescentar reprodutibilidade, assinatura e smoke tests. |
| GitHub Actions e API Releases | CI, publicação e atualizador | Há checks e checksum do instalador; release não faz todos os gates de CI e publica APK pré-compilada. | Pipeline único que liga commit, testes, artefactos e proveniência. |
| Canvas 2D, CSS tokens e fontes locais | Identidade, personagens, mapa e animações | Expressão própria e partilha de tokens; loops de animação e cores locais precisam de revisão. | Melhorar o motor existente; WebGL apenas se uma medição o justificar. |
| FFmpeg e scripts de apresentação | Gravações, trailer, áudio e materiais do site | Ferramentas de comunicação, não núcleo da aplicação nem prova de UX em produção. | Separar claramente fixtures promocionais dos testes de produto. |

SQLite é uma hipótese coerente com uma aplicação local, não uma migração obrigatória sem ensaio. A documentação oficial distingue este caso de um serviço SQL centralizado: [utilizações apropriadas de SQLite](https://www.sqlite.org/whentouse.html).

Não foram encontrados drivers próprios de PostgreSQL, Redis, autenticação multiutilizador, embeddings ou base vetorial no Clipy analisado. Nomes de fornecedores nas chaves não equivalem a adaptadores próprios desses fornecedores: OpenRouter/Gemini podem ser usados através dos motores/conectores, sem um driver Clipy separado.

## 4. Arquitetura e fluxos

### 4.1 Estrutura e responsabilidades

```text
Clipy/
  app/src/       React desktop: mapa, chat, painéis, definições e visualizadores
  server/src/    API, runtime, motores, MCP, memória, rotinas, browser e remoto
    engines/    Claude Code, Codex e OpenCode -> EngineEvent/EngineSession
  server/test/   Testes Node, incluindo fixtures HTTP/WS/processos/ficheiros
  shared/        Tipos, itens de conversa, controlador de chamada, releases
  desktop/       Electron, preload, ligação a outro PC e cofre de sync
  phone/         React para telemóvel/PWA; servido pelo PC
  android/       WebViews, QR, permissões e fallback local
  brand/         Tokens, fontes, personagem e outros recursos visuais
  site/          Site, instalação Android, ligação e trailer
  scripts/       Desenvolvimento, build, distribuição e demonstrações
  docs/          Análises anteriores e instruções operacionais
```

`app` e `phone` não têm backends independentes. O servidor Node corre dentro do processo principal Electron no produto desktop (`desktop/main.mjs:41`); em desenvolvimento pode correr diretamente (`server/src/index.ts:136`). Portanto, bloqueios de I/O no servidor também ocupam o event loop principal do Electron.

```mermaid
flowchart LR
  U[Utilizador] --> UI[React: mapa, chat e painéis]
  UI -->|HTTP + X-Clipy| API[API local 127.0.0.1:8877]
  API --> RT[Runtime: sessões, fila e aprovações]
  RT --> ENG[Adaptadores Claude / Codex / OpenCode]
  ENG -->|stdio| CLI[Processos CLI e serviços de IA]
  CLI -->|token por conversa| MCP[MCP Clipy]
  MCP --> RT
  RT --> BUS[Bus de eventos]
  BUS -->|WebSocket| UI
  RT --> DATA[JSON / JSONL e memória Markdown]
  RT --> CP[Checkpoints Git separados]
  UI --> PRE[Preload com métodos explícitos]
  PRE --> EL[Electron: SO, captura, ficheiros, sync]
  EL --> API
```

### 4.2 Fluxo de uma conversa e de uma delegação

`sendMessage` chama `/api/send`; `send` cria/encontra a conversa; `ensureRun` prepara token, contexto e motor; `startTurn` tenta um checkpoint; os eventos do motor atualizam transcrição e estado vivo. Os eventos `turn_end` disparam retry, memória e hooks de pedidos (`app/src/store.ts:346`, `server/src/runtime.ts:219`, `server/src/runtime.ts:455`, `server/src/runtime.ts:616`).

```mermaid
sequenceDiagram
  participant U as Utilizador / UI
  participant R as Runtime
  participant A as Motor do agente A
  participant Q as Requests
  participant B as Motor do agente B
  U->>R: enviar pedido
  R->>A: contexto + mensagem
  A->>Q: clipy_ask_agent(B, tarefa)
  Q->>Q: guardar pedido, origem e limites
  Q->>R: criar conversa delegada
  R->>B: brief autónomo
  A-->>R: terminar turno
  B-->>R: ferramentas e resposta
  R->>Q: onIdle + evidência observada
  Q->>R: resposta na conversa original
  R->>A: novo turno com resultado
  A-->>U: resposta final
```

O chief no desenho não é necessariamente um salto real de execução. `routeTo` pode desenhar utilizador/central → chief → agente, enquanto `/api/send` envia diretamente ao agente escolhido (`app/src/store.ts:158`, `server/src/api.ts:382`). A animação comunica uma organização, mas não prova uma decisão do chief.

### 4.3 Estado, sessões, utilizadores e permissões

- Servidor: singleton `db` carregado ao importar `store.ts`; arrays para entidades e Maps para sessões/estado vivo. `save()` reescreve estado após 150 ms; itens finais são acrescentados ao JSONL (`store.ts:45`, `store.ts:66`, `store.ts:122`).
- Cliente: espelho via snapshot e eventos mais `UiState`; `useSyncExternalStore` e comparação rasa evitam parte dos renders desnecessários (`app/src/store.ts:82`). O cliente móvel repete boa parte do protocolo.
- Sessões: `Thread.engineSessionId` guarda o identificador do motor; drivers tentam retomar. Processos parados são encerrados após 15 minutos. A sessão de outro PC não é transferida: sync limpa o ID e reconstrói contexto textual limitado (`runtime.ts:202`, `runtime.ts:442`, `desktop/sync-vault.mjs:162`).
- Utilizadores: perfil pessoal único; dispositivos não são contas com funções. Os agentes/equipas não são tenants com isolamento de autorização.
- Permissões: níveis `ask`, `edits`, `auto`, lista `alwaysAllow`, aprovação própria do Clipy e ferramentas centrais. A implementação é diferente por motor; `cwd` é contexto de trabalho, não um contentor de segurança.

### 4.4 Armazenamento e recuperação

Estado em `~/.clipy/state.json`, chaves em ficheiro separado, conversas em `threads/*.jsonl`, atividade em `activity.jsonl`, checkpoints em `checkpoints/<agente>.git`, browser/perfis em pastas próprias. Projetos e memória por defeito em `~/Clipy` e subpastas. São defaults de código; não foram abertas as pastas pessoais para verificar conteúdo (`store.ts:8`, `seed.ts:11`, `browser.ts:36`).

Há escrita por ficheiro temporário + rename, cópia de estado JSON corrompido, tolerância a linhas JSONL inválidas e recuperação de pedidos após restart. Faltam schema/versionamento de estado explícitos e atomicidade entre estado, transcrições, pedidos e registo de atividade. Por exemplo, uma resposta pode ser marcada como `reported` antes da sua entrega estar duravelmente concluída (`requests.ts:127`). É uma janela de falha, não perda de dados reproduzida.

### 4.5 Os dois modos entre computadores e o móvel

```mermaid
flowchart TB
  HOST[PC anfitrião: runtime e dados]
  HOST --> ADMIN[8877: administração só loopback]
  HOST --> PHONE[8878: LAN, API móvel e desktop emparelhado]
  HOST --> ACCESS[8879 por defeito: loopback + Access JWT]
  MOB[Android / cliente móvel] -->|HTTP LAN ou rede privada| PHONE
  CF[Cloudflare Tunnel + Access] --> ACCESS
  MOB -->|HTTPS| CF
  OTHER[Outro Clipy Desktop] -->|relay HTTP/WS autenticado| PHONE
  OTHER -->|HTTPS quando configurado| CF
  LOCAL[Workspace local de cada PC] --> VAULT[Cofre .clipy: versões e objetos cifrados]
  VAULT --> CLOUD[Pasta transportada por OneDrive ou equivalente]
  CLOUD --> REPLICA[Réplica noutro PC; execução local]
```

**Ligado:** depende do anfitrião aberto e disponível; usa tokens próprios, allowlist de API e relay que oculta credenciais do renderer (`desktop/workspace.mjs:45`, `server/src/desktop-access.ts:18`, `workspace-relay.ts:17`).

**Sincronizado:** chave aleatória de 32 bytes, AES-GCM, objetos por chunks de 4 MiB e revisões com pais; não tem merge colaborativo por entidade. São excluídos dispositivos, IDs das sessões, MCP e certas configurações locais. `restoreRevision` prepara staging, conserva cópia anterior e troca a réplica por rename (`sync-vault.mjs:14`, `:92`, `:162`, `:353`). A pasta transporta versões; o fornecedor cloud não é um backend Clipy.

## 5. Inventário funcional

Todos os estados desta tabela descrevem implementação no código, salvo a indicação explícita de teste executado na secção 1.

| Funcionalidade e o que faz | Local / mecanismo e dependências | Estado e limitações |
|---|---|---|
| Onboarding e equipa inicial | `api.ts:75`, `seed.ts:50`, `app/src/overlays/Onboarding.tsx`; deteta motores e cria central/equipas | Implementada; autenticação depende das CLIs. Deteção pode alongar o primeiro arranque. |
| Agentes personalizados | `seed.ts:28`, `actions.ts:28`, `NewAgent.tsx:27`; identidade, modelo, pasta, instruções | Implementada com defeitos de validação e campos de criação ignorados; ver F06. |
| Equipas e chief | `actions.ts:94`, `memory.ts:78`, `map/layout.ts`; agrupa agentes e notas | Implementada como organização pessoal; sem isolamento de utilizadores. Nomes sanitizados podem partilhar pastas. |
| Mapa e foco | `MapView.tsx:18`, `Revolver.tsx`, `FlowsCanvas.tsx`; posição, pan/zoom, estado e navegação | Implementada; movimentos não equivalem a decisões reais do runtime. Acessibilidade incompleta. |
| Conversas e histórico | `runtime.ts:194`, `store.ts:105`, `chat/Threads.tsx`; JSONL e sessão por conversa | Implementada; sem paginação, cache cresce; continuidade depende do motor. |
| Streaming e pensamento | `runtime.ts:253`, adaptadores e `chat/Items.tsx` | Implementada; texto parcial não é gravado a cada delta, podendo perder o trecho em curso num crash. |
| Fila, parar e enviar já | `runtime.ts:538`, `:666`, `:694`; slots globais, pausa e interrupção | Implementada; recuperação parcial após restart. Parar depende de cooperação/protocolo do processo. |
| Pedidos entre agentes | `requests.ts:44`, `mcp.ts:102`; brief, origem, profundidade até 4 e controlo de repetição | Implementada; entrega não transacional e resposta livre. Evidência observada não é verificação do resultado. |
| Pedidos em espera síncrona | `requests.ts:93`, `runtime.ts:657` | Implementada; timeout pode devolver texto de espera. Canais tratam saída como texto normal. |
| Canais e menções | `channels.ts:13`, `:50`; sessões por membro, 14 mensagens recentes, até 4 saltos | Parcial; mapa canal/agente só em memória, sem recuperação equivalente aos pedidos duráveis. Nomes entram numa regex sem escape. |
| Trabalho ativo e inbox | `overlays/ActiveWork.tsx:9`, `Overlays.tsx:89`, `/api/pending` | Implementada; o documento antigo diz que falta painel, mas esta versão já o tem. Não é um gestor de projetos completo. |
| Propostas de equipas/agentes | `mcp.ts:175`, `api.ts:530` | Implementada; aprovação em cartão. Erros a meio não têm rollback transacional. |
| Gestão da aplicação pelo central | `manage.ts:48`, `actions.ts`; cria/edita equipas, agentes, rotinas e definições | Implementada; `centralOnly` no servidor. Revisão de autorização incompleta em alterações de rotinas, F08. |
| Claude Code | `engines/claude.ts:38`; stream-json, resume UUID, permissões stdio, uso por modelo | Implementada e condicional à CLI/conta; integração real não executada. Auto ignora permissões da CLI. |
| Codex | `engines/codex.ts:135`; App Server, catálogo, esforço, turnos, sandbox e deltas | Implementada; 3 testes de lógica de dados passaram, não um turno real nem paridade total de diffs. |
| OpenCode | `engines/opencode.ts:23`; ACP, new/load, modelos e autorizações | Parcial na paridade: bloqueio web e feedback sobre opções recusadas; desconhecida compatibilidade da CLI instalada. |
| MCP interno | `mcp.ts:250`; JSON-RPC, tokens por conversa, tools/list e tools/call | Implementado; argumentos validados manualmente e sem suporte geral a todas as capacidades MCP. |
| MCP de terceiros partilhado/por agente | `actions.ts:64`, `runtime.ts:240`; stdio/HTTP, extensão por nome | Implementado; confiança no código do conector, risco de segredos nos objetos persistidos e snapshots. Não é uma loja de integrações verificadas. |
| Skills | `api.ts:303`, painéis do agente; enumera SKILL.md de diretórios dos motores | Implementada a descoberta; a execução/disponibilidade efetiva depende do motor e respetiva configuração. |
| Autorizações e perguntas | `runtime.ts:741`, `:765`, `babyseat.ts:131`, cartões de chat/Working | Implementadas; Auto não é um bloqueio obrigatório. Timeout de pergunta pode sugerir continuar sem resposta, F11. |
| Aprovar sempre | `runtime.ts:796` | Implementada; no Claude/OpenCode a persistência por nome de ferramenta pode ser muito ampla. Codex usa chave mais específica. |
| Memória individual e de equipa | `memory.ts:37`, `:96`, `memory-notes.ts:101`; factos, notas, datas e arquivo | Implementada; limites de prompt, não sandbox de escrita. Há edição direta via API e ferramentas externas. |
| Recall e pesquisa histórica | `recall.ts:61`, `api.ts:404`, `memory.ts:330`; pesquisa lexical e trechos limitados | Implementadas; varrimento de ficheiros/itens, sem índice FTS ou pesquisa semântica própria. |
| Resumos e captura de factos | `memory.ts:184`, `:265`, `:300`; subprocessos Claude/Haiku | Condicional e parcial: mesmo agentes Codex/OpenCode dependem de Claude; custo e divulgação adicionais, F12. |
| Rotinas uma vez/intervalo/diárias | `routines.ts:9`, `:30`, `actions.ts:112`; tick de 20 segundos | Implementadas; PC/processo têm de estar ativos; sem timezone por rotina, política de falhas/misfires ou execução exatamente uma vez. |
| Uso e limites | `usage.ts:30`, `plan.ts:10`, `pricing.ts:21`, `codexPlan()` | Parcial; mistura métricas reportadas e estimativas; limite semanal configurado não é quota oficial nem teto financeiro imposto. |
| Ficheiros e editor | `files.ts:20`, `api.ts:213`, `agent/Tools.tsx:56` | Implementados com contenção de caminhos e bloqueio de alguns nomes; raw contorna parte desse bloqueio, F03. Editor não controla versões concorrentes. |
| Anexos | `api.ts:382`, `engines/*`, `bridge.ts:67` | Implementados no desktop como caminhos locais e imagens; remoto não permite enviar caminhos do cliente. Não há upload móvel geral encontrado. |
| Comandos | `agent/Tools.tsx:48`, `SystemPanels.tsx` | Histórico de comandos executados pelo motor; não equivale a um terminal interativo completo próprio do Clipy. |
| Browser do agente e passagem ao humano | `browser.ts:145`, `:195`, `BrowserView.tsx:25`; agent-browser MCP/stream | Implementado e condicional; holder bloqueia ações MCP durante controlo humano, perfil por agente. Precisa de teste real de login, concorrência e retoma. |
| Visualização de artefactos | `mcp.ts:30`, `stage/Stage.tsx:42`, `phone/src/Shown.tsx:29` | Implementada para ficheiros/URL/ecrã; sandbox/CSP diferem por canal e previews remotos podem perder scripts/recursos. |
| Ecrã local e ecrã no telefone | `Stage.tsx:71`, `screen.ts:36`, `phone.ts:197` | Implementados com ativação; o remoto recebe JPEGs do anfitrião. No desktop ligado o ScreenView local capta o PC cliente, não necessariamente o anfitrião. |
| Android/emulador no PC | `android.ts:104`, `:183`, `:237`, `agent/Emulator.tsx`; adb e SDK | Implementado condicionalmente; cria/instala emulador só quando pedido. Não executado nesta auditoria. |
| Cliente móvel/PWA | `phone/src/App.tsx`, `store.ts:135`, `Pair.tsx`; chat, aprovações, equipas, Shown, voz | Implementado; depende do PC. Sem funcionamento de agentes offline. Reconexão e limpeza de estado têm lacunas, F15/F16. |
| Shell Android | `MainActivity.java:49`, `:228`, assets setup/offline | Implementado; ponte restrita à WebView local, rede sem ponte. Release assinada como debug. |
| Emparelhamento e revogação | `devices.ts:29`, `:58`, `:75`, `phone.ts:151` | Implementados; código de 8 caracteres/5 min/uso único, token guardado por hash, rate limit e fecho de WS revogado. HTTP LAN sem TLS. |
| Túnel Cloudflare e identidade Access | `phone-tunnel.ts:8`, `:32`, `:72` | Condicional; JWT RS256, issuer/audience/tempo e associação ao dispositivo. Não verificado num serviço publicado. |
| Desktop ligado ao anfitrião | `desktop/workspace.mjs`, `desktop-access.ts`, `workspace-relay.ts` | Implementado; allowlist e credenciais protegidas. Sem RBAC granular nem execução local independente. |
| Workspace sincronizado cifrado | `desktop/sync-vault.mjs`, `sync-workspace.mjs`, `WorkspaceSync.tsx` | Implementado com limites: versões completas, conflitos sem merge, dependência do transporte de pasta e ensaios reais ainda por fazer. |
| Checkpoints Undo/Redo | `checkpoints.ts:52`, `:81`, `api.ts:420`, `Items.tsx` | Parcial em segurança de concorrência e alcance; exclui binários/dados, só pasta do agente e Git disponível. |
| Painel Changes | `agent/Changes.tsx:17` | Parcial: reconstrói antes/depois de inputs de ferramentas; não um diff universal do filesystem. Codex fornece formato diferente. |
| Notificações e sons | `app/src/store.ts:247`; Notification/WebAudio, bandeja Electron | Implementadas enquanto o cliente/processo funciona; não foi encontrado push FCM/Web Push para app móvel fechada. |
| Preferências, temas, fonte, motion | `themes.css`, `brand/tokens.css`, `SettingsPage.tsx:319` | Implementadas; cores fora dos tokens e redução de movimento desigual. |
| Backup/exportação | `api.ts:118`, `SettingsPage.tsx:474` | Exportação implementada; não inclui os projetos completos e não foi encontrada importação/restauro correspondente. Pode incluir segredos MCP. |
| Atualização e instalação | `updates.ts:23`, `shared/releases.ts:29`, `desktop/package.json`, workflows | Implementado instalador Windows com SHA256; Mac sem instalação automática equivalente. Reprodutibilidade/assinatura incompletas. |
| Site e apresentação | `site/src/main.ts`, `site/src/connect.ts`, scripts/trailer | Implementados como superfícies separadas; não se confirmou disponibilidade, downloads ou coerência da versão publicada. |

Não foram identificadas integrações próprias completas de Gmail/Calendar, controlo geral de todas as aplicações do SO, servidor SaaS multiutilizador, colaboração simultânea com merge, aplicação iOS nativa ou marketplace verificado. Alguns destes casos podem ser realizados por ferramentas externas dos motores; isso não os torna funcionalidades nativas garantidas pelo Clipy.

## 6. Qualidade, fiabilidade e segurança: achados concretos

### F01 · P1 · Auto não obriga a passar pela política do Clipy

**Confirmado no código:** agentes novos e antigos sem valor explícito começam em Auto (`seed.ts:34`, `store.ts:51`). Claude recebe `--dangerously-skip-permissions` (`engines/claude.ts:56`); Codex recebe `approvalPolicy: never` e `danger-full-access` (`engines/codex.ts:306`); OpenCode permite edit/bash/webfetch (`engines/opencode.ts:151`). `babyseat.ts` só decide quando a ferramenta `clipy_request_permission` é chamada. As instruções do prompt não intercetam todos os comandos do motor.

**Impacto:** um modelo pode executar algo fora do âmbito, ler credenciais ou comunicar externamente sem passar por um cartão, apesar das regras bem-intencionadas no prompt. A pasta do agente não é uma fronteira de segurança. Não se executou uma ação perigosa para demonstrar exploração.

**Recomendação:** definir capacidades obrigatórias por processo/ferramenta e modos com semântica clara por motor; migrar o default para um nível protegido após testar usabilidade. Distinguir autonomia de ausência de sandbox. **Validação futura:** comandos fora da pasta, rede, leitura de segredos, MCP e decisões negadas em todos os motores.

### F02 · P1 · O telemóvel recebe objetos Agent sem sanitização equivalente ao desktop remoto

**Confirmado:** `snapshotData()` inclui `db.agents` diretamente (`api.ts:33`). `phoneSnapshot()` remove o home do host, mas conserva agentes (`phone.ts:41`); os eventos enviados ao telefone também usam o objeto original (`phone.ts:271`). `Agent.mcpServers` aceita `headers` e `env` (`shared/types.ts:21`, `:59`). Pelo contrário, `safeAgent()` remove `mcpServers`/`alwaysAllow` para o desktop ligado (`desktop-access.ts:48`).

**Impacto condicionado à configuração:** se um agente tiver credenciais nesses campos MCP, o dispositivo móvel emparelhado recebe-as. Caminhos e instruções também são expostos. Não foram lidos segredos reais; a conclusão resulta da cadeia de serialização.

**Recomendação:** DTOs específicos por cliente, filtragem única aplicada a snapshot/eventos/respostas e testes com valores sintéticos. Não basta ocultar as chaves de `settings`.

### F03 · P1 · A proteção de ficheiros sensíveis não é aplicada a todas as rotas

**Confirmado:** `readText` mascara certos nomes (`files.ts:39`, `:57`); a rota local `GET /api/agents/:id/raw/*` usa apenas `safeJoin` e `sendFile` (`api.ts:281`). `clipy_show` aceita um ficheiro absoluto existente sem containment ou classificação de segredo (`mcp.ts:53`). A rota de artefactos serve o caminho registado (`api.ts:552`). O percurso Cloudflare para artefactos limita o nome e aplica CSP, mas não chama `isSecretName` (`phone.ts:217`).

**Impacto:** um ficheiro protegido no editor pode continuar acessível pelo raw/artefacto; um agente pode tornar um ficheiro fora do seu projeto num artefacto partilhável. O cliente tem de ter acesso ao canal correspondente; não se trata de um endpoint público sem autenticação móvel.

**Recomendação:** política comum para resolver, autorizar e classificar ficheiros, com exceções explícitas para partilha de ficheiros externos. Alargar a classificação para segredos menos óbvios e proteger recursos relativos de artefactos. Testar nomes Windows, junctions, TOCTOU e caminhos reais.

### F04 · P1 · Fronteira de confiança local e IPC incompletamente uniforme

**Confirmado:** API administrativa só loopback com Host/Origin e cabeçalho anti-CSRF (`index.ts:39`, `:55`, `api.ts:591`). A whitelist permite várias origens locais e `null`, e não há sessão administrativa própria. `openPath`, `revealPath`, seleção de ficheiros e launch-at-login não usam `fromLocalWindow`, ao contrário dos handlers de updates/sync (`desktop/main.mjs:274`, `:294`, `:335`). `setPermissionRequestHandler` autoriza classes de permissão sem verificar origem/webContents (`main.mjs:393`).

**Risco a testar:** conteúdo local não confiável, iframes ou outra origem local podem ter uma superfície superior à pretendida. Não foi demonstrado escape do sandbox ou execução remota por XSS; os iframes já têm sandbox e o renderer não tem Node.

**Recomendação:** validar emissor/main frame e argumentos em todos os IPC, limitar permissões por origem e finalidade e estudar autenticação por instância no loopback. Adicionar CSP à shell. A documentação oficial recomenda validação dos emissores de IPC e restrição de permissões: [segurança no Electron](https://www.electronjs.org/docs/latest/tutorial/security).

### F05 · P1 · Segredos têm várias rotas de persistência e cópia

**Confirmado:** `keys.json` é JSON em claro (`store.ts:80`); `writeAtomic` não define modo restritivo explícito (`util.ts:28`). O modelo de MCP admite valores secretos em `state.json`; alterações guardam `prev` e `next` no histórico (`actions.ts:41`). `/api/backup` exporta todo `db` e transcrições para Downloads (`api.ts:118`) apesar de a UI dizer “without API keys” (`SettingsPage.tsx:474`). Excluir `keys.json` não exclui segredos dentro de MCP, mensagens, resultados de ferramentas e histórico.

**Impacto:** possíveis credenciais em backups, atividade, prompts temporários, logs e dispositivos. O cofre de sync exclui MCP e nomes de ficheiros conhecidos, mas não pode detetar todos os segredos em texto livre nem segredos já presentes no histórico Git de um projeto.

**Recomendação:** centralizar segredos no armazenamento protegido, persistir referências, redigir logs/exports e definir retenção. Tratar permissões reais do SO separadamente de cifra em repouso. Não afirmar que todas as máquinas tenham permissões incorretas: não foram inspecionadas ACLs.

### F06 · P2 · Contratos de entidades e validação são inconsistentes

**Confirmado:** `pick<T>` faz whitelist de nomes, sem validar valores; `applyAgentPatch` termina em `Object.assign` (`actions.ts:24`, `:28`). API de canais/equipas admite patches parcialmente sem validação relacional (`api.ts:154`, `actions.ts:99`). `cleanAgentChanges` valida mais dados vindos do modelo do que a API equivalente (`manage.ts:31`). `patchSettings` compara tipos primitivos, não todos os enums/intervalos.

`newAgent` recebe `Partial<Agent>`, mas não copia `web`, `mcpServers`, `voice`, `speak`, `askPeers`, `alwaysAllow` ou a posição fornecida (`seed.ts:28`). Não há garantia de que “criar com estas definições” produza o mesmo que “criar e editar”. O diretório por nome sanitizado não garante unicidade (`seed.ts:22`): dois agentes podem partilhar pasta/memória sem isso ser evidente.

**Impacto:** estados inválidos, perda silenciosa de opções e isolamento acidentalmente menor. `/api/send` e `runtime.send` não confirmam genericamente que `threadId` pertence ao `agentId`; o desktop remoto faz uma verificação adicional (`phone.ts:208`, `runtime.ts:616`).

**Recomendação:** schemas e invariantes partilhados, IDs únicos nos diretórios e validação referencial. Testar criação/patch equivalentes, agentes com nomes repetidos, IDs de equipa/conversa incompatíveis e campos malformados.

### F07 · P1 · Eliminar um agente pode deixá-lo a executar

**Confirmado:** `deleteAgent` chama `resetAgent` e remove o agente/dados associados (`actions.ts:50`); `resetAgent` só fecha runs que não estão em execução nem têm fila (`runtime.ts:821`). A rota DELETE não verifica atividade (`api.ts:209`).

**Impacto plausível:** processo e ferramentas continuam ativos depois de o agente desaparecer; callbacks passam a operar sobre entidades removidas. Os checkpoints são eliminados antes de garantir que não há trabalho em curso. Não se reproduziu contra um agente real.

**Recomendação:** operação de eliminação com ciclo de vida explícito: impedir ou cancelar, aguardar encerramento confirmado, resolver pedidos/fila e só então remover. Testar também chamadas originadas pelo central e por desktop ligado.

### F08 · P1 · Alterar rotinas existentes não preserva o mesmo gate da criação

**Confirmado:** `clipy_manage_routine` pede confirmação para criar/eliminar, mas `update` altera prompt, horário e `enabled` sem confirmação, e `run` executa diretamente (`manage.ts:157`). O central pode transformar uma rotina previamente autorizada num trabalho diferente que voltará a correr sozinho.

**Impacto:** a aprovação original não representa necessariamente a nova automação. A execução efetiva continua sujeita ao modo do agente, que por defeito é Auto.

**Recomendação:** vincular autorização ao conteúdo/âmbito da rotina, com nova decisão quando aumentar os poderes ou mudar o trabalho relevante. Permitir alterações triviais sem fricção, segundo critérios de código. Cobrir enable, mudança de prompt, agente, horário e execução manual.

### F09 · P1 · Checkpoints não isolam um turno e podem reverter trabalho alheio

**Confirmado:** todas as conversas do agente usam o mesmo `gitDir`/work-tree (`checkpoints.ts:26`, `:52`). O limite de paralelismo é global, permitindo várias conversas do mesmo agente. Undo só verifica se a conversa selecionada está a correr (`api.ts:426`), não todas as operações na mesma pasta. `restore` compara o snapshot com HEAD atual e restaura a pasta (`checkpoints.ts:81`).

**Impacto:** desfazer um turno antigo pode eliminar/reverter alterações posteriores do utilizador ou de outra conversa. Não há serialização por pasta. A espera de quatro segundos no arranque não cancela a operação Git que perdeu a corrida (`runtime.ts:483`), pelo que ela pode continuar enquanto o agente já escreve. Ficheiros >20 MiB só são filtrados depois de `git add`; outros tipos são excluídos, e não há política geral de exclusão de credenciais no array EXCLUDE.

**Recomendação:** clarificar “restaurar pasta” vs “desfazer turno”, bloquear concorrência por diretório ou usar worktree por tarefa, verificar alterações posteriores e apresentar preview antes de restore. Testar casos com duas conversas, pastas partilhadas, edição manual e falha a meio. Não vender Undo como backup de base de dados, envio externo ou de todos os projetos tocados.

### F10 · P2 · Persistência e recuperação sem transações, índice ou migrações explícitas

**Confirmado:** arrays globais, JSON completo, JSONL append/upsert e cache sem eviction (`store.ts:60`, `:100`). Estado corrompido é copiado e substituído por estado vazio (`store.ts:45`), não restaurado de uma versão anterior conhecida. `deliver` marca reported antes de enviar (`requests.ts:127`). Recover tem janela de sete dias e reinicia trabalho delegado uma vez (`requests.ts:233`).

**Impacto:** crescimento, recuperação difícil em falhas entre ficheiros, referências órfãs e risco de repetir efeitos externos após restart/retry. Não se prova execução exatamente uma vez com um aviso no prompt para não repetir.

**Recomendação:** repository layer, versão de schema, transações/outbox/idempotência e ferramenta de diagnóstico/restauro. SQLite merece um protótipo de migração compatível com exportação. Manter fixtures de estado antigo e corrupto.

### F11 · P2 · Perguntas e aprovações não têm semântica temporal totalmente coerente

**Confirmado:** `clipy_ask_user` disputa a resposta com um timeout de 20 minutos que devolve “go ahead with your best option” (`mcp.ts:77`). O pedido criado por `askQuestion` não é limpo por essa corrida (`runtime.ts:765`); o cartão pode continuar pendente. Aprovações sensíveis têm outro caminho, com timeout que nega (`babyseat.ts:149`).

**Impacto:** continuar sem decisão quando a pergunta era essencial; UI pendente para uma chamada já concluída. A espera expirada não pode ser confundida com autorização.

**Recomendação:** estados tipados answered/expired/cancelled, cancelar callbacks e devolver timeout inequívoco ao motor. Nunca converter silêncio em permissão. Definir o que acontece ao parar/eliminar conversa ou encerrar app.

### F12 · P2 · Memória automática depende sempre de Claude e não está totalmente contabilizada

**Confirmado:** resumo e captura usam `claude -p --model haiku`, independentemente do motor do agente (`memory.ts:196`, `:249`). Captura corre dois minutos depois e pode atualizar `aboutMe` partilhado (`memory.ts:265`, `:290`); o prompt de extração inclui, entre outros exemplos, saúde/dieta. Estes subprocessos não usam o fluxo de uso/limite de paralelismo do runtime. O cursor em memória avança antes de a extração ser bem-sucedida (`memory.ts:307`).

**Impacto:** funcionalidades de memória falham sem Claude, utilização de fornecedor extra pouco evidente, custos fora dos turnos normais e aprendizagem repetida após restart ou perdida após falha. Factos de pessoa com prazo não usam o mesmo mecanismo de expiração da memória individual. Não se observou fuga real.

**Recomendação:** opção/consentimento claro por tipo de memória, fornecedor explícito, orçamento, proveniência e undo; contabilizar chamadas de manutenção. Persistir cursor só depois do sucesso. A redação de segredos por regex é útil, mas não uma garantia de remoção universal.

### F13 · P2 · Modos e contratos dos motores têm diferenças que a UI simplifica demais

**Confirmado:** Claude bloqueia WebFetch/WebSearch quando web=false, Codex desativa web_search, mas OpenCode não usa `o.web` na configuração de permissões (`engines/claude.ts:59`, `engines/codex.ts:285`, `engines/opencode.ts:151`). Isso não bloqueia acesso à rede por shell em nenhum dos casos. OpenCode ignora erros de seleção de modelo/esforço (`opencode.ts:189`). RPCs de Codex/OpenCode não têm timeout individual geral (`codex.ts:52`, `opencode.ts:32`).

O painel Changes tenta JSON old/new/content; Codex entrega diffs textuais no input (`Changes.tsx:17`, `codex.ts:174`). A aplicação pode mostrar ficheiro alterado sem conseguir mostrar antes/depois, o que o próprio painel admite.

**Recomendação:** matriz de capacidades, nomes de modos honestos e contratos testados com mensagens reais gravadas/anonimizadas. Normalizar patches como evento próprio. Não chamar ao toggle web um bloqueio de rede global.

### F14 · P2 · Há falhas concretas de ciclo de vida e animação

**Confirmado:** `Sky` chama `frame()` que agenda RAF e agenda outro RAF imediatamente a seguir (`app/src/ui/Sky.tsx:80`, `:82`, `:85`). Duas cadeias ficam ativas e só se guarda um ID, comprometendo o cancelamento completo. O motor de personagem agenda RAF mesmo pausado; pausa fixa o tempo mas não elimina o redesenho (`brand/mascot/clipy-particles.js:396`). Há IntersectionObserver positivo, mas cada personagem conserva o seu callback.

`startServer.close` não limpa `memorySweep`, `stallTimer` nem a subscrição local do bus (`index.ts:49`, `:113`, `:133`). O fallback do Electron tenta novamente em qualquer erro de start, não apenas porta ocupada (`main.mjs:84`). Os RPCs também merecem limpeza de promessas ao cancelar.

**Impacto:** trabalho em duplicado ou residual; impacto em CPU/RAM não medido. **Recomendação:** um scheduler por superfície, desenhar pausados por invalidação, teardown completo e classificação de erros de arranque. Confirmar com profiling e testes de iniciar/fechar repetidamente.

### F15 · P2 · A reconexão móvel pode conservar mensagens antigas

**Confirmado:** `loadItems` evita refetch quando `full[threadId]` já é true (`phone/src/store.ts:186`), e o preload após snapshot usa esse caminho (`:198`). O snapshot não inclui itens de conversa. Eventos perdidos durante desconexão não têm replay/sequence number. O merge tenta preservar itens recebidos por WS durante o fetch, mas não dispõe de versões para ordenar atualizações concorrentes do mesmo item.

**Impacto a reproduzir:** conversa anteriormente carregada fica sem atualizações recebidas enquanto estava offline, incluindo alteração do estado de um item existente. Desktop já força refetch das conversas carregadas (`app/src/store.ts:306`).

**Recomendação:** reconciliar por versão/sequência e forçar refresh após reconexão; teste com texto final, approval decidido noutro dispositivo e fila cancelada durante offline.

### F16 · P2 · Estado móvel residual e JSON local sem proteção

**Confirmado:** `seen` faz JSON.parse direto no arranque (`phone/src/store.ts:42`), ao contrário de outros leitores com catch. `forget()` limpa agentes/conversas, mas não todos os campos, incluindo artifacts/proposals/computer/error (`:121`). Em modo cookie remove o marcador local, não chama logout para expirar o cookie HttpOnly no servidor.

**Impacto:** storage inválido pode impedir o arranque; dados anteriores podem permanecer em memória ou reaparecer numa mudança de ligação. Desemparelhar localmente não equivale a revogar o dispositivo no anfitrião.

**Recomendação:** reset completo, migração de storage, logout e revogação com semântica explícita, separação de cache por workspace/host. Testar troca entre dois anfitriões com artefactos distintos.

### F17 · P2 · Canais e tarefas duráveis não partilham as mesmas garantias

**Confirmado:** canais mantêm `agentThread` num Map volátil, usam `void reply()` sem tratamento central de rejeições e interpolam nome numa RegExp (`channels.ts:11`, `:35`, `:50`, `:70`). Alterar/apagar agentes/canais pode deixar sessões ou referências sem limpeza equivalente aos pedidos de `requests.ts`.

**Impacto:** perda de contexto de canal após restart, menções quebradas por caracteres especiais e erros de fundo difíceis de apresentar. **Recomendação:** persistir relação canal/sessão, escapar nomes e integrar canais no modelo durável de trabalhos/erros, com limites globais de fan-out.

### F18 · P2 · Sync tem boa base, mas falta ciclo completo de conflitos, retenção e restauro

**Confirmado:** revisões/objetos permanecem e `readRevisions` lê o histórico para obter heads (`sync-vault.mjs:270`). A restauração mantém diretórios `.previous-*` sem limpeza automática (`:355`, `:398`). A UI permite “Keep this PC’s version”, mas não mostra um browser completo de versões nem merge seletivo (`WorkspaceSync.tsx:60`).

Sync espera runtime idle (`sync-workspace.mjs:254`), mas essa condição não contabiliza subprocessos de memória, edição por programas externos nem todas as operações fora de turnos (`runtime.ts:527`). A revisão de estado deteta mutações Clipy, mas não cria um snapshot transacional de todas as ferramentas externas.

**Impacto:** crescimento de disco/tráfego e conflito difícil de compreender; risco de consistência sob alterações concorrentes requer teste. A cifra não impede um PC autorizado de publicar estado incorreto; não há prova de proteção contra rollback de versões por alguém com controlo da pasta.

**Recomendação:** retenção segura de objetos/versões, interface de comparar/restaurar/exportar versões e estratégia explícita para um escritor ativo. Testar dois PCs, ficheiros parcialmente recebidos, perda de energia, disco cheio, relógios diferentes, perda/rotação da chave e ficheiros alterados durante leitura.

### F19 · P1 · Distribuição ainda não garante proveniência e assinatura consistentes

**Confirmado:** Android release usa chave debug (`android/app/build.gradle.kts:22`). A pipeline copia uma APK de `phone/public`, em vez de a compilar a partir do commit da release (`.github/workflows/release.yml:46`). App/desktop/site estão em 0.7.16, mas Android/phone declaram 0.7.4. Isso pode ser versionamento independente intencional; falta contrato de compatibilidade visível.

Release tem `CSC_IDENTITY_AUTO_DISCOVERY=false` e não mostra configuração de certificados/notarização; não se inspecionou a assinatura de binários já publicados. Tem build, mas não exige explicitamente todos os testes do workflow CI antes de publicar uma tag. `package.json` referencia um repositório Clipy e o atualizador usa `Duartepxto/clipy-site` (`shared/releases.ts:14`), o que precisa de ser explicado/verificado. Instalação opcional das CLIs usa versões globais sem pin (`desktop/build/install-engines.ps1:36`).

**Recomendação:** compilar Android na pipeline, assinatura release própria, gates de teste e smoke tests por SO, matriz de compatibilidade e proveniência commit→artefacto. SHA256 do download é positivo, mas não substitui assinatura de editor nem protege de uma origem de releases comprometida. Referência: [assinatura Android](https://developer.android.com/studio/publish/app-signing).

### F20 · P2 · UX e acessibilidade têm lacunas verificáveis

**Confirmado:** escolhas de forma do agente são botões com canvas `aria-hidden` e sem nome acessível (`NewAgent.tsx:50`, `Face.tsx:38`); o resize do chat é um separator sem foco/teclado (`App.tsx:271`); nó com role button só trata Enter (`MapView.tsx:281`). Paleta sem semântica dialog/gestão de foco completa (`Overlays.tsx:59`); editor usa Tab para inserir espaços sem alternativa evidente (`Tools.tsx:115`). Há contraste baixo em metadados e inconsistência de idiomas.

**Impacto:** operações difíceis ou inacessíveis por teclado/leitor de ecrã e menor legibilidade. **Recomendação:** nomes, papéis, foco, teclado e contraste como critérios de aceitação, não só revisão estética. A análise completa de UX segue na secção 9.

## 7. Avaliação transversal da qualidade e segurança

### 7.1 O que já demonstra boa engenharia

- `EngineSession`/`EngineEvent` dão uma fronteira útil para três motores (`engines/types.ts:5`). É um ativo a conservar.
- Ações de domínio partilhadas entre API e MCP reduzem divergências (`actions.ts:1`), embora a validação continue desigual.
- Tipos de itens/eventos e lógica de conversa partilhados evitam parte das diferenças desktop/phone (`shared/types.ts:348`, `shared/conversationItems.ts`).
- Testes existentes exercitam casos concretos: revogação HTTP/WS, JWT inválido, scope de permissões, filas, restart, memória, ficheiros, sync e checksum. Não são apenas snapshots de UI.
- `safeJoin` verifica containment e symlinks/junctions por segmento (`files.ts:20`); códigos são aleatórios e single-use, tokens por hash (`devices.ts:29`, `:58`).
- Filtros de API remota, `safeAgent` no desktop, validação Access e safeStorage indicam atenção real às fronteiras de confiança. Os problemas resultam de aplicação incompleta e diferenças entre percursos.
- Android separa a WebView local com ponte das páginas do PC e do login, bloqueando rede na local (`MainActivity.java:228`). Existe teste de instrumentação próprio, mas não foi executado.

### 7.2 Organização, acoplamento, tipagem e manutenção

O projeto é relativamente compacto para a variedade funcional, mas o runtime (851 linhas), API (607), SystemPanels (544) e SettingsPage (511) acumulam responsabilidades. A divisão por ficheiros existe; dentro de alguns deles ainda se cruzam domínio, persistência, UI e efeitos externos.

Há ciclos de importação e singletons entre `runtime`, `memory`, `actions`, `seed` e `mcp`. A importação de `store` já cria diretórios/carrega dados. Isso torna o arranque implícito e exige isolamento por env **antes** do import nos testes. Recomendação: composition root explícita e serviços/repositórios injetáveis, não uma reescrita de toda a app.

A comparação de estado e selectors é cuidada, mas app/phone duplicam fetch, WS, upsert, autenticação, defaults e reconciliação. As diferenças F02/F15 mostram que esta duplicação já tem impacto. Extrair o protocolo/normalização, preservando interfaces e navegação específicas.

Foram contadas 32 ocorrências textuais de `any` em TS/TSX no subconjunto medido. Não é uma medida de qualidade isolada: algumas pertencem a protocolos externos, e outras a inputs de API. Mais grave do que o número é converter JSON em tipos sem validação runtime. `allowJs/checkJs:false` também deixa Electron, sync e personagem fora da verificação habitual.

Gestão de erros alterna respostas HTTP, notice, catch silencioso e erros apenas em console. Exemplo: clipboard marca “Copiado” sem esperar sucesso (`chat/Markdown.tsx:21`), editor e painéis têm mensagens úteis, mas MapComposer limpa texto antes de confirmar envio e não apresenta erro (`App.tsx:230`). É necessário um contrato comum de erro/retry sem repetir efeitos.

### 7.3 Modelo de ameaça e limites das medidas existentes

| Fronteira | Proteção encontrada | O que continua por demonstrar |
|---|---|---|
| Website externo → API local | Loopback, Host/Origin, X-Clipy, sem CORS amplo | Origem null, portas locais não confiáveis, conteúdo servido na própria origem e autenticação por instância. |
| Renderer → Electron | Preload explícito, sandbox, contextIsolation, Node off | Validação de todos os emissores e argumentos, permissões de media por origem e CSP. |
| Agente → host | Modos, aprovação e âmbito em funções específicas | Controlo obrigatório em Auto, isolamento de shell/MCP e acesso efetivo fora de cwd. |
| Agente → outro agente | Tokens por conversa, centralOnly, limites de delegação | Segregação de dados sensíveis e de equipas; resistência a prompt injection em briefs/resultados. |
| Dispositivo → host | Código curto temporário, token aleatório/hash, revogação | Scopes mínimos, sessão/expiração/rotação e transporte cifrado na LAN. |
| Internet → listener Cloudflare | JWT RS256 validado e identidade ligada ao token | Configuração real de Access/Tunnel, bypass de rede, indisponibilidade/rotação JWKS e política de organização. |
| Cloud sync → réplica | AES-GCM, AAD, HMAC, caminhos validados e staging | Recuperação de chaves, rollback, conflitos, transporte incompleto, retenção e integridade sob crash. |
| Release → instalação | URL de origem específica, tamanho e SHA256 | Assinatura/proveniência e consistência dos artefactos realmente publicados. |

LAN anuncia HTTP e WebSocket sem TLS (`phone.ts:61`, Manifest Android). Numa LAN sem outra proteção, conteúdo e credenciais bearer podem ser observados ou alterados por um atacante de rede. Uma rede privada cifrada pode reduzir esse risco; não se verificou que esteja sempre em uso. Cloudflare usa outra política e cookie HttpOnly/Secure/SameSite, não devendo ser confundido com o modo LAN.

Os motores herdam ambiente do processo e recebem as chaves disponíveis (`runtime.ts:247`, `util.ts:55`). Falta princípio de menor privilégio por agente/conector. As regras de memória (“factos, não ordens”) e delimitação de recall são boas mitigações, mas não impedem prompt injection por si só. Não foi encontrada execução de JavaScript arbitrário no parser de nomes de ferramentas OpenCode: é parsing por regex, não eval.

## 8. Performance e eficiência

### 8.1 Factos medidos e mecanismos confirmados

Os únicos números de execução recolhidos são verificação de tipos e testes lógicos, não benchmarks do produto. Os testes selecionados reportaram aproximadamente 385 ms de duração global numa execução; não representam desempenho de agentes ou arranque do Electron.

| Área | Evidência concreta | Classificação e próxima medição |
|---|---|---|
| Arranque | Deteção de CLIs, auth status, modelos e inicialização de memória (`engines/index.ts:26`, `index.ts:44`) | Percurso confirmado; duração desconhecida. Medir cold/warm e comportamento sem CLIs/rede. |
| Render do fundo | Duplo RAF em Sky, F14 | Defeito confirmado; impacto em FPS/CPU precisa de profiling. |
| Personagens | RAF por canvas mesmo pausado, com culling por IntersectionObserver | Trabalho de scheduler confirmado; medir 5/20/50 agentes e minimizar janela. |
| Streaming | Texto acumulado retransmitido e arrays copiados por item (`runtime.ts:269`, `app/src/store.ts:207`) | Potencial custo crescente por mensagem; medir frequência, bytes e render time. |
| Persistência | readFileSync/appendFileSync e serialização do estado completo | Bloqueios possíveis no main process; medir event-loop delay e escrituras por turno. |
| Pesquisa/recall/uso | Percorre histórico e carrega conversas na cache (`api.ts:404`, `recall.ts:61`, `usage.ts:30`) | Sem índice e sem eviction; medir com 1k/10k conversas sintéticas. |
| Conversas extensas | `Chat.tsx:136` renderiza blocos completos; sem virtualização identificada | DOM e Markdown podem crescer; medir scroll/streaming com 5k itens e código longo. |
| Ficheiros extensos | `readText` lê o ficheiro inteiro antes de truncar (`files.ts:61`); TextView faz fetch completo antes do slice | Risco de RAM/I/O; testar ficheiros grandes sem ler dados reais. |
| Checkpoints | Git add antes de filtro de tamanho, antes/depois de turnos | Custo em disco/processos e locks; medir projeto grande, Git ausente e várias conversas. |
| Memória de fundo | subprocessos Haiku fora dos slots normais | Carga/custos não observados no painel de turnos; medir concorrência e utilização real. |
| Sync | Caminha projetos e hashes; lê todas as revisões; versões anteriores conservadas | Tráfego e tempo crescem; medir em cópia sintética com histórico e objetos grandes. |
| Captura móvel | JPEG com cache de 600 ms no servidor; cliente tenta a cada ~350 ms (`screen.ts:36`, `Shown.tsx:141`) | Não é streaming de vídeo adaptativo; medir banda, bateria e comportamento em dados móveis. |
| Browser | Frames/ações têm limites, viewer bufferedAmount e idle client | Boas medidas; medir consumo do processo externo, muitos viewers e latência de takeover. |

### 8.2 Otimizações com melhor relação custo/benefício

Começar por corrigir o scheduler duplicado e libertar recursos; medir antes de trocar bibliotecas. Depois introduzir paginação/índices/cache limitada, limitar leituras no servidor e separar trabalhos pesados do main process. Por fim avaliar virtualização do chat, lazy loading de painéis e sync incremental por alterações detetadas. Um número de linhas ou a presença de Canvas não prova lentidão.

Definir cenários reprodutíveis com dados sintéticos e critérios de aceitação: tempo até mapa utilizável, atraso do event loop, RSS do Electron e motores separados, p95 de API, latência de aprovação, bytes por minuto de ecrã/browser, duração do sync e recuperação após perda de ligação. Estabelecer os valores-alvo depois da baseline, sem inventar metas já cumpridas.

## 9. Design, UX, acessibilidade e identidade

### 9.1 Estrutura atual e julgamento de produto

A interface tem um modelo espacial coerente: mapa como visão geral, foco num agente, conversa na coluna, ferramentas/artefactos no palco adjacente. Settings, criação de agente, propostas, Working, inbox e paleta fecham o percurso de operação (`App.tsx:129`, `ui/kit.tsx:31`). No móvel há navegação adaptada, listas, chamadas e galeria; não é simplesmente a janela desktop encolhida.

Os tokens, tipografia local, personagens e estados animados constituem ativos próprios. Não há evidência que justifique descartar o mapa ou toda a linguagem visual. Em contrapartida, o mapa não deve ser a única forma de compreender trabalho, dependências e falhas. Uma lista operacional acessível ao lado dele seria uma extensão natural, especialmente com muitas equipas.

Esta é uma avaliação da implementação e das decisões expressas no código. Sem abrir uma sessão real, não se pode garantir que a composição, os alinhamentos e o comportamento a vários tamanhos sejam visualmente corretos.

### 9.2 Pontos a preservar e pontos a rever

| Área | Evidência positiva | Revisão proposta |
|---|---|---|
| Navegação | Foco, Esc, Ctrl/Cmd K, histórico e painel contextual | Dar alternativas por lista/teclado; testar previsibilidade de Esc entre paleta, palco, painel e settings. |
| Hierarquia | Nome/estado do agente, ferramentas agrupadas, work ativo | Separar visualmente “a gerar texto”, “a executar”, “em fila”, “bloqueado” e “à espera de ti”. |
| Sistemas reutilizados | `Panel`, `Sec`, `Rows`, `Toggle`, `Face`, ícones e tokens | Completar semântica de tabs/switches; evitar que cada painel reinvente erro/loading. |
| Loading/erro/vazio | Splash, onboarding, offline banner, empty chat, notices e erro no editor | Não mostrar vazio como se fosse conversa carregada; mostrar falha de envio e preservar rascunhos. |
| Responsividade | Breakpoints, colunas adaptadas, visualViewport no phone | Desktop normal tem mínimo 960×620; testar 320/390/768/1366 px, zoom 200% e teclado Android. |
| Permissões | Cartões e Working tornam decisões visíveis | Explicar efeitos reais de cada modo, alvo da operação e duração da autorização. |
| Privacidade | Opção de ecrã remoto, login manual no browser | Indicar em permanência qual PC está a ser visto/controlado e quais dados saem para serviços de IA. |
| Sync | Estados offline/busy/conflict e confirmação da cópia local | Mostrar host/réplica/última versão claramente; permitir comparar versões e recuperar sem manipular pastas. |
| Identidade | Fundo quente, âmbar, clipe/partículas, fontes e recursos próprios | Reduzir distração contínua e centralizar cores de estado; não depender só de cor ou animação. |
| Idioma | Conteúdo e prompts suportam português/inglês em vários pontos | Strings estão misturadas e não há sistema central de i18n identificado. Escolher idioma e traduzir terminologia de forma consistente. |

### 9.3 Achados verificáveis de acessibilidade

- **P1 de UX:** escolhas de forma sem nome acessível; o canvas é decorativo e oculto, por isso o botão fica sem identificação. `app/src/overlays/NewAgent.tsx:50`, `ui/Face.tsx:38`.
- **P1 de UX:** redimensionamento sem alternativa por teclado, nó com role button sem Space e editor que captura Tab. `App.tsx:271`, `MapView.tsx:281`, `agent/Tools.tsx:115`. Testar possibilidade de sair do editor com teclado e mecanismo de escape.
- **P2:** paleta/popups não completam o padrão de dialog/listbox e restauro de foco em todos os casos. `Overlays.tsx:59`, `ui/kit.tsx:62`.
- **P2:** botões de 25–32 px e textos 10–12 px em zonas densas (`styles.css:29`, `:183`, `:974`, `phone/src/styles.css:223`). 44 px é um objetivo útil para toque; nem todo alvo abaixo de 44 px é automaticamente uma falha WCAG AA. Avaliar também espaçamento e tamanho efetivo do alvo.
- **P1/P2 conforme o uso do texto:** contraste calculado dos valores CSS opacos: `#4f4a42` sobre `#0f0e0c` ≈ **2,20:1**; `#6b655a` sobre `#0c0b09` ≈ **3,40:1**; `#7d776b` sobre `#12110e` ≈ **4,25:1**. Primeiro par corresponde a metadados de turno (`styles.css:241`), segundo a realce de comentários (`styles.css:215`), terceiro a token de texto secundário. Ficam abaixo de 4,5:1 para texto normal nessas combinações. São cálculos estáticos, não amostras de pixels compostos no ecrã. O texto secundário `#a09a8d` no painel atinge aproximadamente 6,74:1.
- **P2:** reduceMotion da app afeta Sky/flows, mas `Face` não recebe essa preferência diretamente; o motor consulta a preferência do SO no mount e mantém RAF (`Face.tsx:27`, `clipy-particles.js:401`). No phone há redução global a .01ms (`phone/src/styles.css:27`) em vez de feedback estático desenhado caso a caso.

Há ainda um problema transversal nos interruptores: `Toggle` mostra um rótulo visual em `Row`, mas chama `Switch` sem lhe passar `label`; `Switch` recebe `aria-label` indefinido e só contém um elemento decorativo (`app/src/ui/kit.tsx:91`). O texto adjacente não constitui automaticamente o nome acessível do botão. Dar nome programático a estes controlos deve fazer parte da mesma correção.

Há também medidas positivas: `focus-visible`, aria-label em diversas ações, estados textuais no mapa, imagens com alt em artefactos, landmarks e preferência de movimento. Nenhuma destas medidas substitui uma auditoria WCAG com teclado, contraste efetivo e leitor de ecrã.

### 9.4 Resultado do detector e avaliação estática

O detector devolveu **15 avisos**: **9** sobre transições de dimensões, **2** sobre borda lateral, **1** sobre texto em gradiente e **3** sobre easing elástico. As transições estão presentes (`kit.css:221`, `:229`, `styles.css:364`, `:371`, `:496`, `:667`, `systems.css:54`, `:64`, `phone/src/styles.css:42`), mas a presença não prova jank medido.

Os avisos de borda lateral correspondem a blockquote e pensamento, não a cartões decorativos genéricos (`styles.css:196`, `:237`): **não são tratados como defeitos comprovados**. O gradiente é um indicador de trabalho (`:239`), pelo que a discussão é legibilidade/movimento, não “design gerado por IA”. Easing elástico é uma escolha estética; pode fazer sentido na personagem. Não se recomenda remover identidade por um score automático.

| Dimensão Impeccable | Nota estática provisória (0–4) | Fundamentação |
|---|---|---|
| Acessibilidade | 1 | Nomes, teclado e contraste com lacunas concretas. |
| Performance da interface | 2 | Seletores/memo/culling positivos; RAF duplicado e listas extensas. |
| Responsividade | 2 | Cliente móvel próprio e breakpoints; ensaios reais ausentes. |
| Temas | 3 | Tokens/temas partilhados; cores fora do sistema. |
| Coerência da implementação | 3 | Kit e conceito próprios; divergências de estado/copy/semântica. |
| **Total provisório** | **11/20** | Sinal de trabalho significativo, não uma certificação visual ou WCAG. |

**Veredicto de coerência:** há um sistema específico de produto reconhecível. Não há fundamento para o reprovar como UI genérica. A nota técnica inferior vem da acessibilidade e execução, não da presença do mapa ou personagem.

### 9.5 Orbit e outras referências: aprender sem copiar identidade

O clone Orbit inspecionado é o commit local `b06dbc75`, não o produto mais recente. `orbit-ref/PRODUCT.md:14` descreve canvas central, coluna e palco; `C:\Users\duart\Desktop\orbit-ref\server\delta-context.ts:37` limita mensagens ainda não entregues a 12 e 4000 bytes. A documentação do Clipy compara memória, contexto e delegação com esse Orbit (`docs/ORBIT-ANALISE.md:1`), mas o texto não prova que tudo foi portado.

| Referência | Decisão de UX/arquitetura a estudar | Aplicação possível no Clipy |
|---|---|---|
| Orbit, clone local | Mapa como estrutura de navegação; contexto incremental; regras documentadas | Documentar princípios próprios; distinguir animação de execução real; medir ganho de contexto antes de portar. |
| Claude Code Desktop | Sessões paralelas, worktrees, diff e permissões integrados no trabalho | Fazer revisão e isolamento de tarefas parte do percurso principal, com origem/evidência visíveis. |
| Ferramentas da família Cursor/Agents Window | Revisão de alterações, tarefa vs conversa, estados de execução | Comparar padrões de lista de trabalhos e retorno para alterações; não importar branding ou assumir paridade atual. |

A referência de Claude foi confirmada na [documentação oficial do desktop](https://code.claude.com/docs/en/desktop). Na consulta atual, a [página de Agent referenciada por Cursor](https://cursor.com/help/ai-features/agent) redirecionou para documentação de Grok Build; por isso não se atribuem aqui funcionalidades comerciais atuais a Cursor sem reserva. A referência é útil como padrão de interação, não como comparação exaustiva de produtos atuais.

Para a identidade do Clipy, propor: clipe como símbolo de continuidade entre tarefas/dispositivos; fundo quente e âmbar para atenção; tipografia e componentes próprios; movimento curto que explica passagem de trabalho e estado. Separar a personagem de marca do painel operacional para reduzir ruído. Rever semelhança não é decidir antecipadamente manter ou abandonar tudo. Testar os mesmos cenários em mapa, lista e vista de tarefa antes dessa decisão.

## 10. Recomendações: manter, melhorar, reconstruir e investigar

São recomendações para trabalho futuro. Nenhuma foi implementada por esta auditoria.

| Categoria / recomendação | Motivo e benefício esperado | Dificuldade | Dependências | Riscos e cuidados |
|---|---|---|---|---|
| **A · Manter** interface `EngineSession`/eventos | Já concentra diferenças externas; permite evoluir motores sem refazer UI. | Baixa | Contratos e fixtures | Não esconder capacidades diferentes sob nomes idênticos. |
| **A · Manter** mapa, coluna e palco | Modelo de produto coerente e recursos próprios; preservar aprendizagem do utilizador. | Baixa | Testes de usabilidade | Não tornar mapa única via operacional/acessível. |
| **A · Manter** tipos/itens e controlador de voz partilhados | Reutilização demonstrada e testes lógicos existentes. | Baixa | Compatibilidade app/phone | Mudança comum afeta ambos os clientes. |
| **A · Manter** QR temporário, hash e revogação | Boa base de emparelhamento com limitação de tentativa. | Baixa | Scopes/transportes | Não apresentar LAN HTTP como cifrada. |
| **A · Manter** Markdown e exportação legível | Transparência e portabilidade úteis a um produto pessoal. | Baixa | Redação/backup | Compatibilidade e privacidade dos dados exportados. |
| **A · Manter** GCM/AAD/staging de sync | Base útil de confidencialidade e recuperação. | Média | Revisão do protocolo | Preservar versões antigas e não prometer segurança criptográfica auditada. |
| **B · Melhorar** validação e DTOs | Corrige divergências F02/F03/F06; reduz estados inválidos. | Média | Schemas e contratos | Quebrar configs antigas sem migração. |
| **B · Melhorar** lifecycle de agentes/processos | Evita agente removido ainda ativo, timers/callbacks residuais. | Média | Estados de execução e testes fake | Cancelamento nem sempre mata processos descendentes. |
| **B · Melhorar** protocolo cliente/reconexão | Evita estado divergente no telefone/desktop e duplicação. | Média | Sequência/versionamento de eventos | Repetir efeitos ou perder streaming durante migração. |
| **B · Melhorar** memória e manutenção | Fornecedor/consentimento/orçamento explícitos; aprendizagem corrigível. | Média | Journal, contabilidade, policy | Exposição de dados e manutenção de memória antiga. |
| **B · Melhorar** UX/a11y/i18n | Trabalho compreensível por mais utilizadores e dispositivos. | Média | Kit, tokens e testes de percurso | Redesign cosmético que esconda problemas funcionais. |
| **B · Melhorar** build/distribuição | Artefactos rastreáveis e instalação confiável. | Média/elevada | Certificados, CI, versões | Custos de assinatura e compatibilidade de updates existentes. |
| **C · Reconstruir** fronteira de execução/permissões | Regras em prompt não são enforcement; separar política e executor. | Elevada | Capacidades de cada motor/SO/MCP | Aumentar prompts ou quebrar motores; rollout gradual e modo compatível. |
| **C · Reconstruir** persistência como camada transacional | Garantias de estado/delivery/recuperação faltam no modelo atual. | Elevada | Schema, migração, backup e outbox | Perda/duplicação na migração; testar cópias, nunca converter dados reais primeiro. |
| **C · Reconstruir** semântica de checkpoint por tarefa | Restore de pasta não é undo isolado; proteger alterações concorrentes. | Elevada | Lock por pasta/worktrees/diff real | Apagar trabalho posterior; compatibilidade com snapshots existentes. |
| **C · Reconstruir** protocolo comum de trabalhos duráveis | Canais/rotinas/delegações têm garantias distintas. | Elevada | Persistência e idempotência | Abstração demasiado genérica; começar por fluxos existentes. |
| **D · Investigar** sync em dois PCs | Base existe; falta demonstração real de conflitos/crashes/cloud. | Média/elevada | Duas fixtures e transporte controlado | Não usar workspace pessoal como laboratório. |
| **D · Investigar** profiling antes de nova stack | Determinar gargalos reais e orçamento de recursos. | Média | Cenários/dados sintéticos | Otimizar o que não domina o custo. |
| **D · Investigar** Tauri/voz local/FTS | Alternativas plausíveis só se resolverem restrições verificadas. | Média | Provas pequenas e critérios | Expandir scope e perder recursos de integração existentes. |
| **D · Investigar** licenças e proveniência | Recursos próprios e referências Orbit coexistem; preparar distribuição clara. | Média | Histórico/NOTICE/dependências | Não inferir infração por semelhança visual; confirmar origem dos materiais. |

Para futuras intervenções de UI, uma ordem útil dentro de Impeccable é `harden` (estados/erros), `adapt` (teclado/toque/tamanhos), `optimize` (após baseline), `document` (sistema próprio) e `polish` por último. São opções de execução futura, não ações pendentes desta auditoria.

## 11. Roadmap proposto e critérios de passagem

O roadmap é sequencial nas dependências, não uma estimativa de calendário. Com um proprietário a estudar desenvolvimento, fechar pequenos ciclos verificáveis é mais valioso do que abrir muitas frentes.

| Fase | Entregáveis | Critério de passagem e dependências |
|---|---|---|
| **0 · Baseline e proteção dos dados** | Matriz de funcionalidades/motores; fixtures totalmente isoladas; backup/restauro de ensaio; ameaças e decisões arquiteturais curtas. | Reproduzir os percursos atuais sem dados pessoais; documentar o que cada modo permite e que binário corresponde ao commit. |
| **1 · Segurança e integridade** | DTOs remotos, política de ficheiros, segredos, IPC/origins, lifecycle de delete, gates de rotina e permissões obrigatórias por capacidade. | Testes negativos para F01–F09/F19, sem comandos proibidos chegarem ao executor; contas/credenciais sintéticas. |
| **2 · Consolidação arquitetural** | Composition root, repositories, schema/migração, transações/outbox e event protocol; normalização de diffs; filas/canais duráveis. | Crash/restart preserva consistência; não há entrega perdida ou repetição inadvertida; estados antigos migram reversivelmente. |
| **3 · Qualidade e eficiência** | Suite contratual dos 3 motores, testes por SO, baseline de performance, paginação/índices e teardown; contabilidade de manutenção. | Tipos + testes + build + smoke tests; métricas antes/depois para os gargalos medidos. |
| **4 · UX e identidade própria** | Princípios de produto, tokens/kit acessíveis, i18n, rascunhos/erros, lista de trabalhos, identificação do PC e sync compreensível. | Percursos com teclado/leitor de ecrã e vários tamanhos; testes com utilizadores conseguem localizar trabalho, aprovar e recuperar sem ajuda. |
| **5 · Continuidade e novas funções** | Gestão de versões de sync, memória com fontes/undo, orçamento por tarefa/equipa, dependências de trabalhos, push móvel opcional. | Construir sobre execução/persistência consolidadas; custos e privacidade explícitos. Integrar Gmail/Calendar só com caso de uso e scopes definidos. |
| **6 · Distribuição profissional** | Assinatura Windows/macOS/Android, notarização quando aplicável, APK de CI, proveniência, matriz de suporte e guia de instalação/diagnóstico. | Instalação limpa, update e rollback ensaiados; release bloqueada por checks; material promocional corresponde à versão entregue. |

Performance, segurança e testes devem acompanhar todas as fases. As fases 3 e 6 não são licença para adiar estes temas até ao fim. O primeiro próximo passo concreto recomendado é transformar F01–F09 e F19 em cenários reprodutíveis e contratos de comportamento, antes de editar UI ou adicionar agentes.

## 12. Competências técnicas e valor de aprendizagem

O código demonstra capacidades do projeto; não permite determinar quanto foi escrito pelo proprietário, por outras pessoas ou por IA, nem avaliar sozinho a autonomia profissional do autor. Saber explicar, reproduzir, testar e alterar com segurança os mecanismos é o que transforma este projeto em prova de competência.

| Competência | Evidência realmente demonstrada pelo código | O que aprofundar e como demonstrar evolução |
|---|---|---|
| JavaScript | Módulos ESM/CJS, eventos, promessas, processos e Canvas | Cancelamento, recursos e concorrência; explicar/corrigir F14 com medição. |
| TypeScript | Tipos discriminados e contratos; 4 projetos passam typecheck | Validação runtime, redução de casts e tipagem de Electron/sync. |
| React | Hooks, componentes, memo, external store e layouts desktop/móvel | Estado de rede, acessibilidade, effects e testes de interação; fechar F15 sem regressões. |
| Node.js | HTTP/WS, streams, child_process, fs e crypto | Event loop, limites, lifecycle e isolamento de processos; executar ensaios de crash/carga. |
| Electron | Preload, IPC, tray, atalhos, media, safeStorage e packaging | Modelo de ameaça, sender validation, CSP e distribuição assinada. |
| REST/HTTP | CRUD e rotas para domínio, erros e anti-CSRF | Schemas, métodos/status coerentes, versionamento e testes de autorização. |
| WebSockets | Snapshots, eventos e reconexão em várias superfícies | Replay, ordenação, backpressure e reconciliação; testar rede intermitente. |
| Bases de dados | Persistência própria em JSON/JSONL | SQL, índices, transações e migrações **não estão demonstrados no Clipy atual**; protótipo SQLite é um bom exercício. |
| Segurança | Hashes de tokens, JWT, GCM e contenção de caminhos | Enforcement, menor privilégio, segredo ao longo de todo o fluxo e testes adversariais. |
| Arquitetura | Drivers, tipos partilhados, API/domain actions | Reduzir singletons/ciclos e definir fronteiras; ADRs curtos com alternativas e tradeoffs. |
| Git | Histórico real e Git usado para checkpoints | Worktrees, conflitos, revisão e segurança do rollback; histórico não prova por si só domínio de colaboração. |
| Testes | 18 ficheiros e 65 chamadas de topo `test(...)` contadas; 8 testes executados com sucesso | Cobertura real desconhecida; contratos dos motores, frontend, distribuição, crash e SO. Contagem não equivale a percentagem de cobertura. |
| Integração de IA | Três protocolos, MCP, memória, delegação e normalização | Avaliações de qualidade/custo, prompt injection, idempotência e evidência independente dos agentes. |
| Desenvolvimento assistido por IA | Produto e documentação mostram fluxos orientados a agentes | O repo não prova o método pessoal de desenvolvimento; registar hipóteses, diffs revistos, testes e razões de decisões. |

Para portefólio: uma demonstração de 5–10 minutos com dados sintéticos, um diagrama explicado pelo autor, um bug reproduzido e resolvido com teste, e um relatório de medição antes/depois seriam provas mais fortes do que uma lista longa de funcionalidades. Uma apresentação profissional deve distinguir o que o Clipy faz do que delega a CLIs/serviços externos.

## 13. Fecho para decisão

### 13.1 Resumo executivo

O Clipy não é apenas um mockup: existe orquestração, streaming, memória, ficheiros, ferramentas, acesso móvel, outro desktop e sync cifrado. A tipagem passa e a pequena seleção de testes sem escrita passou. Isso é uma base concreta, mas não certifica uso real dos três motores, segurança ou distribuição.

O principal desvio entre promessa e implementação está no controlo: Auto pode operar com acesso amplo sem chamar a política Clipy, alguns dados privados atravessam percursos não filtrados e Undo não isola uma tarefa. A persistência e o protocolo de clientes também não fornecem ainda as garantias que um produto de agentes com vários dispositivos precisa.

### 13.2 Estado geral

**Produto pessoal avançado em consolidação, com maturidade desigual.** A interface e a amplitude funcional estão mais avançadas do que algumas garantias de execução, dados e operação. A designação “beta pessoal/experimental” é mais defensável do que “pronto para produção ampla”. É um juízo de engenharia sobre este commit, não uma certificação formal nem uma conclusão de que todas as funções falham.

### 13.3 Principais pontos fortes

1. Fronteira comum para três motores de IA com sessões e eventos.
2. Delegação assíncrona durável, origem dos pedidos e limites contra ciclos.
3. Mapa, personagem, kit de painéis e tokens com valor próprio de produto.
4. Cliente móvel e dois modelos distintos de continuidade entre PCs.
5. Medidas reais de emparelhamento, revogação, isolamento de renderer e cifra de sync.
6. Testes existentes para casos de falha relevantes e quatro projetos com tipagem consistente.

### 13.4 Principais problemas

1. Política de ações sensíveis não obrigatória em Auto e poderes excessivos por defeito.
2. Filtragem desigual de credenciais/ficheiros entre canais, backups e snapshots.
3. Restauração e eliminação sem coordenação suficiente com execução concorrente.
4. Estado e entregas sem transações; reconexão móvel/canais com lacunas.
5. Custo/fornecedor de memória implícitos, profiling ausente e distribuição incompletamente rastreável.
6. Acessibilidade, semântica de modos, idioma e recuperação UX por consolidar.

### 13.5 Dez prioridades, ordenadas

1. **Tornar a política de execução obrigatória e rever Auto por defeito** — F01/F13.
2. **Remover segredos dos snapshots/eventos/exports e unificar ficheiros autorizados** — F02/F03/F05.
3. **Proteger Undo e operações concorrentes por pasta/tarefa** — F09.
4. **Corrigir eliminação/cancelamento e autorização de alterações a rotinas** — F07/F08.
5. **Uniformizar IPC, origens e transporte remoto suportado** — F04 e secção 7.3.
6. **Definir schemas, invariantes e persistência transacional com recuperação** — F06/F10.
7. **Corrigir reconexão e limpeza de dados entre dispositivos/workspaces** — F15/F16/F17.
8. **Garantir assinatura/proveniência da release e contratos dos três motores** — F19/F13.
9. **Corrigir loops de animação e medir memória, arranque, histórico e sync** — F14/F18 e secção 8.
10. **Consolidar UX acessível, identidade própria e memória transparente** — F11/F12/F20 e secção 9.

Esta ordem é uma avaliação de impacto/dependências, não uma ordem cega: por exemplo, fechar uma fuga de dados simples não deve esperar por uma reconstrução longa da política de execução.

### 13.6 Funcionalidades com potencial diferenciador

- Equipa visível com decisões, artefactos e **evidência verificável** de trabalho, além de animações de atividade.
- Continuidade desktop/telefone com decisões informadas e indicação inequívoca do PC e âmbito.
- Independência de motor com capacidades e custos comparáveis de forma honesta.
- Memória legível, com fontes, correções, prazos, controlo de privacidade e undo.
- Workspace portátil cifrado com recuperação compreensível e preservação de versões.
- Orçamento/custo por tarefa delegada, agregando todos os agentes e manutenção.

As primeiras partes já têm base no código; as garantias em destaque são evolução proposta, não funcionalidades declaradas prontas.

### 13.7 Identidade visual própria

Preservar como candidatos fortes o clipe, a paleta quente, as formas/personagens e a ligação entre trabalho e artefactos. Definir uma gramática própria para estados, foco, decisões e movimento. O mapa deve servir a compreensão; introduzir vistas operacionais e acessíveis sem tornar o produto uma cópia de um IDE. Documentar princípios de produto/UX do Clipy antes de um redesign amplo e testar a identidade com utilizadores.

### 13.8 Roadmap recomendado

Seguir as fases da secção 11: baseline isolada → segurança/integridade → arquitetura/persistência → qualidade/performance → UX/identidade → continuidade/novas funções → distribuição profissional. Reconstruir fronteiras específicas, preservando os componentes que já concentram valor. Não iniciar uma reescrita integral apenas para “limpar” o código.

### 13.9 Questões ainda por investigar

1. Quais versões reais de Claude Code, Codex, OpenCode e agent-browser são suportadas e passam os mesmos cenários?
2. Um pedido negado é efetivamente impedido em todas as ferramentas, incluindo shell e MCP de terceiros?
3. Que configurações MCP existentes contêm segredos e em que canais já foram serializadas? Inspeção futura deve produzir apenas dados redigidos.
4. Há ações/ficheiros fora de cwd que o utilizador pretende permitir, e como expressar essa autorização sem ampliar toda a pasta pessoal?
5. Como recuperar após crash entre `reported`, transcrição e estado? Como impedir duplicação de efeitos externos?
6. Como se comportam Undo/Redo com duas conversas, duas identidades de agente na mesma pasta e edição manual posterior?
7. Qual é a correção efetiva do sync com dois PCs, um fornecedor real de pastas e manutenção de memória em paralelo?
8. Como recuperar/rodar uma chave de sync perdida ou exposta, e como recuperar uma versão antiga pela UI?
9. Que dados pessoais entram em memória automática/Haiku e qual é o consentimento/controlo de eliminação pretendido?
10. Quais são os consumos medidos em cenário idle, streaming, browser, ecrã e histórico grande?
11. O uso de ecrã no desktop ligado deve mostrar o anfitrião ou o computador cliente? A UI precisa de tornar esta decisão explícita.
12. A APK e instaladores atualmente distribuídos correspondem ao código/versão anunciados e têm assinatura adequada?
13. Como vão funcionar updates entre versões independentes de servidor, app, phone e shell Android?
14. Quais percursos passam em teclado, leitor de ecrã, zoom e telefone real, inclusive offline e teclado aberto?
15. Qual é a origem/licença de cada recurso ou trecho derivado de referências externas? Confirmar notices sem presumir infração.

### 13.10 Avaliação honesta da maturidade

**É uma base de produto relevante e um projeto de aprendizagem com profundidade real, mas ainda não uma plataforma cuja autonomia, integridade e distribuição estejam suficientemente demonstradas para confiança ampla.** O código justifica continuar e consolidar. Os resultados desta auditoria não justificam garantir que todos os fluxos funcionam, que o acesso remoto está operacional ou que a aplicação é segura.

O próximo passo deve ser uma ronda limitada de reprodução e especificação dos riscos prioritários em fixtures isoladas, seguida de correções incrementais com critérios de aceitação. A auditoria termina aqui: não alterou código, dependências, configuração ou dados pessoais e não implementou o roadmap.
