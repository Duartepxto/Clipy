# Changelog

## v0.5.8 — trailer, instalador e gravações novas · 2026-11-16

### Adicionado
- **Trailer novo** (1:16, 1080p), com guião em [docs/TRAILER.md](docs/TRAILER.md): frases soltas, o Clipy de bronze a formar-se debaixo de uma luz, a app a funcionar em capítulos, o telemóvel, "tudo no teu computador" e o fim. **Narração em português de Portugal** com uma voz neural (`scripts/trailer-voice.mjs`), música sintetizada que baixa por baixo da voz. No site, "Ver o trailer" abre-o em ecrã inteiro.
- **Instalador com a cara do Clipy:** boas-vindas e final no escuro da marca, com o Clipy de bronze debaixo de uma luz e textos nossos ("Olá! Vamos instalar o Clipy.", "O Clipy está pronto."), cabeçalho próprio, em português, e ligação para o site no fim. No Mac, a janela do .dmg tem fundo próprio ("Arrasta o Clipy para as Aplicações").

### Mudado
- **Todas as gravações da app são da versão atual** (site e README): mapa, roda, conversa, mostrar, entre agentes, definições, ferramentas, caixa de escrever, telemóvel, temas e a primeira abertura.

## v0.5.7 — A Edição Bronze · 2026-11-16

### Adicionado
- **Site novo, "A Edição Bronze"**, como uma revista: abertura com uma moldura onde o Clipy se forma em partículas e que se abre ao descer; índice fixo com numeração romana; sete capítulos que alternam noite, papel e bronze (A equipa, Conversas, O palco, No bolso, Voz, Privado, Transferir); títulos que entram palavra a palavra; gravações da app em janelas que se endireitam com o scroll; palavras de trabalho a flutuar; o vídeo do telemóvel num telemóvel que roda; números que contam.
- **Vídeo do showcase do telemóvel** (`docs/media/showcase-phone.mp4`), num só take e a funcionar de verdade: intro, ligação com o código, início, separadores, conversa nova com o Clipy e a resposta dele. `scripts/showcase-web.mjs` grava-o outra vez.

### Corrigido
- **No Android, os botões do início e a barra de baixo não respondiam** quando o toque caía no ícone: o efeito de encolher ao carregar cancelava o clique no WebView. Agora escurece em vez de encolher.
- Um toque demorado num botão selecionava o texto e podia abrir uma pesquisa na web; a interface já não é selecionável (as mensagens sim).
- No mapa ficavam etiquetas "quer mostrar-te" de ecrãs antigos para sempre; agora só o que os agentes mostram, e só no último dia.
- Os controlos do mapa (Legenda, zoom, Enquadrar) escondem-se quando um agente está aberto, em vez de ficarem por baixo da roda.
- "1 conversa antiga".

## v0.5.6 — arrumação e pormenores · 2026-11-15

Uma volta por tudo, em [docs/ANALISE.md](docs/ANALISE.md).

### Mudado
- **Telemóvel:** uma só barra de separadores com uma pílula que desliza até ao separador escolhido; as páginas entram a desvanecer sem a barra piscar. Os botões do início deixam de repetir a barra (Falar, Escrever, Ver o ecrã). Estados vazios com o símbolo ("Tudo em dia").
- **Android, primeira vez:** os ecrãs entram e saem de lado (para a frente e para trás) e o indicador de passos no canto desliza entre eles.
- **O logótipo em todo o lado:** barra de cima e página Sobre no computador, Definições no telemóvel, barra do site. Novo `logo-mark.svg` (o símbolo sem fundo).
- O menu … do chat deixa de repetir "Nova conversa" (está no botão + e no seletor).

### Corrigido
- No Android 15 a app ficava por baixo da barra de estado.

## v0.5.5 — bronze e palco · 2026-11-15

### Mudado
- **O Clipy passa a bronze** (logótipo, ícones, intro e site).
- **Intro melhor:** a luz de cima cai no chão numa poça suave, o clipe reflete-se no chão a desvanecer, e as partículas de trás ficam desfocadas (profundidade de campo), como um objeto num palco.
- **Início do telemóvel sem o número grande:** no lugar dele fica o Clipy vivo, em partículas, com a saudação e uma frase sobre o que se passa ("Está tudo calmo", "2 agentes a trabalhar", "Alguém precisa de ti").

