; The dark welcome and finish pages use the Clipy character bitmap.
!define MUI_BGCOLOR "0B0A08"
!define MUI_TEXTCOLOR "F3EBDD"

!ifndef BUILD_UNINSTALLER
  !include nsDialogs.nsh

  Var ClipyBrowser
  Var ClipyCodex
  Var ClipyClaude
  Var ClipyOpenCode
  Var ClipyBrowserBox
  Var ClipyCodexBox
  Var ClipyClaudeBox
  Var ClipyOpenCodeBox

  !macro customInit
    StrCpy $ClipyBrowser ${BST_CHECKED}
    StrCpy $ClipyCodex ${BST_UNCHECKED}
    StrCpy $ClipyClaude ${BST_UNCHECKED}
    StrCpy $ClipyOpenCode ${BST_UNCHECKED}
  !macroend

  !macro customWelcomePage
    !define MUI_WELCOMEPAGE_TITLE "Install Clipy"
    !define MUI_WELCOMEPAGE_TEXT "Bring your AI agents together on your computer.$\r$\n$\r$\nSetup also lets you add the Browser and the engines you want to use."
    !insertmacro MUI_PAGE_WELCOME
  !macroend

  !macro customFinishPage
    Function StartApp
      ${if} ${isUpdated}
        StrCpy $1 "--updated"
      ${else}
        StrCpy $1 ""
      ${endif}
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
    FunctionEnd
    !define MUI_FINISHPAGE_RUN
    !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
    !define MUI_FINISHPAGE_TITLE "Clipy is ready"
    !define MUI_FINISHPAGE_TEXT "Open Clipy to set up your agents or connect to a workspace on your other computer."
    !define MUI_FINISHPAGE_LINK "Visit the Clipy website"
    !define MUI_FINISHPAGE_LINK_LOCATION "https://clipy-86f.pages.dev/"
    !define MUI_FINISHPAGE_LINK_COLOR "D29A63"
    !insertmacro MUI_PAGE_FINISH
  !macroend

  !macro customPageAfterChangeDir
    Page custom ClipyToolsPage ClipyToolsLeave

    Function ClipyToolsPage
      !insertmacro MUI_HEADER_TEXT "Choose your tools" "Clipy is always installed. Add the tools you want to use."
      nsDialogs::Create 1018
      Pop $0
      ${If} $0 == error
        Abort
      ${EndIf}

      ${NSD_CreateCheckbox} 0 0u 100% 13u "Browser tools (recommended)"
      Pop $ClipyBrowserBox
      ${NSD_SetState} $ClipyBrowserBox $ClipyBrowser
      ${NSD_CreateLabel} 13u 15u 95% 12u "Lets agents browse inside Clipy using Chrome, Edge or Chromium."
      Pop $0

      ${NSD_CreateCheckbox} 0 30u 100% 13u "Codex"
      Pop $ClipyCodexBox
      ${NSD_SetState} $ClipyCodexBox $ClipyCodex
      ${NSD_CreateLabel} 13u 43u 95% 12u "Use agents with your ChatGPT account."
      Pop $0

      ${NSD_CreateCheckbox} 0 60u 100% 13u "Claude Code"
      Pop $ClipyClaudeBox
      ${NSD_SetState} $ClipyClaudeBox $ClipyClaude
      ${NSD_CreateLabel} 13u 73u 95% 12u "Use agents with your Claude account."
      Pop $0

      ${NSD_CreateCheckbox} 0 90u 100% 13u "OpenCode"
      Pop $ClipyOpenCodeBox
      ${NSD_SetState} $ClipyOpenCodeBox $ClipyOpenCode
      ${NSD_CreateLabel} 13u 103u 95% 12u "Use agents with a provider of your choice."
      Pop $0

      ${NSD_CreateLabel} 0 119u 100% 18u "Engines download from npm and need Node.js. Setup adds Node.js LTS through Windows Package Manager when needed. Sign in after setup."
      Pop $0
      nsDialogs::Show
    FunctionEnd

    Function ClipyToolsLeave
      ${NSD_GetState} $ClipyBrowserBox $ClipyBrowser
      ${NSD_GetState} $ClipyCodexBox $ClipyCodex
      ${NSD_GetState} $ClipyClaudeBox $ClipyClaude
      ${NSD_GetState} $ClipyOpenCodeBox $ClipyOpenCode
    FunctionEnd
  !macroend

  !macro customInstall
    ${If} $ClipyBrowser == ${BST_CHECKED}
      DetailPrint "Installing Browser tools"
      SetOutPath "$INSTDIR\resources\optional"
      File "${BUILD_RESOURCES_DIR}\optional\agent-browser.exe"
      File "${BUILD_RESOURCES_DIR}\optional\agent-browser-NOTICE.txt"
      File /oname=agent-browser-LICENSE.txt "${PROJECT_DIR}\..\LICENSE"
      IfFileExists "$PROGRAMFILES64\Google\Chrome\Application\chrome.exe" clipy_browser_ready
      IfFileExists "$PROGRAMFILES32\Google\Chrome\Application\chrome.exe" clipy_browser_ready
      IfFileExists "$LOCALAPPDATA\Google\Chrome\Application\chrome.exe" clipy_browser_ready
      IfFileExists "$PROGRAMFILES64\Microsoft\Edge\Application\msedge.exe" clipy_browser_ready
      IfFileExists "$PROGRAMFILES32\Microsoft\Edge\Application\msedge.exe" clipy_browser_ready
      IfFileExists "$LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe" clipy_browser_ready
      DetailPrint "Installing Chromium for Browser tools"
      nsExec::ExecToLog '"$INSTDIR\resources\optional\agent-browser.exe" install'
      Pop $R2
      ${If} $R2 != "0"
        DetailPrint "Chromium setup failed. Install Chrome or Edge to use the Clipy Browser."
        IfSilent +2 0
        MessageBox MB_OK|MB_ICONEXCLAMATION "Clipy installed, but Chromium could not be added. Install Chrome or Edge to use the Browser."
      ${EndIf}
      clipy_browser_ready:
    ${EndIf}
    StrCpy $R1 ""
    ${If} $ClipyCodex == ${BST_CHECKED}
      StrCpy $R1 "$R1 -Codex"
    ${EndIf}
    ${If} $ClipyClaude == ${BST_CHECKED}
      StrCpy $R1 "$R1 -Claude"
    ${EndIf}
    ${If} $ClipyOpenCode == ${BST_CHECKED}
      StrCpy $R1 "$R1 -OpenCode"
    ${EndIf}
    ${If} $R1 != ""
      DetailPrint "Installing selected agent engines"
      SetDetailsView show
      InitPluginsDir
      SetOutPath "$PLUGINSDIR"
      File "${BUILD_RESOURCES_DIR}\install-engines.ps1"
      nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\install-engines.ps1"$R1'
      Pop $R2
      ${If} $R2 != "0"
        DetailPrint "Some engine installations failed. See the details above."
        IfSilent +2 0
        MessageBox MB_OK|MB_ICONEXCLAMATION "Clipy installed. Some engines could not be installed. Check the setup details and run Setup again to retry."
      ${EndIf}
    ${EndIf}
    SetOutPath "$INSTDIR"
  !macroend
!endif
