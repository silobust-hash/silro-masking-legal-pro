/**
 * 모든 형식의 문서·사진·영상·음성 파일을 구조화된 마크다운(Markdown)으로 변환하는 통합 추출기.
 *
 * 지원 포맷:
 * - 한글 문서: HWP (5.x / 3.x), HWPX, HWPML
 * - 오피스 문서: DOCX, DOC, RTF, XLSX, XLS, CSV, TSV, PPTX
 * - PDF 문서: 텍스트 PDF + 스캔 이미지 PDF (자동 OCR 폴백)
 * - 사진/이미지: PNG, JPG, JPEG, WEBP, HEIC, TIFF, BMP, GIF (macOS Vision OCR + Tesseract 폴백)
 * - 영상/음성: MP4, MOV, AVI, MKV, WEBM, M4V, MP3, WAV, M4A, AAC, OGG, FLAC
 *   (메타데이터 + 자막 트랙 + 영상 키프레임 화면 OCR + 로컬 음성인식 STT)
 * - 텍스트/데이터: MD, TXT, JSON, HTML, XML
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { execFile } from 'child_process';
import { randomBytes } from 'crypto';
import { promisify } from 'util';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import mammoth from 'mammoth';

/**
 * 있으면 쓰고 없으면 넘어가는 선택 모듈(kordoc·tesseract.js)을 불러온다.
 * 화면 프로그램을 만들 때 "모듈 없음" 경고가 뜨지 않도록 묶음 도구를 거치지 않고 실행 때 찾는다.
 */
function optionalRequire(name: string): any {
  const { createRequire } = require('module') as typeof import('module');
  return createRequire(path.join(process.cwd(), 'package.json'))(name);
}

const execFileAsync = promisify(execFile);

export interface ExtractedMarkdownResult {
  markdown: string;
  format: string;
  filename?: string;
  metadata: Record<string, unknown>;
}

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.heic', '.heif', '.tiff', '.tif', '.bmp', '.gif']);
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.avi', '.mkv', '.webm', '.m4v', '.wmv', '.flv']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.wma', '.opus']);

/**
 * macOS 네이티브 Vision/PDF/AVFoundation 헬퍼 바이너리 준비 및 실행.
 */
async function getMacMediaHelperPath(): Promise<string | null> {
  if (process.platform !== 'darwin') return null;

  const prebuiltCandidates = [
    path.resolve(process.cwd(), '../../scripts/silro-media-helper'),
    path.resolve(process.cwd(), '../scripts/silro-media-helper'),
    path.resolve(process.cwd(), 'scripts/silro-media-helper'),
    path.join(os.homedir(), '.silro-masking', 'bin', 'silro-media-helper')
  ];
  for (const candidate of prebuiltCandidates) {
    try {
      if (fs.existsSync(candidate)) {
        const stat = fs.statSync(candidate);
        if (stat.size > 1000) return candidate;
      }
    } catch {
      // ignore
    }
  }

  const binDir = path.join(os.homedir(), '.silro-masking', 'bin');
  try {
    fs.mkdirSync(binDir, { recursive: true, mode: 0o700 });
  } catch {
    return null;
  }
  const binPath = path.join(binDir, 'silro-media-helper');

  // Locate source .m file relative to repo root
  const candidates = [
    path.resolve(process.cwd(), '../../scripts/silro-media-helper.m'),
    path.resolve(process.cwd(), '../scripts/silro-media-helper.m'),
    path.resolve(process.cwd(), 'scripts/silro-media-helper.m')
  ];
  const srcPath = candidates.find((p) => {
    try {
      return fs.existsSync(p);
    } catch {
      return false;
    }
  });

  if (!srcPath) return null;

  try {
    await execFileAsync('clang', [
      '-O2',
      '-fobjc-arc',
      '-Wno-deprecated-declarations',
      '-framework', 'Foundation',
      '-framework', 'Vision',
      '-framework', 'PDFKit',
      '-framework', 'AppKit',
      '-framework', 'AVFoundation',
      '-framework', 'CoreMedia',
      '-framework', 'CoreGraphics',
      '-framework', 'Speech',
      srcPath,
      '-o', binPath
    ], { timeout: 20000 });
    return binPath;
  } catch {
    return null;
  }
}

/**
 * 올린 파일을 잠깐 내려놓는 자리.
 * 시스템 공용 임시 폴더가 아니라 ~/.silro-masking/tmp(본인만 읽기)에 두고, 작업이 끝나면 지운다.
 * 프로그램이 도중에 꺼져 남은 파일은 다음에 켤 때 치운다.
 */
