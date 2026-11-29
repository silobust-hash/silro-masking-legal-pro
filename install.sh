#!/usr/bin/env bash
# ==============================================================================
# 실로마스킹 Legal Pro v2.3 - 원클릭 통합 설치기 (macOS)
#
# 한 번 실행으로 수행하는 작업:
#   1. Node.js(20+) 경로 자동 탐색 및 검증
#   2. macOS 네이티브 OCR·미디어 헬퍼 및 앱 런처 바이너리 컴파일
#   3. openredaction 코어 엔진 빌드 및 웹 워크벤치 의존성 설치
#   4. 샌드박스 무풍지대(~/.silro-masking/app)로 런타임 동기화 + 화면 프로그램 미리 만들기
#   5. 바탕화면(~/Desktop) 및 응용 프로그램(/Applications)에
#      전용 방패 아이콘이 적용된 '실로마스킹 Legal Pro.app' 설치
#   6. macOS 로그인 시 백그라운드 상시 자동 기동(LaunchAgent) 등록 및 즉시 실행
# ==============================================================================

set -euo pipefail

export PATH="/opt/homebrew/opt/node@22/bin:/opt/homebrew/opt/node@20/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUNTIME_ROOT="$HOME/.silro-masking"
RUNTIME_APP_DIR="$RUNTIME_ROOT/app"
PORT="${LEGAL_PRO_PORT:-3939}"
URL="http://localhost:$PORT/legal-pro"
PLIST_LABEL="com.handong.silro-masking-legal-pro"
PLIST_PATH="$HOME/Library/LaunchAgents/${PLIST_LABEL}.plist"
LOG_DIR="$RUNTIME_ROOT/logs"
CHECK_URL="http://127.0.0.1:$PORT/api/legal-pro/presets"

export NEXT_TELEMETRY_DISABLED=1

cyan()   { printf "\033[1;36m%s\033[0m\n" "$*"; }
green()  { printf "\033[1;32m%s\033[0m\n" "$*"; }
yellow() { printf "\033[1;33m%s\033[0m\n" "$*"; }
red()    { printf "\033[1;31m%s\033[0m\n" "$*" >&2; }

cyan "=================================================================="
cyan "  🛡️ 실로마스킹 Legal Pro - 원클릭 통합 설치 (바탕화면 아이콘 포함)"
cyan "=================================================================="

# 1. Node.js 확인
if ! command -v node >/dev/null 2>&1; then
  red "[오류] Node.js가 설치되어 있지 않습니다."
  red "https://nodejs.org/ 에서 Node.js LTS(20 이상)를 설치한 뒤 다시 실행해 주세요."
  exit 1
fi

NODE_BIN="$(command -v node)"
NODE_DIR="$(dirname "$NODE_BIN")"
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  red "[오류] Node.js 20 이상이 필요합니다. (현재 버전: $(node -v))"
  exit 1
fi
green "✓ Node.js 확인 완료: $(node -v) ($NODE_BIN)"

# 2. 네이티브 바이너리 컴파일 (macOS)
if [ "$(uname -s)" = "Darwin" ] && command -v clang >/dev/null 2>&1; then
  if [ -f "$SCRIPT_DIR/scripts/silro-media-helper.m" ]; then
    cyan "[1/5] macOS 네이티브 Vision OCR · PDF · 영상 헬퍼 컴파일 중..."
    clang -O2 -fobjc-arc -Wno-deprecated-declarations \
      -framework Foundation \
      -framework Vision \
      -framework AppKit \
      -framework PDFKit \
      -framework AVFoundation \
      -framework CoreMedia \
      -framework CoreGraphics \
      -framework ImageIO \
      -framework Speech \
      "$SCRIPT_DIR/scripts/silro-media-helper.m" \
      -o "$SCRIPT_DIR/scripts/silro-media-helper" 2>/dev/null || yellow "  (참고: 미디어 헬퍼 컴파일 생략 - 기존 바이너리 유지)"
  fi

  if [ -f "$SCRIPT_DIR/scripts/silro-launcher.m" ] && [ -d "$SCRIPT_DIR/실로마스킹 Legal Pro.app" ]; then
    cyan "[2/5] macOS 데스크톱 앱 런처 바이너리 컴파일 중..."
    mkdir -p "$SCRIPT_DIR/실로마스킹 Legal Pro.app/Contents/MacOS"
    clang -O2 -fobjc-arc \
      -framework Foundation \
      -framework AppKit \
      "$SCRIPT_DIR/scripts/silro-launcher.m" \
      -o "$SCRIPT_DIR/실로마스킹 Legal Pro.app/Contents/MacOS/silro-launcher"
    chmod +x "$SCRIPT_DIR/실로마스킹 Legal Pro.app/Contents/MacOS/silro-launcher"
  fi
fi

# 3. 코어 엔진 및 사이트 의존성 설치·빌드
cyan "[3/5] 코어 마스킹 엔진 및 워크벤치 빌드 중..."
cd "$SCRIPT_DIR/openredaction-main/packages/core"
if [ ! -d "node_modules" ]; then
  npm install
fi
npm run build

cd "$SCRIPT_DIR/openredaction-main/site"
if [ ! -d "node_modules" ]; then
  npm install
fi

