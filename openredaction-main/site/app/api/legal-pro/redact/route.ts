import { NextRequest, NextResponse } from 'next/server';
import { redactText, SUPPORTED_MODES } from '@/lib/legal-pro/redactor';
import { appendAudit } from '@/lib/legal-pro/audit-log';
import type { RedactionMode } from 'openredaction';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_TEXT_BYTES = 25 * 1024 * 1024; // 25MB

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const text = typeof body?.text === 'string' ? body.text : '';
    const presetId = typeof body?.presetId === 'string' ? body.presetId : 'kr-professional';
    const mode = (typeof body?.mode === 'string' ? body.mode : 'placeholder') as RedactionMode;
    const customRules = body?.customRules;
    const sequentialTokens = body?.sequentialTokens !== false;
    const existingMap =
      body?.existingMap && typeof body.existingMap === 'object'
        ? (body.existingMap as Record<string, string>)
        : undefined;
    const includeAiHeader = Boolean(body?.includeAiHeader);
    const embedRestoreKey = body?.embedRestoreKey !== false;
    const passphrase = typeof body?.passphrase === 'string' ? body.passphrase : undefined;
    const documentTitle = typeof body?.documentTitle === 'string' ? body.documentTitle : undefined;
    const maskAmounts = body?.maskAmounts === true;

    if (!text) {
      return NextResponse.json({ error: '텍스트가 비어 있습니다.' }, { status: 400 });
    }
    if (Buffer.byteLength(text, 'utf-8') > MAX_TEXT_BYTES) {
      return NextResponse.json(
        { error: `텍스트 크기는 ${MAX_TEXT_BYTES / 1024 / 1024}MB를 초과할 수 없습니다.` },
        { status: 413 }
      );
    }
    if (!SUPPORTED_MODES.includes(mode)) {
      return NextResponse.json({ error: `지원하지 않는 마스킹 모드: ${mode}` }, { status: 400 });
    }

    const result = await redactText({
      text,
      presetId,
      mode,
      customRules,
      sequentialTokens,
      existingMap,
      includeAiHeader,
      embedRestoreKey,
      passphrase,
      documentTitle,
      maskAmounts
    });

    // 이력 기록 (의뢰인 원본 정보 미저장, 메타만)
    void appendAudit({
      ts: new Date().toISOString(),
      action: 'redact',
      presetId,
      mode,
      textLength: text.length,
      piiCount: result.stats.piiCount,
      processingTimeMs: result.stats.processingTimeMs,
      byType: result.stats.byType
    });

    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? '마스킹 처리 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
