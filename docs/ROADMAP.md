# Clipy — roadmap

> 11 dez 2026 · v1 do plano · base: commit `668e640` (v0.7.16)
> Fontes: o código, a [auditoria de 3 dez](../CLIPY_AUDIT.md), uma sessão real da app com dados de teste
> (onboarding, mapa, agente, compositor, definições) e pesquisa externa (lista no fim).

## 0. Em duas frases

O Clipy já faz muita coisa a sério (3 engines, delegação entre agentes, memória, telemóvel, sync),
mas a interface é uma variação do Orbit (mapa + revólver + coluna + palco) e é **pesada**: cada
agente tem 8 “sistemas” à volta, 7 ícones por cima do chat, definições num segundo revólver.
O Clipy passa a ficar **mais simples e com identidade própria**: abre no que precisa de ti, organiza o
trabalho por **projetos**, e põe o motor de agentes a trabalhar de forma **barata e fiável**.

## 1. O que vi na app (sessão real, 1440×900)

| # | Ecrã | Problema | Tópico |
|---|---|---|---|
| 1 | Tour | O clip do tour aparece por cima do Clipy do mapa: dois clips iguais lado a lado. | T3 |
| 2 | Mapa | Tudo muito escuro; nomes e papéis com contraste baixo (≈2,2:1 nalguns metadados). | T2 |
| 3 | Mapa | Banner “Take your agents with you” logo no 1.º minuto, antes de haver trabalho. | T3 |
| 4 | Agente | 8 sistemas em círculo + “Nothing open · spin to open a system” — o utilizador tem de aprender um gesto para chegar a coisas simples. | T4 |
| 5 | Agente | 7 ícones sem texto por cima do chat (ecrã, pasta, editor, terminal, imagem, web, telemóvel). | T4 |
| 6 | Agente | Abrir “Approvals” **substitui o chat**; para voltar há “Back to chat” e também “Team map esc” — dois “voltar” no mesmo ecrã. | T4 |
| 7 | Agente | O agente novo vem em **Autonomous** (“faz tudo sozinho”) por defeito. | T10 |
| 8 | Compositor | Mistura de línguas: “Conectores e apps” ao lado de “Add skills”; “Como te chamas?” num onboarding em inglês. | T2 |
| 9 | Compositor | “Account default · Medium” é jargão; o modelo real não aparece. | T5 |
| 10 | Definições | Segundo revólver com 10 páginas; rótulos sobrepostos (“scheduled wor**Claude Code**”). Abre em “Linked devices”, não no que importa. | T6 |
| 11 | Notificações | O popover “Needs you” tapa o título do painel. | T2 |

A auditoria acrescenta problemas que não se veem mas que pesam: Auto sem política obrigatória
(F01), segredos no snapshot do telemóvel (F02), ficheiros sensíveis por outras rotas (F03),
apagar agente a correr (F07), Undo que pode reverter trabalho alheio (F09), animações em duplicado (F14).

## 2. A mudança de fundo

**Hoje:** o mapa é a app. Tudo se faz voando entre personagens.
**Daqui para a frente:** o mapa é *uma vista bonita* da equipa; a app é uma barra lateral com 4 sítios.

```
┌──────────┬───────────────────────────────────────────────┐
│ ● Hoje   │  O que precisa de ti · resultados · resumo    │
│ ▢ Projetos│  Cada projeto: pasta/repo, tarefas, agentes   │
│ ◎ Equipa │  Lista de agentes  ⇄  vista Mapa (partículas) │
│ ↻ Rotinas│  Automações, fontes (email, notícias, GitHub) │
│          │                                               │
│ ⚙        │                                               │
└──────────┴───────────────────────────────────────────────┘
```

Porquê assim:
- **Diferencia do Orbit**, que tem como regra “o canvas é a app”. O Clipy passa a ser
  “o teu escritório”: tarefas e projetos primeiro, personagens como identidade.
- **Mais simples**: cada coisa tem um sítio fixo; nada de gestos para descobrir.
- **Igual no telemóvel**: as 4 secções viram as 4 abas de baixo.
- O que é marca fica: clip, partículas, cores quentes, caras com estado.

## 3. Tópicos

Cada tópico tem: objetivo, o que já existe, o que fazer, como se valida. Os tópicos estão
agrupados em fases; dentro de cada fase a ordem é a recomendada.

### Fase A — Fundações (antes de mexer no design)

**T1 · Segurança e dados (da auditoria)**
- Objetivo: poder usar a app no dia-a-dia sem medo.
- Fazer: DTOs por cliente (tirar `mcpServers`, `env`, `headers` do que vai para o telemóvel — F02);
  uma política única de ficheiros para raw/artefactos/`clipy_show` (F03); segredos fora do
  `state.json` e dos backups (F05); apagar agente = parar, esperar, depois apagar (F07);
  alterar rotina pede nova aprovação se mudar o trabalho (F08); validar remetente em todos os IPC (F04).
- Validação: um teste negativo por achado (já há base de testes em `server/test`).

