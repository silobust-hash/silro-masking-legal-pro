/**
 * 노무사·변호사 데스크톱 모드 서버 사이드 헬퍼.
 * 모든 문서·사진·영상 → 암호화 마크다운(.md) 변환 및 AI 작업 후 원상복구 파이프라인을 담당한다.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  OpenRedaction,
  createDocumentProcessor,
  krCasePresetCatalog,
  isLikelyKoreanPersonName,
  allPatterns,
  KOREAN_NON_NAME_ROOTS,
  type DetectionResult,
  type RedactionMode,
  type PresetName,
  type PIIPattern
} from 'openredaction';
import {
  extractFileToMarkdown,
  type ExtractedMarkdownResult
} from './universal-extractor';
import {
  restoreTextSmart,
  type RestoreTextResult
} from './document-restorer';
import { encryptRedactionMap } from './crypto-map';
import {
  collectSupplementSpans,
  extendAddressEnd,
  BIRTH_CELL_RE,
  LATIN_NAME_CELL_RE,
  NON_NAME_FINAL
} from './supplement-detectors';

export const CASE_PRESETS = krCasePresetCatalog;

export const SUPPORTED_MODES: RedactionMode[] = [
  'placeholder',
  'token-replace',
  'mask-middle',
  'format-preserving'
];

export interface CustomMaskRule {
  original: string;
  label?: string; // 예: '성명', '회사명', '비밀번호', '계정ID', '사업자번호' 또는 직접 지정 토큰 '[갑_회사]'
}

export interface RedactRequestBody {
  text: string;
  presetId: string;
  mode: RedactionMode;
  /** 사용자 지정 강제 마스킹 규칙 (문자열 또는 배열) */
  customRules?: CustomMaskRule[] | string;
  /** 읽기 쉬운 한글 순번 토큰([성명_1], [회사명_1], [주민번호_1] 등)으로 정규화 여부 (기본: true) */
  sequentialTokens?: boolean;
  /** 다중 파일 처리 시 이전 파일의 매핑을 이어받아 일관된 번호 부여 */
  existingMap?: Record<string, string>;
  /** AI 전달용 안내 프롬프트 헤더 포함 여부 */
  includeAiHeader?: boolean;
  /** 마크다운 하단에 암호화 복구키 주석 내장 여부 */
  embedRestoreKey?: boolean;
  /** 복구키 암호화 비밀번호 (선택) */
  passphrase?: string;
  /** 문서 제목 (마크다운 헤더용) */
  documentTitle?: string;
  /**
   * 금액(급여·체불액·퇴직금 등)도 가릴지 여부. 기본은 가리지 않는다 (v2.3).
   * 금액은 AI가 체불임금·퇴직금을 계산할 때 필요하고, 이름·번호가 가려지면 금액만으로는 누구인지 알 수 없기 때문이다.
   */
  maskAmounts?: boolean;
}

export interface RedactResponseBody {
  redacted: string;
  /** AI 업로드용 완성형 마크다운 (프롬프트 헤더 + 복구키 내장 포함 가능) */
  markdownOutput: string;
  detections: Array<{
    type: string;
    value: string;
    placeholder: string;
    position: [number, number];
    severity?: string;
  }>;
  redactionMap: Record<string, string>;
  /** 가리지는 않았지만 사람 이름일 수 있는 단어 (화면에서 한 번 눌러 가릴 수 있게 알려 준다) */
  nameCandidates?: string[];
  stats: {
    piiCount: number;
    processingTimeMs: number;
    byType: Record<string, number>;
  };
}

/**
 * 사용자 로컬 사전(~/.silro-masking/custom-entities.json) 및 기본 공공·대표 기관 사전 로드.
 * 고객사·자문사 실명은 Git 저장소에 포함하지 않고 로컬 홈 디렉터리(~/.silro-masking/)에서 안전하게 읽어온다.
 */
const DEFAULT_KNOWN_ENTITIES: Array<{ name: string; type: 'KR_HOSPITAL_NAME' | 'KR_COMPANY_NAME' }> = [
  { name: '전남대학교병원', type: 'KR_HOSPITAL_NAME' },
  { name: '화순전남대학교병원', type: 'KR_HOSPITAL_NAME' },
  { name: '조선대학교병원', type: 'KR_HOSPITAL_NAME' },
  { name: '한동노무법인', type: 'KR_COMPANY_NAME' }
];

function loadKnownEntities(): Array<{ name: string; type: 'KR_HOSPITAL_NAME' | 'KR_COMPANY_NAME' }> {
  try {
    const customPath = path.join(os.homedir(), '.silro-masking', 'custom-entities.json');
    if (fs.existsSync(customPath)) {
      const raw = fs.readFileSync(customPath, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const valid = parsed.filter(
          (item): item is { name: string; type: 'KR_HOSPITAL_NAME' | 'KR_COMPANY_NAME' } =>
            item &&
            typeof item.name === 'string' &&
            (item.type === 'KR_HOSPITAL_NAME' || item.type === 'KR_COMPANY_NAME')
        );
        return [...valid, ...DEFAULT_KNOWN_ENTITIES];
      }
    }
  } catch {
    // ignore local dictionary read errors
  }
  return DEFAULT_KNOWN_ENTITIES;
}

/**
 * 런타임 보강 패턴 (패키지 리빌드 전에도 즉시 작동하도록 customPatterns로 주입)
 */
