/**
 * 보강 탐지 규칙 (v2.2 · v2.3).
 *
 * 가상의 사건 글(진정서·카톡·녹취록·급여대장·근로계약서·산재 신청서·조사보고서)을 넣어
 * 가려지지 않고 새던 꼴을 모아 만든 규칙이다. 엔진(openredaction)의 규칙을 바꾸지 않고
 * 그 위에 덧대며, 겹치면 우선순위(priority)로 정리된다.
 *
 *  - 은행 이름 뒤 계좌번호 ("농협 302-1234-5678-91")
 *  - 말로 풀어 쓴 주민번호 ("뒷자리는 1234567")
 *  - 생년월일 라벨 ("생년월일 1968. 7. 15.", "DOB 1990-04-12")
 *  - 녹취록 화자 줄·카카오톡 내보내기 줄의 이름
 *  - 이름 뒤 호칭·직함에 조사가 겹쳐 붙은 꼴 ("도민지씨한테도", "천지호 반장한테도")
 *  - 이름 바로 뒤 휴대폰 번호 ("선우진희 010 9876 5432")
 *  - 영문 이름·영문 상호 ("Nguyen Van An", "Daebul Marine Co., Ltd.")
 *  - 메신저·계정 ID, 건강보험증번호
 *
 * v2.3에서 더한 것 (2차 사건 글 24종: 답변서·판결문·등기부·가족관계증명서·의무기록·거래내역 등)
 *  - 역할·직함 뒤 드문 성씨 이름 ("판사 길소망", "감사 판수호", "환자명 여순덕", "담당간호사 RN 옹서현")
 *  - 이름 바로 뒤 주민번호 ("감준서(990101-…)"), 뒷자리를 모두 별표로 가린 주민번호 ("780304-*******")
 *  - 부서 뒤 이름 ("영업1팀 팽주원 →"), 거래내역 적요의 이름 ("이체 마동희"), 가족 표시 뒤 이름 ("부 국영길")
 *  - 호칭이 붙은 이름 ("왕수연 언니가", "문정희쌤이랑"), 영문 호칭 ("Mr. Rahman", "Ms. Seo Yuna")
 *  - 카드번호, 외국 여권번호, 사업장관리번호, 사번(쌍점 없이), 환자 등록번호, 가운데 한글이 낀 접수번호
 *  - 쌍점 없는 상호 라벨 ("사업장명 무등산푸드빌 /"), 뒤에 붙는 주식회사 ("한빛정공 주식회사 대표이사")
 *  - 표지 없는 협력업체 이름 ("협력업체 유성테크 소장"), 시설 이름 ("은빛사랑요양원")
 */

export interface SupplementSpan {
  type: string;
  value: string;
  position: [number, number];
  severity: string;
  priority: number;
}

export const SUP_BOUNDARY = `(?:[\\s,.;:!?'")(\\[\\]{}<>「」『』|_·\\-/~]|$)`;

/** 은행·금융기관 이름. 뒤쪽 여섯 개는 일상어와 겹쳐서 바로 뒤에 계좌 꼴 숫자가 올 때만 인정된다. */
const BANK_NAMES =
  '(?:(?:KB)?국민은행|신한은행|우리은행|(?:KEB)?하나은행|(?:IBK)?기업은행|(?:NH)?농협(?:은행|중앙회)?|지역농협|단위농협|수협(?:은행)?|새마을금고|신협|우체국|카카오뱅크|카뱅|토스뱅크|케이뱅크|K뱅크|SC제일(?:은행)?|씨티(?:은행)?|부산은행|대구은행|광주은행|전북은행|경남은행|제주은행|산업은행|아이엠뱅크|iM뱅크|[가-힣]{2,6}저축은행|산림조합|국민|신한|우리|하나|기업|토스)';

const BANK_ACCOUNT_RE = new RegExp(
  `(?<![가-힣A-Za-z])${BANK_NAMES}[ \\t]*(?:계좌(?:번호)?)?[ \\t]*[:：(]?[ \\t]*(\\d{2,6}(?:[- ]\\d{1,8}){1,4}|\\d{10,16})(?![\\d-])`,
  'g'
);

function isAccountLike(value: string): boolean {
  const v = value.trim();
  const digits = v.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 16) return false;
  if (/^(\d)\1+$/.test(digits)) return false;
  // 전화번호 꼴
  if (/^0\d{1,2}[- ]\d{3,4}[- ]\d{4}$/.test(v)) return false;
  // 날짜 꼴
  if (/^(?:19|20)\d{2}[- ](?:0?[1-9]|1[0-2])[- ](?:0?[1-9]|[12]\d|3[01])(?:\D|$)/.test(v)) return false;
  // 사업자등록번호(3-2-5)·주민번호(6-7) 꼴은 해당 규칙에 맡긴다
  if (/^\d{3}[- ]\d{2}[- ]\d{5}$/.test(v)) return false;
  if (/^\d{6}[- ]\d{7}$/.test(v)) return false;
  return true;
}

/** 말로 풀어 쓴 주민번호 */
const RRN_BACK_RE = /뒷[ \t]?자리(?:는|가|은|도)?[ \t]*[:：]?[ \t]*([1-8]\d{6})(?!\d)/g;
const RRN_FRONT_RE =
  /(?:주민(?:등록)?번호|주민번호)[^\n\d]{0,12}앞[ \t]?자리(?:는|가|은|도)?[ \t]*[:：]?[ \t]*(\d{6})(?!\d)/g;

/** 생년월일 라벨 */
const BIRTH_RE =
  /(?<![가-힣A-Za-z])(?:생[ \t]*년[ \t]*월[ \t]*일|출생(?:일자|년월일|연월일|일)?|생일|DOB|Date[ \t]+of[ \t]+Birth|Birth[ \t]*Date)(?:[ \t]*\([A-Za-z \t]{2,20}\))?[ \t]*(?:[:：|])?[ \t]*((?:19|20)\d{2}[ \t]*[.\-/년][ \t]*\d{1,2}[ \t]*[.\-/월][ \t]*\d{1,2}[ \t]*(?:일|\.)?|\d{2}[.\-/]\d{1,2}[.\-/]\d{1,2}\.?|\d{6}(?![\d\-–~]))/gi;

/** 표의 생년월일 칸에서 쓰는 날짜 꼴 */
export const BIRTH_CELL_RE =
  /^(?:(?:19|20)\d{2}[ \t]*[.\-/년][ \t]*\d{1,2}[ \t]*[.\-/월][ \t]*\d{1,2}[ \t]*(?:일|\.)?|\d{2}[.\-/]\d{1,2}[.\-/]\d{1,2}\.?|\d{6}|\d{8})$/;

/** 계정·메신저 ID */
const GENERIC_ID_RE =
  /(?<![A-Za-z가-힣])(?:(?:메신저|사내[ \t]*메신저|카카오톡|카톡|텔레그램|라인|슬랙|그룹웨어|인트라넷|네이버|구글)[ \t]*)?(?:ID|아이디|계정(?:명)?)[ \t]*(?:는|은)?[ \t]*[:：=][ \t]*([A-Za-z0-9][A-Za-z0-9._-]{2,31})/g;

/** 건강보험증번호 */
const HEALTH_INS_RE =
  /(?:건강보험증?[ \t]*번호|보험증[ \t]*번호|증[ \t]*번호)[ \t]*[:：]?[ \t]*(\d[\d-]{7,13}\d)(?!\d)/g;

