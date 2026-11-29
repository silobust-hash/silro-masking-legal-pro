/**
 * Korean PII pattern bundle.
 */

import type { PIIPattern } from '../../types';
import { koreanPersonalPatterns } from './personal';
import { koreanFinancialPatterns } from './financial';
import { koreanAddressPatterns } from './address';
import { koreanLegalLaborPatterns } from './legal-labor';

export const koreanPersonalPatternsBundle = koreanPersonalPatterns;
export const koreanFinancialPatternsBundle = koreanFinancialPatterns;
export const koreanAddressPatternsBundle = koreanAddressPatterns;
export const koreanLegalLaborPatternsBundle = koreanLegalLaborPatterns;

/**
 * 한국형 전체 패턴 (기본 신원 + 금융·기업 + 주소·행정 + 노무·법률 특화).
 */
export const koreanPatterns: PIIPattern[] = [
  ...koreanPersonalPatterns,
  ...koreanFinancialPatterns,
  ...koreanAddressPatterns,
  ...koreanLegalLaborPatterns
];

export {
  koreanPersonalPatterns,
  koreanFinancialPatterns,
  koreanAddressPatterns,
  koreanLegalLaborPatterns
};
export * from './obsidian-domain-lexicon';
