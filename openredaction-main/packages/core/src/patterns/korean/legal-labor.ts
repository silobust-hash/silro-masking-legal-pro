/**
 * Korean labor & legal practice-specific PII patterns.
 * 노무사·변호사 실무에서 자주 등장하는 식별자.
 */

import type { PIIPattern } from '../../types';
import {
  validateKoreanLawyerRegNo,
  validateKoreanLaborConsultantRegNo
} from '../../validators/korean';
import {
  isLikelyHospitalOrCareName,
  isLikelyIndustryCompanyName
} from './obsidian-domain-lexicon';

/*
 * 공문 문서번호(생산·접수등록번호) 구성 요소.
 * 기안문 서식(행정업무의 운영 및 혁신에 관한 규정 시행규칙 별지 제1호서식)의
 * "시행 처리과명-연도별 일련번호(시행일)  접수 처리과명-연도별 일련번호(접수일)" 표기를 기준으로,
 * 공공기관·사내 문서에서 쓰는 "○○ 제2024-0123호", "인사팀-2024-0123" 형태까지 포함한다.
 * HWP·OCR 추출본에 섞여 들어오는 전각·유니코드 하이픈도 같은 붙임표로 본다.
 */
const DOC_DASH = '[-‐‑–—－]';
// 번호 뒤에 숫자·영문이 더 붙거나 날짜(2024-05-03, 2024.5.3)가 이어지면 문서번호의 일부로 보지 않는다.
const DOC_TAIL = `(?![0-9A-Za-z%]|${DOC_DASH}\\d|\\.\\d)`;
// 처리과명-일련번호: 근로개선지도1과-12345, 보상부-2024-0123, HD-2024-0123
const DOC_DEPT_SERIAL = `[가-힣A-Za-z][가-힣A-Za-z0-9·]{1,24}[ \\t]?${DOC_DASH}[ \\t]?(?:(?:19|20)\\d{2}${DOC_DASH})?\\d{1,7}`;
// 사내·기관 문서번호: 제2024-0123호, 한동노무 제24-15호 ('접수번호 제...'의 '번호'를 기관명으로 오인하지 않도록 방어)
const DOC_JE_HO = `(?:(?!(?:번호|일자|일시))[가-힣A-Za-z]{2,10}[ \\t]?)?제[ \\t]?(?:(?:19|20)\\d{2}|\\d{2})[ \\t]?${DOC_DASH}[ \\t]?\\d{1,6}[ \\t]?호`;
// 라벨이 명시된 경우에만 허용하는 단순 번호: 2024-0123, 123456
const DOC_YEAR_SERIAL = `(?:19|20)\\d{2}[ \\t]?${DOC_DASH}[ \\t]?\\d{1,7}`;
const DOC_DIGITS = `\\d{3,12}(?![ \\t]*(?:\\.[ \\t]*\\d|년|월|일))`;
// 문서번호 전용 라벨 — 뒤에 어떤 형태의 번호가 와도 문서번호로 본다.
const DOC_LABEL = `(?<![가-힣A-Za-z0-9])(?:문[ \\t]*서[ \\t]*번[ \\t]*호|공[ \\t]*문[ \\t]*번[ \\t]*호|(?:문[ \\t]*서|생[ \\t]*산|접[ \\t]*수)[ \\t]*등[ \\t]*록[ \\t]*번[ \\t]*호|시[ \\t]*행[ \\t]*(?:문[ \\t]*서[ \\t]*)?번[ \\t]*호|발[ \\t]*송[ \\t]*번[ \\t]*호|(?:Doc(?:ument)?|문서)[ \\t]*No\\.?)[ \\t]*(?:[:：#]|\\|)?[ \\t]*`;
// 기안문 하단 "시행/접수"와 본문 "관련:" 라벨 — 일반 문장에도 나오는 말이라 처리과명-번호·제○호 형태만 받는다.
const DOC_LINE_LABEL = `(?<![가-힣A-Za-z0-9])(?:시[ \\t]*행|접[ \\t]*수|관[ \\t]*련(?:[ \\t]*문[ \\t]*서)?)(?![ \\t]*번[ \\t]*호)[ \\t]*(?:[:：]|\\|)?[ \\t]*`;
// 시행·접수·관련 라벨이나 본문 단독 표기에서는 공문 처리과에 실제로 쓰이는 조직 단위 접미사로 끝나는 처리과명만 인정
// (예: 근로개선지도1과, 보상부, 인사팀, 기획조정실, 광주지사, 대변인) — "관련 서류-2부" 같은 일반 문장 오탐 방지
const DOC_UNIT_SERIAL = `[가-힣][가-힣0-9·]{1,22}(?:담당관|대변인|과|팀|부|실|센터|지사|지청|본부|소|단|위원회|지부|지회|청)${DOC_DASH}(?:(?:19|20)\\d{2}${DOC_DASH})?\\d{1,7}(?!명|개)`;
// 고시·훈령·공고 번호는 공개 법규 번호라 마스킹하지 않는다 (예: 고용노동부고시 제2023-44호).
const PUBLIC_RULE_NO_PREFIX = /(?:고시|훈령|예규|공고|지침|규정|규칙|조례|지시|법률|령|告示|告)[ \t]*$/;

