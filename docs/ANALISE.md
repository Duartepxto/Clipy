# Análise do Clipy (v0.5.6)

Uma volta por tudo: o que existe, se vale a pena, se está no sítio certo, o que o Orbit faz
de parecido e o que mudou por causa disto. O que ficou para depois está no fim.

## Computador

| Onde | O que tem | Vale a pena? | Sítio certo? | No Orbit |
|---|---|---|---|---|
| Barra de cima | marca, onde estás, "N a trabalhar", Novo, Procurar, Precisa de ti, Definições | sim | sim | igual: atividade e procurar no topo |
| Mapa | equipas à volta do Clipy, envios em partículas, legenda de quem fala | é o produto | sim | o canvas é a app |
| Roda do agente | Perfil, Engine, Computador, Apps, Aprovações, Rotinas, Memória, Atividade | sim | sim: definições do agente vivem na roda | "A bot's own settings live on its ring" |
| Ferramentas do chat | Ecrã, Ficheiros, Editor, Alterações, Comandos, Browser, Telemóvel | sim | sim: ocupam o palco inteiro | "One row of icons… Browser, Changes and Files take the stage" |
| Chat | conversas (procurar, fixar, renomear, apagar, exportar), menu …, outra conversa a trabalhar | sim | sim | thread menu, Active Threads |
| Roda das definições (Tu) | Rotinas, Engines, Chaves, Telemóvel, Aparência, Chat, Agentes, Uso, Dados, Sobre | sim | sim | Settings em páginas |

**Mudou:**
- "Nova conversa" saiu do menu …: já estava no botão + ao lado do nome da conversa e no seletor (três sítios para a mesma coisa). O Orbit também tem um só botão.
- "Sobre ti" saiu da roda e virou parte da página Agentes; no lugar entrou Rotinas (todas, de todos os agentes).
- A marca na barra de cima, na página Sobre e no instalador é o clipe de partículas em bronze.

**Fica como está, de propósito:**
- Os atalhos do menu … para Perfil, Engine, Memória, Aprovações e Atividade repetem a roda, mas a roda esconde-se quando uma ferramenta ocupa o palco; o menu é o caminho nesses momentos.
- Rotinas aparece por agente e no geral: no agente crias e mudas; no geral vês tudo e ligas/desligas.

## Telemóvel

| Onde | O que tem | Vale a pena? | Sítio certo? |
|---|---|---|---|
| Abertura | o Clipy forma-se em partículas sempre que abres a app; um toque salta | sim | sim |
| Início | o Clipy vivo, uma frase sobre o que se passa, Falar / Escrever / Ver o ecrã, pedidos à tua espera, equipas, agentes, canais | sim | sim |
| Mostrado | ecrã ao vivo, tudo o que os agentes te mostraram | sim | separador próprio |
| Aprovar | pedidos e perguntas de todos os agentes | sim | separador próprio |
| Definições | computador ligado, esquecer, adicionar ao ecrã principal | sim | separador próprio |
| Conversa | mensagens, passos, cartões, chamada, conversas | sim | ecrã por cima |

**Mudou:**
- **Ações sem duplicados:** os botões redondos tinham Aprovar e Mostrado, que já estão na barra de baixo. Ficaram Falar, Escrever (abre o Clipy) e Ver o ecrã.
- **Uma só barra de separadores** para as quatro páginas, com uma pílula que desliza até ao separador escolhido (antes cada página desenhava a sua barra e ela piscava ao mudar). As páginas entram a desvanecer e a subir um pouco; a barra fica parada.
- **Sem o número grande** (não tinha significado no Clipy): o Clipy vivo e uma frase ("Está tudo calmo", "2 agentes a trabalhar", "Alguém precisa de ti").
- **Estados vazios com o símbolo** (Aprovar: "Tudo em dia") em vez de uma linha de texto solta.
- **Logótipo** nas Definições e no início (o Clipy vivo).
- Cartões só onde agrupam alguma coisa (pedidos, agentes, canais); o resto é texto e espaço.

## Android (primeira vez)

- Olá → Ligar ao computador → Ler o QR / Escrever o código → A ligar.
- **O indicador de passos (canto superior direito) é um só e desliza** entre passos; os ecrãs entram de lado para a frente e saem para trás (e ao contrário ao voltar). Aparece só depois da intro.
- A câmara tem a moldura e mais nada.
- A app deixa de ficar por baixo da barra de estado no Android 15 (as margens iam para a WebView, que as ignorava).

## Site

- Página inicial e página da app Android com o Clipy em bronze, a mesma intro e o símbolo na barra.
- Transferências públicas em `Duartepxto/clipy-site` (o código continua privado).

## Marca

- Um só desenho em todo o lado: o clipe feito de partículas em bronze, com olhos.
- Gerado por `brand/scripts/build_icons.mjs`: ícone da app, Mac, instalador, bandeja, favicons, PWA, Android, logótipo com o nome e o símbolo sem fundo (`logo-mark.svg`) para a app, o telemóvel e o site.
- Nos tamanhos muito pequenos (≤ 64 px) é o traço cheio, porque os pontos deixam de se ler.

## Para depois

- O site precisa de uma volta maior (secções, ritmo, o trailer) para ficar ao nível da intro.
- Trailer novo com o Clipy em bronze.
- Notificações push no telemóvel e ver o emulador a partir do telemóvel.
- Voz por microfone e a APK num telemóvel real ainda não foram testadas em hardware.
