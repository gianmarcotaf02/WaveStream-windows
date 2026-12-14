Var WaveStreamHadExistingInstall
Var WaveStreamHadDesktopShortcut

!define MUI_PAGE_CUSTOMFUNCTION_SHOW WaveStreamWelcomeShow

!macro NSIS_HOOK_PREINSTALL
  ${If} $WaveStreamHadExistingInstall == ""
    ReadRegStr $0 SHCTX "${UNINSTKEY}" "DisplayVersion"
    ${If} $0 != ""
      StrCpy $WaveStreamHadExistingInstall 1
      IfFileExists "$DESKTOP\${PRODUCTNAME}.lnk" 0 +3
        StrCpy $WaveStreamHadDesktopShortcut 1
        Goto +2
        StrCpy $WaveStreamHadDesktopShortcut 0
    ${Else}
      StrCpy $WaveStreamHadExistingInstall 0
      StrCpy $WaveStreamHadDesktopShortcut 1
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREFINISHPAGE
  Function WaveStreamWelcomeShow
    ReadRegStr $0 SHCTX "${UNINSTKEY}" "DisplayVersion"
    ${If} $0 != ""
      StrCpy $WaveStreamHadExistingInstall 1
      IfFileExists "$DESKTOP\${PRODUCTNAME}.lnk" 0 +3
        StrCpy $WaveStreamHadDesktopShortcut 1
        Goto +2
        StrCpy $WaveStreamHadDesktopShortcut 0
      nsis_tauri_utils::SemverCompare "${VERSION}" $0
      Pop $1
      ${If} $1 = 1
        ; Auto-select option 2 ("Aggiorna WaveStream (consigliato)") when upgrading
        StrCpy $ReinstallPageCheck 2
      ${EndIf}
    ${Else}
      StrCpy $WaveStreamHadExistingInstall 0
      StrCpy $WaveStreamHadDesktopShortcut 1
    ${EndIf}
  FunctionEnd

  !define MUI_PAGE_CUSTOMFUNCTION_SHOW WaveStreamFinishShow
  Function WaveStreamFinishShow
    ${If} $WaveStreamHadExistingInstall = 1
    ${AndIf} $WaveStreamHadDesktopShortcut = 0
      SendMessage $mui.FinishPage.ShowReadme ${BM_SETCHECK} ${BST_UNCHECKED} 0
    ${EndIf}
  FunctionEnd
!macroend
