import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import { extractText, redactText, SUPPORTED_MODES } from '@/lib/legal-pro/redactor';
import { appendAudit } from '@/lib/legal-pro/audit-log';
import type { RedactionMode } from 'openredaction';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FILE_BYTES = 200 * 1024 * 1024; // 200MB (고화질 영상·음성·스캔 PDF 포함)

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const filesRaw = formData.getAll('files');
    const singleFile = formData.get('file');
    const uploadList: Blob[] = [];

    for (const item of filesRaw) {
      if (item instanceof Blob) uploadList.push(item);
    }
    if (uploadList.length === 0 && singleFile instanceof Blob) {
      uploadList.push(singleFile);
    }

    const presetId = (formData.get('presetId') as string) || 'kr-professional';
    const mode = ((formData.get('mode') as string) || 'placeholder') as RedactionMode;
    const skipRedact = formData.get('skipRedact') === 'true';
    const customRules = (formData.get('customRules') as string) || undefined;
    const sequentialTokens = formData.get('sequentialTokens') !== 'false';
    const includeAiHeader = formData.get('includeAiHeader') === 'true';
    const embedRestoreKey = formData.get('embedRestoreKey') !== 'false';
    const passphrase = (formData.get('passphrase') as string) || undefined;
    const maskAmounts = formData.get('maskAmounts') === 'true';
    const existingMapRaw = formData.get('existingMap') as string | null;
    let existingMap: Record<string, string> | undefined;
    if (existingMapRaw) {
      try {
        existingMap = JSON.parse(existingMapRaw);
      } catch {
        // ignore invalid json
      }
    }

    if (uploadList.length === 0) {
      return NextResponse.json({ error: '업로드할 파일이 필요합니다.' }, { status: 400 });
    }
    if (!SUPPORTED_MODES.includes(mode)) {
      return NextResponse.json({ error: `지원하지 않는 마스킹 모드: ${mode}` }, { status: 400 });
    }

    const extractedFiles: Array<{
      filename: string;
      format: string;
      category: string;
      markdown: string;
      metadata: Record<string, unknown>;
      warnings?: string[];
      sizeBytes: number;
    }> = [];

    let totalBytes = 0;
    const failedFiles: string[] = [];
    for (let i = 0; i < uploadList.length; i++) {
      const f = uploadList[i];
      totalBytes += f.size;
      if (f.size > MAX_FILE_BYTES) {
        return NextResponse.json(
          { error: `파일 크기는 ${MAX_FILE_BYTES / 1024 / 1024}MB를 초과할 수 없습니다.` },
          { status: 413 }
        );
      }
      const filename = (f as any).name
        ? path.basename((f as any).name as string)
        : `첨부파일_${i + 1}.txt`;
      const mimeType = f.type || undefined;
      const arrayBuffer = await f.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      let extracted: Awaited<ReturnType<typeof extractText>>;
      try {
        extracted = await extractText(buffer, filename, mimeType);
      } catch (fileErr: any) {
        // 한 파일이 실패해도 나머지 파일은 계속 처리한다.
        failedFiles.push(`${filename}: ${fileErr?.message ?? '읽지 못했습니다.'}`);
        continue;
      }
      extractedFiles.push({
        filename,
        format: extracted.format,
        category: extracted.category,
        markdown: extracted.markdown,
        metadata: extracted.metadata,
        warnings: extracted.warnings,
        sizeBytes: f.size
      });
    }

    if (extractedFiles.length === 0) {
      return NextResponse.json(
        { error: `파일을 읽지 못했습니다. ${failedFiles.join(' / ')}` },
        { status: 422 }
      );
    }

    // 단일 파일이면 그대로, 다중 파일이면 통합 마크다운 문서로 병합
    let combinedMarkdown = '';
    if (extractedFiles.length === 1) {
      combinedMarkdown = extractedFiles[0].markdown;
    } else {
      const sections = extractedFiles.map((ef, idx) => {
        const badge =
          ef.category === 'image'
            ? '사진/이미지 OCR'
            : ef.category === 'video'
              ? '영상 분석'
              : ef.category === 'audio'
                ? '음성 녹취'
                : ef.category === 'spreadsheet'
                  ? '표/스프레드시트'
                  : '문서';
        return `## [자료 ${idx + 1}] ${ef.filename} (${badge})\n\n${ef.markdown.trim()}`;
      });
      combinedMarkdown = `# 사건 통합 변환 문서 (총 ${extractedFiles.length}개 파일)\n\n` + sections.join('\n\n---\n\n');
    }

    const primaryFile = extractedFiles[0];
    const allWarnings = extractedFiles.flatMap((ef) =>
      (ef.warnings ?? []).map((w) => (extractedFiles.length > 1 ? `[${ef.filename}] ${w}` : w))
    );
    for (const failed of failedFiles) {
      allWarnings.unshift(`읽지 못해 제외한 파일 — ${failed}`);
    }

    if (skipRedact) {
      void appendAudit({
        ts: new Date().toISOString(),
        action: 'extract',
        fileCount: extractedFiles.length,
        format: primaryFile.format as any,
        fileBytes: totalBytes,
        textLength: combinedMarkdown.length
      });
      return NextResponse.json({
        text: combinedMarkdown,
        markdown: combinedMarkdown,
        format: primaryFile.format,
        category: primaryFile.category,
        metadata: primaryFile.metadata,
        files: extractedFiles,
        warnings: allWarnings
      });
    }

    const redacted = await redactText({
      text: combinedMarkdown,
      presetId,
      mode,
      customRules,
      sequentialTokens,
      existingMap,
      includeAiHeader,
      embedRestoreKey,
      passphrase,
      maskAmounts,
      documentTitle:
        extractedFiles.length === 1
          ? primaryFile.filename
          : `사건 통합 자료 (${extractedFiles.length}건)`
    });

    void appendAudit({
      ts: new Date().toISOString(),
      action: 'extract',
      presetId,
      mode,
      fileCount: extractedFiles.length,
      format: primaryFile.format as any,
      fileBytes: totalBytes,
      textLength: combinedMarkdown.length,
      piiCount: redacted.stats.piiCount,
      processingTimeMs: redacted.stats.processingTimeMs,
      byType: redacted.stats.byType
    });

    return NextResponse.json({
      ...redacted,
      sourceText: combinedMarkdown,
      format: primaryFile.format,
      category: primaryFile.category,
      metadata: primaryFile.metadata,
      files: extractedFiles,
      warnings: allWarnings
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? '파일 처리 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
