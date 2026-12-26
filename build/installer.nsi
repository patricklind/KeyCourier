Unicode true
!include MUI2.nsh
!include x64.nsh
!include WinVer.nsh
!define N "KeyCourier"
!define OLD "SSH til server" ; the app's earlier name
!define UK "Software\Microsoft\Windows\CurrentVersion\Uninstall\KeyCourier"
Name "${N}"
ManifestDPIAware true
InstallDir "$LOCALAPPDATA\Programs\${N}"
RequestExecutionLevel user
SetCompressor zlib
VIProductVersion "${V}.0"
VIAddVersionKey "ProductName" "${N}"
VIAddVersionKey "FileDescription" "${N} Setup"
VIAddVersionKey "FileVersion" "${V}"
VIAddVersionKey "LegalCopyright" "Patrick"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_WELCOMEPAGE_TEXT "$(WTXT)"
!define MUI_FINISHPAGE_TEXT "$(FTXT)"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${N}.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
LangString WTXT ${LANG_ENGLISH} "This app puts your public SSH key on a server, so you can log in without a password. The private key stays in your password manager.$\r$\n$\r$\nYou need:$\r$\n- 64-bit Windows 10 or 11$\r$\n- 1Password, Bitwarden, KeePassXC, Proton Pass or Keeper with an SSH key$\r$\n- The server's address, your username and your password$\r$\n$\r$\nThe server must run Linux or another Unix system."
LangString FTXT ${LANG_ENGLISH} "The app is installed. You can find it in the Start menu.$\r$\n$\r$\nThe start page shows whether you still need to turn on the SSH agent."
LangString BUSY ${LANG_ENGLISH} "Close KeyCourier (formerly SSH til server) and try again."
; The folder is fixed, so the installer can never empty another folder (for example through /D=)
LangString OLDPC ${LANG_ENGLISH} "KeyCourier needs 64-bit Windows 10 or 11."
Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "$(OLDPC)" /SD IDOK
    Abort
  ${EndIf}
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${N}"
FunctionEnd
Function un.onInit
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${N}"
FunctionEnd
!macro CHECKCLOSED EXE ID
  again${ID}:
  IfFileExists "${EXE}" 0 free${ID}
  ClearErrors
  FileOpen $0 "${EXE}" a
  IfErrors 0 closeit${ID}
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(BUSY)" /SD IDCANCEL IDRETRY again${ID}
  Abort
  closeit${ID}:
  FileClose $0
  free${ID}:
!macroend
Section
  !insertmacro CHECKCLOSED "$INSTDIR\${N}.exe" new
  !insertmacro CHECKCLOSED "$LOCALAPPDATA\Programs\${OLD}\${OLD}.exe" old
  ; Remove the old app. Its saved servers in %APPDATA% stay, so KeyCourier can copy them
  RMDir /r "$LOCALAPPDATA\Programs\${OLD}"
  Delete "$SMPROGRAMS\${OLD}.lnk"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SSHtilserver"
  RMDir /r "$INSTDIR"
  SetOutPath "$INSTDIR"
  File /r "${APP}/*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$SMPROGRAMS\${N}.lnk" "$INSTDIR\${N}.exe"
  WriteRegStr HKCU "${UK}" "DisplayName" "${N}"
  WriteRegStr HKCU "${UK}" "DisplayVersion" "${V}"
  WriteRegStr HKCU "${UK}" "Publisher" "Patrick"
  WriteRegStr HKCU "${UK}" "DisplayIcon" "$INSTDIR\${N}.exe"
  WriteRegStr HKCU "${UK}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UK}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UK}" "NoModify" 1
  WriteRegDWORD HKCU "${UK}" "NoRepair" 1
SectionEnd
Section Uninstall
  !insertmacro CHECKCLOSED "$INSTDIR\${N}.exe" new
  RMDir /r "$INSTDIR"
  Delete "$SMPROGRAMS\${N}.lnk"
  DeleteRegKey HKCU "${UK}"
SectionEnd
