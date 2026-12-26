import { describe, expect, it } from 'vitest';

/**
 * 입력칸은 field.module.css의 `.inp`와 부품의 클래스를 한 요소에 함께 붙인다. 부품 쪽이 클래스 하나짜리 선택자면 우선순위가 같아,
 * 들른 화면에 따라 나중에 온 CSS가 이긴다 — 프로필을 보고 게시판에 오면 돋보기와 글자가 겹쳤다(사용자 신고 2026-12-26).
 */
const PARTS = ['SearchInput', 'Select', 'TextArea'];

describe('입력칸 CSS는 불러온 순서에 기대지 않는다', () => {
  it.each(PARTS)('%s', async (part) => {
    // hover.test.ts와 같은 방식 — jsdom은 CSS를 계산하지 못해 파일을 글자로 본다
    const fsModule = 'node:fs';
    const fs = (await import(/* @vite-ignore */ fsModule)) as { readFileSync: (path: string, encoding: 'utf8') => string };
    const read = (ext: string) => fs.readFileSync(`src/shared/ui/${part}/${part}.${ext}`, 'utf8');
    const used = /cx\(fieldStyles\.inp,(.*)\)\}/.exec(read('tsx'))?.[1] ?? '';
    const names = [...used.matchAll(/\bstyles\.(\w+)/g)].map((m) => m[1]!);
    expect(names.length).toBeGreaterThan(0);
    const css = read('module.css');
    for (const name of names) expect(css, `.${name}`).not.toMatch(new RegExp(`^\\s*\\.${name}\\s*[,{]`, 'm'));
  });
});
