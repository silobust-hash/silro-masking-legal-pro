/**
 * 마스킹 이력 조회 API.
 * GET  /api/legal-pro/audit?limit=100        → 최근 N건
 * GET  /api/legal-pro/audit?summary=30       → 마지막 30일 집계
 *
 * 보안: 원문·복구 사전·파일 이름은 저장하지 않으므로 본 API는 건수·시각 같은 메타데이터만 반환.
 * 사무소 PC 외부에서 접근 시 손쉽게 비활성화하려면 LEGAL_PRO_AUDIT_ENABLED=false 환경변수 사용.
 */

import { NextRequest, NextResponse } from 'next/server';
import { readRecentAudits, summarizeAudits } from '@/lib/legal-pro/audit-log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (process.env.LEGAL_PRO_AUDIT_ENABLED === 'false') {
    return NextResponse.json({ error: '이력 로그가 비활성화되어 있습니다.' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const summary = searchParams.get('summary');
  const limit = parseInt(searchParams.get('limit') || '100', 10);

  try {
    if (summary) {
      const days = parseInt(summary, 10) || 30;
      const result = await summarizeAudits(days);
      return NextResponse.json({ days, ...result });
    }
    const entries = await readRecentAudits(Number.isFinite(limit) ? limit : 100);
    return NextResponse.json({ count: entries.length, entries });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? '이력 조회 실패' },
      { status: 500 }
    );
  }
}
