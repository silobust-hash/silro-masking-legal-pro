/**
 * Compliance preset configurations
 */

import { OpenRedactionOptions, PresetName } from '../types';

/**
 * GDPR compliance preset - European Union data protection
 */
export const gdprPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  patterns: [
    'EMAIL',
    'NAME',
    'PHONE_UK',
    'PHONE_UK_MOBILE',
    'PHONE_INTERNATIONAL',
    'IPV4',
    'IPV6',
    'POSTCODE_UK',
    'ADDRESS_STREET',
    'NATIONAL_INSURANCE_UK',
    'NHS_NUMBER',
    'PASSPORT_UK',
    'DRIVING_LICENSE_UK',
    'IBAN',
    'CREDIT_CARD'
  ]
};

/**
 * HIPAA compliance preset - US healthcare data protection
 */
export const hipaaPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  patterns: [
    'EMAIL',
    'NAME',
    'SSN',
    'PHONE_US',
    'ZIP_CODE_US',
    'ADDRESS_STREET',
    'DATE_OF_BIRTH',
    'PASSPORT_US',
    'DRIVING_LICENSE_US',
    'CREDIT_CARD',
    'BANK_ACCOUNT_UK',
    'IPV4',
    'IPV6',
    'EMPLOYEE_ID'
  ]
};

/**
 * CCPA compliance preset - California consumer privacy
 */
export const ccpaPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  patterns: [
    'EMAIL',
    'NAME',
    'SSN',
    'PHONE_US',
    'ZIP_CODE_US',
    'ADDRESS_STREET',
    'IPV4',
    'IPV6',
    'CREDIT_CARD',
    'PASSPORT_US',
    'DRIVING_LICENSE_US',
    'USERNAME'
  ]
};

/**
 * Healthcare operations preset - provider-centric coverage
 */
export const healthcarePreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['personal', 'contact', 'healthcare', 'insurance', 'government']
};

/**
 * Healthcare research preset - clinical research and trials
 */
export const healthcareResearchPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['personal', 'contact', 'healthcare', 'insurance', 'government']
};

/**
 * Financial services preset - banking, trading, and payments
 */
export const financePreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['personal', 'contact', 'financial', 'government', 'network']
};

/**
 * Education preset - FERPA-style coverage for schools and universities
 */
export const educationPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['personal', 'contact', 'education', 'government', 'network']
};

/**
 * Transportation and logistics preset - fleet, shipping, and mobility
 */
export const transportLogisticsPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['personal', 'contact', 'transportation', 'logistics', 'vehicles', 'network']
};

/**
 * PCI-DSS oriented preset — cardholder data and common payment identifiers
 */
export const pciDssPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['personal', 'contact', 'financial', 'network']
};

/**
 * SOC 2 oriented preset — broad PII and credentials for trust services contexts
 */
export const soc2Preset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['personal', 'contact', 'financial', 'government', 'network', 'digital-identity']
};

/**
 * Korean PIPA (개인정보보호법) 준수 기본 프리셋.
 * 한국 신원·연락처·주소·금융·기업 식별자 + 영문 이메일/카드 포함.
 */
export const koreanPipaPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['korean', 'personal', 'contact', 'financial'],
  enableContextAnalysis: true,
  confidenceThreshold: 0.5
};

/**
 * 노무사 사무소 전용 프리셋.
 * 노동사건 보고서, 상담일지, 진정서, 의견서에 포함되는
 * 의뢰인·근로자·사용자 식별정보 + 임금·금액 + 사건번호.
 */
