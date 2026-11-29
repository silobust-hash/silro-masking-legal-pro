실로마스킹 Legal Pro v{{VERSION}} Windows 전용 배포본 (x64)

설치
1. ZIP 전체를 압축 해제합니다. ZIP 안에서 바로 실행하지 마세요.
2. install-windows.bat를 더블클릭합니다.
3. 부속 모듈 설치와 화면 프로그램 만들기가 끝날 때까지 기다립니다 (처음에는 5~10분). 가림 엔진은 만들어진 상태로 들어 있습니다.
4. 바탕화면의 '실로마스킹 Legal Pro' 아이콘으로 실행합니다.
5. 브라우저가 열리면 문서를 넣습니다. 검은 창(서버 창)은 열어 두고, 끝낼 때 Ctrl+C를 누르거나 창을 닫습니다.

환경과 연결
- Windows x64, Windows PowerShell 5.1 이상. Windows 10/11 사용을 전제로 구성했습니다.
- 공식 Node.js v22.23.4 x64 실행 환경을 포함했습니다. 별도 Node.js 설치나 관리자 권한은 필요하지 않습니다.
- 처음 설치할 때만 부속 모듈을 내려받는 인터넷 연결이 필요합니다.
- 설치 뒤 가리기/되돌리기는 127.0.0.1:3939, 곧 내 컴퓨터 안에서만 처리합니다. 같은 네트워크의 다른 기기는 접속할 수 없습니다.
- 화면에는 바깥 분석 스크립트가 없고, 브라우저 보안 정책으로 바깥 연결을 막았습니다. 사용 통계도 보내지 않습니다.
- 보안 프로그램이나 회사 정책이 스크립트 실행을 막으면 담당자에게 문의하세요. 보안 기능을 끄지 마세요.

지원 범위와 제한
- v2.3 가림/되돌리기 엔진과 화면 프로그램을 담은 Windows 전용 설치 구성입니다.
- 글 붙여넣기, DOCX, HWP, HWPX, XLSX, 글자 PDF 등 문서의 가리기/되돌리기용입니다.
- Mac 전용 글자 인식(Vision), 음성 받아쓰기, 미디어 보조 프로그램은 포함하지 않았습니다.
- 스캔 PDF·사진의 글자 인식, 영상·녹음, 옛 DOC/RTF는 별도 도구 없이는 동작하지 않거나 제한됩니다.
- 이 Windows 전용 배포본은 Windows 실기기에서 설치·실행 검증을 완료하지 않았습니다. 설치가 안 되면 아래 주소로 알려 주세요.

설치 폴더
%LOCALAPPDATA%\SilroMaskingLegalPro\v{{VERSION}}-windows-x64
이전 판(v2.2.0 등)을 설치했다면 새 판을 설치한 뒤 예전 폴더(%LOCALAPPDATA%\SilroMaskingLegalPro\v2.2.0-windows-x64)를 지워도 됩니다. 바탕화면 바로가기는 새 판으로 바뀝니다.
복구 사전은 브라우저 저장소(127.0.0.1:3939)에 있어 그대로 남습니다. 사건 자료와 복구키는 따로 안전하게 보관하세요.
프로그램을 지우려면 실행을 끝낸 뒤 설치 폴더와 바탕화면 바로가기를 지웁니다.

안내: https://silronomu.com/#silro-masking
저장소·문의: https://github.com/silobust-hash/silro-masking-legal-pro
라이선스: LICENSE (MIT), 쓰인 공개 소프트웨어: NOTICE.md, 보안 안내: SECURITY.md
포함 Node.js 원본 및 라이선스: https://nodejs.org/dist/v22.23.4/node-v22.23.4-win-x64.zip (런타임 ZIP 내부 LICENSE 포함)
Node.js ZIP SHA-256: cbc74b5e0982c9dbb41525fd8fb5dcd32fbee237863f7829072f4639a1ce5f20