const EXTRA_KOREAN_PATTERNS: PIIPattern[] = [
  {
    type: 'KR_REPRESENTATIVE_LABEL',
    regex: /(?:성[ \t]*명(?:\s*\([^)\r\n]{1,20}\))?|수[ \t]*신(?:\s*\([^)\r\n]{1,20}\))?|징[ \t]*계[ \t]*대[ \t]*상[ \t]*자|대[ \t]*상[ \t]*자|대[ \t]*표[ \t]*자(?:\s*명)?|근[ \t]*로[ \t]*자(?:\s*명)?|피[ \t]*재[ \t]*자(?:\s*명)?|신[ \t]*청[ \t]*인(?:\s*\([^)\r\n]{1,20}\))?|피[ \t]*신[ \t]*청[ \t]*인(?:\s*\([^)\r\n]{1,20}\))?|진[ \t]*정[ \t]*인|피[ \t]*진[ \t]*정[ \t]*인|고[ \t]*소[ \t]*인|피[ \t]*고[ \t]*소[ \t]*인|진[ \t]*술[ \t]*인|서[ \t]*약[ \t]*인|원[ \t]*고|피[ \t]*고|갑[ \t]*\([ \t]*사용자[ \t]*\)|을[ \t]*\([ \t]*근로자[ \t]*\))(?:[ \t]*[:：][ \t]*|[ \t]*\|[ \t]*|[ \t]+)([가-힣]{2,4})(?=\s|$|[,.)\]|_·\-/])/g,
    validator: (value) => isLikelyKoreanPersonName(value),
    placeholder: '[성명_{n}]',
    priority: 96,
    severity: 'high',
    description: '양식 라벨 기반 성명·대표자명'
  },
  {
    type: 'KR_COMPANY_LABEL',
    regex: /(?:상\s*호(?:\s*\(\s*법인명\s*\)|\s*\(\s*단체명\s*\))?|법\s*인\s*명(?:\s*\(\s*단체명\s*\))?|사\s*업\s*장\s*명(?:\s*칭)?|회\s*사\s*명|소\s*속(?:\s*회\s*사)?|근\s*무\s*처|사\s*용\s*자(?:\s*\(\s*회사\s*\))?)\s*[:：]\s*([가-힣A-Za-z0-9(주)㈜()\s·&.,-]{2,35}?)(?=\s{2,}|\n|$|\s*(?:대\s*표\s*자|사\s*업\s*자|소\s*재\s*지|주\s*소|전\s*화|연\s*락\s*처|법\s*인\s*등\s*록|업\s*태|종\s*목|[,|]))/g,
    placeholder: '[회사명_{n}]',
    priority: 96,
    severity: 'high',
    description: '사업자등록증·계약서 양식 라벨 기반 상호·법인명'
  },
  {
    type: 'KR_BUSINESS_NO_CONTEXT',
    regex: /(?:사\s*업\s*자\s*등\s*록\s*번\s*호|등\s*록\s*번\s*호|사\s*업\s*자\s*번\s*호)\s*[:：]?\s*(\d{3}\s*[-–~.\s]\s*\d{2}\s*[-–~.\s]\s*\d{5})\b/g,
    placeholder: '[사업자번호_{n}]',
    priority: 99,
    severity: 'high',
    description: '사업자등록증 등록번호'
  },
  {
    type: 'KR_RRN_CONTEXT',
    regex: /(?:주\s*민\s*등\s*록\s*번\s*호|주\s*민\s*번\s*호|외\s*국\s*인\s*등\s*록\s*번\s*호|생\s*년\s*월\s*일(?:\s*및\s*성\s*별)?)\s*[:：]?\s*(\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\s*[-–~]\s*[1-8*]{1}[0-9*]{6})\b/g,
    placeholder: '[주민번호_{n}]',
    priority: 100,
    severity: 'critical',
    description: '문맥 기반 주민등록번호(부분마스킹 포함)'
  },
  {
    type: 'KR_PASSWORD',
    regex: /(?:비\s*밀\s*번\s*호|패\s*스\s*워\s*드|암\s*호|도\s*어\s*락(?:\s*비\s*번)?|공\s*동\s*현\s*관(?:\s*비\s*번)?|인증서\s*암호|초기\s*비번|비번|(?:\b(?:password|passwd|pwd|passcode|pin(?:\s*code)?)\b))\s*(?:는|은|이|가)?\s*[:：=]\s*([^\s,;\n"'\])]{3,40})/gi,
    placeholder: '[비밀번호_{n}]',
    priority: 99,
    severity: 'critical',
    description: '비밀번호·암호·PIN'
  },
  {
    type: 'KR_ACCOUNT_ID',
    regex: /(?:아\s*이\s*디|로\s*그\s*인\s*ID|계\s*정\s*ID|사\s*번|홈\s*택\s*스\s*ID|4대보험\s*ID|고용산재\s*ID|(?:\b(?:user\s*id|login\s*id)\b))\s*[:：=]\s*([A-Za-z0-9._@-]{3,32})/gi,
    placeholder: '[계정ID_{n}]',
    priority: 90,
    severity: 'high',
    description: '계정 아이디·사번'
  }
];

/**
 * 이름 보강 규칙에서 쓰는 공통 조각.
 * 이름은 세 글자를 먼저 본다("김은도 "를 "김은"+"도"로 자르지 않기 위해서).
 */
const NAME_PICK = '([가-힣]{3}|[가-힣]{2}|[가-힣]{4})';
const NAME_PARTICLES =
  '(?:은|는|이|가|을|를|와|과|도|만|에|의|에게(?:서)?|께(?:서)?|한테(?:서)?|로(?:부터)?|으로(?:부터)?|이나|이라도|이며|이고|이라고|이라는|이라|라고|라는|이다|입니다|이었다|였다|이었고|였고|이자|부터|까지|보다|처럼|씨|님)';
const NAME_BOUNDARY = `(?:[\\s,.;:!?'")(\\[\\]{}<>「」『』|_·\\-/]|$)`;
const NAME_TITLES =
  '(?:대표이사|대표|병원장|원장|사장|부사장|회장|이사장|이사|상무|전무|본부장|센터장|실장|소장|국장|부장|차장|과장|팀장|파트장|계장|반장|조장|주임|대리|사원|위원장|위원|수간호사|책임간호사|간호조무사|조무사|간호사|전공의|전문의|주치의|인턴|레지던트|의사|한의사|약사|치료사|사회복지사|요양보호사|영양사|조리사|노무사|변호사|법무사|세무사|회계사|감독관|조사관|수사관|주무관|판사|검사|형사|경위|경사|순경|교수|강사|교사|원감|교감|교장|기사|기자|매니저|점장|코치|감독|경비원|미화원|조합장|지부장|지회장|분회장|공장장|지점장|현장소장|감사역|감사|고문|사무장|사무국장|처장|점주|업주|여사|선생)';

/** 복성 (이름 뒤 두 글자만 부르는 꼴을 찾을 때 성을 떼어 내는 데 쓴다) */
const DOUBLE_SURNAMES = ['황보', '독고', '남궁', '선우', '제갈', '사공', '서문', '동방', '어금'];

/** 성씨로 시작하지만 사람 이름이 아닌 말 (보강 규칙·이름 후보에서 걸러 낸다) */
const EXTRA_NON_NAME_ROOTS = new Set([
  '전원','모두','여럿','대표','일부','다수','소수','전체','각자','본인','서로','한명','두명','여성','남성','신입','경력',
  '정규','계약','파견','용역','임시','일용','기간','단시','이사','주임','전임','신임','선임','후임','현직','전직','수석',
  '고참','누구','아무','모든','우리','여러','제삼','상대','양측','한쪽','쌍방','노조','조합','지부','지회','본부','임원',
  '간부','관리','인사','총무','경리','영업','생산','현장','사무','고객','민원','하청','원청','도급','수급','대리','과장',
  '부장','차장','팀장','사장','원장','소장','반장','조장','주무','공장','지점','지사','정년','연차','임금','수당','상여',
  '성과','고용','해고','징계','정직','감봉','견책','경고','강등','전보','전출','휴직','복직','사직','이직','구직','실업',
  '육아','출산','산재','공상','요양','장해','유족','이번','지난','다음','당일','금일','전일','익일','오전','오후','하루',
  '매일','매주','매월','주말','평일','야간','주간','연장','휴일','휴게','이후','이전','이상','이하','이미','이제','이런',
  '이것','이때','이날','이곳','이를','이에','이와','한편','한번','한때','한참','정말','정도','정확','정상','정리','정식',
  '조금','조치','조사','조건','조정','조직','조합','최근','최초','최종','최대','최소','최선','강제','강요','강조','강화',
  '박스','김치','장소','장기','장점','임의','임박','오늘','오해','오류','서류','서면','서명','신고','신청','신규','신뢰',
  '신분','신체','권리','권고','권한','황당','안내','안전','안정','안건','송부','송달','송금','전화','전달','전부','전혀',
  '홍보','고의','고충','고지','고소','고발','문제','문서','문의','문자','양해','양보','배상','배치','배제','백지','허위',
  '허가','허락','유급','유리','남용','심각','심사','심의','심문','노력','하자','곽','변동','원래','천천','방금','공지',
  '현재','함께','변경','염려','여부','추가','도움','소속','석식','선택','설명','마침','길게','연락','위반','표시','명령',
  '기타','반드','왕복','모집','육체','봉급','편의','단지','국가','국내','국민','어떤','어느','어디','금액','금전','금지',
  '주로','주장','우선','구두','구체','민감','진행','지급','엄격','채용','탁월','제출','제공','제외','제한','제도','제기',
  '모욕','반말','차별','차후','나중','나머','하지','성희','성적','성실','채권','진정','진술','지시','지적','지원','지각',
  '지자체','지자','소제목','소제','제목','목차','본문','서론','결론','요약','개요','주제','소개','안내문','공지문',
  '하반','상반','호환','지명','최상','최하','최고','최저','한시','호스','피드','점수','원점','구버','신버','기청','수강',
  '수신','발신','조명','신발','인원','손위','위생','수거','수납','수령','수입','수출','수익','수준','수치','수행','수요','주요',
  '주간','주차','주택','주문','주민','주소','주식','주의','주체','주최','주관','주도','주목','주변','주제','기본','기능','기록',
  '기술','기업','기초','기타','기회','기획','기한','기존','기관','기구','기기','기대','기반','기법','기사','기여','기재'
]);

function isExtraPersonName(raw: string): boolean {
  const c = raw.replace(/\s+/g, '');
  if (c.length < 2 || c.length > 4) return false;
  if (EXTRA_NON_NAME_ROOTS.has(c)) return false;
  if (c.length >= 3 && (EXTRA_NON_NAME_ROOTS.has(c.slice(0, 2)) || EXTRA_NON_NAME_ROOTS.has(c.slice(1, 3)))) return false;
  return isLikelyKoreanPersonName(c);
}

/**
 * 표의 이름 칸에서 쓰는 느슨한 판정: 성씨 목록에 없는 드문 성(예·경·피·판 등)도 받는다.
 * 이름 칸이라는 근거가 강하므로 흔한 낱말과 "합계·소계" 같은 표 낱말만 걸러 낸다.
 */
function isLooseTableName(raw: string): boolean {
  const c = raw.replace(/\s+/g, '');
  if (!/^[가-힣]{3}$/.test(c)) return false;
  const common = (w: string) => KOREAN_NON_NAME_ROOTS.has(w) || EXTRA_NON_NAME_ROOTS.has(w);
  if (common(c) || common(c.slice(0, 2))) return false;
  if (/(?:합계|소계|총계|누계|평균|없음|미정|공란|해당|이하|이상|여백|이월|기타)/.test(c)) return false;
  if (/[은는을를의에]$/.test(c)) return false;
  return true;
}

/** 문맥 근거가 약한 규칙용: 세 글자 낱말의 앞 두 글자가 흔한 낱말이면 이름으로 보지 않는다 ("강의형", "정보형") */
function isStrictPersonName(raw: string): boolean {
  const c = raw.replace(/\s+/g, '');
  if (!isExtraPersonName(c)) return false;
  // 뒤 두 글자는 보지 않는다 — "임수정", "김지원"처럼 이름 두 글자가 흔한 낱말인 사람이 많다
  if (c.length === 3 && KOREAN_NON_NAME_ROOTS.has(c.slice(0, 2))) return false;
  return true;
}

/**
 * 이름 보강 규칙: 엔진이 문맥 부족으로 놓치던 흔한 문장 꼴을 더 잡는다.
 *  - "동료 박영희는", "피해자는 임수정이고" (관계 호칭 뒤)
 *  - "정미숙(45세, 여)" (이름 뒤 나이)
 *  - "오세훈 팀장이다" (직함 뒤 서술어)
 */
const EXTRA_NAME_PATTERNS: Array<{ type: string; regex: RegExp; priority: number }> = [
  {
    type: 'KR_NAME_RELATION',
    regex: new RegExp(
      `(?<![가-힣A-Za-z0-9])(?:직장[ \\t]*동료|동료|상사|상급자|하급자|부하[ \\t]*직원|후배|선배|직원|목격자|참고인|증인|지인|친구|배우자|남편|아내|담당자|피해자|가해자|행위자|신고인|피신고인|의뢰인|내담자|환자|보호자|당사자|퇴사자|입사자|동기|본명|실명|개명[ \\t]*전[ \\t]*이름|아들|딸|부친|모친|아버지|어머니|아버님|어머님|남동생|여동생|동생|조카|사위|며느리|장인|장모|자녀|유족|경비원|미화원|청소원|운전원|운전기사|조리원|조리사|영양사|간호조무사|간호사|전공의|인턴|알바생|아르바이트생|신입사원|팀원|조원|사수|부사수|점장|매니저|점주|업주|고용주|건물주|집주인|알바|야간[ \\t]*근무자|주간[ \\t]*근무자|근무자|근로자[ \\t]*대표|노조[ \\t]*위원장|조합원)(?:[ \\t]*(?:은|는|이|가|인|였던|이던))?[ \\t]+${NAME_PICK}(?=${NAME_PARTICLES}?${NAME_BOUNDARY})`,
      'g'
    ),
    priority: 93
  },
  {
    type: 'KR_NAME_AGE',
    regex: new RegExp(`(?<![가-힣A-Za-z0-9])([가-힣]{2,4})(?=[ \\t]*\\([ \\t]*(?:만[ \\t]*)?\\d{1,2}[ \\t]*세)`, 'g'),
    priority: 93
  },
  {
    type: 'KR_NAME_TITLE_PREDICATE',
    regex: new RegExp(
      `(?<![가-힣A-Za-z0-9])([가-힣]{2,4})(?=[ \\t]*${NAME_TITLES}(?:님)?(?:이다|입니다|이고|이며|이자|였다|였고|였으며|이었다|이었고|이었으며|이라고|이라는|라고|라는|으로서|로서|에게서|한테서?|과의|와의)${NAME_BOUNDARY})`,
      'g'
    ),
    priority: 93
  }
];

/** 회사 표지("주식회사") 뒤에 왔을 때 상호가 아닌 말 */
const COMPANY_BODY_STOP =
  /^(?:대표이사|대표|사장|회장|이사|감사|임원|주주|이사회|주주총회|설립|설립등기|등기|형태|정관|합병|분할|해산|청산|전환|변경|본점|지점|및|또는|등|이나|인지|여부)$/;

/** 금액 보강 규칙: "체불액 합계 4,500,000원", "체불임금 총액 금 12,340,000원" */
const EXTRA_AMOUNT_REGEX =
  /(?:체불(?:임금|금품|액|금)?|미지급(?:액|금)?|청구(?:금액|액)|임금|급여|보수|기본급|통상임금|평균임금|퇴직금|상여금|성과급|위로금|합의금|연봉|월급|시급|일당|실수령액|연장수당|야간수당|휴일수당|주휴수당|연차수당|해고예고수당|휴업수당)(?:[ \t]*(?:[가-힣]{0,4}분))?(?:[ \t]*(?:합계|총액|총계|계|액))?[ \t]*[:：]?[ \t]*(?:금[ \t]*)?(\d[\d,]*[ \t]?(?:억|천만|백만|만|천)?[ \t]?원)/g;

/** 금액 덩어리에서 숫자+원 부분만 찾는다 ("퇴직금 3,200,000원" → "3,200,000원") */
const AMOUNT_ONLY_REGEX = /\d[\d,]*[ \t]?(?:억|천만|백만|만|천)?[ \t]?원$/;

/**
 * PII 타입별 한국어 친화 카테고리 라벨 매핑
 */
/** 엔진 규칙에 적힌 한글 번호표 이름 ("[판례인용_{n}]" → "판례인용") — 영문 이름표가 그대로 나가지 않게 한다 */
const ENGINE_LABELS: Map<string, string> = (() => {
  const map = new Map<string, string>();
  try {
    for (const p of allPatterns as PIIPattern[]) {
      const m = (p.placeholder ?? '').match(/^\[([가-힣A-Za-z]+)_\{n\}\]$/);
      if (m && /[가-힣]/.test(m[1])) map.set(p.type.toUpperCase(), m[1]);
    }
  } catch {
    // 엔진 규칙 목록을 못 읽으면 기본 이름표를 쓴다
  }
  return map;
})();

export function getKoreanCategoryLabel(type: string): string {
  const upper = type.toUpperCase();
  if (upper === 'KR_BIRTHDATE') return '생년월일';
  if (upper === 'KR_LICENSE_NO') return '면허번호';
  if (upper === 'KR_EMPLOYEE_NO' || upper === 'KR_EMPLOYMENT_CONTRACT_ID') return '사번';
  if (upper === 'KR_CORPORATION_NO') return '법인등록번호';
  if (
    upper === 'KR_HOSPITAL_NAME' ||
    upper === 'KR_MEDICAL_FOUNDATION' ||
    upper === 'HOSPITAL'
  ) {
    return '병원명';
  }
  if (
    upper === 'KR_COMPANY_NAME' ||
    upper === 'KR_COMPANY_LABEL' ||
    upper === 'KR_LAW_FIRM_NAME' ||
    upper === 'KR_UNION_NAME' ||
    upper === 'COMPANY'
  ) {
    return '회사명';
  }
  if (
    upper.startsWith('KR_NAME') ||
    upper === 'KR_REPRESENTATIVE_LABEL' ||
    upper === 'NAME' ||
    upper === 'PERSON'
  ) {
    return '성명';
  }
  if (upper === 'KR_RRN' || upper === 'KR_RRN_CONTEXT' || upper === 'KR_FGN' || upper === 'SSN') {
    return '주민번호';
  }
  if (
    upper === 'KR_BUSINESS_NO' ||
    upper === 'KR_BUSINESS_NO_CONTEXT' ||
    upper === 'KR_CORP_NO'
  ) {
    return '사업자번호';
  }
  if (upper === 'KR_PASSWORD' || upper === 'PASSWORD') {
    return '비밀번호';
  }
  if (upper === 'KR_ACCOUNT_ID' || upper === 'ACCOUNT_ID') {
    return '계정ID';
  }
  if (upper === 'KR_MOBILE' || upper === 'KR_LANDLINE' || upper.includes('PHONE')) {
    return '연락처';
  }
  if (upper === 'KR_CARD_NUMBER' || upper === 'CREDIT_CARD') {
    return '카드번호';
  }
  if (upper === 'KR_BANK_ACCOUNT' || upper.includes('BANK') || upper.includes('IBAN')) {
    return '계좌번호';
  }
  if (
    upper === 'KR_ROAD_ADDRESS' ||
    upper === 'KR_DETAILED_ADDRESS' ||
    upper === 'KR_JIBUN_ADDRESS' ||
    upper === 'KR_POSTAL_CODE' ||
    upper.includes('ADDRESS')
  ) {
    return '주소';
  }
  if (upper.includes('EMAIL')) {
    return '이메일';
  }
  if (
    upper === 'KR_LABOR_CASE_NO' ||
    upper === 'KR_LABOR_COMMISSION_CASE_NO' ||
    upper === 'KR_COURT_CASE_NO' ||
    upper === 'KR_PROSECUTION_CASE_NO' ||
    upper === 'KR_INDUSTRIAL_ACCIDENT_NO'
  ) {
    return '사건번호';
  }
  if (
    upper === 'KR_OFFICIAL_DOC_NO' ||
    upper === 'KR_OFFICIAL_DOC_NO_BARE' ||
    upper === 'KR_GOVT_DOC_NO'
  ) {
    return '문서번호';
  }
  if (upper === 'KR_PETITION_RECEIPT_NO') {
    return '접수번호';
  }
  if (upper === 'KR_ADMIN_INTERPRETATION') {
    return '행정해석';
  }
  if (upper === 'KR_HEALTH_INSURANCE_NO' || upper === 'KR_EI_WORKPLACE_NO') {
    return '보험번호';
  }
  if (upper === 'KR_SALARY_AMOUNT') {
    return '급여액';
  }
  if (upper === 'KR_LICENSE_PLATE' || upper === 'KR_VEHICLE_LICENSE_PLATE') {
    return '차량번호';
  }
  if (upper === 'KR_PASSPORT' || upper === 'KR_DRIVER_LICENSE') {
    return '신분증번호';
  }
  if (upper.startsWith('CUSTOM_')) {
    return upper.replace(/^CUSTOM_/, '') || '지정항목';
  }
  if (upper === 'KR_LABOR_CONSULTANT_REG_NO') return '노무사등록번호';
  if (upper === 'KR_LAWYER_REG_NO') return '변호사등록번호';
  const engineLabel = ENGINE_LABELS.get(upper);
  if (engineLabel) return engineLabel;
  return type;
}

/**
 * 사용자 입력 커스텀 규칙 파싱
 */
export function parseCustomRules(input?: CustomMaskRule[] | string): CustomMaskRule[] {
  if (!input) return [];
  if (Array.isArray(input)) {
    return input
      .map((r) => ({
        original: (r.original || '').trim(),
        label: r.label?.trim()
      }))
      .filter((r) => r.original.length > 0);
  }

  const rules: CustomMaskRule[] = [];
  const segments = input
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const seg of segments) {
    const eqMatch = seg.match(/^(.+?)\s*=\s*(.+)$/);
    if (eqMatch) {
      rules.push({
        original: eqMatch[1].trim(),
        label: eqMatch[2].trim()
      });
      continue;
    }

    const colonMatch = seg.match(/^([가-힣A-Za-z0-9_]{1,15})\s*[:：]\s*(.+)$/);
    if (colonMatch) {
      const rawLabel = colonMatch[1].trim();
      const val = colonMatch[2].trim();
      let normLabel = rawLabel;
      if (['이름', '대표자', '근로자', '진정인', '피진정인', '신청인', '피신청인'].includes(rawLabel)) normLabel = '성명';
      else if (['회사', '상호', '사업장', '법인', '법인명'].includes(rawLabel)) normLabel = '회사명';
      else if (['비번', '암호', '패스워드', 'PIN'].includes(rawLabel)) normLabel = '비밀번호';
      else if (['계정', '아이디', 'ID'].includes(rawLabel)) normLabel = '계정ID';
      if (val) {
        rules.push({ original: val, label: normLabel });
      }
      continue;
    }

    let guessedLabel = '지정항목';
    if (/(?:주식회사|\(주\)|㈜|법인|산업|건설|병원|의원|테크|시스템|물산|상사|엔지니어링|그룹|마트|학회|조합|센터)/.test(seg)) {
      guessedLabel = '회사명';
    } else if (/^[가-힣]{2,4}$/.test(seg)) {
      guessedLabel = '성명';
    }
    rules.push({ original: seg, label: guessedLabel });
  }

  return rules;
}

