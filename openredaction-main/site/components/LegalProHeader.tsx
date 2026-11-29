'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Shield, BookOpen } from 'lucide-react';

/**
 * 데스크톱 모드 전용 헤더 — OpenRedaction 마케팅 메뉴 제거.
 * 로컬 도구 사용자(노무사·변호사)에게 필요한 항목만 노출.
 */
export default function LegalProHeader() {
  const [alive, setAlive] = useState<boolean | null>(null);

  // 프로그램이 실제로 살아 있는지 주기적으로 확인
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      try {
        const res = await fetch('/api/legal-pro/presets', { cache: 'no-store' });
        if (!stopped) setAlive(res.ok);
      } catch {
        if (!stopped) setAlive(false);
      }
    };
    void check();
    const timer = setInterval(check, 15000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, []);

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-black/95 backdrop-blur border-b border-amber-500/30">
      <nav className="max-w-[1600px] mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between h-12">
          <Link href="/legal-pro" className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-amber-400" />
            <span className="text-base font-bold text-white">
              실로마스킹 <span className="text-amber-400">Legal Pro</span>
            </span>
            <span className="hidden sm:inline-flex ml-1 text-[10px] px-1.5 py-0.5 bg-amber-500/20 text-amber-300 rounded font-mono">
              이 컴퓨터 안에서만 처리 · v{process.env.NEXT_PUBLIC_SILRO_VERSION ?? '2.3.1'}
            </span>
          </Link>

          <div className="flex items-center gap-4 text-xs">
            <a
              href="#guide"
              className="hidden sm:inline-flex items-center gap-1 text-gray-400 hover:text-amber-300 transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              사용 안내
            </a>
            {alive === false ? (
              <span className="inline-flex items-center gap-1 text-xs text-red-300">
                <span className="w-2 h-2 rounded-full bg-red-400" />
                프로그램이 꺼졌습니다 · 실로마스킹을 다시 실행해 주세요
              </span>
            ) : (
              <span className="hidden md:inline-flex items-center gap-1 text-xs text-emerald-400">
                <span className={`w-2 h-2 rounded-full bg-emerald-400 ${alive ? '' : 'animate-pulse'}`} />
                {alive ? '정상 작동 중' : '확인 중…'}
              </span>
            )}
          </div>
        </div>
      </nav>
    </header>
  );
}
