/**
 * redaction-map 복호화 API.
 * POST { encoded: string, passphrase: string }
 *   → { redactionMap: Record<string,string> }
 */

import { NextRequest, NextResponse } from 'next/server';
import { decryptRedactionMap } from '@/lib/legal-pro/crypto-map';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const encoded = body?.encoded;
    const passphrase = body?.passphrase;

    if (typeof encoded !== 'string' || encoded.length === 0) {
      return NextResponse.json({ error: 'encoded 문자열이 필요합니다.' }, { status: 400 });
    }
    if (typeof passphrase !== 'string' || passphrase.length < 4) {
      return NextResponse.json(
        { error: '패스프레이즈는 최소 4자 이상이어야 합니다.' },
        { status: 400 }
      );
    }

    const redactionMap = decryptRedactionMap(encoded, passphrase);
    return NextResponse.json({ redactionMap });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? '복호화 실패' },
      { status: 400 }
    );
  }
}