/**
 * 마크다운 문서 하단에 복구키(SILRO-MAP) 주석 삽입
 */
export function embedRedactionMapInMarkdown(
  markdown: string,
  redactionMap: Record<string, string>,
  passphrase?: string
): string {
  if (!redactionMap || Object.keys(redactionMap).length === 0) return markdown;
  if (passphrase && passphrase.trim().length >= 4) {
    const encrypted = encryptRedactionMap(redactionMap, passphrase.trim());
    return `${markdown}\n\n<!-- SILRO-MAP-ENC:${encrypted} -->`;
  }
  // 암호가 없으면 넣지 않는다. Base64는 누구나 풀 수 있어서, 가린 글을 AI에 붙여넣는 순간
  // 실명·주민번호가 그대로 넘어가기 때문이다. (예전에 만든 B64 복구키는 복원 때 계속 읽는다)
  return markdown;
}

/**
 * AI 전달용 마크다운 문서 포장
 */
export function buildAiReadyMarkdown(options: {
  redactedText: string;
  redactionMap: Record<string, string>;
  documentTitle?: string;
  includeAiHeader?: boolean;
  embedRestoreKey?: boolean;
  passphrase?: string;
}): string {
  const parts: string[] = [];

  if (options.includeAiHeader) {
    parts.push(
      [
        '> **[AI에게 드리는 안내 - 가려 둔 글자가 있습니다]**',
        '> 이 글은 개인정보를 지키려고 실제 이름·회사명·번호를 `[성명_1]`, `[회사명_1]`, `[주민번호_1]`, `[사업자번호_1]` 같은 번호표로 바꿔 둔 글입니다.',
        '> 1. 사건 정리나 서면(진정서·답변서·이유서·의견서·근로계약서 등)을 쓸 때, 워드(`.docx`)·한글(`.hwpx`) 파일로 만들 때도 **대괄호 번호표(`[성명_1]` 등)는 지우거나 고치지 말고 사람 이름·회사 이름처럼 그대로 써 주세요.** 번호표 안의 글자·밑줄·숫자를 바꾸거나 띄어 쓰면 안 됩니다.',
        '> 2. 번호표가 누구인지 추측해서 풀어 쓰지 마세요. 다 쓴 글을 프로그램에 다시 넣으면 번호표가 실제 이름·번호로 되돌아갑니다.',
        '',
        '---',
        ''
      ].join('\n')
    );
  }

  if (options.documentTitle && !options.redactedText.trimStart().startsWith('# ')) {
    let maskedTitle = options.documentTitle;
    const entries = Object.entries(options.redactionMap).sort((a, b) => b[1].length - a[1].length);
    for (const [token, orig] of entries) {
      if (orig && orig.length >= 2 && maskedTitle.includes(orig)) {
        maskedTitle = maskedTitle.split(orig).join(token);
      }
    }
    parts.push(`# ${maskedTitle}\n`);
  }

  parts.push(options.redactedText);

  let combined = parts.join('\n');

  if (options.embedRestoreKey && Object.keys(options.redactionMap).length > 0) {
    combined = embedRedactionMapInMarkdown(combined, options.redactionMap, options.passphrase);
  }

  return combined;
}

