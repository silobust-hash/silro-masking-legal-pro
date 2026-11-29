/**
 * AI가 작성·변환한 문서(DOCX, HWPX, HWP, XLSX, PPTX, MD, TXT, HTML)를 업로드하거나
 * 마크다운을 입력받아 암호화된 마킹 토큰([성명_1], [회사명_1], [주민번호_1] 등)을
 * 원래의 고객 정보로 원상복구하고 워드(.docx)·한글(.hwpx)·마크다운(.md)으로 출력하는 모듈.
 */

import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import path from 'path';
import { extractFileToMarkdown } from './universal-extractor';
import { decryptRedactionMap } from './crypto-map';

/**
 * 있으면 쓰고 없으면 넘어가는 선택 모듈(kordoc·tesseract.js)을 불러온다.
 * 화면 프로그램을 만들 때 "모듈 없음" 경고가 뜨지 않도록 묶음 도구를 거치지 않고 실행 때 찾는다.
 */
function optionalRequire(name: string): any {
  const { createRequire } = require('module') as typeof import('module');
  return createRequire(path.join(process.cwd(), 'package.json'))(name);
}

export interface RestoreOptions {
  /** 복원된 단어의 받침 유무에 따라 뒤따르는 조사(은/는, 이/가, 을/를, 과/와, 으로/로) 자동 교정 */
  fixParticles?: boolean;
  /** AI가 대괄호를 변형하거나 공백을 넣은 토큰([성명 1], (성명_1) 등)도 유연하게 복원 */
  fuzzyMatch?: boolean;
  /** 내장된 암호화 복구키(SILRO-MAP-ENC) 복호화용 패스프레이즈 */
  passphrase?: string;
  /** 출력 파일 포맷 변환 옵션 */
  outputFormat?: 'original' | 'docx' | 'hwpx' | 'md' | 'txt';
}

export interface RestoreTextResult {
  restored: string;
  replacedCount: number;
  matchedTokens: string[];
  extractedMap?: Record<string, string>;
}

export interface RestoreFileResult {
  restoredBuffer: Buffer;
  restoredFilename: string;
  restoredMimeType: string;
  restoredMarkdown: string;
  replacedCount: number;
  matchedTokens: string[];
  format: string;
}

const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const escapeXml = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const decodeXml = (s: string): string =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

/**
 * 한글 단어의 마지막 글자 받침(종성) 정보 판별.
 * returns:
 *   hasBatchim: 받침 유무
 *   isRieul: ㄹ 받침 여부 (으로/로 구분용)
 */
