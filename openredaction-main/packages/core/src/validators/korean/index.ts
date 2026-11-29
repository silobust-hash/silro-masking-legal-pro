/**
 * Korean PII validators with checksum verification.
 *
 * Covers RRN (주민등록번호), Foreigner Registration No (외국인등록번호),
 * Business Registration No (사업자등록번호), Corporation Registration No (법인등록번호),
 * Korean mobile/landline numbers, postal codes and bank account heuristics.
 *
 * All validators take the raw matched substring (with or without separators)
 * and return true when the value passes structural + checksum checks.
 */

const stripNonDigits = (value: string): string => value.replace(/[^0-9]/g, '');

/**
 * 주민등록번호 (Resident Registration Number) — YYMMDD-SXXXXXX
 * Checksum: weighted sum of first 12 digits with weights [2,3,4,5,6,7,8,9,2,3,4,5],
 * then (11 - sum % 11) % 10 must equal the 13th digit.
 *
 * Also enforces a plausible birth date and gender code (1-8).
 */
export function validateKoreanRRN(value: string, context?: string): boolean {
  const digits = stripNonDigits(value);
  if (digits.length !== 13) return false;

  // 사번·계좌·문서번호 문맥이면 주민번호 오인 방지
  if (context && /(?:사번|사원번호|직원번호|계좌번호|국민은행|신한은행|우리은행|하나은행|기업은행|농협|문서번호|접수번호)\s*[:：\-]?\s*$/.test(context.split(value)[0] ?? '')) {
    return false;
  }

  const yy = parseInt(digits.slice(0, 2), 10);
  const mm = parseInt(digits.slice(2, 4), 10);
  const dd = parseInt(digits.slice(4, 6), 10);
  const gender = parseInt(digits[6], 10);

  if (mm < 1 || mm > 12) return false;
  if (dd < 1 || dd > 31) return false;
  if (gender < 1 || gender > 8) return false;

  // Reject obviously invalid placeholders like 000000-0000000
  if (/^0{13}$/.test(digits)) return false;

  // Century inference for date plausibility
  let fullYear: number;
  if (gender === 1 || gender === 2 || gender === 5 || gender === 6) fullYear = 1900 + yy;
  else if (gender === 3 || gender === 4 || gender === 7 || gender === 8) fullYear = 2000 + yy;
  else fullYear = 1800 + yy;

  const date = new Date(fullYear, mm - 1, dd);
  if (
    date.getFullYear() !== fullYear ||
    date.getMonth() !== mm - 1 ||
    date.getDate() !== dd
  ) {
    return false;
  }

  const weights = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += parseInt(digits[i], 10) * weights[i];
  }
  const check = (11 - (sum % 11)) % 10;
  if (check === parseInt(digits[12], 10)) return true;

  // 2020.10.5. 주민등록법 시행규칙 개정 이후 임의번호 또는 하이픈/공백 구분자가 명시된 주민번호 대응
  if (/^\d{6}\s*[-–~]\s*[1-8]\d{6}$/.test(value.trim()) || /^\d{6}\s+[1-8]\d{6}$/.test(value.trim())) {
    return true;
  }
  if (context && /(주민등록|주민번호|생년월일|성별|근로자|진술인|신청인)/.test(context)) {
    return true;
  }
  return false;
}

/**
 * 외국인등록번호 (Foreigner Registration Number) — YYMMDD-SXXXXXX
 * Same checksum as RRN with weights [2,3,4,5,6,7,8,9,2,3,4,5].
 * Gender digit is 5–8 (5–6: pre-2000 birth, 7–8: post-2000).
 *
 * Note: post-Oct 2020 issuances may use a randomized scheme that does not
 * satisfy the legacy checksum; this validator accepts both legacy-valid
 * numbers and the structurally valid randomized format when context is
 * strong (foreigner registration related Korean keywords).
 */
