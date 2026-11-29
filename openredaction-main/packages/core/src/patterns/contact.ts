/**
 * Contact information patterns (phones, addresses, etc.)
 */

import { PIIPattern } from '../types';

export const contactPatterns: PIIPattern[] = [
  {
    type: 'PHONE_UK_MOBILE',
    regex: /\b(?:\+?44[\s\u00A0.-]?7\d{3}|0?7\d{3})[\s\u00A0.-]?\d{3}[\s\u00A0.-]?\d{3}\b/g,
    priority: 90,
    placeholder: '[PHONE_UK_MOBILE_{n}]',
    description: 'UK mobile phone',
    severity: 'medium',
    validator: (value: string, context: string) => {
      // Normalize separators
      const cleaned = value.replace(/[\s\u00A0().-]/g, '');
      
      // UK mobile: must start with 7 (or +447 or 07)
      const mobilePattern = /^(?:\+?44)?7\d{9}$/;
      if (!mobilePattern.test(cleaned)) {
        return false;
      }
      
      // Avoid matching version numbers or dates
      const versionContext = /\b(version|v\d+|release|build)\s*[:\s]*/i;
      if (versionContext.test(context)) return false;
      
      // Avoid matching dates (only if context suggests it's a date)
      const datePattern = /^\d{2}[-/]\d{2}[-/]\d{4}$/;
      if (datePattern.test(value)) {
        const dateKeywords = /date|dob|birth|expir/i;
        if (dateKeywords.test(context)) return false;
      }
      
      // Reject only if context strongly suggests it's not a phone
      const strongRejectKeywords = /example\s+phone|test\s+number|sample\s+phone|demo\s+phone/i;
      if (strongRejectKeywords.test(context)) return false;

      // 한국어 컨텍스트에서 영국 모바일로 오인 방지
      const koreanCtx = /계좌|입금|송금|은행|의뢰인|상담|근로자|사업자|사업장|취업규칙|괴롭힘|해고|징계|임금|퇴직/;
      if (koreanCtx.test(context)) return false;
      const hg = context.match(/[가-힣]/g);
      if (hg && hg.length / context.length >= 0.2) return false;

      return true;
    }
  },
  {
    type: 'PHONE_UK',
    regex: /\b(?:\+?44[\s\u00A0.-]?(?:0)?\s*)?(?:\(?0?[1-9]\d{1,3}\)?[\s\u00A0.-]?\d{3,4}[\s\u00A0.-]?\d{3,4})(?:\s?(?:ext\.?|x)\s?\d{1,5})?\b/g,
    priority: 85,
    placeholder: '[PHONE_UK_{n}]',
    description: 'UK phone number',
    severity: 'medium',
    validator: (value: string, context: string) => {
      // Normalize separators
      const cleaned = value.replace(/[\s\u00A0().-]/g, '').replace(/ext|x/i, '');

      // UK landline: must start with 0 or +44, then area code (1-4 digits starting with 1-9), then 6-7 digits
      const ukPattern = /^(?:\+?44)?0?[1-9]\d{1,3}\d{6,7}$/;
      if (!ukPattern.test(cleaned)) {
        return false;
      }

      // Avoid matching version numbers or dates
      const versionContext = /\b(version|v\d+|release|build)\s*[:\s]*/i;
      if (versionContext.test(context)) return false;

      // Avoid matching dates (only if context suggests it's a date)
      const datePattern = /^\d{2}[-/]\d{2}[-/]\d{4}$/;
      if (datePattern.test(value)) {
        const dateKeywords = /date|dob|birth|expir/i;
        if (dateKeywords.test(context)) return false;
      }

      // Reject only if context strongly suggests it's not a phone
      const strongRejectKeywords = /example\s+phone|test\s+number|sample\s+phone|demo\s+phone/i;
      if (strongRejectKeywords.test(context)) return false;

      // \uD55C\uAD6D\uC5B4 \uCEE8\uD14D\uC2A4\uD2B8(\uC0C1\uB2F4\uC77C\uC9C0\u00B7\uACC4\uC88C\u00B7\uC740\uD589 \uB4F1)\uC5D0\uC11C\uB294 \uC601\uAD6D \uC804\uD654\uBC88\uD638\uB85C \uC624\uC778 \uBC29\uC9C0
      // \uD55C\uAD6D \uACC4\uC88C\uBC88\uD638("110-123-456789")\uAC00 PHONE_UK\uB85C \uC798\uBABB \uC7A1\uD788\uB294 \uBB38\uC81C \uD574\uACB0
      const koreanContextKeywords = /\uACC4\uC88C|\uC785\uAE08|\uC1A1\uAE08|\uC774\uCCB4|\uC608\uAE08|\uC740\uD589|\uAD6D\uBBFC\uC740\uD589|\uC2E0\uD55C\uC740\uD589|\uC6B0\uB9AC\uC740\uD589|\uD558\uB098\uC740\uD589|\uAE30\uC5C5\uC740\uD589|\uB18D\uD611|\uC218\uD611|\uC0C8\uB9C8\uC744|\uC6B0\uCCB4\uAD6D|\uCE74\uCE74\uC624\uBC45\uD06C|\uD1A0\uC2A4\uBC45\uD06C|\uCF00\uC774\uBC45\uD06C|\uC758\uB8B0\uC778|\uC0C1\uB2F4|\uADFC\uB85C\uC790|\uC0AC\uC5C5\uC790|\uC0AC\uC5C5\uC7A5|\uCDE8\uC5C5\uADDC\uCE59/;
      if (koreanContextKeywords.test(context)) return false;
      const hangulMatches = context.match(/[\uAC00-\uD7A3]/g);
      if (hangulMatches && hangulMatches.length / context.length >= 0.2) return false;

      return true;
    }
  },
  {
    type: 'PHONE_US',
    regex: /\b(?:\+1[\s\u00A0.-]?)?(?:\(\d{3}\)|\d{3})[\s\u00A0.-]?\d{3}[\s\u00A0.-]?\d{4}(?:\s?(?:ext\.?|x)\s?\d{1,6})?\b/g,
    priority: 85,
    placeholder: '[PHONE_US_{n}]',
    description: 'US phone number',
    severity: 'medium',
    validator: (value: string, context: string) => {
      // Normalize separators
      const cleaned = value.replace(/[\s\u00A0().-]/g, '').replace(/ext|x/i, '');
      
      // US phone: must be 10 digits (with optional +1 prefix)
      const usPattern = /^(?:\+?1)?\d{10}$/;
      if (!usPattern.test(cleaned)) {
        return false;
      }
      
      // Avoid matching version numbers or dates
      const versionContext = /\b(version|v\d+|release|build)\s*[:\s]*/i;
      if (versionContext.test(context)) return false;
      
      // Avoid matching dates (only if context suggests it's a date)
      const datePattern = /^\d{2}[-/]\d{2}[-/]\d{4}$/;
      if (datePattern.test(value)) {
        const dateKeywords = /date|dob|birth|expir/i;
        if (dateKeywords.test(context)) return false;
      }
      
      // Reject only if context strongly suggests it's not a phone
      const strongRejectKeywords = /example\s+phone|test\s+number|sample\s+phone|demo\s+phone/i;
      if (strongRejectKeywords.test(context)) return false;
      
      // Validate area code (first 3 digits cannot be 000, 111)
      const areaCode = cleaned.replace(/^\+?1?/, '').substring(0, 3);
      if (areaCode === '000' || areaCode === '111') {
        return false;
      }
      // 555 is reserved for fictional use, but allow it unless context explicitly says it's an example
      if (areaCode === '555') {
        const contextLower = context.toLowerCase();
        if (/example\s+phone|test\s+number|fictional\s+number|demo\s+phone/i.test(contextLower)) {
          return false;
        }
      }

      // 한국어 컨텍스트에서 US 전화로 오인 방지 (한국 계좌·휴대폰 수치 충돌)
      const koreanCtx = /계좌|입금|송금|은행|의뢰인|상담|근로자|사업자|사업장|취업규칙|괴롭힘|해고|징계|임금|퇴직/;
      if (koreanCtx.test(context)) return false;
      const hg = context.match(/[가-힣]/g);
      if (hg && hg.length / context.length >= 0.2) return false;

      return true;
    }
  },
  {
    type: 'PHONE_INTERNATIONAL',
    regex: /\b\+(?:\d[\s\u00A0.\-()]?){6,14}\d(?:\s?(?:ext\.?|x)\s?\d{1,6})?\b/g,
    priority: 80,
    placeholder: '[PHONE_{n}]',
    description: 'International phone number',
    severity: 'medium',
    validator: (value: string, context: string) => {
      // Normalize separators
      const cleaned = value.replace(/[\s\u00A0().-]/g, '').replace(/ext|x/i, '');
      
      // International: must start with + and have 7-15 digits total
      if (!cleaned.startsWith('+')) return false;
      
      const digitsOnly = cleaned.substring(1); // Remove +
      if (digitsOnly.length < 7 || digitsOnly.length > 15) {
        return false;
      }
      
      // Must be all digits after +
      if (!/^\d+$/.test(digitsOnly)) return false;
      
      // Avoid matching version numbers or dates
      const versionContext = /\b(version|v\d+|release|build)\s*[:\s]*/i;
      if (versionContext.test(context)) return false;
      
      // Avoid matching dates (only if context suggests it's a date)
      const datePattern = /^\d{2}[-/]\d{2}[-/]\d{4}$/;
      if (datePattern.test(value)) {
        const dateKeywords = /date|dob|birth|expir/i;
        if (dateKeywords.test(context)) return false;
      }
      
      // Reject only if context strongly suggests it's not a phone
      const strongRejectKeywords = /example\s+phone|test\s+number|sample\s+phone|demo\s+phone/i;
      if (strongRejectKeywords.test(context)) return false;
      
      // Exclude if it looks like a US/UK number that should be handled by specific patterns
      // US: +1 followed by 10 digits
      if (/^\+1\d{10}$/.test(cleaned)) {
        // Let PHONE_US handle it
        return false;
      }
      // UK: +44 followed by 10-11 digits
      if (/^\+44\d{10,11}$/.test(cleaned)) {
        // Let PHONE_UK or PHONE_UK_MOBILE handle it
        return false;
      }
      
      return true;
    }
  },
  {
    type: 'POSTCODE_UK',
    regex: /\b([A-Z]{1,2}\d{1,2}[A-Z]?[\s\u00A0.-]?\d[A-Z]{2})\b/g,
    priority: 75,
    placeholder: '[POSTCODE_{n}]',
    description: 'UK postcode',
    severity: 'low',
    validator: (value: string, _context: string) => {
      // Normalize separators for validation
      const cleaned = value.replace(/[\s\u00A0.-]/g, '');
      
      // UK postcode format: 1-2 letters, 1-2 digits, optional letter, space/dash, digit, 2 letters
      // After normalization: 5-7 characters total
      if (cleaned.length < 5 || cleaned.length > 7) {
        return false;
      }
      
      // Must match pattern: letters + digits + optional letter + digit + letters
      if (!/^[A-Z]{1,2}\d{1,2}[A-Z]?\d[A-Z]{2}$/i.test(cleaned)) {
        return false;
      }
      
      return true;
    }
  },
  {
    type: 'ZIP_CODE_US',
    regex: /\b(\d{5}(?:[\s\u00A0.-]\d{4})?)\b/g,
    priority: 70,
    placeholder: '[ZIP_{n}]',
    description: 'US ZIP code',
    severity: 'low',
    validator: (value: string, context: string) => {
      // Normalize separators
      const cleaned = value.replace(/[\s\u00A0.-]/g, '');
      
      // Must be 5 digits (ZIP) or 9 digits (ZIP+4)
      if (!/^\d{5}$/.test(cleaned) && !/^\d{9}$/.test(cleaned)) {
        return false;
      }
      
      // Avoid matching phone numbers or other numeric patterns
      const contextLower = context.toLowerCase();
      if (/\b(phone|tel|call|contact)\b/i.test(contextLower) && cleaned.length === 9) {
        // 9 digits could be phone number without area code
        return false;
      }
      
      return true;
    }
  },
  {
    type: 'ADDRESS_STREET',
    regex: /\b\d{1,5}\s+[A-Za-z0-9][A-Za-z0-9'’.\-]*(?:\s+[A-Za-z0-9][A-Za-z0-9'’.\-]*){0,4}\s+(?:Street|St\.?|Road|Rd\.?|Avenue|Ave\.?|Lane|Ln\.?|Drive|Dr\.?|Court|Ct\.?|Boulevard|Blvd\.?|Way|Terrace|Ter\.?|Place|Pl\.?|Trail|Trl\.?|Parkway|Pkwy\.?|Highway|Hwy\.)(?:\s+(?:Apt|Unit|Suite|Ste)\s*\d+)?\b/gi,
    priority: 70,
    placeholder: '[ADDRESS_{n}]',
    description: 'Street address',
    severity: 'medium'
  },
  {
    type: 'ADDRESS_PO_BOX',
    regex: /\b(P\.?O\.?\s?Box\s\d+)\b/gi,
    priority: 75,
    placeholder: '[PO_BOX_{n}]',
    description: 'PO Box address',
    severity: 'medium'
  }
];