function getKoreanBatchimInfo(word: string): { hasBatchim: boolean; isRieul: boolean } | null {
  const cleaned = word.replace(/[\s()[\]{}'".,;:-]+$/g, '');
  if (!cleaned) return null;
  const lastChar = cleaned[cleaned.length - 1];
  const code = lastChar.charCodeAt(0);

  // 한글 가~힣 (0xAC00 ~ 0xD7A3)
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28;
    return {
      hasBatchim: jong !== 0,
      isRieul: jong === 8 // ㄹ 종성
    };
  }

  // 숫자로 끝나는 경우 (한국어 숫자 발음 기준)
  if (/[0-9]/.test(lastChar)) {
    // 0(영), 1(일), 3(삼), 6(육), 7(칠), 8(팔) -> 받침 있음 (1, 7, 8은 ㄹ 받침)
    // 2(이), 4(사), 5(오), 9(구) -> 받침 없음
    const hasBatchim = /[013678]/.test(lastChar);
    const isRieul = /[178]/.test(lastChar);
    return { hasBatchim, isRieul };
  }

  return null;
}

/**
 * 복원된 단어 뒤에 붙은 한국어 조사를 받침에 맞게 교정.
 */
function selectCorrectParticle(particle: string, originalWord: string): string {
  const info = getKoreanBatchimInfo(originalWord);
  if (!info) return particle;
  const { hasBatchim, isRieul } = info;

  switch (particle) {
    case '은':
    case '는':
    case '은(는)':
    case '는(은)':
      return hasBatchim ? '은' : '는';
    case '이':
    case '가':
    case '이(가)':
    case '가(이)':
      return hasBatchim ? '이' : '가';
    case '을':
    case '를':
    case '을(를)':
    case '를(을)':
      return hasBatchim ? '을' : '를';
    case '과':
    case '와':
    case '과(와)':
    case '와(과)':
      return hasBatchim ? '과' : '와';
    case '으로':
    case '로':
    case '으로(로)':
    case '로(으로)':
      return !hasBatchim || isRieul ? '로' : '으로';
    default:
      return particle;
  }
}

/**
 * 마크다운 텍스트 내부에 내장된 SILRO-MAP 주석이 있으면 추출.
 */
export function extractEmbeddedMapFromText(
  text: string,
  passphrase?: string
): Record<string, string> | null {
  // 1. 평문 Base64 내장 맵: <!-- SILRO-MAP-B64:... -->
  const b64Match = text.match(/<!--\s*SILRO-MAP-B64:([A-Za-z0-9+/=]+)\s*-->/);
  if (b64Match) {
    try {
      const jsonStr = Buffer.from(b64Match[1], 'base64').toString('utf-8');
      const parsed = JSON.parse(jsonStr);
      if (parsed && typeof parsed === 'object') return parsed as Record<string, string>;
    } catch {
      // ignore
    }
  }

  // 2. 암호화 내장 맵: <!-- SILRO-MAP-ENC:SILRO-ENC-v1:... -->
  const encMatch = text.match(/<!--\s*SILRO-MAP-ENC:(SILRO-ENC-v1:[A-Za-z0-9+/=:]+)\s*-->/);
  if (encMatch && passphrase) {
    try {
      return decryptRedactionMap(encMatch[1], passphrase);
    } catch {
      // ignore
    }
  }

  return null;
}

/**
 * 텍스트 내 내장 복구 주석 제거.
 */
export function stripEmbeddedMapComments(text: string): string {
  return text
    .replace(/\n*<!--\s*SILRO-MAP-(?:B64|ENC):[\s\S]*?-->\n*/g, '\n')
    .replace(/\n*> \*\*\[AI 작업 지침 - 개인정보 보호 마킹 안내\]\*\*[\s\S]*?---\n*/g, '')
    .trim();
}

/**
 * 복원 뒤에도 본문에 남아 있는 토큰([성명_3] 등)을 찾아 중복 없이 돌려준다.
 * 복구 사전에 없는 토큰을 사용자에게 알리는 데 쓴다.
 */
export function findRemainingTokens(text: string): string[] {
  if (!text) return [];
  const found = text.match(/\[[가-힣A-Za-z]+[_\-\s]\d+\]/g) || [];
  return Array.from(new Set(found)).slice(0, 50);
}

/**
 * 스마트 텍스트 원상복구 (정확 매칭 + 퍼지 매칭 + 한국어 조사 자동 보정).
 */
export function restoreTextSmart(
  redactedText: string,
  redactionMap: Record<string, string>,
  options: RestoreOptions = {}
): RestoreTextResult {
  const fixParticles = options.fixParticles ?? true;
  const fuzzyMatch = options.fuzzyMatch ?? true;

  const embedded = extractEmbeddedMapFromText(redactedText, options.passphrase);
  const mergedMap: Record<string, string> = {
    ...(embedded || {}),
    ...(redactionMap || {})
  };

  let restored = stripEmbeddedMapComments(redactedText);
  let replacedCount = 0;
  const matchedSet = new Set<string>();

  // 긴 토큰부터 치환 ([성명_10]이 [성명_1]보다 먼저 치환되도록 정렬)
  const entries = Object.entries(mergedMap)
    .filter(([k, v]) => k && typeof v === 'string')
    .sort((a, b) => b[0].length - a[0].length);

  const particlePattern = '(은\\(는\\)|는\\(은\\)|이\\(가\\)|가\\(이\\)|을\\(를\\)|를\\(을\\)|과\\(와\\)|와\\(과\\)|으로\\(로\\)|로\\(으로\\)|은|는|이|가|을|를|과|와|으로|로)';

  for (const [placeholder, original] of entries) {
    // 1. 정확 매칭 (+ 선택적 마크다운 볼드 및 조사 보정)
    if (fixParticles) {
      const exactWithParticleRe = new RegExp(
        `\\\\?${escapeRegex(placeholder)}(\\*\\*)?${particlePattern}(?=\\s|[,.;!?'")\\]」』*]|$)`,
        'g'
      );
      restored = restored.replace(exactWithParticleRe, (_m, boldClose, p) => {
        replacedCount++;
        matchedSet.add(placeholder);
        return `${original}${boldClose ?? ''}${selectCorrectParticle(p, original)}`;
      });
    }

    // AI가 마크다운으로 내보내며 앞에 역슬래시를 붙인 경우(\[성명_1])도 함께 지운다
    const exactRe = new RegExp(`\\\\?${escapeRegex(placeholder)}`, 'g');
    restored = restored.replace(exactRe, () => {
      replacedCount++;
      matchedSet.add(placeholder);
      return original;
    });

    // 2. 퍼지 매칭: [성명_1] -> [성명 1], [성명-1], (성명_1), 【성명_1】, {성명_1}, **성명_1**, 성명_1 등 AI 변형 복구
    if (fuzzyMatch) {
      const m = placeholder.match(/^\[([가-힣A-Za-z]+)[_\-\s]([0-9a-zA-Z]+)\]$/);
      if (m) {
        const [, label, id] = m;
        // 마크다운 이스케이프(\[성명\_1\])와 전각 괄호(［성명_1］)도 같은 번호표로 본다
        const escSep = '(?:\\\\?[_\\-]|\\s)+';
        const fuzzyTokenCore = `(?:\\\\?\\[[\\s]*${escapeRegex(label)}${escSep}${escapeRegex(id)}[\\s]*\\\\?\\]|［[\\s]*${escapeRegex(label)}[_\\-\\s]*${escapeRegex(id)}[\\s]*］|【[\\s]*${escapeRegex(label)}[_\\-\\s]*${escapeRegex(id)}[\\s]*】|\\([\\s]*${escapeRegex(label)}[_\\-\\s]+${escapeRegex(id)}[\\s]*\\)|\\{[\\s]*${escapeRegex(label)}[_\\-\\s]+${escapeRegex(id)}[\\s]*\\}|<[\\s]*${escapeRegex(label)}[_\\-\\s]+${escapeRegex(id)}[\\s]*>|\\*\\*${escapeRegex(label)}[_\\-\\s]+${escapeRegex(id)}\\*\\*|(?<![가-힣A-Za-z0-9])${escapeRegex(label)}[_\\-]${escapeRegex(id)}(?![0-9a-zA-Z]))`;

        if (fixParticles) {
          const fuzzyParticleRe = new RegExp(
            `(${fuzzyTokenCore})${particlePattern}(?=\\s|[,.;!?'")\\]」』*]|$)`,
            'g'
          );
          restored = restored.replace(fuzzyParticleRe, (fullMatch, tokenPart, p) => {
            replacedCount++;
            matchedSet.add(placeholder);
            const isBoldWrapped = tokenPart.startsWith('**') && tokenPart.endsWith('**');
            const wrappedOriginal = isBoldWrapped ? `**${original}**` : original;
            return `${wrappedOriginal}${selectCorrectParticle(p, original)}`;
          });
        }

        const fuzzyRe = new RegExp(fuzzyTokenCore, 'g');
        restored = restored.replace(fuzzyRe, (tokenPart) => {
          replacedCount++;
          matchedSet.add(placeholder);
          const isBoldWrapped = tokenPart.startsWith('**') && tokenPart.endsWith('**');
          return isBoldWrapped ? `**${original}**` : original;
        });
      }
    }
  }

  return {
    restored,
    replacedCount,
    matchedTokens: Array.from(matchedSet),
    extractedMap: embedded || undefined
  };
}

/**
 * OOXML (DOCX) 문단 내부의 <w:t> 텍스트 노드 원상복구.
 * Word가 [성명_1]을 여러 <w:t> 런으로 쪼개 놓은 경우(Run-splitting)까지 완벽하게 복구한다.
 */
function restoreDocxXml(
  xml: string,
  redactionMap: Record<string, string>,
  options: RestoreOptions
): { xml: string; replacedCount: number; matchedTokens: string[] } {
  let totalReplaced = 0;
  const allMatched = new Set<string>();

  const outXml = xml.replace(/<w:p[\s>][\s\S]*?<\/w:p>/g, (paraXml) => {
    // 1차: 개별 <w:t> 내부에서 바로 매칭되는 토큰 치환
    let modifiedPara = paraXml.replace(
      /(<w:t[^>]*>)([\s\S]*?)(<\/w:t>)/g,
      (_m, open, content, close) => {
        const decoded = decodeXml(content);
        const res = restoreTextSmart(decoded, redactionMap, options);
        if (res.replacedCount > 0) {
          totalReplaced += res.replacedCount;
          res.matchedTokens.forEach((t) => allMatched.add(t));
          const safeOpen = open.includes('xml:space')
            ? open
            : open.replace('<w:t', '<w:t xml:space="preserve"');
          return `${safeOpen}${escapeXml(res.restored)}${close}`;
        }
        return _m;
      }
    );

    // 2차: 문단 전체 텍스트를 합쳤을 때 아직 쪼개진 토큰([성명_1] 등)이 남아있는지 확인
    const tNodes = Array.from(modifiedPara.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g));
    if (tNodes.length > 1) {
      const combined = tNodes.map((m) => decodeXml(m[1])).join('');
      const checkRes = restoreTextSmart(combined, redactionMap, options);
      if (checkRes.replacedCount > 0) {
        totalReplaced += checkRes.replacedCount;
        checkRes.matchedTokens.forEach((t) => allMatched.add(t));
        let first = true;
        modifiedPara = modifiedPara.replace(
          /(<w:t[^>]*>)([\s\S]*?)(<\/w:t>)/g,
          (_m, open, _content, close) => {
            if (first) {
              first = false;
              const safeOpen = open.includes('xml:space')
                ? open
                : open.replace('<w:t', '<w:t xml:space="preserve"');
              return `${safeOpen}${escapeXml(checkRes.restored)}${close}`;
            }
            return `${open}${close}`;
          }
        );
      }
    }

    return modifiedPara;
  });

  return {
    xml: outXml,
    replacedCount: totalReplaced,
    matchedTokens: Array.from(allMatched)
  };
}

