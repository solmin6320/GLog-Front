import { describe, expect, it } from 'vitest';
import type { LinkContext } from './links';
import { runRender } from './render';
import { safeCode, safeMarkdown } from './safeHtml';

const SHA = 'c'.repeat(40);
const ctx: LinkContext = { place: { userId: '9', org: null }, repo: 'moim', nameWithOwner: 'jiwoo/moim', sha: SHA, defaultBranch: 'main', dir: [] };
const MARK = 'f00d';

function draw(text: string): HTMLElement {
  const box = document.createElement('div');
  box.innerHTML = safeMarkdown(runRender({ kind: 'markdown', text, mark: MARK }), MARK, ctx);
  return box;
}

const ATTRS = new Set(
  'href target rel src alt width height loading decoding referrerpolicy align colspan rowspan start open type checked disabled id class data-h data-ext data-hidden data-scroll'.split(' '),
);
const VALUES: Record<string, RegExp> = {
  href: /^(?:#|https?:\/\/|mailto:|\/profile\/9\/repos\/moim)/i,
  src: /^https:\/\/(?:raw\.githubusercontent\.com|user-images\.githubusercontent\.com|github\.com|img\.shields\.io)\//,
  id: /^md-/,
  class: /^hljs-/,
};
/** 무엇을 넣어도 지켜야 하는 것. 요소가 수천 개인 글도 보므로 어긴 것을 모아 한 번에 단언한다 */
function expectSafe(box: HTMLElement) {
  expect(box.querySelector('script, style, iframe, frame, object, embed, form, button, select, textarea, svg, math, link, meta, base, video, audio, template, noscript, h1, h2, marquee')).toBeNull();
  const bad: string[] = [];
  for (const el of box.querySelectorAll('*')) {
    for (const { name, value } of el.attributes) {
      if (el.localName === 'input' && name === 'aria-label' && value === '할 일') continue; // 우리가 붙인 이름
      if (!ATTRS.has(name) || (VALUES[name] && !VALUES[name].test(value))) bad.push(`${el.localName}[${name}="${value}"]`);
    }
    if (el.localName === 'a' && el.getAttribute('target') && el.getAttribute('rel') !== 'noopener noreferrer nofollow') bad.push('a[rel]');
    if (el.localName === 'input' && (el.getAttribute('type') !== 'checkbox' || !el.hasAttribute('disabled'))) bad.push('input');
  }
  expect(bad).toEqual([]);
}

/** 우리 코드가 쓴 시간만 잰다 — 단언하는 시간은 넣지 않는다 */
function timed() {
  let ms = 0;
  return {
    draw: (text: string) => {
      const at = performance.now();
      const html = safeMarkdown(runRender({ kind: 'markdown', text, mark: MARK }), MARK, ctx);
      ms += performance.now() - at;
      const box = document.createElement('div');
      box.innerHTML = html;
      return box;
    },
    ms: () => ms,
  };
}

/**
 * 그리는 동안 한 메서드를 부른 횟수. 테스트용 DOM은 제 스스로 제곱으로 느려져 시간으로는 우리 코드가 느려진 것을 가리지 못한다.
 * 횟수는 PC가 바빠도 같다
 */
function callsWhile<K extends string>(target: Record<K, (...args: never[]) => unknown>, name: K, work: () => void): number {
  const original = target[name];
  let calls = 0;
  target[name] = function counted(this: unknown, ...args: never[]) {
    calls += 1;
    return Reflect.apply(original, this, args);
  };
  try {
    work();
  } finally {
    target[name] = original;
  }
  return calls;
}

describe('공격 (흐름문구 41-10 HTML, RV19)', () => {
  it.each([
    ['script', '<script>alert(1)</script>\n\nx<script src=//evil.example></script>'],
    ['onerror', '<img src=x onerror=alert(1)>'],
    ['onerror 대소문자 · 빗금', '<IMG/SRC="x"/OnErRoR=alert(1)//>'],
    ['details ontoggle', '<details open ontoggle=alert(1)><summary onclick=alert(1)>a</summary></details>'],
    ['javascript 링크', '<a href="javascript:alert(1)">a</a> [b](javascript:alert(1)) [c](JaVaScRiPt:alert(1)) <javascript:alert(1)>'],
    ['엔티티로 섞은 주소', '<a href="java&#10;script:alert(1)">a</a> <a href="&#1;javascript:alert(1)">b</a> <a href=" &#106;avascript&colon;alert(1)">c</a>'],
    ['data 주소', '[a](data:text/html;base64,PHNjcmlwdD4=) ![b](data:image/svg+xml,%3Csvg%3E)'],
    ['svg', '<svg onload=alert(1)><a xlink:href="javascript:alert(1)"><text>a</text></a><style>*{color:red}</style></svg>'],
    ['math', '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=alert(1)&gt;"></table></mtext></math>'],
    ['mXSS form', '<form><math><mtext></form><form><mglyph><style></math><img src onerror=alert(1)>'],
    ['noscript', '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>'],
    ['iframe srcdoc', '<iframe srcdoc="<script>parent.alert(1)</script>"></iframe>'],
    ['form', '<form action="https://evil.example"><input name=password type=password><input type=checkbox name=a><button>로그인</button></form>'],
    ['style', '<p style="position:fixed;inset:0;background:url(//evil.example)">a</p><style>body{display:none}</style>'],
    ['class · data', '<div class="header modal" data-focus-target data-scroll data-hidden>a</div><span class="hljs-keyword visually-hidden">b</span>'],
    ['id 가로채기', '<div id="root">a</div><a id="main" name="getElementById">b</a><img id=body name=cookie src=a.png><form id=x><input name=attributes></form>'],
    ['template', '<template><img src=x onerror=alert(1)></template><xmp><img src=x onerror=alert(1)></xmp>'],
    ['base · meta', '<base href="https://evil.example/"><meta http-equiv="refresh" content="0;url=//evil.example"><link rel=stylesheet href=//evil.example>'],
    ['끝나지 않은 태그', '<img src="x` `<script>alert(1)</script>"` `>\n<a href="'],
    ['alt로 빠져나오기', '![x" onerror="alert(1)](https://evil.example/a.png "t\\" onload=1")'],
    ['코드 언어 이름', '```"><img/src=x/onerror=alert(1)>\nx\n```\n\n```js"onclick=alert(1)\nlet a\n```'],
    ['코드 안의 HTML', '```html\n<img src=x onerror=alert(1)></code></pre><script>alert(1)</script>\n```\n\n    <script>alert(1)</script>\n\n`<script>`'],
    ['표시 흉내', `<pre data-code="${MARK}-0"></pre><pre data-code="x-0"><img src=x onerror=alert(1)></pre>`],
    ['srcset · picture', '<picture><source srcset="javascript:alert(1)" media="(prefers-color-scheme: light)"><img src=a.png srcset="//evil.example/a 2x"></picture>'],
  ])('%s', (_name, text) => {
    expectSafe(draw(text));
  });

  it('원래 id · name은 없다 — 화면의 요소를 가로채지 못한다', () => {
    const box = draw('<a name="root" id="root"></a><div id="root">글</div>\n\n# root');
    expect(box.querySelector('#root, [name]')).toBeNull();
    expect(box.querySelector('[data-h]')).toHaveAttribute('id', 'md-root');
  });

  it('쓴 사람이 넣은 색 이름은 남지 않고, 우리가 색칠한 코드에만 남는다', () => {
    const box = draw('<span class="hljs-keyword">a</span>\n\n```js\nconst a = "<b>"\n```');
    expect([...box.querySelectorAll('[class]')].every((el) => el.closest('pre'))).toBe(true);
    expect(box.querySelector('pre')).toHaveTextContent('const a = "<b>"');
    expect(box.querySelector('pre .hljs-keyword')).toHaveTextContent('const');
    expect(box.querySelector('pre b')).toBeNull();
  });

  it('색칠한 HTML도 span과 색 이름만 남는다', () => {
    const html = safeCode('<span class="hljs-keyword" onclick="x">a</span><span class="modal">b</span><img src=x onerror=alert(1)><a href="#">c</a>&lt;script&gt;');
    expect(html).toBe('<span class="hljs-keyword">a</span><span>b</span>c&lt;script&gt;');
    const code = safeCode(runRender({ kind: 'code', language: 'xml', text: '<script>alert(1)</script><img onerror="x">' }).html);
    const box = document.createElement('div');
    box.innerHTML = code;
    expect(box.querySelector('script, img')).toBeNull();
    expect(box).toHaveTextContent('<script>alert(1)</script><img onerror="x">');
  });

  it('속성이 아주 많은 요소 · 같은 제목이 아주 많은 글도 길이에 비례해 끝난다', () => {
    const clock = timed();
    const many = Array.from({ length: 5000 }, (_, i) => `x${i}=1`).join(' ');
    const box = clock.draw(`<a href="a.md" ${many} onclick=alert(1)>a</a>\n\n${'# a\n'.repeat(1500)}`);
    expectSafe(box);
    expect(box.querySelector('a')).toHaveAttribute('href', '/profile/9/repos/moim/blob/a.md');
    expect(box.querySelectorAll('[id]')).toHaveLength(1500);
    expect(clock.ms()).toBeLessThan(12_000);
  });

  it('속성 · 같은 제목이 늘어도 하나마다 처음부터 다시 훑지 않는다', () => {
    const many = Array.from({ length: 2000 }, (_, i) => `x${i}=1`).join(' ');
    // 하나씩 떼면 2000번이고, 한 번 뗄 때마다 남은 속성을 훑는다
    expect(callsWhile(Element.prototype, 'removeAttribute', () => draw(`<a href="a.md" ${many}>a</a>`))).toBeLessThan(100);
    // 제목마다 -1부터 다시 찾으면 500 × 500 ÷ 2 = 12만 5천 번이다
    expect(callsWhile(Map.prototype, 'has', () => draw('# a\n'.repeat(500)))).toBeLessThan(10_000);
  });

  it('아주 큰 표 · 깊게 겹친 목록 · 인용에서 멈추지 않는다', () => {
    const clock = timed();
    expectSafe(clock.draw(`|a|b|\n|-|-|\n${'|1|2|\n'.repeat(1500)}`));
    expectSafe(clock.draw(Array.from({ length: 100 }, (_, i) => `${'  '.repeat(i)}- x`).join('\n')));
    expectSafe(clock.draw(`${'>'.repeat(300)} x`));
    // Chrome은 512겹까지만 겹친다. 더 깊게 하면 테스트용 DOM이 읽는 시간만 제곱으로 는다
    expectSafe(clock.draw('<div>'.repeat(600)));
    expect(clock.ms()).toBeLessThan(12_000);
    // 더 깊으면 던진다 — 부르는 쪽(useRendered)이 글자 그대로 보인다
    expect(() => runRender({ kind: 'markdown', text: '>'.repeat(20_000), mark: MARK })).toThrow();
  });
});

describe('그리는 규칙 (흐름문구 41-10 · 시각규격 28절 6항)', () => {
  it('제목은 두 단계 내리고 원래 차례를 적는다. 같은 이름은 뒤에 번호', () => {
    const box = draw('# 하나\n## 시작 하기!\n### a_b-C\n#### d\n##### e\n###### f\n## 시작 하기!');
    expect([...box.querySelectorAll('[data-h]')].map((h) => [h.localName, h.getAttribute('data-h'), h.id])).toEqual([
      ['h3', '1', 'md-하나'], ['h4', '2', 'md-시작-하기'], ['h5', '3', 'md-a_b-c'], ['h6', '4', 'md-d'], ['h6', '5', 'md-e'], ['h6', '6', 'md-f'], ['h4', '2', 'md-시작-하기-1'],
    ]);
  });

  it('#제목은 그 제목으로, 없는 제목이면 글자만', () => {
    const box = draw('## 설치\n[a](#설치) [b](#없음)');
    expect(box.querySelectorAll('a')).toHaveLength(1);
    expect(box.querySelector('a')).toHaveAttribute('href', `#${encodeURIComponent('설치')}`);
    expect(box).toHaveTextContent('b');
  });

  it('안 링크 · 새 탭 링크 · 뗀 링크', () => {
    const box = draw('[안](docs/a.md) [밖](https://example.com) [뗌](../x) [메일](mailto:a@b.co)');
    const [a, b, c] = box.querySelectorAll('a');
    expect(a).toHaveAttribute('href', '/profile/9/repos/moim/blob/docs/a.md');
    expect(a).not.toHaveAttribute('target');
    expect(b).toHaveAttribute('target', '_blank');
    expect(b).toHaveAttribute('data-ext');
    expect(b).toHaveTextContent('밖, 새 탭에서 열려요');
    expect(c).toHaveAttribute('href', 'mailto:a@b.co');
    expect(box.querySelectorAll('a')).toHaveLength(3);
    expect(box).toHaveTextContent('뗌');
  });

  it('배지 링크에는 ext 그림이 없고 숨김 글자만 있다', () => {
    const a = draw('[![b](https://img.shields.io/x)](https://example.com)').querySelector('a')!;
    expect(a).not.toHaveAttribute('data-ext');
    expect(a.querySelector('[data-hidden]')).toHaveTextContent('새 탭에서 열려요');
  });

  it('이미지: 레포 것은 그 커밋의 원본, 늦게 받고 보던 주소를 보내지 않는다', () => {
    const img = draw('<img src="docs/a.png" alt="그림" width="200" height="50%" title="t">').querySelector('img')!;
    expect(img).toHaveAttribute('src', `https://raw.githubusercontent.com/jiwoo/moim/${SHA}/docs/a.png`);
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(img).toHaveAttribute('alt', '그림');
    expect(img).toHaveAttribute('width', '200');
  });

  it('막은 이미지는 링크로, 대체 글이 없으면 이미지 보기. 링크 안이면 글자만', () => {
    const box = draw('![별 수](https://example.com/a.png)\n\n![](https://example.com/b.png)\n\n[![배지](https://example.com/c.png)](https://example.com/d)\n\n![데이터](data:image/png;base64,AA)');
    expect(box.querySelector('img')).toBeNull();
    const links = [...box.querySelectorAll('a')];
    expect(links.map((a) => [a.firstChild!.textContent, a.getAttribute('href')])).toEqual([
      ['이미지: 별 수', 'https://example.com/a.png'], ['이미지 보기', 'https://example.com/b.png'], ['이미지: 배지', 'https://example.com/d'],
    ]);
    expect(box).toHaveTextContent('이미지: 데이터');
  });

  it('picture · gh-dark-mode-only는 밝은 쪽만', () => {
    const box = draw(
      '<picture><source media="(prefers-color-scheme: dark)" srcset="dark.png"><source media="(prefers-color-scheme: light)" srcset="light.png 1x"><img src="base.png"></picture>\n\n![](a.png#gh-dark-mode-only)![](b.png#gh-light-mode-only)',
    );
    expect([...box.querySelectorAll('img')].map((i) => i.getAttribute('src')!.split('/').at(-1))).toEqual(['light.png', 'b.png']);
  });

  it('글쓴이가 적은 aria-label은 지운다', () => {
    const box = draw('<p aria-label="속임">a</p><input type="checkbox" aria-label="속임">');
    expect([...box.querySelectorAll('[aria-label]')].filter((x) => x.getAttribute('aria-label') !== '할 일')).toEqual([]);
  });

  it('할 일 네모 · 표 맞춤 · details · kbd · align은 남는다', () => {
    const box = draw('- [x] a\n- [ ] b\n\n|a|b|\n|:-:|-:|\n|1|2|\n\n<details open><summary>s</summary>\n\nx\n</details>\n\n<p align="center"><kbd>K</kbd><sub>1</sub></p>');
    expect(box.querySelectorAll('input[type=checkbox][disabled]')).toHaveLength(2);
    expect(box.querySelectorAll('input[checked]')).toHaveLength(1);
    // 읽기 이름은 우리가 붙인 것만 (QA 2027-01-02 N9-5)
    expect([...box.querySelectorAll('[aria-label]')].map((i) => [i.localName, i.getAttribute('aria-label')])).toEqual([['input', '할 일'], ['input', '할 일']]);
    expect(box.querySelector('[data-scroll] > table th')).toHaveAttribute('align', 'center');
    expect(box.querySelector('details')).toHaveAttribute('open');
    expect(box.querySelector('p[align=center] kbd')).toHaveTextContent('K');
  });

  it('GitHub처럼 그리지 않는 것은 쓴 글자대로 (41-18)', () => {
    const box = draw(':tada:\n\n> [!NOTE]\n> a\n\n한 줄\n다음 줄');
    expect(box).toHaveTextContent(':tada:');
    expect(box).toHaveTextContent('[!NOTE]');
    expect(box.querySelector('br')).toBeNull();
  });
});

describe('색칠', () => {
  /** 정리까지 거쳐 화면에 들어갈 모습 */
  function paint(language: string, text: string) {
    const box = document.createElement('code');
    box.innerHTML = safeCode(runRender({ kind: 'code', language, text }).html);
    return box;
  }
  /** 굵게 보이는 이름 — repoView.module.css의 굵게 줄과 같은 조건 */
  const bold = (box: HTMLElement) => [...box.querySelectorAll('.hljs-title:not(.invoke__, .inherited__), .hljs-section')].map((el) => el.textContent);

  it.each([
    ['typescript', 'export function isBefore(a: Date) { return addMinutes(a, 3).push(b.map(x)); }\nclass Foo extends Bar implements Baz { run() { this.go(new Qux()); } }', ['isBefore']],
    ['js', 'function* each() {}\nfunction\n  next() {}\nconst go = () => next();\n"function no()"; // function no()', ['each', 'next']],
    ['xml', '<script>function a() { go(new Foo()); }</script>', ['a']],
    ['dart', 'class Foo extends Bar { void run() { go(Baz(1)); } }', ['Foo']],
    ['java', 'class A extends B implements C { void run() { go(new D()); } }', ['A', 'run']],
    ['php', '<?php class A extends B { function f() { g(); $this->h(); } }', ['A', 'f']],
    ['python', 'class A(B):\n  def f(self): g()', ['A', 'f']],
  ])('%s: 선언하는 이름만 굵고 글자는 그대로다', (language, text, names) => {
    const box = paint(language, text);
    expect(bold(box)).toEqual(names);
    expect(box.textContent).toBe(text);
  });

  it('색 이름과 똑같이 쓴 글자는 바꾸지 않는다', () => {
    const text = '<span class="hljs-title class_">A</span> <span class="hljs-keyword">new</span> <span class="hljs-title function_">b</span>';
    for (const language of ['typescript', 'xml', 'java']) {
      expect(paint(language, text).textContent).toBe(text);
      expect(paint(language, `"${text.replaceAll('"', "'")}"`).textContent).toBe(`"${text.replaceAll('"', "'")}"`);
    }
  });

  it('부르는 자리 · 긴 빈 칸이 아주 많아도 색칠이 길이에 비례해 끝난다', () => {
    const at = performance.now();
    const calls = 'f(a);'.repeat(20_000);
    const gap = `function${' '.repeat(200_000)}x`;
    const html = [calls, gap].map((text) => runRender({ kind: 'code', language: 'typescript', text }).html);
    expect(performance.now() - at).toBeLessThan(12_000);
    expect(html[0]).not.toContain('hljs-title');
    expect(html[1]).toContain(' '.repeat(200_000));
  });
  it('모르는 언어는 글자만', () => {
    expect(runRender({ kind: 'code', language: 'nope', text: '<b>&' }).html).toBe('&lt;b&gt;&amp;');
  });
});
