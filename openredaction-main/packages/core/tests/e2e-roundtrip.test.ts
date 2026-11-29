import { describe, it, expect } from 'vitest';
import {
  redactText,
  extractText,
  restoreFromMap
} from '../../../site/lib/legal-pro/redactor';
import {
  generateDocxFromMarkdown,
  generateHwpxFromMarkdown,
  restoreUploadedFile
} from '../../../site/lib/legal-pro/document-restorer';

describe('실로마스킹 Legal Pro 왕복(Round-Trip) 통합 검증', () => {
  it('1단계: 상담일지·사업자등록증·비밀번호 포함 문서를 암호화 마크다운(.md)으로 정확히 변환한다', async () => {
    const sampleDoc = `# 사건 기초 자료 및 사업자등록증 정보
- 상호(법인명): 주식회사 한동산업
- 사업자등록번호: 220-81-62517
- 대표자: 박영수
- 근로자 성명: 김철수 (주민등록번호: 850101-1234566, 연락처: 010-1234-5678)
- 사내 그룹웨어 아이디: chulsoo_kim / 비밀번호: Hdong!2026#
- 비고: 대외비키워드_알파 프로젝트 관련 부당해고 구제신청`;

    const res = await redactText({
      text: sampleDoc,
      presetId: 'kr-professional',
      mode: 'placeholder',
      customRules: '지정항목: 대외비키워드_알파',
      sequentialTokens: true,
      includeAiHeader: true,
      embedRestoreKey: true,
      documentTitle: '부당해고 사건 통합 자료'
    });

    // 원본 민감정보가 마크다운 본문에 남아있지 않아야 함 (주석 제외 본문 확인)
    expect(res.redacted).not.toContain('주식회사 한동산업');
    expect(res.redacted).not.toContain('220-81-62517');
    expect(res.redacted).not.toContain('박영수');
    expect(res.redacted).not.toContain('김철수');
    expect(res.redacted).not.toContain('850101-1234566');
    expect(res.redacted).not.toContain('Hdong!2026#');
    expect(res.redacted).not.toContain('chulsoo_kim');
    expect(res.redacted).not.toContain('대외비키워드_알파');

    // 순번 토큰이 생성되었는지 확인
    expect(res.redacted).toContain('[회사명_1]');
    expect(res.redacted).toContain('[사업자번호_1]');
    expect(res.redacted).toContain('[성명_1]');
    expect(res.redacted).toContain('[주민번호_1]');
    expect(res.redacted).toContain('[비밀번호_1]');
    expect(res.redacted).toContain('[계정ID_1]');
    expect(res.redacted).toContain('[지정항목_1]');

    // AI에게 주는 안내문은 들어가고, 암호가 없으면 복구키는 파일에 넣지 않는다
    expect(res.markdownOutput).toContain('AI에게 드리는 안내');
    expect(res.markdownOutput).not.toContain('SILRO-MAP-B64:');
    expect(res.markdownOutput).not.toContain('SILRO-MAP-ENC:');

    // 암호를 주면 암호로 잠근 복구키만 들어간다 (실제 이름은 파일에 평문으로 남지 않는다)
    const locked = await redactText({
      text: sampleDoc,
      presetId: 'kr-professional',
      mode: 'placeholder',
      sequentialTokens: true,
      includeAiHeader: true,
      embedRestoreKey: true,
      passphrase: 'test-1234'
    });
    expect(locked.markdownOutput).toContain('SILRO-MAP-ENC:');
    expect(locked.markdownOutput).not.toContain('SILRO-MAP-B64:');
    expect(locked.markdownOutput).not.toContain('김철수');
  });

  it('문장 속 이름·금액·회사명을 읽기 좋게 가린다 (관계 호칭·나열·나이 표기·금액은 숫자만)', async () => {
    const text = [
      '동료 박영희는 그날 현장에 있었다고 말했다.',
      '증인 이민정과 최영호가 이를 목격했다.',
      '정미숙(45세, 여)은 2023년 입사했다.',
      '피해자는 임수정이고 행위자는 오세훈 팀장이다.',
      '사용자: 상호(법인명): 주식회사 한동산업 (사업자등록번호: 220-81-62517, 대표자: 박영수)',
      '체불액 합계 4,500,000원 및 미지급 퇴직금 3,200,000원이 발생했다.',
      '피해자는 정신적 고통을 호소했고 직원 전원이 참석했다. 상사 지시로 연장근로를 했다.'
    ].join('\n');
    // "금액도 가리기"를 켠 경우다. 기본은 금액을 가리지 않는다 (v2.3, 아래 시험)
    const res = await redactText({ text, presetId: 'kr-professional', mode: 'placeholder', sequentialTokens: true, maskAmounts: true });
    for (const name of ['박영희', '이민정', '최영호', '정미숙', '임수정', '오세훈', '박영수']) {
      expect(res.redacted).not.toContain(name);
    }
    expect(res.redacted).not.toContain('4,500,000원');
    expect(res.redacted).not.toContain('3,200,000원');
    expect(res.redacted).toContain('미지급 퇴직금 [급여액_');
    expect(res.redacted).toContain('체불액 합계 [급여액_');
    expect(Object.values(res.redactionMap)).toContain('주식회사 한동산업');
    expect(Object.values(res.redactionMap).some((v) => /[(（]\s*$/.test(v))).toBe(false);
    // 사람 이름이 아닌 일반 낱말은 그대로 둔다
    expect(res.redacted).toContain('피해자는 정신적 고통을 호소했고 직원 전원이 참석했다. 상사 지시로 연장근로를 했다.');
  });

  it('금액은 기본으로 가리지 않고, "금액도 가리기"를 켜면 임금·체불액·퇴직금을 빠짐없이 가린다', async () => {
    const text = '진정인 홍길순의 체불임금 합계 12,340,000원, 월 급여 2,500,000원, 퇴직금 3,200,000원, 연봉 4,200만원을 지급하라. 최저임금은 시간급 10,320원이다.';
    const off = await redactText({ text, presetId: 'kr-professional', mode: 'placeholder' });
    expect(off.redacted).not.toContain('홍길순');
    for (const amount of ['12,340,000원', '2,500,000원', '3,200,000원', '4,200만원', '10,320원']) {
      expect(off.redacted).toContain(amount);
    }
    expect(off.redacted).not.toContain('[급여액_');

    const on = await redactText({ text, presetId: 'kr-professional', mode: 'placeholder', maskAmounts: true });
    for (const amount of ['12,340,000원', '2,500,000원', '3,200,000원', '4,200만원']) {
      expect(on.redacted).not.toContain(amount);
    }
    expect(on.redacted).toContain('체불임금 합계 [급여액_');
    expect(on.redacted).toContain('월 급여 [급여액_');
  });

  it('표(엑셀·명단)의 성명 칸에 이름만 적혀 있어도 가린다', async () => {
    const text = [
      '| 성명 | 직위 | 비고 |',
      '| --- | --- | --- |',
      '| 김철수 | 대리 | 정상 |',
      '| 이민정 | 사원 | 합계 |',
      '| 합계 | - | 2명 |'
    ].join('\n');
    const res = await redactText({ text, presetId: 'kr-professional', mode: 'placeholder', sequentialTokens: true });
    expect(res.redacted).not.toContain('김철수');
    expect(res.redacted).not.toContain('이민정');
    expect(res.redacted).toContain('| 합계 | - | 2명 |');
    expect(res.redacted).toContain('| 대리 |');
  });

  it('2단계: AI가 작성한 마크다운·워드(.docx)·한글(.hwpx) 문서를 업로드하면 조사 보정과 함께 완벽히 원상복구한다', async () => {
    const redactionMap: Record<string, string> = {
      '[성명_1]': '김철수', // 받침 없음 -> 는, 가, 를, 와, 로
      '[성명_2]': '박실로', // 받침 없음
      '[성명_3]': '강철중', // 받침 있음(ㅇ) -> 은, 이, 을, 과, 으로
      '[회사명_1]': '주식회사 한동산업', // 받침 있음(ㅂ) -> 은, 이, 을, 과, 으로
      '[주민번호_1]': '850101-1234566',
      '[사업자번호_1]': '220-81-62517',
      '[비밀번호_1]': 'Hdong!2026#'
    };

    // AI가 작성한 법률 이유서 초안 (조사 불일치 및 공백 변형 토큰 포함)
    const aiDraftMarkdown = `# 부당해고 구제신청 이유서

## 1. 당사자 지위
신청인 [성명_1]은(는) 피신청인 [회사명_1]를 상대로 구제신청을 제기하였습니다.
또한 참고인 [성명_3]는 당시 인사팀장으로서 해고 통보서에 서명하였습니다.
대표자 (성명_2)은 사업자등록번호 [사업자번호_1] 사업장의 경영책임자입니다.
신청인 [성명_1]이 사용한 초기 비밀번호 [비밀번호_1]와 주민번호 [주민번호_1] 기록을 제출합니다.`;

    // A) 텍스트/마크다운 스마트 복원 검증 (한국어 조사 자동 교정 확인)
    const textRestored = restoreFromMap(aiDraftMarkdown, redactionMap, {
      fixParticles: true,
      fuzzyTokens: true
    });

    expect(textRestored.restored).toContain('신청인 김철수는'); // 김철수(무받침) + 은(는) -> 는
    expect(textRestored.restored).toContain('피신청인 주식회사 한동산업을'); // 산업(받침 ㅂ) + 를 -> 을
    expect(textRestored.restored).toContain('참고인 강철중은'); // 강철중(받침 ㅇ) + 는 -> 은
    expect(textRestored.restored).toContain('대표자 박실로는'); // (성명_2) 퍼지 매칭 + 은 -> 는
    expect(textRestored.restored).toContain('신청인 김철수가'); // 김철수(무받침) + 이 -> 가
    expect(textRestored.restored).toContain('220-81-62517');
    expect(textRestored.restored).toContain('Hdong!2026#');

    // B) AI가 출력한 워드(.docx) 파일 업로드 후 서식 보존 원상복구 검증
    const aiDocxBuffer = await generateDocxFromMarkdown(aiDraftMarkdown, 'AI_작성_이유서');
    const restoredDocx = await restoreUploadedFile(
      aiDocxBuffer,
      'AI_작성_이유서.docx',
      redactionMap,
      { fixParticles: true, fuzzyMatch: true, outputFormat: 'original' }
    );
    expect(restoredDocx.restoredFilename).toBe('AI_작성_이유서_원상복구.docx');
    expect(restoredDocx.replacedCount).toBeGreaterThanOrEqual(6);

    // 복구된 DOCX를 다시 마크다운으로 추출하여 실제 이름이 들어있는지 확인
    const reExtractedDocx = await extractText(
      restoredDocx.restoredBuffer,
      restoredDocx.restoredFilename
    );
    expect(reExtractedDocx.markdown).toContain('김철수는');
    expect(reExtractedDocx.markdown).toContain('주식회사 한동산업을');
    expect(reExtractedDocx.markdown).toContain('강철중은');
    expect(reExtractedDocx.markdown).not.toContain('[성명_1]');

    // C) AI가 출력한 한글(.hwpx) 파일 업로드 후 서식 보존 원상복구 검증
    const aiHwpxBuffer = await generateHwpxFromMarkdown(aiDraftMarkdown);
    const restoredHwpx = await restoreUploadedFile(
      aiHwpxBuffer,
      'AI_작성_이유서.hwpx',
      redactionMap,
      { fixParticles: true, fuzzyMatch: true, outputFormat: 'original' }
    );
    expect(restoredHwpx.restoredFilename).toBe('AI_작성_이유서_원상복구.hwpx');
    expect(restoredHwpx.replacedCount).toBeGreaterThanOrEqual(6);

    const reExtractedHwpx = await extractText(
      restoredHwpx.restoredBuffer,
      restoredHwpx.restoredFilename
    );
    expect(reExtractedHwpx.markdown).toContain('김철수는');
    expect(reExtractedHwpx.markdown).toContain('주식회사 한동산업을');
    expect(reExtractedHwpx.markdown).not.toContain('[성명_1]');
  });
});