/**
 * HWPX (OWPML) 섹션 XML 내부의 <hp:t> 텍스트 노드 원상복구 (Run-splitting 대응 포함).
 */
function restoreHwpxXml(
  xml: string,
  redactionMap: Record<string, string>,
  options: RestoreOptions
): { xml: string; replacedCount: number; matchedTokens: string[] } {
  let totalReplaced = 0;
  const allMatched = new Set<string>();

  const outXml = xml.replace(/<hp:p[\s>][\s\S]*?<\/hp:p>/g, (paraXml) => {
    let modifiedPara = paraXml.replace(
      /(<hp:t[^>]*>)([\s\S]*?)(<\/hp:t>)/g,
      (_m, open, content, close) => {
        // 내부 컨트롤 태그(<hp:fwSpace/> 등)가 없는 순수 텍스트거나 태그 보존
        if (!/<[^>]+>/.test(content)) {
          const decoded = decodeXml(content);
          const res = restoreTextSmart(decoded, redactionMap, options);
          if (res.replacedCount > 0) {
            totalReplaced += res.replacedCount;
            res.matchedTokens.forEach((t) => allMatched.add(t));
            return `${open}${escapeXml(res.restored)}${close}`;
          }
        }
        return _m;
      }
    );

    // 쪼개진 <hp:t> 런 결합 검사
    const tNodes = Array.from(modifiedPara.matchAll(/<hp:t[^>]*>([\s\S]*?)<\/hp:t>/g));
    if (tNodes.length > 1 && tNodes.every((m) => !/<[^>]+>/.test(m[1]))) {
      const combined = tNodes.map((m) => decodeXml(m[1])).join('');
      const checkRes = restoreTextSmart(combined, redactionMap, options);
      if (checkRes.replacedCount > 0) {
        totalReplaced += checkRes.replacedCount;
        checkRes.matchedTokens.forEach((t) => allMatched.add(t));
        let first = true;
        modifiedPara = modifiedPara.replace(
          /(<hp:t[^>]*>)([\s\S]*?)(<\/hp:t>)/g,
          (_m, open, _content, close) => {
            if (first) {
              first = false;
              return `${open}${escapeXml(checkRes.restored)}${close}`;
            }
            return `${open}${close}`;
          }
        );
      }
    }

    return modifiedPara;
  });

  return {
    xml: outXml,
    replacedCount: totalReplaced,
    matchedTokens: Array.from(allMatched)
  };
}

