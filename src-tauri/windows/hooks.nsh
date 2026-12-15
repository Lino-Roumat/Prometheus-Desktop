; The app used to be called "CamelAi". After installing Prometheus, quietly
; remove the old CamelAi program files and shortcuts. Chats and settings are
; kept: they live in the app data folder, which this does not touch.
!macro NSIS_HOOK_POSTINSTALL
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CamelAi" "UninstallString"
  StrCmp $0 "" +2 0
    ExecWait '$0 /S'
!macroend
