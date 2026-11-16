# Trailer — "A Edição Bronze"

Cerca de 75 segundos, 1920×1080 a 60 imagens por segundo. Narração em português de Portugal
(voz neural, `pt-PT-DuarteNeural`), música sintetizada por baixo que baixa quando a voz fala.
Tudo o que aparece da app são gravações reais (`scripts/record.mjs`, `scripts/showcase-web.mjs`).

Feito por `scripts/render-trailer.mjs` a partir de `site/trailer.html`: cada fotograma é
uma função do tempo, por isso o resultado é sempre igual.

## Guião

| # | Tempo | Imagem | Voz |
|---|---|---|---|
| 1 | 0–7 s | Preto. Pó dourado a flutuar. Surgem frases soltas, em serifa itálica, que se apagam: *dez chats*, *dez separadores*, *nenhum sabe do outro*. | "Hoje tens agentes de IA para tudo. Mas cada um vive no seu separador… e nenhum sabe do outro." |
| 2 | 7–15 s | Uma luz acende-se de cima. As partículas juntam-se num clipe de bronze; os olhos abrem-se. Por baixo, "Clipy". | "Este é o Clipy." |
| 3 | 15–24 s | O mapa da app numa janela que se endireita: equipas, ligações, pedidos a viajar. Título: *Uma equipa, à tua volta.* | "Junta o Claude Code e o OpenCode que já usas numa equipa que vive num mapa à tua volta." |
| 4 | 24–32 s | A conversa: um pedido, os passos, o cartão de aprovação a ser aceite. Título: *Tu pedes. Eles fazem.* | "Pedes uma coisa, vês cada passo, e aprovas só o que importa." |
| 5 | 32–39 s | A roda de sistemas e as ferramentas a ocupar o ecrã. Título: *O palco inteiro.* | "Cada agente tem os seus sistemas: ficheiros, comandos, um browser… até um Android." |
| 6 | 39–46 s | Um agente pede ajuda a outro e mostra o que fez. Título: *Falam entre si.* | "Falam uns com os outros, e mostram-te o que fizeram." |
| 7 | 46–58 s | O telemóvel, a rodar devagar, com a app a funcionar: intro, código, conversa e resposta. Título: *No bolso.* | "E vão contigo. No telemóvel ligas-te com um código e tens a mesma equipa no bolso. Até lhes podes ligar." |
| 8 | 58–65 s | Fundo de papel. Três números grandes a contar: 0 contas, 0 servidores, 100 % teu. Título: *Tudo no teu computador.* | "Tudo no teu computador, com as tuas contas. Sem servidores pelo meio." |
| 9 | 65–75 s | Volta o foco de luz. O Clipy de bronze, o nome, "Agentes que ficam contigo.", "Grátis · Windows, Mac e Android" e o endereço do site. A luz apaga-se. | "Clipy. Agentes que ficam contigo." |

## Som

- **Voz:** cada frase é gerada à parte e colocada no seu tempo; a imagem segue a voz.
- **Música:** pads quentes e um pulso suave (sintetizados), com um acorde a abrir quando o Clipy se forma e outro no fim.
- **Mistura:** a música baixa por baixo da voz (sidechain) e sobe nas pausas.