/**
 * 텍스트 마스킹 실행.
 */
export async function redactText(
  input: RedactRequestBody
): Promise<RedactResponseBody> {
  const start = Date.now();
  // 윈도우에서 만든 글은 줄 끝이 \r\n이다. 줄 끝을 보는 규칙(서명란·표·적요)이 듣도록 \n으로 맞춘다 (v2.3)
  const body: RedactRequestBody = /\r/.test(input.text)
    ? { ...input, text: input.text.replace(/\r\n?/g, '\n') }
    : input;
  const mode = body.mode || 'placeholder';
  const sequentialTokens = body.sequentialTokens !== false;

  const detector = new OpenRedaction({
    preset: (body.presetId || 'kr-professional') as PresetName,
    redactionMode: mode,
    enableContextAnalysis: true,
    deterministic: true,
    customPatterns: EXTRA_KOREAN_PATTERNS,
    whitelist: [
      'Legal Pro',
      'MacBook Pro',
      'OpenRedaction',
      'Microsoft Word',
      'Google Chrome',
      'ChatGPT',
      'Claude',
      'Gemini',
      'Markdown'
    ],
    maxInputSize: 50 * 1024 * 1024
  });

  const result: DetectionResult = await detector.detect(body.text);

  const valueToToken = new Map<string, string>();
  const tokenToValue = new Map<string, string>();
  const categoryCounter = new Map<string, number>();

  const normalizeValueForCategory = (category: string, origValue: string): string => {
    const trimmed = origValue.trim();
    if (category === '성명') {
      // "홍 길 동", "홍   길    동" 등 글자 사이 공백 제거하여 "홍길동"으로 정규화
      // 영문 이름("Nguyen Van An")은 띄어쓰기가 이름의 일부라 그대로 둔다
      if (/[A-Za-z]/.test(trimmed)) return trimmed.replace(/\s+/g, ' ');
      return trimmed.replace(/\s+/g, '');
    }
    return trimmed.replace(/\s+/g, ' ');
  };

  if (body.existingMap) {
    for (const [token, orig] of Object.entries(body.existingMap)) {
      tokenToValue.set(token, orig);
      valueToToken.set(orig, token);
      const match = token.match(/^\[([가-힣A-Za-z0-9_]+)_(\d+)\]$/);
      if (match) {
        const cat = match[1];
        const num = parseInt(match[2], 10);
        const cur = categoryCounter.get(cat) ?? 0;
        if (num > cur) categoryCounter.set(cat, num);
        valueToToken.set(normalizeValueForCategory(cat, orig), token);
      }
    }
  }

  const nextCategoryToken = (category: string, origValue: string): string => {
    const normalizedVal = normalizeValueForCategory(category, origValue);
    const existing = valueToToken.get(normalizedVal) ?? valueToToken.get(origValue.trim());
    if (existing) {
      valueToToken.set(normalizedVal, existing);
      return existing;
    }

    if (category.startsWith('[') && category.endsWith(']')) {
      valueToToken.set(normalizedVal, category);
      tokenToValue.set(category, normalizedVal);
      return category;
    }

    const nextNum = (categoryCounter.get(category) ?? 0) + 1;
    categoryCounter.set(category, nextNum);
    const token = `[${category}_${nextNum}]`;
    valueToToken.set(normalizedVal, token);
    tokenToValue.set(token, normalizedVal);
    return token;
  };

  interface SpanItem {
    type: string;
    value: string;
    placeholder: string;
    position: [number, number];
    severity?: string;
    priority: number;
  }

  const maskAmounts = body.maskAmounts === true;
  const engineDetections = maskAmounts
    ? result.detections
    : result.detections.filter((d) => d.type !== 'KR_SALARY_AMOUNT');

  const rawSpans: SpanItem[] = engineDetections.map((d) => {
    if (d.type === 'KR_SALARY_AMOUNT') {
      // "퇴직금 3,200,000원"에서 "퇴직금"까지 가리면 글이 안 읽힌다. 숫자와 '원'만 가린다.
      const slice = body.text.slice(d.position[0], d.position[1]);
      const am = slice.match(AMOUNT_ONLY_REGEX);
      if (am && am.index !== undefined && am.index > 0) {
        const s0 = d.position[0] + am.index;
        return {
          type: d.type,
          value: am[0],
          placeholder: d.placeholder,
          position: [s0, s0 + am[0].length] as [number, number],
          severity: d.severity,
          priority: 50
        };
      }
    }
    return {
      type: d.type,
      value: d.value.trim(),
      placeholder: d.placeholder,
      position: d.position,
      severity: d.severity,
      priority: 50
    };
  });

  // 엔진이 잘못 잡은 것을 걸러 낸다 (v2.3)
  //  - "주식회사 대표이사", "주식회사 설립"처럼 회사 표지 뒤에 직함·일반 낱말이 온 것
  //  - "참석자: 인사팀 함초롱"의 "인사팀"처럼 부서 이름을 사람 이름으로 본 것
  for (let i = rawSpans.length - 1; i >= 0; i -= 1) {
    const sp = rawSpans[i];
    if (sp.type === 'KR_COMPANY_NAME') {
      const bodyOnly = sp.value.replace(/(?:주식회사|유한회사|유한책임회사|합자회사|합명회사|㈜|\(주\)|\(유\)|\(합\))/g, '').trim();
      if (COMPANY_BODY_STOP.test(bodyOnly)) rawSpans.splice(i, 1);
    } else if (getKoreanCategoryLabel(sp.type) === '성명' && /^[가-힣]{3,4}$/.test(sp.value)) {
      const head = sp.value.slice(0, 2);
      if (/(?:팀|부|과|실|반|조|국|처)$/.test(sp.value) && (KOREAN_NON_NAME_ROOTS.has(head) || EXTRA_NON_NAME_ROOTS.has(head))) {
        rawSpans.splice(i, 1);
      }
    }
  }

  // "소속: 생산부 조립2반"은 회사 이름이 아니라 부서다 — 엔진이 잡은 것도 걸러 낸다
  for (let i = rawSpans.length - 1; i >= 0; i -= 1) {
    const sp = rawSpans[i];
    if (sp.type !== 'KR_COMPANY_LABEL') continue;
    const before = body.text.slice(Math.max(0, sp.position[0] - 12), sp.position[0]);
    if (
      /소\s*속\s*[:：|]\s*$/.test(before) &&
      /(?:부|팀|과|실|반|조|본부|지사|지점|센터|파트|국|처|병동|공장|라인)$/.test(sp.value) &&
      !/(?:주식회사|\(주\)|㈜|법인)/.test(sp.value)
    ) {
      rawSpans.splice(i, 1);
    }
  }

  // 금액 보강 규칙: "금액도 가리기"를 켰을 때만 쓴다. 켜면 임금·수당·체불액 금액을 빠짐없이 가린다 (v2.3)
  if (maskAmounts) {
    const re = new RegExp(EXTRA_AMOUNT_REGEX.source, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(body.text)) !== null) {
      const val = m[1];
      const s0 = m.index + m[0].lastIndexOf(val);
      rawSpans.push({
        type: 'KR_SALARY_AMOUNT',
        value: val,
        placeholder: '[급여액_1]',
        position: [s0, s0 + val.length],
        severity: 'low',
        priority: 49
      });
    }
  }

  // 이름 보강 규칙
  const pushNameSpan = (name: string, startPos: number, type: string, priority: number) => {
    rawSpans.push({
      type,
      value: name,
      placeholder: '[성명_1]',
      position: [startPos, startPos + name.length],
      severity: 'high',
      priority
    });
  };
  for (const pat of EXTRA_NAME_PATTERNS) {
    const re = new RegExp(pat.regex.source, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(body.text)) !== null) {
      const name = m[1];
      if (!name || !isExtraPersonName(name)) continue;
      if (pat.type === 'KR_NAME_RELATION' && (/[는을를의에]$/.test(name) || !isStrictPersonName(name))) continue;
      pushNameSpan(name, m.index + m[0].lastIndexOf(name), pat.type, pat.priority);
    }
  }

  // 보강 규칙(v2.2): 은행 뒤 계좌, 풀어 쓴 주민번호, 생년월일, 화자 줄, 겹친 조사, 영문 이름 등
  for (const sp of collectSupplementSpans(
    body.text,
    isExtraPersonName,
    isStrictPersonName,
    (w) => KOREAN_NON_NAME_ROOTS.has(w) || EXTRA_NON_NAME_ROOTS.has(w),
    NAME_PICK,
    NAME_TITLES
  )) {
    rawSpans.push({
      type: sp.type,
      value: sp.value,
      placeholder: `[${getKoreanCategoryLabel(sp.type)}_1]`,
      position: sp.position,
      severity: sp.severity,
      priority: sp.priority
    });
  }

  // 표의 "성명·이름" 칸: 명단·급여대장처럼 문장 없이 이름만 적힌 칸도 가린다 (엑셀·표)
  {
    const NAME_HEADER = /^(?:성명|이름|성함|근로자|근로자명|직원|직원명|사원명|대표자|대표자명|대표|신청인|피신청인|진정인|피진정인|담당자|작성자|예금주|수급자|환자명|보호자|피해자|행위자|참고인|증인|재해자|관리감독자|확인자|결재자)$/;
    const lines = body.text.split('\n');
    let offset = 0;
    const EMPNO_HEADER = /^(?:사번|사원번호|직원번호|근로자번호|교번|군번)$/;
    const BIRTH_HEADER = /^(?:생년월일|출생일|출생연월일|출생년월일|생일)$/;
    const ACCOUNT_HEADER = /^(?:계좌|계좌번호|급여계좌|입금계좌|은행계좌|통장번호)$/;
    let nameCols: number[] = [];
    let empCols: number[] = [];
    let birthCols: number[] = [];
    let acctCols: number[] = [];
    let inTable = false;
    for (let li = 0; li < lines.length; li += 1) {
      const line = lines[li];
      const isRow = /^\s*\|.*\|\s*$/.test(line);
      if (!isRow) {
        inTable = false;
        nameCols = [];
        empCols = [];
        birthCols = [];
        acctCols = [];
      } else if (!inTable) {
        // 표의 첫 줄(제목 줄)에서 이름 칸이 몇 번째인지 찾는다
        inTable = true;
        nameCols = [];
        empCols = [];
        birthCols = [];
        acctCols = [];
        const heads = line.split('|').slice(1, -1);
        heads.forEach((h, idx) => {
          const head = h.replace(/[\s*_()（）]/g, '');
          if (NAME_HEADER.test(head)) nameCols.push(idx);
          else if (EMPNO_HEADER.test(head)) empCols.push(idx);
          else if (BIRTH_HEADER.test(head)) birthCols.push(idx);
          else if (ACCOUNT_HEADER.test(head)) acctCols.push(idx);
        });
      } else if (
        nameCols.length + empCols.length + birthCols.length + acctCols.length > 0 &&
        !/^\s*\|[\s:|-]+\|\s*$/.test(line)
      ) {
        let pos = offset + line.indexOf('|') + 1;
        const cells = line.slice(line.indexOf('|') + 1).split('|');
        cells.forEach((cell, idx) => {
          if (nameCols.includes(idx)) {
            const cellText = cell.trim();
            // "차민혁(車珉赫)"처럼 한자를 같이 적은 칸은 한글 이름을 먼저 본다 (한자는 아래 한자 병기 규칙이 가린다)
            const hm = cellText.match(/^([가-힣]{2,4})[ \t]*\([\u4e00-\u9fff]{2,5}\)$/);
            const name = hm ? hm[1] : cellText;
            if (/^[가-힣]{2,4}$/.test(name) && (isExtraPersonName(name) || isLooseTableName(name))) {
              pushNameSpan(name, pos + cell.indexOf(name), 'KR_NAME_TABLE', 93);
            } else if (LATIN_NAME_CELL_RE.test(name)) {
              // 외국인 근로자 명단: 이름 칸의 영문 이름
              pushNameSpan(name, pos + cell.indexOf(name), 'KR_NAME_TABLE', 93);
            }
          } else if (empCols.includes(idx) || birthCols.includes(idx) || acctCols.includes(idx)) {
            const raw = cell.trim();
            let val = '';
            let type = '';
            if (empCols.includes(idx) && /^[A-Za-z0-9][A-Za-z0-9-]{2,19}$/.test(raw) && /\d/.test(raw)) {
              val = raw;
              type = 'KR_EMPLOYEE_NO';
            } else if (birthCols.includes(idx) && BIRTH_CELL_RE.test(raw)) {
              val = raw;
              type = 'KR_BIRTHDATE';
            } else if (acctCols.includes(idx)) {
              // "국민 123456-04-123456"처럼 은행 이름이 같이 적힌 칸은 번호만 가린다
              const am = raw.match(/\d[\d-]{8,20}\d/);
              if (am && am[0].replace(/\D/g, '').length >= 10) {
                val = am[0];
                type = 'KR_BANK_ACCOUNT';
              }
            }
            if (val) {
              const s0 = pos + cell.indexOf(val);
              rawSpans.push({
                type,
                value: val,
                placeholder: `[${getKoreanCategoryLabel(type)}_1]`,
                position: [s0, s0 + val.length],
                severity: 'high',
                priority: 96
              });
            }
          }
          pos += cell.length + 1;
        });
      }
      offset += line.length + 1;
    }
  }

  for (const extraPat of EXTRA_KOREAN_PATTERNS) {
    const flags = extraPat.regex.flags.includes('g') ? extraPat.regex.flags : extraPat.regex.flags + 'g';
    const re = new RegExp(extraPat.regex.source, flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(body.text)) !== null) {
      let targetVal = (m[1] ?? m[0]).trim();
      if (extraPat.type === 'KR_COMPANY_LABEL') {
        // "주식회사 한동산업 (사업자등록번호…"처럼 뒤따르는 여는 괄호·쉼표까지 딸려 오는 것을 뗀다
        targetVal = targetVal.replace(/[\s(（\[,·&\-]+$/u, '').trim();
        const opens = (targetVal.match(/\(/g) ?? []).length;
        const closes = (targetVal.match(/\)/g) ?? []).length;
        if (opens > closes) {
          const cut = targetVal.lastIndexOf('(');
          if (cut >= 2) targetVal = targetVal.slice(0, cut).trim();
        }
      }
      if (!targetVal || targetVal.length < 2) continue;
      if (extraPat.validator && !extraPat.validator(targetVal, m[0])) continue;
      // "소속: 생산부 조립2반"은 회사 이름이 아니라 부서다 — 가리면 글이 안 읽힌다
      if (
        extraPat.type === 'KR_COMPANY_LABEL' &&
        /^소\s*속\s*[:：]/.test(m[0]) &&
        /(?:부|팀|과|실|반|조|본부|지사|지점|센터|파트|국|처|병동|공장|라인)$/.test(targetVal) &&
        !/(?:주식회사|\(주\)|㈜|법인)/.test(targetVal)
      ) {
        continue;
      }
      // "대상자 수는", "근로자 기본급"처럼 라벨 뒤에 쌍점 없이 띄어 쓴 말은 근거가 약해서 더 엄격하게 본다
      if (
        extraPat.type === 'KR_REPRESENTATIVE_LABEL' &&
        !/[:：|]/.test(m[0]) &&
        (/[는을를의에]$/.test(targetVal) || !isStrictPersonName(targetVal))
      ) {
        continue;
      }
      const offsetInMatch = extraPat.type === 'KR_COMPANY_LABEL' ? m[0].indexOf(targetVal, m[0].search(/[:：]/) + 1) : m[0].lastIndexOf(targetVal);
      const startPos = m.index + (offsetInMatch >= 0 ? offsetInMatch : 0);
      const endPos = startPos + targetVal.length;
      rawSpans.push({
        type: extraPat.type,
        value: targetVal,
        placeholder: `[${getKoreanCategoryLabel(extraPat.type)}_1]`,
        position: [startPos, endPos],
        severity: extraPat.severity,
        priority: extraPat.priority ?? 95
      });
    }
  }

  // 외자 이름(v2.3): "근로자 허준은"에서 세 글자를 먼저 보는 규칙이 "허준은"을 이름으로 잡는다.
  // 같은 글에 "허준의", "허준에게"처럼 두 글자 뒤에 다른 조사가 붙은 꼴이 또 있으면 "허준"이 이름이다.
  for (const sp of rawSpans) {
    if (getKoreanCategoryLabel(sp.type) !== '성명') continue;
    const v = sp.value;
    if (!/^[가-힣]{3}$/.test(v) || !/[은이가도와과만]$/.test(v)) continue;
    if (body.text.slice(sp.position[0], sp.position[1]) !== v) continue;
    const stem = v.slice(0, 2);
    if (!isLikelyKoreanPersonName(stem) || EXTRA_NON_NAME_ROOTS.has(stem)) continue;
    const re = new RegExp(
      `(?<![가-힣A-Za-z0-9])${stem}(은|는|이|가|을|를|의|에게|한테|와|과|도|께|만|에|씨|님)?(?=${NAME_BOUNDARY})`,
      'g'
    );
    const continuations = new Set<string>();
    let sm: RegExpExecArray | null;
    while ((sm = re.exec(body.text)) !== null) continuations.add(sm[1] ?? '');
    if (continuations.size >= 2) {
      sp.value = stem;
      sp.position = [sp.position[0], sp.position[0] + stem.length];
    }
  }

  // 이름 바로 뒤 괄호 안 한자 이름(v2.3): "국지호 (鞠志浩)", 표의 "차민혁(車珉赫)"
  {
    const seenHanja = new Set<number>();
    for (const sp of [...rawSpans]) {
      if (getKoreanCategoryLabel(sp.type) !== '성명') continue;
      const rest = body.text.slice(sp.position[1], sp.position[1] + 12);
      const hm = rest.match(/^[ \t]*\(([\u4e00-\u9fff]{2,5})\)/);
      if (!hm) continue;
      const s0 = sp.position[1] + rest.indexOf(hm[1]);
      if (seenHanja.has(s0)) continue;
      seenHanja.add(s0);
      pushNameSpan(hm[1], s0, 'KR_NAME_HANJA', 93);
    }
  }

  // 사용자 로컬 사전(~/.silro-masking/custom-entities.json) 및 기본 공공·대표 기관 매칭
  for (const known of loadKnownEntities()) {
    if (!body.text.includes(known.name)) continue;
    const escaped = known.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![가-힣A-Za-z0-9])${escaped}(?=(?:은|는|이|가|을|를|에|의|와|과|도|만|에서|으로|로|로부터|에게|께)(?=[\\s,.;:!?'")(\\[\\]{}<>「」『』|]|$)|[\\s,.;:!?'")(\\[\\]{}<>「」『』|]|$)`, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(body.text)) !== null) {
      rawSpans.push({
        type: known.type,
        value: known.name,
        placeholder: `[${getKoreanCategoryLabel(known.type)}_1]`,
        position: [m.index, m.index + known.name.length],
        severity: 'high',
        priority: 180
      });
    }
  }

  const parsedCustomRules = parseCustomRules(body.customRules);
  for (const rule of parsedCustomRules) {
    const orig = rule.original;
    if (!orig) continue;
    const escaped = orig.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(body.text)) !== null) {
      const label = rule.label || '지정항목';
      rawSpans.push({
        type: `CUSTOM_${label}`,
        value: orig,
        placeholder: `[${label}_1]`,
        position: [m.index, m.index + orig.length],
        severity: 'high',
        priority: 1000
      });
    }
  }

  // 이미 잡힌 이름 바로 뒤에 "과/와/및/쉼표"로 이어지는 이름도 잡는다 ("증인 이민정과 최영호가")
  // 이름 뒤에 짧은 괄호 설명이 끼어도 잇는다 ("연보라(생산관리), 독고현(품질)")
  const chainSeen = new Set<number>();
  const chainSeenBack = new Set<number>();
  /** 이름 끝 글자로 흔한 글자 (앞쪽으로 잇는 규칙에서 "육성민"처럼 앞 두 글자가 흔한 낱말인 이름을 받을 때 본다) */
  const BROAD_NAME_FINAL = /[민진현영수호훈준희철석규혁빈윤연아라리미숙순옥란림결겸람찬창환헌홍휘걸곤길택필혜웅익춘은주지우유경정성원인서솔나율안온]$/;
  const runNameChain = (strictOnly = false) => {
    const chainRe = new RegExp(
      `^(?:\\([^)\\r\\n]{1,15}\\))?(?:과|와|이랑|랑|하고)?[ \\t]*(?:및|,|·|/)?[ \\t]*${NAME_PICK}(?=${NAME_PARTICLES}?${NAME_BOUNDARY})`
    );
    // 앞쪽으로 잇기(v2.3): "육성민·제갈윤도"에서 뒤 이름이 확인되면 앞 이름도 가린다 (근거가 약하므로 엄격하게 본다)
    const backRe = new RegExp(
      `(?<![가-힣A-Za-z0-9])([가-힣]{3})(?:\\([^)\\r\\n]{1,15}\\))?[ \\t]*(?:·|,|/|및)[ \\t]*$`
    );
    const nameSpans = rawSpans.filter((sp) => getKoreanCategoryLabel(sp.type) === '성명');
    const queue = nameSpans.map((sp) => sp.position[1]);
    const backQueue = nameSpans.map((sp) => sp.position[0]);
    const seen = chainSeen;
    const seenBack = chainSeenBack;
    for (const q of queue) seen.add(q);
    const knownStarts = new Set<number>(backQueue);
    const knownNames = new Set<string>(nameSpans.map((sp) => sp.value));
    let guard = 0;
    while ((queue.length > 0 || backQueue.length > 0) && guard < 4000) {
      guard += 1;
      if (queue.length > 0) {
        const endPos = queue.pop() as number;
        const rest = body.text.slice(endPos, endPos + 40);
        const cm = rest.match(chainRe);
        if (cm) {
          const joiner = cm[0].slice(0, cm[0].length - cm[1].length);
          let name = cm[1];
          // 이미 확인된 네 글자 이름("선우하은")의 앞 세 글자만 떼어 잡지 않게, 네 글자가 아는 이름이면 그대로 쓴다
          const four = body.text.slice(endPos + joiner.length, endPos + joiner.length + 4);
          if (name.length === 3 && knownNames.has(four)) name = four;
          const joinerCore = joiner.replace(/^\([^)]*\)/, '');
          const nameOk = strictOnly
            ? name.length === 3 && isStrictPersonName(name) && !NON_NAME_FINAL.test(name)
            : isExtraPersonName(name);
          if (/(?:과|와|이랑|랑|하고|및|,|·|\/)/.test(joinerCore) && nameOk) {
            const s0 = endPos + joiner.length;
            // 이미 다른 규칙이 그 자리에서 (더 긴) 이름을 잡았으면 건드리지 않는다 ("선우하은"을 "선우하"+"은"으로 자르지 않게)
            if (!seen.has(s0 + name.length) && !knownStarts.has(s0)) {
              seen.add(s0 + name.length);
              seenBack.add(s0);
              pushNameSpan(name, s0, 'KR_NAME_CHAIN', 92);
              queue.push(s0 + name.length);
            }
          }
        }
        continue;
      }
      const startPos = backQueue.pop() as number;
      const before = body.text.slice(Math.max(0, startPos - 30), startPos);
      const bm = before.match(backRe);
      if (!bm) continue;
      const name = bm[1];
      if (/[는을를의에]$/.test(name) || NON_NAME_FINAL.test(name) || !isExtraPersonName(name)) continue;
      if (!isStrictPersonName(name) && !BROAD_NAME_FINAL.test(name)) continue;
      const s0 = startPos - bm[0].length;
      if (seenBack.has(s0) || knownStarts.has(s0)) continue;
      seenBack.add(s0);
      pushNameSpan(name, s0, 'KR_NAME_CHAIN', 92);
      backQueue.push(s0);
    }
  };
  runNameChain();

  // 2-Pass 동일 인물·병원·회사 문서 내 전파 스캔 (문맥에서 한 번 확인된 고유명사가 단독 등장할 때도 누락 없이 마스킹)
  const confirmedPropagatable = new Map<string, { type: string; severity?: string }>();
  for (const span of rawSpans) {
    const cat = getKoreanCategoryLabel(span.type);
    if (cat === '성명' || cat === '병원명' || cat === '회사명') {
      const norm = normalizeValueForCategory(cat, span.value);
      if (norm.length >= 2 && norm.length <= 20) {
        confirmedPropagatable.set(norm, { type: span.type, severity: span.severity });
      }
    }
  }

  // 파일명(documentTitle) 또는 다중 파일 섹션 헤더에 포함된 당사자 성명 추출 (예: "1_홍길동_면담진술기록.pdf", "동의·서약_이몽룡.pdf")
  const titleSources = [body.documentTitle ?? ''];
  const headerMatches = body.text.match(/^##\s+\[자료\s+\d+\]\s+.+$/gm);
  if (headerMatches) titleSources.push(...headerMatches);
  for (const src of titleSources) {
    if (!src) continue;
    const tokenCandidates = src.split(/[\s_\-·.(),[\]]+/);
    for (const cand of tokenCandidates) {
      if (cand.length === 3 && isLikelyKoreanPersonName(cand)) {
        confirmedPropagatable.set(cand, { type: 'KR_NAME', severity: 'high' });
      }
    }
  }

  // 멀티라인 서명 블록 내 단독 줄 한국인 3글자 성명 탐지 (예: 전자서명 문서 하단 "진술인 ... \n 홍길동 \n ... \n (서명)")
  const lines = body.text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const trimmedLine = lines[i].trim();
    if (/^[가-힣]{3}$/.test(trimmedLine) && isLikelyKoreanPersonName(trimmedLine)) {
      const nearbyWindow = lines
        .slice(Math.max(0, i - 3), Math.min(lines.length, i + 4))
        .join(' ');
      if (/(?:\(\s*서명\s*\)|\(\s*인\s*\)|서명\s*일시|진술인|서약인|신청인|확인일|작성자|동의인)/.test(nearbyWindow)) {
        confirmedPropagatable.set(trimmedLine, { type: 'KR_NAME', severity: 'high' });
      }
    }
  }

  if (body.existingMap) {
    for (const [token, orig] of Object.entries(body.existingMap)) {
      const match = token.match(/^\[(성명|병원명|회사명)_(\d+)\]$/);
      if (match) {
        const cat = match[1];
        const norm = normalizeValueForCategory(cat, orig);
        const mappedType = cat === '성명' ? 'KR_NAME' : cat === '병원명' ? 'KR_HOSPITAL_NAME' : 'KR_COMPANY_NAME';
        if (norm.length >= 2 && norm.length <= 20) {
          confirmedPropagatable.set(norm, { type: mappedType, severity: 'high' });
        }
      }
    }
  }

  // 확인된 이름에서 파생되는 꼴도 가린다 (v2.2)
  //  - 성을 뗀 이름: "민지야", "현우형이", "수민 씨는", "재영은"
  //  - 성 + 직함: "함 수간호사는", "추 실장님"
  const givenNameHints: string[] = [];
  {
    const givenDone = new Set<string>();
    const surnameDone = new Set<string>();
    for (const [entityVal, meta] of [...confirmedPropagatable.entries()]) {
      if (getKoreanCategoryLabel(meta.type) !== '성명') continue;
      if (!/^[가-힣]{3,4}$/.test(entityVal)) continue;
      const dbl = DOUBLE_SURNAMES.find((d) => entityVal.startsWith(d));
      const surname = dbl ?? entityVal[0];
      const given = entityVal.slice(surname.length);
      if (given.length === 2 && !givenDone.has(given)) {
        givenDone.add(given);
        const esc = given.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        // 부르는 꼴("민지야", "현우형이", "수민 씨는")과 조사 붙은 꼴("재영은")을 가린다.
        // 이름 두 글자가 흔한 낱말(지원·수정·영상 등)이면 부르는 꼴만 가리고, 나머지는 화면의 이름 후보로 알려 준다.
        const strong = `(?:[ \\t]?(?:씨|님|쌤|샘|선생님?)|아|야|이?[ \\t]?형|[ \\t]?(?:언니|누나|오빠|선배|후배)|이(?:가|는|를|도|랑|한테|에게|냐|니|야|지|네|요))[가-힣]{0,3}`;
        const weak = `(?:은|는|가|을|를|에게|한테|의|도|과|와|랑|이랑)`;
        const commonWord = KOREAN_NON_NAME_ROOTS.has(given) || EXTRA_NON_NAME_ROOTS.has(given);
        const tail = commonWord ? `(?:[ \\t]?(?:씨|님|쌤|샘)|아|야)[가-힣]{0,3}` : `(?:${strong}|${weak})`;
        if (commonWord) givenNameHints.push(given);
        const re = new RegExp(`(?<![가-힣A-Za-z0-9])${esc}(?=${tail}${NAME_BOUNDARY})`, 'g');
        let m: RegExpExecArray | null;
        while ((m = re.exec(body.text)) !== null) {
          pushNameSpan(given, m.index, 'KR_NAME_GIVEN', 44);
        }
      }
      if (!surnameDone.has(surname)) {
        surnameDone.add(surname);
        const re = new RegExp(
          `(?<![가-힣A-Za-z0-9])${surname}(?=[ \\t]${NAME_TITLES}(?:님)?[가-힣]{0,5}${NAME_BOUNDARY})`,
          'g'
        );
        let m: RegExpExecArray | null;
        while ((m = re.exec(body.text)) !== null) {
          pushNameSpan(surname, m.index, 'KR_NAME_SURNAME', 43);
        }
      }
    }
  }

  // 주소 뒷부분 잇기: "…상무대로 904" 뒤의 "번길 12-3 (쌍촌동) 무등아파트 101동 1502호"
  for (const sp of rawSpans) {
    if (getKoreanCategoryLabel(sp.type) !== '주소') continue;
    const newEnd = extendAddressEnd(body.text, sp.position[1]);
    if (newEnd > sp.position[1]) {
      sp.position = [sp.position[0], newEnd];
      sp.value = body.text.slice(sp.position[0], newEnd);
    }
  }

  const propagateEntity = (entityVal: string, meta: { type: string; severity?: string }) => {
    const escaped = entityVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // 세 글자 넘는 이름은 뒤에 무엇이 붙든 가린다 ("도민지씨한테도", "홍길순님께서는") — 한 번 확인된 이름이 다른 자리에서 새지 않게
    const sweepAll = getKoreanCategoryLabel(meta.type) === '성명' && /^[가-힣]{3,4}$/.test(entityVal);
    const re = sweepAll
      ? new RegExp(`(?<![가-힣A-Za-z0-9])${escaped}`, 'g')
      : new RegExp(
      `(?<![가-힣A-Za-z0-9])${escaped}(?=(?:은|는|이|가|을|를|에|의|와|과|도|만|께|에게(?:서)?|로(?:부터)?|으로(?:부터)?|에서|께서|이나|나|씨|님)(?=[\\s,.;:!?'")(\\[\\]{}<>「」『』|_·\\-/]|$)|[\\s,.;:!?'")(\\[\\]{}<>「」『』|_·\\-/]|$)`,
      'g'
    );
    let m: RegExpExecArray | null;
    while ((m = re.exec(body.text)) !== null) {
      rawSpans.push({
        type: meta.type,
        value: entityVal,
        placeholder: `[${getKoreanCategoryLabel(meta.type)}_1]`,
        position: [m.index, m.index + entityVal.length],
        severity: meta.severity ?? 'high',
        priority: 45
      });
    }
  };
  for (const [entityVal, meta] of confirmedPropagatable.entries()) {
    propagateEntity(entityVal, meta);
  }

  // 다른 자리에서 확인되어 퍼진 이름 옆에 "·"나 쉼표로 붙은 이름도 잇는다 ("노조 측 옥세라·피재욱") (v2.3)
  for (let round = 0; round < 2; round += 1) {
    const beforeCount = rawSpans.length;
    runNameChain(true);
    if (rawSpans.length === beforeCount) break;
    for (const sp of rawSpans.slice(beforeCount)) {
      const norm = normalizeValueForCategory('성명', sp.value);
      if (confirmedPropagatable.has(norm)) continue;
      const meta = { type: sp.type, severity: sp.severity };
      confirmedPropagatable.set(norm, meta);
      propagateEntity(norm, meta);
    }
  }

  rawSpans.sort((a, b) => {
    if (a.position[0] !== b.position[0]) {
      return a.position[0] - b.position[0];
    }
    if (b.priority !== a.priority) {
      return b.priority - a.priority;
    }
    return (b.position[1] - b.position[0]) - (a.position[1] - a.position[0]);
  });

  const mergedSpans: SpanItem[] = [];
  for (const span of rawSpans) {
    if (span.position[0] < 0 || span.position[1] <= span.position[0]) continue;
    if (mergedSpans.length === 0) {
      mergedSpans.push(span);
      continue;
    }
    const prev = mergedSpans[mergedSpans.length - 1];
    if (span.position[0] < prev.position[1]) {
      if (span.priority > prev.priority) {
        mergedSpans[mergedSpans.length - 1] = span;
      }
      continue;
    }
    mergedSpans.push(span);
  }

  let finalRedacted = '';
  let cursor = 0;
  const finalDetections: RedactResponseBody['detections'] = [];
  const byType: Record<string, number> = {};

  for (const span of mergedSpans) {
    const [startPos, endPos] = span.position;
    const actualSlice = body.text.slice(startPos, endPos);
    const valueToMask = actualSlice || span.value;

    let token = span.placeholder;
    if (mode === 'placeholder' && sequentialTokens) {
      const category = getKoreanCategoryLabel(span.type);
      token = nextCategoryToken(category, valueToMask);
    } else {
      const existing = valueToToken.get(valueToMask);
      if (existing) {
        token = existing;
      } else {
        if (tokenToValue.has(token) && tokenToValue.get(token) !== valueToMask) {
          const category = getKoreanCategoryLabel(span.type);
          token = nextCategoryToken(category, valueToMask);
        } else {
          valueToToken.set(valueToMask, token);
          tokenToValue.set(token, valueToMask);
        }
      }
    }

    finalRedacted += body.text.slice(cursor, startPos) + token;
    cursor = endPos;

    byType[span.type] = (byType[span.type] ?? 0) + 1;
    finalDetections.push({
      type: span.type,
      value: valueToMask,
      placeholder: token,
      position: [startPos, endPos],
      severity: span.severity
    });
  }
  finalRedacted += body.text.slice(cursor);

  if (body.documentTitle) {
    for (const [entityVal, meta] of confirmedPropagatable.entries()) {
      if (body.documentTitle.includes(entityVal) && !valueToToken.has(entityVal)) {
        const category = getKoreanCategoryLabel(meta.type);
        nextCategoryToken(category, entityVal);
      }
    }
  }

  const finalMap: Record<string, string> = {};
  for (const [token, orig] of tokenToValue.entries()) {
    finalMap[token] = orig;
  }

  // 가리지는 않았지만 이름일 수 있는 세 글자 낱말을 모아 화면에 알려 준다 (자동으로 가리지는 않는다)
  const nameCandidates: string[] = [];
  {
    const maskedValues = new Set(Object.values(finalMap).map((v) => v.replace(/\s+/g, '')));
    const counts = new Map<string, number>();
    const candRe = new RegExp(
      `(?<![가-힣A-Za-z0-9\\]_])([가-힣]{3})(?=(?:은|는|이|가|을|를|에게|한테|와|과|의|도|씨|님)${NAME_BOUNDARY})`,
      'g'
    );
    let cm: RegExpExecArray | null;
    while ((cm = candRe.exec(finalRedacted)) !== null) {
      const w = cm[1];
      if (maskedValues.has(w)) continue;
      if (/[직금급회부과팀실법권률율액료제건적장일]$/.test(w)) continue;
      if (/^(?:전라남|전라북|경상남|경상북|충청남|충청북|제주특|강원특|전북특|세종특)$/.test(w)) continue;
      if (!isExtraPersonName(w)) continue;
      counts.set(w, (counts.get(w) ?? 0) + 1);
    }
    // 확인된 이름에서 성을 뗀 두 글자가 흔한 낱말이라 스스로 가리지 않은 경우, 조사만 달고 남아 있으면 맨 앞에 알려 준다
    for (const given of givenNameHints) {
      if (maskedValues.has(given)) continue;
      const esc = given.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?<![가-힣A-Za-z0-9\\]_])${esc}(?=(?:은|는|가|을|를|에게|한테|의|도|과|와|랑|이랑)${NAME_BOUNDARY})`).test(finalRedacted)) {
        nameCandidates.push(given);
      }
    }
    nameCandidates.push(
      ...[...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([w]) => w)
    );
  }

  const markdownOutput = buildAiReadyMarkdown({
    redactedText: finalRedacted,
    redactionMap: finalMap,
    documentTitle: body.documentTitle,
    includeAiHeader: body.includeAiHeader,
    embedRestoreKey: body.embedRestoreKey,
    passphrase: body.passphrase
  });

  return {
    redacted: finalRedacted,
    markdownOutput,
    detections: finalDetections,
    redactionMap: finalMap,
    nameCandidates,
    stats: {
      piiCount: finalDetections.length,
      processingTimeMs: Date.now() - start,
      byType
    }
  };
}

function inferCategoryFromFormat(format: string, filename?: string): 'document' | 'image' | 'video' | 'audio' | 'spreadsheet' {
  const ext = (filename ? path.extname(filename) : `.${format}`).toLowerCase();
  if (['.png', '.jpg', '.jpeg', '.webp', '.heic', '.heif', '.tiff', '.tif', '.bmp', '.gif'].includes(ext) || format === 'image') {
    return 'image';
  }
  if (['.mp4', '.mov', '.avi', '.mkv', '.webm', '.m4v'].includes(ext) || format === 'video') {
    return 'video';
  }
  if (['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'].includes(ext) || format === 'audio') {
    return 'audio';
  }
  if (['.xlsx', '.xls', '.csv', '.tsv'].includes(ext) || ['xlsx', 'xls', 'csv'].includes(format)) {
    return 'spreadsheet';
  }
  return 'document';
}

/**
 * 모든 형식의 파일(문서·사진·영상·음성)에서 마크다운 추출.
 */
export async function extractText(
  buffer: Buffer,
  filename?: string,
  _mimeType?: string
): Promise<{
  text: string;
  markdown: string;
  format: string;
  category: 'document' | 'image' | 'video' | 'audio' | 'spreadsheet';
  metadata: Record<string, unknown>;
  warnings?: string[];
}> {
  if (filename) {
    const universal: ExtractedMarkdownResult = await extractFileToMarkdown(buffer, filename);
    const warnings = Array.isArray(universal.metadata?.warnings)
      ? (universal.metadata.warnings as string[])
      : undefined;
    return {
      text: universal.markdown,
      markdown: universal.markdown,
      format: universal.format,
      category: inferCategoryFromFormat(universal.format, filename),
      metadata: universal.metadata,
      warnings
    };
  }

  const processor = createDocumentProcessor();
  const format = processor.detectFormat(buffer);
  if (!format) {
    const universal = await extractFileToMarkdown(buffer, 'document.txt');
    return {
      text: universal.markdown,
      markdown: universal.markdown,
      format: universal.format,
      category: inferCategoryFromFormat(universal.format),
      metadata: universal.metadata
    };
  }
  const text = await processor.extractText(buffer, { format });
  const metadata = await processor.getMetadata(buffer, { format });
  return {
    text,
    markdown: text,
    format,
    category: inferCategoryFromFormat(format),
    metadata: metadata as unknown as Record<string, unknown>
  };
}

/**
 * 토큰맵 기반 스마트 원본 복원 (조사 자동 보정 + 변형 토큰 매칭 + 내장 복구키 자동 인식).
 */
export function restoreFromMap(
  redacted: string,
  redactionMap?: Record<string, string> | null,
  options?: {
    fixParticles?: boolean;
    fuzzyTokens?: boolean;
    passphrase?: string;
    stripEmbeddedMap?: boolean;
  }
): RestoreTextResult {
  return restoreTextSmart(redacted, redactionMap ?? {}, {
    fixParticles: options?.fixParticles,
    fuzzyMatch: options?.fuzzyTokens,
    passphrase: options?.passphrase
  });
}
