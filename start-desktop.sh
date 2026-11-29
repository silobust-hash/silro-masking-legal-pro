#!/usr/bin/env bash
# 실로마스킹 Legal Pro - 로컬 데스크톱 실행 (macOS / Linux)
#
# 동작:
#   1. macOS 네이티브 미디어 OCR 헬퍼(Vision/PDFKit/AVFoundation) 자동 빌드
#   2. 의존성 설치 (최초 1회 또는 누락 시)
#   3. openredaction core 빌드
#   4. 화면 프로그램을 한 번 만들어 둠(빌드). 소스가 바뀌었을 때만 다시 만든다
#   5. 만들어 둔 프로그램으로 서버 기동 (기본 포트 3939, 이 컴퓨터 안에서만 열림) - 화면이 바로 뜬다
#   6. 브라우저에서 http://localhost:3939/legal-pro 자동 열기
#
# 사용: ./start-desktop.sh 또는 '실로마스킹 Legal Pro 실행.command' 더블클릭
#
# 환경변수:
#   LEGAL_PRO_PORT=3939     포트 바꾸기
#   NO_OPEN_BROWSER=1       브라우저를 자동으로 열지 않음
#   LEGAL_PRO_DEV=1         개발 방식으로 실행 (소스를 고치며 볼 때)
#   LEGAL_PRO_REBUILD=1     무조건 다시 만들기
#   PREPARE_ONLY=1          만들어 두기만 하고 서버는 띄우지 않음 (설치기가 씀)

set -euo pipefail

export PATH="/opt/homebrew/opt/node@22/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"

# 바깥으로 나가는 것을 없앤다: 화면 프로그램 틀(Next.js)의 사용 통계 전송을 끈다
export NEXT_TELEMETRY_DISABLED=1
# 서버는 이 컴퓨터 안(127.0.0.1)에서만 연다. 같은 네트워크의 다른 기기는 접속할 수 없다
BIND_HOST="127.0.0.1"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$SCRIPT_DIR/openredaction-main"
CORE_DIR="$PROJECT_DIR/packages/core"
SITE_DIR="$PROJECT_DIR/site"
HELPER_SRC="$SCRIPT_DIR/scripts/silro-media-helper.m"
HELPER_BIN="$SCRIPT_DIR/scripts/silro-media-helper"
PORT="${LEGAL_PRO_PORT:-3939}"
URL="http://localhost:$PORT/legal-pro"

cyan() { printf "\033[1;36m%s\033[0m\n" "$*"; }
yellow() { printf "\033[1;33m%s\033[0m\n" "$*"; }
red() { printf "\033[1;31m%s\033[0m\n" "$*" >&2; }

cyan "============================================================"
cyan "  실로마스킹 Legal Pro - 데스크톱 워크벤치"
cyan "  문서·사진·녹음에서 개인정보를 가리고, AI 작업 뒤 실제 이름으로 되돌립니다"
cyan "============================================================"

if ! command -v node >/dev/null 2>&1; then
  red "Node.js가 설치돼 있지 않습니다. https://nodejs.org/ 에서 LTS(20+) 설치 후 다시 실행하세요."
  exit 1
fi

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  red "Node.js 20 이상이 필요합니다. 현재 버전: $(node -v)"
  exit 1
fi

if [ ! -d "$PROJECT_DIR" ]; then
  red "openredaction-main 폴더를 찾을 수 없습니다: $PROJECT_DIR"
  exit 1
fi

# 0. macOS 네이티브 Vision OCR / 미디어 헬퍼 빌드
if [ "$(uname -s)" = "Darwin" ] && [ -f "$HELPER_SRC" ] && command -v clang >/dev/null 2>&1; then
  if [ ! -x "$HELPER_BIN" ] || [ "$HELPER_SRC" -nt "$HELPER_BIN" ]; then
    cyan "[0/4] macOS Vision OCR · PDF · 영상 분석 헬퍼 컴파일"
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
      "$HELPER_SRC" -o "$HELPER_BIN" 2>/dev/null || yellow "  (참고: 네이티브 헬퍼 빌드 생략 - 기본 추출기로 대체 작동)"
  fi
