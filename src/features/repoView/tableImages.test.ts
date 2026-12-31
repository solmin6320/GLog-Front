import { describe, expect, it } from 'vitest';
import type { LinkContext } from './lib/links';
import { runRender } from './lib/render';
import { safeMarkdown } from './lib/safeHtml';

/**
 * 표 안 그림의 폭 (시각규격 28절 6항). jsdom은 폭을 계산하지 못해 CSS는 파일을 글자로 보고(press.test.ts와 같은 방식),
 * 그 선택자가 정리(safeHtml.ts)를 마친 실제 HTML에 걸리는지를 따로 본다. 실제 폭은 배포용 빌드의 화면으로 본다.
 */
async function read(): Promise<string> {
  const fsModule = 'node:fs';
  const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as { readFileSync: (path: string, encoding: 'utf8') => string };
  return readFileSync('src/features/repoView/repoView.module.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
}

const ctx: LinkContext = { place: { userId: '9', org: null }, repo: 'moim', nameWithOwner: 'jiwoo/moim', sha: 'c'.repeat(40), defaultBranch: 'main', dir: [] };
const draw = (text: string) => {
  const box = document.createElement('div');
  box.className = 'md';
  box.innerHTML = safeMarkdown(runRender({ kind: 'markdown', text, mark: 'm' }), 'm', ctx);
  return box;
};

describe('CSS', () => {
  it('표 안 그림은 %가 아닌 길이로 막는다 — %는 가운데 정렬 칸에서 원본 폭까지 커진다', async () => {
    const css = await read();
    expect(css).toContain('.md :is(th, td) img { max-width: clamp(var(--least), 100cqi / var(--cols) - var(--edge), var(--most)); }');
    const values = [...css.matchAll(/--(?:least|edge|most): ([^;]+);/g)].map(([, v]) => v);
    expect(values).not.toHaveLength(0);
    for (const v of values) expect(v).toMatch(/^\d+(?:px|cqi)$/);
  });

  it('cqi의 기준은 표를 감싼 칸이다. 표 안의 표는 바깥 칸을 쓴다', async () => {
    const css = await read();
    const outer = css.indexOf('.md [data-scroll]:has(> table) { container-type: inline-size; }');
    expect(outer).toBeGreaterThan(-1);
    // 우선순위가 같아 뒤에 있어야 이긴다
    expect(css.indexOf('.md :is(th, td) [data-scroll] { container-type: normal; }')).toBeGreaterThan(outer);
  });

  it('768에서는 세 장이 다 들어가고, 휴대폰에서는 한 장이 320에서도 다 보인다', async () => {
    const css = await read();
    const [wide, phone] = [...css.matchAll(/--least: (\d+)px;/g)].map(([, v]) => Number(v));
    expect(css.indexOf('.md table { --least: ')).toBeGreaterThan(css.indexOf('@media (max-width: 767px)'));
    const EDGE = 25; // 칸 여백 24 + 겹친 테두리 1
    expect(3 * (wide! + EDGE) + 1).toBeLessThanOrEqual(670); // 768의 칸 670
    expect(phone! + EDGE + 1).toBeLessThanOrEqual(254); // 320의 칸 254
  });

  it('밀리는 상자는 링크의 숨김 글자를 가둔다', async () => {
    expect(await read()).toMatch(/\.md \[data-scroll\] \{ position: relative; overflow-x: auto;/);
  });
});

describe('선택자와 실제 HTML', () => {
  const cols = (box: HTMLElement) => [2, 3, 4].filter((n) => box.querySelector('table')!.matches(`:has(> * > tr > :nth-child(${n}))`)).at(-1) ?? 1;
  const row = (n: number) => `<table><tr>${'<td align="center"><img src="a.png"></td>'.repeat(n)}</tr></table>`;

  it.each([
    ['HTML 1칸', row(1), 1],
    ['HTML 2칸', row(2), 2],
    ['HTML 3칸', row(3), 3],
    ['HTML 5칸', row(5), 4],
    ['마크다운 2칸', '| 가 | 나 |\n|---|---|\n| ![](a.png) | ![](b.png) |', 2],
  ])('열 수를 센다: %s', (_name, text, n) => {
    const box = draw(text);
    expect(box.querySelectorAll('.md [data-scroll]:has(> table)')).toHaveLength(1);
    expect(cols(box)).toBe(n);
  });

  it('가운데 정렬 칸은 HTML로 써도 마크다운으로 써도 align으로 온다', () => {
    expect(draw(row(1)).querySelector("td[align='center'] img")).not.toBeNull();
    expect(draw('| 가 |\n|:-:|\n| ![](a.png) |').querySelector("td[align='center'] img")).not.toBeNull();
  });

  it('표 밖 그림에는 걸리지 않는다', () => {
    expect(draw('![](a.png)').querySelector(':is(th, td) img')).toBeNull();
  });
});
