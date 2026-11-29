/**
 * Korean address / vehicle / public document patterns.
 */

import type { PIIPattern } from '../../types';
import {
  validateKoreanPostal,
  validateKoreanLicensePlate
} from '../../validators/korean';

export const koreanAddressPatterns: PIIPattern[] = [
  {
    type: 'KR_POSTAL_CODE',
    // 5자리 우편번호 - "우편번호" 또는 (우편번호) 형태로 강한 컨텍스트 요구
    regex: /(?:우편번호|우편\s*번호|zip\s*code|postal\s*code)\s*[:\-]?\s*\d{5}\b|\(\s*\d{5}\s*\)/gi,
    priority: 90,
    placeholder: '[우편번호_{n}]',
    description: '한국 우편번호',
    severity: 'low'
  },
  {
    type: 'KR_ROAD_ADDRESS',
    // 도로명주소: 시/도 + (선택적 시/군/구/읍/면/동/리 0~3개) + 도로명 + 번지 + (선택적 아파트·건물 동·호수 상세주소)
    // "종로3가" 같은 '○가' 동명을 받다 보니 "서울 12가 3456" 차량번호판까지 주소로 먹던 문제 → 도로명 자리에 번호판 형태가 오면 거부
    regex: /(?:서울|부산|대구|인천|광주|대전|울산|세종|경기도?|강원(?:특별자치)?도?|충청북도|충청남도|충북|충남|전라북도|전라남도|전북(?:특별자치)?도?|전남|경상북도|경상남도|경북|경남|제주(?:특별자치)?도?)[ \t]*(?:특별시|광역시|특별자치시|도|특별자치도)?[ \t]*(?:[가-힣]{1,8}(?:시|군|구|읍|면|동|리)[ \t]*){0,3}(?!\d{2,3}[ \t]?[가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주바사아자배하허호][ \t]?\d{4}(?!\d))[가-힣0-9·.\-]{1,18}(?:로|길|대로|번길|가)[ \t]*\d{1,5}(?:[-\s]\d{1,4})?(?:번지)?(?:[ \t]*,[ \t]*(?!(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|충청|전라|경상))[가-힣A-Za-z0-9]{1,15})?(?:[ \t]*\d{1,4}[ \t]*동)?(?:[ \t]*\d{1,4}[ \t]*(?:호|층))?/g,
    priority: 145,
    placeholder: '[주소_{n}]',
    description: '한국 도로명/지번 주소',
    severity: 'high'
  },
  {
    type: 'KR_DETAILED_ADDRESS',
    // 상세주소: "(아파트 동/호수)" - 105동 1203호, 아파트 101-1503
    // priority 상향 → 차량번호판(\d{2,3}[가-힣]\d{4})보다 먼저 매칭되도록
    regex: /\b\d{1,4}\s?동\s?\d{1,4}\s?호\b|\b(?:아파트|빌라|오피스텔|타워|맨션|빌딩)\s*\d{1,4}[-\s]?\d{1,4}\b/g,
    priority: 200,
    placeholder: '[상세주소_{n}]',
    description: '아파트 동·호수 상세주소',
    severity: 'medium'
  },
  {
    type: 'KR_LICENSE_PLATE',
    // 차량번호판 — 컨텍스트 또는 지역명 prefix 요구로 false positive 감소
    regex: /\b(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)\s?\d{2,3}[가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주바사아자배하허호]\s?\d{4}\b|\b\d{2,3}[가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주바사아자배하허호]\s?\d{4}\b(?![ \t]*(?:호|동|층|번|길|로|원|명|년|월|일))/g,
    priority: 105,
    validator: (value, context) => {
      const cleaned = value.trim();
      // 지역명 포함은 거의 확실
      if (/^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)/.test(cleaned)) {
        return validateKoreanLicensePlate(value, context);
      }
      // 지역명 없으면 차량 컨텍스트 키워드 요구
      if (!context) return false;
      const carContext = /(차량|자동차|번호판|차번|승용|화물|버스|택시|소나타|아반떼|그랜저|싼타페|렉스턴|승합|덤프|렌터카|렌트카|운전)/.test(context);
      if (!carContext) return false;
      return validateKoreanLicensePlate(value, context);
    },
    placeholder: '[차량번호_{n}]',
    description: '한국 차량번호판',
    severity: 'medium'
  },
  {
    type: 'KR_GOVT_DOC_NO',
    // 정부 문서번호 - 예: 고용노동부 2024-1234, 광주지방고용노동청 2024-1234, 서울지노위 2024부해123
    // 한글 앞의 \b는 매칭되지 않으므로 lookbehind로 경계를 잡고, 기관명은 남긴 채 번호(캡처 그룹)만 마스킹한다.
    regex: /(?<![가-힣A-Za-z0-9])(?:중앙노동위원회|중노위|서울지방노동위원회|서울지노위|경기지노위|부산지노위|대구지노위|인천지노위|광주지노위|대전지노위|울산지노위|충북지노위|충남지노위|전북지노위|전남지노위|경북지노위|경남지노위|제주지노위|고용노동부|[가-힣]{2,4}(?:지방)?고용노동(?:청|지청)|근로감독|노동청)[ \t]*((?:19|20)\d{2}(?:[ \t]?[-‐‑–—－][ \t]?\d{1,7}|(?!년)[가-힣]{1,3}\d{1,7}))(?![0-9A-Za-z]|[-‐‑–—－.]\d)/g,
    priority: 140,
    placeholder: '[행정문서번호_{n}]',
    description: '노동위·근로감독 등 행정 사건번호',
    severity: 'medium'
  }
];

// suppress unused-import lint if validator helper unused after pattern tweaks
void validateKoreanPostal;