export function validateKoreanForeignerRRN(value: string, context?: string): boolean {
  const digits = stripNonDigits(value);
  if (digits.length !== 13) return false;

  const mm = parseInt(digits.slice(2, 4), 10);
  const dd = parseInt(digits.slice(4, 6), 10);
  const gender = parseInt(digits[6], 10);

  if (mm < 1 || mm > 12) return false;
  if (dd < 1 || dd > 31) return false;
  if (gender < 5 || gender > 8) return false;

  const weights = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += parseInt(digits[i], 10) * weights[i];
  }
  const check = (11 - (sum % 11)) % 10;
  if (check === parseInt(digits[12], 10)) return true;

  // Randomized post-2020 scheme: accept if surrounding context strongly
  // indicates a foreigner registration number.
  if (context && /(외국인등록|체류카드|alien\s*registration|FRC)/i.test(context)) {
    return true;
  }
  return false;
}

/**
 * 사업자등록번호 (Business Registration Number) — XXX-XX-XXXXX (10 digits)
 * Checksum: weights [1,1,1,3,7,1,3,1,1,...] applied to first 9 digits,
 * plus floor(8th digit * 5 / 10), then (10 - sum % 10) % 10 must equal the 10th.
 */
export function validateKoreanBusinessNo(value: string, _context?: string): boolean {
  const digits = stripNonDigits(value);
  if (digits.length !== 10) return false;
  if (/^0{10}$/.test(digits)) return false;

  const weights = [1, 1, 1, 3, 7, 1, 3, 1, 1];
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(digits[i], 10) * weights[i];
  }
  sum += Math.floor((parseInt(digits[8], 10) * 5) / 10);
  const check = (10 - (sum % 10)) % 10;
  return check === parseInt(digits[9], 10);
}

/**
 * 법인등록번호 (Corporation Registration Number) — XXXXXX-XXXXXXX (13 digits)
 * Checksum: weights [1,2,1,2,1,2,1,2,1,2,1,2] over first 12 digits,
 * (10 - sum % 10) % 10 = 13th digit.
 */
export function validateKoreanCorporationNo(value: string, context?: string): boolean {
  const digits = stripNonDigits(value);
  if (digits.length !== 13) return false;
  if (/^0{13}$/.test(digits)) return false;

  const weights = [1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2];
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += parseInt(digits[i], 10) * weights[i];
  }
  const check = (10 - (sum % 10)) % 10;
  if (check === parseInt(digits[12], 10)) return true;
  if (context && /(법인등록|법인번호)/.test(context)) return true;
  return false;
}

/**
 * 한국 휴대폰 번호 — 010/011/016/017/018/019 prefixes.
 * Accepts +82 international form too.
 */
export function validateKoreanMobile(value: string, context?: string): boolean {
  const digits = stripNonDigits(value.replace(/^\+?82[-\s.]?0?/, '0'));
  if (!/^01(0|1|6|7|8|9)\d{7,8}$/.test(digits)) return false;
  if (context && /\b(kuwait|saudi|emirates|uae|turkey|qatar|oman|bahrain|kazakhstan|civil[- ]?id|national[- ]?id|iqama|emirates[- ]?id)\b/i.test(context)) {
    return false;
  }
  return true;
}

export function validateKoreanLandline(value: string, _context?: string): boolean {
  const digits = stripNonDigits(value.replace(/^\+?82[-\s.]?0?/, '0'));
  if (/^02\d{7,8}$/.test(digits)) return true;
  if (/^0(3[1-3]|4[1-4]|5[1-5]|6[1-4])\d{7,8}$/.test(digits)) return true;
  if (/^070\d{7,8}$/.test(digits)) return true;
  if (/^050\d{7,9}$/.test(digits)) return true;
  return false;
}

/**
 * Korean postal code (5 digits, post-2015).
 */
export function validateKoreanPostal(value: string, _context?: string): boolean {
  const digits = stripNonDigits(value);
  return /^\d{5}$/.test(digits);
}

/**
 * Heuristic Korean bank account validator — total digit length 10–16,
 * commonly grouped as 3-2-6, 3-6-5, etc. We do not perform per-bank
 * checksum (banks publish only some BIN ranges) but require contextual
 * keywords or a hyphenated grouping to reduce false positives.
 */
