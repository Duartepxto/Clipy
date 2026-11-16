; Clipy's installer: welcome and finish pages in the brand's dark, with our own copy.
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
  !define MUI_WELCOMEPAGE_TITLE "Hi! Let's install Clipy."
  !ifdef MUI_WELCOMEPAGE_TITLE_3LINES
    !undef MUI_WELCOMEPAGE_TITLE_3LINES
  !endif
  !define MUI_WELCOMEPAGE_TITLE_3LINES
  !ifdef MUI_WELCOMEPAGE_TEXT
    !undef MUI_WELCOMEPAGE_TEXT
  !endif
  !define MUI_WELCOMEPAGE_TEXT "Your AI agents, on a map around you.$\r$\n$\r$\nClipy turns the Claude Code and OpenCode you already use into a team that works on your computer, with your accounts. Nothing goes through our servers.$\r$\n$\r$\nClick Next to continue."
  !ifdef MUI_FINISHPAGE_TITLE
    !undef MUI_FINISHPAGE_TITLE
  !endif
  !define MUI_FINISHPAGE_TITLE "Clipy is ready."
  !ifdef MUI_FINISHPAGE_TITLE_3LINES
    !undef MUI_FINISHPAGE_TITLE_3LINES
  !endif
  !define MUI_FINISHPAGE_TITLE_3LINES
  !ifdef MUI_FINISHPAGE_TEXT
    !undef MUI_FINISHPAGE_TEXT
  !endif
  !define MUI_FINISHPAGE_TEXT "Open Clipy and meet your team.$\r$\n$\r$\nTo take your agents on your phone: Settings → Phone."
  !ifdef MUI_FINISHPAGE_LINK
    !undef MUI_FINISHPAGE_LINK
  !endif
  !define MUI_FINISHPAGE_LINK "Visit the Clipy website"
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
  !define MUI_UNWELCOMEPAGE_TITLE "Uninstall Clipy"
  !ifdef MUI_UNWELCOMEPAGE_TEXT
    !undef MUI_UNWELCOMEPAGE_TEXT
  !endif
  !define MUI_UNWELCOMEPAGE_TEXT "Let's remove Clipy from this computer.$\r$\n$\r$\nYour conversations and agents stay in .clipy in your home folder, in case you come back."
!macroend