# 4. 런타임 디렉터리(~/.silro-masking/app) 동기화
cyan "[4/5] 로컬 전용 런타임($RUNTIME_APP_DIR) 설치 중..."
mkdir -p "$RUNTIME_APP_DIR" "$LOG_DIR"
chmod 700 "$RUNTIME_ROOT" "$LOG_DIR" 2>/dev/null || true
rsync -a --delete \
  --exclude ".git" \
  --exclude "dist" \
  --exclude "openredaction-main/site/.next" \
  "$SCRIPT_DIR/" "$RUNTIME_APP_DIR/"

# 설치할 때 화면 프로그램을 미리 만들어 둔다 (첫 실행이 바로 열리도록)
cyan "      화면 프로그램 만드는 중 (1~3분, 설치할 때 한 번만)..."
if ! PREPARE_ONLY=1 LEGAL_PRO_REBUILD=1 LEGAL_PRO_PORT="$PORT" bash "$RUNTIME_APP_DIR/start-desktop.sh"; then
  yellow "  (참고: 미리 만들기에 실패했습니다. 첫 실행 때 다시 시도하며, 그때 1~3분 걸릴 수 있습니다)"
fi

# 5. 바탕화면 및 응용 프로그램 폴더에 아이콘(.app) 설치
if [ "$(uname -s)" = "Darwin" ] && [ -d "$SCRIPT_DIR/실로마스킹 Legal Pro.app" ]; then
  cyan "[5/5] 바탕화면 및 응용 프로그램에 '실로마스킹 Legal Pro' 아이콘 설치 중..."
  APP_SRC="$SCRIPT_DIR/실로마스킹 Legal Pro.app"

  # Gatekeeper 격리 속성 해제 및 로컬 서명
  xattr -cr "$APP_SRC" 2>/dev/null || true
  codesign --force --deep --sign - "$APP_SRC" 2>/dev/null || true

  # 바탕화면 설치
  if [ -d "$HOME/Desktop" ]; then
    rm -rf "$HOME/Desktop/실로마스킹 Legal Pro.app"
    cp -R "$APP_SRC" "$HOME/Desktop/실로마스킹 Legal Pro.app"
    xattr -cr "$HOME/Desktop/실로마스킹 Legal Pro.app" 2>/dev/null || true
    green "✓ 바탕화면 아이콘 생성 완료: ~/Desktop/실로마스킹 Legal Pro.app"
  fi

  # /Applications 또는 ~/Applications 설치
  if [ -w "/Applications" ]; then
    rm -rf "/Applications/실로마스킹 Legal Pro.app"
    cp -R "$APP_SRC" "/Applications/실로마스킹 Legal Pro.app"
    xattr -cr "/Applications/실로마스킹 Legal Pro.app" 2>/dev/null || true
    green "✓ 응용 프로그램 설치 완료: /Applications/실로마스킹 Legal Pro.app"
  else
    mkdir -p "$HOME/Applications"
    rm -rf "$HOME/Applications/실로마스킹 Legal Pro.app"
    cp -R "$APP_SRC" "$HOME/Applications/실로마스킹 Legal Pro.app"
    xattr -cr "$HOME/Applications/실로마스킹 Legal Pro.app" 2>/dev/null || true
    green "✓ 응용 프로그램 설치 완료: ~/Applications/실로마스킹 Legal Pro.app"
  fi

  # LaunchAgent 등록 (로그인 시 자동 시작 + 포트 3939 상시 유지)
  mkdir -p "$HOME/Library/LaunchAgents"
  cat > "$PLIST_PATH" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${PLIST_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>${RUNTIME_APP_DIR}/start-desktop.sh</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${RUNTIME_APP_DIR}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>${NODE_DIR}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>NO_OPEN_BROWSER</key>
    <string>1</string>
    <key>LEGAL_PRO_PORT</key>
    <string>${PORT}</string>
    <key>NEXT_TELEMETRY_DISABLED</key>
    <string>1</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${LOG_DIR}/server.stdout.log</string>
  <key>StandardErrorPath</key>
  <string>${LOG_DIR}/server.stderr.log</string>
</dict>
</plist>
EOF

  launchctl bootout "gui/$(id -u)/${PLIST_LABEL}" 2>/dev/null || true
  sleep 1
  launchctl bootstrap "gui/$(id -u)" "$PLIST_PATH" 2>/dev/null || launchctl load -w "$PLIST_PATH" 2>/dev/null || true
  launchctl kickstart -k "gui/$(id -u)/${PLIST_LABEL}" 2>/dev/null || true

  cyan "서버 기동 확인 중 ($URL)..."
  SERVER_READY=0
  for _ in $(seq 1 360); do
    if curl -s -o /dev/null --max-time 2 "$CHECK_URL" 2>/dev/null; then
      SERVER_READY=1
      break
    fi
    sleep 0.5
  done
  if [ "$SERVER_READY" != "1" ]; then
    yellow "  (참고: 아직 준비 중입니다. 1~2분 뒤 바탕화면 아이콘을 눌러 주세요. 기록: $LOG_DIR/server.stderr.log)"
  fi

  if [ "${NO_OPEN_BROWSER:-0}" != "1" ]; then
    open "$URL" 2>/dev/null || true
  fi
fi

echo ""
green "=================================================================="
green "  🎉 실로마스킹 Legal Pro 설치 및 바탕화면 아이콘 생성이 완료되었습니다!"
green "  - 바탕화면의 [실로마스킹 Legal Pro] 아이콘을 더블클릭하면 즉시 열립니다."
green "  - 접속 주소: $URL"
green "=================================================================="
