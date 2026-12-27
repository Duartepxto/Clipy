# Orbit e Clipy, lado a lado

Estudo de 27 dez 2026. Orbit no commit `0d3cc049` (Apache-2.0, versão 0.1.86 mais o trabalho desse dia),
Clipy 0.9.0. Continua a análise de 18 de novembro ([ORBIT-ANALISE.md](ORBIT-ANALISE.md)), que cobre a
memória e os pedidos entre agentes com mais detalhe.

**Como foi feito.** Li o código dos dois. As falhas do Clipy marcadas "testado" foram reproduzidas com o
servidor verdadeiro do Clipy e o Claude Code verdadeiro (2.1.168 e 2.1.355), ligados a um servidor local
que faz de modelo. O Orbit foi lido, não foi posto a correr. Falta repetir tudo com um modelo real.

> **Estado a 27 dez 2026, ao fim do dia.** O resto deste texto descreve a 0.9.0, antes das mudanças. Os pontos A e B da
> secção 4 estão feitos, e da C também o terminal, os logins guardados, os webhooks e as skills. Ficaram de fora, por
> escolha: várias contas, app nativa de iPhone, mais motores, máquinas virtuais, computadores partilhados e pagamentos.
> Continua por testar com um modelo real: as provas foram feitas com o Claude Code verdadeiro ligado a um servidor que faz de modelo.

## Resposta curta

A arquitetura é a mesma: as duas apps lançam o `claude` do computador, dão-lhe ferramentas próprias por MCP
e guardam equipa, memória e conversas à volta. A inteligência do agente é a do Claude Code nos dois casos.

O Clipy está perto no que se vê (equipa, memória, pedidos, rotinas, telemóvel). Está atrás no que acontece
**durante** um trabalho longo: comandos em segundo plano, perguntas do agente, mensagens a meio e contas do gasto.
É isso que falta para o uso diário, mais do que funções novas.

Tamanho, sem testes: o servidor do Orbit tem cerca de 187 mil linhas e o do Clipy 8 mil. Boa parte da
diferença são motores, máquinas virtuais e pagamentos de que o Clipy não precisa.

## 1. Falhas do Clipy a corrigir primeiro

| # | O que acontece | Prova | Como o Orbit faz |
|---|---|---|---|
| 1 | **O gasto é contado a mais.** O Claude Code manda o total acumulado do processo e o Clipy soma-o como se fosse de cada turno. Estraga o Uso, a barra semanal e o orçamento diário por agente. | Testado: 4 turnos de 100 tokens de entrada ficaram como 100, 200, 300 e 400, ou seja 1000 em vez de 400. Piora com o tamanho da conversa. | Subtrai o total anterior (`turnCostFromRunningTotal`). |
| 2 | **As perguntas do Claude perdem-se.** Em "Edits" (o nível por defeito) aparece um cartão "AskUserQuestion" só com Permitir/Recusar. Ao permitir, o agente recebe "o utilizador não respondeu". | Testado nas duas versões. | Transforma-a num cartão com as opções. |
| 3 | **Trabalho em segundo plano conta como acabado.** O agente deixa um comando a correr, acaba o turno e o Clipy mostra-o livre. | Testado: a Nova respondeu "aviso quando acabar", o pedido ficou "done" e o Max recebeu isso como resultado. O resultado verdadeiro ficou só na conversa da Nova. | O trabalho fica aberto até o comando acabar; o fim acorda o agente e só então responde a quem pediu. |
| 4 | **Um comando em segundo plano com mais de 15 minutos é morto**, porque o Clipy fecha os processos "parados" ao fim desse tempo. | Lido em `scheduleIdle` (`runtime.ts`), não esperei os 15 minutos. | Não fecha a sessão enquanto houver comandos. |
| 5 | **O texto de um subagente aparece como se fosse do agente.** | Testado no 2.1.355. No 2.1.168 só se misturam os passos. | Separa pelo `parent_tool_use_id`. |
| 6 | **"Ready" pode ser mentira.** O Clipy acredita no `claude auth status`, que diz "ligado" mesmo com a sessão expirada. | Testado: `loggedIn: true` e erro 401 em todas as mensagens. | Usa a mesma verificação, mas reconhece a recusa durante o turno. |
| 7 | **Um Claude Code antigo não dá aviso.** Na 2.1.168 as ferramentas do Clipy não vão na primeira mensagem, e um comando que passe o tempo limite é morto. Na 2.1.355 esse comando passa sozinho para segundo plano. | Testado (com o limite encurtado para 5 s). | Sabe a versão mínima de cada opção e oferece a atualização. |

## 2. Como cada parte funciona

