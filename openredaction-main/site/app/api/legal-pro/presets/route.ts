import { NextResponse } from 'next/server';
import { CASE_PRESETS, SUPPORTED_MODES } from '@/lib/legal-pro/redactor';

export const runtime = 'nodejs';
export const dynamic = 'force-static';

export async function GET() {
  return NextResponse.json({
    presets: CASE_PRESETS,
    modes: SUPPORTED_MODES
  });
}
