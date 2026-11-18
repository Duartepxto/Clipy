# O que uma app de agentes precisa — e onde o Clipy está

Comparação com o que eu (Claude Code) tenho e uso para trabalhar bem, e com o que uma
equipa de agentes precisa para comunicar e não se perder. Estado em 18 nov 2026 (atualizado depois dos pedidos duráveis e dos incidentes).

✅ já existe · 🟡 existe em parte · ❌ falta

## 1. Comunicação entre agentes

| | estado | nota |
|---|---|---|
| Pedir trabalho a outro agente e esperar a resposta | ✅ | `clipy_ask_agent` |
| Canais com vários agentes e `@Nome` | ✅ | |
| Proteção contra ciclos (A→B→A) e cadeias longas | ✅ | novo: recusa ciclos e mais de 4 níveis |
| Permissões estruturadas, sem chat | ✅ | novo: `clipy_request_permission` ([BABY-SEAT.md](BABY-SEAT.md)) |
| Pedido assíncrono com resposta automática | ✅ | novo: `clipy_ask_agent` não bloqueia; a resposta volta sozinha a quem pediu, com o que o servidor viu (comandos, ficheiros). Os pedidos ficam gravados (`requests.ts`). |
| Quadro de tarefas partilhado | 🟡 | como no Orbit, as tarefas são os pedidos: `clipy_open_work` mostra ao Clipy o que está aberto e quem está a trabalhar. Falta um painel na app. |
| Pasta partilhada da equipa | ✅ | novo: `_teams/<Equipa>/shared/` e `TEAM.md` (no prompt de todos; `memory_update` com `notebook: "team"`). |
| Contrato de resposta | 🟡 | quem pede recebe texto livre. Pedir "resposta em JSON com {feito, ficheiros, falta}" torna as passagens fiáveis. |

## 2. Fiabilidade

| | estado | nota |
|---|---|---|
| Erro real em vez de "erro" | ✅ | novo |
| Retomar sessão só com IDs da engine certa | ✅ | novo (era a causa do "só diz erro") |
| Parar e interromper sem aviso de erro falso | ✅ | novo |
| Fila sobrevive a reiniciar o Clipy | ✅ | novo: mensagens na fila voltam à fila, aprovações penduradas expiram, pedidos entre agentes cortados correm outra vez (uma vez), conversas cortadas ficam avisadas. |
| Limite de uso do Claude (5 h e semanal) | ✅ | novo: lido do `rate_limit_event`; no limite a conversa fica em pausa e continua sozinha quando a janela reinicia. |
| Falhas | ✅ | novo: uma falha vai para o Clipy (conversa Incidents), que repete (máx. 2), corrige definições que pode mudar, ou diz-te o que falta. |
| Turno preso | ✅ | novo: aviso aos 10 min sem atividade; aos 45 min o Clipy pára-o e trata como falha. |
| Retry inteligente | ✅ | novo: sobrecarga espera 30 s, rede repete logo, erros definitivos não repetem. |

## 3. Contexto e memória

| | estado | nota |
|---|---|---|
| Memória por agente (`MEMORY.md` + `memory/`) | ✅ | novo, no prompt de cada conversa |
| Resumos automáticos de conversas longas | ✅ | novo, com o Haiku, para `memory/conversations/` |
| Clipy pesquisa e lê o histórico de todos | ✅ | novo: `clipy_search_history`, `clipy_read_thread` |
| Compactar quando o contexto enche | 🟡 | o Claude Code já compacta sozinho; a versão instalada não aceita `--autocompact` para o afinar. |
| Memória da equipa | ✅ | novo: `TEAM.md` por equipa. Também novo: limite + arquivo, `memory_update`, prazos, índice de assuntos, lembrança automática, captura de factos, trabalho recente. |

## 4. Segurança e desfazer

| | estado | nota |
|---|---|---|
| Aprovações por ferramenta e nível por agente | ✅ | |
| Gestão da app pelo Clipy com cartão no que é arriscado | ✅ | novo |
| Pontos de restauro dos ficheiros | ✅ | novo: instantâneo git à parte antes de cada turno; "Changed N files · Undo / Redo" na conversa. |
| Agentes em modo Auto sem rede de segurança | 🟡 | com `approvals: auto` o Claude Code corre com `--dangerously-skip-permissions`, e o baby-seat só funciona se o agente o chamar. Recomendo usar "Edits" por defeito e deixar o Auto só para agentes com pasta isolada. |

## 5. Ver o que se passa

| | estado | nota |
|---|---|---|
| Uso por agente, por modelo e semanal | ✅ | novo (Definições → Uso, `scripts/uso.ps1`) |
| Custo por tarefa | 🟡 | há custo por turno; uma tarefa que passa por 3 agentes não soma. |
| Notificações no telemóvel com a app fechada | ❌ | hoje só com a app aberta. Precisa de push (FCM no Android). |
| Pesquisa nas conversas, na app | ✅ | novo: a paleta (⌘K) procura no texto das mensagens. |

## Ordem que eu seguiria

1. ~~Fila e aprovações persistentes~~ — feito, com os pedidos duráveis e os incidentes.
2. Ler `rate_limit_event` e pausar a fila no limite (a barra semanal passa a ser real).
3. Checkpoints git por turno, com "desfazer o que o agente fez".
4. Resposta assíncrona entre agentes e quadro de tarefas.
5. Compactar automaticamente e `TEAM.md`.
