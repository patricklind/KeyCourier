Unicode true
!include MUI2.nsh
!define N "SSH til server"
!define UK "Software\Microsoft\Windows\CurrentVersion\Uninstall\SSHtilserver"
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
!define MUI_ICON "${IKON}"
!define MUI_UNICON "${IKON}"
!define MUI_WELCOMEPAGE_TEXT "$(WTXT)"
!define MUI_FINISHPAGE_TEXT "$(FTXT)"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${N}.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Danish"
LangString WTXT ${LANG_DANISH} "Appen lægger din offentlige SSH-nøgle på en server, så du kan logge ind uden adgangskode. Den private nøgle bliver i din password-app.$\r$\n$\r$\nDu skal bruge:$\r$\n- 64-bit Windows 10 eller 11$\r$\n- 1Password, Bitwarden, KeePassXC, Proton Pass eller Keeper med en SSH-nøgle$\r$\n- Serverens adresse, dit brugernavn og din adgangskode$\r$\n$\r$\nServeren skal køre Linux eller et andet Unix-system."
LangString WTXT ${LANG_ENGLISH} "This app puts your public SSH key on a server, so you can log in without a password. The private key stays in your password manager. The app itself is in Danish.$\r$\n$\r$\nYou need:$\r$\n- 64-bit Windows 10 or 11$\r$\n- 1Password, Bitwarden, KeePassXC, Proton Pass or Keeper with an SSH key$\r$\n- The server's address, your username and your password$\r$\n$\r$\nThe server must run Linux or another Unix system."
LangString FTXT ${LANG_DANISH} "Appen er installeret og ligger i Start-menuen.$\r$\n$\r$\nStartguiden viser, om du mangler at slå SSH-agenten til."
LangString FTXT ${LANG_ENGLISH} "The app is installed. You can find it in the Start menu.$\r$\n$\r$\nThe start page shows whether you still need to turn on the SSH agent."
LangString BUSY ${LANG_DANISH} "Luk SSH til server, og prøv igen."
LangString BUSY ${LANG_ENGLISH} "Close SSH til server and try again."
; Mappen ligger fast, så installeren aldrig kan tømme en anden mappe (fx via /D=)
Function .onInit
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${N}"
FunctionEnd
Function un.onInit
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${N}"
FunctionEnd
!macro CHECKCLOSED
  again:
  IfFileExists "$INSTDIR\${N}.exe" 0 free
  ClearErrors
  FileOpen $0 "$INSTDIR\${N}.exe" a
  IfErrors 0 closeit
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(BUSY)" /SD IDCANCEL IDRETRY again
  Abort
  closeit:
  FileClose $0
  free:
!macroend
Section
  !insertmacro CHECKCLOSED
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
  !insertmacro CHECKCLOSED
  RMDir /r "$INSTDIR"
  Delete "$SMPROGRAMS\${N}.lnk"
  DeleteRegKey HKCU "${UK}"
SectionEnd