export const koreanLaborConsultantPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['korean', 'personal', 'contact', 'financial', 'hr'],
  patterns: [
    // 한국 신원
    'KR_RRN',
    'KR_RRN_CONTEXT',
    'KR_FOREIGNER_RRN',
    'KR_DRIVER_LICENSE',
    'KR_PASSPORT',
    'KR_MOBILE',
    'KR_LANDLINE',
    'KR_NAME',
    'KR_NAME_BARE',
    'KR_NAME_PREFIXED',
    'KR_REPRESENTATIVE_LABEL',
    'KR_PASSWORD',
    'KR_ACCOUNT_ID',
    // 한국 금융·기업
    'KR_BUSINESS_NO',
    'KR_BUSINESS_NO_CONTEXT',
    'KR_CORPORATION_NO',
    'KR_COMPANY_LABEL',
    'KR_BANK_ACCOUNT',
    'KR_VIRTUAL_ACCOUNT',
    'KR_HEALTH_INSURANCE_NO',
    'KR_PENSION_NO',
    // 한국 주소·차량
    'KR_ROAD_ADDRESS',
    'KR_DETAILED_ADDRESS',
    'KR_LICENSE_PLATE',
    'KR_POSTAL_CODE',
    // 노무·법률 특화
    'KR_LABOR_COMMISSION_CASE_NO',
    'KR_COURT_CASE_NO',
    'KR_PROSECUTION_CASE_NO',
    'KR_POLICE_CASE_NO',
    'KR_LABOR_CONSULTANT_REG_NO',
    'KR_LAW_FIRM_NAME',
    'KR_COMPANY_NAME',
    'KR_HOSPITAL_NAME',
    'KR_MEDICAL_FOUNDATION',
    'KR_UNION_NAME',
    'KR_SALARY_AMOUNT',
    'KR_EMPLOYMENT_CONTRACT_ID',
    'KR_CLIENT_CODE',
    'KR_GOVT_DOC_NO',
    'KR_OFFICIAL_DOC_NO',
    'KR_OFFICIAL_DOC_NO_BARE',
    'KR_PETITION_RECEIPT_NO',
    'KR_ADMIN_INTERPRETATION',
    'KR_SUPREME_COURT_CITATION',
    'KR_VEHICLE_LICENSE_PLATE',
    'KR_MEDICAL_RECORD_NO',
    'KR_DIAGNOSIS_CODE',
    'KR_INSURANCE_CLAIM_NO',
    // 영문 일반
    'EMAIL',
    'CREDIT_CARD'
  ],
  redactionMode: 'token-replace',
  deterministic: true,
  enableContextAnalysis: true,
  confidenceThreshold: 0.5
};

/**
 * 변호사 사무실 전용 프리셋.
 * 형사·민사·행정사건 서면, 의견서, 합의서, 화해권고결정 등에 포함되는
 * 의뢰인·당사자·증인 식별정보 + 사건번호 + 금액 + 법무법인.
 */
export const koreanLawyerPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['korean', 'personal', 'contact', 'financial', 'legal'],
  patterns: [
    // 한국 신원
    'KR_RRN',
    'KR_RRN_CONTEXT',
    'KR_FOREIGNER_RRN',
    'KR_DRIVER_LICENSE',
    'KR_PASSPORT',
    'KR_MOBILE',
    'KR_LANDLINE',
    'KR_NAME',
    'KR_NAME_BARE',
    'KR_NAME_PREFIXED',
    'KR_REPRESENTATIVE_LABEL',
    'KR_PASSWORD',
    'KR_ACCOUNT_ID',
    // 한국 금융·기업
    'KR_BUSINESS_NO',
    'KR_BUSINESS_NO_CONTEXT',
    'KR_CORPORATION_NO',
    'KR_COMPANY_LABEL',
    'KR_BANK_ACCOUNT',
    'KR_VIRTUAL_ACCOUNT',
    // 한국 주소·차량
    'KR_ROAD_ADDRESS',
    'KR_DETAILED_ADDRESS',
    'KR_LICENSE_PLATE',
    'KR_POSTAL_CODE',
    // 법률 특화
    'KR_COURT_CASE_NO',
    'KR_LABOR_COMMISSION_CASE_NO',
    'KR_PROSECUTION_CASE_NO',
    'KR_POLICE_CASE_NO',
    'KR_LAWYER_REG_NO',
    'KR_LAW_FIRM_NAME',
    'KR_COMPANY_NAME',
    'KR_HOSPITAL_NAME',
    'KR_MEDICAL_FOUNDATION',
    'KR_SALARY_AMOUNT',
    'KR_CLIENT_CODE',
    'KR_GOVT_DOC_NO',
    'KR_OFFICIAL_DOC_NO',
    'KR_OFFICIAL_DOC_NO_BARE',
    'KR_PETITION_RECEIPT_NO',
    'KR_ADMIN_INTERPRETATION',
    'KR_SUPREME_COURT_CITATION',
    'KR_VEHICLE_LICENSE_PLATE',
    'KR_MEDICAL_RECORD_NO',
    'KR_DIAGNOSIS_CODE',
    'KR_PRESCRIPTION_NO',
    'KR_INSURANCE_CLAIM_NO',
    // 영문 일반
    'EMAIL',
    'CREDIT_CARD',
    'IBAN'
  ],
  redactionMode: 'token-replace',
  deterministic: true,
  enableContextAnalysis: true,
  confidenceThreshold: 0.5
};

