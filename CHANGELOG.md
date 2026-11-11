# Changelog

## v0.3.0 — a app arrumada · 2026-11-11

### Adicionado
- **App para Android** (`android/`): app nativa leve que liga ao teu computador, lembra-se dele e tem página própria quando ele não responde. Instala-se pelo QR em Definições → Telemóvel (o computador serve a APK) e liga-se pelo QR "App Android" (`clipy://pair`). `pnpm android` compila-a.
- **Envios no mapa como enxame de partículas**: saem num leque, seguem a linha com rasto, uma pílula viaja com eles a dizer o que vai lá dentro, e à chegada há anel, faíscas e "recebido". Quem recebe dá uma volta e acende-se.
- **Legenda por baixo de quem fala**: o que o agente está a dizer ou a fazer aparece por baixo do nome, com um indicador de voz na cor dele.
- **Os agentes olham para o rato**: a cabeça e os olhos seguem o cursor; sem rato voltam a olhar em frente.
- **Definições à volta do Clipy** (como o "You" do Orbit): a roda leva-te ao Clipy e as definições giram à volta dele; cada página abre na coluna (Sobre ti, Engines, Chaves, Telemóvel, Aparência, Chat e avisos, Agentes, Uso, Dados, Sobre). Acabou o cartão por cima do mapa.
- **Ícones novos** a partir do clipe em arame: app, barra de tarefas, bandeja, instalador (com imagem lateral e atalhos), favicons, PWA, iPhone e Android; logótipo novo em versão clara e escura.
- **Site novo** na cor da app: título que entra letra a letra, faixas que correm com o scroll, o clipe a passear pelo site, trailer que cresce até ocupar o ecrã.
- Gravações novas da app (duas cenas novas: ferramentas e definições) e a APK do Android nas releases.

### Mudado
- **As definições de um agente abrem no sítio do chat** (Perfil, Engine, Computador, Apps, Aprovações, Rotinas, Memória, Atividade); fechar traz o chat de volta. As ferramentas vivas (browser, ficheiros, editor, comandos, telemóvel) continuam a abrir ao lado.
- **Um só desenho para todos os painéis** (como no Orbit): voltar ao chat, rótulo, valor atual em grande, secções, mosaicos, pílulas, linhas e interruptores. O Perfil deixou de ser uma ficha à parte.
- Estados escolhidos neutros em toda a app; o âmbar ficou só para o que precisa de ti. Ícones do revólver iguais aos dos painéis. Datas em português.
- **As ferramentas vivas ocupam o lugar do agente**, que fica no canto com a cara animada no estado em que está.
- **Procurar** arrumado: resultados agrupados e alinhados.

### Corrigido
- Ecrã de boas-vindas: o clipe ficava por cima do texto e do campo do nome.
- A app instalada não levava os ícones da janela e da bandeja.

## v0.2.0 — a app · 2026-11-10

Primeira versão utilizável de ponta a ponta: mapa, agentes reais, chat, ferramentas e instaladores.

### Adicionado
- **Runtime** com duas engines no teu computador: Claude Code e OpenCode (via ACP), conversas com retoma, aprovações, rotinas, canais e memória.
- **Mapa** de agentes em partículas com ligações retas, navegação por trackpad/pinça/teclas e dados a viajar com etiqueta e receção.
- **Revólver** de sistemas à volta de cada agente: ícone e texto por câmara, ranhura vazia, giro com volta extra e painéis com separadores ao lado.
- **Ferramentas no topo** (como no Orbit): ecrã, ficheiros, editor de texto, comandos, browser e telemóvel Android (via adb).
- **Caixa de escrever** ao estilo do Claude: menu +, ditado, modo, modelo, esforço e anel de contexto e uso.
- **Pedir para ver**: `clipy_show` com `look` abre-te o resultado ou avisa-te.
- Temas com céu animado, definições arrumadas (úteis no Clipy, o resto na roda do canto), introdução em partículas e onboarding.
- **App do telemóvel** (PWA, `phone/`): barra de equipas, canais e mensagens diretas, aprovações, conversa com passos de trabalho, cartões de aprovação e de pergunta, propostas e ficheiros mostrados. Emparelha por QR ou código (uso único, 5 min), uma chave por aparelho que se revoga no computador, só ligada quando o utilizador quer. Funciona na rede de casa ou pelo Tailscale.
- `clipy_ask_user`: o agente faz uma pergunta com opções e espera pela tua resposta, no computador ou no telemóvel.
- **Clipy em arame:** nova abertura e primeiro arranque: as partículas viram um clipe de metal nítido (vetorial), com brilho a correr e olhos que seguem o rato (`brand/mascot/clip-wire.js`, usado na app, no site e no trailer).
- **Site** (`site/`) com vídeos reais da app, personagens vivas e temas que mudam a página, e **trailer** de 1 min em 1080p60 com banda sonora sintetizada (`scripts/render-trailer.mjs`).
- **Gravações** da app real para o README e o site (`scripts/record.mjs`, `scripts/encode.mjs`).
- Instaladores Windows e macOS (CI) e testes do servidor (11), mais um teste de ponta a ponta do telemóvel (`scripts/phone-e2e.mjs`).

## v0.1.0 — marca · 2026-11-10

Primeira versão do Clipy (antes Solar).

### Adicionado
- Nome e conceito **Clipy**: “Agents that stick with you.”
- Logótipo: símbolo do clipe com olhos, wordmark em Bricolage Grotesque e lockups claro e escuro, gerados por código (`brand/scripts/build_logo.py`).
- Ícone de app em SVG, PNG (16–1024 px) e `.ico` para Windows.
- Design tokens (`brand/tokens.css`): cores, tipografia, raios e movimento.
- Mascote vivo: motor de personagens de partículas extraído do protótipo, com 9 formas e 7 estados (`brand/mascot/clipy-particles.js`).
- Livro de marca interativo (`brand/index.html`) e guia (`brand/BRAND.md`).
- Plano de reconstrução (`PLANO.md`) e protótipo de referência (`design/prototype/`).