function getPrivateTmpDir(): string {
  const dir = path.join(os.homedir(), '.silro-masking', 'tmp');
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.chmodSync(dir, 0o700);
    return dir;
  } catch {
    return os.tmpdir();
  }
}

let staleTmpCleaned = false;
function cleanStaleTmpFiles(dir: string): void {
  if (staleTmpCleaned) return;
  staleTmpCleaned = true;
  try {
    const cutoff = Date.now() - 60 * 60 * 1000;
    for (const name of fs.readdirSync(dir)) {
      if (!name.startsWith('silro-upload-')) continue;
      const full = path.join(dir, name);
      try {
        if (fs.statSync(full).mtimeMs < cutoff) fs.rmSync(full, { force: true });
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
}

async function withTempFile<T>(buffer: Buffer, ext: string, fn: (tmpPath: string) => Promise<T>): Promise<T> {
  const safeExt = (ext.startsWith('.') ? ext : `.${ext}`).replace(/[^.A-Za-z0-9]/g, '').slice(0, 12) || '.bin';
  const dir = getPrivateTmpDir();
  cleanStaleTmpFiles(dir);
  const tmpPath = path.join(dir, `silro-upload-${Date.now()}-${randomBytes(8).toString('hex')}${safeExt}`);
  await fs.promises.writeFile(tmpPath, buffer, { mode: 0o600 });
  try {
    return await fn(tmpPath);
  } finally {
    // 받아쓰기·자막 추출이 옆에 만든 파일(같은 이름 머리)까지 함께 지운다
    const base = path.basename(tmpPath, path.extname(tmpPath));
    try {
      for (const name of await fs.promises.readdir(dir)) {
        if (name.startsWith(base)) await fs.promises.rm(path.join(dir, name), { force: true });
      }
    } catch {
      // ignore cleanup error
    }
  }
}

/**
 * kordoc 동적 로드 (설치되어 있으면 HWP 5.x/3.x, HWPX, PDF, DOCX, XLSX, XLS를 고품질 마크다운으로 파싱).
 */
function loadKordoc(): any | null {
  try {
    return optionalRequire('kordoc');
  } catch {
    return null;
  }
}

/**
 * 파일 확장자 및 매직바이트 기반 포맷 판별.
 */
export async function detectUniversalFormat(buffer: Buffer, filename?: string): Promise<string> {
  const ext = filename ? path.extname(filename).toLowerCase() : '';

  if (IMAGE_EXTS.has(ext)) return 'image';
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (ext === '.hwpx') return 'hwpx';
  if (ext === '.hwp' || ext === '.hwp3' || ext === '.hwpml') return 'hwp';
  if (ext === '.docx') return 'docx';
  if (ext === '.doc' || ext === '.rtf') return 'doc';
  if (ext === '.xlsx' || ext === '.xls') return 'xlsx';
  if (ext === '.pptx' || ext === '.ppt') return 'pptx';
  if (ext === '.pdf') return 'pdf';
  if (ext === '.csv' || ext === '.tsv') return 'csv';
  if (ext === '.json') return 'json';
  if (ext === '.md' || ext === '.markdown') return 'md';
  if (ext === '.html' || ext === '.htm') return 'html';
  if (ext === '.txt' || ext === '.log' || ext === '.srt' || ext === '.vtt') return 'txt';

  if (buffer.length >= 4) {
    // PDF
    if (buffer.toString('utf-8', 0, 4) === '%PDF') return 'pdf';
    // PNG
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'image';
    // JPEG
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image';
    // GIF
    if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) return 'image';
    // BMP
    if (buffer[0] === 0x42 && buffer[1] === 0x4d) return 'image';
    // TIFF
    if (
      (buffer[0] === 0x49 && buffer[1] === 0x49 && buffer[2] === 0x2a && buffer[3] === 0x00) ||
      (buffer[0] === 0x4d && buffer[1] === 0x4d && buffer[2] === 0x00 && buffer[3] === 0x2a)
    ) {
      return 'image';
    }
    // WEBP / WAV / AVI (RIFF)
    if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF') {
      const sub = buffer.toString('ascii', 8, 12);
      if (sub === 'WEBP') return 'image';
      if (sub === 'WAVE') return 'audio';
      if (sub === 'AVI ') return 'video';
    }
    // MP4 / MOV / M4A / HEIC (ftyp at offset 4)
    if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp') {
      const brand = buffer.toString('ascii', 8, 12).toLowerCase();
      if (brand.startsWith('heic') || brand.startsWith('heix') || brand.startsWith('mif1')) return 'image';
      if (brand.startsWith('m4a')) return 'audio';
      return 'video';
    }
    // ID3 (MP3)
    if (buffer.toString('ascii', 0, 3) === 'ID3' || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)) {
      return 'audio';
    }
    // OLE2 (HWP / XLS / DOC)
    if (
      buffer.length >= 8 &&
      buffer[0] === 0xd0 &&
      buffer[1] === 0xcf &&
      buffer[2] === 0x11 &&
      buffer[3] === 0xe0
    ) {
      const sample = buffer.toString('latin1', 0, Math.min(16384, buffer.length));
      if (/HWP\s?Document/i.test(sample) || /FileHeader/.test(sample)) return 'hwp';
      if (/Workbook|Book/i.test(sample)) return 'xlsx';
      return 'doc';
    }
    // ZIP (DOCX / XLSX / PPTX / HWPX)
    if (buffer[0] === 0x50 && buffer[1] === 0x4b) {
      try {
        const zip = await JSZip.loadAsync(buffer);
        const names = Object.keys(zip.files);
        if (names.some((n) => /^Contents\/section\d+\.xml$/i.test(n) || n === 'Contents/header.xml')) {
          return 'hwpx';
        }
        if (names.some((n) => n.startsWith('word/'))) return 'docx';
        if (names.some((n) => n.startsWith('xl/'))) return 'xlsx';
        if (names.some((n) => n.startsWith('ppt/'))) return 'pptx';
      } catch {
        // fallback to header scan
      }
    }
  }

  return 'txt';
}

