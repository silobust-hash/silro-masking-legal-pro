import type { Metadata } from 'next';

// 데스크톱 전용 — 마케팅 사이트의 title template, OG 이미지, canonical 등 모두 override.
// title.absolute 사용으로 부모 layout의 ` | OpenRedaction` 접미사 차단.
export const metadata: Metadata = {
  title: {
    absolute: '실로마스킹 Legal Pro · 로컬 데스크톱 모드'
  },
  description:
    '한국형 PII 마스킹 데스크톱. 주민등록번호·사업자번호·법원사건번호·노동위사건번호 등 자동 검출. 사건 카테고리별 프리셋 13종, HWP/HWPX/PDF/DOCX 지원. 외부 전송 없는 로컬 처리.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false }
  },
  alternates: { canonical: null },
  openGraph: { images: [] },
  twitter: { card: 'summary' }
};

export default function LegalProLayout({
  children
}: {
  children: React.ReactNode;
}) {
  return children;
}
