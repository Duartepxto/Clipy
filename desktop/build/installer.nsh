; O instalador do Clipy: páginas de boas-vindas e final no escuro da marca, com textos nossos.
!macro customHeader
  !ifdef MUI_BGCOLOR
    !undef MUI_BGCOLOR
  !endif
  !define MUI_BGCOLOR "0B0A08"
  !ifdef MUI_TEXTCOLOR
    !undef MUI_TEXTCOLOR
  !endif
  !define MUI_TEXTCOLOR "F3EBDD"
  !ifdef MUI_WELCOMEPAGE_TITLE
    !undef MUI_WELCOMEPAGE_TITLE
  !endif
  !define MUI_WELCOMEPAGE_TITLE "Olá! Vamos instalar o Clipy."
  !ifdef MUI_WELCOMEPAGE_TITLE_3LINES
    !undef MUI_WELCOMEPAGE_TITLE_3LINES
  !endif
  !define MUI_WELCOMEPAGE_TITLE_3LINES
  !ifdef MUI_WELCOMEPAGE_TEXT
    !undef MUI_WELCOMEPAGE_TEXT
  !endif
  !define MUI_WELCOMEPAGE_TEXT "Os teus agentes de IA, num mapa à tua volta.$\r$\n$\r$\nO Clipy junta o Claude Code e o OpenCode que já usas numa equipa que trabalha no teu computador, com as tuas contas. Nada passa por servidores nossos.$\r$\n$\r$\nCarrega em Seguinte para continuar."
  !ifdef MUI_FINISHPAGE_TITLE
    !undef MUI_FINISHPAGE_TITLE
  !endif
  !define MUI_FINISHPAGE_TITLE "O Clipy está pronto."
  !ifdef MUI_FINISHPAGE_TITLE_3LINES
    !undef MUI_FINISHPAGE_TITLE_3LINES
  !endif
  !define MUI_FINISHPAGE_TITLE_3LINES
  !ifdef MUI_FINISHPAGE_TEXT
    !undef MUI_FINISHPAGE_TEXT
  !endif
  !define MUI_FINISHPAGE_TEXT "Abre o Clipy e conhece a tua equipa.$\r$\n$\r$\nPara teres os agentes no telemóvel: Definições → Telemóvel."
  !ifdef MUI_FINISHPAGE_LINK
    !undef MUI_FINISHPAGE_LINK
  !endif
  !define MUI_FINISHPAGE_LINK "Ver o site do Clipy"
  !ifdef MUI_FINISHPAGE_LINK_LOCATION
    !undef MUI_FINISHPAGE_LINK_LOCATION
  !endif
  !define MUI_FINISHPAGE_LINK_LOCATION "https://duartepxto.github.io/clipy-site/"
  !ifdef MUI_FINISHPAGE_LINK_COLOR
    !undef MUI_FINISHPAGE_LINK_COLOR
  !endif
  !define MUI_FINISHPAGE_LINK_COLOR "D29A63"
  !ifdef MUI_UNWELCOMEPAGE_TITLE
    !undef MUI_UNWELCOMEPAGE_TITLE
  !endif
  !define MUI_UNWELCOMEPAGE_TITLE "Desinstalar o Clipy"
  !ifdef MUI_UNWELCOMEPAGE_TEXT
    !undef MUI_UNWELCOMEPAGE_TEXT
  !endif
  !define MUI_UNWELCOMEPAGE_TEXT "Vamos tirar o Clipy deste computador.$\r$\n$\r$\nAs tuas conversas e agentes ficam guardados em .clipy na tua pasta pessoal, para o caso de voltares."
!macroend