/**
 * 한국 전문직 (노무사 + 변호사 + 세무사 + 법무사) 통합 프리셋.
 * 가장 광범위한 한국형 마스킹.
 */
export const koreanProfessionalPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['korean', 'personal', 'contact', 'financial', 'legal', 'hr'],
  redactionMode: 'token-replace',
  deterministic: true,
  enableContextAnalysis: true,
  confidenceThreshold: 0.5
};

/* =====================================================================
 * 사건 카테고리별 프리셋 (Case-type presets)
 * 노무사·변호사가 자주 다루는 사건 유형별로 마스킹 강도와
 * 대상 패턴, 모드를 미세 조정한 프리셋.
 * ===================================================================== */

const KR_IDENTITY_PATTERNS = [
  'KR_RRN',
  'KR_RRN_CONTEXT',
  'KR_FOREIGNER_RRN',
  'KR_DRIVER_LICENSE',
  'KR_PASSPORT',
  'KR_MOBILE',
  'KR_LANDLINE',
  'KR_NAME',
  'KR_NAME_BARE',
  'KR_NAME_PREFIXED',
  'KR_REPRESENTATIVE_LABEL',
  'KR_PASSWORD',
  'KR_ACCOUNT_ID',
  'KR_ROAD_ADDRESS',
  'KR_DETAILED_ADDRESS',
  'KR_POSTAL_CODE',
  'EMAIL'
];

const KR_BUSINESS_PATTERNS = [
  'KR_BUSINESS_NO',
  'KR_BUSINESS_NO_CONTEXT',
  'KR_CORPORATION_NO',
  'KR_COMPANY_NAME',
  'KR_COMPANY_LABEL',
  'KR_MEDICAL_FOUNDATION',
  'KR_HOSPITAL_NAME',
  'KR_LAW_FIRM_NAME',
  'KR_EMPLOYMENT_CONTRACT_ID',
  'KR_CLIENT_CODE'
];

const KR_FINANCIAL_PATTERNS = [
  'KR_BANK_ACCOUNT',
  'KR_VIRTUAL_ACCOUNT',
  'KR_SALARY_AMOUNT',
  'CREDIT_CARD',
  'IBAN'
];

const KR_LEGAL_CASE_PATTERNS = [
  'KR_COURT_CASE_NO',
  'KR_LABOR_COMMISSION_CASE_NO',
  'KR_PROSECUTION_CASE_NO',
  'KR_POLICE_CASE_NO',
  'KR_GOVT_DOC_NO',
  'KR_OFFICIAL_DOC_NO',
  'KR_OFFICIAL_DOC_NO_BARE',
  'KR_PETITION_RECEIPT_NO',
  'KR_LAWYER_REG_NO',
  'KR_LABOR_CONSULTANT_REG_NO',
  'KR_ADMIN_INTERPRETATION',
  'KR_SUPREME_COURT_CITATION'
];

