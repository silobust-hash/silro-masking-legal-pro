#!/usr/bin/env node
/**
 * CI 한국 노무 시나리오 스모크 테스트.
 * 단위 테스트로 잡히지 않는 패턴 통합 동작·프리셋 등록 누락을 검증.
 */
import { OpenRedaction } from '../dist/index.mjs';

const SCENARIOS = [
  {
    name: 'kr-workplace-harassment 기본',
    preset: 'kr-workplace-harassment',
    text: '의뢰인 김철수(휴대폰 010-1234-5678, 이메일 cs.kim@example.com)는 주식회사 한동산업에서 괴롭힘을 당했습니다.',
    required: ['KR_MOBILE', 'EMAIL', 'KR_COMPANY_NAME'],
  },
  {
    name: 'kr-lawyer 행정해석·판례',
    preset: 'kr-lawyer',
    text: '대법원 2020. 12. 23. 선고 2020다247190 판결과 행정해석(근로기준정책과-1234)을 참조하면 통상임금에 포함된다.',
    required: ['KR_SUPREME_COURT_CITATION', 'KR_ADMIN_INTERPRETATION'],
  },
  {
    name: 'kr-industrial-accident 의료',
    preset: 'kr-industrial-accident',
    text: '재해자 차트번호 P-2024-001234, 진단코드 S46.0 (회전근개 파열), 산재청구 24-1234 처리.',
    required: ['KR_MEDICAL_RECORD_NO', 'KR_DIAGNOSIS_CODE', 'KR_INSURANCE_CLAIM_NO'],
  },
  {
    name: 'kr-labor-inspection 노동부 공문 문서번호',
    preset: 'kr-labor-inspection',
    text: '1. 관련: 근로개선지도1과-4567(2024. 5. 3.)\n진정 접수번호: 1AA-2405-0123456\n시행  근로개선지도1과-12345 (2024. 5. 10.)  접수  총무팀-321 (2024. 5. 13.)',
    required: ['KR_OFFICIAL_DOC_NO', 'KR_PETITION_RECEIPT_NO'],
  },
];

let pass = 0;
let fail = 0;

for (const sc of SCENARIOS) {
  const det = new OpenRedaction({ preset: sc.preset });
  const r = await det.detect(sc.text);
  const types = new Set(r.detections.map(d => d.type));
  const missing = sc.required.filter(t => !types.has(t));
  if (missing.length === 0) {
    console.log(`✓ ${sc.name}`);
    pass++;
  } else {
    console.error(`✗ ${sc.name} — missing: ${missing.join(', ')}`);
    console.error(`  detected: ${[...types].join(', ')}`);
    fail++;
  }
}

console.log(`\nSmoke ${pass}/${SCENARIOS.length} OK`);
process.exit(fail === 0 ? 0 : 1);
