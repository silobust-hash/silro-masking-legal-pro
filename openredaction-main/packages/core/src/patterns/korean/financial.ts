/**
 * Korean financial / business identifiers.
 */

import type { PIIPattern } from '../../types';
import {
  validateKoreanBusinessNo,
  validateKoreanCorporationNo,
  validateKoreanBankAccount
} from '../../validators/korean';

export const koreanFinancialPatterns: PIIPattern[] = [
  {
    type: 'KR_BUSINESS_NO',
    // 사업자등록번호: XXX-XX-XXXXX
    regex: /\b\d{3}[-\s]?\d{2}[-\s]?\d{5}\b/g,
    priority: 230,
    validator: (value, context) => validateKoreanBusinessNo(value, context),
    placeholder: '[사업자번호_{n}]',
    description: '사업자등록번호',
    severity: 'high'
  },
  {
    type: 'KR_BUSINESS_NO_CONTEXT',
    // 사업자등록증·계약서 내 라벨 컨텍스트 기반 사업자등록번호 (OCR 오인식·가상번호 대비)
    regex: /\b\d{3}-\d{2}-\d{5}\b/g,
    priority: 228,
    validator: (value, context) => {
      if (!context) return false;
      const digits = value.replace(/[^0-9]/g, '');
      if (/^(\d)\1+$/.test(digits)) return false;
      return /(사업자|등록번호|등록증|법인명|상호|개업|세무서|공급자|공급받는자)/.test(context);
    },
    placeholder: '[사업자번호_{n}]',
    description: '사업자등록번호 (문맥 기반)',
    severity: 'high'
  },
  {
    type: 'KR_CORPORATION_NO',
    // 법인등록번호: XXXXXX-XXXXXXX (13 digits, gender code 외 다른 형식)
    regex: /\b\d{6}[-\s]?\d{7}\b/g,
    priority: 232,
    validator: (value, context) => {
      // 주민/외국인 패턴과 충돌 방지: 7번째 숫자가 1~8이면 인적 식별자로 위임
      const digits = value.replace(/[^0-9]/g, '');
      if (digits.length === 13) {
        const gender = parseInt(digits[6], 10);
        if (gender >= 1 && gender <= 8) return false;
      }
      return validateKoreanCorporationNo(value, context);
    },
    placeholder: '[법인등록번호_{n}]',
    description: '법인등록번호',
    severity: 'high'
  },
  {
    type: 'KR_BANK_ACCOUNT',
    // 한국 계좌번호: 하이픈 그룹화 형태(3-2-6, 6-2-6 등) + 은행명·계좌라벨 뒤 하이픈 없는 11~14자리 연속 형태("국민은행 12345678901234")
    regex: /\b\d{3,6}[-\s]\d{2,6}[-\s]\d{2,8}(?:[-\s]\d{1,4})?\b|(?<=(?:국민은행|신한은행|우리은행|하나은행|기업은행|농협은행|농협|수협은행|수협|새마을금고|신협|우체국|카카오뱅크|토스뱅크|케이뱅크|SC제일은행|한국씨티은행|부산은행|대구은행|광주은행|전북은행|경남은행|제주은행|아이엠뱅크|계좌번호|급여계좌|입금계좌|환불계좌|통장번호)[ \t]*[:：\-]?[ \t]*)\b\d{11,14}\b/g,
    priority: 128,
    validator: (value, context) => {
      if (!context) return false;
      // 사업자등록번호 형식(3-2-5 = 10자리)은 KR_BUSINESS_NO에 위임 — 체크섬 실패해도 계좌로 가져가지 않음
      if (/^\d{3}[-\s]\d{2}[-\s]\d{5}$/.test(value)) return false;
      // 주민/외국인 등록번호 형식(6-7 = 13자리)도 위임
      if (/^\d{6}[-\s]\d{7}$/.test(value)) return false;
      // 날짜/일시 형식(예: "2026-10-22 14", "2025-10-17")은 계좌번호에서 배제
      if (/^(?:19|20)\d{2}[-\s](?:0?[1-9]|1[0-2])[-\s](?:0?[1-9]|[12]\d|3[01])/.test(value.trim())) return false;
      // 전화번호 형식(010, 02, 031~064, 070, 050 등)은 전화번호에 위임
      if (/^(?:\+?82|01[016789]|02|0[3-6][1-5]|070|050)/.test(value.trim())) return false;
      // 일상어("우리 회사", "하나씩", "기업 규모") 오탐 방지를 위해 은행명은 'OO은행/뱅크/금고/농협/수협/우체국' 또는 '계좌/통장/입금/송금/이체/예금/급여' 문맥 요구
      const hasKoreanFinancialContext =
        /(계좌|통장|입금|송금|이체|예금|급여|환불|국민은행|신한은행|우리은행|하나은행|기업은행|농협|수협|새마을금고|신협|우체국|카카오뱅크|토스뱅크|케이뱅크|부산은행|대구은행|광주은행|전북은행|경남은행|제주은행|KB국민|NH농협|IBK기업)/.test(
          context
        );
      if (!hasKoreanFinancialContext) return false;
      return validateKoreanBankAccount(value, context);
    },
    placeholder: '[계좌번호_{n}]',
    description: '한국 계좌번호',
    severity: 'high'
  },
  {
    type: 'KR_VIRTUAL_ACCOUNT',
    // 가상계좌: 11~16자리 연속, 컨텍스트 키워드 필요
    // priority 75 - CREDIT_CARD(100)보다 낮음
    regex: /\b\d{11,16}\b/g,
    priority: 75,
    validator: (value, context) => {
      if (!context) return false;
      if (!/(가상계좌|virtual\s*account|입금전용|수납계좌)/i.test(context)) return false;
      if (/^(\d)\1+$/.test(value)) return false;
      if (value === '12345678901234' || value === '01234567890123') return false;
      return true;
    },
    placeholder: '[가상계좌_{n}]',
    description: '가상계좌번호',
    severity: 'medium'
  },
  {
    type: 'KR_HEALTH_INSURANCE_NO',
    // 건강보험 증번호: 보통 11자리 (예: 1-1234567-8 또는 11234567-8)
    regex: /\b1[-\s]?\d{7,8}[-\s]?\d\b/g,
    priority: 78,
    validator: (_value, context) => {
      if (!context) return false;
      return /(건강보험|국민건강보험|nhis|건강보험증|증번호)/i.test(context);
    },
    placeholder: '[건강보험증번호_{n}]',
    description: '국민건강보험 증번호',
    severity: 'high'
  },
  {
    type: 'KR_PENSION_NO',
    // 국민연금 가입자번호: 보통 11자리 또는 13자리. 컨텍스트 필요.
    regex: /\b\d{11,13}\b/g,
    priority: 76,
    validator: (_value, context) => {
      if (!context) return false;
      return /(국민연금|연금가입|nps\s*number|연금증)/i.test(context);
    },
    placeholder: '[국민연금번호_{n}]',
    description: '국민연금 가입자번호',
    severity: 'high'
  }
];
