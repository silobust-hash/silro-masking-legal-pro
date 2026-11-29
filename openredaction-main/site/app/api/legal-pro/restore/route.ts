import { NextRequest, NextResponse } from 'next/server';
import { restoreFromMap } from '@/lib/legal-pro/redactor';
import {
  restoreUploadedFile,
  generateDocxFromMarkdown,
  generateHwpxFromMarkdown,
  findRemainingTokens
} from '@/lib/legal-pro/document-restorer';
import { appendAudit } from '@/lib/legal-pro/audit-log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get('content-type') || '';

    // 1) Multipart 파일 업로드 복원 (.docx, .hwpx, .hwp, .xlsx, .pptx, .md, .txt)
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      if (!file || !(file instanceof Blob)) {
        return NextResponse.json({ error: '복원할 결과물 파일이 필요합니다.' }, { status: 400 });
      }

      const filename = (file as any).name || 'restored-document.docx';
      const mapRaw = formData.get('redactionMap') as string | null;
      let redactionMap: Record<string, string> = {};
      if (mapRaw) {
        try {
          const parsed = JSON.parse(mapRaw);
          redactionMap =
            parsed?.map && typeof parsed.map === 'object'
              ? parsed.map
              : parsed && typeof parsed === 'object'
                ? parsed
                : {};
        } catch {
          // ignore
        }
      }

      const fixParticles = formData.get('fixParticles') !== 'false';
      const fuzzyTokens = formData.get('fuzzyTokens') !== 'false';
      const passphrase = (formData.get('passphrase') as string) || undefined;
      const outputFormatRaw = (formData.get('outputFormat') as string) || 'original';
      const outputFormat = (['original', 'docx', 'hwpx', 'md', 'txt'].includes(outputFormatRaw)
        ? outputFormatRaw
        : 'original') as 'original' | 'docx' | 'hwpx' | 'md' | 'txt';

      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      const result = await restoreUploadedFile(buffer, filename, redactionMap, {
        fixParticles,
        fuzzyMatch: fuzzyTokens,
        passphrase,
        outputFormat
      });

      void appendAudit({
        ts: new Date().toISOString(),
        action: 'restore',
        fileBytes: result.restoredBuffer.length,
        textLength: result.restoredMarkdown.length,
        piiCount: result.replacedCount
      });

      return NextResponse.json({
        restored: result.restoredMarkdown,
        replacedCount: result.replacedCount,
        matchedTokens: result.matchedTokens,
        remainingTokens: findRemainingTokens(result.restoredMarkdown),
        outputFilename: result.restoredFilename,
        outputMimeType: result.restoredMimeType,
        fileBase64: result.restoredBuffer.toString('base64')
      });
    }

    // 2) JSON 텍스트/마크다운 복원 (+ 선택적 워드 .docx / 한글 .hwpx 파일 생성)
    const body = await request.json();
    const redacted = typeof body?.redacted === 'string' ? body.redacted : '';
    let redactionMap: Record<string, string> = {};
    if (body?.redactionMap && typeof body.redactionMap === 'object') {
      redactionMap =
        body.redactionMap.map && typeof body.redactionMap.map === 'object'
          ? (body.redactionMap.map as Record<string, string>)
          : (body.redactionMap as Record<string, string>);
    }

    const fixParticles = body?.fixParticles !== false;
    const fuzzyTokens = body?.fuzzyTokens !== false;
    const passphrase = typeof body?.passphrase === 'string' ? body.passphrase : undefined;
    const outputFormat = typeof body?.outputFormat === 'string' ? body.outputFormat : 'md';
    const title = typeof body?.title === 'string' ? body.title : '실로마스킹_원상복구_문서';

    if (!redacted) {
      return NextResponse.json(
        { error: '복원할 텍스트(또는 마크다운)가 비어 있습니다.' },
        { status: 400 }
      );
    }

    const smartResult = restoreFromMap(redacted, redactionMap, {
      fixParticles,
      fuzzyTokens,
      passphrase,
      stripEmbeddedMap: true
    });

    let fileBase64: string | undefined;
    let outputFilename: string | undefined;
    let outputMimeType: string | undefined;

    if (outputFormat === 'docx') {
      const docxBuf = await generateDocxFromMarkdown(smartResult.restored, title);
      fileBase64 = docxBuf.toString('base64');
      outputFilename = `${title}.docx`;
      outputMimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    } else if (outputFormat === 'hwpx') {
      const hwpxBuf = await generateHwpxFromMarkdown(smartResult.restored);
      fileBase64 = hwpxBuf.toString('base64');
      outputFilename = `${title}.hwpx`;
      outputMimeType = 'application/hwp+zip';
    } else if (outputFormat === 'txt') {
      const txtBuf = Buffer.from(smartResult.restored, 'utf-8');
      fileBase64 = txtBuf.toString('base64');
      outputFilename = `${title}.txt`;
      outputMimeType = 'text/plain; charset=utf-8';
    } else if (outputFormat === 'md') {
      const mdBuf = Buffer.from(smartResult.restored, 'utf-8');
      fileBase64 = mdBuf.toString('base64');
      outputFilename = `${title}.md`;
      outputMimeType = 'text/markdown; charset=utf-8';
    }

    void appendAudit({
      ts: new Date().toISOString(),
      action: 'restore',
      textLength: redacted.length,
      piiCount: smartResult.replacedCount
    });

    return NextResponse.json({
      restored: smartResult.restored,
      replacedCount: smartResult.replacedCount,
      matchedTokens: smartResult.matchedTokens,
      remainingTokens: findRemainingTokens(smartResult.restored),
      extractedMap: smartResult.extractedMap,
      fileBase64,
      outputFilename,
      outputMimeType
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? '복원 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
