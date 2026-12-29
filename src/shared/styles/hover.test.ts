/**
 * 올렸을 때(:hover) 모양은 `@media (hover: hover)` 안에만 둔다 — 터치에서는 누른 뒤에도 남는다 (시각규격 25절 8항과 같은 방법).
 * jsdom은 미디어 조건을 계산하지 못하고 vitest는 CSS를 처리하지 않아, 파일을 직접 읽어 글자로 본다(Drawer.test와 같은 방식).
 */
async function readAllCss(): Promise<[path: string, css: string][]> {
  const fsModule = 'node:fs';
  const fs = (await import(/* @vite-ignore */ fsModule)) as {
    readdirSync: (path: string, o: { recursive: true; encoding: 'utf8' }) => string[];
    readFileSync: (path: string, encoding: 'utf8') => string;
  };
  return fs
    .readdirSync('src', { recursive: true, encoding: 'utf8' }) // 저장소 뿌리 기준
    .filter((f) => f.endsWith('.css'))
    .map((f) => [f, fs.readFileSync(`src/${f}`, 'utf8')]);
}

/** 일부러 밖에 둔 것: 흐린 [등록]은 올려도 그대로라는 규칙, 잔디 칸 테두리는 말풍선이 가리키는 칸 표시(터치에서도 뜬다. 맨 왼쪽 열은 요일 라벨에 가리지 않게 앞에 둔다) */
const ALLOWED = [".primary[aria-disabled='true']:not(.busy):hover", '.cell:hover', '.cell:nth-child(-n + 7):hover'];

/** (hover: hover) 밖에 있는 :hover 선택자 */
function bareHovers(css: string): string[] {
  const found: string[] = [];
  const open: string[] = [];
  for (const [, head, mark] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]*)([{};])/g)) {
    if (mark === '}') open.pop();
    if (mark !== '{') continue;
    const rule = head!.trim();
    if (!open.some((o) => o.includes('(hover: hover)'))) found.push(...rule.split(/,\s*\n\s*/).filter((s) => s.includes(':hover')));
    open.push(rule);
  }
  return found;
}

it('모든 :hover 규칙이 마우스가 있는 기기에서만 걸린다', async () => {
  expect(bareHovers('.a:hover { color: red; } @media (hover: hover) { .b:hover { color: red; } }')).toEqual(['.a:hover']);
  const files = await readAllCss();
  expect(files.length).toBeGreaterThan(40);
  const bare = files.flatMap(([path, css]) => bareHovers(css).map((s) => [path, s] as const));
  expect(bare.filter(([, s]) => !ALLOWED.includes(s))).toEqual([]);
  expect(bare.map(([, s]) => s).sort()).toEqual([...ALLOWED].sort());
});
