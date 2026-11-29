/**
 * HWP / HWPX 문서 텍스트 추출기.
 *
 * HWPX (OWPML, ZIP+XML) — jszip 동적 로드 시 본문 텍스트 추출 지원.
 * HWP (구형 바이너리, OLE2 컴파운드 파일) — 직접 추출은 지원하지 않으며,
 * 한글 워드프로세서에서 HWPX 또는 PDF로 다른 이름 저장 후 업로드하도록 안내.
 *
 * jszip은 선택적 peer dependency. 미설치 시 명확한 오류 메시지로 안내.
 */

import type { DocumentMetadata } from './types';

const HWPX_SECTION_REGEX = /^Contents\/section\d+\.xml$/i;
const HWPX_HEADER_PATH = 'Contents/header.xml';
const HWPX_MIMETYPE_PATH = 'mimetype';

const decodeXmlEntities = (input: string): string =>
  input
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

const stripInnerTags = (xml: string): string => xml.replace(/<[^>]+>/g, '');

/**
 * HWP/HWPX 처리기.
 */
export class HwpProcessor {
  private jszip: any | undefined;

  constructor() {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      this.jszip = require('jszip');
    } catch {
      // jszip이 설치되지 않은 경우 isAvailable()가 false 반환
      this.jszip = undefined;
    }
  }

  /**
   * jszip 의존성 사용 가능 여부.
   */
  isAvailable(): boolean {
    return !!this.jszip;
  }

  /**
   * HWPX (한컴오피스 5.x 이후 ZIP+XML 표준) 여부.
   */
  isHwpx(buffer: Buffer): boolean {
    if (buffer.length < 4) return false;
    // ZIP magic: PK\x03\x04 또는 PK\x05\x06 (empty) 또는 PK\x07\x08 (spanned)
    if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) return false;
    const headerSample = buffer.toString(
      'utf-8',
      0,
      Math.min(4096, buffer.length)
    );
    return (
      /application\/(?:hwp\+zip|vnd\.hancom\.hwpx|x-hwp\+zip)/i.test(
        headerSample
      ) ||
      /Contents\/section\d+\.xml/i.test(headerSample) ||
      /OWPML/i.test(headerSample) ||
      /hwpml/i.test(headerSample)
    );
  }

  /**
   * HWP 구형 바이너리 (OLE2 Compound File) 여부.
   */
  isHwp(buffer: Buffer): boolean {
    if (buffer.length < 32) return false;
    // OLE2 시그니처: D0 CF 11 E0 A1 B1 1A E1
    if (
      buffer[0] === 0xd0 &&
      buffer[1] === 0xcf &&
      buffer[2] === 0x11 &&
      buffer[3] === 0xe0 &&
      buffer[4] === 0xa1 &&
      buffer[5] === 0xb1 &&
      buffer[6] === 0x1a &&
      buffer[7] === 0xe1
    ) {
      // OLE2 컨테이너 내에 "HWP Document" 시그니처가 있는지 추가 확인
      // (DOC 등과 구분 - 정확도를 위해 sample에 HWP 문자열 확인)
      const sample = buffer.toString(
        'latin1',
        0,
        Math.min(8192, buffer.length)
      );
      return /HWP\s?Document/i.test(sample) || /HWP/.test(sample);
    }
    return false;
  }

  /**
   * 본문 텍스트 추출.
   * HWPX만 직접 지원하고, HWP는 변환 안내 에러를 던진다.
   */
  async extractText(buffer: Buffer): Promise<string> {
    if (this.isHwp(buffer) && !this.isHwpx(buffer)) {
      throw new Error(
        '[HwpProcessor] HWP(구형) 형식은 직접 지원하지 않습니다. ' +
          '한글에서 "파일 → 다른 이름으로 저장 → HWPX(.hwpx)" 또는 PDF로 변환 후 다시 업로드해 주세요.'
      );
    }

    if (!this.isHwpx(buffer)) {
      throw new Error('[HwpProcessor] HWPX 형식이 아닙니다.');
    }

    if (!this.jszip) {
      throw new Error(
        '[HwpProcessor] HWPX 지원에는 jszip이 필요합니다. ' +
          '설치: npm install jszip'
      );
    }

    const zip = await this.jszip.loadAsync(buffer);

    // 섹션 파일 목록 수집 + 정렬
    const sectionPaths: string[] = [];
    zip.forEach((relativePath: string) => {
      if (HWPX_SECTION_REGEX.test(relativePath)) {
        sectionPaths.push(relativePath);
      }
    });
    sectionPaths.sort((a, b) => {
      const na = parseInt(a.match(/section(\d+)/i)?.[1] ?? '0', 10);
      const nb = parseInt(b.match(/section(\d+)/i)?.[1] ?? '0', 10);
      return na - nb;
    });

    if (sectionPaths.length === 0) {
      // 일부 HWPX는 Preview/PrvText.txt 에 미리보기 텍스트가 있음
      const previewFile = zip.file('Preview/PrvText.txt');
      if (previewFile) {
        return await previewFile.async('string');
      }
      return '';
    }

    const paragraphs: string[] = [];
    for (const path of sectionPaths) {
      const file = zip.file(path);
      if (!file) continue;
      const xml = await file.async('string');

      // <hp:p>(단락) 단위로 split해서 줄바꿈 보존
      const pBlocks = xml.match(/<hp:p[\s\S]*?<\/hp:p>/g) ?? [xml];

      for (const block of pBlocks) {
        // <hp:t>...</hp:t> (text run) 모두 추출
        const tMatches: RegExpMatchArray[] = Array.from(
          block.matchAll(/<hp:t[^>]*>([\s\S]*?)<\/hp:t>/g)
        );
        const lineParts: string[] = [];
        for (const m of tMatches) {
          const inner = decodeXmlEntities(stripInnerTags(m[1] ?? '')).trim();
          if (inner) lineParts.push(inner);
        }
        // <hp:t>가 없으면 일반 <t> 패턴도 시도 (구버전 호환)
        if (lineParts.length === 0) {
          const altMatches: RegExpMatchArray[] = Array.from(
            block.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)
          );
          for (const m of altMatches) {
            const inner = decodeXmlEntities(stripInnerTags(m[1] ?? '')).trim();
            if (inner) lineParts.push(inner);
          }
        }
        if (lineParts.length > 0) {
          paragraphs.push(lineParts.join(''));
        }
      }
    }

    return paragraphs.join('\n').trim();
  }

  /**
   * 메타데이터 추출 (제목·작성자·섹션 수).
   */
  async getMetadata(buffer: Buffer): Promise<DocumentMetadata> {
    if (this.isHwp(buffer) && !this.isHwpx(buffer)) {
      return {
        format: 'hwp',
        pages: undefined,
        custom: {
          variant: 'hwp-legacy-ole2',
          directlySupported: false,
          guidance:
            'HWP(구형)는 직접 지원하지 않습니다. HWPX 또는 PDF로 저장 후 업로드하세요.'
        }
      };
    }

    if (!this.jszip || !this.isHwpx(buffer)) {
      return { format: 'hwpx', pages: undefined };
    }

    const zip = await this.jszip.loadAsync(buffer);
    let sectionCount = 0;
    zip.forEach((relativePath: string) => {
      if (HWPX_SECTION_REGEX.test(relativePath)) sectionCount++;
    });

    let title: string | undefined;
    let author: string | undefined;
    const headerFile = zip.file(HWPX_HEADER_PATH);
    if (headerFile) {
      const xml = await headerFile.async('string');
      const titleMatch =
        xml.match(/<hp:title[^>]*>([\s\S]*?)<\/hp:title>/) ??
        xml.match(/<title[^>]*>([\s\S]*?)<\/title>/);
      if (titleMatch) {
        title = decodeXmlEntities(stripInnerTags(titleMatch[1])).trim();
      }
      const authorMatch =
        xml.match(/<hp:author[^>]*>([\s\S]*?)<\/hp:author>/) ??
        xml.match(/<author[^>]*>([\s\S]*?)<\/author>/);
      if (authorMatch) {
        author = decodeXmlEntities(stripInnerTags(authorMatch[1])).trim();
      }
    }

    let mimetype: string | undefined;
    const mimeFile = zip.file(HWPX_MIMETYPE_PATH);
    if (mimeFile) {
      mimetype = (await mimeFile.async('string')).trim();
    }

    return {
      format: 'hwpx',
      pages: undefined,
      title,
      author,
      custom: {
        sections: sectionCount,
        mimetype
      }
    };
  }
}

/**
 * Factory.
 */
export function createHwpProcessor(): HwpProcessor {
  return new HwpProcessor();
}