/** 영문 이름 (라벨 뒤) */
const LATIN_NAME = `[A-Z][a-zA-Z'’]+(?:[ \\-][A-Z]?[a-zA-Z'’]+){1,3}`;
const LATIN_NAME_LABEL_RE = new RegExp(
  `(?<![A-Za-z가-힣])(?:Employee|Employer|Worker|Name|Full[ \\t]+Name|Representative|CEO|Applicant|Respondent|Witness|성[ \\t]*명|이[ \\t]*름|대[ \\t]*표[ \\t]*자?|근[ \\t]*로[ \\t]*자|사[ \\t]*업[ \\t]*주|신[ \\t]*청[ \\t]*인|피[ \\t]*신[ \\t]*청[ \\t]*인|진[ \\t]*정[ \\t]*인|피[ \\t]*진[ \\t]*정[ \\t]*인|재[ \\t]*해[ \\t]*자|피[ \\t]*해[ \\t]*자|행[ \\t]*위[ \\t]*자|담[ \\t]*당[ \\t]*자|예[ \\t]*금[ \\t]*주|근[ \\t]*무[ \\t]*자|직[ \\t]*원|동[ \\t]*료|노[ \\t]*동[ \\t]*자|통[ \\t]*역(?:인)?|From|To|Cc|영[ \\t]*문(?:[ \\t]*(?:성명|이름|명))?|English[ \\t]+Name)(?:[ \\t]*성명)?(?:[ \\t]*\\([^)\\r\\n]{1,30}\\))?(?:[ \\t]*[:：|][ \\t]*|[ \\t]+)(${LATIN_NAME})(?![A-Za-z])`,
  'g'
);
export const LATIN_NAME_CELL_RE = new RegExp(`^${LATIN_NAME}$`);

