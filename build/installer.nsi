Unicode true
!include MUI2.nsh
!include x64.nsh
!include WinVer.nsh
!include FileFunc.nsh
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
LangString OLDPC ${LANG_ENGLISH} "KeyCourier needs 64-bit Windows 10 or 11."
LangString OLDARM ${LANG_ENGLISH} "On a PC with an ARM processor, KeyCourier needs Windows 11."
Function .onInit
  ; Only one installer at a time, because they use the same folders. Windows removes the lock when it ends
  System::Call 'kernel32::CreateMutex(p 0, i 0, t "KeyCourierSetup") p .r1 ?e'
  Pop $R0
  ${If} $R0 = 183 ; it exists already
    Abort
  ${EndIf}
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "$(OLDPC)" /SD IDOK
    Abort
  ${EndIf}
  ; Windows 10 on ARM cannot run 64-bit Intel programs. Windows 11 can
  ${If} ${IsNativeARM64}
  ${AndIfNot} ${AtLeastBuild} 22000
    MessageBox MB_OK|MB_ICONSTOP "$(OLDARM)" /SD IDOK
    Abort
  ${EndIf}
  ; The folder is fixed, so the installer can never empty another folder (for example through /D=)
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${N}"
FunctionEnd
Function un.onInit
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${N}"
FunctionEnd
; /run opens the app again. The app adds it when the user clicks Restart
!macro REOPEN
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/run" $R1
  ${IfNot} ${Errors}
    Exec '"$INSTDIR\${N}.exe"'
  ${EndIf}
!macroend
Function .onInstFailed
  SetOutPath "$TEMP"
  RMDir /r "$INSTDIR.new"
  !insertmacro REOPEN
FunctionEnd
!macro CHECKCLOSED EXE ID
  StrCpy $1 0
  again${ID}:
  IfFileExists "${EXE}" 0 free${ID}
  ClearErrors
  FileOpen $0 "${EXE}" a
  IfErrors 0 closeit${ID}
  ; An update without a window waits up to 30 seconds for the app to close
  ${If} ${Silent}
  ${AndIf} $1 < 60
    IntOp $1 $1 + 1
    Sleep 500
    Goto again${ID}
  ${EndIf}
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(BUSY)" /SD IDCANCEL IDRETRY again${ID}
  Abort
  closeit${ID}:
  FileClose $0
  free${ID}:
!macroend
Section
  ; Unpack beside the app first, so a full disk or a computer that is turned off leaves the old version in place
  RMDir /r "$INSTDIR.new"
  ClearErrors
  SetOutPath "$INSTDIR.new"
  File /r "${APP}/*"
  WriteUninstaller "$INSTDIR.new\Uninstall.exe"
  SetOutPath "$TEMP" ; a folder in use cannot be renamed
  ${If} ${Errors}
    Abort
  ${EndIf}
  !insertmacro CHECKCLOSED "$INSTDIR\${N}.exe" new
  !insertmacro CHECKCLOSED "$LOCALAPPDATA\Programs\${OLD}\${OLD}.exe" old
  ${If} ${FileExists} "$INSTDIR\*.*"
    RMDir /r "$INSTDIR.old"
    ClearErrors
    Rename "$INSTDIR" "$INSTDIR.old"
    ${If} ${Errors}
      MessageBox MB_OK|MB_ICONEXCLAMATION "$(BUSY)" /SD IDOK
      Abort
    ${EndIf}
  ${EndIf}
  ClearErrors
  Rename "$INSTDIR.new" "$INSTDIR"
  ${If} ${Errors}
    Rename "$INSTDIR.old" "$INSTDIR"
    Abort
  ${EndIf}
  RMDir /r "$INSTDIR.old"
  SetOutPath "$INSTDIR"
  CreateShortCut "$SMPROGRAMS\${N}.lnk" "$INSTDIR\${N}.exe"
  WriteRegStr HKCU "${UK}" "DisplayName" "${N}"
  WriteRegStr HKCU "${UK}" "DisplayVersion" "${V}"
  WriteRegStr HKCU "${UK}" "Publisher" "Patrick"
  WriteRegStr HKCU "${UK}" "DisplayIcon" "$INSTDIR\${N}.exe"
  WriteRegStr HKCU "${UK}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UK}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UK}" "NoModify" 1
  WriteRegDWORD HKCU "${UK}" "NoRepair" 1
  ; Remove the old app last, so there is always one that works. Its saved servers in %APPDATA% stay, so KeyCourier can copy them
  RMDir /r "$LOCALAPPDATA\Programs\${OLD}"
  Delete "$SMPROGRAMS\${OLD}.lnk"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SSHtilserver"
  ${If} ${Silent}
    !insertmacro REOPEN
  ${EndIf}
SectionEnd
Section Uninstall
  !insertmacro CHECKCLOSED "$INSTDIR\${N}.exe" new
  RMDir /r "$INSTDIR"
  RMDir /r "$INSTDIR.new"
  RMDir /r "$INSTDIR.old"
  RMDir /r "$LOCALAPPDATA\${N}\update" ; downloaded updates
  RMDir "$LOCALAPPDATA\${N}"
  Delete "$SMPROGRAMS\${N}.lnk"
  DeleteRegKey HKCU "${UK}"
SectionEnd
