import { describe, it, expect } from 'vitest';
import { OpenRedaction } from '../src/detector';
import {
  validateKoreanRRN,
  validateKoreanForeignerRRN,
  validateKoreanBusinessNo,
  validateKoreanCorporationNo,
  validateKoreanMobile,
  validateKoreanLandline,
  validateKoreanPostal,
  validateKoreanBankAccount,
  validateKoreanDriverLicense,
  validateKoreanPassport,
  validateKoreanLicensePlate,
  validateKoreanLawyerRegNo,
  validateKoreanLaborConsultantRegNo
} from '../src/validators/korean';
import {
  koreanPatterns,
  koreanPersonalPatterns,
  koreanFinancialPatterns,
  koreanAddressPatterns,
  koreanLegalLaborPatterns
} from '../src/patterns/korean';

describe('Korean validators', () => {
  describe('validateKoreanRRN', () => {
    it('accepts valid RRN with checksum', () => {
      // 901231-1234567 with valid check digit
      // Construct: 9012311234567 → calc check
      // For deterministic test, use known-valid: 800101-1234564 (check digit may vary)
      // Use a programmatically known-valid number
      const generateRRN = (front: string, gender: number): string => {
        const base = front + gender.toString();
        // 11 digits: front (6) + gender (1) + serial (4) — but RRN serial is 6 digits total post gender
        // Format: YYMMDD-SXXXXXX (6 + 1 + 6 = 13)
        const serial = '23456'; // 5 digits → total 12 with gender=1+5
        const partial = base + serial; // 12 chars
        const weights = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
        let sum = 0;
        for (let i = 0; i < 12; i++) sum += parseInt(partial[i], 10) * weights[i];
        const check = (11 - (sum % 11)) % 10;
        return partial + check.toString();
      };

      const rrn = generateRRN('900101', 1); // 1990-01-01 male
      expect(validateKoreanRRN(rrn)).toBe(true);
      expect(validateKoreanRRN(`${rrn.slice(0, 6)}-${rrn.slice(6)}`)).toBe(true);
    });

    it('rejects invalid checksum when written without separator or RRN context', () => {
      expect(validateKoreanRRN('9001011234567')).toBe(false);
    });

    it('accepts separator-formatted RRN without checksum (2020.10.5. 이후 임의번호 부여)', () => {
      // 주민등록법 시행규칙 제2조(2020.10.5. 개정) 이후 새로 부여·변경된 번호는 뒷자리 6자리가 임의번호라 검증번호가 맞지 않을 수 있다.
      expect(validateKoreanRRN('900101-1234567')).toBe(true);
    });

    it('rejects invalid date', () => {
      expect(validateKoreanRRN('901301-1234567')).toBe(false); // month 13
    });

    it('rejects all zeros', () => {
      expect(validateKoreanRRN('000000-0000000')).toBe(false);
    });

    it('rejects wrong length', () => {
      expect(validateKoreanRRN('123456')).toBe(false);
      expect(validateKoreanRRN('1234567890123456')).toBe(false);
    });
  });

  describe('validateKoreanBusinessNo', () => {
    it('accepts valid business numbers', () => {
      // 사업자번호 체크섬 계산 헬퍼
      const generateBN = (first9: string): string => {
        const weights = [1, 1, 1, 3, 7, 1, 3, 1, 1];
        let sum = 0;
        for (let i = 0; i < 9; i++) sum += parseInt(first9[i], 10) * weights[i];
        sum += Math.floor((parseInt(first9[8], 10) * 5) / 10);
        const check = (10 - (sum % 10)) % 10;
        return first9 + check.toString();
      };

      const bn = generateBN('123456789');
      expect(validateKoreanBusinessNo(bn)).toBe(true);
      expect(validateKoreanBusinessNo(`${bn.slice(0, 3)}-${bn.slice(3, 5)}-${bn.slice(5)}`)).toBe(true);
    });

    it('rejects invalid checksums', () => {
      expect(validateKoreanBusinessNo('123-45-67890')).toBe(false);
    });

    it('rejects wrong length', () => {
      expect(validateKoreanBusinessNo('1234567')).toBe(false);
    });
  });

  describe('validateKoreanCorporationNo', () => {
    it('accepts valid corporation numbers', () => {
      const generateCN = (first12: string): string => {
        const weights = [1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2];
        let sum = 0;
        for (let i = 0; i < 12; i++) sum += parseInt(first12[i], 10) * weights[i];
        const check = (10 - (sum % 10)) % 10;
        return first12 + check.toString();
      };

      const cn = generateCN('110111234567');
      expect(validateKoreanCorporationNo(cn)).toBe(true);
    });
  });

  describe('validateKoreanForeignerRRN', () => {
    it('accepts valid foreigner RRN', () => {
      const generate = (front: string, gender: number): string => {
        const partial = front + gender.toString() + '23456';
        const weights = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
        let sum = 0;
        for (let i = 0; i < 12; i++) sum += parseInt(partial[i], 10) * weights[i];
        const check = (11 - (sum % 11)) % 10;
        return partial + check.toString();
      };

      const fn = generate('900101', 5); // foreign male born pre-2000
      expect(validateKoreanForeignerRRN(fn)).toBe(true);
    });

    it('rejects gender code outside 5-8', () => {
      expect(validateKoreanForeignerRRN('900101-1234567')).toBe(false);
    });
  });

  describe('validateKoreanMobile', () => {
    it.each([
      ['010-1234-5678', true],
      ['01012345678', true],
      ['+82-10-1234-5678', true],
      ['010 1234 5678', true],
      ['011-123-4567', true],
      ['019-987-6543', true],
      ['02-1234-5678', false], // landline
      ['010-1234', false],
      ['010-12345-6789', false]
    ])('mobile(%s) → %s', (input, expected) => {
      expect(validateKoreanMobile(input)).toBe(expected);
    });
  });

  describe('validateKoreanLandline', () => {
    it.each([
      ['02-123-4567', true],
      ['02-1234-5678', true],
      ['031-123-4567', true],
      ['070-1234-5678', true],
      ['050-1234-5678', true],
      ['+82-2-1234-5678', true],
      ['010-1234-5678', false], // mobile, not landline
      ['09-1234', false]
    ])('landline(%s) → %s', (input, expected) => {
      expect(validateKoreanLandline(input)).toBe(expected);
    });
  });

  describe('validateKoreanPostal', () => {
    it('accepts 5-digit postal codes', () => {
      expect(validateKoreanPostal('06234')).toBe(true);
      expect(validateKoreanPostal('12345')).toBe(true);
    });
    it('rejects wrong length', () => {
      expect(validateKoreanPostal('1234')).toBe(false);
      expect(validateKoreanPostal('123456')).toBe(false);
    });
  });

  describe('validateKoreanBankAccount', () => {
    it('accepts hyphen-grouped account', () => {
      expect(validateKoreanBankAccount('1002-345-678901')).toBe(true);
    });
    it('accepts digits with bank context', () => {
      expect(validateKoreanBankAccount('110234567890', '신한은행 계좌')).toBe(true);
    });
    it('rejects without context or grouping', () => {
      expect(validateKoreanBankAccount('110234567890')).toBe(false);
    });
    it('rejects sequential or repeating digits', () => {
      expect(validateKoreanBankAccount('1234567890', '계좌')).toBe(false);
      expect(validateKoreanBankAccount('1111111111', '계좌')).toBe(false);
    });
  });

  describe('validateKoreanDriverLicense', () => {
    it('accepts valid 12-digit license', () => {
      expect(validateKoreanDriverLicense('11-12-345678-90')).toBe(true);
      expect(validateKoreanDriverLicense('282234567890')).toBe(true);
    });
    it('rejects invalid region', () => {
      expect(validateKoreanDriverLicense('99-12-345678-90')).toBe(false);
    });
  });

  describe('validateKoreanPassport', () => {
    it.each([
      ['M12345678', true],
      ['S98765432', true],
      ['PS1234567', true],
      ['m12345678', true],
      ['Z12345678', false],
      ['M1234', false]
    ])('passport(%s) → %s', (input, expected) => {
      expect(validateKoreanPassport(input)).toBe(expected);
    });
  });

  describe('validateKoreanLicensePlate', () => {
    it.each([
      ['12가1234', true],
      ['123가1234', true],
      ['서울12가1234', true],
      ['경기 12가 1234', true],
      ['ABC1234', false]
    ])('plate(%s) → %s', (input, expected) => {
      expect(validateKoreanLicensePlate(input)).toBe(expected);
    });
  });

  describe('validateKoreanLawyerRegNo & LaborConsultant', () => {
    it('requires lawyer context', () => {
      expect(validateKoreanLawyerRegNo('12345', '법무법인 김앤장 변호사 등록번호 12345')).toBe(true);
      expect(validateKoreanLawyerRegNo('12345', '직원번호')).toBe(false);
    });
    it('requires labor consultant context', () => {
      expect(validateKoreanLaborConsultantRegNo('12345', '한동노무법인 공인노무사 등록번호 12345')).toBe(true);
      expect(validateKoreanLaborConsultantRegNo('12345', '직원번호')).toBe(false);
    });
  });
});