**T2 · Sistema de design limpo**
- Objetivo: uma base visual coerente que torne o resto rápido de fazer.
- Fazer: rever `brand/tokens.css` — 3 tamanhos de texto (13/15/20), 2 pesos, cinzentos com
  contraste ≥ 4,5:1, uma cor de destaque (âmbar) e 4 cores de estado. Reduzir os 95 KB de
  `styles.css` + 32 KB de `kit.css` a componentes do kit (Botão, Menu, Campo, Lista, Cartão,
  Separador, Diálogo). Um só padrão de menu/drop-down (hoje há vários). Uma língua por vez:
  sistema de i18n simples (PT e EN), sem misturas.
- Validação: página de catálogo do kit (`brand/index.html` já existe — passa a mostrar os componentes)
  e verificação de contraste automática.

**T3 · Corrigir defeitos visíveis**
- Os 11 pontos da secção 1, os RAF duplicados (F14), botões sem nome acessível, teclado no mapa.
- Validação: capturas antes/depois em 1440×900, 1280×800 e telemóvel 390×844.

### Fase B — A app nova, mais simples

**T4 · Ecrã do agente sem revólver**
- Chat a toda a altura, cabeçalho com cara, nome, estado e **um** menu.
- À direita, um painel recolhível com **abas com texto**: Alterações · Ficheiros · Terminal ·
  Browser · Ecrã. Só aparecem as que têm conteúdo.
- As definições do agente numa **ficha única** (ideia do plano antigo §3.4): “O Max usa
  Claude Code com Sonnet, no projeto Loja, e pede antes de apagar ficheiros.” Cada parte a negrito é um seletor.
- Sai: revólver, “Nothing open”, os dois “voltar”.

**T5 · Chat e compositor**
- Compositor com 3 controlos visíveis: anexar, modelo (nome real, ex. “Sonnet”), enviar/parar.
  Esforço, modo de aprovação e comandos vão para o menu “+”.
- Passos de trabalho agrupados (“Leu 4 ficheiros · Correu 2 comandos”), aprovações como cartões
  no fio, rascunho guardado se o envio falhar (hoje perde-se — auditoria 7.2).
- Mostrar o custo e o contexto de cada conversa num só indicador.

**T6 · Definições como página normal**
- Lista à esquerda (Geral, Engines e contas, Ligações, Aparência, Dados, Sobre), conteúdo à
  direita. Sem revólver. Abre em Geral.

**T7 · Hoje (o ecrã inicial)**
- Três blocos: **Precisa de ti** (aprovações, perguntas), **Terminado** (resultados com
  “Ver” e “Alterações”), **Resumo** (o que as rotinas encontraram: emails, notícias, PRs).
- É o que torna o Clipy um assistente pessoal e não só um mapa de agentes.

**T8 · Projetos (o workspace)**
- Um projeto = pasta ou repo + agentes atribuídos + quadro de tarefas
  (A fazer → A trabalhar → Para rever → Feito).
- Cada tarefa corre numa **worktree Git própria** (é o padrão do Claude Code, Superset, Orca):
  dois agentes nunca escrevem na mesma pasta; resolve o F09 (Undo que apaga trabalho alheio).
- “Para rever” mostra o diff; botões Aceitar (merge na branch do projeto) / Pedir alterações / Descartar.
- Servidores de dev e emulador Android (já existe `android.ts`) ligados ao projeto, com pré-visualização.

**T9 · Equipa: lista + mapa**
- Lista de agentes (cara, estado, tarefa atual, custo de hoje) como vista principal.
- O mapa de partículas fica como vista alternativa e ecrã “ambiente”, com contraste corrigido
  e menos animação parada (pausar quando nada acontece).

### Fase C — O motor: agentes que trabalham bem e barato

**T10 · Permissões a sério**
- Default passa de Auto para **“Edita sozinho, pergunta o resto”**.
- Auto só em projetos com worktree isolada. Política aplicada pelo servidor, não pelo prompt (F01, F13).

**T11 · Cache e prompt estável** (o maior ganho de custo)
- Hoje o system prompt de cada agente inclui `recentWork`, memória, “About me” e a lista da
  equipa (`runtime.ts:138`). Quando algum muda e o processo é retomado com `--resume`, **o
  prefixo muda e a cache de toda a conversa é perdida** — paga-se o histórico inteiro outra vez.
- Fazer: dividir em **parte fixa** (identidade, ferramentas, regras — igual em todas as
  conversas do agente) e **parte viva** (memória, trabalho recente, hora) enviada como
  mensagem/ferramenta, nunca no prefixo. Ordenar a lista da equipa de forma estável.
  Guardar o hash do prompt fixo e medir `cache_read_input_tokens` / `cache_creation_input_tokens`
  que o Claude Code já reporta no `stream-json`.
- Manter o processo vivo enquanto a cache vale (5 min; avaliar TTL de 1 h para agentes com pausas)
  em vez de o fechar aos 15 min só por memória.
- Validação: painel “Uso” mostra % de cache por agente; meta inicial a definir depois da medição.

**T12 · Modelo certo para cada trabalho**
- Triagem, rotinas que só verificam, resumos e captura de memória → modelo pequeno (Haiku ou
  equivalente na engine do agente; hoje a memória exige sempre Claude — F12).