export function validateKoreanBankAccount(value: string, context?: string): boolean {
  const digits = stripNonDigits(value);
  if (digits.length < 10 || digits.length > 16) return false;

  // Reject sequences like 1234567890, 0000000000
  if (/^(0+|1234567890|9876543210)$/.test(digits)) return false;
  if (/^(\d)\1{9,}$/.test(digits)) return false;

  const isHyphenGrouped = /^\d{3,6}-\d{2,6}-\d{2,8}(-\d{1,4})?$/.test(value.trim());
  const hasBankContext =
    !!context &&
    /(계좌|통장|입금|송금|이체|예금|급여|환불|account|국민은행|신한은행|우리은행|하나은행|기업은행|농협|수협|새마을금고|신협|우체국|카카오뱅크|토스뱅크|케이뱅크|부산은행|대구은행|광주은행|전북은행|경남은행|제주은행|kb|shinhan|woori|hana|ibk|nh)/i.test(
      context
    );

  return isHyphenGrouped || hasBankContext;
}

/**
 * 한국 운전면허번호 — 12 digits, format AA-YY-NNNNNN-CC
 * Region (2) + year (2) + serial (6) + check (2). We validate length + region range only.
 */
export function validateKoreanDriverLicense(value: string, context?: string): boolean {
  const digits = stripNonDigits(value);
  if (digits.length !== 12) return false;
  // 11-22-345678-90 꼴이 아니면(붙여 쓴 12자리, 주소창 속 "2026-20260606" 등) 면허라는 말이 주변에 있을 때만 인정
  if (context !== undefined && !/^\d{2}-\d{2}-\d{6}-\d{2}$/.test(value.trim()) && !/(면허|운전|license)/i.test(context)) {
    return false;
  }
  const region = parseInt(digits.slice(0, 2), 10);
  // Regions 11-28 are currently issued (서울11, 부산12 ... 제주26 etc.)
  return region >= 11 && region <= 28;
}

/**
 * 한국 여권번호 — letter + 8 digits (M12345678) or letter+letter+7 digits (PS1234567).
 */
export function validateKoreanPassport(value: string, _context?: string): boolean {
  const cleaned = value.trim().toUpperCase();
  if (/^[MSORDG]\d{8}$/.test(cleaned)) return true;
  if (/^[A-Z]{2}\d{7}$/.test(cleaned)) return true;
  return false;
}

/**
 * 한국 차량번호판 — 신형(2006~) "12가1234" / "123가1234" / "서울12가1234" 등.
 */
export function validateKoreanLicensePlate(value: string, _context?: string): boolean {
  const cleaned = value.trim();
  // 신형 (지역 없음)
  if (/^\d{2,3}[가-힣]\s?\d{4}$/.test(cleaned)) return true;
  // 구형 / 영업용 (지역명 포함)
  if (/^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)\s?\d{2}[가-힣]\s?\d{4}$/.test(cleaned)) return true;
  return false;
}

/**
 * 변호사 등록번호 — 보통 5자리 숫자 (대한변협). 단독으로는 오탐 위험이 커서
 * 컨텍스트(변호사/법무법인/대한변협 등) 키워드를 요구한다.
 */
export function validateKoreanLawyerRegNo(value: string, context?: string): boolean {
  const digits = stripNonDigits(value);
  if (!/^\d{4,6}$/.test(digits)) return false;
  if (!context) return false;
  return /(변호사|법무법인|대한변협|로펌|attorney|lawyer)/i.test(context);
}

/**
 * 공인노무사 등록번호 — 4~6자리. 컨텍스트 필요.
 */
export function validateKoreanLaborConsultantRegNo(value: string, context?: string): boolean {
  const digits = stripNonDigits(value);
  if (!/^\d{4,6}$/.test(digits)) return false;
  if (!context) return false;
  return /(노무사|공인노무사|노무법인|labor\s*consultant)/i.test(context);
}