const KR_MEDICAL_PATTERNS = [
  'KR_MEDICAL_RECORD_NO',
  'KR_DIAGNOSIS_CODE',
  'KR_PRESCRIPTION_NO',
  'KR_INSURANCE_CLAIM_NO',
  'KR_HEALTH_INSURANCE_NO'
];

/**
 * 직장내 괴롭힘 사건 프리셋 (근로기준법 제76조의2).
 * 피해자·행위자·목격자 식별정보 최우선 보호.
 * 사건번호·소속 회사명 보존(다툼 대상이므로 명시 필요)은 옵션.
 */
export const krWorkplaceHarassmentPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['korean', 'personal', 'contact', 'legal', 'hr'],
  patterns: [
    ...KR_IDENTITY_PATTERNS,
    ...KR_BUSINESS_PATTERNS,
    'KR_BANK_ACCOUNT',
    'KR_LABOR_COMMISSION_CASE_NO',
    'KR_GOVT_DOC_NO',
    'KR_OFFICIAL_DOC_NO',
    'KR_OFFICIAL_DOC_NO_BARE',
    'KR_PETITION_RECEIPT_NO'
  ],
  redactionMode: 'placeholder',
  deterministic: true,
  enableContextAnalysis: true,
  confidenceThreshold: 0.4
};

/**
 * 부당해고·징계 사건 프리셋.
 * 노동위원회 구제신청, 행정소송, 인사위원회 자료 익명화.
 */
export const krUnfairDismissalPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['korean', 'personal', 'contact', 'legal', 'hr'],
  patterns: [
    ...KR_IDENTITY_PATTERNS,
    ...KR_BUSINESS_PATTERNS,
    ...KR_LEGAL_CASE_PATTERNS,
    'KR_SALARY_AMOUNT'
  ],
  redactionMode: 'token-replace',
  deterministic: true,
  enableContextAnalysis: true,
  confidenceThreshold: 0.5
};

/**
 * 임금체불·퇴직금 미지급 사건 프리셋.
 * 임금명세서·계좌·금액 강화 마스킹. format-preserving 으로 계좌 형태 보존.
 */
export const krUnpaidWagePreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['korean', 'personal', 'contact', 'financial'],
  patterns: [
    ...KR_IDENTITY_PATTERNS,
    ...KR_BUSINESS_PATTERNS,
    ...KR_FINANCIAL_PATTERNS,
    'KR_HEALTH_INSURANCE_NO',
    'KR_PENSION_NO',
    'KR_GOVT_DOC_NO',
    'KR_OFFICIAL_DOC_NO',
    'KR_OFFICIAL_DOC_NO_BARE',
    'KR_PETITION_RECEIPT_NO'
  ],
  redactionMode: 'format-preserving',
  deterministic: true,
  enableContextAnalysis: true,
  confidenceThreshold: 0.5
};

/**
 * 산업재해 사건 프리셋.
 * 재해자 식별정보 + 의료정보 + 산재보험번호 강화.
 */
export const krIndustrialAccidentPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['korean', 'personal', 'contact', 'healthcare'],
  patterns: [
    ...KR_IDENTITY_PATTERNS,
    ...KR_BUSINESS_PATTERNS,
    ...KR_MEDICAL_PATTERNS,
    ...KR_LEGAL_CASE_PATTERNS,
    'KR_PENSION_NO',
    'KR_SALARY_AMOUNT',
    'KR_VEHICLE_LICENSE_PLATE',
    'DATE_OF_BIRTH'
  ],
  redactionMode: 'placeholder',
  deterministic: true,
  enableContextAnalysis: true,
  confidenceThreshold: 0.5
};

/**
 * 노조·단체교섭·부당노동행위 사건 프리셋.
 * 노조명·조합원·단체협약 식별자 보호.
 */