fi

# 1. core 의존성 + 빌드
cyan "[1/4] openredaction core 의존성 확인·빌드"
cd "$CORE_DIR"
if [ ! -d "node_modules" ]; then
  yellow "  최초 실행 - npm install 진행 (수 분 소요)"
  npm install
fi
if [ ! -f "dist/index.js" ] || [ "$(find src -newer dist/index.js -print -quit 2>/dev/null)" != "" ]; then
  yellow "  빌드 실행"
  npm run build
fi

# 2. site 의존성
cyan "[2/4] site 의존성 확인"
cd "$SITE_DIR"
if [ ! -d "node_modules" ]; then
  yellow "  최초 실행 - npm install 진행"
  npm install
fi

# 이미 포트 3939에 서버가 떠 있으면 브라우저만 열기
if [ "${PREPARE_ONLY:-0}" != "1" ] && lsof -iTCP:"$PORT" -sTCP:LISTEN -t >/dev/null 2>&1; then
  yellow "이미 포트 $PORT 에서 실로마스킹 서버가 실행 중입니다."
  if [ "${NO_OPEN_BROWSER:-0}" != "1" ] && command -v open >/dev/null 2>&1; then
    open "$URL" 2>/dev/null || true
  fi
  exit 0
fi

# 3. 화면 프로그램 만들어 두기 (소스가 바뀌었을 때만)
RUN_MODE="start"
if [ "${LEGAL_PRO_DEV:-0}" = "1" ]; then
  RUN_MODE="dev"
else
  NEED_BUILD=0
  if [ ! -f ".next/BUILD_ID" ] || [ "${LEGAL_PRO_REBUILD:-0}" = "1" ]; then
    NEED_BUILD=1
  elif [ "$CORE_DIR/dist/index.js" -nt ".next/BUILD_ID" ]; then
    NEED_BUILD=1
  elif [ -n "$(find app lib components public next.config.js package.json tsconfig.json tailwind.config.* postcss.config.* \
      -type f -newer .next/BUILD_ID -not -path 'public/lib/*' -print -quit 2>/dev/null)" ]; then
    NEED_BUILD=1
  fi
  if [ "$NEED_BUILD" = "1" ]; then
    cyan "[3/4] 화면 프로그램 만드는 중 (처음이거나 새 버전일 때만, 1~3분)"
    # 개발 방식이 남긴 임시 파일과 섞이지 않게 비우고 만든다
    rm -rf .next
    if ! npm run build:desktop; then
      yellow "  만들기에 실패해 개발 방식으로 대신 실행합니다. (처음 화면이 조금 늦게 뜹니다)"
      rm -rf .next
      RUN_MODE="dev"
    fi
  fi
fi

if [ "${PREPARE_ONLY:-0}" = "1" ]; then
  cyan "준비 완료 (서버는 띄우지 않았습니다)"
  exit 0
fi

# 4. 서버 기동
cyan "[4/4] 서버 기동 (포트 $PORT)"
yellow "  주소: $URL"
yellow "  끄기: 이 창에서 Ctrl+C"
echo ""

# 백그라운드에서 브라우저 자동 열기 (서버가 실제로 응답할 때까지 최대 60초 기다린 뒤)
if [ "${NO_OPEN_BROWSER:-0}" != "1" ]; then
  (
    for _ in $(seq 1 60); do
      if curl -s -o /dev/null --max-time 2 "http://$BIND_HOST:$PORT/api/legal-pro/presets" 2>/dev/null; then
        break
      fi
      sleep 1
    done
    if command -v open >/dev/null 2>&1; then
      open "$URL" 2>/dev/null || true
    elif command -v xdg-open >/dev/null 2>&1; then
      xdg-open "$URL" 2>/dev/null || true
    fi
  ) &
fi

if [ "$RUN_MODE" = "dev" ]; then
  PORT="$PORT" exec npx next dev -H "$BIND_HOST" -p "$PORT"
fi
PORT="$PORT" exec npx next start -H "$BIND_HOST" -p "$PORT"
