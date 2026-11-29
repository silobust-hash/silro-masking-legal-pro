/**
 * Korean personal PII patterns.
 *
 * 우선순위(priority) 설계:
 *  - 체크섬 가능한 강식별자(주민/외국인/운전면허/여권): 240+ (이메일·SSN보다 위)
 *  - 한국 휴대폰/일반전화: 130
 *  - 한국 이름(문맥·직책·라벨·서명란 기반): 120~142
 */

import type { PIIPattern } from '../../types';
import {
  validateKoreanRRN,
  validateKoreanForeignerRRN,
  validateKoreanMobile,
  validateKoreanLandline,
  validateKoreanDriverLicense,
  validateKoreanPassport
} from '../../validators/korean';
import {
  KOREAN_SURNAMES_PATTERN,
  SPACED_TITLE_PREFIX_PATTERN,
  isLikelyKoreanPersonName
} from './obsidian-domain-lexicon';

const NAME_BODY_PATTERN = `(?:${KOREAN_SURNAMES_PATTERN})(?:[ \\t]{1,8}[가-힣○◯O*][ \\t]{1,8}[가-힣○◯O*]|[가-힣○◯O*]{1,2})`;
const POST_PARTICLES = `(?:은|는|이|가|을|를|와|과|도|만|에|의|에게(?:서)?|께(?:서)?|한테(?:서)?|로(?:부터)?|으로(?:부터)?|이나|나|이라도|라도|이며|며|이고|고|이라|라|라고|라는|이라는|부터|까지|마저|조차|보다|처럼|씨|님|귀하|군|양)`;
const BOUNDARY_AFTER = `(?:[\\s,.;:!?'")(\\[\\]{}<>「」『』|_·\\-/]|$)`;