export const krCollectiveBargainingPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['korean', 'personal', 'contact', 'hr'],
  patterns: [
    ...KR_IDENTITY_PATTERNS,
    ...KR_BUSINESS_PATTERNS,
    ...KR_LEGAL_CASE_PATTERNS,
    'KR_UNION_NAME',
    'KR_SALARY_AMOUNT'
  ],
  redactionMode: 'token-replace',
  deterministic: true,
  enableContextAnalysis: true,
  confidenceThreshold: 0.5
};

/**
 * 외국인 근로자 사건 프리셋 (E-9/H-2/F-4 등).
 * 외국인등록번호·여권·체류자격·국적 강화.
 */
export const krForeignWorkerPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['korean', 'personal', 'contact', 'government'],
  patterns: [
    ...KR_IDENTITY_PATTERNS,
    ...KR_BUSINESS_PATTERNS,
    'KR_GOVT_DOC_NO',
    'KR_OFFICIAL_DOC_NO',
    'KR_OFFICIAL_DOC_NO_BARE',
    'KR_PETITION_RECEIPT_NO',
    'KR_LABOR_COMMISSION_CASE_NO',
    'KR_SALARY_AMOUNT',
    'PASSPORT_US',
    'PASSPORT_UK'
  ],
  redactionMode: 'token-replace',
  deterministic: true,
  enableContextAnalysis: true,
  confidenceThreshold: 0.45
};

/**
 * 직장내 성희롱 사건 프리셋 (남녀고용평등법 제12조).
 * 피해자 보호 최우선 - 가장 엄격한 익명화.
 */
export const krSexualHarassmentPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['korean', 'personal', 'contact'],
  patterns: [
    ...KR_IDENTITY_PATTERNS,
    ...KR_BUSINESS_PATTERNS,
    'KR_DETAILED_ADDRESS',
    'KR_GOVT_DOC_NO',
    'KR_OFFICIAL_DOC_NO',
    'KR_OFFICIAL_DOC_NO_BARE',
    'KR_PETITION_RECEIPT_NO'
  ],
  redactionMode: 'placeholder',
  deterministic: true,
  enableContextAnalysis: true,
  confidenceThreshold: 0.35
};

/**
 * 근로감독·진정·신고 사건 프리셋.
 * 사업장 정보·감독관·시정지시·과태료 자료 익명화.
 */
export const krLaborInspectionPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['korean', 'personal', 'contact', 'legal', 'hr'],
  patterns: [
    ...KR_IDENTITY_PATTERNS,
    ...KR_BUSINESS_PATTERNS,
    ...KR_LEGAL_CASE_PATTERNS,
    'KR_SALARY_AMOUNT'
  ],
  redactionMode: 'placeholder',
  deterministic: true,
  enableContextAnalysis: true,
  confidenceThreshold: 0.5
};

/**
 * 형사변론 사건 프리셋 (변호사 - 형사사건).
 * 피의자·피해자·증인·수사기관 식별정보 분리 익명화.
 */
export const krCriminalDefensePreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: true,
  includePhones: true,
  includeAddresses: true,
  categories: ['korean', 'personal', 'contact', 'legal'],
  patterns: [
    ...KR_IDENTITY_PATTERNS,
    ...KR_BUSINESS_PATTERNS,
    ...KR_LEGAL_CASE_PATTERNS,
    ...KR_MEDICAL_PATTERNS,
    'KR_LICENSE_PLATE',
    'KR_VEHICLE_LICENSE_PLATE',
    'KR_BANK_ACCOUNT',
    'CREDIT_CARD'
  ],
  redactionMode: 'token-replace',
  deterministic: true,
  enableContextAnalysis: true,
  confidenceThreshold: 0.4
};

/**
 * 단체협약·취업규칙 검토용 프리셋.
 * 회사명·노조명·임금 항목은 보존하지 않고 마스킹, 사번은 보존.
 */
