@echo off
chcp 65001 >nul
REM ============================================================
REM 실로마스킹 Legal Pro - 실행 (Windows)
REM 사용: 이 파일을 더블클릭합니다.
REM
REM 바꿀 수 있는 값 (필요할 때만)
REM   LEGAL_PRO_PORT=3939   쓰는 포트
REM   NO_OPEN_BROWSER=1     브라우저를 자동으로 열지 않음
REM   LEGAL_PRO_DEV=1       개발 방식으로 실행 (느리지만 고친 내용이 바로 반영)
REM   LEGAL_PRO_REBUILD=1   화면 프로그램을 무조건 다시 만듦
REM   PREPARE_ONLY=1        만들기만 하고 서버는 띄우지 않음 (설치기용)
REM ============================================================
setlocal EnableExtensions

set "SCRIPT_DIR=%~dp0"
set "PROJECT_DIR=%SCRIPT_DIR%openredaction-main"
set "CORE_DIR=%PROJECT_DIR%\packages\core"
set "SITE_DIR=%PROJECT_DIR%\site"
if "%LEGAL_PRO_PORT%"=="" (set "PORT=3939") else (set "PORT=%LEGAL_PRO_PORT%")
set "URL=http://localhost:%PORT%/legal-pro"
REM 서버는 이 컴퓨터 안(127.0.0.1)에서만 연다. 같은 네트워크의 다른 기기는 접속할 수 없다
set "BIND_HOST=127.0.0.1"
set "CHECK_URL=http://127.0.0.1:%PORT%/api/legal-pro/presets"
REM 화면 프로그램 틀(Next.js)의 사용 통계 전송을 끈다
set "NEXT_TELEMETRY_DISABLED=1"
set "RUN_MODE=build"
if "%LEGAL_PRO_DEV%"=="1" set "RUN_MODE=dev"

echo ============================================================
echo   실로마스킹 Legal Pro
echo   문서·사진·녹음에서 개인정보를 가리고,
echo   AI 작업 뒤 실제 이름으로 되돌립니다
echo ============================================================

where node >nul 2>&1
if errorlevel 1 goto :no_node
if not exist "%PROJECT_DIR%" goto :no_project

REM 이미 켜져 있으면 브라우저만 연다
if "%PREPARE_ONLY%"=="1" goto :step_core
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 '%CHECK_URL%' | Out-Null; exit 0 } catch { exit 1 }" >nul 2>&1
if not errorlevel 1 goto :already_running

:step_core
echo [1/4] 가리기 엔진 확인
cd /d "%CORE_DIR%"
if exist "node_modules" goto :core_build
echo   처음 실행입니다. 필요한 파일을 내려받습니다. 몇 분 걸립니다.
call npm install
if errorlevel 1 goto :fail_install
:core_build
if exist "dist\index.js" goto :step_site
call npm run build
if errorlevel 1 goto :fail_core

:step_site
echo [2/4] 화면 프로그램 확인
cd /d "%SITE_DIR%"
if exist "node_modules" goto :step_build
echo   처음 실행입니다. 필요한 파일을 내려받습니다. 몇 분 걸립니다.
call npm install
if errorlevel 1 goto :fail_install

:step_build
if "%RUN_MODE%"=="dev" goto :step_run
if "%LEGAL_PRO_REBUILD%"=="1" goto :do_build
if not exist ".next\BUILD_ID" goto :do_build
REM 지난번에 만든 뒤로 바뀐 파일이 있으면 다시 만든다
powershell -NoProfile -Command "$b=(Get-Item '.next\BUILD_ID').LastWriteTime; $n=Get-ChildItem app,lib,components,package.json,next.config.js,tsconfig.json,'..\packages\core\dist\index.js' -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -gt $b } | Select-Object -First 1; if ($n) { exit 1 } else { exit 0 }" >nul 2>&1
if not errorlevel 1 goto :step_run

:do_build
echo [3/4] 화면 프로그램 만드는 중 - 처음이거나 새 버전일 때만, 1~3분
if exist ".next" rmdir /s /q ".next"
call npm run build:desktop
if not errorlevel 1 goto :step_run
echo   만들기에 실패해 개발 방식으로 실행합니다. 조금 느릴 수 있습니다.
if exist ".next" rmdir /s /q ".next"
set "RUN_MODE=dev"

:step_run
if "%PREPARE_ONLY%"=="1" goto :prepared
echo [4/4] 프로그램 시작 - 포트 %PORT%
echo   주소: %URL%
echo   끄려면: 이 창을 닫거나 Ctrl+C
echo   준비되면 브라우저가 자동으로 열립니다.
echo.

REM 서버가 응답하면 브라우저를 연다 (최대 2분 기다림)
if "%NO_OPEN_BROWSER%"=="1" goto :serve
start "" /min powershell -NoProfile -WindowStyle Hidden -Command "for ($i=0; $i -lt 240; $i++) { try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 '%CHECK_URL%' | Out-Null; Start-Process '%URL%'; break } catch { Start-Sleep -Milliseconds 500 } }"

:serve
if "%RUN_MODE%"=="dev" goto :serve_dev
call npx next start -H %BIND_HOST% -p %PORT%
goto :end
:serve_dev
call npx next dev -H %BIND_HOST% -p %PORT%
goto :end

:prepared
echo   준비를 마쳤습니다.
goto :end

:already_running
echo   이미 켜져 있습니다. 브라우저만 엽니다: %URL%
if not "%NO_OPEN_BROWSER%"=="1" start "" "%URL%"
goto :end

:no_node
echo [오류] Node.js가 설치돼 있지 않습니다.
echo        https://nodejs.org/ 에서 LTS 20 이상을 설치한 뒤 다시 실행하세요.
pause
exit /b 1

:no_project
echo [오류] openredaction-main 폴더를 찾을 수 없습니다: %PROJECT_DIR%
echo        압축을 푼 폴더 전체가 그대로 있는지 확인하세요.
pause
exit /b 1

:fail_install
echo [오류] 필요한 파일을 내려받지 못했습니다. 인터넷 연결을 확인하고 다시 실행하세요.
pause
exit /b 1

:fail_core
echo [오류] 가리기 엔진을 만들지 못했습니다. 위 오류 내용을 담당자에게 보내 주세요.
pause
exit /b 1

:end
endlocal
exit /b 0
