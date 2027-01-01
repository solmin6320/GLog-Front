/**
 * 누름 영역 44는 767 이하와 손가락 기기에 함께 건다 (시각규격 5절). 767에만 걸면 손가락 태블릿에서 다시 작아진다.
 * jsdom은 CSS를 계산하지 못해 파일을 글자로 본다(hover.test.ts와 같은 방식). 공용 부품과 뼈대만 본다.
 */
async function readCss(): Promise<[path: string, css: string][]> {
  const fsModule = 'node:fs';
  const fs = (await import(/* @vite-ignore */ fsModule)) as {
    readdirSync: (path: string, o: { recursive: true; encoding: 'utf8' }) => string[];
    readFileSync: (path: string, encoding: 'utf8') => string;
  };
  return ['src/shared', 'src/layouts'].flatMap((dir) =>
    fs
      .readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.css'))
      .map((f): [string, string] => [f.split(/[\\/]/).pop()!.replace('.module.css', ''), fs.readFileSync(`${dir}/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')]),
  );
}

type Rule = { media: string; selector: string; body: string };

/** 규칙마다 걸린 미디어 조건 · 선택자 · 선언 */
function rules(css: string): Rule[] {
  const found: Rule[] = [];
  const open: string[] = [];
  for (const [, text, mark] of css.matchAll(/([^{}]*)([{}])/g)) {
    if (mark === '{') open.push(text!.replace(/\s+/g, ' ').trim());
    else {
      const selector = open.pop()!;
      if (!selector.startsWith('@')) found.push({ media: open.filter((o) => o.startsWith('@media')).join(' '), selector, body: text!.replace(/\s+/g, ' ').trim() });
    }
  }
  return found;
}

/** 767 이하에서만 보이는 크기를 44로 키우는 것 — 손가락 태블릿에서는 크기를 두고 누름 자리만 넓힌다 */
const PHONE_ONLY = [
  'AppLayout .me',
  'Breadcrumb .list',
  'Breadcrumb .link',
  'Breadcrumb .link::after',
  'Breadcrumb .list > li:last-child > .link, .list > li.nick > .link, .list > li.org > .link, .list > li.fit > .link',
  'Button .btn:not(.xs):not(.sm):not(.lg)',
  'DataTable .table td[data-label]:not(:first-child):has(button)', // 카드로 접히는 표의 줄 — 767 이하에만 있다
  'HeaderNav .write',
  'HeaderSearch .open .field',
  'HeaderSearch .option',
  'HeaderSearch .stateText',
  'IconButton .ib:not(.sm)',
  // 누르는 것이 아니라 위 DataTable 카드 줄의 자리를 잡아 두는 뼈대
  'Skeleton .button',
  'Skeleton .tall',
];

/** 누름 영역 44를 공용 규칙으로 넓히는 것 */
const TAPPED: [file: string, name: string][] = [
  ['AppLayout', 'me'],
  ['Button', 'btn'],
  ['Drawer', 'logoLink'],
  ['HeaderNav', 'write'],
  ['HeaderSearch', 'chip'],
  ['HeaderSearch', 'trigger'],
  ['IconButton', 'ib'],
  ['Logo', 'link'],
  ['SearchInput', 'clear'],
  ['Segmented', 'item'],
  ['Switch', 'switch'],
  ['Tag', 'link'],
  ['Tag', 'remove'],
  ['TeamTag', 'teamTag'],
];

it('767 이하에만 거는 44는 정해 둔 것뿐이다', async () => {
  const phone = (await readCss()).flatMap(([file, css]) =>
    rules(css)
      .filter((r) => r.media.includes('max-width: 767px') && !r.media.includes('pointer: coarse') && r.body.includes('var(--tap'))
      .map((r) => `${file} ${r.selector}`),
  );
  expect(phone.sort()).toEqual([...PHONE_ONLY].sort());
});

it('::after로 넓히는 규칙은 하나이고, 우선순위가 0이라 쓰는 쪽의 position이 빌드 순서와 상관없이 이긴다', async () => {
  const wide = (await readCss()).flatMap(([file, css]) => rules(css).filter((r) => r.body.includes('max(100%, var(--tap))')).map((r) => ({ file, ...r })));
  // 경로 표시는 가로 스크롤 상자 안이라 자리를 따로 맞춘다
  expect(wide.filter((r) => r.file !== 'Breadcrumb')).toEqual([
    expect.objectContaining({ file: 'tapTarget', selector: ':where(.tap)::after', media: '@media (max-width: 767px), (pointer: coarse)' }),
  ]);
  expect(wide.filter((r) => r.file === 'Breadcrumb' && r.media.includes('pointer: coarse'))).toHaveLength(1);
  const shared = (await readCss()).find(([file]) => file === 'tapTarget')![1];
  expect(rules(shared).map((r) => r.selector)).toEqual([':where(.tap)', ':where(.tap)::after']);
});

it('누름 영역을 넓혀야 하는 부품이 모두 공용 규칙을 쓴다', async () => {
  const files = await readCss();
  const tapped = files.flatMap(([file, css]) => rules(css).filter((r) => /composes: tap from '[^']*\/styles\/tapTarget\.module\.css'/.test(r.body)).map((r) => `${file} ${r.selector}`));
  expect(tapped.sort()).toEqual(TAPPED.map(([file, name]) => `${file} .${name}`).sort());
});

it('::after를 붙일 수 없는 입력칸과 붙어 있는 줄은 손가락 기기에서도 보이는 크기가 44다', async () => {
  const files = await readCss();
  const coarse = (file: string, selector: string) =>
    rules(files.find(([f]) => f === file)![1])
      .filter((r) => r.selector === selector && r.media.includes('pointer: coarse'))
      .map((r) => r.body)
      .join(' ');
  expect(coarse('SearchInput', '.sm .input')).toBe('height: var(--tap);');
  expect(coarse('Select', 'select.compact')).toBe('height: var(--tap);');
  expect(coarse('Drawer', '.subLink')).toBe('min-height: var(--tap);');
  expect(coarse('HeaderSearch', '.input')).toContain('height: var(--tap);');
  expect(coarse('HeaderSearch', '.option')).toBe('min-height: var(--tap);');
  expect(coarse('HeaderNav', '.item')).toContain('min-width: var(--tap);');
});
