!define DESCRIPTION "Установка браузера Aero"
!include common.nsh
!include MUI2.nsh
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AeroBrowser"
OutFile "..\dist\AeroSetup.exe"
InstallDir "$LOCALAPPDATA\Programs\Aero"
Caption "Установка Aero"
BrandingText "Aero  ${VERSION}    •    Windows x64"
!define MUI_ICON "..\ui\aero.ico"
!define MUI_UNICON "..\ui\aero.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "sakura.bmp"
!define MUI_WELCOMEFINISHPAGE_BITMAP_STRETCH FitControl
!define MUI_BGCOLOR "F8F9FF"
!define MUI_TEXTCOLOR "242540"
!define MUI_FONT "Segoe UI"
!define MUI_FONTSIZE 9
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Браузер Aero"
!define MUI_WELCOMEPAGE_TEXT "Aero установится для вашей учётной записи Windows.$\r$\n$\r$\nПапка установки$\r$\n$INSTDIR$\r$\n$\r$\nЕсли Aero уже открыт, закройте его перед установкой."
!define MUI_WELCOMEPAGE_NEXTBUTTON "Установить"
!insertmacro MUI_PAGE_WELCOME
!define MUI_INSTFILESPAGE_PROGRESSBAR smooth
!define MUI_PAGE_HEADER_TEXT "Установка Aero"
!define MUI_PAGE_HEADER_SUBTEXT "Распаковываем браузер и рисованные фоны."
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "Aero готов к работе"
!define MUI_FINISHPAGE_TEXT "Выберите фон и цвет темы кнопкой «Настроить» на главной странице."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Aero.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Запустить Aero"
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION DesktopLink
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Создать ярлык на рабочем столе"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"

Function DesktopLink
  CreateShortcut "$DESKTOP\Aero.lnk" "$INSTDIR\Aero.exe"
FunctionEnd

Section "Aero"
  SetOutPath "$INSTDIR"
  File /r "..\dist\Aero-win32-x64\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Aero.lnk" "$INSTDIR\Aero.exe"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "Aero"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "Aero"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\Aero.exe"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$SMPROGRAMS\Aero.lnk"
  Delete "$DESKTOP\Aero.lnk"
  !include "..\dist\cleanup.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${REGKEY}"
SectionEnd