## v0.5.4 — o Clipy dourado · 2026-11-15

### Mudado
- **O Clipy passa a dourado:** partículas em ouro, mais escuras atrás e claras à frente. Na intro, uma luz suave vem de cima e revela-o; quando acaba de se formar, uma faixa de luz passa-lhe por cima como um reflexo em metal, e repete-se com calma de vez em quando.
- **Abertura sempre que abres a app**, no computador e no telemóvel: o Clipy forma-se e o nome aparece por baixo; no telemóvel, um toque salta.
- **Ícones e logótipo dourados** em todo o lado (app, instalador, bandeja, favicon, PWA, Android).
- **Site** com o mesmo Clipy dourado e a mesma intro, na página inicial e na da app Android.

## v0.5.3 — o Clipy é feito de partículas · 2026-11-15

### Mudado
- **Intro nova, no telemóvel e no computador:** o Clipy é um volume 3D de partículas à volta do arame do clipe. Começa numa nuvem que se junta devagar a rodar; depois respira e balança em perspetiva, cada ponto na sua pequena órbita, com cintilar e alguns pontos mais brilhantes. Os olhos abrem-se e seguem a inclinação do telemóvel (ou o rato). Um toque manda uma onda pelas partículas. Sem flashes, raios nem rastos.
- **Logótipo e ícones novos:** o clipe desenhado em partículas metálicas (pontos ao longo do arame), sobre um fundo mais escuro e limpo. Vale para a app, o instalador, o favicon, a PWA e o ícone Android; nos tamanhos pequenos fica o traço cheio para se ler.
- Primeiro ecrã do Android mais sóbrio: fundo mais escuro, botão claro, menos brilho.

## v0.5.2 — a app do telemóvel nova · 2026-11-15

### Adicionado
- **Intro de partículas no telemóvel:** acende-se uma luz âmbar, entra pó, um vórtice de partículas leva-as ao desenho do clipe e o arame acende-se por onde aterram; flash, onda de choque, raios de luz a rodar, faíscas em órbita e os olhos abrem-se e seguem a inclinação do telemóvel. Tocar faz o clipe rebentar em faíscas. Na app Android e na app web (iPhone).
- **Primeiro ecrã da app Android refeito:** olá → "Ligar ao computador" → ler o QR (ecrã de câmara próprio, com moldura) ou escrever o código → a ligar. A página já não depende de ficheiros de estilo à parte (aparecia partida).

### Mudado
- **App do telemóvel ao estilo da Revolut:** o teu avatar, pesquisa e definições no topo; um número grande com quem está a trabalhar; botões redondos (Falar, Aprovar, Mostrado, Ecrã); pedidos à tua espera num cartão em destaque; filtros por equipa em pílulas; agentes e canais em cartões arredondados; barra de separadores em baixo (Início, Mostrado, Aprovar, Definições) com títulos grandes em cada página.
- Leitor de QR sem a linha a passar.

## v0.5.1 · 2026-11-15

### Mudado
- **"Sobre ti" saiu da roda das definições** e no lugar dele entra **Rotinas**: o trabalho agendado de todos os agentes num só sítio, com a próxima a correr, correr agora e ligar/desligar. O teu nome e o texto sobre ti passaram para o fundo da página Agentes.
- A roda dentada abre no **Telemóvel** (instalar e ligar a app) em vez de "Sobre ti".

## v0.5.0 — conversas, alterações e o telemóvel a ver tudo · 2026-11-15

