/**
 * 사무소 감사용 마스킹 이력 로그.
 *
 * 설계 원칙:
 * - 의뢰인 정보(원본 텍스트·redactionMap)는 절대 저장하지 않는다.
 * - 파일 이름도 저장하지 않는다. 사건 파일 이름에는 당사자 이름이 들어가는 일이 많기 때문이다
 *   ("홍길동_면담기록.pdf"). 파일 형식·개수·시각·프리셋·탐지건수·처리시간만 기록한다. (v2.3 변경)
 * - JSON Lines 형식(한 줄당 한 레코드)으로 추가만 가능(append-only).
 * - 사용자 홈 디렉터리(~/.silro-masking/audit.log)에 저장 — 사무소 PC 단위.
 */

import { promises as fs } from 'fs';
import path from 'path';
import os from 'os';

export interface AuditEntry {
  /** ISO 8601 timestamp */
  ts: string;
  /** 작업 종류 */
  action: 'redact' | 'extract' | 'restore';
  /** 사건 카테고리 프리셋 ID */
  presetId?: string;
  /** 마스킹 모드 */
  mode?: string;
  /** 파일 개수 (extract 시) */
  fileCount?: number;
  /** 파일 형식 (HWPX/PDF 등) */
  format?: string;
  /** 파일 크기(바이트) */
  fileBytes?: number;
  /** 텍스트 길이 (글자수) — 원본 텍스트는 저장 안 함 */
  textLength?: number;
  /** 탐지된 PII 건수 */
  piiCount?: number;
  /** 처리시간 (ms) */
  processingTimeMs?: number;
  /** 탐지 타입별 건수 (값은 저장 안 함) */
  byType?: Record<string, number>;
  /** 원격 호스트(localhost 외 사용 시) */
  remoteAddr?: string;
}

function getAuditDir(): string {
  return path.join(os.homedir(), '.silro-masking');
}

function getAuditPath(): string {
  return path.join(getAuditDir(), 'audit.log');
}

async function ensureDir(): Promise<void> {
  const dir = getAuditDir();
  try {
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  } catch (e) {
    // 디렉터리 생성 실패 시 조용히 무시 — 로깅은 보조 기능, 메인 마스킹은 계속
  }
}

let legacyScrubbed = false;

/**
 * v2.2까지는 기록에 파일 이름이 들어갔다. 프로그램을 켠 뒤 처음 기록할 때 옛 줄에서 파일 이름을 지운다.
 */
async function scrubLegacyFilenames(): Promise<void> {
  if (legacyScrubbed) return;
  legacyScrubbed = true;
  try {
    const file = getAuditPath();
    const content = await fs.readFile(file, 'utf-8');
    if (!content.includes('"filename"')) return;
    const cleaned = content
      .split('\n')
      .map((line) => {
        if (!line.includes('"filename"')) return line;
        try {
          const obj = JSON.parse(line);
          delete obj.filename;
          return JSON.stringify(obj);
        } catch {
          return '';
        }
      })
      .filter((line, idx, arr) => line.length > 0 || idx === arr.length - 1)
      .join('\n');
    await fs.writeFile(file, cleaned, { mode: 0o600 });
    await fs.chmod(file, 0o600).catch(() => {});
  } catch {
    // 기록 파일이 없거나 못 읽으면 넘어간다
  }
}

/**
 * 한 줄 append. 실패는 stderr에만 남기고 throw하지 않음(메인 동작에 영향 X).
 */
export async function appendAudit(entry: AuditEntry): Promise<void> {
  try {
    await ensureDir();
    await scrubLegacyFilenames();
    const line = JSON.stringify(entry) + '\n';
    await fs.appendFile(getAuditPath(), line, { mode: 0o600 });
  } catch (e: any) {
    console.error('[audit-log] append failed:', e?.message);
  }
}

/**
 * 최근 N건 조회 (사무소 감사용).
 */
export async function readRecentAudits(limit: number = 100): Promise<AuditEntry[]> {
  try {
    const content = await fs.readFile(getAuditPath(), 'utf-8');
    const lines = content.split('\n').filter((l) => l.trim().length > 0);
    const recent = lines.slice(-limit);
    return recent
      .map((l) => {
        try {
          const entry = JSON.parse(l) as AuditEntry & { filename?: string };
          delete entry.filename;
          return entry as AuditEntry;
        } catch {
          return null;
        }
      })
      .filter((e): e is AuditEntry => e !== null);
  } catch (e: any) {
    if (e?.code === 'ENOENT') return [];
    throw e;
  }
}

/**
 * 일자별 집계 (마지막 N일).
 */
export async function summarizeAudits(days: number = 30): Promise<{
  totalCalls: number;
  totalPii: number;
  byDay: Record<string, { calls: number; pii: number }>;
  byPreset: Record<string, number>;
  byAction: Record<string, number>;
}> {
  const entries = await readRecentAudits(10000);
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;

  const byDay: Record<string, { calls: number; pii: number }> = {};
  const byPreset: Record<string, number> = {};
  const byAction: Record<string, number> = {};
  let totalCalls = 0;
  let totalPii = 0;

  for (const e of entries) {
    const t = Date.parse(e.ts);
    if (isNaN(t) || t < cutoff) continue;
    totalCalls++;
    totalPii += e.piiCount ?? 0;
    const day = e.ts.slice(0, 10);
    if (!byDay[day]) byDay[day] = { calls: 0, pii: 0 };
    byDay[day].calls++;
    byDay[day].pii += e.piiCount ?? 0;
    if (e.presetId) byPreset[e.presetId] = (byPreset[e.presetId] ?? 0) + 1;
    byAction[e.action] = (byAction[e.action] ?? 0) + 1;
  }

  return { totalCalls, totalPii, byDay, byPreset, byAction };
}
