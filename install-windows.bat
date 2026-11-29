@echo off
chcp 65001 >nul
setlocal EnableExtensions

echo ==================================================================
echo   실로마스킹 Legal Pro - Windows 설치 (바탕화면 바로가기 포함)
echo ==================================================================
echo.

where node >nul 2>nul
if errorlevel 1 goto :no_node

set "ROOT_DIR=%~dp0"

echo [1/2] 프로그램 준비 - 처음에는 5~10분 걸릴 수 있습니다.
set "PREPARE_ONLY=1"
call "%ROOT_DIR%start-desktop.bat"
if errorlevel 1 goto :fail
set "PREPARE_ONLY="

echo [2/2] 바탕화면에 '실로마스킹 Legal Pro' 바로가기 만드는 중...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$WshShell = New-Object -ComObject WScript.Shell; " ^
  "$Desktop = [Environment]::GetFolderPath('Desktop'); " ^
  "$Shortcut = $WshShell.CreateShortcut((Join-Path $Desktop '실로마스킹 Legal Pro.lnk')); " ^
  "$Shortcut.TargetPath = '%ROOT_DIR%start-desktop.bat'; " ^
  "$Shortcut.WorkingDirectory = '%ROOT_DIR%'; " ^
  "$Shortcut.Description = '실로마스킹 Legal Pro 실행'; " ^
  "$Shortcut.Save();"

echo.
echo ==================================================================
echo   설치를 마쳤습니다. 다음부터는 바탕화면의
echo   [실로마스킹 Legal Pro] 바로가기를 더블클릭하세요.
echo ==================================================================
cd /d "%ROOT_DIR%"
call "%ROOT_DIR%start-desktop.bat"
goto :end

:no_node
echo [오류] Node.js가 설치되어 있지 않습니다.
echo        https://nodejs.org/ 에서 LTS 20 이상을 설치한 뒤 다시 실행하세요.
pause
exit /b 1

:fail
echo [오류] 설치를 마치지 못했습니다. 위 내용을 확인한 뒤 다시 실행하세요.
pause
exit /b 1

:end
endlocal