export const krCollectiveAgreementPreset: Partial<OpenRedactionOptions> = {
  includeNames: true,
  includeEmails: false,
  includePhones: false,
  includeAddresses: false,
  categories: ['korean', 'hr'],
  patterns: [
    'KR_NAME',
    'KR_NAME_BARE',
    'KR_NAME_PREFIXED',
    'KR_REPRESENTATIVE_LABEL',
    'KR_COMPANY_NAME',
    'KR_COMPANY_LABEL',
    'KR_HOSPITAL_NAME',
    'KR_MEDICAL_FOUNDATION',
    'KR_LAW_FIRM_NAME',
    'KR_UNION_NAME',
    'KR_SALARY_AMOUNT',
    'KR_BUSINESS_NO',
    'KR_CORPORATION_NO'
  ],
  redactionMode: 'placeholder',
  deterministic: true,
  enableContextAnalysis: true,
  confidenceThreshold: 0.5
};

/**
 * 사건 카테고리 프리셋 메타데이터 - UI 표시용.
 */
export interface CasePresetInfo {
  id: string;
  category: string;
  label: string;
  description: string;
  laws: string[];
  recommendedMode: string;
}

export const krCasePresetCatalog: CasePresetInfo[] = [
  {
    id: 'kr-workplace-harassment',
    category: '노무',
    label: '직장내 괴롭힘',
    description: '피해자·행위자·목격자 식별정보 최우선 보호',
    laws: ['근로기준법 제76조의2', '제76조의3'],
    recommendedMode: 'placeholder'
  },
  {
    id: 'kr-unfair-dismissal',
    category: '노무',
    label: '부당해고·징계',
    description: '노동위 구제신청, 행정소송, 인사위원회 자료',
    laws: ['근로기준법 제23조', '제28조'],
    recommendedMode: 'token-replace'
  },
  {
    id: 'kr-unpaid-wage',
    category: '노무',
    label: '임금·퇴직금 체불',
    description: '임금명세서·계좌·금액 강화, format-preserving 권장',
    laws: ['근로기준법 제43조', '근로자퇴직급여보장법'],
    recommendedMode: 'format-preserving'
  },
  {
    id: 'kr-industrial-accident',
    category: '산업안전',
    label: '산업재해·중대재해',
    description: '재해자 의료정보·산재보험·중대재해처벌법 자료',
    laws: ['산업재해보상보험법', '중대재해처벌법', '산업안전보건법'],
    recommendedMode: 'placeholder'
  },
  {
    id: 'kr-collective-bargaining',
    category: '노무',
    label: '노조·단체교섭·부노',
    description: '노조명·조합원·단체협약·부당노동행위',
    laws: ['노동조합법', '근로기준법'],
    recommendedMode: 'token-replace'
  },
  {
    id: 'kr-foreign-worker',
    category: '노무',
    label: '외국인 근로자',
    description: 'E-9/H-2/F-4 등 체류자격·외국인등록번호 강화',
    laws: ['외국인고용법', '출입국관리법'],
    recommendedMode: 'token-replace'
  },
  {
    id: 'kr-sexual-harassment',
    category: '노무',
    label: '직장내 성희롱',
    description: '피해자 보호 최우선 - 가장 엄격한 익명화',
    laws: ['남녀고용평등법 제12조', '제13조'],
    recommendedMode: 'placeholder'
  },
  {
    id: 'kr-labor-inspection',
    category: '노무',
    label: '근로감독·진정·신고',
    description: '사업장 정보·감독관·시정지시·과태료',
    laws: ['근로기준법', '근로감독관집무규정'],
    recommendedMode: 'placeholder'
  },
  {
    id: 'kr-criminal-defense',
    category: '법률',
    label: '형사변론',
    description: '피의자·피해자·증인·수사기관 분리 익명화',
    laws: ['형사소송법', '형법'],
    recommendedMode: 'token-replace'
  },
  {
    id: 'kr-collective-agreement',
    category: '법률',
    label: '단체협약·취업규칙 검토',
    description: '회사·노조·임금 익명화, 사번 보존',
    laws: ['근로기준법 제93조', '노동조합법 제29조'],
    recommendedMode: 'placeholder'
  },
  {
    id: 'kr-labor',
    category: '종합',
    label: '노무사 사무소 종합',
    description: '노동사건 보고서·상담일지·진정서·의견서 종합',
    laws: ['전체'],
    recommendedMode: 'token-replace'
  },
  {
    id: 'kr-lawyer',
    category: '종합',
    label: '변호사 사무실 종합',
    description: '형사·민사·행정사건 서면·의견서·합의서 종합',
    laws: ['전체'],
    recommendedMode: 'token-replace'
  },
  {
    id: 'kr-professional',
    category: '종합',
    label: '전문직 통합 (가장 광범위)',
    description: '노무사+변호사+세무사+법무사 통합 — 가장 광범위',
    laws: ['전체'],
    recommendedMode: 'token-replace'
  }
];