### Adicionado
- **Conversas como no Orbit.** O seletor de conversas tem pesquisa, fixadas no topo, quem está a trabalhar e, em cada linha, fixar, mudar o nome e apagar (com confirmação; os ficheiros ficam). O **menu …** do chat junta nova conversa, mudar o nome, fixar, copiar e exportar em Markdown, parar, arquivar e apagar, e atalhos para o perfil, engine, memória, aprovações e atividade do agente. Duplo clique no nome da conversa para o mudar.
- **Outra conversa a trabalhar:** se o mesmo agente estiver ocupado noutra conversa, aparece um aviso por baixo do cabeçalho que te leva lá.
- **"N a trabalhar" na barra de cima:** todas as conversas ativas de todos os agentes, com o que cada um está a fazer, quem precisa de ti, e abrir ou parar.
- **Alterações** (ferramenta nova no topo do chat): que ficheiros o agente mudou, agrupados pelo teu pedido, com o antes e o depois e um clique para abrir o ficheiro.
- **Telemóvel → Mostrado:** galeria de tudo o que os agentes te mostraram (imagens em miniatura, ficheiros, páginas), com filtro por agente e visualizador; os cartões no chat abrem-no.
- **O ecrã do computador ao vivo no telemóvel**, para veres o que os agentes estão a fazer. Desligado por omissão: liga-se em Definições → Telemóvel → Ver o ecrã no telemóvel. É o Electron que fotografa o ecrã (a via que o sistema conhece).
- **Site online** em [duartepxto.github.io/clipy-site](https://duartepxto.github.io/clipy-site/) com uma **página para instalar a app Android** (APK, passos e QR). As transferências públicas ficam em `Duartepxto/clipy-site` (o código continua privado). `scripts/publish-site.mjs` publica tudo.

### Mudado
- **Definições → Telemóvel em três passos:** 1) QR que abre a página da app no site, 2) ligar o acesso, 3) QR para ligar a app a este computador.
- No telemóvel, a lista mostra do que se falou mesmo antes de abrires a conversa, e o chat vazio aponta para conversas com colegas e para o que o agente te mostrou.

### Corrigido
- Criar o emulador falhava no Windows quando o `tar` do Git vinha primeiro no PATH.
- A app do telemóvel podia entrar num ciclo de renderização com listas calculadas (seletor estável, como no computador).

## v0.4.0 — falar, emulador e ligação por QR · 2026-11-13

### Adicionado
- **Chamada de voz com os agentes**, no computador e no telemóvel. Falas, o agente responde em voz alta frase a frase (sem esperar pelo fim), por baixo dele aparece a legenda no mapa e a barra de cima mostra a chamada (com "Desligar"). Pede aprovações e perguntas em voz alta e respondes a falar ("sim", "não", "sempre", ou a opção). Podes silenciar, cortar-lhe a palavra e passar da chamada à conversa sem desligar. O agente responde curto e sem formatação (a transcrição guarda só o que disseste).
  - Android: reconhecimento de voz do próprio telemóvel, sem chaves.
  - Computador: grava, deteta o silêncio e transcreve com uma chave **OpenAI ou Groq** (a Groq tem plano grátis). O Electron não traz reconhecimento de voz próprio; o ditado usa o mesmo caminho.
- **Emulador Android dentro da app**: o ícone do telemóvel no agente abre um emulador (ou um telemóvel por USB). Arranca sem janela, mostra o ecrã a atualizar, deixa tocar e deslizar com o rato, tem Voltar/Início/Recentes/Ligar, escrever texto, **instalar o Clipy** no aparelho e **ligá-lo** a este computador num clique. Se não houver emulador, cria um Pixel 8 com Android 15 (descarrega as ferramentas e o sistema da Google, só quando carregas em "Criar emulador").
- **A app Android lê o QR com a câmara** para se ligar ao computador, sem escrever nada; aceita o QR "App Android" e o do navegador. Pede à Google o reconhecimento de voz e a câmara só quando precisa.
- **Convite no mapa** "Leva os agentes contigo" enquanto não há nenhum telemóvel emparelhado, que abre o QR. **QR no site** para descarregar a app Android.
- A release passa a anexar também `Clipy-Android.apk` (nome fixo, para o QR do site apontar sempre para a última).

### Corrigido
- O painel do telemóvel nunca encontrava o `adb` quando este não estava no PATH (o caso normal no Windows): agora procura o SDK do Android Studio.
- Aprovar por voz, ler erros e pedidos em voz alta e cortar a palavra têm testes (18 no total).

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