/**
 * HWP 5.x 바이너리(OLE2) 내장 파서 (kordoc 미설치 환경을 위한 순수 JS 폴백).
 */
function extractHwpBinaryFallback(buffer: Buffer): string {
  try {
    const CFB = require('cfb');
    const container = CFB.read(buffer, { type: 'buffer' });

    // 1. PrvText (미리보기 텍스트 스트림, UTF-16LE) 확인
    const prvEntry = CFB.find(container, '/PrvText');
    let prvText = '';
    if (prvEntry && prvEntry.content) {
      prvText = Buffer.from(prvEntry.content).toString('utf16le').replace(/\0/g, '').trim();
    }

    // 2. FileHeader 확인 (압축 여부: offset 36 bit 0)
    const headerEntry = CFB.find(container, '/FileHeader');
    let isCompressed = true;
    if (headerEntry && headerEntry.content && headerEntry.content.length >= 40) {
      const flags = Buffer.from(headerEntry.content).readUInt32LE(36);
      isCompressed = (flags & 1) !== 0;
    }

    // 3. BodyText/Section0, Section1... 레코드 스캔 (HWPTAG_PARA_TEXT = 67)
    const paragraphs: string[] = [];
    for (let idx = 0; idx < 30; idx++) {
      const secEntry = CFB.find(container, `/BodyText/Section${idx}`);
      if (!secEntry || !secEntry.content) break;
      let raw: Buffer = Buffer.from(secEntry.content);
      if (isCompressed) {
        try {
          raw = zlib.inflateRawSync(raw);
        } catch {
          try {
            raw = zlib.inflateSync(raw);
          } catch {
            continue;
          }
        }
      }

      let offset = 0;
      while (offset + 4 <= raw.length) {
        const header = raw.readUInt32LE(offset);
        offset += 4;
        const tagId = header & 0x3ff;
        let size = (header >>> 20) & 0xfff;
        if (size === 0xfff) {
          if (offset + 4 > raw.length) break;
          size = raw.readUInt32LE(offset);
          offset += 4;
        }
        if (offset + size > raw.length) break;

        // HWPTAG_PARA_TEXT = 67 (0x43)
        if (tagId === 67 && size > 0) {
          const slice = raw.subarray(offset, offset + size);
          let line = '';
          for (let i = 0; i + 1 < slice.length; i += 2) {
            const code = slice.readUInt16LE(i);
            if (code === 0) continue;
            if (code === 10 || code === 13) {
              line += '\n';
            } else if (code === 9) {
              line += '\t';
            } else if (code < 32) {
              // HWP 확장 컨트롤 문자는 16바이트(8 wchar) 차지하는 경우가 있음 (1~9, 11~12, 14~23)
              if (
                (code >= 1 && code <= 8) ||
                code === 11 ||
                code === 12 ||
                (code >= 14 && code <= 23)
              ) {
                i += 14; // 총 16바이트 건너뜀
              }
            } else {
              line += String.fromCharCode(code);
            }
          }
          const cleaned = line.trim();
          if (cleaned) paragraphs.push(cleaned);
        }
        offset += size;
      }
    }

    if (paragraphs.length > 0) {
      return paragraphs.join('\n\n');
    }
    if (prvText) return prvText;
  } catch {
    // ignore
  }
  return '';
}

