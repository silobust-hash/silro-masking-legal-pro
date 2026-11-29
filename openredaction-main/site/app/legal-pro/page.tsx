'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import LegalProHeader from '@/components/LegalProHeader';
import LegalProFooter from '@/components/LegalProFooter';
import {
  Loader2,
  Copy,
  Check,
  Download,
  Upload,
  RotateCcw,
  Shield,
  AlertCircle,
  FileText,
  X,
  ArrowRight,
  FileCheck,
  Plus,
  Trash2,
  History,
  Sparkles,
  Image as ImageIcon,
  Video,
  FileSpreadsheet,
  KeyRound,
  Pencil,
  AlertTriangle
} from 'lucide-react';

interface CasePresetInfo {
  id: string;
  category: string;
  label: string;
  description: string;
  laws: string[];
  recommendedMode: string;
}

interface DetectionItem {
  type: string;
  value: string;
  placeholder: string;
  position: [number, number];
  severity?: string;
}

interface RedactStats {
  piiCount: number;
  processingTimeMs: number;
  byType: Record<string, number>;
}

interface ExtractedFileSummary {
  filename: string;
  format: string;
  category: string;
  sizeBytes: number;
  warnings?: string[];
}

interface RedactResponse {
  redacted: string;
  markdownOutput?: string;
  detections: DetectionItem[];
  redactionMap: Record<string, string>;
  nameCandidates?: string[];
  stats: RedactStats;
  sourceText?: string;
  format?: string;
  category?: string;
  metadata?: Record<string, unknown>;
  files?: ExtractedFileSummary[];
  warnings?: string[];
  error?: string;
}

interface SavedSessionItem {
  id: string;
  title: string;
  createdAt: string;
  piiCount: number;
  redactionMap: Record<string, string>;
}

const STORAGE_SESSIONS_KEY = 'silro_legal_pro_sessions_v2';

const MODE_OPTIONS: Array<{ id: string; label: string; description: string; restorable: boolean }> = [
  {
    id: 'placeholder',
    label: '번호표 방식 (추천 · 복원 가능)',
    description: '[성명_1], [회사명_1]처럼 번호표로 바꾸고, 나중에 원래 내용으로 되돌립니다',
    restorable: true
  },
  {
    id: 'token-replace',
    label: '가짜 이름 방식 (복원 가능)',
    description: '김민준, (주)한국테크 같은 자연스러운 가짜 이름으로 바꾸고, 나중에 되돌립니다',
    restorable: true
  },
  {
    id: 'mask-middle',
    label: '가운데 가리기 (복원 불가)',
    description: '박○○, 010-****-1234처럼 일부만 보이게 합니다. 외부 제출·공개용',
    restorable: false
  },
  {
    id: 'format-preserving',
    label: '자릿수 유지 가리기 (복원 불가)',
    description: '주민번호·계좌의 자릿수와 하이픈 모양만 남깁니다',
    restorable: false
  }
];

const RESTORE_EXTENSIONS = ['docx', 'hwpx', 'hwp', 'xlsx', 'pptx', 'md', 'markdown', 'txt'];
const MISSED_LABELS = ['성명', '회사명', '주소', '연락처', '지정항목'];

