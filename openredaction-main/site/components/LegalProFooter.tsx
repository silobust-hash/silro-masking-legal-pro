'use client';

import { Shield } from 'lucide-react';

/**
 * 데스크톱 모드 전용 푸터 — 외부 마케팅 링크 제거.
 */
export default function LegalProFooter() {
  return (
    <footer className="border-t border-gray-900 bg-black">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-2.5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11px] text-gray-500">
          <div className="flex items-center gap-2">
            <Shield className="w-3.5 h-3.5 text-amber-400" />
            <span>
              실로마스킹 Legal Pro · 노무사·변호사 전용 한국형 PII 마스킹 데스크톱
            </span>
          </div>
          <div className="flex items-center gap-4">
            <span className="font-mono">로컬 처리 · 외부 전송 없음</span>
            <span className="font-mono">기반: OpenRedaction MIT</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
