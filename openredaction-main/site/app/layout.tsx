import type { Metadata } from 'next';
import './globals.css';

/**
 * 실로마스킹 Legal Pro는 이 컴퓨터 안에서만 도는 프로그램이다.
 * 바깥 분석·광고·글꼴 스크립트를 넣지 않는다. (브라우저도 next.config.js의 보안 정책으로 바깥 연결을 막는다)
 */
export const metadata: Metadata = {
  title: '실로마스킹 Legal Pro',
  description: '문서·사진·녹음에서 개인정보를 가리고, AI 작업 뒤 실제 이름으로 되돌리는 로컬 프로그램',
  robots: { index: false, follow: false }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
