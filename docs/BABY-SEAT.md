# Baby-seat — permissões sem chat

Os agentes trabalham sozinhos, mas há coisas que não devem fazer sem alguém olhar.
O **baby-seat** é a forma estruturada de pedir: o agente descreve o pedido, o Clipy
decide pelas regras, e só tu és chamado quando é preciso — **pelo cartão de aprovação**,
nunca por mensagens no chat.

Código: [`server/src/babyseat.ts`](../server/src/babyseat.ts) · testes: [`server/test/babyseat-usage.test.ts`](../server/test/babyseat-usage.test.ts)

## O pedido

Todos os agentes têm a ferramenta `clipy_request_permission`:

| campo | o que é |
|---|---|
| `action` | o que quer fazer, numa linha |
| `why` | porque é preciso para a tarefa |
| `impact` | o que muda e o que pode correr mal |
| `reversible` | dá para desfazer por completo |
| `local` | fica neste computador (nada é enviado, publicado, pago, nem mexe em contas) |
| `in_scope` | avaliação do agente sobre a relação com a tarefa. O servidor verifica o âmbito pelos caminhos e pela tarefa registada |
| `paths` | todos os ficheiros e pastas a que vai aceder, quando aplicável |
| `command` | o comando completo, quando aplicável |

O agente fica à espera da resposta: `APPROVED …` ou `NOT APPROVED …`.

## As regras do Clipy

O runtime central aprova pedidos locais, reversíveis e compatíveis com o âmbito que a app consegue verificar.
A pasta configurada para o agente serve de referência para o trabalho local marcado como parte da tarefa.
Para leituras fora dessa pasta, o runtime verifica se o caminho foi indicado pelo utilizador ou
pela Clipy numa delegação registada que parte de uma tarefa do utilizador. Uma delegação posterior só
pode manter ou restringir os caminhos recebidos. Isto cobre a leitura de um repositório atribuído mesmo
quando o pedido indica `in_scope: false`. A verificação resolve ligações e exclui caminhos privados.

Um pedido sensível ou de âmbito por confirmar abre um cartão na conversa do agente, no telemóvel
e na caixa de entrada. Exemplos incluem publicação, mudanças de conta ou credenciais, pagamentos,
ações destrutivas e acesso a pastas privadas. O cartão mostra o motivo e responde ao pedido da
ferramenta. O pedido expira ao fim de 30 minutos ou quando o turno termina.

- Cada decisão do cartão vale para o respetivo pedido.
- No mapa vê-se o pedido a viajar do agente até ao Clipy e a resposta a voltar.
- Tudo fica no registo (Definições → Dados → Registo), com a decisão e quem decidiu.

## Gestão da app pelo Clipy

O Clipy (agente central) pode mudar a própria app com ferramentas
([`server/src/manage.ts`](../server/src/manage.ts)), em vez de te dizer onde clicar:

| ferramenta | sem perguntar | pede-te no cartão |
|---|---|---|
| `clipy_app_state` | ver tudo | — |
| `clipy_update_agent` | nome, papel, frase, forma, cor, equipa, modelo, esforço, instruções, memória, voz | aprovações, "sempre permitido", pasta, apps (MCP), web, falar com outros, engine |
| `clipy_delete_agent` | — | sempre |
| `clipy_update_settings` | tema, letra, tamanho, passos, tecla de envio, sons, avisos, movimento, padrões, arquivo, limite semanal, "sobre ti" | ecrã no telemóvel, repetir em falha, conversas em paralelo, abrir no arranque |
| `clipy_manage_team` | criar, mudar | apagar |
| `clipy_manage_routine` | mudar, correr | criar, apagar |

O acesso do telemóvel e as chaves de API só mudam por ti, nas Definições.
As mudanças a agentes ficam no histórico do agente com **Desfazer**.