/**
 * 마크다운 텍스트를 워드 문서(.docx) Buffer로 변환 생성.
 * (제목 #~###, GFM 표, 글머리 기호, 굵은 글씨, 맑은 고딕 폰트 적용)
 */
export async function generateDocxFromMarkdown(markdown: string, title = '법률문서'): Promise<Buffer> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );

  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="맑은 고딕" w:eastAsia="맑은 고딕" w:hAnsi="맑은 고딕" w:cs="맑은 고딕"/>
        <w:sz w:val="22"/>
        <w:szCs w:val="22"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:after="140" w:line="320" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
</w:styles>`
  );

  const renderInlineRuns = (text: string, defaultBold = false, fontSizeHalfPt = 22): string => {
    const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
    return parts
      .map((part) => {
        const isBold = defaultBold || (part.startsWith('**') && part.endsWith('**'));
        const clean = isBold && part.startsWith('**') ? part.slice(2, -2) : part;
        return `<w:r><w:rPr><w:rFonts w:ascii="맑은 고딕" w:eastAsia="맑은 고딕" w:hAnsi="맑은 고딕"/>${
          isBold ? '<w:b/>' : ''
        }<w:sz w:val="${fontSizeHalfPt}"/></w:rPr><w:t xml:space="preserve">${escapeXml(
          clean
        )}</w:t></w:r>`;
      })
      .join('');
  };

  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const bodyElements: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // GFM 표 감지
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const dataRows = tableLines
        .filter((l) => !/^\|[\s\-:|]+\|$/.test(l))
        .map((l) =>
          l
            .slice(1, -1)
            .split('|')
            .map((c) => c.trim())
        );

      if (dataRows.length > 0) {
        const trXml = dataRows
          .map((row, rowIdx) => {
            const isHeader = rowIdx === 0 && dataRows.length > 1;
            const tcXml = row
              .map(
                (cell) => `<w:tc>
              <w:tcPr>
                ${isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/>' : ''}
              </w:tcPr>
              <w:p>
                <w:pPr><w:spacing w:after="60" w:before="60"/></w:pPr>
                ${renderInlineRuns(cell, isHeader, 20)}
              </w:p>
            </w:tc>`
              )
              .join('');
            return `<w:tr>${tcXml}</w:tr>`;
          })
          .join('');

        bodyElements.push(`<w:tbl>
          <w:tblPr>
            <w:tblW w:w="5000" w:type="pct"/>
            <w:tblBorders>
              <w:top w:val="single" w:sz="4" w:space="0" w:color="9CA3AF"/>
              <w:left w:val="single" w:sz="4" w:space="0" w:color="9CA3AF"/>
              <w:bottom w:val="single" w:sz="4" w:space="0" w:color="9CA3AF"/>
              <w:right w:val="single" w:sz="4" w:space="0" w:color="9CA3AF"/>
              <w:insideH w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/>
              <w:insideV w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/>
            </w:tblBorders>
          </w:tblPr>
          ${trXml}
        </w:tbl>`);
      }
      continue;
    }

    // 헤딩 감지
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const sz = level === 1 ? 36 : level === 2 ? 28 : level === 3 ? 24 : 22;
      bodyElements.push(
        `<w:p><w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr>${renderInlineRuns(
          text,
          true,
          sz
        )}</w:p>`
      );
      i++;
      continue;
    }

    // 수평선
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      bodyElements.push(
        `<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="D1D5DB"/></w:pBdr></w:pPr></w:p>`
      );
      i++;
      continue;
    }

    // 리스트
    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      bodyElements.push(
        `<w:p><w:pPr><w:ind w:left="360"/></w:pPr>${renderInlineRuns(`• ${bulletMatch[1]}`)}</w:p>`
      );
      i++;
      continue;
    }

    bodyElements.push(`<w:p>${renderInlineRuns(trimmed)}</w:p>`);
    i++;
  }

  void title;
  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyElements.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  zip.file('word/document.xml', docXml);
  return zip.generateAsync({ type: 'nodebuffer' });
}

/**
 * 마크다운 텍스트를 한글 문서(.hwpx) Buffer로 변환 생성.
 */
/**
 * 마크다운을 기호 없는 글 줄로 바꾼다 (한글 파일에 서식 없이 넣을 때 쓴다).
 * 제목 표시(#), 굵게(**), 코드 표시(`), 인용(>), 표의 세로줄, 가로줄(---)을 걷어 낸다.
 * `[성명_1]` 같은 번호표와 본문 글자는 건드리지 않는다.
 */