describe('Korean pattern bundles', () => {
  it('exports four bundles + combined', () => {
    expect(koreanPersonalPatterns.length).toBeGreaterThan(0);
    expect(koreanFinancialPatterns.length).toBeGreaterThan(0);
    expect(koreanAddressPatterns.length).toBeGreaterThan(0);
    expect(koreanLegalLaborPatterns.length).toBeGreaterThan(0);
    expect(koreanPatterns.length).toBe(
      koreanPersonalPatterns.length +
        koreanFinancialPatterns.length +
        koreanAddressPatterns.length +
        koreanLegalLaborPatterns.length
    );
  });

  it('all patterns have KR_ type prefix', () => {
    for (const p of koreanPatterns) {
      expect(p.type).toMatch(/^KR_/);
    }
  });
});

describe('Korean integration with OpenRedaction', () => {
  it('detects Korean mobile number', async () => {
    const r = new OpenRedaction({
      categories: ['korean-personal'],
      redactionMode: 'placeholder'
    });
    const result = await r.detect('연락처 010-1234-5678 으로 주세요');
    const types = result.detections.map((d) => d.type);
    expect(types).toContain('KR_MOBILE');
  });

  it('detects business number with checksum validation', async () => {
    // Generate valid 사업자번호
    const generateBN = (first9: string): string => {
      const weights = [1, 1, 1, 3, 7, 1, 3, 1, 1];
      let sum = 0;
      for (let i = 0; i < 9; i++) sum += parseInt(first9[i], 10) * weights[i];
      sum += Math.floor((parseInt(first9[8], 10) * 5) / 10);
      const check = (10 - (sum % 10)) % 10;
      return `${first9.slice(0, 3)}-${first9.slice(3, 5)}-${first9.slice(5)}${check}`;
    };
    const bn = generateBN('123456789');

    const r = new OpenRedaction({
      categories: ['korean-financial'],
      redactionMode: 'placeholder'
    });
    const result = await r.detect(`사업자번호: ${bn}`);
    const types = result.detections.map((d) => d.type);
    expect(types).toContain('KR_BUSINESS_NO');
  });

  it('preserves Korean placeholders in token-replace mode', async () => {
    const r = new OpenRedaction({
      preset: 'kr-labor',
      redactionMode: 'token-replace',
      deterministic: true
    });
    const text = '근로자 김철수 (010-1234-5678) 의 임금 체불 사건';
    const result = await r.detect(text);

    // Same value should map to same placeholder (deterministic)
    const result2 = await r.detect(text);
    expect(result.redacted).toBe(result2.redacted);
  });

  it('handles 노무사 preset with all KR patterns', async () => {
    const r = new OpenRedaction({
      preset: '노무사',
      redactionMode: 'placeholder'
    });
    expect(r).toBeDefined();
  });

  it('handles 변호사 preset', async () => {
    const r = new OpenRedaction({
      preset: '변호사',
      redactionMode: 'placeholder'
    });
    expect(r).toBeDefined();
  });

  it('rejects invalid RRN even when matched by regex', async () => {
    const r = new OpenRedaction({
      categories: ['korean-personal'],
      redactionMode: 'placeholder'
    });
    // Invalid checksum, no separator, no RRN context
    const result = await r.detect('송장번호 9001011234567 입니다');
    const rrnDetected = result.detections.some((d) => d.type === 'KR_RRN');
    expect(rrnDetected).toBe(false);
  });

  it('masks a labeled, hyphenated RRN even when checksum fails (post-2020 임의번호)', async () => {
    const r = new OpenRedaction({
      categories: ['korean-personal'],
      redactionMode: 'placeholder'
    });
    const result = await r.detect('주민번호 111111-1111111 입니다');
    expect(result.detections.some((d) => d.type === 'KR_RRN')).toBe(true);
  });
});

