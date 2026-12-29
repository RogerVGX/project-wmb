Unicode true
!addplugindir /x86-unicode "${PLUGINS}"
!include "${ROOT}\node_modules\app-builder-lib\templates\nsis\include\StdUtils.nsh"
!include "LogicLib.nsh"
Name "Project WMB"
Caption "Project WMB"
OutFile "${ROOT}\release\Project-WMB-${VERSION}-x64-portable.exe"
Icon "${ROOT}\assets\wmb.ico"
RequestExecutionLevel user
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Project WMB"
VIAddVersionKey "FileDescription" "Project WMB"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Roger Ramirez"
AutoCloseWindow true
CRCCheck off
SetCompressor zlib
Page instfiles
Var logo
Var child

Function .onGUIInit
  ; Keep a message loop for the bitmap while the section extracts on its worker.
  ; Suppress the installer UI, including the initial frame before HideWindow.
  System::Call 'gdi32::CreateRectRgn(i 0,i 0,i 0,i 0)p.r0'
  System::Call 'user32::SetWindowRgn(p $HWNDPARENT,p r0,i 0)'
  InitPluginsDir
  File /oname=$PLUGINSDIR\logo.bmp "${ROOT}\build-seed\first-frame.bmp"
  System::Call 'user32::LoadImageW(p 0,w "$PLUGINSDIR\logo.bmp",i 0,i 0,i 0,i 16)p.r1'
  StrCmp $1 0 done
  System::Call 'user32::GetSystemMetrics(i 0)i.r2'
  System::Call 'user32::GetSystemMetrics(i 1)i.r3'
  IntOp $2 $2 - 236
  IntOp $2 $2 / 2
  IntOp $3 $3 - 236
  IntOp $3 $3 / 2
  System::Call 'user32::CreateWindowExW(i 0x80,w "STATIC",w "Iniciando Project WMB",i 0x8000000e,i r2,i r3,i 236,i 236,p 0,p 0,p 0,p 0)p.r4'
  StrCmp $4 0 done
  StrCpy $logo $4
  SendMessage $logo 0x172 0 $1
  System::Call 'gdi32::CreateRoundRectRgn(i 0,i 0,i 237,i 237,i 54,i 54)p.r0'
  System::Call 'user32::SetWindowRgn(p r4,p r0,i 0)'
  ShowWindow $logo 5
  System::Call 'user32::UpdateWindow(p r4)'
  CreateDirectory "$PLUGINSDIR\app"
  FileOpen $0 "$PLUGINSDIR\app\.wmb-logo" w
  FileWrite $0 "WMB"
  FileClose $0
done:
FunctionEnd

Section
  HideWindow
  SetOutPath "$PLUGINSDIR\app"
  ; Store the large Electron executable directly so Chromium is ready during the
  ; first seven seconds. Compress the seed, resources, locales and libraries.
  SetCompress off
  File "${ROOT}\release\win-unpacked\Project WMB.exe"
  SetCompress auto
  File /r /x "Project WMB.exe" "${ROOT}\release\win-unpacked\*.*"
  StrCmp $logo "" launch
  ; If the operator closed the logo during extraction, do not open a new window.
  IsWindow $logo +2
    Quit
  System::Call 'kernel32::SetEnvironmentVariable(t,t)i ("WMB_PORTABLE_SPLASH","1").r0'
launch:
  System::Call 'kernel32::SetEnvironmentVariableW(w "PORTABLE_EXECUTABLE_DIR", w "$EXEDIR")'
  System::Call 'kernel32::SetEnvironmentVariableW(w "PORTABLE_EXECUTABLE_FILE", w "$EXEPATH")'
  System::Call 'kernel32::SetEnvironmentVariableW(w "PORTABLE_EXECUTABLE_APP_FILENAME", w "Project WMB")'
  ${StdUtils.GetAllParameters} $R0 0
  ${StdUtils.ExecShellWaitEx} $0 $child "$OUTDIR\Project WMB.exe" "open" "$R0"
  ${If} $0 == "ok"
    ; Disappear only after Chromium has painted its matching frame, or if it exits.
    StrCmp $logo "" waitForExit
    ; StdUtils returns the process handle as hProc:XXXXXXXX (hexadecimal).
    StrCpy $3 $child "" 6
    IntOp $3 0x$3 + 0
    StrCpy $1 0
    ${While} $1 < 1500
      IfFileExists "$OUTDIR\.wmb-ready" handoff
      System::Call 'kernel32::WaitForSingleObject(p r3, i 20)i.r2'
      IntCmp $2 258 0 handoff handoff
      IntOp $1 $1 + 1
    ${EndWhile}
handoff:
    ShowWindow $logo 0
waitForExit:
    ${StdUtils.WaitForProcEx} $0 $child
    SetErrorLevel $0
  ${Else}
    ShowWindow $logo 0
    MessageBox MB_ICONSTOP "No se pudo abrir Project WMB ($0)."
    SetErrorLevel 1
  ${EndIf}
  SetOutPath $EXEDIR
  ; NSIS automatically removes this launch's private plugin directory on exit.
SectionEnd
