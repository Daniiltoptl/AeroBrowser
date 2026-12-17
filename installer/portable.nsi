!define DESCRIPTION "Aero — запуск без установки"
!include common.nsh
OutFile "..\dist\Aero.exe"
Caption "Запуск Aero"
BrandingText "Aero  ${VERSION}"
ShowInstDetails nevershow
AutoCloseWindow true
Page instfiles
LoadLanguageFile "${NSISDIR}\Contrib\Language files\Russian.nlf"

Section
  InitPluginsDir
  SetOutPath "$PLUGINSDIR\Aero"
  File /r "..\dist\Aero-win32-x64\*"
  HideWindow
  ClearErrors
  ExecWait '"$OUTDIR\Aero.exe"' $0
  IfErrors 0 +3
    MessageBox MB_ICONSTOP "Не удалось запустить Aero."
    SetErrorLevel 1
  SetOutPath "$TEMP"
SectionEnd