describe('Korean new patterns (legal/medical citations)', () => {
  it('detects 행정해석 (KR_ADMIN_INTERPRETATION)', async () => {
    const r = new OpenRedaction({ preset: 'kr-lawyer' });
    const text = '노동부 행정해석(근로기준정책과-1234)에 따르면 통상임금에 포함된다.';
    const result = await r.detect(text);
    expect(result.detections.some(d => d.type === 'KR_ADMIN_INTERPRETATION')).toBe(true);
  });

  it('detects 대법원 판례 인용 (KR_SUPREME_COURT_CITATION)', async () => {
    const r = new OpenRedaction({ preset: 'kr-lawyer' });
    const text = '대법원 2020. 12. 23. 선고 2020다247190 판결에 따라 통상임금 산정 가능.';
    const result = await r.detect(text);
    expect(result.detections.some(d => d.type === 'KR_SUPREME_COURT_CITATION')).toBe(true);
  });

  it('detects 진료기록번호 (KR_MEDICAL_RECORD_NO)', async () => {
    const r = new OpenRedaction({ preset: 'kr-industrial-accident' });
    const text = '재해자 차트번호 P-2024-001234, 진단코드 S46.0.';
    const result = await r.detect(text);
    expect(result.detections.some(d => d.type === 'KR_MEDICAL_RECORD_NO')).toBe(true);
  });

  it('detects 진단코드 (KR_DIAGNOSIS_CODE) with medical context', async () => {
    const r = new OpenRedaction({ preset: 'kr-industrial-accident' });
    const text = '진단서상 상병명: 어깨 회전근개 파열, KCD 코드 S46.0';
    const result = await r.detect(text);
    expect(result.detections.some(d => d.type === 'KR_DIAGNOSIS_CODE')).toBe(true);
  });

  it('detects 산재청구번호 (KR_INSURANCE_CLAIM_NO)', async () => {
    const r = new OpenRedaction({ preset: 'kr-industrial-accident' });
    const text = '산재청구 24-1234 처리 완료.';
    const result = await r.detect(text);
    expect(result.detections.some(d => d.type === 'KR_INSURANCE_CLAIM_NO')).toBe(true);
  });

  it('detects 차량번호 (KR_VEHICLE_LICENSE_PLATE)', async () => {
    const r = new OpenRedaction({ preset: 'kr-industrial-accident' });
    const text = '통근재해 사고차량 서울 12가 3456.';
    const result = await r.detect(text);
    expect(result.detections.some(d => d.type === 'KR_VEHICLE_LICENSE_PLATE')).toBe(true);
  });

  it('still detects 지번주소 with a "○가" 동명 (KR_ROAD_ADDRESS)', async () => {
    const r = new OpenRedaction({ preset: 'kr-professional' });
    const result = await r.detect('주소: 서울 중구 을지로3가 123');
    expect(result.detections.some(d => d.type === 'KR_ROAD_ADDRESS' && d.value.includes('을지로3가'))).toBe(true);
  });

  it('does NOT detect 진단코드 without medical context (false positive guard)', async () => {
    const r = new OpenRedaction({ patterns: ['KR_DIAGNOSIS_CODE'] });
    const text = '제품 모델명 S46.0 출시 예정';
    const result = await r.detect(text);
    expect(result.detections.some(d => d.type === 'KR_DIAGNOSIS_CODE')).toBe(false);
  });
});