/**
 * HWPX (ZIP+XML) 내장 마크다운 변환기 (문단 + 표 구조 보존).
 */
async function extractHwpxMarkdownFallback(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const sectionPaths = Object.keys(zip.files)
    .filter((p) => /^Contents\/section\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = parseInt(a.match(/section(\d+)/i)?.[1] ?? '0', 10);
      const nb = parseInt(b.match(/section(\d+)/i)?.[1] ?? '0', 10);
      return na - nb;
    });

  const decodeEntities = (s: string) =>
    s
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");

  const blocks: string[] = [];
  for (const secPath of sectionPaths) {
    const xml = await zip.files[secPath].async('string');
    const pMatches = xml.match(/<hp:p[\s\S]*?<\/hp:p>/g) ?? [];
    for (const pXml of pMatches) {
      const tMatches = Array.from(pXml.matchAll(/<hp:t[^>]*>([\s\S]*?)<\/hp:t>/g));
      const text = tMatches
        .map((m) => decodeEntities(m[1].replace(/<[^>]+>/g, '')).trim())
        .filter(Boolean)
        .join(' ');
      if (text) blocks.push(text);
    }
  }
  return blocks.join('\n\n');
}

/**
 * DOCX 내장 마크다운 변환기 (제목, 문단, 표를 마크다운으로 변환).
 */
async function extractDocxMarkdownFallback(buffer: Buffer): Promise<string> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const docFile = zip.file('word/document.xml');
    if (docFile) {
      const xml = await docFile.async('string');
      const decodeXml = (s: string) =>
        s
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&amp;/g, '&')
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'");

      const extractParaText = (pXml: string): string => {
        const headingMatch = pXml.match(/<w:pStyle\s+w:val="Heading(\d)"/i);
        const runs = Array.from(pXml.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g))
          .map((m) => decodeXml(m[1]))
          .join('');
        const trimmed = runs.trim();
        if (!trimmed) return '';
        if (headingMatch) {
          const level = Math.min(6, Math.max(1, parseInt(headingMatch[1], 10)));
          return `${'#'.repeat(level)} ${trimmed}`;
        }
        return trimmed;
      };

      // 순차적으로 표(<w:tbl>)와 일반 문단(<w:p>) 추출
      const bodyMatch = xml.match(/<w:body[^>]*>([\s\S]*?)<\/w:body>/);
      const bodyXml = bodyMatch ? bodyMatch[1] : xml;
      const tokens = bodyXml.match(/<w:tbl[\s\S]*?<\/w:tbl>|<w:p[\s>][\s\S]*?<\/w:p>/g) ?? [];
      const out: string[] = [];

      for (const token of tokens) {
        if (token.startsWith('<w:tbl')) {
          const rows = token.match(/<w:tr[\s>][\s\S]*?<\/w:tr>/g) ?? [];
          const tableMatrix: string[][] = [];
          for (const r of rows) {
            const cells = r.match(/<w:tc[\s>][\s\S]*?<\/w:tc>/g) ?? [];
            const rowCells = cells.map((c) => {
              const paras = c.match(/<w:p[\s>][\s\S]*?<\/w:p>/g) ?? [];
              return paras
                .map((p) =>
                  Array.from(p.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g))
                    .map((m) => decodeXml(m[1]))
                    .join('')
                    .trim()
                )
                .filter(Boolean)
                .join(' ')
                .replace(/\|/g, '\\|');
            });
            if (rowCells.length > 0) tableMatrix.push(rowCells);
          }
          if (tableMatrix.length > 0) {
            const colCount = Math.max(...tableMatrix.map((r) => r.length));
            const normalized = tableMatrix.map((r) => {
              const copy = [...r];
              while (copy.length < colCount) copy.push('');
              return copy;
            });
            const headerLine = `| ${normalized[0].join(' | ')} |`;
            const sepLine = `| ${normalized[0].map(() => '---').join(' | ')} |`;
            const bodyLines = normalized.slice(1).map((r) => `| ${r.join(' | ')} |`);
            out.push([headerLine, sepLine, ...bodyLines].join('\n'));
          }
        } else {
          const pText = extractParaText(token);
          if (pText) out.push(pText);
        }
      }

      if (out.length > 0) {
        return out.join('\n\n');
      }
    }
  } catch {
    // fallback to mammoth
  }

  const res = await mammoth.extractRawText({ buffer });
  return res.value.trim();
}

