# 쓰인 공개 소프트웨어

실로마스킹 Legal Pro는 아래 공개 소프트웨어 위에 만들었습니다. 각 소프트웨어의 저작권과 라이선스는 해당 저작자에게 있습니다.

## 바탕이 된 프로젝트

| 이름 | 라이선스 | 쓰임 |
| :--- | :--- | :--- |
| [OpenRedaction](https://github.com/sam247/openredaction) | MIT | 가림 엔진의 바탕. `openredaction-main/` 아래에 원본을 고쳐 넣었습니다 (원본 라이선스: `openredaction-main/LICENSE`) |

원본에서 달라진 점: 한국어 규칙(주민등록번호·사업자등록번호·사건번호·한국 이름·상호·주소 등)을 더했고, 원본의 홍보 사이트 페이지와 방문 분석 코드는 뺐습니다(v2.3).

## 함께 설치되는 주요 모듈

| 이름 | 라이선스 | 쓰임 |
| :--- | :--- | :--- |
| Next.js, React | MIT | 화면 프로그램 |
| lucide-react | ISC | 아이콘 |
| Tailwind CSS | MIT | 화면 꾸밈 |
| JSZip | MIT 또는 GPL-3.0 (MIT로 사용) | 워드·한글(hwpx)·엑셀 파일 풀기 |
| mammoth | BSD-2-Clause | 워드 글 읽기 |
| pdf-parse | MIT | PDF 글 읽기 |
| SheetJS Community Edition (xlsx) | Apache-2.0 | 엑셀 읽기 |
| cfb | Apache-2.0 | 옛 한글(.hwp) 파일 읽기 |

전체 목록과 판은 `openredaction-main/package-lock.json`에 있습니다.

## 운영체제 기능

macOS에서는 운영체제의 글자 인식(Vision)·PDF·영상 기능을 불러 씁니다(`scripts/silro-media-helper.m`). 따로 넣은 소프트웨어는 없습니다.

## 선택 기능 (따로 설치했을 때만 씀)

Whisper·mlx-whisper(녹음 받아쓰기), ffmpeg(영상 자막 꺼내기), hwp5txt, kordoc, tesseract.js. 이 프로그램과 함께 나눠 주지 않습니다.