describe('Korean false positive regression (실무 시나리오)', () => {
  it('does NOT misdetect "이메일/임금을" as names', async () => {
    const r = new OpenRedaction({ preset: 'kr-workplace-harassment' });
    const text = '의뢰인의 이메일은 무엇이며 임금을 받았는지 확인 필요.';
    const result = await r.detect(text);
    const types = result.detections.map(d => d.type);
    // 일반 단어가 성명으로 잘못 매칭되면 안 됨
    expect(result.detections.find(d => d.type === 'KR_NAME_BARE' && d.value === '이메일')).toBeUndefined();
    expect(result.detections.find(d => d.type === 'KR_NAME_BARE' && d.value === '임금을')).toBeUndefined();
    expect(result.detections.find(d => d.type === 'KR_NAME_BARE' && d.value === '임금')).toBeUndefined();
  });

  it('captures clean 회사명 boundary (no 조사/종결어미 흡수)', async () => {
    const r = new OpenRedaction({ preset: 'kr-workplace-harassment' });
    const text = '근로자는\n주식회사 한동산업에서 직장내 괴롭힘을 당했습니다.';
    const result = await r.detect(text);
    const company = result.detections.find(d => d.type === 'KR_COMPANY_NAME');
    if (company) {
      // 조사·동사 어미가 흡수되면 안 됨
      expect(company.value).not.toContain('에서');
      expect(company.value).not.toContain('당했');
      expect(company.value).not.toContain('\n');
    }
  });

  it('does NOT misdetect example.com email in Korean legal context', async () => {
    const r = new OpenRedaction({ preset: 'kr-workplace-harassment' });
    const text = '의뢰인 이메일은 cs.kim@example.com 입니다.';
    const result = await r.detect(text);
    expect(result.detections.some(d => d.type === 'EMAIL' && d.value === 'cs.kim@example.com')).toBe(true);
  });

  it('does NOT misdetect Korean account as PHONE_UK', async () => {
    const r = new OpenRedaction({ preset: 'kr-unpaid-wage' });
    const text = '국민은행 계좌 110-123-456789로 임금을 입금받았습니다.';
    const result = await r.detect(text);
    // 한국 컨텍스트에서 영국 전화번호 오탐 금지
    expect(result.detections.some(d => d.type === 'PHONE_UK')).toBe(false);
  });

  it('detects passwords and account IDs (KR_PASSWORD, KR_ACCOUNT_ID)', async () => {
    const r = new OpenRedaction({ preset: 'kr-professional' });
    const text = '그룹웨어 아이디: hong_labor1, 초기 비밀번호: Qwer1234!@#, 도어락 번호: 2580*';
    const result = await r.detect(text);
    expect(result.detections.some(d => d.type === 'KR_ACCOUNT_ID' && d.value === 'hong_labor1')).toBe(true);
    expect(result.detections.some(d => d.type === 'KR_PASSWORD' && d.value === 'Qwer1234!@#')).toBe(true);
    expect(result.detections.some(d => d.type === 'KR_PASSWORD' && d.value === '2580*')).toBe(true);
  });

  it('detects business registration certificate fields (상호, 대표자, 등록번호)', async () => {
    const r = new OpenRedaction({ preset: 'kr-professional' });
    const text = '사업자등록증\n등록번호 : 220-81-62519\n상호(법인명) : 대성물류산업\n성명(대표자) : 이순신';
    const result = await r.detect(text);
    expect(result.detections.some(d => d.type === 'KR_BUSINESS_NO' || d.type === 'KR_BUSINESS_NO_CONTEXT')).toBe(true);
    expect(result.detections.some(d => d.type === 'KR_COMPANY_LABEL' && d.value.includes('대성물류산업'))).toBe(true);
    expect(result.detections.some(d => d.type === 'KR_REPRESENTATIVE_LABEL' && d.value === '이순신')).toBe(true);
  });
});