/**
 * PPTX 슬라이드 + 노트 마크다운 추출기.
 */
async function extractPptxMarkdown(buffer: Buffer): Promise<{ markdown: string; slideCount: number }> {
  const zip = await JSZip.loadAsync(buffer);
  const slideRe = /^ppt\/slides\/slide(\d+)\.xml$/i;
  const slideNames = Object.keys(zip.files)
    .filter((n) => slideRe.test(n))
    .sort((a, b) => {
      const na = parseInt(a.match(slideRe)?.[1] ?? '0', 10);
      const nb = parseInt(b.match(slideRe)?.[1] ?? '0', 10);
      return na - nb;
    });

  const decodeXml = (s: string) =>
    s
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");

  const extractSlideLines = (xml: string): string[] => {
    const paras = xml.match(/<a:p[\s>][\s\S]*?<\/a:p>/g) ?? [];
    const lines: string[] = [];
    for (const p of paras) {
      const texts = Array.from(p.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g))
        .map((m) => decodeXml(m[1]))
        .join('')
        .trim();
      if (texts) lines.push(`- ${texts}`);
    }
    return lines;
  };

  const sections: string[] = [];
  for (let i = 0; i < slideNames.length; i++) {
    const sName = slideNames[i];
    const xml = await zip.files[sName].async('string');
    const lines = extractSlideLines(xml);
    const noteName = sName.replace('ppt/slides/slide', 'ppt/notesSlides/notesSlide');
    let noteLines: string[] = [];
    if (zip.files[noteName]) {
      const noteXml = await zip.files[noteName].async('string');
      noteLines = extractSlideLines(noteXml);
    }

    const block: string[] = [`### 슬라이드 ${i + 1}`];
    if (lines.length > 0) block.push(lines.join('\n'));
    if (noteLines.length > 0) {
      block.push(`> **발표자 노트**\n> ${noteLines.join('\n> ')}`);
    }
    sections.push(block.join('\n\n'));
  }

  return {
    markdown: sections.join('\n\n---\n\n'),
    slideCount: slideNames.length
  };
}

/**
 * XLSX / XLS / CSV → 마크다운 표 변환기.
 */
function extractSpreadsheetMarkdown(buffer: Buffer): { markdown: string; sheetCount: number } {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const sections: string[] = [];

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    const rows: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as unknown[][];
    const nonEmptyRows = rows.filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''));
    if (nonEmptyRows.length === 0) continue;

    const colCount = Math.max(...nonEmptyRows.map((r) => r.length));
    const normalized = nonEmptyRows.map((r) => {
      const arr = r.map((c) => String(c ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim());
      while (arr.length < colCount) arr.push('');
      return arr;
    });

    const header = `| ${normalized[0].join(' | ')} |`;
    const sep = `| ${normalized[0].map(() => '---').join(' | ')} |`;
    const body = normalized.slice(1).map((r) => `| ${r.join(' | ')} |`);
    sections.push(`### 시트: ${sheetName}\n\n${[header, sep, ...body].join('\n')}`);
  }

  return {
    markdown: sections.join('\n\n'),
    sheetCount: wb.SheetNames.length
  };
}

/**
 * 이미지 파일 → OCR 마크다운 변환기 (macOS Vision 우선, Tesseract.js 폴백).
 */