export function markdownToPlainLines(markdown: string): string[] {
  const out: string[] = [];
  let inFence = false;
  for (const raw of markdown.replace(/\r\n?/g, '\n').split('\n')) {
    let line = raw;
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      out.push(line);
      continue;
    }
    if (/^\s*<!--.*-->\s*$/.test(line)) continue;
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push('');
      continue;
    }
    // 표: 구분 줄은 버리고, 칸은 " | "로 잇는다
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (/^\s*\|[\s:|-]+\|\s*$/.test(line)) continue;
      line = line
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => cell.trim())
        .join(' | ');
    }
    line = line
      .replace(/^(\s*)#{1,6}\s+/, '$1')
      .replace(/^(\s*)>\s?/, '$1')
      .replace(/^(\s*)[-*+]\s+/, '$1• ')
      .replace(/\*\*([^*\n]+)\*\*/g, '$1')
      .replace(/__([^_\n]+)__/g, '$1')
      .replace(/`([^`\n]+)`/g, '$1')
      .replace(/\[([^\]\n]+)\]\((https?:[^)\s]+)\)/g, '$1 ($2)');
    out.push(line);
  }
  return out;
}

export async function generateHwpxFromMarkdown(markdown: string): Promise<Buffer> {
  try {
    const kordoc = optionalRequire('kordoc');
    if (kordoc && typeof kordoc.markdownToHwpx === 'function') {
      const arrayBuf: ArrayBuffer = await kordoc.markdownToHwpx(markdown, {
        theme: { tableHeaderBold: true }
      });
      return Buffer.from(arrayBuf);
    }
  } catch {
    // fallback below
  }

  // kordoc 미설치 환경을 위한 표준 OWPML HWPX 생성기 폴백
  const zip = new JSZip();
  zip.file('mimetype', 'application/hwp+zip');
  zip.file(
    'version.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version" targetApplication="WORDPROCESSOR" major="5" minor="1" micro="0" buildNumber="1"/>`
  );
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/></ocf:rootfiles></ocf:container>`
  );
  zip.file(
    'Contents/content.hpf',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><opf:package xmlns:opf="http://www.idpf.org/2007/opf/" version="1.0"><opf:manifest><opf:item id="header" href="Contents/header.xml" media-type="application/xml"/><opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/></opf:manifest><opf:spine><opf:itemref idref="header"/><opf:itemref idref="section0"/></opf:spine></opf:package>`
  );
  zip.file(
    'Contents/header.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><hh:head xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" version="1.4" secCnt="1"/>`
  );

  // 마크다운 기호(#, **, `, 표의 세로줄)를 그대로 넣으면 한글에서 기호가 다 보인다. 기호를 걷어 내고 글만 넣는다 (v2.3.1)
  const plainLines = markdownToPlainLines(markdown);
  const paras = plainLines
    .map((line) => `<hp:p><hp:run><hp:t>${escapeXml(line)}</hp:t></hp:run></hp:p>`)
    .join('\n');

  zip.file(
    'Contents/section0.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph">${paras}</hs:sec>`
  );
  zip.file('Preview/PrvText.txt', plainLines.join('\n'));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