describe('공문 문서번호 (KR_OFFICIAL_DOC_NO / KR_OFFICIAL_DOC_NO_BARE / KR_PETITION_RECEIPT_NO)', () => {
  const docNoValues = async (preset: string, text: string) => {
    const r = new OpenRedaction({ preset: preset as 'kr-professional' });
    const result = await r.detect(text);
    return result.detections
      .filter(d => ['KR_OFFICIAL_DOC_NO', 'KR_OFFICIAL_DOC_NO_BARE', 'KR_GOVT_DOC_NO', 'KR_PETITION_RECEIPT_NO'].includes(d.type))
      .map(d => d.value);
  };

  it('detects 기안문 시행·접수 줄의 처리과명-일련번호', async () => {
    const values = await docNoValues('kr-professional', '시행  근로개선지도1과-12345 (2024. 5. 3.)  접수  총무팀-321 (2024. 5. 4.)');
    expect(values).toEqual(['근로개선지도1과-12345', '총무팀-321']);
  });

  it('detects 문서번호·공문번호 라벨 뒤 다양한 형식 (전각 하이픈·표·띄어쓴 라벨 포함)', async () => {
    expect(await docNoValues('kr-labor', '문서번호: 근로개선지도2과－4567')).toEqual(['근로개선지도2과－4567']);
    expect(await docNoValues('kr-labor', '| 문서번호 | 인사팀-2024-0123 |')).toEqual(['인사팀-2024-0123']);
    expect(await docNoValues('kr-labor', '문 서 번 호 : HD-2024-0123')).toEqual(['HD-2024-0123']);
    expect(await docNoValues('kr-labor', '공문번호 한동노무 제2024-0123호')).toEqual(['한동노무 제2024-0123호']);
    expect(await docNoValues('kr-labor', '문서번호 : 2024-0123')).toEqual(['2024-0123']);
  });

  it('detects 본문에 단독으로 나온 처리과명-일련번호와 제○○○○-○호', async () => {
    expect(await docNoValues('kr-labor-inspection', '귀 지청 근로개선지도2과-987호로 시정지시한 사항')).toEqual(['근로개선지도2과-987']);
    expect(await docNoValues('kr-labor-inspection', '근로복지공단 광주지역본부 보상부-2024-01234 공문')).toEqual(['보상부-2024-01234']);
    expect(await docNoValues('kr-labor-inspection', '한동노무 제2024-0123호 (2024. 10. 29.)')).toEqual(['제2024-0123호']);
  });

  it('masks only the number after a 노동관서 name (KR_GOVT_DOC_NO)', async () => {
    expect(await docNoValues('kr-labor', '광주지방고용노동청 2024-5678 진정사건')).toEqual(['2024-5678']);
    expect(await docNoValues('kr-labor', '고용노동부 2024년 10월 지침')).toEqual([]);
  });

  it('detects 민원·진정 접수번호', async () => {
    expect(await docNoValues('kr-labor', '접수번호: 1AA-2405-0123456')).toEqual(['1AA-2405-0123456']);
    expect(await docNoValues('kr-labor', '진정사건번호 2024-0012345')).toEqual(['2024-0012345']);
  });

  it('treats a 시행/관련-labeled 정책과 number as 문서번호 but keeps a bare citation as 행정해석', async () => {
    const r = new OpenRedaction({ preset: 'kr-professional' });
    const labeled = await r.detect('1. 관련: 근로기준정책과-5678(2024. 3. 2.)');
    expect(labeled.detections.map(d => d.type)).toEqual(['KR_OFFICIAL_DOC_NO']);
    const cited = await r.detect('행정해석(근로기준정책과-1234)을 참조');
    expect(cited.detections.map(d => d.type)).toEqual(['KR_ADMIN_INTERPRETATION']);
  });

  it('does NOT mask 고시·공고 번호, 날짜, 일반 문장 (false positive guard)', async () => {
    for (const text of [
      '고용노동부고시 제2023-44호에 따라 최저임금을 정한다.',
      '고용노동부 공고 제2024-123호',
      '2024. 1. 1.부터 시행한다.',
      '시행일자: 2024. 5. 3.',
      '관련 서류-2부 첨부',
      '정규직원-3명, 인사팀-2명 배치',
      '제1과-2 목차',
      '문서번호: 2024. 5. 3. 시행'
    ]) {
      expect(await docNoValues('kr-professional', text)).toEqual([]);
    }
  });
});
