/**
 * redaction-map 암호화 API.
 * POST { redactionMap: Record<string,string>, passphrase: string }
 *   → { encoded: 'SILRO-ENC-v1:...' }
 *
 * 사용 예: 사건 종결 후 redaction-map.json을 암호화해서 보관.
 */

import { NextRequest, NextResponse } from 'next/server';
import { encryptRedactionMap } from '@/lib/legal-pro/crypto-map';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const redactionMap = body?.redactionMap;
    const passphrase = body?.passphrase;

    if (!redactionMap || typeof redactionMap !== 'object') {
      return NextResponse.json({ error: 'redactionMap이 필요합니다.' }, { status: 400 });
    }
    if (typeof passphrase !== 'string' || passphrase.length < 4) {
      return NextResponse.json(
        { error: '패스프레이즈는 최소 4자 이상이어야 합니다.' },
        { status: 400 }
      );
    }

    const encoded = encryptRedactionMap(redactionMap, passphrase);
    return NextResponse.json({ encoded });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? '암호화 실패' },
      { status: 500 }
    );
  }
}
