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
| Quadro de tarefas partilhado | ❌ | hoje o trabalho combina-se em texto livre. Um quadro (tarefa, dono, estado, dependências) que os agentes leem e atualizam por ferramenta evita trabalho duplicado e mostra no mapa quem está bloqueado por quem. |
| Pasta partilhada da equipa | ❌ | cada agente só vê a sua pasta; para passar ficheiros entre agentes tem de pedir permissão fora do âmbito. Uma `Clipy/<equipa>/shared/` dentro do âmbito resolve. |
| Contrato de resposta | 🟡 | quem pede recebe texto livre. Pedir "resposta em JSON com {feito, ficheiros, falta}" torna as passagens fiáveis. |

## 2. Fiabilidade

| | estado | nota |
|---|---|---|
| Erro real em vez de "erro" | ✅ | novo |
| Retomar sessão só com IDs da engine certa | ✅ | novo (era a causa do "só diz erro") |
| Parar e interromper sem aviso de erro falso | ✅ | novo |
| Fila sobrevive a reiniciar o Clipy | ✅ | novo: mensagens na fila voltam à fila, aprovações penduradas expiram, pedidos entre agentes cortados correm outra vez (uma vez), conversas cortadas ficam avisadas. |
| Limite de uso do Claude (5 h e semanal) | 🟡 | a barra semanal é uma estimativa. O stream do Claude Code traz `rate_limit_event`: ler isso dá o estado real, e quando o limite é atingido a app devia pausar a fila e mostrar "volta às 14:00" em vez de falhar turno a turno. |
| Falhas | ✅ | novo: uma falha vai para o Clipy (conversa Incidents), que repete (máx. 2), corrige definições que pode mudar, ou diz-te o que falta. |
| Turno preso | ❌ | um turno sem eventos durante muito tempo (ex.: comando que nunca acaba) não tem timeout. Avisar aos 10 min e oferecer Parar. |
| Retry inteligente | 🟡 | repete uma vez a qualquer erro "transitório". Devia distinguir rate-limit (esperar) de erro de rede (repetir já). |

## 3. Contexto e memória

| | estado | nota |
|---|---|---|
| Memória por agente (`MEMORY.md` + `memory/`) | ✅ | novo, no prompt de cada conversa |
| Resumos automáticos de conversas longas | ✅ | novo, com o Haiku, para `memory/conversations/` |
| Clipy pesquisa e lê o histórico de todos | ✅ | novo: `clipy_search_history`, `clipy_read_thread` |
| Compactar quando o contexto enche | ❌ | o anel de contexto mostra-o, mas nada acontece. Aos ~85 %, mandar `/compact` à engine (ou abrir conversa nova com o resumo). |
| Memória da equipa | ❌ | factos que todos devem saber (o utilizador, projetos) repetem-se em cada `MEMORY.md`. Um `TEAM.md` no prompt de todos resolve. |

## 4. Segurança e desfazer

| | estado | nota |
|---|---|---|
| Aprovações por ferramenta e nível por agente | ✅ | |
| Gestão da app pelo Clipy com cartão no que é arriscado | ✅ | novo |
| Pontos de restauro dos ficheiros | ❌ | eu tenho checkpoints (voltar atrás nas edições). No Clipy, se um agente estraga ficheiros não há "desfazer". Um commit automático (git) da pasta do agente antes de cada turno com edições dá isso quase de graça. |
| Agentes em modo Auto sem rede de segurança | 🟡 | com `approvals: auto` o Claude Code corre com `--dangerously-skip-permissions`, e o baby-seat só funciona se o agente o chamar. Recomendo usar "Edits" por defeito e deixar o Auto só para agentes com pasta isolada. |

## 5. Ver o que se passa

| | estado | nota |
|---|---|---|
| Uso por agente, por modelo e semanal | ✅ | novo (Definições → Uso, `scripts/uso.ps1`) |
| Custo por tarefa | 🟡 | há custo por turno; uma tarefa que passa por 3 agentes não soma. |
| Notificações no telemóvel com a app fechada | ❌ | hoje só com a app aberta. Precisa de push (FCM no Android). |
| Pesquisa nas conversas, na app | ❌ | o servidor já pesquisa (ferramenta do Clipy); falta a caixa de pesquisa na interface. |

## Ordem que eu seguiria

1. ~~Fila e aprovações persistentes~~ — feito, com os pedidos duráveis e os incidentes.
2. Ler `rate_limit_event` e pausar a fila no limite (a barra semanal passa a ser real).
3. Checkpoints git por turno, com "desfazer o que o agente fez".
4. Resposta assíncrona entre agentes e quadro de tarefas.
5. Compactar automaticamente e `TEAM.md`.