async function extractImageMarkdown(buffer: Buffer, filename?: string): Promise<{ markdown: string; engine: string }> {
  const ext = filename ? path.extname(filename) || '.png' : '.png';
  const helper = await getMacMediaHelperPath();

  if (helper) {
    // 도우미가 드물게 한 번 실패하는 일이 있어 한 번 더 해 본다
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const text = await withTempFile(buffer, ext, async (tmpPath) => {
          const { stdout } = await execFileAsync(helper, ['image', tmpPath], {
            timeout: 30000,
            maxBuffer: 10 * 1024 * 1024
          });
          return stdout.trim();
        });
        if (text) {
          return {
            markdown: `### 이미지 OCR 추출 내용 (${filename || 'image'})\n\n${text}`,
            engine: 'apple-vision-ko'
          };
        }
        break; // 글자가 없는 사진이다
      } catch (err: any) {
        // 실패 이유만 실행 기록에 남긴다 (파일 내용·이름은 남기지 않는다)
        console.error(
          '[silro] 사진 글자 인식 도우미 실패:',
          `code=${String(err?.code ?? '')} signal=${String(err?.signal ?? '')} killed=${String(err?.killed ?? '')}`,
          String(err?.stderr ?? err?.message ?? '').slice(-300).replace(/silro-upload-[^\s'"]+/g, '<임시파일>')
        );
        // 제한 시간에 걸린 것이면(운영체제의 글자 인식이 응답하지 않음) 더 기다리게 하지 않는다
        if (err?.killed) break;
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
  }

  try {
    const Tesseract = optionalRequire('tesseract.js');
    const worker = await Tesseract.createWorker('kor+eng');
    const ret = await worker.recognize(buffer);
    await worker.terminate();
    const text = (ret?.data?.text || '').trim();
    return {
      markdown: `### 이미지 OCR 추출 내용 (${filename || 'image'})\n\n${text || '(인식된 텍스트가 없습니다)'}`,
      engine: 'tesseract-kor-eng'
    };
  } catch {
    return {
      markdown: `### 이미지 파일 (${filename || 'image'})\n\n(이미지 내 텍스트가 없거나 OCR 엔진을 실행할 수 없습니다.)`,
      engine: 'none'
    };
  }
}

/**
 * 영상 / 음성 파일 → 메타데이터 + 자막 + 화면 키프레임 OCR + 로컬 음성인식(STT) 마크다운 변환기.
 */
async function extractVideoOrAudioMarkdown(
  buffer: Buffer,
  format: 'video' | 'audio',
  filename?: string
): Promise<{ markdown: string; metadata: Record<string, unknown> }> {
  const ext = filename ? path.extname(filename) || (format === 'video' ? '.mp4' : '.mp3') : format === 'video' ? '.mp4' : '.mp3';
  const helper = await getMacMediaHelperPath();
  const sections: string[] = [`### ${format === 'video' ? '영상' : '음성'} 파일 분석 (${filename || format})`];
  const meta: Record<string, unknown> = { mediaType: format };

  await withTempFile(buffer, ext, async (tmpPath) => {
    // 1. ffprobe로 상세 미디어 메타데이터 추출
    try {
      const { stdout } = await execFileAsync(
        'ffprobe',
        ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', tmpPath],
        { timeout: 15000 }
      );
      const info = JSON.parse(stdout);
      const dur = parseFloat(info?.format?.duration || '0');
      if (dur > 0) meta.durationSeconds = Math.round(dur * 10) / 10;
      const tags = info?.format?.tags || {};
      if (tags.creation_time) meta.creationTime = tags.creation_time;
      if (tags.title) meta.title = tags.title;
      if (tags.artist) meta.artist = tags.artist;
      if (tags.comment) meta.comment = tags.comment;

      const metaLines: string[] = [];
      if (filename) metaLines.push(`- **파일명**: ${filename}`);
      if (meta.durationSeconds) metaLines.push(`- **재생 시간**: ${meta.durationSeconds}초`);
      if (tags.creation_time) metaLines.push(`- **생성 일시**: ${tags.creation_time}`);
      if (tags.title) metaLines.push(`- **제목 메타데이터**: ${tags.title}`);
      if (tags.artist) metaLines.push(`- **작성자/아티스트**: ${tags.artist}`);
      if (tags.comment) metaLines.push(`- **설명/코멘트**: ${tags.comment}`);
      if (metaLines.length > 0) sections.push(metaLines.join('\n'));
    } catch {
      // ignore if ffprobe not installed
    }

    // 2. 내장 자막 트랙(.srt)이 있으면 추출
    try {
      const srtPath = `${tmpPath}.srt`;
      await execFileAsync('ffmpeg', ['-y', '-v', 'quiet', '-i', tmpPath, '-map', '0:s:0', srtPath], {
        timeout: 15000
      });
      if (fs.existsSync(srtPath)) {
        const srtContent = (await fs.promises.readFile(srtPath, 'utf-8')).trim();
        await fs.promises.unlink(srtPath).catch(() => {});
        if (srtContent) {
          sections.push(`#### 내장 자막 트랙\n\n\`\`\`text\n${srtContent}\n\`\`\``);
        }
      }
    } catch {
      // 자막 트랙이 없는 일반 영상
    }

    // 3. 영상인 경우: macOS Vision 키프레임 화면 OCR 실행
    if (format === 'video' && helper) {
      try {
        const { stdout } = await execFileAsync(helper, ['video', tmpPath], {
          timeout: 60000,
          maxBuffer: 10 * 1024 * 1024
        });
        const trimmed = stdout.trim();
        if (trimmed) {
          sections.push(trimmed);
        }
      } catch {
        // ignore
      }
    }

    // 4. 로컬 Whisper CLI (mlx_whisper / whisper / whisper-cli) 설치 시 음성 STT 자동 실행
    for (const cmd of ['mlx_whisper', 'whisper']) {
      try {
        const outDir = path.dirname(tmpPath);
        await execFileAsync(
          cmd,
          [tmpPath, '--language', 'ko', '--output_format', 'txt', '--output_dir', outDir],
          { timeout: 90000 }
        );
        const baseName = path.basename(tmpPath, path.extname(tmpPath));
        const txtOut = path.join(outDir, `${baseName}.txt`);
        if (fs.existsSync(txtOut)) {
          const sttText = (await fs.promises.readFile(txtOut, 'utf-8')).trim();
          await fs.promises.unlink(txtOut).catch(() => {});
          if (sttText) {
            sections.push(`### 음성 인식 녹취록 (STT)\n\n${sttText}`);
            meta.sttEngine = cmd;
            break;
          }
        }
      } catch {
        // 해당 CLI 미설치 시 다음 후보 시도
      }
    }
  });

  return {
    markdown: sections.join('\n\n'),
    metadata: meta
  };
}

/**
 * 단일 파일 버퍼를 구조화된 마크다운으로 변환하는 메인 함수.
 */
export async function extractFileToMarkdown(
  buffer: Buffer,
  filename?: string
): Promise<ExtractedMarkdownResult> {
  const format = await detectUniversalFormat(buffer, filename);
  const kordoc = loadKordoc();

  // 1. HWP / HWPX
  if (format === 'hwp' || format === 'hwpx') {
    if (kordoc) {
      try {
        const res = await kordoc.parse(buffer);
        if (res?.success && res.markdown?.trim()) {
          return {
            markdown: res.markdown.trim(),
            format,
            filename,
            metadata: (res.metadata || {}) as Record<string, unknown>
          };
        }
      } catch {
        // fallback below
      }
    }

    if (format === 'hwpx') {
      const md = await extractHwpxMarkdownFallback(buffer);
      return { markdown: md, format: 'hwpx', filename, metadata: {} };
    }

    // 구형 HWP: hwp5txt CLI 또는 내장 OLE2 파서 폴백
    const hwpText = await withTempFile(buffer, '.hwp', async (tmpPath) => {
      try {
        const { stdout } = await execFileAsync('hwp5txt', [tmpPath], {
          timeout: 20000,
          maxBuffer: 15 * 1024 * 1024
        });
        if (stdout && stdout.trim()) return stdout.trim();
      } catch {
        // fallback to internal OLE2 parser
      }
      return extractHwpBinaryFallback(buffer);
    });

    if (hwpText) {
      return { markdown: hwpText, format: 'hwp', filename, metadata: {} };
    }
    throw new Error('HWP 파일에서 텍스트를 추출할 수 없습니다. 암호 설정 여부를 확인해 주세요.');
  }

  // 2. DOCX / DOC / RTF
  if (format === 'docx' || format === 'doc') {
    if (format === 'docx' && kordoc) {
      try {
        const res = await kordoc.parse(buffer);
        if (res?.success && res.markdown?.trim()) {
          return {
            markdown: res.markdown.trim(),
            format: 'docx',
            filename,
            metadata: (res.metadata || {}) as Record<string, unknown>
          };
        }
      } catch {
        // fallback below
      }
    }
    if (format === 'docx') {
      const md = await extractDocxMarkdownFallback(buffer);
      return { markdown: md, format: 'docx', filename, metadata: {} };
    }
    // 구형 .doc / .rtf: macOS textutil 또는 LibreOffice 폴백
    if (process.platform === 'darwin') {
      const ext = filename ? path.extname(filename) || '.doc' : '.doc';
      const txt = await withTempFile(buffer, ext, async (tmpPath) => {
        const { stdout } = await execFileAsync('textutil', ['-convert', 'txt', '-stdout', tmpPath], {
          timeout: 15000,
          maxBuffer: 15 * 1024 * 1024
        });
        return stdout.trim();
      });
      return { markdown: txt, format: 'doc', filename, metadata: {} };
    }
  }

  // 3. PDF (텍스트 + 스캔 OCR 자동 결합)
  if (format === 'pdf') {
    const helper = await getMacMediaHelperPath();
    if (helper) {
      try {
        const pdfMd = await withTempFile(buffer, '.pdf', async (tmpPath) => {
          const { stdout } = await execFileAsync(helper, ['pdf', tmpPath], {
            timeout: 60000,
            maxBuffer: 20 * 1024 * 1024
          });
          return stdout.trim();
        });
        if (pdfMd && pdfMd.length >= 20) {
          return {
            markdown: pdfMd,
            format: 'pdf',
            filename,
            metadata: { engine: 'pdfkit+vision-ocr' }
          };
        }
      } catch {
        // fallback to kordoc / pdf-parse
      }
    }

    if (kordoc) {
      try {
        const res = await kordoc.parse(buffer);
        if (res?.success && res.markdown?.trim()) {
          return {
            markdown: res.markdown.trim(),
            format: 'pdf',
            filename,
            metadata: (res.metadata || {}) as Record<string, unknown>
          };
        }
      } catch {
        // fallback to pdf-parse
      }
    }

    try {
      const pdfParse = require('pdf-parse');
      const data = await pdfParse(buffer);
      return {
        markdown: (data?.text || '').trim(),
        format: 'pdf',
        filename,
        metadata: { pages: data?.numpages }
      };
    } catch (err: any) {
      throw new Error(`PDF 추출 실패: ${err?.message || String(err)}`);
    }
  }

  // 4. XLSX / XLS / CSV
  if (format === 'xlsx' || format === 'csv') {
    if (format === 'xlsx' && kordoc) {
      try {
        const res = await kordoc.parse(buffer);
        if (res?.success && res.markdown?.trim()) {
          return {
            markdown: res.markdown.trim(),
            format: 'xlsx',
            filename,
            metadata: (res.metadata || {}) as Record<string, unknown>
          };
        }
      } catch {
        // fallback to XLSX
      }
    }
    const { markdown, sheetCount } = extractSpreadsheetMarkdown(buffer);
    return {
      markdown,
      format,
      filename,
      metadata: { sheetCount }
    };
  }

  // 5. PPTX
  if (format === 'pptx') {
    const { markdown, slideCount } = await extractPptxMarkdown(buffer);
    return {
      markdown,
      format: 'pptx',
      filename,
      metadata: { slideCount }
    };
  }

  // 6. 사진 / 이미지 (OCR)
  if (format === 'image') {
    const { markdown, engine } = await extractImageMarkdown(buffer, filename);
    return {
      markdown,
      format: 'image',
      filename,
      metadata: { ocrEngine: engine }
    };
  }

  // 7. 영상 / 음성
  if (format === 'video' || format === 'audio') {
    const { markdown, metadata } = await extractVideoOrAudioMarkdown(buffer, format, filename);
    return {
      markdown,
      format,
      filename,
      metadata
    };
  }

  // 8. JSON / HTML / MD / TXT
  const rawText = buffer.toString('utf-8');
  if (format === 'json') {
    try {
      const parsed = JSON.parse(rawText);
      return {
        markdown: `\`\`\`json\n${JSON.stringify(parsed, null, 2)}\n\`\`\``,
        format: 'json',
        filename,
        metadata: {}
      };
    } catch {
      return { markdown: rawText, format: 'json', filename, metadata: {} };
    }
  }

  if (format === 'html') {
    const stripped = rawText
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, lvl, txt) => `\n${'#'.repeat(Number(lvl))} ${txt.replace(/<[^>]+>/g, '').trim()}\n`)
      .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, txt) => `\n- ${txt.replace(/<[^>]+>/g, '').trim()}`)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<[^>]+>/g, '')
      .trim();
    return { markdown: stripped, format: 'html', filename, metadata: {} };
  }

  return {
    markdown: rawText.trim(),
    format: format || 'txt',
    filename,
    metadata: {}
  };
}
