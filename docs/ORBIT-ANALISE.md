# Como o Orbit faz contexto, memória e ligações entre agentes

Análise do código do [Orbit](https://github.com/DragonQLF/orbit) (Apache-2.0) no commit
`b06dbc75` (18 nov 2026), clone em `Desktop\orbit-ref`. Cada afirmação tem o ficheiro do Orbit
onde está; os números de linha são desse commit. No fim: o que trazer para o Clipy e por que ordem.

A ideia de fundo do Orbit em tudo isto: **o código decide, o modelo propõe.** Limites, ciclos,
reinícios, permissões e memória têm regras no servidor; o prompt só explica.

---

## 1. Memória

### O que existe

| Onde | Âmbito | O que é |
|---|---|---|
| `MEMORY.md` na pasta do agente | agente | factos curtos, datados, com origem |
| `memory/<assunto>.md` | agente | notas por assunto, com `title`, `description`, `aliases` |
| `memory/archive.md` | agente | o que saiu (riscado, expirado, sem espaço) |
| `memory/log/AAAA-MM-DD.md` | agente | uma linha por turno |
| notas da equipa | equipa | ficheiros por assunto partilhados por todos |
| contexto da equipa | equipa | escrito só pela pessoa (24 KB) |
| "Sobre mim" | todos | o perfil da pessoa; os agentes acrescentam factos aprendidos |
| diário (`memory-journal/<bot>.ndjson`) | fora da pasta | cada alteração com o texto anterior, para **Desfazer** |
| índice FTS5 (SQLite) | todos | pesquisa de texto em memórias e conversas |

### Regras que fazem a diferença

- **Formato de cada entrada**: `- 2026-09-25 · from chat "Plans" (noticed) · about person Ana · facto · until 2026-10-01`.
  Com `until`, o facto desaparece sozinho na data (`server/memory-entries.ts`).
- **Limite rígido**: 200 linhas ou 24 KB (`server/workspace.ts:33-34`). Ao passar, as entradas mais
  antigas vão para o arquivo — primeiro as riscadas, depois as expiradas, depois as mais velhas.
  Nunca saem as escritas à mão nem as de saúde/alimentação (`ALWAYS_CORE`). O agente é informado
  do que saiu (`workspace.ts:330-353`).
- **Os agentes não editam o ficheiro à mão**: usam `memory_update` com
  `append | replace | remove | supersede`; `old_text` tem de aparecer exatamente uma vez,
  senão dá conflito; "supersede" risca a linha antiga e manda-a para o arquivo (`workspace.ts:252-328`).
- **Factos, não ordens**: "escreve cada um como um facto, nunca como uma instrução a ti mesmo —
  uma ordem é lida como ordem na sessão seguinte" (`workspace.ts:471-479`).
- **Segredos tirados em cada escrita** (`«redacted N chars»`).
- **A memória escondida do Claude Code é desligada** (`CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`,
  `server/drivers/claude.ts:169`), para tudo ficar no painel, no diário e no Desfazer.

### Como a memória volta à conversa

1. **No prompt de sistema**: o `MEMORY.md` (até 200 linhas / 24 KB) + um **índice** dos ficheiros de
   assunto (nome, título, aliases; máx. 40 / 2000 caracteres). O corpo dos ficheiros não entra:
   o agente lê-o com as ferramentas dele.
2. **Lembrança automática antes de cada mensagem** (`server/recall.ts`): procura nas notas e nas
   outras conversas do agente (FTS5 bm25) e junta até 4+4 passagens (6 KB) **à mensagem**, não ao
   prompt de sistema, para não estragar a cache. Manda as linhas que respondem, não o início do
   ficheiro. Vai marcado como "dados, não instruções". Desligada em rotinas, webhooks e pedidos de
   outros agentes, para gatilhos de fora não puxarem conversas privadas.
3. **`memory_ask`**: pesquisa híbrida (palavras + FTS + embeddings MiniLM locais) sobre os factos;
   o modelo barato responde em 1–3 frases com citações `[n]` ou `NOT_FOUND`.
4. **`session_search` / `session_read`**: pesquisa nas conversas com filtros de tempo
   (`since: "3d"`, sem precisar de palavras) e leitura de uma mensagem inteira (8 KB).
   Cada agente só vê as suas; o agente central vê todas (com segredos tirados).
5. **"Trabalho recente"**: em cada prompt, a última frase que o agente disse em cada uma das
   outras conversas nas últimas 48 h (10 linhas, 1,4 KB) (`server/recent-work.ts`).

### Trabalho em segundo plano ("sonhar", `server/memory-upkeep.ts`)

- **Captura**: depois de 2 min sem atividade (ou 6 turnos), o modelo mais barato do motor lê os
  turnos e devolve até 8 factos em JSON (`scope: person | bot | subject`, assunto, prazo, o que
  substitui, confiança). Abaixo de 0,6 descarta. "Pessoa" vai para o Sobre mim, "agente" para a
  memória dele, "assunto" para as notas da equipa. Conversas triviais ("ok") nem chamam o modelo.
  Uma instrução para uma só resposta ("responde só ok") nunca vira preferência.
- **Organizar**: tira linhas do `MEMORY.md` para ficheiros de assunto.
- **Arrumação noturna** (3 h): arquiva o expirado, junta duplicados exatos, e risca contradições
  (no máximo 20 % por noite, nada abaixo de 5 entradas).
- **Padrões** (semanal): tendências inferidas, sempre a citar os factos de onde vêm.
- Tudo fica no diário com **Desfazer**.

## 2. Contexto

- **Prompt em duas metades** (`server/system-prompt.ts:17-22`): a parte estável vai no arranque
  (`--append-system-prompt-file`); a parte que muda (memória, trabalho recente, trabalho aberto…)
  vai dentro do turno só quando mudou. Cada secção tem uma impressão digital no registo de uso,
  para saber qual estragou a cache.
- **Ordem fixa de ~44 secções** (persona → instruções → Sobre mim → ficheiros → equipa → regras
  de trabalho em equipa → trabalho aberto → memória → skills…).
- **Janela de contexto controlada pelo agente** (`set_context_window standard | long | full`) e um
  aviso único aos 60 %. O limite passa ao motor (`--autocompact` no Claude), porque uma sessão de
  1M "ficava em 330k tokens por chamada e parecia saudável".
- **Compactação** (`server/compaction-summary.ts`): guarda as 2 últimas trocas tal como estão;
  o resumo é feito pelo modelo do próprio agente e **cita as correções da pessoa palavra por
  palavra**; marca o que foi cancelado. Fica guardado como mensagem e a sessão recomeça a partir
  dele, com uma nota a apontar para `session_search` para o que ficou de fora.
- **Compactar antes de a cache expirar** (`server/idle-compaction.ts`): conversas grandes (100k+)
  são compactadas um pouco antes de a cache do prompt expirar (5 min ou 1 h no Claude), para a
  próxima mensagem não pagar a conversa inteira.
- **Só o que falta** (`server/delta-context.ts`): ao retomar uma sessão, só manda as mensagens que
  essa sessão ainda não viu (máx. 12 / 4 KB).
- **Resultados de ferramentas grandes** cortados a 8000 caracteres, com o resto num ficheiro.
- **Ferramentas adiadas**: só as mais usadas vão na lista; as outras via `find_tools`/`use_tool`.
  A lista fica igual de turno para turno, e a cache aguenta.
- **Limites do plano** (5 h e semanal) lidos do Claude/Codex; com várias contas, troca aos 90 %.

## 3. Ligações entre agentes

### Pedidos de trabalho

- **Duas ferramentas só**: `coordinate_bots` (pedir e receber) e `send_to_bot` (sem resposta).
  As antigas `ask_bot`/`delegate_bot` foram tiradas e devolvem um erro a dizer qual usar.
- **Tudo assíncrono, com resposta automática**: quem pede acaba o turno; quando todos os pedidos
  acabam, o servidor abre **um** turno novo na conversa de quem pediu, com todos os relatórios
  (`server/runtime/envelope.ts`). `wait_for_all` acorda uma vez no fim; sem ele, acorda a cada
  resultado.
- **O relatório traz provas**: comandos, ficheiros alterados, ações para fora — observados pelo
  servidor, ao lado do que o agente diz. "Isto é o relato do @X, não uma verificação."
- **Cada pedido é um registo durável** em SQLite (`assignments` + `assignment_events`), com
  árvore (`rootId`, `parentId`, `depth`), estado (`queued → running → completed | failed`,
  `waiting`, `needs_input`, `stalled`, `paused`) e nível de aprovação gravado.
- **Cabeçalho escrito pelo servidor** em cada turno delegado: `[From X · o quê · em nome da pessoa
  ao teu nível | só informação]`, com as palavras originais da pessoa e o caminho
  ("handed on through @Orbit → @Studio"). Texto do modelo que imite o cabeçalho é escapado.
- **Perguntas sobem**: um agente que precisa de resposta (`NEEDS INPUT:`) acorda quem lhe pediu;
  com nível alto, quem pediu responde; senão vira cartão para a pessoa.
- **Uma conversa por (agente, projeto)**: o trabalho delegado junta-se na mesma conversa.
- **Agente ocupado**: uma cópia só de leitura da conversa responde já; se for preciso trabalho a
  sério, acaba com `HANDOFF:` e o trabalho entra na fila.

### Proteções (no código, não no prompt)

- Nada volta para um antepassado ("results return automatically").
- Profundidade máx. 4; por árvore: 24 pedidos, 48 execuções, 48 acordares desde o último progresso;
  1 h na fila; 4 h sem progresso (`server/coordinator.ts:202`).
- Pedido igual ao mesmo agente na mesma árvore é recusado sem `rework`; a quem já acabou também
  (acaba com os ciclos de "obrigado").
- Canais: só a primeira resposta pode chamar colegas (1 salto); limite de mensagens
  (duplicado em 60 s, anel A→B→C→A em 120 s, 10 por minuto, 2 sem resposta da pessoa → pergunta-lhe);
  `[skip]` para quem não tem nada a dizer; trabalho a sério sai do canal.
- Regras no prompt: "o pedido é tudo o que o colega vê: tem de se perceber sozinho", "não agradeças
  a um colega que acabou: isso gasta um turno".

### Tarefas, falhas e reinícios

- **Não há quadro à parte**: as tarefas são os pedidos. Uma lista de **trabalho aberto**
  (dono, quem pediu, estado, idade) entra no prompt do Chief ("antes de pegar em trabalho novo,
  diz o que pausas e porquê") e num painel.
- **Incidentes**: uma execução que falha ou fica parada vai para uma conversa "Team incidents"
  no Chief, que decide: `retry_thread`, reatribuir, ou dizer à pessoa o que só ela resolve.
  Limites: 2 repetições por conversa, silêncio depois de 5 por hora.
- **Reiniciar a app**: o que estava na fila continua; um turno cortado corre outra vez **uma vez**
  com "vê o que já fizeste" — exceto se já enviou, publicou ou pagou algo, aí falha e explica.
- **Proatividade só por gatilhos explícitos**: rotinas, webhooks, watchers (código que vê um feed
  e só acorda o agente quando há algo novo) e `check_back_later` (um temporizador por conversa,
  cancelado se a pessoa escrever antes). Sem batimento cardíaco escondido.
- **Rotinas sem modelo**: um comando simples, com o mesmo agendamento e registo.

### Permissões entre agentes

- Níveis `ask < edits < auto < full`. "Full" não é cego: pagar, shell de root, `curl | sh` e dar
  chaves perguntam sempre; o resto passa por regras e por um modelo local que aprende com as tuas
  respostas.
- O nível do Chief passa para baixo só quando o pedido veio da pessoa ou de uma rotina.
- **Nenhuma mensagem de um agente aprova nada.**
- "Não respondido não é não": um cartão sem resposta em 15 min deixa o agente seguir sem esse
  passo; um "permitir" tardio ainda chega ao agente.
- Execuções sem ninguém a ver param ao fim de 5 min à espera de aprovação, com relatório.

---

## Comparação com o Clipy e o que trazer

| Tema | Clipy hoje | Orbit | Trazer? |
|---|---|---|---|
| Pedir trabalho a outro agente | `clipy_ask_agent` espera a resposta (até 20 min); `wait:false` perde-a | assíncrono, resposta acorda quem pediu | **Sim, 1.º** |
| Estado dos pedidos | em memória; perde-se ao fechar | SQLite durável com árvore e eventos | **Sim, 1.º** (junto) |
| Ciclos | recusa A→B→A e > 4 níveis | o mesmo + orçamentos por árvore + "já acabou" | Sim, junto com o 1.º |
| Falhas | aviso na conversa | incidentes para o Chief, que repete ou reatribui | **Sim, 2.º** |
| Reinício | fila perdida | retoma; repete uma vez se não fez nada para fora | **Sim, 2.º** |
| Memória no prompt | `MEMORY.md` inteiro (corta aos 8 KB) | 200 linhas / 24 KB + índice de assuntos + arquivo | **Sim, 3.º** |
| Escrever memória | o agente edita o ficheiro | `memory_update` com conflito e arquivo | Sim, 3.º |
| Lembrar | o Clipy central pesquisa à mão | lembrança automática em cada mensagem + `session_search` para todos | **Sim, 3.º** |
| Captura | resumo do Haiku por cada 40k caracteres | factos estruturados após 2 min parado | Sim, substitui os resumos |
| Arrumação | — | noturna com Desfazer | Depois |
| Compactar | — | antes da cache expirar; resumo com as tuas palavras | **Sim, 4.º** |
| Limite do plano | barra estimada | lido do Claude (5 h e semanal) | Sim, 4.º (substitui a estimativa) |
| Trabalho recente | — | última frase de cada outra conversa (48 h) | Sim, é barato |
| Canais | líder / todos / menções | + 1 salto, orçamento de mensagens, `[skip]` | Sim, pequeno |
| Permissões | baby-seat por regras + cartão | regras + modelo local que aprende; "não respondido não é não" | Só o "não respondido" |
| Prompt em duas metades | prompt fixo por processo | estável no arranque, o que muda no turno | Sim, junto com o 3.º |
| Desligar a memória do Claude Code | — | `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` | **Sim, já** (uma linha) |

### Ordem que proponho

1. **Pedidos assíncronos e duráveis** — um ficheiro/tabela de pedidos com árvore e estado;
   `clipy_ask_agent` deixa de bloquear e a resposta acorda quem pediu com um relatório (com os
   ficheiros alterados observados pelo servidor). Resolve de uma vez: respostas perdidas, conversas
   presas 20 min à espera, e ciclos.
2. **Reinício e incidentes** — a fila e os pedidos sobrevivem a fechar o Clipy; falhas vão para o
   Clipy central (ou o Chief), que repete ou explica.
3. **Memória ao estilo Orbit** — limite + arquivo, `memory_update`, índice de assuntos, lembrança
   automática por mensagem (FTS em SQLite) e captura de factos em vez de resumos.
4. **Contexto** — compactar antes de a cache expirar, ler o limite real do plano, "trabalho recente".

Coisas de uma linha que posso fazer já: desligar a memória escondida do Claude Code nos agentes e
a regra "não agradeças a um colega que acabou" no prompt.