/**
 * Get preset configuration by name
 */
export function getPreset(name: string): Partial<OpenRedactionOptions> {
  const presetName = name.toLowerCase() as PresetName | string;

  switch (presetName) {
    case 'gdpr':
      return gdprPreset;
    case 'hipaa':
      return hipaaPreset;
    case 'ccpa':
      return ccpaPreset;
    case 'healthcare':
    case 'healthcare-provider':
      return healthcarePreset;
    case 'healthcare-research':
      return healthcareResearchPreset;
    case 'finance':
    case 'financial-services':
      return financePreset;
    case 'education':
      return educationPreset;
    case 'transport-logistics':
    case 'transportation':
    case 'logistics':
      return transportLogisticsPreset;
    case 'pci-dss':
    case 'pci_dss':
      return pciDssPreset;
    case 'soc2':
    case 'soc-2':
      return soc2Preset;
    // Korean (한국형)
    case 'korean':
    case 'korea':
    case 'kr':
    case 'pipa':
    case 'kr-pipa':
      return koreanPipaPreset;
    case 'kr-labor':
    case 'korean-labor':
    case 'labor-consultant':
    case '노무사':
      return koreanLaborConsultantPreset;
    case 'kr-lawyer':
    case 'korean-lawyer':
    case 'lawyer':
    case '변호사':
      return koreanLawyerPreset;
    case 'kr-professional':
    case 'korean-professional':
    case 'professional-kr':
      return koreanProfessionalPreset;
    // 사건 카테고리별 프리셋
    case 'kr-workplace-harassment':
    case 'workplace-harassment':
    case '직장내괴롭힘':
    case '괴롭힘':
      return krWorkplaceHarassmentPreset;
    case 'kr-unfair-dismissal':
    case 'unfair-dismissal':
    case 'dismissal':
    case '부당해고':
    case '징계':
      return krUnfairDismissalPreset;
    case 'kr-unpaid-wage':
    case 'unpaid-wage':
    case 'wage':
    case '임금체불':
    case '체불':
      return krUnpaidWagePreset;
    case 'kr-industrial-accident':
    case 'industrial-accident':
    case 'accident':
    case '산재':
    case '중대재해':
      return krIndustrialAccidentPreset;
    case 'kr-collective-bargaining':
    case 'collective-bargaining':
    case '단체교섭':
    case '노조':
    case '부노':
      return krCollectiveBargainingPreset;
    case 'kr-foreign-worker':
    case 'foreign-worker':
    case '외국인':
    case '외국인근로자':
      return krForeignWorkerPreset;
    case 'kr-sexual-harassment':
    case 'sexual-harassment':
    case '성희롱':
      return krSexualHarassmentPreset;
    case 'kr-labor-inspection':
    case 'labor-inspection':
    case 'inspection':
    case '근로감독':
    case '진정':
      return krLaborInspectionPreset;
    case 'kr-criminal-defense':
    case 'criminal-defense':
    case 'criminal':
    case '형사변론':
    case '형사':
      return krCriminalDefensePreset;
    case 'kr-collective-agreement':
    case 'collective-agreement':
    case '단체협약':
    case '취업규칙':
      return krCollectiveAgreementPreset;
    default:
      return {};
  }
}