/**
 * 업로드된 AI 결과물 파일(DOCX, HWPX, HWP, XLSX, PPTX, MD, TXT, HTML 등)을
 * 원본 서식을 유지하며 원상복구한다.
 */
export async function restoreUploadedFile(
  buffer: Buffer,
  filename: string,
  redactionMap: Record<string, string>,
  options: RestoreOptions = {},
  targetOutputFormat?: 'preserve' | 'docx' | 'hwpx' | 'md' | 'txt'
): Promise<RestoreFileResult> {
  const ext = path.extname(filename).toLowerCase();
  const baseName = path.basename(filename, ext) || 'document';
  const outMode = targetOutputFormat || 'preserve';

  // 먼저 파일에서 마크다운을 추출해 복원된 마크다운 미리보기 생성
  const extracted = await extractFileToMarkdown(buffer, filename);
  const restoredTextResult = restoreTextSmart(extracted.markdown, redactionMap, options);
  const effectiveMap = {
    ...(restoredTextResult.extractedMap || {}),
    ...(redactionMap || {})
  };

  // 사용자가 명시적으로 다른 출력 포맷(docx, hwpx, md, txt)을 요청한 경우
  if (outMode === 'docx' && ext !== '.docx') {
    const docxBuf = await generateDocxFromMarkdown(restoredTextResult.restored, baseName);
    return {
      restoredBuffer: docxBuf,
      restoredFilename: `${baseName}_원상복구.docx`,
      restoredMimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      restoredMarkdown: restoredTextResult.restored,
      replacedCount: restoredTextResult.replacedCount,
      matchedTokens: restoredTextResult.matchedTokens,
      format: 'docx'
    };
  }

  if (outMode === 'hwpx' && ext !== '.hwpx') {
    const hwpxBuf = await generateHwpxFromMarkdown(restoredTextResult.restored);
    return {
      restoredBuffer: hwpxBuf,
      restoredFilename: `${baseName}_원상복구.hwpx`,
      restoredMimeType: 'application/vnd.hancom.hwpx',
      restoredMarkdown: restoredTextResult.restored,
      replacedCount: restoredTextResult.replacedCount,
      matchedTokens: restoredTextResult.matchedTokens,
      format: 'hwpx'
    };
  }

  if (outMode === 'md') {
    return {
      restoredBuffer: Buffer.from(restoredTextResult.restored, 'utf-8'),
      restoredFilename: `${baseName}_원상복구.md`,
      restoredMimeType: 'text/markdown;charset=utf-8',
      restoredMarkdown: restoredTextResult.restored,
      replacedCount: restoredTextResult.replacedCount,
      matchedTokens: restoredTextResult.matchedTokens,
      format: 'md'
    };
  }

  if (outMode === 'txt') {
    return {
      restoredBuffer: Buffer.from(restoredTextResult.restored, 'utf-8'),
      restoredFilename: `${baseName}_원상복구.txt`,
      restoredMimeType: 'text/plain;charset=utf-8',
      restoredMarkdown: restoredTextResult.restored,
      replacedCount: restoredTextResult.replacedCount,
      matchedTokens: restoredTextResult.matchedTokens,
      format: 'txt'
    };
  }

  // 1. DOCX 서식 보존 원상복구
  if (ext === '.docx' || extracted.format === 'docx') {
    const zip = await JSZip.loadAsync(buffer);
    let fileReplaced = 0;
    const fileMatched = new Set<string>();

    const xmlPaths = Object.keys(zip.files).filter((p) =>
      /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/i.test(p)
    );

    for (const xp of xmlPaths) {
      const xml = await zip.files[xp].async('string');
      const res = restoreDocxXml(xml, effectiveMap, options);
      fileReplaced += res.replacedCount;
      res.matchedTokens.forEach((t) => fileMatched.add(t));
      zip.file(xp, res.xml);
    }

    const outBuf = await zip.generateAsync({ type: 'nodebuffer' });
    return {
      restoredBuffer: outBuf,
      restoredFilename: `${baseName}_원상복구.docx`,
      restoredMimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      restoredMarkdown: restoredTextResult.restored,
      replacedCount: Math.max(fileReplaced, restoredTextResult.replacedCount),
      matchedTokens:
        fileMatched.size > 0 ? Array.from(fileMatched) : restoredTextResult.matchedTokens,
      format: 'docx'
    };
  }

  // 2. HWPX 서식 보존 원상복구
  if (ext === '.hwpx' || extracted.format === 'hwpx') {
    const zip = await JSZip.loadAsync(buffer);
    let fileReplaced = 0;
    const fileMatched = new Set<string>();

    const secPaths = Object.keys(zip.files).filter((p) => /^Contents\/section\d+\.xml$/i.test(p));
    for (const sp of secPaths) {
      const xml = await zip.files[sp].async('string');
      const res = restoreHwpxXml(xml, effectiveMap, options);
      fileReplaced += res.replacedCount;
      res.matchedTokens.forEach((t) => fileMatched.add(t));
      zip.file(sp, res.xml);
    }

    if (zip.files['Preview/PrvText.txt']) {
      const prv = await zip.files['Preview/PrvText.txt'].async('string');
      const prvRes = restoreTextSmart(prv, effectiveMap, options);
      zip.file('Preview/PrvText.txt', prvRes.restored);
    }

    const outBuf = await zip.generateAsync({ type: 'nodebuffer' });
    return {
      restoredBuffer: outBuf,
      restoredFilename: `${baseName}_원상복구.hwpx`,
      restoredMimeType: 'application/vnd.hancom.hwpx',
      restoredMarkdown: restoredTextResult.restored,
      replacedCount: Math.max(fileReplaced, restoredTextResult.replacedCount),
      matchedTokens:
        fileMatched.size > 0 ? Array.from(fileMatched) : restoredTextResult.matchedTokens,
      format: 'hwpx'
    };
  }

  // 3. 구형 HWP 원상복구 (kordoc patchHwp 시도 후 실패 시 HWPX로 출력)
  if (ext === '.hwp' || extracted.format === 'hwp') {
    try {
      const kordoc = optionalRequire('kordoc');
      if (kordoc && typeof kordoc.patchHwp === 'function') {
        const patchRes = await kordoc.patchHwp(new Uint8Array(buffer), restoredTextResult.restored);
        if (patchRes?.success && patchRes.data && patchRes.applied > 0) {
          return {
            restoredBuffer: Buffer.from(patchRes.data),
            restoredFilename: `${baseName}_원상복구.hwp`,
            restoredMimeType: 'application/x-hwp',
            restoredMarkdown: restoredTextResult.restored,
            replacedCount: restoredTextResult.replacedCount,
            matchedTokens: restoredTextResult.matchedTokens,
            format: 'hwp'
          };
        }
      }
    } catch {
      // fallback to HWPX generation
    }

    const hwpxBuf = await generateHwpxFromMarkdown(restoredTextResult.restored);
    return {
      restoredBuffer: hwpxBuf,
      restoredFilename: `${baseName}_원상복구.hwpx`,
      restoredMimeType: 'application/vnd.hancom.hwpx',
      restoredMarkdown: restoredTextResult.restored,
      replacedCount: restoredTextResult.replacedCount,
      matchedTokens: restoredTextResult.matchedTokens,
      format: 'hwpx'
    };
  }

  // 4. XLSX 서식 보존 원상복구
  if (ext === '.xlsx' || ext === '.xls' || extracted.format === 'xlsx') {
    const wb = XLSX.read(buffer, { type: 'buffer' });
    let cellReplaced = 0;
    const cellMatched = new Set<string>();

    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName];
      for (const addr of Object.keys(sheet)) {
        if (addr.startsWith('!')) continue;
        const cell = sheet[addr];
        if (cell && typeof cell.v === 'string') {
          const res = restoreTextSmart(cell.v, effectiveMap, options);
          if (res.replacedCount > 0) {
            cell.v = res.restored;
            cell.w = res.restored;
            cellReplaced += res.replacedCount;
            res.matchedTokens.forEach((t) => cellMatched.add(t));
          }
        }
      }
    }

    const outBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    return {
      restoredBuffer: outBuf,
      restoredFilename: `${baseName}_원상복구.xlsx`,
      restoredMimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      restoredMarkdown: restoredTextResult.restored,
      replacedCount: Math.max(cellReplaced, restoredTextResult.replacedCount),
      matchedTokens:
        cellMatched.size > 0 ? Array.from(cellMatched) : restoredTextResult.matchedTokens,
      format: 'xlsx'
    };
  }

  // 5. PPTX 서식 보존 원상복구
  if (ext === '.pptx' || extracted.format === 'pptx') {
    const zip = await JSZip.loadAsync(buffer);
    let slideReplaced = 0;
    const slideMatched = new Set<string>();

    const xmlNames = Object.keys(zip.files).filter(
      (n) => /^ppt\/(slides\/slide\d+|notesSlides\/notesSlide\d+)\.xml$/i.test(n)
    );
    for (const xn of xmlNames) {
      const xml = await zip.files[xn].async('string');
      const updated = xml.replace(
        /(<a:t[^>]*>)([\s\S]*?)(<\/a:t>)/g,
        (_m, open, content, close) => {
          const decoded = decodeXml(content);
          const res = restoreTextSmart(decoded, effectiveMap, options);
          if (res.replacedCount > 0) {
            slideReplaced += res.replacedCount;
            res.matchedTokens.forEach((t) => slideMatched.add(t));
            return `${open}${escapeXml(res.restored)}${close}`;
          }
          return _m;
        }
      );
      zip.file(xn, updated);
    }

    const outBuf = await zip.generateAsync({ type: 'nodebuffer' });
    return {
      restoredBuffer: outBuf,
      restoredFilename: `${baseName}_원상복구.pptx`,
      restoredMimeType:
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      restoredMarkdown: restoredTextResult.restored,
      replacedCount: Math.max(slideReplaced, restoredTextResult.replacedCount),
      matchedTokens:
        slideMatched.size > 0 ? Array.from(slideMatched) : restoredTextResult.matchedTokens,
      format: 'pptx'
    };
  }

  // 6. 그 외 텍스트/마크다운/HTML/CSV/JSON
  const rawStr = buffer.toString('utf-8');
  const rawRes = restoreTextSmart(rawStr, effectiveMap, options);
  const finalExt = ext || '.md';
  return {
    restoredBuffer: Buffer.from(rawRes.restored, 'utf-8'),
    restoredFilename: `${baseName}_원상복구${finalExt}`,
    restoredMimeType: finalExt === '.md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8',
    restoredMarkdown: rawRes.restored,
    replacedCount: rawRes.replacedCount,
    matchedTokens: rawRes.matchedTokens,
    format: finalExt.replace('.', '')
  };
}
