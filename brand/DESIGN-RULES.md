# Regras de design do Clipy

Três listas curtas que seguimos no site, na app e no telemóvel. A fonte são os vídeos
do @charles.unemployed; aqui ficam as regras e onde cada uma está aplicada.

## Menos "slop" (20)

| Regra | No Clipy |
|---|---|
| Apagar etiquetas de enchimento | Sem números nos títulos de secção nem "1 min" nos botões; sem rato de scroll |
| Tirar rótulos redundantes | Os painéis dizem uma vez o que são |
| Mono só onde faz falta | Código e terminal em mono; legendas, etiquetas e nomes em sans (`.kicker`, `.face span`, botão do GitHub) |
| Usar um sistema de design | `brand/tokens.css` e `app/src/themes.css`; as três interfaces partilham-nos |
| Mostrar o produto real | O site só tem gravações da app a funcionar (`scripts/record.mjs`) |
| Ampliar a funcionalidade principal | O clipe no herói, as janelas da app com 1,5× da coluna de texto |
| Agrupar com espaço | Secções com 80–150 px de respiração; cartões em grelha |
| Títulos específicos | "Tu aprovas o que importa", "Mostram-te o que fizeram" |
| Dar ênfase ao CTA | Um botão claro e cheio por secção; os restantes com contorno |
| Uma cor de acento | Âmbar para ação e "precisa de ti"; o resto neutro |
| Ícones consistentes | Traço de 1,7 px, cantos redondos (`app/src/ui/Icon.tsx`) |
| Raio interior = raio exterior − margem | Cartões de 18 px com blocos interiores de 8 px |
| Melhorar o contraste do texto | `--c-text-3` e `--c-text-4` subidos em todos os temas (≥ 4,5:1 no texto pequeno) |
| Quebrar bem os títulos | `text-wrap: balance` nos títulos e `pretty` nos parágrafos |
| Números tabulares | `font-variant-numeric: tabular-nums` em contadores, horas, custos e códigos |
| Estados de carregamento | Esqueleto na lista do telemóvel enquanto liga ao computador |
| Animar o feedback útil | Pulso verde quando uma aprovação é permitida |

## Animação (20)

| Regra | No Clipy |
|---|---|
| Ease-out nas entradas | `cubic-bezier(.2,.8,.2,1)` em tudo o que entra |
| Menus a 150–250 ms | Menus da caixa de escrever: 180 ms |
| Cascata de 30 ms nas listas | Linhas dos menus, da lista do telemóvel, cartões e caras do site |
| Escala 0,97 ao carregar | Todos os botões (`button:active`) |
| Interruptor estica 12 % | `.switch:active i` |
| Popovers a começar em 0,95 | `pop-in` parte de `scale(.95)` |
| Entrar e sair a partir do gatilho | Os menus nascem no botão que os abriu e voltam para ele |
| Sem ressalto na interface de todos os dias | Removidos os `cubic-bezier` com ressalto; só o giro do revólver, que é a assinatura, mantém um ligeiro |
| Saídas 20 % mais curtas | Menus: entram em 180 ms, saem em 140 ms |
| Pulso para confirmar sucesso | `.confirm-pulse` |

As regras de arcos para objetos em movimento não se aplicam ao mapa: as linhas são retas de propósito.

## Fundos menos planos (22)

Usámos três: **gradientes com grão** (um ruído fino sobre os fundos da app, do telemóvel e do site,
`.grain`), **grelha de planta** (o mapa) e **estrelas** (o céu do tema Noite e do site).
