@echo off
setlocal
chcp 65001 >nul
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\install.ps1"
if errorlevel 1 (
  echo.
  echo Installation failed. Please keep this window open and contact support.
  pause
  exit /b 1
)
endlocal