/** 영문 상호 */
const LATIN_COMPANY_RE =
  /(?<![A-Za-z])((?:[A-Z][A-Za-z0-9&'’.-]*[ \t]+){1,5}(?:Co\.?,?[ \t]*Ltd\.?|Inc\.?|Corp(?:oration)?\.?|LLC|L\.L\.C\.|Ltd\.?|GmbH|Limited|Company))(?![A-Za-z])/g;

/** 외국인 근로자에게 흔한 성(베트남·중국·네팔·캄보디아·미얀마·필리핀·인도네시아·방글라데시·우즈베키스탄 등) — 라벨 없이 나와도 이름으로 본다 */
const LATIN_SURNAMES =
  '(?:Nguyen|Tran|Le|Pham|Hoang|Huynh|Phan|Vu|Vo|Dang|Bui|Do|Ngo|Duong|Ly|Dinh|Truong|Lam|Wang|Li|Zhang|Liu|Chen|Yang|Zhao|Huang|Zhou|Wu|Xu|Sun|Thapa|Gurung|Rai|Tamang|Shrestha|Magar|Lama|Karki|Adhikari|Sok|Chea|Chan|Heng|Kong|Aung|Win|Htet|Kyaw|Zaw|Santos|Reyes|Cruz|Garcia|Mendoza|Ramos|Bautista|Dela|Singh|Kumar|Khan|Ali|Ahmed|Mohammed|Muhammad|Rahman|Hossain|Islam|Uddin|Perera|Fernando|Silva|Karimov|Rakhimov|Abdullaev|Yusupov|Somchai|Batbayar|Ganbold|Wijaya|Saputra|Setiawan|Hidayat)';
const LATIN_SURNAME_RE = new RegExp(
  `(?<![A-Za-z])(${LATIN_SURNAMES}(?:[ \\-][A-Z][a-zA-Z'’]+){1,3})(?![A-Za-z])`,
  'g'
);

/** 성씨 목록에 없는 드문 성 (직함 바로 뒤처럼 근거가 강한 자리에서만 받는다) */
const RARE_SURNAME_RE = /^(?:예|경|피|은|용|가|부|감|간|견|계|승|시|온|호|화|판|음|좌|옹|묵|빈|태|팽)[가-힣]{2}$/;
/** 드문 성으로 시작하지만 흔한 낱말인 두 글자 머리 */
const RARE_SURNAME_STOP = new Set([
  '가족', '가입', '가산', '가능', '가장', '가정', '가치', '가격', '가해', '가동', '가량', '가운', '가급', '가까', '가끔', '가볍', '가지', '가져', '가르',
  '경우', '경력', '경영', '경제', '경찰', '경험', '경고', '경비', '경위', '경쟁', '경과', '경미', '경리', '경기', '경향', '경계', '경감', '경로', '경조',
  '부담', '부당', '부분', '부서', '부재', '부족', '부여', '부정', '부과', '부상', '부실', '부업', '부양', '부터', '부득', '부수', '부가', '부모', '부부', '부탁', '부하', '부합', '부인',
  '용역', '용도', '용어', '용인', '용기', '용접', '용량', '용서', '용이',
  '은행', '은퇴', '은폐', '은근', '은밀', '은혜',
  '피해', '피로', '피곤', '피부', '피신', '피진', '피고', '피의', '피보', '피재', '피난',
  '예정', '예외', '예방', '예산', '예고', '예상', '예시', '예약', '예비', '예금', '예측', '예컨', '예전', '예를', '예의',
  '감독', '감사', '감정', '감소', '감액', '감봉', '감염', '감안', '감시', '감당', '감면', '감각',
  '간호', '간주', '간접', '간부', '간략', '간단', '간격', '간혹', '간섭', '간담', '간이',
  '견책', '견해', '견적', '견디', '계약', '계속', '계산', '계획', '계좌', '계기', '계열', '계층', '계절',
  '승인', '승진', '승소', '승계', '승급', '시간', '시작', '시행', '시정', '시설', '시기', '시급', '시점', '시스', '시도', '시효', '시말', '시중', '시장', '시청',
  '온라', '온전', '온도', '호출', '호소', '호봉', '호칭', '호흡', '호의', '화해', '화재', '화면', '화물', '화학', '화상', '화가',
  '판단', '판결', '판정', '판례', '판매', '판명', '판촉', '음주', '음식', '음해', '좌우', '좌석', '묵시', '묵인',
  '경호', '승무', '간병', '견습', '시험', '시공', '시민', '가맹', '가공', '가게', '부대', '부녀', '부품', '용의', '호위', '화주', '계장', '계원', '예비', '은행', '피복', '감리', '감찰', '경리', '경매', '시세', '시가', '온수', '화장'
]);

/** 드문 성씨 이름으로 볼 수 없는 끝 글자 (가공반·경리부·판매팀·가입자 같은 조직·사람 갈래 말) */
const RARE_END_STOP = /[반조팀부과실처소회사장청점자님씨급액금료비율군읍면]$/;
/** 한국 이름의 끝 글자로 쓰이지 않는 글자 ("한시적·하늘색·호스트·피드백·최상단") — 근거가 약한 자리에서 이름으로 보지 않는다 */
export const NON_NAME_FINAL = /[적색트백단물품력률급액법처값계체쪽측들뿐째류론칸폭층판편]$/;
/** "자"로 끝나지만 이름으로 흔한 두 글자 */
const GIVEN_JA_OK = new Set(['영자', '순자', '미자', '명자', '숙자', '정자', '옥자', '춘자', '말자', '경자', '혜자', '복자', '금자', '현자', '은자', '희자']);
/** 이름 끝 글자로는 흔하고 낱말 끝 글자로는 드문 글자 — 앞 두 글자가 흔한 낱말이어도 이름으로 본다 ("피재욱") */
const NAME_FINAL_STRONG = /[욱훈준희철석규섭엽혁빈윤연아리미숙옥림솔결겸람봄슬찬창환헌홍휘걸곤길택필혜웅익춘]$/;
/** 조사와 같은 글자로 끝나지만 이름으로 흔한 두 글자 */
const GIVEN_ENDING_OK = new Set([
  '다은', '가은', '지은', '하은', '시은', '예은', '주은', '서은', '채은', '소은', '나은', '고은', '영은', '정은', '성은', '경은', '혜은',
  '재은', '태은', '승은', '보은', '세은', '유은', '새은', '현도', '상도', '은도', '민도', '승도', '순이', '영이', '분이', '정만', '영만', '동만', '길만'
]);

/** 역할·당사자 표시 (직함 목록에 없는 것) — 바로 뒤에 이름이 온다 */
const ROLE_WORDS =
  '진술인|신청인|피신청인|진정인|피진정인|고소인|피고소인|고발인|피고발인|원고|피고|청구인|피청구인|재해자|피재자|환자명|환자|수진자|보호자|신호수|작업자|운전원|목격자|참고인|증인|입회인|대리인|기록자|작성자|보고자|확인자|담당자|담당|시설장|사무국장|부지회장|부위원장|부지부장|조합원|대의원|근로자|직원|기사|예금주|수령인|수신인|발신인|대표자|재판장|근로감독관|담당의|지정의|당직의|집도의|담당간호사|사내이사|사외이사|기타비상무이사|감사위원|청산인|지배인|발신|수신|참조';

/** 표지(주식회사 등) 없는 상호에 흔한 끝말 */
const COMPANY_SUFFIX =
  '(?:테크|텍|산업|건설|전자|전기|기계|기공|중공업|공업|정밀|정공|물산|상사|상회|물류|로지스|운수|통운|택배|해운|항공|식품|푸드|푸드빌|에프앤비|제약|화학|섬유|엔지니어링|이엔지|시스템|시스템즈|솔루션|소프트|정보통신|통신|개발|토건|산전|메탈|스틸|철강|금속|기업|실업|유통|마트|에너지|환경|조경|농산|수산|축산|목재|제지|인쇄|기획|디자인|컨설팅|서비스|시설관리|모터스|오토|바이오|메디칼|케미칼|플랜트|마린|조선|중기|기전|전설|이앤씨|파트너스|홀딩스|그룹|코리아|인터내셔널|글로벌|택시|관광|여행사|중공|공영|종합관리|시큐리티)';
/** 상호가 아닌 앞말 (업종·범위를 가리키는 말) */
const COMPANY_GENERIC_PREFIX =
  /^(?:자동차|반도체|조선|철강|건설|제조|서비스|유통|물류|식품|화학|전자|섬유|금융|국내|해외|관련|동종|해당|일반|종합|전문|중소|대기업|하청|원청|협력|우리|같은|다른|여러|모든|각|기타|주요|전체|일부|민간|공공|지역|전국|신규|기존|프롬프트|소프트웨어|데이터|품질|공정|생산|설비|전기|기계|토목|건축|화공|산업|안전|환경|정보|보안|네트워크|클라우드|인공지능|고객|경영|인사|재무|마케팅|브랜드|콘텐츠|교육|연구|기술|운영|영업|구매|회계|법률|노무|세무)$/;
/** 시설 이름이 아닌 앞말 */
const FACILITY_GENERIC_PREFIX =
  /^(?:노인|시립|구립|군립|도립|국립|공립|사립|민간|해당|동일|인근|같은|다른|우리|개인|법인|재가|직장|국공립|가정|장기|전문|일반|소규모|대형|사설|입시|보습|영어|수학|국어|과학|논술|미술|음악|피아노|태권도|컴퓨터|운전|요리|직업|기숙|재수|단과|종합|온라인|문전|병원|한약|조제|동네|근처|장애인|노인전문|치매|어느|이런|그런|모든|여러|각)$/;

/** 이름 아닌 말로 끝나는 꼴 (근거가 강한 자리에서 드문 성씨까지 받을 때 걸러 낸다) */
const LOOSE_NAME_STOP =
  /(?:법인|회사|재단|조합|위원회|위원장|위원|대표|이사|본인|귀하|귀중|각위|일동|서장|청장|관장|직인|없음|미상|불명|해당|동일|상동|기재|생략|공란|확인|서명|날인|자|인|장|원|부|팀|과|처|청|소|회|사|님|씨)$/;

/** 한국어·영문 서식에서 쓰는 영어 낱말 가운데 사람 이름이 아닌 것 */
const LATIN_FIELD_WORD = /(?:^|[ \-])(?:ID|No|Number|Name|Date|Type|Code|Address|Email|Phone|Title|Status|Field|Schema|Key|Value|List|Page|Company|Position|Department|Signature|Person|Organization|Local|Business|Legal|Service|Article|Web|Site|Blog|Post|FAQ|How|What|Why|The|And|For|With)(?:[ \-]|$)|ID$/;
const LATIN_NOT_NAME = /^(?:Legal Pro|Mac ?Book(?: Pro)?|Microsoft Word|Google Chrome|Chat ?GPT|Open ?Redaction|Not Applicable|To Be|See Attached|Full Time|Part Time|Human Resources|General Manager|Team Leader|Vice President)$/i;

const SPEAKER_LABEL_STOP = new Set([
  '이메일', '지급일', '기본급', '연락처', '소재지', '주소지', '근무지', '입사일', '퇴사일', '기준일', '시행일', '접수일',
  '작성일', '발생일', '사업장', '사업자', '신청인', '진정인', '대리인', '참고인', '수신인', '발신인', '사건명', '사건번',
  '원고측', '피고측', '주문', '이유', '비고', '참고', '결론', '요지', '주의', '안내', '문의', '답변', '질문', '기타', '소속',
  '성별', '연령', '전화', '주소', '성명', '직위', '직책', '직급', '부서', '일시', '장소', '내용', '제목', '수신', '발신',
  '참조', '첨부', '붙임', '별첨', '담당', '작성', '확인', '승인', '결재', '기간', '금액', '합계', '총계', '단가', '수량'
]);

export function collectSupplementSpans(
  text: string,
  isName: (value: string) => boolean,
  /** 문맥 근거가 약한 규칙(화자 줄·직함·호칭)에 쓰는 더 엄격한 이름 판정 */
  isStrictName: (value: string) => boolean,
  /** 흔한 낱말인지 (이름 아님 사전) */
  isCommonWord: (value: string) => boolean,
  namePick: string,
  titles: string
): SupplementSpan[] {
  const spans: SupplementSpan[] = [];
  const push = (type: string, value: string, start: number, severity: string, priority: number) => {
    if (!value || start < 0) return;
    spans.push({ type, value, position: [start, start + value.length], severity, priority });
  };
  const each = (re: RegExp, fn: (m: RegExpExecArray) => void) => {
    const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
    let m: RegExpExecArray | null;
    while ((m = r.exec(text)) !== null) {
      fn(m);
      if (m[0].length === 0) r.lastIndex += 1;
    }
  };
  /** 매치 안에서 잡은 묶음(값)의 시작 위치 */
  const at = (m: RegExpExecArray, value: string) => m.index + m[0].lastIndexOf(value);

  /**
   * 성씨 목록에 없는 드문 성(예·경·피·은·용·가·부·판·옹·음·견 등)의 세 글자 이름.
   * 역할·직함·부서처럼 근거가 강한 자리에서만 쓴다.
   */
  const rareName = (raw: string): boolean => {
    const c = raw.replace(/\s+/g, '');
    if (!/^[가-힣]{3}$/.test(c) || !RARE_SURNAME_RE.test(c)) return false;
    if (RARE_SURNAME_STOP.has(c.slice(0, 2)) && !NAME_FINAL_STRONG.test(c)) return false;
    if (RARE_END_STOP.test(c) && !GIVEN_JA_OK.has(c.slice(1))) return false;
    if (/[는을를의에]$/.test(c)) return false;
    // "가게가", "경우도"처럼 두 글자 낱말에 조사가 붙은 꼴을 거른다. 다만 "다은·가은·현도"처럼 조사 글자로 끝나는 이름은 받는다
    if (/[은이가도와과만]$/.test(c) && !GIVEN_ENDING_OK.has(c.slice(1))) return false;
    if (isCommonWord(c) || isCommonWord(c.slice(0, 2))) return false;
    return true;
  };
  /** 근거가 강한 자리에서 쓰는 이름 판정: 엄격한 이름이거나 드문 성씨 이름 */
  const strongName = (raw: string): boolean => {
    if (/[는을를의에]$/.test(raw) || NON_NAME_FINAL.test(raw)) return false;
    return isStrictName(raw) || rareName(raw);
  };

  // 1. 은행 이름 뒤 계좌번호 — 엔진이 전화번호로 잘못 잘라 가던 것보다 먼저 잡는다
  each(BANK_ACCOUNT_RE, (m) => {
    const v = m[1].trim();
    if (!isAccountLike(v)) return;
    push('KR_BANK_ACCOUNT', v, at(m, m[1]), 'high', 97);
  });

  // 2. 말로 풀어 쓴 주민번호
  each(RRN_BACK_RE, (m) => push('KR_RRN_CONTEXT', m[1], at(m, m[1]), 'critical', 98));
  each(RRN_FRONT_RE, (m) => push('KR_RRN_CONTEXT', m[1], at(m, m[1]), 'critical', 98));

  // 3. 생년월일
  each(BIRTH_RE, (m) => {
    const v = m[1].trim();
    if (/^\d{6}$/.test(v) && !/^\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/.test(v)) return;
    push('KR_BIRTHDATE', v, at(m, v), 'high', 94);
  });

  // 4. 계정·메신저 ID, 건강보험증번호
  each(GENERIC_ID_RE, (m) => {
    if (!/[0-9._-]/.test(m[1]) && m[1].length < 5) return;
    push('KR_ACCOUNT_ID', m[1], at(m, m[1]), 'high', 90);
  });
  each(HEALTH_INS_RE, (m) => {
    if (m[1].replace(/\D/g, '').length < 9) return;
    push('KR_HEALTH_INSURANCE_NO', m[1], at(m, m[1]), 'high', 94);
  });

  // 5. 녹취록·대화록 화자 줄: 줄 맨 앞 "표동수:" 가 두 번 넘게 나오면 화자 이름으로 본다
  {
    const speakerRe = /^[ \t]*(?:[-*>][ \t]*)?(?:\*\*)?([가-힣]{2,4})(?:\*\*)?[ \t]*[:：]/gm;
    const found: Array<{ name: string; pos: number }> = [];
    const counts = new Map<string, number>();
    each(speakerRe, (m) => {
      const name = m[1];
      if (SPEAKER_LABEL_STOP.has(name) || !isStrictName(name)) return;
      // 줄 머리 라벨은 근거가 약하다: "원영상:"처럼 뒤 두 글자가 흔한 낱말이면 화자로 보지 않는다
      if (name.length === 3 && isCommonWord(name.slice(1))) return;
      found.push({ name, pos: at(m, name) });
      counts.set(name, (counts.get(name) ?? 0) + 1);
    });
    const distinct = counts.size;
    // 같은 화자가 되풀이되거나, 서로 다른 화자가 셋 넘게 번갈아 나오면 대화록이다.
    // 대화록이면 한 번만 말한 사람도 화자다 ("추연화:"가 한 번뿐이어도 가린다) (v2.3)
    const isTranscript = distinct >= 3 || [...counts.values()].some((n) => n >= 2);
    for (const f of found) {
      if (isTranscript) push('KR_NAME_SPEAKER', f.name, f.pos, 'high', 93);
    }
  }

  // 6. 카카오톡 내보내기: "[도민지] [오후 9:12] …", "[탁현우 과장] [오후 9:12]", "[수쌤 엄미란] [오전 7:02]"
  //    대괄호 안에 별명·직함이 같이 적혀도 이름만 골라 가린다
  each(/^\[([^\]\r\n]{2,20})\][ \t]*\[(?:오전|오후)[ \t]*\d{1,2}:\d{2}\]/gm, (m) => {
    const inner = m[1];
    const tokens = inner.split(/[ \t]+/).filter((t) => /^[가-힣]{2,4}$/.test(t) && !/[쌤샘님씨]$/.test(t));
    if (tokens.length === 0) return;
    const pick =
      tokens.find((t) => t.length >= 3 && isStrictName(t)) ??
      tokens.find((t) => isStrictName(t)) ??
      tokens.find((t) => rareName(t)) ??
      (tokens.length === 1 && isName(tokens[0]) ? tokens[0] : undefined);
    if (!pick) return;
    push('KR_NAME_SPEAKER', pick, m.index + 1 + inner.indexOf(pick), 'high', 93);
  });
  each(
    new RegExp(`(?:오전|오후)[ \\t]*\\d{1,2}:\\d{2},[ \\t]*${namePick}[ \\t]*:`, 'g'),
    (m) => {
      if (isName(m[1])) push('KR_NAME_SPEAKER', m[1], at(m, m[1]), 'high', 93);
    }
  );

  // 7. 이름 + 호칭 뒤에 조사가 겹쳐 붙은 꼴: "도민지씨한테도", "홍길순 님께서는", "왕수연 언니가", "문정희쌤이랑"
  each(
    new RegExp(
      `(?<![가-힣A-Za-z0-9])([가-힣]{2,4})(?=[ \\t]?(?:씨|님|쌤|샘|언니|오빠|누나|형님|선배님?|후배|선생님?|여사님?)[가-힣]{0,5}${SUP_BOUNDARY})`,
      'g'
    ),
    (m) => {
      if (/[는을를의에]$/.test(m[1])) return;
      if (isStrictName(m[1]) || rareName(m[1])) push('KR_NAME_HONORIFIC', m[1], m.index, 'high', 92);
    }
  );

  // 8. 이름 + 직함 뒤에 조사가 겹쳐 붙은 꼴: "천지호 반장한테도", "방서준 전공의가"
  each(
    new RegExp(
      `(?<![가-힣A-Za-z0-9])([가-힣]{2,4})(?=[ \\t]?(?:${titles}|조합원|대의원)(?:님)?[가-힣]{0,5}${SUP_BOUNDARY})`,
      'g'
    ),
    (m) => {
      // "범위를 감독", "주는 대리"처럼 조사로 끝나는 말은 이름이 아니다 (이름은 는·을·를·의·에로 끝나지 않는다)
      if (/[는을를의에]$/.test(m[1])) return;
      // 기사·검사·감독·의사·이사·대리는 직함 아닌 뜻으로도 쓰여서, 두 글자 낱말 뒤에서는 이름으로 보지 않는다
      if (m[1].length < 3) return;
      if (isStrictName(m[1]) || rareName(m[1])) push('KR_NAME_TITLE', m[1], m.index, 'high', 92);
    }
  );

  // 9. 이름 바로 뒤 휴대폰 번호: "선우진희 010 9876 5432", "지영순(010-1111-2222)"
  each(
    new RegExp(
      `(?<![가-힣A-Za-z0-9])([가-힣]{2,4})(?=[ \\t]*[:：(/]?[ \\t]*(?:\\+82[-. ]?)?0?1[016789][-. ]?\\d{3,4}[-. ]?\\d{4})`,
      'g'
    ),
    (m) => {
      if (isName(m[1])) push('KR_NAME_PHONE', m[1], m.index, 'high', 92);
    }
  );

  // 10. 영문 이름과 바로 뒤 괄호 안 한글 이름: "Employee: Kim Min-jun (김민준)"
  each(LATIN_NAME_LABEL_RE, (m) => {
    const v = m[1].trim();
    if (LATIN_NOT_NAME.test(v) || LATIN_FIELD_WORD.test(v)) return;
    const start = at(m, m[1]);
    // "사업주 Daebul Marine Co., Ltd."는 사람이 아니라 상호다 (아래 영문 상호 규칙이 잡는다)
    if (/(?:^|[ \t])(?:Co|Inc|Corp|Corporation|LLC|Ltd|GmbH|Limited|Company)$/i.test(v)) return;
    if (/^[ \t]*(?:Co\.?,?[ \t]*Ltd|Inc|Corp|LLC|Ltd|GmbH|Limited|Company)\b/i.test(text.slice(start + m[1].length, start + m[1].length + 14))) return;
    push('KR_NAME_LATIN', v, start, 'high', 92);
    const rest = text.slice(start + m[1].length, start + m[1].length + 12);
    const km = rest.match(/^[ \t]*\(([가-힣]{2,4})\)/);
    if (km && isName(km[1])) {
      push('KR_NAME_PAREN', km[1], start + m[1].length + rest.indexOf(km[1]), 'high', 92);
    }
  });

  // 10-2. 외국인 근로자에게 흔한 성으로 시작하는 영문 이름 (라벨이 없어도): "야간 근무자 Tran Thi Hoa"
  each(LATIN_SURNAME_RE, (m) => {
    const v = m[1].trim();
    if (LATIN_NOT_NAME.test(v) || LATIN_FIELD_WORD.test(v)) return;
    push('KR_NAME_LATIN', v, m.index + m[0].indexOf(m[1]), 'high', 91);
  });

  // 근거가 강한 자리(서명란·이름 라벨·이메일 머리말)에서는 성씨 목록에 없는 드문 성(예·경·피·은 등)도 받는다
  const looseName = (raw: string): string | null => {
    const c = raw.replace(/\s+/g, '');
    if (!/^[가-힣]{2,4}$/.test(c)) return null;
    if (isCommonWord(c)) return null;
    if (isName(c)) return c;
    if (c.length !== 3) return null;
    if (LOOSE_NAME_STOP.test(c) || isCommonWord(c.slice(0, 2))) return null;
    return c;
  };
  const LOOSE = `([가-힣]{2,4}|[가-힣](?:[ \\t]{1,3}[가-힣]){1,3})`;

  // 12. 서명·날인란 앞 이름: "위원 예강산 (인)", "을 은가람 (서명)"
  each(
    new RegExp(`(?<![가-힣A-Za-z0-9])${LOOSE}(?=[ \\t_]*[(\\[][ \\t]*(?:인|서명|직인|날인|印|직인[ \\t]*생략|서명[ \\t]*생략)[ \\t]*[)\\]])`, 'g'),
    (m) => {
      if (looseName(m[1])) push('KR_NAME_SIGN', m[1], m.index, 'high', 93);
    }
  );

  // 13. 이름 라벨·계약 당사자·이메일 머리말 뒤 이름: "성명: 예강산", "을: 은 가 람 (1992…", "From: 변사또 <…>"
  each(
    new RegExp(
      `(?<![가-힣A-Za-z])(?:성[ \\t]*명|이[ \\t]*름|성[ \\t]*함|대[ \\t]*표[ \\t]*자|예[ \\t]*금[ \\t]*주|갑|을|병|From|To|Cc|Bcc|보낸[ \\t]*사람|받는[ \\t]*사람)[ \\t]*[:：][ \\t]*${LOOSE}(?=[ \\t]*(?:[(<,/|]|$|\\r|\\n))`,
      'gm'
    ),
    (m) => {
      if (looseName(m[1])) push('KR_NAME_LABEL', m[1], at(m, m[1]), 'high', 93);
    }
  );

  // 14. 이메일 주소 앞 이름과 편지 끝 인사: "성춘향 <a@b.com>", "변사또 드림"
  each(new RegExp(`(?<![가-힣A-Za-z0-9])([가-힣]{2,4})(?=[ \\t]*<[^<>\\s@]+@)`, 'g'), (m) => {
    if (looseName(m[1])) push('KR_NAME_LABEL', m[1], m.index, 'high', 93);
  });
  each(/^[ \t]*([가-힣]{2,4})[ \t]*(?:드림|올림|배상|拜上)[ \t]*$/gm, (m) => {
    if (looseName(m[1])) push('KR_NAME_LABEL', m[1], at(m, m[1]), 'high', 93);
  });

  // 15. 줄 끝의 자격·역할 + 이름: "입회인 공인노무사 피종현"
  each(
    /(?:공인노무사|노무사|변호사|법무사|세무사|회계사|입회인|참관인|대리인|증인|위원장|위원|간사|서기)[ \t]+([가-힣]{3})[ \t]*$/gm,
    (m) => {
      if (looseName(m[1])) push('KR_NAME_LABEL', m[1], at(m, m[1]), 'high', 93);
    }
  );

  // 16. 이름 뒤 국적 괄호: "소피아(필리핀 국적)"
  each(/(?<![가-힣A-Za-z0-9])([가-힣]{2,6})(?=[ \t]*\([ \t]*[가-힣]{2,8}[ \t]*국적)/g, (m) => {
    if (!isCommonWord(m[1])) push('KR_NAME_FOREIGN', m[1], m.index, 'high', 92);
  });

  // 17. 통화에서 자기 이름을 대는 말: "소지섭인데요", "나윤호입니다", "금보라라고 합니다"
  each(
    new RegExp(
      `(?<![가-힣A-Za-z0-9])([가-힣]{3})(?=(?:입니다|인데요|이라고[ \\t]?합니다|라고[ \\t]?합니다|이에요|예요|이라고요|라고요)${SUP_BOUNDARY})`,
      'g'
    ),
    (m) => {
      // "한국인입니다", "조합원입니다" 같은 말과 가르기 위해, 같은 줄 앞쪽에 자기를 가리키는 말이 있을 때만 본다
      if (/[인원자사생직부민님]$/.test(m[1]) || !isName(m[1])) return;
      const lineStart = text.lastIndexOf('\n', m.index) + 1;
      const before = text.slice(Math.max(lineStart, m.index - 60), m.index);
      if (!/(?:^|[\s,.\]])(?:저|전|제가|저는|제[ \t]*이름은|이름은|여보세요|안녕하세요|안녕하십니까)(?:[\s,.]|$)/.test(before)) return;
      push('KR_NAME_INTRO', m[1], m.index, 'high', 92);
    }
  );

  // 18. 붙여 쓴 상호 표지: "남원물산㈜", "다도해수산(주)"
  each(/(?<![가-힣A-Za-z0-9])([가-힣A-Za-z0-9·&]{2,15}(?:㈜|\(주\)|\(유\)))(?=[\s,.)|/]|$)/g, (m) => {
    push('KR_COMPANY_NAME', m[1], m.index, 'high', 91);
  });

  // 19. 괄호 지역번호 전화와 말로 읽은 휴대폰 번호: "02)555-0199", "공일공 구구팔팔 칠칠육육"
  each(/(?<![\d(])\(?0\d{1,2}\)[ \t]?\d{3,4}[-. ]?\d{4}(?!\d)/g, (m) => {
    push('KR_LANDLINE', m[0], m.index, 'medium', 92);
  });
  each(/공일[공일육칠팔구](?:[ \t]?[공영일이삼사오육칠팔구]){7,8}(?![공영일이삼사오육칠팔구])/g, (m) => {
    push('KR_MOBILE', m[0], m.index, 'high', 92);
  });

  // 20. "1992. 11. 30.생" 꼴 생년월일
  each(
    /((?:19|20)\d{2}[ \t]*[.\-/년][ \t]*\d{1,2}[ \t]*[.\-/월][ \t]*\d{1,2}[ \t]*(?:일|\.)?)[ \t]*생(?![가-힣])/g,
    (m) => push('KR_BIRTHDATE', m[1].trim(), m.index, 'high', 94)
  );

  // 21. 직함·역할 뒤 이름과 드문 성씨: "운영팀장 옥동자는", "동료 근로자 용준형을", "반장 가인영의",
  //     "판사 길소망", "감사 판수호 690111-…", "환자명 여순덕 (F/71)", "담당간호사 RN 옹서현", "진술인: 경태윤"
  //     엔진은 "팀장" 앞에 다른 글자가 붙으면("운영팀장") 직함으로 보지 않고, 성씨 목록에 없는 성(용·가·부·예·경·피·은 등)은 받지 않는다.
  each(
    new RegExp(
      `(?:${titles}|${ROLE_WORDS}|직원|사원|근로자)[ \\t]+(?:(?:R[1-4]|RN|Dr\\.?|Prof\\.?)[ \\t]+)?([가-힣]{3})(?=(?:은|는|이|가|을|를|의|에게|한테|와|과|도|께|께서|이며|이고)?${SUP_BOUNDARY})`,
      'g'
    ),
    (m) => {
      const name = m[1];
      if (isCommonWord(name) || isCommonWord(name.slice(0, 2))) return;
      if (strongName(name)) push('KR_NAME_TITLE', name, at(m, name), 'high', 92);
    }
  );
  //     쌍점·세로줄 뒤는 설명 글이 올 수도 있어서("강사: 지자체 사건은 …") 이름 뒤가 줄 끝·괄호·빗금·쉼표일 때만 본다
  each(
    new RegExp(
      `(?:${titles}|${ROLE_WORDS}|직원|사원|근로자)[ \\t]*[:：|][ \\t]*(?:(?:R[1-4]|RN|Dr\\.?|Prof\\.?)[ \\t]+)?([가-힣]{3})(?=[ \\t]*(?:[(/,|]|$)|[ \\t]{2,})`,
      'gm'
    ),
    (m) => {
      const name = m[1];
      if (isCommonWord(name) || isCommonWord(name.slice(0, 2))) return;
      if (strongName(name)) push('KR_NAME_TITLE', name, at(m, name), 'high', 92);
    }
  );
  // 21-2. 영문 직함 약어 뒤 한글 이름: "Dr. 편강민", "RN 옹서현"
  each(new RegExp(`(?<![A-Za-z])(?:Dr|Prof|RN|R[1-4])\\.?[ \\t]+([가-힣]{3})(?=${SUP_BOUNDARY})`, 'g'), (m) => {
    if (strongName(m[1])) push('KR_NAME_TITLE', m[1], at(m, m[1]), 'high', 92);
  });

  // 22. 법인 표지 + 법인 이름: "의료법인 삼호의료재단 삼호중앙병원"에서 병원 이름만 가려지고 법인 이름이 남던 것
  each(
    /(?<![가-힣])((?:의료법인|사회복지법인|학교법인|재단법인|사단법인|특수법인)[ \t]*[가-힣A-Za-z·]{2,15})(?=[\s,.)(|/]|$)/g,
    (m) => push('KR_MEDICAL_FOUNDATION', m[1], m.index, 'high', 91)
  );

  // 23. 시·군·구로 시작하는 도로명 주소 (광역 시·도 이름이 빠진 꼴): "나주시 그린로 20, 305동 804호"
  each(
    /(?<![가-힣A-Za-z0-9])((?:[가-힣]{1,5}(?:시|군|구)[ \t]+){1,3}(?:[가-힣0-9]{1,8}(?:읍|면|동|리)[ \t]+)?[가-힣0-9]{1,12}(?:로|길)[ \t]?\d{1,4}(?:번길[ \t]?\d{1,4})?(?:-\d{1,4})?)(?![0-9가-힣])/g,
    (m) => push('KR_ROAD_ADDRESS', m[1], m.index, 'high', 60)
  );

  // 24. 의사·약사 등 면허번호: "면허번호 제 98765 호"
  each(/면허[ \t]*번호[ \t]*[:：]?[ \t]*(?:제[ \t]*)?(\d{4,7})(?!\d)/g, (m) => {
    push('KR_LICENSE_NO', m[1], at(m, m[1]), 'medium', 92);
  });

  // ───────────── v2.3 보강 ─────────────

  // 25. 이름 바로 뒤 주민번호: "감준서(990101-1234568)", "감사 판수호 690111-*******"
  each(/(?<![가-힣A-Za-z0-9])([가-힣]{2,4})(?=[ \t]*[(:：]?[ \t]*\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[ \t]*[-–][ \t]*[1-8*])/g, (m) => {
    if (isCommonWord(m[1])) return;
    if (isName(m[1]) || rareName(m[1])) push('KR_NAME_RRN', m[1], m.index, 'high', 93);
  });

  // 26. 뒷자리를 모두 별표로 가린 주민번호: "780304-*******" (앞 여섯 자리가 생년월일이라 가린다)
  each(/(?<!\d)(\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[ \t]*[-–][ \t]*[*•●○xX#＊]{6,7})(?![0-9*•●○xX#＊])/g, (m) => {
    push('KR_RRN_CONTEXT', m[1], m.index, 'critical', 98);
  });

  // 27. 부서 뒤 이름: "영업1팀 팽주원 → 광주지점", "기획팀 온유진 (의원면직)", "총무팀 견우진 대리"
  //     "제목과 소제목·FAQ"처럼 조사 "과"로 끝난 말을 부서로 잘못 보지 않게, 끝말이 부·과·실이면 화살표·괄호·직함이 뒤따를 때만 본다
  each(
    new RegExp(
      `(?<![가-힣A-Za-z0-9])[가-힣A-Za-z0-9]{2,8}(팀|부|과|실|본부|지점|센터|파트|병동)[ \\t]+([가-힣]{3})(?=([ \\t]*(?:→|->|\\())|[ \\t]*(?:,|·|/|$)|[ \\t]+(?:${titles}|조합원|대의원)(?:님)?[가-힣]{0,5}${SUP_BOUNDARY})`,
      'gm'
    ),
    (m) => {
      const name = m[2];
      const weakDept = /^(?:부|과|실)$/.test(m[1]);
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 6);
      if (weakDept && /^[ \t]*(?:,|·|\/|$)/.test(after)) return;
      if (isCommonWord(name) || isCommonWord(name.slice(0, 2)) || isCommonWord(name.slice(1))) return;
      if (strongName(name)) push('KR_NAME_DEPT', name, at(m, name), 'high', 92);
    }
  );

  // 28. 거래내역 적요의 이름: "| 이체 마동희 |", "타행이체 금나연"
  each(
    /(?:타행이체|당행이체|인터넷이체|모바일이체|자동이체|이체|송금|입금|출금|대체|CMS)[ \t]+([가-힣]{3})(?=[ \t]*(?:\||$))/gm,
    (m) => {
      if (isCommonWord(m[1]) || isCommonWord(m[1].slice(0, 2))) return;
      if (strongName(m[1])) push('KR_NAME_BANKMEMO', m[1], at(m, m[1]), 'high', 92);
    }
  );

  // 29. 가족 표시 뒤 이름: "가족 : 부 국영길, 모 편미숙"
  each(
    /(?:^|[\s,:：(/])(?:부|모|처|남편|아내|자|녀|장남|차남|장녀|차녀|조부|조모)[ \t]+([가-힣]{3})(?=[ \t]*(?:[,)(/]|$))/gm,
    (m) => {
      if (isCommonWord(m[1]) || LOOSE_NAME_STOP.test(m[1])) return;
      if (isName(m[1]) || rareName(m[1])) push('KR_NAME_FAMILY', m[1], at(m, m[1]), 'high', 92);
    }
  );

  // 30. 복성 이름: "제갈윤도 이를 확인", "독고현(품질)" — 제갈·남궁·황보·독고로 시작하는 낱말은 이름 말고는 드물다
  each(new RegExp(`(?<![가-힣A-Za-z0-9])((?:제갈|남궁|황보|독고)[가-힣]{1,2})(?=${SUP_BOUNDARY})`, 'g'), (m) => {
    let name = m[1];
    // 네 글자의 끝이 조사 글자면 세 글자 이름 + 조사로 본다 ("제갈윤도" → "제갈윤" + "도")
    if (name.length === 4 && /[은는이가을를의도와과만에]$/.test(name)) name = name.slice(0, 3);
    if (name.length === 3 && /[은는이가을를의에]$/.test(name)) return;
    // "황보건설"처럼 뒤가 흔한 낱말이면 사람 이름이 아니다
    if (isCommonWord(name.slice(2)) || NON_NAME_FINAL.test(name)) return;
    if (/^(?:건설|산업|전자|물산|상사|테크|개발|기업|그룹|병원|의원|약국|학원|식당|마트|토건|건업|전기|통신)$/.test(name.slice(2))) return;
    push('KR_NAME_DOUBLE', name, m.index, 'high', 91);
  });

  // 31. 영문 호칭 뒤 이름: "Dear Mr. Rahman,", "Ms. Seo Yuna"
  each(/(?<![A-Za-z])(?:Mr|Ms|Mrs|Miss|Mx)\.?[ \t]+([A-Z][a-zA-Z'’-]+(?:[ \t]+[A-Z][a-zA-Z'’-]+){0,2})(?![A-Za-z])/g, (m) => {
    const v = m[1].trim();
    if (LATIN_NOT_NAME.test(v) || LATIN_FIELD_WORD.test(v)) return;
    push('KR_NAME_LATIN', v, at(m, m[1]), 'high', 92);
  });

  // 32. 카드번호: 네 자리씩 네 묶음, 또는 "카드번호" 라벨 뒤 15~16자리
  each(/(?<![\d-])(\d{4}[- ]\d{4}[- ]\d{4}[- ]\d{4})(?![\d-])/g, (m) => {
    if (/^(\d)\1{3}[- ]\1{4}[- ]\1{4}[- ]\1{4}$/.test(m[1])) return;
    push('KR_CARD_NUMBER', m[1], m.index, 'high', 96);
  });
  each(/(?:카드[ \t]*번호|card[ \t]*(?:no\.?|number))[ \t]*[:：]?[ \t]*(\d{4}[- ]?\d{6}[- ]?\d{5}|\d{15,16})(?!\d)/gi, (m) => {
    push('KR_CARD_NUMBER', m[1], at(m, m[1]), 'high', 96);
  });

  // 33. 여권번호 (외국 여권·새 한국 여권 포함): "여권번호 E12345678", "여권 M4567A123"
  each(
    /(?:여권[ \t]*번호|여권|Passport(?:[ \t]*(?:No\.?|Number))?)[ \t]*[:：#]?[ \t]*([A-Z]{1,2}\d{7,8}|[A-Z]\d{3}[A-Z]\d{4})(?![A-Za-z0-9])/g,
    (m) => push('KR_PASSPORT', m[1], at(m, m[1]), 'high', 95)
  );

  // 34. 사업장관리번호·사업개시번호: "사업장관리번호 410-86-54321-0"
  each(
    /(?:사업장[ \t]*관리[ \t]*번호|사업[ \t]*개시[ \t]*번호|(?:고용|산재)보험[ \t]*(?:사업장[ \t]*)?(?:관리[ \t]*)?번호)[ \t]*[:：|]?[ \t]*(\d{3}[- ]?\d{2}[- ]?\d{5}[- ]?\d)(?!\d)/g,
    (m) => push('KR_EI_WORKPLACE_NO', m[1], at(m, m[1]), 'high', 99)
  );

  // 35. 사번 (쌍점 없이, 세로줄로 나눈 꼴 포함): "사번 | 20190457", "사원번호 A-1023"
  each(/(?<![가-힣])(?:사번|사원번호|직원번호|교번)[ \t]*(?:[:：|=][ \t]*|[ \t]+)([A-Za-z0-9][A-Za-z0-9-]{3,19})(?![A-Za-z0-9-])/g, (m) => {
    if ((m[1].match(/\d/g) ?? []).length < 3) return;
    push('KR_EMPLOYEE_NO', m[1], at(m, m[1]), 'high', 91);
  });

  // 36. 환자 등록번호: "등록번호 12345678" (사업자등록번호처럼 줄표가 든 번호는 해당 규칙이 잡는다)
  each(/(?<![가-힣])(?:환자[ \t]*등록번호|등록번호|병록번호|차트번호|환자번호)[ \t]*[:：]?[ \t]*(\d{6,10})(?![\d-])/g, (m) => {
    push('KR_MEDICAL_RECORD_NO', m[1], at(m, m[1]), 'high', 91);
  });

  // 37. 가운데 한글이 낀 접수번호: "접수번호 2026-진정-004512"
  each(
    /(?:접수[ \t]*번호|민원[ \t]*번호|진정[ \t]*번호|사건[ \t]*번호)[ \t]*[:：#]?[ \t]*((?:제[ \t]?)?\d{4}[-‐–][가-힣A-Za-z]{1,6}[-‐–]\d{3,8}(?:[ \t]*호)?)/g,
    (m) => push('KR_PETITION_RECEIPT_NO', m[1], at(m, m[1]), 'medium', 97)
  );

  // 38. 상호 라벨: "업체명: 대성농산 영농조합법인 / 전화번호", "사업장명 무등산푸드빌 / 대표자 …"
  //     쌍점 없이 띄어 쓴 꼴은 서식 칸일 때(빗금·세로줄·넓은 띄어쓰기가 뒤따를 때)만 본다.
  //     ("상호"는 "상호 간"처럼 다른 뜻으로도 쓰여서 쌍점·세로줄이 있을 때만 본다)
  {
    const VALUE = `([가-힣A-Za-z0-9()㈜·&-]+(?:[ \\t][가-힣A-Za-z0-9()㈜·&-]+){0,3}?)`;
    const accept = (m: RegExpExecArray) => {
      const v = m[1].trim();
      if (v.length < 2 || v.length > 30) return;
      if (/^(?:없음|미정|해당없음|동일|상동|변경|기재|기입|미기재|입력|확인|표시|공개)$/.test(v) || isCommonWord(v)) return;
      if (/^(?:및|또는|등|과|와|이나|혹은)(?:[ \t]|$)/.test(v)) return;
      // 칸에 문장이 들어 있으면 상호가 아니다 ("없이도 쓰지 않습니다")
      if (/(?:니다|한다|된다|않음|없음|있음|하지|않|없이|입니다|이다)(?:[ \t]|$)/.test(v)) return;
      if ((v.match(/\(/g) ?? []).length !== (v.match(/\)/g) ?? []).length) return;
      push('KR_COMPANY_LABEL', v, at(m, m[1]), 'high', 96);
    };
    each(
      new RegExp(
        `(?<![가-힣])(?:사업장명|사업체명|업체명|법인명|회사명|기관명|상호명|상호)(?:[ \\t]*\\([^)\\r\\n]{1,20}\\))?[ \\t]*[:：|][ \\t]*${VALUE}(?=[ \\t]*(?:\\/|\\||,|$)|[ \\t]{2,})`,
        'gm'
      ),
      accept
    );
    each(
      new RegExp(
        `(?<![가-힣])(?:사업장명|사업체명|업체명|법인명|회사명|기관명|상호명)[ \\t]+${VALUE}(?=[ \\t]*(?:\\/|\\|)|[ \\t]{2,})`,
        'g'
      ),
      accept
    );
  }

  // 39. 뒤에 붙는 회사 표지: "한빛정공 주식회사 대표이사 길영민" (엔진은 "주식회사 대표이사"를 상호로 잘못 잡았다)
  each(
    new RegExp(
      `(?<![가-힣A-Za-z0-9])([가-힣A-Za-z0-9·&]{2,15}[ \\t]?(?:주식회사|유한회사|유한책임회사|합자회사))(?=[ \\t]+(?:${titles}|귀중|귀하|본사|본점|공장)|[ \\t]*(?:[,.)]|$))`,
      'gm'
    ),
    (m) => {
      const body = m[1].replace(/[ \t]?(?:주식회사|유한회사|유한책임회사|합자회사)$/, '');
      if (/^(?:신청인|피신청인|진정인|피진정인|고소인|피고소인|원고|피고|채권자|채무자|사용자|근로자|의뢰인|상대방|회사|당사|귀사|본사|소속|상호|법인|법인명|사업장|사업주|대표|대표자|수신|발신|참조|위|상기|해당|동)$/.test(body)) return;
      if (isCommonWord(body)) return;
      push('KR_COMPANY_NAME', m[1], m.index, 'high', 91);
    }
  );

  // 40. 표지 없는 상호: 앞에 "협력업체·거래처" 같은 말이 있거나 바로 뒤에 직함이 올 때만 본다
  //     "협력업체 유성테크 소장", "동방기전 설비보전팀"
  {
    const acceptCompany = (v: string): boolean => {
      const prefix = v.replace(new RegExp(`${COMPANY_SUFFIX}$`), '');
      if (prefix.length < 2 || prefix === v) return false;
      // 앞말이 지역 이름인 상호가 많아서("유성테크", "광산건설") 앞말이 흔한 낱말인지는 보지 않는다
      return !COMPANY_GENERIC_PREFIX.test(prefix) && !isCommonWord(v);
    };
    each(
      new RegExp(
        `(?:협력업체|하청업체|하도급업체|원청업체|원청사|원청|도급업체|수급업체|용역업체|파견업체|거래처|시공사|발주처|납품업체|소속[ \\t]*업체|사내하청)[ \\t]+([가-힣A-Za-z0-9]{2,10}${COMPANY_SUFFIX})(?=(?:은|는|이|가|을|를|의|에|에서|와|과|도)?${SUP_BOUNDARY})`,
        'g'
      ),
      (m) => {
        if (acceptCompany(m[1])) push('KR_COMPANY_NAME', m[1], at(m, m[1]), 'high', 90);
      }
    );
    each(
      new RegExp(
        `(?<![가-힣A-Za-z0-9])([가-힣A-Za-z0-9]{2,10}${COMPANY_SUFFIX})(?=[ \\t]+(?:대표이사|대표|사장|회장|이사|소장|공장장|현장소장|부장|차장|과장|팀장|직원|소속)(?:님)?[가-힣]{0,3}${SUP_BOUNDARY})`,
        'g'
      ),
      (m) => {
        if (acceptCompany(m[1])) push('KR_COMPANY_NAME', m[1], m.index, 'high', 90);
      }
    );
  }

  // 41. 시설 이름: "은빛사랑요양원이고", "해맑은어린이집"
  each(
    new RegExp(
      `(?<![가-힣A-Za-z0-9])([가-힣A-Za-z0-9]{2,12}(?:요양원|어린이집|유치원|복지관|요양센터|주간보호센터|지역아동센터|학원|약국))(?=(?:은|는|이|가|을|를|의|에|에서|와|과|도|이고|이며|입니다)?${SUP_BOUNDARY})`,
      'g'
    ),
    (m) => {
      const prefix = m[1].replace(/(?:요양원|어린이집|유치원|복지관|요양센터|주간보호센터|지역아동센터|학원|약국)$/, '');
      if (prefix.length < 2 || FACILITY_GENERIC_PREFIX.test(prefix) || isCommonWord(prefix)) return;
      push('KR_COMPANY_NAME', m[1], m.index, 'high', 60);
    }
  );

  // 42. 말과 숫자가 섞인 휴대폰 번호: "공일공-3333-7777"
  each(/공일[공일육칠팔구][-. ]?\d{3,4}[-. ]?\d{4}(?!\d)/g, (m) => push('KR_MOBILE', m[0], m.index, 'high', 92));

  // 11. 영문 상호
  each(LATIN_COMPANY_RE, (m) => {
    const v = m[1].trim();
    if (v.split(/\s+/).length < 2) return;
    push('KR_COMPANY_NAME', v, m.index + m[0].indexOf(m[1]), 'high', 91);
  });

  return spans;
}

/**
 * 주소 뒷부분 잇기: 엔진이 "상무대로 904"까지만 잡고 "번길 12-3 (쌍촌동) 무등아파트 101동 1502호"를
 * 남겨 두던 것을 이어 붙인다. 새 끝 위치를 돌려준다.
 */
const ADDRESS_TAILS: RegExp[] = [
  /^번?길[ \t]*\d{1,4}(?:-\d{1,4})?/,
  /^(?:-\d{1,4})/,
  /^[ \t]*,?[ \t]*\([가-힣0-9]{1,8}(?:동|가|리|읍|면)(?:[ \t]*,[ \t]*[가-힣A-Za-z0-9 ]{2,20})?\)/,
  /^[ \t]*,?[ \t]*[가-힣A-Za-z0-9]{2,15}(?:아파트|빌라|오피스텔|타워|빌딩|맨션|주택|타운|캐슬|파크|팰리스|하이츠|푸르지오|자이|래미안|힐스테이트|더샵|이편한세상|e편한세상|아이파크|상가|프라자|플라자|스퀘어|지식산업센터)/,
  /^[ \t]*,?[ \t]*(?:제[ \t]?)?(?:\d{1,4}|[A-Za-z가나다라])[ \t]?동(?![가-힣])/,
  /^[ \t]*,?[ \t]*(?:지하[ \t]?)?\d{1,3}[ \t]?층(?![가-힣])/,
  /^[ \t]*,?[ \t]*(?:제[ \t]?)?[A-Za-z]?\d{1,5}(?:-\d{1,4})?[ \t]?호(?![가-힣])/
];

export function extendAddressEnd(text: string, end: number): number {
  let cur = end;
  for (let guard = 0; guard < 8; guard += 1) {
    const rest = text.slice(cur, cur + 60);
    let advanced = false;
    for (const re of ADDRESS_TAILS) {
      const m = rest.match(re);
      if (m && m[0].length > 0) {
        cur += m[0].length;
        advanced = true;
        break;
      }
    }
    if (!advanced) break;
  }
  return cur;
}
