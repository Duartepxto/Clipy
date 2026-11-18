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
| `in_scope` | faz parte do trabalho que lhe deram, dentro da pasta dele |
| `paths` | (opcional) ficheiros e pastas que toca |
| `command` | (opcional) o comando exato |

O agente fica à espera da resposta: `APPROVED …` ou `NOT APPROVED …`.

## As regras do Clipy

Vêm do desenho original em `~/Clipy/Clipy/BABY-SEAT.md` (agora feito em código, sem chat).
Aprova **sozinho** só quando tudo isto é verdade:

1. `reversible`, `local` e `in_scope` são `true` (omitido conta como `false`);
2. todos os `paths` ficam na pasta do agente ou noutra pasta tua — mas não nas privadas
   (`.ssh`, `.aws`, `.config`, `AppData`, `.claude`, `.clipy`…) nem fora da tua pasta de utilizador;
3. a ação, o impacto e o comando não batem em nada de alto risco:
   apagar em massa (`rm -rf`, `format`…), apagar, publicar/push/deploy/upload, enviar mensagens,
   dinheiro, contas/credenciais/chaves, definições de sistema/segurança/registo,
   drivers/BIOS/partições/reinstalar, instalar software no sistema (`winget`, `npm -g`…;
   dependências do projeto como `npm install x` ou `pip install x` podem),
   produção ou outras pessoas.

Uma resposta tua vale para o mesmo pedido até ao fim dessa conversa: o agente não te volta
a perguntar o mesmo.

Tudo o resto **escala para ti**: aparece um cartão na conversa do agente (e no telemóvel
e na caixa de entrada) com o porquê, o impacto, as flags e a razão da escalada.
Sem resposta em 30 minutos, conta como **não**.

- O cartão não tem "Permitir sempre": cada pedido decide-se sozinho.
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
