import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { generateHwpxFromMarkdown, markdownToPlainLines } from '../../../site/lib/legal-pro/document-restorer';

describe('한글(.hwpx)로 받기: 마크다운 기호를 걷어 낸다', () => {
  const md = [
    '# 이유서',
    '',
    '## 1. 사건 개요',
    '**신청인** 홍길동은 `2026. 1. 12.` 해고되었다. [성명_2]와 [회사명_1]은 그대로 둔다.',
    '> 인용한 말',
    '- 첫째 항목',
    '| 성명 | 직위 |',
    '| --- | --- |',
    '| 홍길동 | 과장 |',
    '---',
    '```',
    '# 코드 안의 글은 그대로',
    '```',
    '변수 이름 snake_case_name 은 건드리지 않는다.'
  ].join('\n');

  it('제목·굵게·코드·인용·표 기호가 빠지고 글과 번호표는 남는다', () => {
    const lines = markdownToPlainLines(md);
    expect(lines).toContain('이유서');
    expect(lines).toContain('1. 사건 개요');
    expect(lines).toContain('신청인 홍길동은 2026. 1. 12. 해고되었다. [성명_2]와 [회사명_1]은 그대로 둔다.');
    expect(lines).toContain('인용한 말');
    expect(lines).toContain('• 첫째 항목');
    expect(lines).toContain('성명 | 직위');
    expect(lines).toContain('홍길동 | 과장');
    expect(lines).toContain('# 코드 안의 글은 그대로');
    expect(lines).toContain('변수 이름 snake_case_name 은 건드리지 않는다.');
    expect(lines.join('\n')).not.toMatch(/\*\*|`|^\s*\|\s*---/m);
  });

  it('만든 파일의 본문에도 기호가 없다', async () => {
    const buf = await generateHwpxFromMarkdown(md);
    const zip = await JSZip.loadAsync(buf);
    const names = Object.keys(zip.files);
    const section = names.find((n) => /section0\.xml$/.test(n));
    expect(section).toBeTruthy();
    const xml = await zip.file(section as string)!.async('string');
    expect(xml).toContain('이유서');
    expect(xml).toContain('[성명_2]');
    expect(xml).not.toContain('**신청인**');
    expect(xml).not.toContain('## 1.');
  });
});