/** 파일 이름으로 쓸 수 없는 글자를 빼고 확장자를 뗀다 */
function toBaseName(title: string): string {
  const noExt = title.replace(/\.[A-Za-z0-9]{1,8}$/, '');
  const cleaned = noExt.replace(/[\\/:*?"<>|]/g, '_').trim();
  return cleaned || '실로마스킹';
}

function escapeRegExp(v: string): string {
  return v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const DEFAULT_SAMPLE = `# 부당해고 및 임금체불 사건 상담일지

## 1. 당사자 기본정보
- 근로자(진정인): 성명: 김철수 (주민등록번호: 850101-1234566, 연락처: 010-1234-5678)
- 주소: 서울특별시 강남구 테헤란로 152, 10층
- 사용자(피진정인): 상호(법인명): 주식회사 한동산업 (사업자등록번호: 220-81-62517, 대표자: 박영수)
- 사내 시스템 계정: 아이디: chulsoo_kim / 비밀번호: Hdong!2026#

## 2. 사건 경위 및 쟁점
의뢰인 김철수는 주식회사 한동산업에서 2024년 3월 1일부터 근무하다가 2026년 4월 1일자로 해고통보를 받았습니다.
해고 사유로 회사는 근태불량을 주장하나, 실제로는 노동조합 가입 직후 발생한 불이익 처분으로 판단됩니다.
현재 임금 체불액 합계 4,500,000원 및 미지급 퇴직금 3,200,000원이 발생한 상태입니다.

## 3. 구제신청 및 계좌 정보
- 사건번호: 서울지방노동위원회 2026부해123
- 지급 계좌: 국민은행 123-456-789012 (예금주: 김철수)
- 대리인: 법무법인 한동 소속 박실로 노무사 (사무실 02-1234-5678)`;

export default function LegalProPage() {
  const [workflowStep, setWorkflowStep] = useState<'step1' | 'step2'>('step1');

  const [presets, setPresets] = useState<CasePresetInfo[]>([]);
  const [presetId, setPresetId] = useState<string>('kr-professional');
  const [mode, setMode] = useState<string>('placeholder');
  const [inputMode, setInputMode] = useState<'file' | 'text'>('file');
  const [inputText, setInputText] = useState<string>('');
  const [files, setFiles] = useState<File[]>([]);
  const [customRulesText, setCustomRulesText] = useState<string>('');
  const [sequentialTokens, setSequentialTokens] = useState<boolean>(true);
  const [includeAiHeader, setIncludeAiHeader] = useState<boolean>(true);
  const [maskAmounts, setMaskAmounts] = useState<boolean>(false);
  const [embedRestoreKey, setEmbedRestoreKey] = useState<boolean>(false);
  const [passphrase, setPassphrase] = useState<string>('');

  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RedactResponse | null>(null);
  const [editableMap, setEditableMap] = useState<Record<string, string>>({});
  const [newTokenKey, setNewTokenKey] = useState<string>('');
  const [newTokenVal, setNewTokenVal] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState<number>(0);
  const [resultTitle, setResultTitle] = useState<string>('');
  const [missedWord, setMissedWord] = useState<string>('');
  const [missedLabel, setMissedLabel] = useState<string>('성명');
  const abortRef = useRef<AbortController | null>(null);
  const jobSessionIdRef = useRef<string | null>(null);
  const lastRunRef = useRef<{ mode: 'file' | 'text'; files: File[]; text: string } | null>(null);
  const sessionsLoadedRef = useRef(false);
  const [activeTab, setActiveTab] = useState<'markdown' | 'map' | 'detections' | 'source'>('markdown');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [savedSessions, setSavedSessions] = useState<SavedSessionItem[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');

  const [restoreInputMode, setRestoreInputMode] = useState<'file' | 'text'>('file');
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoreTextInput, setRestoreTextInput] = useState<string>('');
  const [restoreOutputFormat, setRestoreOutputFormat] = useState<'original' | 'docx' | 'hwpx' | 'md' | 'txt'>('original');
  const [fixParticles, setFixParticles] = useState<boolean>(true);
  const [fuzzyTokens, setFuzzyTokens] = useState<boolean>(true);
  const [restorePassphrase, setRestorePassphrase] = useState<string>('');
  const [restoreLoading, setRestoreLoading] = useState<boolean>(false);
  const [restoredResult, setRestoredResult] = useState<{
    restored: string;
    replacedCount: number;
    matchedTokens: string[];
    outputFilename?: string;
    outputMimeType?: string;
    fileBase64?: string;
    remainingTokens?: string[];
  } | null>(null);
  const [isRestoreDragging, setIsRestoreDragging] = useState(false);
  const restoreFileInputRef = useRef<HTMLInputElement>(null);
  const mapJsonInputRef = useRef<HTMLInputElement>(null);

  const formatBytes = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  };

  useEffect(() => {
    fetch('/api/legal-pro/presets')
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data?.presets)) {
          setPresets(data.presets);
        }
      })
      .catch(() => {});

    try {
      const raw = localStorage.getItem(STORAGE_SESSIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedSessionItem[];
        if (Array.isArray(parsed)) {
          // 지난 사건의 복구 사전을 자동으로 적용하지 않는다(다른 사건 이름으로 복원되는 사고 방지).
          setSavedSessions(parsed);
        }
      }
    } catch {
      // ignore
    }
    sessionsLoadedRef.current = true;
  }, []);

  // 복구 사전 목록이 바뀌면 이 컴퓨터에 저장
  useEffect(() => {
    if (!sessionsLoadedRef.current) return;
    try {
      localStorage.setItem(STORAGE_SESSIONS_KEY, JSON.stringify(savedSessions));
    } catch {
      setError('복구 사전을 이 컴퓨터에 저장하지 못했습니다. 복구키(.json)를 따로 내려받아 두세요.');
    }
  }, [savedSessions]);

  // 표에서 고친 내용을 지금 적용 중인 복구 사전에 바로 반영
  useEffect(() => {
    if (!activeSessionId) return;
    setSavedSessions((prev) => {
      const target = prev.find((x) => x.id === activeSessionId);
      if (!target || target.redactionMap === editableMap) return prev;
      return prev.map((x) =>
        x.id === activeSessionId
          ? { ...x, redactionMap: editableMap, piiCount: Object.keys(editableMap).length }
          : x
      );
    });
  }, [editableMap, activeSessionId]);

  // 처리 중 경과 시간
  useEffect(() => {
    if (!loading && !restoreLoading) {
      setElapsed(0);
      return;
    }
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [loading, restoreLoading]);

  const saveSessionToLocal = (title: string, map: Record<string, string>, replaceId?: string | null): string | null => {
    if (!map || Object.keys(map).length === 0) return null;
    const id = replaceId || `session_${Date.now()}`;
    const item: SavedSessionItem = {
      id,
      title,
      createdAt: new Date().toLocaleString('ko-KR'),
      piiCount: Object.keys(map).length,
      redactionMap: map
    };
    setSavedSessions((prev) => [item, ...prev.filter((x) => x.id !== id)].slice(0, 30));
    setActiveSessionId(id);
    return id;
  };

  const deleteSavedSession = (id: string) => {
    const target = savedSessions.find((x) => x.id === id);
    if (!target) return;
    const ok = window.confirm(
      `복구 사전 "${target.title}"을(를) 지울까요?\n지우면 이 사전으로 가린 문서는 복구키(.json) 파일 없이는 되돌릴 수 없습니다.`
    );
    if (!ok) return;
    setSavedSessions((prev) => prev.filter((x) => x.id !== id));
    if (id === activeSessionId) {
      setActiveSessionId('');
      setEditableMap({});
    }
    if (jobSessionIdRef.current === id) jobSessionIdRef.current = null;
  };

  const renameSavedSession = (id: string) => {
    const target = savedSessions.find((x) => x.id === id);
    if (!target) return;
    const next = window.prompt('복구 사전 이름 (사건명 등 알아보기 쉽게)', target.title);
    if (!next || !next.trim()) return;
    setSavedSessions((prev) => prev.map((x) => (x.id === id ? { ...x, title: next.trim() } : x)));
  };

  const activeSession = useMemo(
    () => savedSessions.find((x) => x.id === activeSessionId),
    [savedSessions, activeSessionId]
  );

  const cancelRunning = () => {
    abortRef.current?.abort();
  };

  const resetStep1 = () => {
    abortRef.current?.abort();
    setInputText('');
    setFiles([]);
    setResult(null);
    setResultTitle('');
    setError(null);
    setMissedWord('');
    setActiveSessionId('');
    setEditableMap({});
    jobSessionIdRef.current = null;
    lastRunRef.current = null;
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const groupedPresets = useMemo(() => {
    const groups: Record<string, CasePresetInfo[]> = {};
    for (const p of presets) {
      const key = p.category;
      if (!groups[key]) groups[key] = [];
      groups[key].push(p);
    }
    return groups;
  }, [presets]);

  const selectedPreset = useMemo(
    () => presets.find((p) => p.id === presetId),
    [presets, presetId]
  );

  const handleRunStep1 = async (
    overrideFiles?: File[],
    forceMode?: 'file' | 'text',
    opts?: { customRules?: string; keepMap?: boolean; text?: string }
  ) => {
    const targetFiles = overrideFiles ?? files;
    const effectiveMode = forceMode ?? (overrideFiles && overrideFiles.length > 0 ? 'file' : inputMode);
    const targetText = opts?.text ?? inputText;
    const rules = (opts?.customRules ?? customRulesText).trim();
    const keepMap = Boolean(opts?.keepMap) && Object.keys(editableMap).length > 0;
    const pass = passphrase.trim();
    // 암호 없이 복구키를 문서에 넣으면 실명이 그대로 AI로 넘어가므로, 암호가 있을 때만 넣는다.
    const embed = embedRestoreKey && pass.length >= 4;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setLoading(true);
    try {
      let response: Response;
      if (effectiveMode === 'file') {
        if (targetFiles.length === 0) {
          setError('변환할 문서, 사진 또는 영상 파일을 하나 이상 선택해 주세요.');
          setLoading(false);
          return;
        }
        const formData = new FormData();
        for (const f of targetFiles) {
          formData.append('files', f);
        }
        formData.append('presetId', presetId);
        formData.append('mode', mode);
        formData.append('sequentialTokens', String(sequentialTokens));
        formData.append('includeAiHeader', String(includeAiHeader));
        formData.append('maskAmounts', String(maskAmounts));
        formData.append('embedRestoreKey', String(embedRestoreKey));
        formData.set('embedRestoreKey', String(embed));
        if (rules) {
          formData.append('customRules', rules);
        }
        if (embed) {
          formData.append('passphrase', pass);
        }
        if (keepMap) {
          formData.append('existingMap', JSON.stringify(editableMap));
        }
        response = await fetch('/api/legal-pro/extract', {
          method: 'POST',
          body: formData,
          signal: controller.signal
        });
      } else {
        if (!targetText.trim()) {
          setError('가릴 글을 붙여넣어 주세요. 처음이라면 [샘플 넣기]를 눌러 보세요.');
          setLoading(false);
          return;
        }
        response = await fetch('/api/legal-pro/redact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            text: targetText,
            presetId,
            mode,
            customRules: rules || undefined,
            existingMap: keepMap ? editableMap : undefined,
            sequentialTokens,
            includeAiHeader,
            maskAmounts,
            embedRestoreKey: embed,
            passphrase: embed ? pass : undefined,
            documentTitle: '사건 정리 마크다운 문서'
          })
        });
      }

      let data: RedactResponse;
      try {
        data = await response.json();
      } catch {
        setError(`처리 중 문제가 생겼습니다 (응답 코드 ${response.status}). 파일이 너무 크거나 프로그램이 멈췄을 수 있습니다.`);
        return;
      }
      if (!response.ok || data.error) {
        setError(data.error ?? `처리하지 못했습니다 (응답 코드 ${response.status})`);
        return;
      }

      setResult(data);
      setEditableMap(data.redactionMap || {});
      setRestoreTextInput(data.markdownOutput || data.redacted || '');
      setActiveTab('markdown');
      lastRunRef.current = { mode: effectiveMode, files: targetFiles, text: targetText };

      const now = new Date();
      const stamp = `${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
      const sessionTitle =
        effectiveMode === 'file' && targetFiles.length > 0
          ? targetFiles.length === 1
            ? targetFiles[0].name
            : `${targetFiles[0].name} 외 ${targetFiles.length - 1}건`
          : `붙여넣은 글 ${stamp}`;
      const keepSession = keepMap ? jobSessionIdRef.current : null;
      const keptTitle = keepSession ? savedSessions.find((x) => x.id === keepSession)?.title : undefined;
      setResultTitle(keptTitle ?? sessionTitle);
      jobSessionIdRef.current = saveSessionToLocal(keptTitle ?? sessionTitle, data.redactionMap || {}, keepSession);
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setError('변환을 취소했습니다.');
      } else {
        setError(
          err?.message === 'Failed to fetch'
            ? '프로그램과 연결이 끊겼습니다. 실로마스킹을 다시 실행해 주세요.'
            : err?.message ?? '알 수 없는 오류가 발생했습니다.'
        );
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  /** 결과를 보다가 빠진 이름·단어를 발견했을 때: 기존 번호표는 그대로 두고 그 단어만 더 가린다 */
  const addMissedWord = (direct?: string, directLabel?: string) => {
    const word = (typeof direct === 'string' ? direct : missedWord).trim().replace(/[,;\n]/g, ' ');
    if (!word) return;
    const last = lastRunRef.current;
    if (!last) return;
    const rule = `${directLabel ?? missedLabel}: ${word}`;
    const nextRules = customRulesText.trim() ? `${customRulesText.trim()}, ${rule}` : rule;
    setCustomRulesText(nextRules);
    setMissedWord('');
    void handleRunStep1(last.mode === 'file' ? last.files : undefined, last.mode, {
      customRules: nextRules,
      keepMap: true,
      text: last.text
    });
  };

  /** 미리보기에서 글자를 끌어서 고르면 '놓친 단어' 칸에 자동으로 넣는다 */
  const pickSelectionAsMissed = () => {
    const picked = window.getSelection()?.toString().trim() ?? '';
    if (picked.length >= 2 && picked.length <= 40 && !/[\n\[\]]/.test(picked)) {
      setMissedWord(picked);
    }
  };

  const isAllowedRestoreFile = (f: File): boolean => {
    const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
    if (RESTORE_EXTENSIONS.includes(ext)) return true;
    setError(
      `"${f.name}"은(는) 되돌릴 수 없는 형식입니다. 워드(.docx)·한글(.hwpx, .hwp)·엑셀(.xlsx)·파워포인트(.pptx)·마크다운(.md)·텍스트(.txt)만 됩니다. PDF는 AI에게 워드나 한글 파일로 다시 받아 주세요.`
    );
    return false;
  };

  const addStep1FilesAndRun = (incoming: File[]) => {
    if (incoming.length === 0) return;
    setInputMode('file');
    setError(null);
    const merged = [...files, ...incoming];
    setFiles(merged);
    void handleRunStep1(merged, 'file');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const droppedFiles = Array.from(e.dataTransfer.files ?? []);
    if (droppedFiles.length > 0) {
      addStep1FilesAndRun(droppedFiles);
    }
  };

  const handleRunRestore = async (
    overrideFormat?: 'original' | 'docx' | 'hwpx' | 'md' | 'txt',
    overrideFile?: File | null
  ) => {
    setError(null);
    const targetFormat = overrideFormat || restoreOutputFormat;
    const targetRestoreFile = overrideFile !== undefined ? overrideFile : restoreFile;
    const restorePass = restorePassphrase.trim() || passphrase.trim();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRestoreLoading(true);

    try {
      let response: Response;
      if (restoreInputMode === 'file' || overrideFile) {
        if (!targetRestoreFile) {
          setError('AI가 작성한 결과물 파일(.docx, .hwpx, .hwp, .xlsx, .pptx, .md, .txt)을 선택해 주세요.');
          setRestoreLoading(false);
          return;
        }
        if (!isAllowedRestoreFile(targetRestoreFile)) {
          setRestoreLoading(false);
          return;
        }
        const formData = new FormData();
        formData.append('file', targetRestoreFile);
        formData.append('redactionMap', JSON.stringify(editableMap));
        formData.append('fixParticles', String(fixParticles));
        formData.append('fuzzyTokens', String(fuzzyTokens));
        formData.append('outputFormat', targetFormat);
        if (restorePass) {
          formData.append('passphrase', restorePass);
        }
        response = await fetch('/api/legal-pro/restore', {
          method: 'POST',
          body: formData,
          signal: controller.signal
        });
      } else {
        if (!restoreTextInput.trim()) {
          setError('되돌릴 AI 답변을 붙여넣어 주세요.');
          setRestoreLoading(false);
          return;
        }
        const formatForText = targetFormat === 'original' ? 'md' : targetFormat;
        response = await fetch('/api/legal-pro/restore', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            redacted: restoreTextInput,
            redactionMap: editableMap,
            fixParticles,
            fuzzyTokens,
            passphrase: restorePass || undefined,
            outputFormat: formatForText,
            title: activeSession ? `${toBaseName(activeSession.title)}_복원` : '실로마스킹_복원'
          })
        });
      }

      let data: any;
      try {
        data = await response.json();
      } catch {
        setError(`되돌리는 중 문제가 생겼습니다 (응답 코드 ${response.status}).`);
        return;
      }
      if (!response.ok || data.error) {
        setError(data.error ?? `되돌리지 못했습니다 (응답 코드 ${response.status})`);
        return;
      }

      setRestoredResult(data);

      if (overrideFormat && data.fileBase64 && data.outputFilename) {
        downloadBase64File(
          data.fileBase64,
          data.outputFilename,
          data.outputMimeType || 'application/octet-stream'
        );
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setError('되돌리기를 취소했습니다.');
      } else {
        setError(
          err?.message === 'Failed to fetch'
            ? '프로그램과 연결이 끊겼습니다. 실로마스킹을 다시 실행해 주세요.'
            : err?.message ?? '되돌리는 중 오류가 발생했습니다.'
        );
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setRestoreLoading(false);
      }
    }
  };

  const downloadBase64File = (base64: string, filename: string, mimeType: string) => {
    const byteCharacters = atob(base64);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    const blob = new Blob([byteArray], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopy = async (text: string, key: string) => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } else {
      setError('복사하지 못했습니다. 내려받기 버튼을 쓰거나, 글을 직접 끌어서 복사해 주세요.');
    }
  };

  const downloadJson = (filename: string, data: unknown) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadText = (filename: string, text: string) => {
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportMapJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const mapObj =
          parsed?.map && typeof parsed.map === 'object'
            ? parsed.map
            : parsed?.redactionMap && typeof parsed.redactionMap === 'object'
              ? parsed.redactionMap
              : parsed;
        const entries =
          mapObj && typeof mapObj === 'object' && !Array.isArray(mapObj)
            ? Object.entries(mapObj as Record<string, unknown>).filter(([, v]) => typeof v === 'string')
            : [];
        if (entries.length === 0) {
          setError('복구키 파일에서 내용을 찾지 못했습니다. 실로마스킹에서 내려받은 복구키(.json)가 맞는지 확인해 주세요.');
          return;
        }
        const clean = Object.fromEntries(entries) as Record<string, string>;
        setEditableMap(clean);
        saveSessionToLocal(f.name, clean);
        setError(null);
      } catch {
        setError('복구키 파일을 읽지 못했습니다. 실로마스킹에서 내려받은 복구키(.json)가 맞는지 확인해 주세요.');
      }
    };
    reader.readAsText(f);
    e.target.value = '';
  };

  const currentMarkdownToShow = useMemo(() => {
    if (!result) return '';
    // 암호 없이 들어간 복구키(실명이 그대로 든 것)는 AI로 나가는 글에서 뺀다.
    return (result.markdownOutput || result.redacted || '').replace(
      /\n*<!--\s*SILRO-MAP-B64:[A-Za-z0-9+/=]+\s*-->\n*/g,
      '\n'
    );
  }, [result]);

  const modeInfo = useMemo(() => MODE_OPTIONS.find((m) => m.id === mode), [mode]);
  const recommendedModeInfo = useMemo(
    () => MODE_OPTIONS.find((m) => m.id === selectedPreset?.recommendedMode),
    [selectedPreset]
  );

  /** 내려받는 파일 이름: 원본 이름을 쓰되, 이름 안의 실명은 번호표로 바꾼다 */
  const safeDownloadBase = useMemo(() => {
    let base = toBaseName(resultTitle || '실로마스킹');
    const pairs = Object.entries(editableMap)
      .filter(([, orig]) => typeof orig === 'string' && orig.length >= 2)
      .sort((a, b) => b[1].length - a[1].length);
    for (const [token, orig] of pairs) {
      if (base.includes(orig)) {
        base = base.split(orig).join(token.replace(/[\[\]]/g, ''));
      }
    }
    return base;
  }, [resultTitle, editableMap]);

  /** 미리보기: 가린 자리를 색으로 표시 */
  const highlightedPreview = useMemo(() => {
    const shown = currentMarkdownToShow.replace(
      /<!--\s*SILRO-MAP-ENC:[\s\S]*?-->/g,
      '<!-- 암호로 잠근 복구키 (복사·내려받기에는 그대로 들어갑니다) -->'
    );
    if (!shown) return null;
    const keys = Object.keys(editableMap)
      .filter((k) => k.length >= 2)
      .sort((a, b) => b.length - a.length)
      .slice(0, 400)
      .map(escapeRegExp);
    const pattern = new RegExp(`(${[...keys, '\\[[가-힣A-Za-z]+_\\d+\\]'].join('|')})`, 'g');
    return shown.split(pattern).map((part, i) =>
      i % 2 === 1 ? (
        <mark key={i} className="bg-amber-500/25 text-amber-200 rounded px-0.5">
          {part}
        </mark>
      ) : (
        part
      )
    );
  }, [currentMarkdownToShow, editableMap]);

  return (
    <div
      className="min-h-screen bg-black text-white flex flex-col"
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        setIsRestoreDragging(false);
        const dropped = Array.from(e.dataTransfer.files ?? []);
        if (dropped.length === 0) return;
        if (workflowStep === 'step1') {
          addStep1FilesAndRun(dropped);
        } else {
          if (!isAllowedRestoreFile(dropped[0])) return;
          setRestoreInputMode('file');
          setRestoreFile(dropped[0]);
          setError(null);
          void handleRunRestore(undefined, dropped[0]);
        }
      }}
    >
      <LegalProHeader />

      <main className="flex-1 pt-14 pb-6 px-3 sm:px-5">
        <div className="max-w-[1600px] mx-auto space-y-3">
          {/* 컴팩트 상단 1단계/2단계 스위처 바 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setWorkflowStep('step1')}
              className={`px-4 py-2.5 rounded-xl border-2 text-left transition-all flex items-center gap-3 ${
                workflowStep === 'step1'
                  ? 'border-amber-400 bg-amber-500/15 shadow-md shadow-amber-500/10'
                  : 'border-gray-800 bg-gray-900/40 hover:border-gray-700'
              }`}
            >
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 ${
                  workflowStep === 'step1'
                    ? 'bg-amber-400 text-black'
                    : 'bg-gray-800 text-gray-400'
                }`}
              >
                1
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm sm:text-base text-white truncate">
                    1단계 · 사건 파일의 개인정보 가리기 (AI에 넣을 글 만들기)
                  </span>
                  {workflowStep === 'step1' && (
                    <span className="text-xs px-2 py-0.5 bg-amber-400/20 text-amber-300 rounded font-mono shrink-0">
                      선택됨
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-400 truncate">
                  한글·워드·PDF·사진·녹취 파일을 끌어다 놓으면 이름·번호가 <code>[성명_1]</code>, <code>[회사명_1]</code> 같은 번호표로 바뀝니다
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setWorkflowStep('step2')}
              className={`px-4 py-2.5 rounded-xl border-2 text-left transition-all flex items-center gap-3 ${
                workflowStep === 'step2'
                  ? 'border-emerald-400 bg-emerald-500/15 shadow-md shadow-emerald-500/10'
                  : 'border-gray-800 bg-gray-900/40 hover:border-gray-700'
              }`}
            >
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 ${
                  workflowStep === 'step2'
                    ? 'bg-emerald-400 text-black'
                    : 'bg-gray-800 text-gray-400'
                }`}
              >
                2
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm sm:text-base text-white truncate">
                    2단계 · AI가 쓴 글을 원래 이름으로 되돌리기
                  </span>
                  <span className="text-xs px-2 py-0.5 bg-emerald-500/20 text-emerald-300 rounded font-mono shrink-0">
                    {Object.keys(editableMap).length > 0
                      ? `복구 사전 ${Object.keys(editableMap).length}개`
                      : '복구 사전 없음'}
                  </span>
                </div>
                <p className="text-xs text-gray-400 truncate">
                  AI가 쓴 워드·한글·마크다운 파일의 번호표를 실제 이름으로 바꾸고, 은/는·이/가 조사도 맞춥니다
                </p>
              </div>
            </button>
          </div>

          {error && (
            <div className="p-3 bg-red-500/10 border border-red-500/40 rounded-lg flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <div className="text-xs sm:text-sm text-red-200">{error}</div>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                className="text-gray-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* ===================================================================== */}
          {/* STEP 1 화면: 좌우 2단(입력/설정 vs 실시간 결과) 컴팩트 워크벤치 */}
          {/* ===================================================================== */}
          {workflowStep === 'step1' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* 좌측 5열: 파일 업로드 · 실행 버튼 · 커스텀 규칙 · 옵션 */}
              <div className="lg:col-span-5 space-y-3">
                <section className="p-4 bg-gray-900/50 border border-gray-800 rounded-xl space-y-3">
                  {/* 입력 모드 전환 & 상단 즉시 실행 버튼 (절대 잘리지 않는 위치!) */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setInputMode('file')}
                        className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                          inputMode === 'file'
                            ? 'bg-amber-500 text-black'
                            : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                        }`}
                      >
                        📁 파일 올리기
                      </button>
                      <button
                        type="button"
                        onClick={() => setInputMode('text')}
                        className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                          inputMode === 'text'
                            ? 'bg-amber-500 text-black'
                            : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                        }`}
                      >
                        📝 텍스트 붙여넣기
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {loading ? (
                        <>
                          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/20 text-amber-200 font-bold text-xs rounded-lg">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            가리는 중… {elapsed}초
                          </span>
                          <button
                            type="button"
                            onClick={cancelRunning}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-red-900/50 hover:bg-red-800/60 text-red-200 text-xs font-semibold rounded-lg"
                          >
                            <X className="w-3.5 h-3.5" />
                            취소
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleRunStep1()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs rounded-lg shadow"
                        >
                          <Shield className="w-3.5 h-3.5" />
                          가리기 실행
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={resetStep1}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs rounded-lg"
                        title="올린 파일과 결과를 비우고 새 사건을 시작합니다 (저장된 복구 사전은 남습니다)"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        새로 시작
                      </button>
                    </div>
                  </div>

                  {loading && elapsed >= 8 && (
                    <div className="text-xs text-amber-200/90">
                      스캔한 PDF·사진·녹취·영상은 글자를 읽어내느라 몇 분 걸릴 수 있습니다. 창을 닫지 말고 기다려 주세요.
                    </div>
                  )}

                  {inputMode === 'file' ? (
                    <div className="space-y-2.5">
                      <input
                        id="silro-step1-file-input"
                        ref={fileInputRef}
                        type="file"
                        multiple
                        onChange={(e) => {
                          const selected = Array.from(e.target.files ?? []);
                          e.target.value = '';
                          if (selected.length > 0) {
                            addStep1FilesAndRun(selected);
                          }
                        }}
                        className="sr-only"
                        aria-label="사건 파일 선택"
                      />
                      <label
                        htmlFor="silro-step1-file-input"
                        onDrop={handleDrop}
                        onDragEnter={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsDragging(true);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          e.dataTransfer.dropEffect = 'copy';
                          setIsDragging(true);
                        }}
                        onDragLeave={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsDragging(false);
                        }}
                        className={`block border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-all ${
                          isDragging
                            ? 'border-amber-400 bg-amber-500/20 scale-[1.01]'
                            : 'border-amber-500/40 hover:border-amber-400 bg-black/50'
                        }`}
                      >
                        <div className="flex justify-center gap-3 mb-2 text-amber-400">
                          <FileText className="w-6 h-6" />
                          <ImageIcon className="w-6 h-6" />
                          <Video className="w-6 h-6" />
                          <FileSpreadsheet className="w-6 h-6" />
                        </div>
                        <div className="text-sm text-white font-bold mb-1">
                          여기를 누르거나 파일을 끌어다 놓으세요 (놓으면 바로 가립니다)
                        </div>
                        <div className="text-xs text-gray-400 mb-3 leading-relaxed">
                          <span className="text-amber-300 font-semibold">되는 파일:</span> 한글(HWP·HWPX) · 워드 · PDF(스캔본도 글자 인식) · 엑셀 · 파워포인트 · 사진(JPG/PNG/HEIC) · 녹취·영상(MP3/M4A/WAV/MP4)
                        </div>
                        <span className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold rounded-lg shadow">
                          {loading ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              파일을 읽고 가리는 중… {elapsed}초
                            </>
                          ) : (
                            <>
                              <Upload className="w-4 h-4" />
                              파일 고르기 (여러 개 가능)
                            </>
                          )}
                        </span>
                      </label>

                      {files.length > 0 && (
                        <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-amber-300 flex items-center gap-1.5">
                              {loading ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  파일 {files.length}개 처리 중… {elapsed}초
                                </>
                              ) : (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                  올린 파일 {files.length}개
                                </>
                              )}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleRunStep1(files, 'file')}
                                disabled={loading}
                                className="px-2.5 py-0.5 bg-amber-500 text-black font-bold rounded text-xs"
                              >
                                다시 가리기
                              </button>
                              <button
                                type="button"
                                onClick={resetStep1}
                                className="text-red-400 hover:text-red-300 text-xs font-semibold"
                              >
                                모두 빼기
                              </button>
                            </div>
                          </div>
                          <div className="max-h-28 overflow-auto space-y-1">
                            {files.map((f, idx) => (
                              <div
                                key={`${f.name}-${idx}`}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-black/70 border border-gray-800 rounded text-xs"
                              >
                                <div className="truncate">
                                  <span className="font-semibold text-amber-300">{f.name}</span>
                                  <span className="ml-2 text-gray-500 text-xs">{formatBytes(f.size)}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = files.filter((_, i) => i !== idx);
                                    setFiles(next);
                                    if (next.length > 0) {
                                      void handleRunStep1(next, 'file');
                                    } else {
                                      resetStep1();
                                    }
                                  }}
                                  className="text-gray-400 hover:text-red-400 shrink-0"
                                  title="이 파일 빼기"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <textarea
                        value={inputText}
                        onChange={(e) => setInputText(e.target.value)}
                        rows={8}
                        className="w-full p-3 bg-black/70 border border-gray-800 rounded-lg text-xs font-mono text-gray-100 focus:outline-none focus:border-amber-400 resize-y"
                        placeholder="상담일지, 진정서, 녹취록 내용 등을 여기에 붙여넣으세요…"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleRunStep1(undefined, 'text')}
                          disabled={loading}
                          className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black font-bold text-xs sm:text-sm rounded-lg flex items-center justify-center gap-2"
                        >
                          <Shield className="w-4 h-4" />
                          붙여넣은 글 가리기
                        </button>
                        <button
                          type="button"
                          onClick={() => setInputText(DEFAULT_SAMPLE)}
                          disabled={loading}
                          className="px-3 py-2.5 bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs rounded-lg"
                          title="가상의 상담일지를 넣어 연습해 봅니다"
                        >
                          샘플 넣기
                        </button>
                      </div>
                    </div>
                  )}
                </section>

                {/* 사용자 지정 추가 마킹 규칙 & 옵션 (컴팩트 통합 카드) */}
                <section className="p-4 bg-gray-900/40 border border-gray-800 rounded-xl space-y-3">
                  <div>
                    <h3 className="text-xs font-bold text-amber-300 mb-1 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      꼭 가려야 할 이름·단어 (선택 · 쉼표로 구분)
                    </h3>
                    <input
                      type="text"
                      value={customRulesText}
                      onChange={(e) => setCustomRulesText(e.target.value)}
                      className="w-full px-3 py-1.5 bg-black/60 border border-gray-800 rounded-lg text-xs font-mono text-gray-100 focus:outline-none focus:border-amber-400"
                      placeholder="예: 성명: 김철수, 회사명: 한동산업, 박영희=참고인"
                    />
                    <p className="mt-1 text-xs text-gray-500">
                      자동으로 못 찾는 이름·별명·상호를 적어 두면 반드시 가립니다. 결과 화면에서 빠진 단어를 바로 추가할 수도 있습니다.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-gray-800/80 text-xs">
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">사건 유형</label>
                      <select
                        value={presetId}
                        onChange={(e) => setPresetId(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-black border border-gray-800 rounded-lg text-xs text-gray-200"
                      >
                        {Object.entries(groupedPresets).map(([category, items]) => (
                          <optgroup key={category} label={category}>
                            {items.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.label} — {p.description}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">가리는 방식</label>
                      <select
                        value={mode}
                        onChange={(e) => setMode(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-black border border-gray-800 rounded-lg text-xs text-amber-300 font-semibold"
                      >
                        {MODE_OPTIONS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {modeInfo && (
                    <div
                      className={`text-xs leading-relaxed ${
                        modeInfo.restorable ? 'text-gray-400' : 'text-red-300 flex items-start gap-1.5'
                      }`}
                    >
                      {!modeInfo.restorable && <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />}
                      <span>
                        {modeInfo.description}
                        {!modeInfo.restorable &&
                          ' — 이 방식으로 가린 글은 2단계에서 원래 이름으로 되돌릴 수 없습니다.'}
                      </span>
                    </div>
                  )}
                  {recommendedModeInfo && recommendedModeInfo.id !== mode && (
                    <div className="text-xs text-gray-400">
                      이 사건 유형에는 「{recommendedModeInfo.label}」을 권합니다.{' '}
                      <button
                        type="button"
                        onClick={() => setMode(recommendedModeInfo.id)}
                        className="underline text-amber-300 hover:text-amber-200"
                      >
                        바꾸기
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-gray-800/80 text-xs text-gray-300">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sequentialTokens}
                        onChange={(e) => setSequentialTokens(e.target.checked)}
                        className="rounded border-gray-700 text-amber-500"
                      />
                      <span>한글 번호표(<code>[성명_1]</code>)</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeAiHeader}
                        onChange={(e) => setIncludeAiHeader(e.target.checked)}
                        className="rounded border-gray-700 text-amber-500"
                      />
                      <span>AI에게 주는 안내문 넣기</span>
                    </label>
                    <label
                      className="flex items-center gap-1.5 cursor-pointer"
                      title="기본은 금액을 가리지 않습니다. AI가 체불임금·퇴직금을 계산하려면 금액이 보여야 합니다. 급여액 자체를 숨겨야 할 때만 켜세요."
                    >
                      <input
                        type="checkbox"
                        checked={maskAmounts}
                        onChange={(e) => setMaskAmounts(e.target.checked)}
                        className="rounded border-gray-700 text-amber-500"
                      />
                      <span>금액도 가리기 (급여·체불액)</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={embedRestoreKey}
                        onChange={(e) => setEmbedRestoreKey(e.target.checked)}
                        className="rounded border-gray-700 text-amber-500"
                      />
                      <span>복구키를 문서 안에 넣기 (암호로 잠금)</span>
                    </label>
                  </div>
                  {embedRestoreKey && (
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <KeyRound className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <input
                          type="password"
                          value={passphrase}
                          onChange={(e) => setPassphrase(e.target.value)}
                          autoComplete="new-password"
                          placeholder="복구키 잠금 암호 (4자 이상)"
                          className="flex-1 px-3 py-1.5 bg-black/60 border border-gray-800 rounded-lg text-xs text-gray-100 focus:outline-none focus:border-amber-400"
                        />
                      </div>
                      <p className={`text-xs ${passphrase.trim().length >= 4 ? 'text-gray-500' : 'text-amber-300'}`}>
                        {passphrase.trim().length >= 4
                          ? '다른 컴퓨터에서도 이 암호만 알면 되돌릴 수 있습니다. 암호를 잊으면 문서 안 복구키는 쓸 수 없습니다.'
                          : '암호를 4자 이상 넣어야 복구키가 문서에 들어갑니다. 암호 없는 복구키는 실명이 그대로 AI로 넘어가므로 넣지 않습니다.'}
                      </p>
                    </div>
                  )}
                  {!embedRestoreKey && (
                    <p className="text-xs text-gray-500">
                      복구 사전은 이 컴퓨터에 자동 저장됩니다. 다른 컴퓨터에서 되돌리려면 결과 화면에서 복구키(.json)를 내려받아 두세요.
                    </p>
                  )}
                </section>
              </div>

              {/* 우측 7열: 실시간 암호화 마크다운(.md) 변환 결과 & 매핑 사전 (스크롤 없이 한눈에!) */}
              <div className="lg:col-span-7">
                {result ? (
                  <section className="p-4 bg-gray-900/50 border border-amber-500/40 rounded-xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <h3 className="text-sm sm:text-base font-bold text-amber-300">
                          ✓ 가리기 완료
                        </h3>
                        <span className="text-xs px-2 py-0.5 bg-amber-500/20 text-amber-300 rounded">
                          가린 곳 {result.stats.piiCount}곳 · 번호표 {Object.keys(editableMap).length}개
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopy(currentMarkdownToShow, 'md')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs rounded-lg"
                        >
                          {copiedKey === 'md' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedKey === 'md' ? '복사했습니다' : 'AI에 넣을 글 복사'}
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadText(`${safeDownloadBase}_가림처리.md`, currentMarkdownToShow)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-amber-300 border border-amber-500/40 font-semibold text-xs rounded-lg"
                        >
                          <Download className="w-3.5 h-3.5" />
                          파일로 받기(.md)
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadJson(`${toBaseName(resultTitle || '실로마스킹')}_복구키.json`, editableMap)}
                          title="되돌릴 때 쓰는 열쇠입니다. 실명이 들어 있으니 AI나 외부에 보내지 마세요."
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs rounded-lg"
                        >
                          <Download className="w-3.5 h-3.5" />
                          복구키(.json)
                        </button>
                        <button
                          type="button"
                          onClick={() => setWorkflowStep('step2')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs rounded-lg"
                        >
                          2단계 되돌리기
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {result.warnings && result.warnings.length > 0 && (
                      <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-lg text-xs text-amber-200 space-y-0.5">
                        {result.warnings.map((w, idx) => (
                          <div key={idx}>• {w}</div>
                        ))}
                      </div>
                    )}

                    {modeInfo && !modeInfo.restorable && (
                      <div className="p-2.5 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-200 flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                        <span>「{modeInfo.label}」으로 가린 글은 2단계에서 되돌릴 수 없습니다. AI 작업 뒤 되돌릴 예정이면 번호표 방식으로 다시 가려 주세요.</span>
                      </div>
                    )}

                    {/* 놓친 이름·단어 바로 가리기 */}
                    <div className="p-2.5 bg-black/40 border border-gray-800 rounded-lg space-y-1.5">
                      <div className="text-xs text-gray-300">
                        <strong className="text-amber-300">아직 보이는 이름·단어가 있나요?</strong> 아래 글에서 그 단어를 마우스로 끌어 고르거나 직접 적으면, 기존 번호표는 그대로 두고 그 단어만 더 가립니다.
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          value={missedLabel}
                          onChange={(e) => setMissedLabel(e.target.value)}
                          className="px-2 py-1.5 bg-black border border-gray-800 rounded-lg text-xs text-gray-200"
                          aria-label="놓친 단어의 종류"
                        >
                          {MISSED_LABELS.map((l) => (
                            <option key={l} value={l}>
                              {l === '지정항목' ? '기타' : l}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={missedWord}
                          onChange={(e) => setMissedWord(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') addMissedWord();
                          }}
                          placeholder="예: 박영희"
                          className="flex-1 min-w-[140px] px-3 py-1.5 bg-black/60 border border-gray-800 rounded-lg text-xs text-gray-100 focus:outline-none focus:border-amber-400"
                        />
                        <button
                          type="button"
                          onClick={() => addMissedWord()}
                          disabled={loading || !missedWord.trim()}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-black font-bold text-xs rounded-lg"
                        >
                          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                          이 단어도 가리기
                        </button>
                      </div>
                      {result.nameCandidates && result.nameCandidates.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="text-[11px] text-gray-400">이름일 수 있는 단어 (누르면 바로 가립니다):</span>
                          {result.nameCandidates.map((w) => (
                            <button
                              key={w}
                              type="button"
                              disabled={loading}
                              onClick={() => addMissedWord(w, '성명')}
                              className="px-2 py-0.5 border border-amber-500/50 text-amber-200 hover:bg-amber-500/20 disabled:opacity-40 rounded-full text-[11px]"
                            >
                              {w}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 결과 하위 탭 */}
                    <div className="flex flex-wrap gap-1 border-b border-gray-800">
                      {[
                        { id: 'markdown', label: '가린 글 (AI에 넣을 내용)' },
                        { id: 'map', label: `복구 사전 (${Object.keys(editableMap).length})` },
                        { id: 'detections', label: `가린 곳 목록 (${result.detections.length})` },
                        { id: 'source', label: '원본 글' }
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setActiveTab(t.id as typeof activeTab)}
                          className={`px-3 py-1.5 text-xs font-semibold border-b-2 transition-colors ${
                            activeTab === t.id
                              ? 'border-amber-400 text-amber-300'
                              : 'border-transparent text-gray-400 hover:text-gray-200'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    {activeTab === 'markdown' && (
                      <pre
                        onMouseUp={pickSelectionAsMissed}
                        className="p-3.5 bg-black/80 border border-gray-800 rounded-lg text-xs font-mono text-gray-100 whitespace-pre-wrap break-words overflow-auto max-h-[420px]"
                      >
                        {highlightedPreview}
                      </pre>
                    )}

                    {activeTab === 'map' && (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={newTokenKey}
                            onChange={(e) => setNewTokenKey(e.target.value)}
                            placeholder="번호표 (예: [성명_5])"
                            className="px-2.5 py-1 bg-black border border-gray-800 rounded text-xs font-mono text-amber-300"
                          />
                          <input
                            type="text"
                            value={newTokenVal}
                            onChange={(e) => setNewTokenVal(e.target.value)}
                            placeholder="실제 내용 (예: 홍길동)"
                            className="px-2.5 py-1 bg-black border border-gray-800 rounded text-xs font-mono text-white"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!newTokenKey.trim() || !newTokenVal.trim()) return;
                              const formattedKey = newTokenKey.trim().startsWith('[')
                                ? newTokenKey.trim()
                                : `[${newTokenKey.trim()}]`;
                              setEditableMap((prev) => ({
                                ...prev,
                                [formattedKey]: newTokenVal.trim()
                              }));
                              setNewTokenKey('');
                              setNewTokenVal('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-500 text-black font-semibold text-xs rounded"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            추가
                          </button>
                        </div>

                        <div className="overflow-auto max-h-[360px] border border-gray-800 rounded-lg">
                          <table className="w-full text-xs">
                            <thead className="bg-gray-900 sticky top-0">
                              <tr className="text-left text-gray-400">
                                <th className="px-3 py-1.5">번호표</th>
                                <th className="px-3 py-1.5">되돌릴 실제 내용 (고칠 수 있음)</th>
                                <th className="px-3 py-1.5 w-12 text-center">삭제</th>
                              </tr>
                            </thead>
                            <tbody>
                              {Object.entries(editableMap).map(([token, orig]) => (
                                <tr key={token} className="border-t border-gray-800">
                                  <td className="px-3 py-1.5 font-mono text-amber-300">{token}</td>
                                  <td className="px-3 py-1.5">
                                    <input
                                      type="text"
                                      value={orig}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setEditableMap((prev) => ({ ...prev, [token]: val }));
                                      }}
                                      className="w-full px-2 py-0.5 bg-black/60 border border-gray-800 rounded font-mono text-gray-100 text-xs"
                                    />
                                  </td>
                                  <td className="px-3 py-1.5 text-center">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditableMap((prev) => {
                                          const copy = { ...prev };
                                          delete copy[token];
                                          return copy;
                                        });
                                      }}
                                      className="text-gray-500 hover:text-red-400"
                                    >
                                      <Trash2 className="w-3.5 h-3.5 inline" />
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {activeTab === 'detections' && (
                      <div className="overflow-auto max-h-[400px] border border-gray-800 rounded-lg">
                        <table className="w-full text-xs">
                          <thead className="bg-gray-900 sticky top-0">
                            <tr className="text-left text-gray-400">
                              <th className="px-3 py-1.5">종류</th>
                              <th className="px-3 py-1.5">원래 내용</th>
                              <th className="px-3 py-1.5">바뀐 표시</th>
                            </tr>
                          </thead>
                          <tbody>
                            {result.detections.map((d, i) => (
                              <tr key={i} className="border-t border-gray-800">
                                <td className="px-3 py-1.5 text-amber-300">
                                  {d.placeholder?.match(/^\[([^_\]]+)/)?.[1] ?? d.type}
                                </td>
                                <td className="px-3 py-1.5 font-mono text-gray-200">{d.value}</td>
                                <td className="px-3 py-1.5 font-mono text-emerald-300">{d.placeholder}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {activeTab === 'source' && (
                      <pre
                        onMouseUp={pickSelectionAsMissed}
                        className="p-3.5 bg-black/80 border border-gray-800 rounded-lg text-xs font-mono text-gray-300 whitespace-pre-wrap break-words overflow-auto max-h-[420px]"
                      >
                        {result.sourceText || lastRunRef.current?.text || inputText}
                      </pre>
                    )}
                  </section>
                ) : (
                  <section className="p-6 bg-gray-900/30 border border-gray-800/80 rounded-xl min-h-[420px] flex flex-col items-center justify-center text-center">
                    <Shield className="w-12 h-12 text-amber-400/50 mb-3" />
                    <h3 className="text-base font-bold text-gray-200 mb-1">
                      가린 결과가 여기에 나타납니다
                    </h3>
                    <p className="text-xs text-gray-400 max-w-md mb-4 leading-relaxed">
                      왼쪽에 <strong>문서(한글·워드·PDF), 사진(사업자등록증·신분증·진단서), 녹취</strong> 파일을 끌어다 놓으면, 이름·번호가 번호표로 바뀐 글과 되돌릴 때 쓰는 복구 사전이 만들어집니다.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setInputMode('text');
                        setInputText(DEFAULT_SAMPLE);
                        void handleRunStep1(undefined, 'text', { text: DEFAULT_SAMPLE });
                      }}
                      disabled={loading}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-gray-800 hover:bg-gray-700 border border-amber-500/40 text-amber-300 text-xs font-semibold rounded-lg"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      가상 샘플로 먼저 해 보기
                    </button>
                  </section>
                )}
              </div>
            </div>
          )}

          {/* ===================================================================== */}
          {/* STEP 2 화면: 좌우 2단(AI 결과물 업로드 vs 원상복구 결과) 컴팩트 워크벤치 */}
          {/* ===================================================================== */}
          {workflowStep === 'step2' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* 좌측 5열: 복구 사전 선택 & AI 출력 파일 업로드 & 다운로드 버튼 */}
              <div className="lg:col-span-5 space-y-3">
                <section className="p-4 bg-gray-900/40 border border-emerald-500/30 rounded-xl space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5" />
                      {Object.keys(editableMap).length > 0
                        ? `적용 중인 복구 사전: ${activeSession?.title ?? '직접 불러온 복구키'} (${Object.keys(editableMap).length}개)`
                        : '복구 사전이 선택되지 않았습니다'}
                    </h2>

                    <div className="flex items-center gap-1.5">
                      <input
                        ref={mapJsonInputRef}
                        type="file"
                        accept=".json"
                        onChange={handleImportMapJson}
                        className="sr-only"
                      />
                      <button
                        type="button"
                        onClick={() => mapJsonInputRef.current?.click()}
                        className="px-2.5 py-1 bg-gray-800 hover:bg-gray-700 text-xs text-gray-200 rounded"
                      >
                        복구키(.json) 불러오기
                      </button>
                      {activeSessionId && (
                        <>
                          <button
                            type="button"
                            onClick={() => renameSavedSession(activeSessionId)}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-gray-800 hover:bg-gray-700 text-xs text-gray-200 rounded"
                          >
                            <Pencil className="w-3 h-3" />
                            이름 바꾸기
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteSavedSession(activeSessionId)}
                            className="px-2 py-1 bg-red-950/50 hover:bg-red-900/60 text-xs text-red-300 rounded"
                          >
                            지우기
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {savedSessions.length > 0 && (
                    <select
                      value={activeSessionId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setActiveSessionId(id);
                        const found = savedSessions.find((s) => s.id === id);
                        setEditableMap(found ? found.redactionMap : {});
                        setRestoredResult(null);
                      }}
                      className="w-full px-2.5 py-1.5 bg-black border border-gray-700 rounded-lg text-xs text-gray-200"
                    >
                      <option value="">— 이 문서를 가릴 때 만든 복구 사전을 고르세요 —</option>
                      {savedSessions.map((s) => (
                        <option key={s.id} value={s.id}>
                          [{s.createdAt}] {s.title} ({s.piiCount}개)
                        </option>
                      ))}
                    </select>
                  )}

                  {Object.keys(editableMap).length === 0 && (
                    <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-lg text-xs text-amber-200 leading-relaxed">
                      {savedSessions.length > 0
                        ? '위 목록에서 이 문서를 가릴 때 만든 복구 사전을 고르세요. 다른 사건의 사전을 고르면 엉뚱한 이름으로 바뀝니다.'
                        : '저장된 복구 사전이 없습니다. 1단계에서 먼저 가리거나, 내려받아 둔 복구키(.json)를 불러오세요.'}
                      {' '}암호로 잠근 복구키가 문서 안에 들어 있다면 아래에 암호만 넣어도 됩니다.
                    </div>
                  )}

                  {Object.keys(editableMap).length > 0 && (
                    <div className="pt-2 border-t border-gray-800 flex flex-wrap gap-1 max-h-20 overflow-auto">
                      {Object.entries(editableMap).map(([token, orig]) => (
                        <span
                          key={token}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-black/70 border border-gray-800 rounded text-[11px] font-mono"
                        >
                          <span className="text-amber-300">{token}</span>
                          <span className="text-gray-500">→</span>
                          <span className="text-emerald-300">{orig}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </section>

                <section className="p-4 bg-gray-900/50 border border-gray-800 rounded-xl space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setRestoreInputMode('file')}
                        className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                          restoreInputMode === 'file'
                            ? 'bg-emerald-500 text-black'
                            : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                        }`}
                      >
                        📄 AI가 만든 파일 올리기
                      </button>
                      <button
                        type="button"
                        onClick={() => setRestoreInputMode('text')}
                        className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                          restoreInputMode === 'text'
                            ? 'bg-emerald-500 text-black'
                            : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                        }`}
                      >
                        📝 텍스트 붙여넣기
                      </button>
                    </div>
                  </div>

                  {restoreInputMode === 'file' ? (
                    <div>
                      <input
                        id="silro-step2-file-input"
                        ref={restoreFileInputRef}
                        type="file"
                        accept=".docx,.hwpx,.hwp,.xlsx,.pptx,.md,.markdown,.txt"
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null;
                          e.target.value = '';
                          setRestoreFile(f);
                          setError(null);
                          if (f) {
                            void handleRunRestore(undefined, f);
                          }
                        }}
                        className="sr-only"
                      />
                      <label
                        htmlFor="silro-step2-file-input"
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsRestoreDragging(false);
                          const dropped = e.dataTransfer.files?.[0];
                          if (dropped && isAllowedRestoreFile(dropped)) {
                            setRestoreFile(dropped);
                            setError(null);
                            void handleRunRestore(undefined, dropped);
                          }
                        }}
                        onDragEnter={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsRestoreDragging(true);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          e.dataTransfer.dropEffect = 'copy';
                          setIsRestoreDragging(true);
                        }}
                        onDragLeave={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsRestoreDragging(false);
                        }}
                        className={`block border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-all ${
                          isRestoreDragging
                            ? 'border-emerald-400 bg-emerald-500/20 scale-[1.01]'
                            : 'border-emerald-500/40 hover:border-emerald-400 bg-black/50'
                        }`}
                      >
                        <Upload className="w-7 h-7 mx-auto mb-2 text-emerald-400" />
                        {restoreFile ? (
                          <div>
                            <div className="text-sm text-emerald-300 font-bold mb-1">
                              ✓ {restoreFile.name} ({formatBytes(restoreFile.size)})
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setRestoreFile(null);
                                setRestoredResult(null);
                                if (restoreFileInputRef.current) restoreFileInputRef.current.value = '';
                              }}
                              className="text-xs px-2.5 py-1 bg-red-900/40 text-red-200 rounded"
                            >
                              파일 제거
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="text-sm text-white font-bold mb-1">
                              AI가 만든 워드·한글·엑셀·마크다운 파일을 끌어다 놓으세요
                            </div>
                            <div className="text-xs text-gray-400 mb-3">
                              서식은 그대로 두고 <code>[성명_1]</code>, <code>[회사명_1]</code> 같은 번호표만 원래 이름으로 바꿉니다. (PDF는 안 됩니다)
                            </div>
                            <span className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold rounded-lg">
                              {restoreLoading ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  되돌리는 중… {elapsed}초
                                </>
                              ) : (
                                <>
                                  <Upload className="w-4 h-4" />
                                  되돌릴 파일 고르기
                                </>
                              )}
                            </span>
                          </>
                        )}
                      </label>
                    </div>
                  ) : (
                    <textarea
                      value={restoreTextInput}
                      onChange={(e) => setRestoreTextInput(e.target.value)}
                      rows={8}
                      className="w-full p-3 bg-black/70 border border-gray-800 rounded-lg text-xs font-mono text-gray-100 focus:outline-none focus:border-emerald-400 resize-y"
                      placeholder="AI(ChatGPT·Claude·Gemini)가 쓴 답변이나 서면 초안을 여기에 붙여넣으세요…"
                    />
                  )}

                  <div className="flex items-center gap-2">
                    <KeyRound className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <input
                      type="password"
                      value={restorePassphrase}
                      onChange={(e) => setRestorePassphrase(e.target.value)}
                      autoComplete="off"
                      placeholder="복구키 암호 (1단계에서 암호로 잠근 경우에만)"
                      className="flex-1 px-3 py-1.5 bg-black/60 border border-gray-800 rounded-lg text-xs text-gray-100 focus:outline-none focus:border-emerald-400"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-800 text-xs text-gray-300">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={fixParticles}
                        onChange={(e) => setFixParticles(e.target.checked)}
                        className="rounded border-gray-700 text-emerald-500"
                      />
                      <span>조사 자동 맞춤(은/는, 이/가)</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={fuzzyTokens}
                        onChange={(e) => setFuzzyTokens(e.target.checked)}
                        className="rounded border-gray-700 text-emerald-500"
                      />
                      <span>AI가 조금 바꿔 쓴 번호표도 인식</span>
                    </label>
                  </div>

                  {/* 원클릭 복원 & 포맷별 다운로드 버튼들 */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleRunRestore()}
                      disabled={restoreLoading}
                      className="col-span-2 inline-flex items-center justify-center gap-2 py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-bold text-xs sm:text-sm rounded-lg shadow"
                    >
                      {restoreLoading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          되돌리는 중… {elapsed}초
                        </>
                      ) : (
                        <>
                          <RotateCcw className="w-4 h-4" />
                          원래 이름으로 되돌리기
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleRunRestore('docx')}
                      disabled={restoreLoading}
                      className="inline-flex items-center justify-center gap-1.5 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-xs rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5" />
                      워드(.docx)로 받기
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleRunRestore('hwpx')}
                      disabled={restoreLoading}
                      className="inline-flex items-center justify-center gap-1.5 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-semibold text-xs rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5" />
                      한글(.hwpx)로 받기
                    </button>
                  </div>
                </section>
              </div>

              {/* 우측 7열: 원상복구 완료 결과 */}
              <div className="lg:col-span-7">
                {restoredResult ? (
                  <section className="p-4 bg-gray-900/50 border border-emerald-500/40 rounded-xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm sm:text-base font-bold text-emerald-300">
                          {restoredResult.replacedCount > 0 ? '✓ 되돌리기 완료' : '되돌린 곳이 없습니다'} (총 {restoredResult.replacedCount}곳)
                        </h3>
                        <p className="text-xs text-gray-400">
                          되돌린 번호표: {restoredResult.matchedTokens.join(', ') || '없음'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {restoredResult.fileBase64 && restoredResult.outputFilename && (
                          <button
                            type="button"
                            onClick={() =>
                              downloadBase64File(
                                restoredResult.fileBase64!,
                                restoredResult.outputFilename!,
                                restoredResult.outputMimeType || 'application/octet-stream'
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs rounded-lg"
                          >
                            <Download className="w-3.5 h-3.5" />
                            되돌린 파일 받기 ({restoredResult.outputFilename})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopy(restoredResult.restored, 'restored')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs rounded-lg"
                        >
                          {copiedKey === 'restored' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedKey === 'restored' ? '복사했습니다' : '본문 복사'}
                        </button>
                      </div>
                    </div>

                    {restoredResult.remainingTokens && restoredResult.remainingTokens.length > 0 && (
                      <div className="p-2.5 bg-red-500/10 border border-red-500/40 rounded-lg text-xs text-red-200 flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                        <div className="leading-relaxed">
                          <strong>아직 되돌리지 못한 번호표가 {restoredResult.remainingTokens.length}개 남았습니다:</strong>{' '}
                          <span className="font-mono">{restoredResult.remainingTokens.slice(0, 12).join(', ')}</span>
                          {restoredResult.remainingTokens.length > 12 && ' 외'}
                          <div className="text-red-200/80">
                            복구 사전을 잘못 골랐거나, AI가 새 번호표를 지어냈을 수 있습니다. 왼쪽에서 사전을 다시 고르고, 제출 전에 꼭 확인해 주세요.
                          </div>
                        </div>
                      </div>
                    )}
                    {restoredResult.replacedCount === 0 &&
                      !(restoredResult.remainingTokens && restoredResult.remainingTokens.length > 0) && (
                        <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-lg text-xs text-amber-200">
                          이 글에는 번호표가 없거나, 고른 복구 사전과 맞는 번호표가 없습니다.
                        </div>
                      )}

                    <pre className="p-3.5 bg-black/80 border border-gray-800 rounded-lg text-xs font-mono text-emerald-100 whitespace-pre-wrap break-words overflow-auto max-h-[450px]">
                      {restoredResult.restored}
                    </pre>
                  </section>
                ) : (
                  <section className="p-6 bg-gray-900/30 border border-gray-800/80 rounded-xl min-h-[420px] flex flex-col items-center justify-center text-center">
                    <FileCheck className="w-12 h-12 text-emerald-400/50 mb-3" />
                    <h3 className="text-base font-bold text-gray-200 mb-1">
                      되돌린 결과가 여기에 나타납니다
                    </h3>
                    <p className="text-xs text-gray-400 max-w-md leading-relaxed">
                      ① 왼쪽 위에서 복구 사전을 확인하고 ② AI가 만든 파일을 끌어다 놓거나 글을 붙여넣은 뒤 ③ <strong>[원래 이름으로 되돌리기]</strong>를 누르면, 실제 이름·회사명으로 바뀐 문서가 여기에 표시됩니다.
                    </p>
                  </section>
                )}
              </div>
            </div>
          )}

          {/* 하단 데스크톱 간단 안내 */}
          <section
            id="guide"
            className="p-3.5 bg-amber-500/5 border border-amber-500/20 rounded-xl scroll-mt-16"
          >
            <div className="space-y-1.5 text-xs text-gray-400 leading-relaxed">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-amber-300">사용 순서</strong>
                <span className="text-emerald-400">모든 처리는 이 컴퓨터 안에서만 합니다 (외부 전송 없음)</span>
              </div>
              <div>① 1단계에 사건 파일을 끌어다 놓습니다. 이름·주민번호·연락처·상호가 번호표로 바뀝니다.</div>
              <div>② 가린 글을 눈으로 한 번 훑어보고, 아직 보이는 이름이 있으면 그 단어를 끌어 골라 「이 단어도 가리기」를 누릅니다.</div>
              <div>③ 「AI에 넣을 글 복사」로 ChatGPT·Claude·Gemini에 붙여넣고 서면을 쓰게 합니다. 번호표는 그대로 두라고 안내문이 함께 들어갑니다.</div>
              <div>④ AI가 만든 파일이나 답변을 2단계에 넣으면 원래 이름으로 되돌립니다. 남은 번호표가 있으면 빨간 경고가 뜹니다.</div>
              <div className="text-gray-500">복구키(.json)와 복구 사전에는 실명이 들어 있습니다. AI나 외부로 보내지 마세요.</div>
            </div>
          </section>
        </div>
      </main>

      <LegalProFooter />
    </div>
  );
}