function isLikelyBareOfficialDocNo(value: string, context?: string): boolean {
  if (/^제[ \t]?(?:19|20)\d{2}/.test(value)) {
    const before = context ? context.slice(0, Math.max(0, context.indexOf(value))) : '';
    return !PUBLIC_RULE_NO_PREFIX.test(before);
  }
  const unit = value.split(new RegExp(DOC_DASH))[0];
  // "제1과-2", "제3부-1" 같은 목차·조항 번호 거부
  if (/^제\d/.test(unit)) return false;
  return true;
}

export const koreanLegalLaborPatterns: PIIPattern[] = [
  {
    type: 'KR_COURT_CASE_NO',
    // 법원 사건번호: 2024가합12345 / 2024가단123 / 2024나1234 / 2024다1234 / 2024구합12345 / 2024도1234 / 2024고합1234 등
    // non-capturing group 사용 — detector가 capture[1]을 우선하므로 전체 매칭 보존 필요
    regex: /\b(?:19|20)\d{2}\s?(?:가합|가단|가소|차|머|나|다|두|드|므|므단|므합|구합|구단|누|드합|식|고단|고합|고약|노|도|초기|호|회|회파|하|하합|하단|푸|허|아|즈|즈단|즈합|카기|카합|카단|타기|타경|타채|타구)\s?\d{1,8}\b/g,
    priority: 180,
    placeholder: '[법원사건번호_{n}]',
    description: '법원 사건번호',
    severity: 'medium'
  },
  {
    type: 'KR_LABOR_COMMISSION_CASE_NO',
    // 노동위 사건번호: 2024부해123, 2024부노45, 중앙2024부해1234 등
    regex: /(?<![0-9A-Za-z가-힣])(?:(?:중앙|서울|경기|부산|대구|인천|광주|대전|울산|충북|충남|전북|전남|경북|경남|제주|강원|세종)\s?)?(?:19|20)\d{2}\s?(?:부해|부노|부징|단협|복지|기단|차별|기타|공정|교섭|단위|조정|중재|휴업|손해|의결|이행)\s?\d{1,5}(?!\d)/g,
    priority: 185,
    placeholder: '[노동위사건번호_{n}]',
    description: '노동위원회 사건번호',
    severity: 'medium'
  },
  {
    type: 'KR_PROSECUTION_CASE_NO',
    // 검찰 사건번호: 2024형제12345, 2024형제123456
    regex: /\b(?:19|20)\d{2}\s?형제\s?\d{1,7}\b/g,
    priority: 175,
    placeholder: '[검찰사건번호_{n}]',
    description: '검찰 사건번호',
    severity: 'medium'
  },
  {
    type: 'KR_POLICE_CASE_NO',
    // 경찰 사건번호: 2024-1234567 형태 + 경찰 컨텍스트
    regex: /\b(?:19|20)\d{2}[-\s]\d{4,8}\b/g,
    priority: 105,
    validator: (_value, context) => {
      if (!context) return false;
      return /(경찰서|지구대|파출소|수사과|형사과|경찰청)/i.test(context);
    },
    placeholder: '[경찰사건번호_{n}]',
    description: '경찰 사건번호',
    severity: 'medium'
  },
  {
    type: 'KR_LAWYER_REG_NO',
    regex: /(?<=변호사[ \t]*(?:등록(?:번호)?|제)[ \t]*[:：#\-]?[ \t]*)(\d{4,6})\b/g,
    priority: 80,
    validator: (value, context) => validateKoreanLawyerRegNo(value, context),
    placeholder: '[변호사등록번호_{n}]',
    description: '변호사 등록번호',
    severity: 'medium'
  },
  {
    type: 'KR_LABOR_CONSULTANT_REG_NO',
    regex: /(?<=(?:공인노무사|노무사)[ \t]*(?:등록(?:번호)?|제)[ \t]*[:：#\-]?[ \t]*)(\d{4,6})\b/g,
    priority: 81,
    validator: (value, context) => validateKoreanLaborConsultantRegNo(value, context),
    placeholder: '[노무사등록번호_{n}]',
    description: '공인노무사 등록번호',
    severity: 'medium'
  },
  {
    type: 'KR_LAW_FIRM_NAME',
    // 법무법인 / 노무법인 / 세무법인 / 회계법인 + 명칭 (접두형 '법무법인 한동' 및 접미형 '한동노무법인' 모두 지원)
    regex: /(?<![가-힣A-Za-z0-9])(?:법무법인|노무법인|세무법인|회계법인|법률사무소|노무사사무소|법무사사무소)(?:\(\s*유(?:한)?\s*\))?\s+[가-힣A-Za-z]{2,12}?(?=(?:은|는|이|가|을|를|에|의|와|과|도|만|에서|으로|로|로부터|에게|께)(?=[\s,.;:!?'")(\[\]{}<>「」『』·/]|$)|[\s,.;:!?'")(\[\]{}<>「」『』·/]|$)|(?<![가-힣A-Za-z0-9])(?![가-힣]{0,4}(?:신청인|피신청인|진정인|피진정인|원고|피고|대리인|소속|담당|우리|해당|위|상기|변호사|노무사|세무사|법무사)\s*(?:법무법인|노무법인|세무법인|회계법인|법률사무소|노무사사무소|법무사사무소))[가-힣A-Za-z]{2,10}\s?(?:법무법인|노무법인|세무법인|회계법인|법률사무소|노무사사무소|법무사사무소)(?=(?:은|는|이|가|을|를|에|의|와|과|도|만|에서|으로|로|로부터|에게|께)(?=[\s,.;:!?'")(\[\]{}<>「」『』]|$)|[\s,.;:!?'")(\[\]{}<>「」『』]|$)/g,
    priority: 125,
    validator: (value) => {
      const core = value
        .replace(/(?:법무법인|노무법인|세무법인|회계법인|법률사무소|노무사사무소|법무사사무소|\(\s*유(?:한)?\s*\))/g, '')
        .trim();
      if (core.length < 2) return false;
      if (/^(?:신청인|피신청인|진정인|피진정인|원고|피고|대리인|소속|담당|우리|해당|위|상기)$/.test(core)) return false;
      // "일반 노무법인", "노무법인 광고", "정보와 법무법인"처럼 상호가 아닌 일반 표현 거부
      if (/^(?:일반|기존|자문|특화|특히|한국|개인|대형|중소|소형|지역|전문|다른|타|여러|일부|모든|각|대부분|경쟁|상위|유명|국내|현지|전국|노동|광고|산재|업무|계열|콘텐츠|사례|실무|블로그|홈페이지|직원|대표|선택|선임|비교|추천|순위|수임료|상담|검색|마케팅|관계자|설립|운영|입장|측|등|및|또는|서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)$/.test(core)) return false;
      if (/[가-힣](?:와|과|은|는|을|를|의|에|도)$/.test(core) && /\s(?:법무법인|노무법인|세무법인|회계법인|법률사무소|노무사사무소|법무사사무소)$/.test(value)) return false;
      return true;
    },
    placeholder: '[법무법인_{n}]',
    description: '법무법인·노무법인 등 법인명',
    severity: 'medium'
  },
  {
    type: 'KR_COMPANY_NAME',
    // 회사명: 주식회사/유한회사/농업회사법인/(유)/(주) 접두접미 + 건설·토건·플랜트·타일·운수 등 업종 접미사 상호
    regex: /(?<![가-힣A-Za-z0-9])(?:(?:농업회사법인|영농조합법인|어업회사법인)[ \t]*)?(?:주식회사|유한회사|유한책임회사|합자회사|합명회사|㈜|\(주\)|\(유\)|\(합\))\s?[가-힣A-Za-z·][가-힣A-Za-z0-9·\-]{1,14}?(?=(?:은|는|이|가|을|를|에|의|와|과|도|만|에서|으로|로|로부터|에게|께|이며|이고|이라|입니다)(?=[\s,.;:!?'")(\[\]{}<>「」『』·~|]|$)|[\s,.;:!?'")(\[\]{}<>「」『』·~|]|$)|(?<![가-힣A-Za-z0-9])[가-힣A-Za-z][가-힣A-Za-z0-9·\-]{1,14}\s?(?:주식회사|유한회사|㈜|\(주\)|\(유\))(?![\s]*[가-힣A-Za-z]{2,})|(?<![가-힣A-Za-z0-9])[가-힣A-Za-z]{2,12}(?:건설|토건|산업개발|플랜트|엔지니어링|이엔지|타일|고속관광|운수|물산|새마을금고|사회적협동조합|항만공사)(?=(?:은|는|이|가|을|를|에|의|와|과|도|만|에서|으로|로|로부터|에게|께)(?=[\s,.;:!?'")(\[\]{}<>「」『』|]|$)|[\s,.;:!?'")(\[\]{}<>「」『』|]|$)/g,
    priority: 122,
    validator: (value, _context) => {
      // 줄바꿈·탭 포함 매칭 거부 (회사명 경계 보호)
      if (/[\r\n\t]/.test(value)) return false;
      // 진단서의 "병명: (주) 소음성 난청"에서 (주)는 주상병 표시다
      if (/^\(주\)\s/.test(value) && _context && /(병명|상병|진단명|진단서|소견서)/.test(_context)) return false;
      const hasCorpMarker = /(?:농업회사법인|영농조합법인|어업회사법인|주식회사|유한회사|유한책임회사|합자회사|합명회사|㈜|\(주\)|\(유\)|\(합\))/.test(value);
      if (!hasCorpMarker) {
        return isLikelyIndustryCompanyName(value);
      }
      // 회사 표지 제거 후 본체 검증
      const trimmed = value.replace(/(?:농업회사법인|영농조합법인|어업회사법인|주식회사|유한회사|유한책임회사|합자회사|합명회사|㈜|\(주\)|\(유\)|\(합\))/g, '').trim();
      if (trimmed.length < 2) return false;
      // 당사자 호칭이나 일반 명사가 회사명 본체로 오탐된 경우 거부 (예: "피신청인 주식회사")
      if (/^(?:신청인|피신청인|진정인|피진정인|고소인|피고소인|원고|피고|채권자|채무자|사용자|근로자|의뢰인|상대방|회사|당사|귀사|본사|소속|상호|법인|법인명|사업장|사업주|대표|대표자|대표이사|사장|회장|이사|감사|임원|주주|이사회|주주총회|설립|설립등기|등기|형태|정관|합병|분할|해산|청산|전환|변경|본점|지점)$/.test(trimmed)) {
        return false;
      }
      // 조사·종결어미·동사 어미·종결어로 시작하면 거부
      if (/^(?:는|은|이|가|을|를|에|의|와|과|도|만|에서|로|으로|로부터|에게|께)\b/.test(trimmed)) return false;
      // 동사·종결어 흡수 패턴 거부 (예: "한동산업에서 직장내", "회사에서 근무")
      if (/(?:에서|에게|으로|로부터|에는|에서는|에서도|입니다|당했|되었|하였|했음|했다)/.test(trimmed)) return false;
      // 일반 명사 종결(직장·근무·괴롭힘 등 노무 도메인 어휘) 흡수 거부
      if (/(?:직장|근무|괴롭힘|해고|징계|임금|퇴직|산재|업무|사건)/.test(trimmed)) return false;
      return true;
    },
    placeholder: '[회사명_{n}]',
    description: '주식회사·유한회사·건설·플랜트 등 회사명',
    severity: 'medium'
  },
  {
    type: 'KR_COMPANY_LABEL',
    // 사업자등록증·근로계약서·표 내 라벨 뒤 상호/사업장명: "상호(법인명): 한동상사", "| 사업장명 | 대성물류 |"
    regex: /(?:상[ \t]*호(?:[ \t]*\([ \t]*법인명[ \t]*\))?|법[ \t]*인[ \t]*명(?:[ \t]*\([ \t]*단체명[ \t]*\))?|사[ \t]*업[ \t]*장[ \t]*명(?:칭)?|회[ \t]*사[ \t]*명(?:칭)?|근[ \t]*무[ \t]*처(?:[ \t]*명)?|소[ \t]*속[ \t]*회[ \t]*사)(?:[ \t]*[:：][ \t]*|[ \t]*\|[ \t]*)([가-힣A-Za-z0-9()㈜·\-\s]{2,25}?)(?=\s*(?:대표자|성명|사업자|등록번호|소재지|주소|전화|연락처|업태|종목|\r|\n|[,;|/]|$))/g,
    priority: 138,
    validator: (value) => {
      const cleaned = value.trim();
      if (cleaned.length < 2) return false;
      if (/^(?:없음|미정|해당없음|공란)$/.test(cleaned)) return false;
      return true;
    },
    placeholder: '[회사명_{n}]',
    description: '양식 라벨 기반 상호·사업장명',
    severity: 'high'
  },
  {
    type: 'KR_MEDICAL_FOUNDATION',
    // 의료법인·사회복지법인·학교법인 등 비영리법인
    regex: /(?<![가-힣])(?:의료법인|사회복지법인|학교법인|재단법인|사단법인|특수법인)[ \t]*[가-힣A-Za-z·][가-힣A-Za-z·\- \t]{0,18}[가-힣A-Za-z]/g,
    priority: 128,
    placeholder: '[병원명_{n}]',
    description: '의료법인·사회복지법인 등 비영리법인명',
    severity: 'high'
  },
  {
    type: 'KR_HOSPITAL_NAME',
    // 병원·아동병원·한방병원·요양병원·종합병원·의원·한의원·치과·요양원·복지관 명칭
    regex: /(?<![가-힣A-Za-z0-9])[가-힣A-Za-z0-9]{2,15}(?:요양병원|한방병원|아동병원|어린이병원|여성병원|산부인과병원|재활병원|정신병원|종합병원|상급종합병원|대학병원|대학교병원|치과병원|시립병원|도립병원|국립병원|구립병원|군립병원|보훈병원|적십자병원|병원|의료원|의원|한의원|치과의원|보건소|보훈요양원|노인요양원|요양원|종합사회복지관|사회복지관|장애인복지관|노인복지관|복지관)(?=(?:은|는|이|가|을|를|에|의|와|과|도|만|에서|으로|로|로부터|에게|께)(?=[\s,.;:!?'")(\[\]{}<>「」『』|]|$)|[\s,.;:!?'")(\[\]{}<>「」『』|]|$)/g,
    priority: 132,
    validator: (value) => isLikelyHospitalOrCareName(value),
    placeholder: '[병원명_{n}]',
    description: '병원·아동병원·한방병원·요양병원·의원·요양원 명칭',
    severity: 'high'
  },
  {
    type: 'KR_UNION_NAME',
    // 노조명 — 단어 경계 강제 + validator로 false positive 차단
    // "한국노총 OO노동조합" / "OO노조" / "전국OO연맹" 형태
    regex: /(?<![가-힣A-Za-z])(?:전국|전국민주|민주|한국|지역|업종|기업)?[가-힣]{2,12}(?:노동조합|노련|연맹|총연맹)(?:\s*(?:지부|지회|분회))?|(?<![가-힣A-Za-z])[가-힣]{2,12}노조(?:\s*(?:지부|지회|분회))?(?![가-힣])/g,
    priority: 108,
    validator: (value, context) => {
      // 너무 짧으면 거부
      if (value.length < 4) return false;
      // "귀 노조" / "그 노조" / "이 노조" 같이 지시대명사·조사로 시작하면 거부
      if (/^(귀|그|이|저|해당|관련|당해|당사|우리|상기|위)[가-힣]?노/.test(value)) return false;
      // "조합" 단독은 거부 (협동조합·신용조합 등 다른 의미 다수)
      if (/^[가-힣]{1,2}조합$/.test(value)) return false;
      // 조사로 시작하면 거부
      if (/^(은|는|이|가|을|를|에|의|와|과|도|만)/.test(value)) return false;
      // 특정 노조 이름이 아니라 노조의 종류를 가리키는 말 거부 ("복수노조", "교섭대표노동조합")
      if (/^(?:하청|원청|복수|소수|다수|참여|교섭대표|교섭요구|과반수|과반|기업별|산별|산업별|지역별|초기업|단위|어용|신규|기존|상급|개별|해당|신설)(?:노조|노동조합)$/.test(value)) return false;
      // 컨텍스트가 노동 사건과 무관한 경우(예: 협동조합·신용협동조합 단독) 보수적
      if (context && /(협동조합|신용협동|신협)/.test(context) && !/노동조합|노조/.test(value)) {
        return false;
      }
      return true;
    },
    placeholder: '[노조명_{n}]',
    description: '노동조합 명칭',
    severity: 'medium'
  },
  {
    type: 'KR_SALARY_AMOUNT',
    // 임금 금액 - "월급 3,500,000원", "기본급 250만원", "연봉 6천만원" — 마스킹은 mask-middle 권장
    regex: /(?:월급|기본급|통상임금|평균임금|연봉|시급|일급|주급|상여금|성과급|퇴직금|위로금|합의금|화해금|손해배상|체불임금|미지급\s?임금|수당)\s*[:\-]?\s*(?:금)?\s*[\d,]+\s?(?:원|만\s?원|만원|천\s?원|억\s?원|백만\s?원)/g,
    priority: 95,
    placeholder: '[금액_{n}]',
    description: '노무사건 금액 (임금/퇴직금/합의금)',
    severity: 'low'
  },
  {
    type: 'KR_EMPLOYMENT_CONTRACT_ID',
    regex: /\b(?:근로계약|계약번호|사번|사원번호|직원번호|근로자번호|EMP|EMPLOYEE)\s*[#:\-]?\s*[A-Z0-9가-힣\-]{3,15}\b/gi,
    priority: 90,
    // 숫자가 하나도 없으면 식별자가 아니다 ("Employee: Kim"을 사번으로 잡던 것을 막는다)
    validator: (value) => {
      // "employer-2026" 같은 영어 낱말은 사번이 아니다
      if (/^emp(?!loyee(?![a-z]))[a-z]/i.test(value)) return false;
      return /\d/.test(value.replace(/^(?:근로계약|계약번호|사번|사원번호|직원번호|근로자번호|EMP(?:LOYEE)?)/i, ''));
    },
    placeholder: '[근로계약식별자_{n}]',
    description: '사번/근로계약 식별자',
    severity: 'medium'
  },
  {
    type: 'KR_CLIENT_CODE',
    // 의뢰인 식별 번호 (사무실 내부) - "의뢰번호 K-2024-001"
    regex: /\b(?:의뢰번호|상담번호|사건관리번호|접수번호|case[\s\-]?id)\s*[:\-]?\s*[A-Z0-9가-힣\-]{3,20}\b/gi,
    priority: 92,
    placeholder: '[의뢰번호_{n}]',
    description: '의뢰인/사건 관리 번호',
    severity: 'medium'
  },
  {
    type: 'KR_ADMIN_INTERPRETATION',
    // 행정해석 인용 - "근로기준정책과-1234", "임금근로시간정책과-567", "여성고용정책과-789", "고용차별개선과-321"
    // 고용노동부 부서명 + 번호 형식. 노무 자문서·의견서 작성 시 빈번 등장.
    regex: /(?<![가-힣A-Za-z0-9])(?:근로기준정책과|임금근로시간정책과|근로감독정책과|여성고용정책과|고용차별개선과|고용평등정책과|장애인고용과|고용정책총괄과|노사관계법제과|노사협력정책과|공공노사관계과|노동조합법령|근로개선정책과|산업안전기준과|산재예방정책과|산재보상정책과|화학사고예방과|건설산재예방정책과|외국인력담당관|외국인력정책과|고용서비스정책과|직업능력정책과|청년고용정책과|고령사회인력정책과|국제협력담당관|운영지원과|기획재정담당관)\s*[-‐–—]\s*\d{1,6}\b/g,
    priority: 145,
    placeholder: '[행정해석_{n}]',
    description: '고용노동부 행정해석 인용 (부서명-번호)',
    severity: 'medium'
  },
  {
    type: 'KR_OFFICIAL_DOC_NO',
    // 라벨이 붙은 공문 문서번호 - "문서번호: 근로개선지도2과-4567", "시행 근로개선지도1과-12345 (2024. 5. 3.)",
    // "접수 총무팀-321", "관련: 보상부-2024-0123", "공문번호 한동노무 제2024-0123호"
    // 행정해석(부서명-번호)과 겹치면 시행·접수 라벨이 붙은 공문 번호로 본다 (priority 145 < 150).
    regex: new RegExp(
      `(?<=${DOC_LABEL})(?:${DOC_JE_HO}|${DOC_DEPT_SERIAL}|${DOC_YEAR_SERIAL}|${DOC_DIGITS})${DOC_TAIL}` +
        `|(?<=${DOC_LINE_LABEL})(?:${DOC_JE_HO}|${DOC_UNIT_SERIAL})${DOC_TAIL}`,
      'g'
    ),
    priority: 150,
    placeholder: '[문서번호_{n}]',
    description: '공문 문서번호 (시행·접수·문서번호 라벨)',
    severity: 'medium'
  },
  {
    type: 'KR_OFFICIAL_DOC_NO_BARE',
    // 라벨 없이 본문에 나오는 공문 번호 - "광주지방고용노동청 근로개선지도1과-1234(2024.5.3.)호로 시정지시",
    // "귀사 인사팀-2024-0123 공문", "한동노무 제2024-0123호"
    regex: new RegExp(
      `(?<![가-힣A-Za-z0-9·])(?:${DOC_UNIT_SERIAL}` +
        `|제[ \\t]?(?:19|20)\\d{2}[ \\t]?${DOC_DASH}[ \\t]?\\d{1,6}[ \\t]?호)${DOC_TAIL}`,
      'g'
    ),
    priority: 134,
    validator: (value, context) => isLikelyBareOfficialDocNo(value, context),
    placeholder: '[문서번호_{n}]',
    description: '공문 문서번호 (처리과명-일련번호, 제○○○○-○호)',
    severity: 'medium'
  },
  {
    type: 'KR_PETITION_RECEIPT_NO',
    // 민원·진정 접수번호 - 노동포털 진정, 국민신문고 민원 접수 문자 "접수번호: 1AA-2405-0123456", "민원번호 2024-0012345", "접수번호 제2026-019283호"
    regex: /(?<=(?<![가-힣A-Za-z0-9])(?:민[ \t]*원[ \t]*(?:접[ \t]*수[ \t]*|신[ \t]*청[ \t]*)?번[ \t]*호|신[ \t]*청[ \t]*번[ \t]*호|접[ \t]*수[ \t]*번[ \t]*호|진[ \t]*정[ \t]*(?:사[ \t]*건[ \t]*)?(?:접[ \t]*수[ \t]*)?번[ \t]*호)[ \t]*(?:[:：#]|\|)?[ \t]*)(?:제[ \t]?)?[A-Za-z0-9][A-Za-z0-9\-‐‑–—－]{3,24}(?:[ \t]*호)?(?![A-Za-z0-9])/g,
    priority: 148,
    validator: (value) => (value.match(/\d/g) ?? []).length >= 4,
    placeholder: '[접수번호_{n}]',
    description: '민원·진정 접수번호',
    severity: 'medium'
  },
  {
    type: 'KR_SUPREME_COURT_CITATION',
    // 대법원·헌법재판소 판례 인용 - "대법원 2020. 12. 23. 선고 2020다247190 판결", "대판 2020다123", "대결 2020스123"
    // 판결문·의견서에 빈번. KR_COURT_CASE_NO와 겹치지만 인용 헤더(대법원/대판/대결/헌재) 포함하면 더 우선.
    regex: /(?<![가-힣A-Za-z0-9])(?:대법원|대판|대결|헌법재판소|헌재|서울고등법원|부산고등법원|대구고등법원|광주고등법원|대전고등법원|수원고등법원|서울행정법원|서울중앙지방법원|서울지법|서울지방법원|서울가정법원)\s*(?:\d{4}\.\s?\d{1,2}\.\s?\d{1,2}\.\s?(?:선고|결정|자))?\s*(?:19|20)\d{2}\s?(?:가합|가단|가소|차|머|나|다|두|드|므|구합|구단|누|드합|식|고단|고합|고약|노|도|초기|호|회|회파|하|하합|하단|푸|허|아|즈|즈단|즈합|카기|카합|카단|타기|타경|타채|타구|스|헌가|헌나|헌마|헌바|헌사|헌아)\s?\d{1,8}(?:\s*판결|\s*결정)?/g,
    priority: 195,
    placeholder: '[판례인용_{n}]',
    description: '대법원·헌재 등 판례 인용',
    severity: 'medium'
  },
  {
    type: 'KR_MEDICAL_RECORD_NO',
    // 진료기록번호·차트번호·환자번호 - 키워드 기반 컨텍스트 검증
    // 한글 경계에서 \b가 작동하지 않으므로 (?<!...) lookbehind 사용
    regex: /(?<![가-힣A-Za-z0-9])(?:차트(?:번호)?|진료기록(?:번호)?|환자(?:번호|ID)?|병록번호|MRN|medical[\s\-]?record)\s*[#:\-]?\s*[A-Z0-9\-]{4,20}(?![가-힣A-Za-z0-9])/gi,
    priority: 100,
    // 주소 속 낱말("medical-records-2026")을 번호로 잡지 않는다: 키워드 바로 뒤가 영문자면 거부, 숫자 3개 이상 필요
    validator: (value) => {
      const m = value.match(/^(?:차트(?:번호)?|진료기록(?:번호)?|환자(?:번호|ID)?|병록번호|MRN|medical[\s\-]?record)(.*)$/i);
      const rest = m ? m[1] : value;
      if (/^[A-Za-z]/.test(rest)) return false;
      return (rest.match(/\d/g) ?? []).length >= 3;
    },
    placeholder: '[진료기록번호_{n}]',
    description: '병원 차트·진료기록·환자번호',
    severity: 'high'
  },
  {
    type: 'KR_DIAGNOSIS_CODE',
    // 한국표준질병사인분류(KCD) / ICD-10 코드 - "M51.2", "S46.0", "T75.1"
    // 산재 의견서·진단서에 빈번. 단독 매칭은 false positive 가능 → 의료 컨텍스트 필요.
    regex: /\b[A-TV-Z]\d{2}(?:\.\d{1,2})?\b/g,
    priority: 88,
    validator: (_value, context) => {
      if (!context) return false;
      return /(진단|상병|병명|코드|KCD|ICD|질병|산재|소견서|진단서|의무기록|병원|의원)/i.test(context);
    },
    placeholder: '[진단코드_{n}]',
    description: 'ICD-10/KCD 진단 코드',
    severity: 'medium'
  },
  {
    type: 'KR_PRESCRIPTION_NO',
    // 처방전 번호 - "처방전 번호 240115-001", "처방번호 P-2024-12345"
    regex: /(?<![가-힣A-Za-z0-9])(?:처방전\s*(?:번호)?|처방번호|prescription[\s\-]?(?:no|number)?|RX[\s\-]?(?:no|number)?)\s*[#:\-]?\s*[A-Z0-9\-]{4,20}\b/gi,
    priority: 95,
    placeholder: '[처방전번호_{n}]',
    description: '처방전·약품 처방 번호',
    severity: 'medium'
  },
  {
    type: 'KR_INSURANCE_CLAIM_NO',
    // 산재·건강보험 청구번호 - "산재청구 24-1234", "보험청구번호 H-2024-001"
    regex: /(?<![가-힣A-Za-z0-9])(?:산재청구|건강보험청구|보험청구(?:번호)?|장해등급|요양신청|장해급여신청|유족급여신청|상병보상연금)\s*[#:\-]?\s*[A-Z0-9가-힣\-]{3,20}\b/gi,
    priority: 96,
    // "장해등급 제12급"은 등급이지 번호가 아니다
    validator: (value) => !/^장해등급/.test(value) && /\d{2,}/.test(value),
    placeholder: '[보험청구번호_{n}]',
    description: '산재/건강보험 청구·신청 번호',
    severity: 'high'
  },
  {
    type: 'KR_VEHICLE_LICENSE_PLATE',
    // 차량번호판 - "12가3456", "12나3456", "서울12가3456", "123가4567"
    // 아파트 동·호수("102동 1603호") 오탐 방지를 위해 실제 한국 자동차 번호판 허용 한글 기호만 매칭하고 뒤에 '호/동/층'이 오면 거부
    regex: /\b(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)?\s?\d{2,3}\s?[가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주바사아자배하허호]\s?\d{4}\b(?![ \t]*(?:호|동|층|번|길|로|원|명|년|월|일))/g,
    priority: 102,
    validator: (_value, context) => {
      if (context && /(노조명|회사명|사건번호|등록번호|증번호|아파트|빌라|오피스텔|주소)/.test(context)) return false;
      // "95다6823", "80도1070" 같은 옛 판례 번호를 차량번호로 잡지 않는다
      if (/^\d{2}[다도누두나가마머라러]\d{4}$/.test(_value.replace(/\s/g, '')) && context && /(선고|판결|대법|법원|판례|결정)/.test(context)) {
        return false;
      }
      return true;
    },
    placeholder: '[차량번호_{n}]',
    description: '차량번호판',
    severity: 'medium'
  }
];