export const koreanPersonalPatterns: PIIPattern[] = [
  {
    type: 'KR_RRN',
    // 주민등록번호: 6자리-7자리, 하이픈/공백/OCR형 앞뒤 공백("900101 - 1234568") 허용
    regex: /\b\d{6}(?:\s*[-–~]\s*|\s+)?[1-8]\d{6}\b/g,
    priority: 250,
    validator: (value, context) => validateKoreanRRN(value, context),
    placeholder: '[주민번호_{n}]',
    description: '주민등록번호 (Korean Resident Registration Number)',
    severity: 'critical'
  },
  {
    type: 'KR_FOREIGNER_RRN',
    // 외국인등록번호: 성별코드 5~8
    regex: /\b\d{6}(?:\s*[-–~]\s*|\s+)?[5-8]\d{6}\b/g,
    priority: 245,
    validator: (value, context) => validateKoreanForeignerRRN(value, context),
    placeholder: '[외국인등록번호_{n}]',
    description: '외국인등록번호 (Foreigner Registration Number)',
    severity: 'critical'
  },
  {
    type: 'KR_DRIVER_LICENSE',
    // 12자리, 흔히 11-22-345678-90 또는 1122-345678-90
    regex: /\b\d{2}[-\s]?\d{2}[-\s]?\d{6}[-\s]?\d{2}\b/g,
    priority: 220,
    validator: (value, context) => validateKoreanDriverLicense(value, context),
    placeholder: '[운전면허_{n}]',
    description: '한국 운전면허번호',
    severity: 'high'
  },
  {
    type: 'KR_PASSPORT',
    // M12345678 / PS1234567 등
    regex: /\b[MSORDGmsordg]\d{8}\b|\b[A-Za-z]{2}\d{7}\b/g,
    priority: 215,
    validator: (value, context) => validateKoreanPassport(value, context),
    placeholder: '[여권번호_{n}]',
    description: '한국 여권번호',
    severity: 'high'
  },
  {
    type: 'KR_MOBILE',
    // 010-1234-5678, 01012345678, +82-10-1234-5678, +82 10-1234-5678
    // 앞에 숫자·영문이 붙어 있으면(주소창 값, 긴 일련번호의 일부) 전화번호가 아니다
    regex: /(?<![\dA-Za-z])(?:\+82[-\s.]?0?|0)1(?:0|1|6|7|8|9)[-.\s]?\d{3,4}[-.\s]?\d{4}\b/g,
    priority: 135,
    validator: (value, context) => validateKoreanMobile(value, context),
    placeholder: '[휴대폰_{n}]',
    description: '한국 휴대폰 번호',
    severity: 'high'
  },
  {
    type: 'KR_LANDLINE',
    // 02-XXX-XXXX, 031-XXX-XXXX, 070-XXXX-XXXX, 0507-XXXX-XXXX (안심번호 포함)
    regex: /(?<![\dA-Za-z])(?:\+82[-\s.]?0?|0)(?:2|3[1-3]|4[1-4]|5[1-5]|6[1-4]|70|50\d?)[-.\s]?\d{3,4}[-.\s]?\d{4}\b/g,
    priority: 132,
    validator: (value, context) => validateKoreanLandline(value, context),
    placeholder: '[전화번호_{n}]',
    description: '한국 일반전화/인터넷전화/050안심번호',
    severity: 'medium'
  },
  {
    type: 'KR_NAME',
    // 한국 성씨 + 1~2자 이름(공백 띄어쓰기 포함) + 후행 직책(님/씨 결합 포함)·호칭·서명란·인적사항 괄호·계약 당사자 표시('(이하 "갑")', '개인 및')
    regex: new RegExp(
      `(?<![가-힣A-Za-z0-9])(${NAME_BODY_PATTERN})(?=[ \\t]*(?:(?:님|씨|귀하|선생(?:님)?|군|양)|개인(?=[ \\t]+및|[ \\t,.)])|(?:대표(?:[ \\t]*공인노무사|[ \\t]*노무사|[ \\t]*변호사|[ \\t]*이사|[ \\t]*원장|[ \\t]*자)?|병원장|의료원장|부원장|진료원장|행정원장|원장|사장|부사장|회장|부회장|이사장|이사|상무|전무|본부장|센터장|실장|현장소장|소장|관장|국장|부장|차장|과장|팀장|파트장|계장|반장|주임|대리|사원|위원장|부위원장|징계위원|인사위원|심의위원|위원|간사|서기|작업치료사|물리치료사|언어치료사|감각통합치료사|놀이치료사|미술치료사|심리치료사|재활치료사|치료사|수간호사|책임간호사|간호부장|간호과장|간호조무사|간호사|원무과장|행정부장|전문의|주치의|담당의|의사|한의사|치과의사|약사|사회복지사|요양보호사|보육교사|교사|공인노무사|노무사|변호사|법무사|세무사|회계사|근로감독관|감독관|조사관|교수|박사|기자|비서)(?:[ \\t]*(?:님|씨|귀하))?|[ \\t_\\-·.…⎯─━]*\\([ \\t]*(?:인|서명|직인|날인|사인|Sign|서명[ \\t]*또는[ \\t]*인|인[ \\t]*또는[ \\t]*서명)[ \\t]*\\)|\\([ \\t]*(?:주민|생년|연락처|전화|휴대폰|나이|만[ \\t]*\\d{1,2}[ \\t]*세|남|여|근로자|신청인|피신청인|진정인|피진정인|피해자|가해자|행위자|대상자|징계대상자|재심신청인|이하|\\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\\d|3[01])|01[016789]))(?=${POST_PARTICLES}?${BOUNDARY_AFTER}))`,
      'g'
    ),
    priority: 136,
    validator: (value) => isLikelyKoreanPersonName(value),
    placeholder: '[성명_{n}]',
    description: '한국인 이름 (직책·호칭·서명 접미사 기반)',
    severity: 'high'
  },
  {
    type: 'KR_NAME_PREFIXED',
    // 선행 직책·직종·당사자 호칭(+선택적 괄호/콜론) + 한국인 이름 ("병원장 홍 길 동", "위원장: 홍길동", "신청인(징계대상자) : 성춘향", "성명 이몽룡")
    // + 직책/명단 라벨 뒤 쉼표·가운뎃점·슬래시로 나열된 다수 인명 ("참석위원: 홍길동, 성춘향, 이몽룡, 변학도, 월매")
    regex: new RegExp(
      `(?<=(?<![가-힣A-Za-z0-9])(?:${SPACED_TITLE_PREFIX_PATTERN})(?:[ \\t]*\\([^)\\r\\n]{1,25}\\))?(?:[ \\t]*[:：\\-·|][ \\t]*|[ \\t]+)(?:${NAME_BODY_PATTERN}[ \\t]*(?:[,·/]|및)[ \\t]*){0,12})(${NAME_BODY_PATTERN})(?=${POST_PARTICLES}?${BOUNDARY_AFTER})`,
      'g'
    ),
    priority: 138,
    validator: (value) => isLikelyKoreanPersonName(value),
    placeholder: '[성명_{n}]',
    description: '직책·호칭 선행 한국 이름 (공백·콜론·다수 인명 나열 포함)',
    severity: 'high'
  },
  {
    type: 'KR_NAME_BARE',
    // 서명·날인란("(인)", "(서명)", "(직인)", 밑줄 서명란 "홍길동 ________ (서명)", 줄바꿈 서명란) 앞 성명
    // 일반 문장 내 무차별 2~3자 단어 매칭은 폐기하여 일반 어휘 오탐 0건 보장
    regex: new RegExp(
      `(?<![가-힣A-Za-z0-9])(${NAME_BODY_PATTERN})(?=[ \\t_\\-·.…⎯─━]*\\([ \\t]*(?:인|서명|직인|날인|사인|Sign|서명[ \\t]*또는[ \\t]*인|인[ \\t]*또는[ \\t]*서명)[ \\t]*\\)|[ \\t]*\\r?\\n[ \\t]*(?:[가-힣A-Za-z0-9 \\t]{0,35}\\r?\\n[ \\t]*)?\\([ \\t]*(?:인|서명|직인|날인|사인|Sign)[ \\t]*\\))`,
      'g'
    ),
    priority: 139,
    validator: (value) => isLikelyKoreanPersonName(value),
    placeholder: '[성명_{n}]',
    description: '서명·날인란 한국인 이름',
    severity: 'high'
  },
  {
    type: 'KR_REPRESENTATIVE_LABEL',
    // 양식·표 라벨 뒤 성명 + 마크다운 표 연번 행("| 1 | 홍길동 |") 성명 열
    regex: new RegExp(
      `(?<=(?:성[ \\t]*명(?:[ \\t]*\\([^)\\r\\n]{1,20}\\))?|수[ \\t]*신(?:[ \\t]*\\([^)\\r\\n]{1,20}\\))?|징[ \\t]*계[ \\t]*대[ \\t]*상[ \\t]*자|대[ \\t]*상[ \\t]*자|대[ \\t]*표[ \\t]*자(?:[ \\t]*성명)?|근[ \\t]*로[ \\t]*자(?:[ \\t]*성명)?|피[ \\t]*해[ \\t]*자(?:[ \\t]*성명)?|행[ \\t]*위[ \\t]*자(?:[ \\t]*성명)?|가[ \\t]*해[ \\t]*자(?:[ \\t]*성명)?|신[ \\t]*청[ \\t]*인(?:[ \\t]*\\([^)\\r\\n]{1,20}\\))?|피[ \\t]*신[ \\t]*청[ \\t]*인(?:[ \\t]*\\([^)\\r\\n]{1,20}\\))?|진[ \\t]*정[ \\t]*인(?:[ \\t]*성명)?|피[ \\t]*진[ \\t]*정[ \\t]*인(?:[ \\t]*성명)?|진[ \\t]*술[ \\t]*인|서[ \\t]*약[ \\t]*인|인터뷰이|인터뷰어|예[ \\t]*금[ \\t]*주(?:[ \\t]*성명)?|작[ \\t]*성[ \\t]*자|보[ \\t]*고[ \\t]*자|확[ \\t]*인[ \\t]*자)(?:[ \\t]*[:：][ \\t]*|[ \\t]*\\|[ \\t]*|[ \\t]+)|\\|[ \\t]*\\d{1,3}[ \\t]*\\|[ \\t]*)(${NAME_BODY_PATTERN})(?=${BOUNDARY_AFTER})`,
      'g'
    ),
    priority: 140,
    validator: (value) => isLikelyKoreanPersonName(value),
    placeholder: '[성명_{n}]',
    description: '양식·표 라벨 및 명단 표 성명',
    severity: 'high'
  },
  {
    type: 'KR_RRN_CONTEXT',
    // 주민번호 컨텍스트 또는 마스킹 포함 주민등록번호 (예: 850101-1234567, 850101 - 1234567, 850101-1******)
    // 뒷자리를 별표로 가린 꼴은 \\b 가 별표 뒤에서 서지 않아 잡히지 않았다 → 앞뒤 경계를 직접 본다
    regex: /(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:\s*[-–~]\s*|\s+)[1-8](?:[0-9]{6}(?!\d)|[0-9]{0,6}[*•●○xX#＊]{1,7}(?![0-9*•●○xX#＊]))/g,
    priority: 242,
    validator: (value, _context) => {
      const digitsOnly = value.replace(/[^0-9]/g, '');
      if (/^(\d)\1+$/.test(digitsOnly)) return false;
      return true;
    },
    placeholder: '[주민번호_{n}]',
    description: '주민등록번호 (OCR·부분마스킹·생년월일 기반)',
    severity: 'critical'
  },
  {
    type: 'KR_PASSWORD',
    // 비밀번호·암호·PIN·패스워드·보안코드 등 모든 비밀번호 기록
    regex: /(?:비밀번호|비번|패스워드|암호|초기\s*비밀번호|임시\s*비밀번호|포털\s*비밀번호|이메일\s*비밀번호|공인인증서\s*암호|공동인증서\s*암호|인증서\s*비밀번호|도어락\s*(?:비밀)?번호|출입\s*비밀번호|금고\s*비밀번호|PC\s*비밀번호|사내망\s*비밀번호|그룹웨어\s*비밀번호|계좌\s*비밀번호|카드\s*비밀번호|PIN\s*번호|OTP\s*번호|보안카드\s*번호|password|passwd|pwd|passcode)\s*(?:는|은|:|：|=|\-|→)\s*([^\s,.;()\[\]"'<>]{4,40})/gi,
    priority: 248,
    validator: (value) => {
      if (!value || value.length < 4) return false;
      if (/^(?:없음|미정|동일|생략|모름|확인필요|변경필요)$/i.test(value)) return false;
      return true;
    },
    placeholder: '[비밀번호_{n}]',
    description: '비밀번호·암호·PIN번호',
    severity: 'critical'
  },
  {
    type: 'KR_ACCOUNT_ID',
    // 계정 아이디·로그인 ID·포털 ID
    regex: /(?:아이디|로그인\s*ID|계정\s*ID|접속\s*ID|포털\s*ID|그룹웨어\s*ID|홈택스\s*ID|고용산재\s*ID|4대보험\s*ID|EDI\s*ID)\s*(?:는|은|:|：|=|\-|→)\s*([A-Za-z0-9_.@-]{3,35})/gi,
    priority: 210,
    placeholder: '[계정ID_{n}]',
    description: '계정 아이디·로그인 식별자',
    severity: 'high'
  }
];