| Tema | Orbit | Clipy | Veredito |
|---|---|---|---|
| Arranque do Claude | Só 9 ferramentas nativas, sem os MCP, hooks e CLAUDE.md pessoais | Tudo o que o Claude Code traz, mais a tua configuração | Orbit mais leve: 17 KB de ferramentas contra 47 KB por pedido. O Clipy herda os teus MCP e skills, o que é útil |
| Mensagem a meio do trabalho | Entra no turno que corre | Espera pelo fim, ou interrompe | Atrás. O Claude Code já aceita a mensagem a meio (testado) |
| Comandos longos | Ao fim de 1 minuto passam para segundo plano e acordam o agente | O que o Claude Code fizer, sem acompanhamento | Atrás |
| Conversas em paralelo | 3 por agente, até 10 | 4 no total, até 12 | Equivalente; subir o número do Clipy |
| Dois agentes no mesmo projeto | Regista os ramos de cada um; não encontrei criação automática de worktrees | Tarefa num ramo e pasta próprios, com rever, juntar e descartar | **Clipy à frente** |
| Desfazer ficheiros | Ponto de restauro por turno | Igual | Igual |
| Pedidos entre agentes | Árvore durável, orçamentos, provas, perguntas sobem a quem pediu | Pedidos duráveis, provas, limite de profundidade, sem ciclos | Perto, tirando a falha 3 |
| Falhas e reinícios | Incidentes ao Chief, repete uma vez | Incidentes ao Clipy, repete no máximo 2, retoma a fila | Igual |
| Memória | Caderno, assuntos, arquivo, lembrança automática, arrumação noturna, Desfazer | O mesmo, sem a arrumação noturna | Perto |
| Conversas grandes | Compacta antes de a cache expirar | Só a compactação do próprio Claude Code | Atrás: voltar a uma conversa grande sai mais caro |
| Limite do plano | Lê e pode trocar de conta | Pausa e continua sozinho | Perto |
| Autorizações em automático | Mesmo em Full, tudo passa por uma verificação; apagar o disco é recusado e pagar pergunta sempre | `--dangerously-skip-permissions`: só há verificação se o agente a pedir | **Atrás, e é um risco** |
| Rotinas | Agenda, vigias e webhooks | Agenda e rotinas que verificam antes de gastar | Perto; faltam webhooks |

## 3. Ferramentas que já vêm

| | Orbit | Clipy |
|---|---|---|
| Ferramentas próprias dadas ao agente | 50 no catálogo completo, algumas só para o Chief | 10 para todos e mais 10 só para o Clipy central |
| Ficheiros, comandos, web, subagentes | Do Claude Code | Do Claude Code |
| Browser | Próprio, com 18 ferramentas; entra com logins guardados sem o agente ver a password | `agent-browser`; o login é feito por ti |
| Servidores do projeto (`npm run dev`) | Arranca, lê os registos, abre no browser e fecha | Não tem; o agente usa a linha de comandos |
| Mexer em apps do computador | Sim, também em máquina virtual ou remota | Não; só mostra o ecrã |
| Android | Emuladores e telemóveis | Emulador |
| Painéis | Alterações, ficheiros, browser, terminal, telemóvel, tarefas | Alterações, ficheiros, browser, emulador, trabalho; sem terminal |
| Apps | Procura no registo MCP e propõe | O mesmo, mais cinco prontas: Email, Calendário, GitHub, Notion e pesquisa Brave |
| Skills | Cria, revê e importa de outras apps | Mostra e usa as que já existem |
| Motores | Claude, Codex, OpenCode, Cursor, Grok, Qwen e outros | Claude, Codex e OpenCode |
| Telemóvel | Apps nativas de iPhone e Android | PWA com Permitir/Recusar nos avisos; a app Android instalada ainda não os recebe |

## 4. O que mudar, por ordem

**A. Antes do uso diário**
1. Corrigir as falhas 1 a 7, com um teste para cada uma (o servidor local que faz de modelo serve para isso).
2. Mensagens a meio entram no trabalho que corre.
3. Travão no modo Auto: uma lista curta de comandos sempre recusados e cartão para pagar, publicar e dar acessos.

**B. A seguir, para trabalhar com vários ao mesmo tempo**
4. Arranque mais leve, com escolha por agente de herdar ou não os teus MCP e skills.
5. Servidores de projeto com registos e browser ligados.
6. Compactar conversas grandes antes de a cache expirar.
7. Avisos na app Android instalada.

**C. Quando fizer falta**
8. Terminal na app, logins guardados, webhooks, criar skills, várias contas.

**Não vale a pena copiar:** mais motores, máquinas virtuais, computadores partilhados e pagamentos.
Custam muito a manter e não ajudam no trabalho de uma pessoa com o Claude Code.
