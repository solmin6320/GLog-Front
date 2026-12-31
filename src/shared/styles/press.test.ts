/**
 * 버튼 눌림 (시각규격 38절 1항). jsdom은 :active와 CSS를 계산하지 못해 파일을 글자로 본다(hover.test.ts와 같은 방식).
 * 실제 자리 · 색 · 덮개가 지워지지 않는지는 배포용 빌드의 화면으로 본다.
 */
async function read(path: string): Promise<string> {
  const fsModule = 'node:fs';
  const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as { readFileSync: (path: string, encoding: 'utf8') => string };
  return readFileSync(`src/${path}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
}
const PRESSED = ".press.press:active:not(:disabled):not([aria-disabled='true'])";

it('누르면 바로 1px 내려가고 덮개가 깔린다. 누를 수 없는 버튼은 빠진다', async () => {
  const css = await read('shared/styles/press.module.css');
  expect(css).toContain(`${PRESSED} { transform: translateY(1px); background-image: linear-gradient(var(--press-veil), var(--press-veil)); transition-duration: 0s; }`);
  // disabled · aria-disabled를 빼지 않은 누름 규칙이 없다
  for (const [selector] of css.matchAll(/[^{}]*:active[^{}]*(?=\{)/g)) expect(selector).toContain(PRESSED);
});

it('내려간 만큼 비는 위쪽을 메우고 누름 자리 44는 제자리에 둔다', async () => {
  const css = await read('shared/styles/press.module.css');
  expect(css).toContain(`${PRESSED}::before { content: ''; position: absolute; inset: -2px 0 0; }`);
  expect(css).toContain(`${PRESSED}::after { transform: translate(-50%, calc(-50% - 1px)); }`);
});

it('움직임 줄이기면 내려가지 않고 누름 자리도 그대로다. 덮개는 남는다', async () => {
  const reduce = (await read('shared/styles/press.module.css')).split('@media (prefers-reduced-motion: reduce)')[1]!;
  expect(reduce).toContain(`${PRESSED} { transform: none; }`);
  expect(reduce).toContain(`${PRESSED}::after { transform: translate(-50%, -50%); }`);
  expect(reduce).not.toContain('background');
});

it.each([
  ['shared/ui/Button/Button.module.css', '.btn'],
  ['shared/ui/IconButton/IconButton.module.css', '.ib'],
  ['layouts/AppLayout/HeaderNav.module.css', '.write'],
  ['features/chat/components/chat.module.css', '.back'],
])('%s %s가 눌림을 쓰고 150ms로 돌아온다', async (path, selector) => {
  const css = await read(path);
  const body = css.slice(css.indexOf(`${selector} { composes`)).split('}')[0]!;
  expect(body).toMatch(/composes: press from '[^']*\/styles\/press\.module\.css';/);
  expect(body).toMatch(/transition: transform 150ms/);
});

it('초록 · 검정 버튼은 누르는 동안 바탕도 바뀐다. 올린 모양 뒤에 있다', async () => {
  const css = await read('shared/ui/Button/Button.module.css');
  const primary = ".primary:active:not(:disabled):not([aria-disabled='true']) { background-color: var(--green-h); }";
  expect(css.indexOf(primary)).toBeGreaterThan(css.lastIndexOf(':hover'));
  expect(css).toContain(".dark:active:not(:disabled):not([aria-disabled='true']) { background-color: var(--ink-2); }");
  const write = await read('layouts/AppLayout/HeaderNav.module.css');
  expect(write.indexOf('.write:active { background-color: var(--green-h); }')).toBeGreaterThan(write.indexOf('.write:hover'));
});