- Trabalho normal → Sonnet. Planeamento difícil/revisão → Opus, só quando pedido ou escalado.
- **Verificar antes de chamar o modelo**: uma rotina “vê o meu email” primeiro conta mensagens
  novas via API; se não há nada, não gasta tokens.

**T13 · Comunicação entre agentes fiável**
- Pedido entre agentes com contrato: `{objetivo, ficheiros, pronto_quando}` → resposta
  `{feito, ficheiros, falta, evidência}` (hoje é texto livre — `O-QUE-FALTA.md` §1).
- Contexto incremental como no Orbit: só o que é novo, com limite (12 mensagens / 4 KB).
- Fila durável única para pedidos, canais e rotinas (F10, F17), com idempotência para não repetir efeitos.
- Custo por tarefa somado entre todos os agentes que tocaram nela.

**T14 · Memória que se pode ver e corrigir**
- SQLite com FTS5 para pesquisa em conversas e memória (substitui o varrimento de ficheiros).
- Cada facto com origem e “Desfazer”; consentimento claro para a captura automática.

**T15 · Orçamento e uso**
- Limite por dia/semana por agente e por projeto; aviso a 80 %, pausa a 100 %.
- Ler limites reais do plano (já se lê o `rate_limit_event` do Claude).

### Fase D — Assistente pessoal e automações

**T16 · Fontes e conectores**
- Gmail/Outlook, Calendário, GitHub, RSS/notícias, pastas — via MCP, com scopes mínimos e
  só leitura por defeito. Enviar email = sempre aprovação.

**T17 · Rotinas e “heartbeat”**
- Como o OpenClaw: um agente acorda de X em X minutos, lê uma lista curta do que vigiar,
  e só te avisa se houver algo. Combinado com T12 (verificação barata primeiro).
- Rotinas com fuso horário, política para falhas e execuções perdidas.

**T18 · Notificações push**
- Hoje só há notificações com a app aberta. Android: FCM. iPhone (PWA): Web Push.
- Ações na notificação: Aprovar / Recusar / Abrir.

### Fase E — Telemóvel, mais pessoas, distribuição

**T19 · Telemóvel**
- Mesmo modelo: abas Hoje · Projetos · Equipa · Rotinas. Design quase igual ao atual (como pediste),
  mas com os componentes do T2 e as correções F15/F16 (reconexão e limpeza de estado).

**T20 · Várias pessoas**
- Hoje há um só perfil. Passo 1: convidar alguém para um **projeto** com papel (ver / aprovar / editar)
  usando o mesmo emparelhamento de dispositivos. Multiutilizador completo fica para depois.

**T21 · Release e GitHub**
- APK compilada na pipeline, assinatura, testes obrigatórios antes da release (F19),
  CHANGELOG, README com as novas capturas.

## 4. Como vou trabalhar

- Um tópico de cada vez, com pesquisa própria, alterações pequenas e commits descritivos.
- Nada vai para o `main` do GitHub diretamente: cada fase vai numa branch com **pull request**
  para aprovares (o PR não altera o `main` até carregares em *Merge*).
- Testes: `pnpm typecheck`, `pnpm test`, e capturas da app a correr com **dados de teste à parte**
  (`CLIPY_HOME` numa pasta temporária) — os teus agentes reais em `~/.clipy` nunca são tocados.
- Ordem proposta: A (T1–T3) → C (T10–T11, o ganho de custo) → B (T4–T9) → D → E.
  Motivo: segurança e custo primeiro porque o redesign assenta neles; o design novo vem a
  seguir já com o kit (T2) pronto.

## 5. Decisões que são tuas

1. **Ecrã inicial:** “Hoje” (recomendado) ou o mapa como agora?
2. **Língua da app:** só PT, só EN, ou as duas com escolha?
3. **Referências:** disseste “Dots” e “Grokbot” — assumi que te referes a assistentes pessoais
   do tipo OpenClaw (ex-Clawdbot). Se for outro produto, diz-me qual para estudar.
4. **Default de permissões:** “Edita sozinho, pergunta o resto” — ok?

## Fontes

- [Prompt caching — documentação Anthropic](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- [Lessons from building Claude Code: prompt caching is everything](https://claude.com/blog/lessons-from-building-claude-code-prompt-caching-is-everything)
- [Don’t Break the Cache: An Evaluation of Prompt Caching (arXiv 2601.06007)](https://arxiv.org/html/2601.06007)
- [OpenClaw architecture overview](https://ppaolo.substack.com/p/openclaw-system-architecture-overview) · [Lessons from OpenClaw’s architecture](https://dev.to/ialijr/lessons-from-openclaws-architecture-for-agent-builders-1j93)
- [Superset](https://github.com/ihvo/superset) · [Orca](https://betterstack.com/community/guides/ai/orca-ai/) — agentes em paralelo em worktrees com revisão de diff
- Orbit local (`Desktop/orbit-ref`, `PRODUCT.md`) e `docs/ORBIT-ANALISE.md`
