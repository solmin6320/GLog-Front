/**
 * 남이 쓴 글을 화면에 넣기 전의 정리 (흐름문구 41-10). 순서를 바꾸지 않는다:
 * 변환(render.ts) → 우리 규칙으로 링크 · 이미지 바꿈 → DOMPurify 허용 목록 → 화면(SafeHtml.tsx).
 * DOMPurify가 돌려준 문자열은 다시 바꾸지 않는다. `SafeHtmlString`은 이 파일만 만든다.
 */
import createDOMPurify, { type Config, type WindowLike } from 'dompurify';
import { blockedImageText } from '../copy';
import { isShownImage, type LinkContext, resolveImage, resolveLink } from './links';
import { HEADING_ID } from './marks';
import type { RenderResult } from './render';

declare const safe: unique symbol;
export type SafeHtmlString = string & { readonly [safe]: true };

/* ---------- 허용 목록 ---------- */

/** 41-10 'HTML' 줄. `div` · `span`은 `align`과 우리가 넣는 것(표를 감싼 칸 · 숨김 글자 · 코드 색)의 그릇이다 */
const TAGS = (
  'h1 h2 h3 h4 h5 h6 p br hr div span ul ol li dl dt dd table thead tbody tfoot tr th td blockquote pre code ' +
  'strong b em i del s strike kbd sub sup details summary img a input'
).split(' ');

/** 쓴 사람의 속성 가운데 남기는 것. 나머지(on… · style · class · id · data-… · name)는 우리 규칙을 넣기 전에 모두 뗀다 */
const AUTHOR_ATTRS: Record<string, readonly string[]> = {
  a: ['href'],
  img: ['src', 'alt', 'width', 'height', 'align'],
  ol: ['start'],
  details: ['open'],
  th: ['align', 'colspan', 'rowspan'],
  td: ['align', 'colspan', 'rowspan'],
  input: ['type', 'checked'],
  pre: ['data-code'],
};
const ALIGNED = ['align'];
const ALIGN_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'div', 'table', 'tr', 'thead', 'tbody']);

const MARKDOWN_CONFIG = {
  ALLOWED_TAGS: TAGS,
  ALLOWED_ATTR: (
    'href target rel src alt width height loading decoding referrerpolicy align colspan rowspan start open type checked disabled ' +
    'id class data-h data-ext data-hidden data-scroll aria-label'
  ).split(' '),
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
} satisfies Config;

const CODE_CONFIG = { ALLOWED_TAGS: ['span'], ALLOWED_ATTR: ['class'], ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false } satisfies Config;

/** highlight.js가 만드는 이름만. 우리 화면의 클래스는 들어올 수 없다 */
const CODE_CLASS = /^hljs-[a-z_-]+(?: (?:hljs-[a-z_-]+|[a-z]+_{1,2}))*$/;

/** 할 일 네모의 읽기 이름. 한 일인지는 '선택됨'이 말한다 */
const TASK_LABEL = '할 일';

const VALUE_RULES: Record<string, (value: string, el: Element) => boolean> = {
  class: (v) => CODE_CLASS.test(v),
  id: (v) => v.startsWith(HEADING_ID),
  href: (v) => /^(?:#|https?:\/\/|mailto:|\/profile\/\d+\/repos\/)/i.test(v),
  src: (v, el) => el.nodeName === 'IMG' && isShownImage(v),
  target: (v) => v === '_blank',
  width: (v) => /^\d{1,5}%?$/.test(v),
  height: (v) => /^\d{1,5}%?$/.test(v),
  align: (v) => /^(?:left|right|center|top|middle|bottom)$/i.test(v),
  colspan: (v) => /^\d{1,3}$/.test(v),
  rowspan: (v) => /^\d{1,3}$/.test(v),
  start: (v) => /^-?\d{1,9}$/.test(v),
  'aria-label': (v, el) => el.nodeName === 'INPUT' && v === TASK_LABEL,
};

const purify = createDOMPurify(window as unknown as WindowLike);
/** 앞 단계가 잘못돼도 여기서 한 번 더 막는다 — 값까지 우리가 만든 꼴인 것만 남긴다 */
purify.addHook('uponSanitizeAttribute', (el, data) => {
  const rule = Object.hasOwn(VALUE_RULES, data.attrName) ? VALUE_RULES[data.attrName] : undefined;
  if (rule && !rule(data.attrValue, el)) data.keepAttr = false;
});
/** 입력칸은 누를 수 없는 할 일 네모만 */
purify.addHook('uponSanitizeElement', (node) => {
  if (node.nodeName !== 'INPUT') return;
  const input = node as HTMLInputElement;
  if (input.getAttribute('type') !== 'checkbox' || !input.hasAttribute('disabled')) input.remove();
});

/** 코드 색칠 결과 정리 — `span`과 색 이름만 남는다 */
export function safeCode(html: string): SafeHtmlString {
  return purify.sanitize(html, CODE_CONFIG) as string as SafeHtmlString;
}

/* ---------- 우리 규칙 ---------- */

const parse = (html: string): HTMLElement => new DOMParser().parseFromString(html, 'text/html').body;

const MANY_ATTRS = 50;

function stripAttributes(root: HTMLElement) {
  for (const el of root.querySelectorAll('*')) {
    const tag = el.localName;
    const keep = Object.hasOwn(AUTHOR_ATTRS, tag) ? AUTHOR_ATTRS[tag]! : ALIGN_TAGS.has(tag) ? ALIGNED : [];
    // 속성을 하나씩 떼면 수의 제곱으로 느려진다. 이상하게 많으면 남길 것만 옮긴 새 요소로 바꾼다
    if (el.attributes.length > MANY_ATTRS) {
      const next = root.ownerDocument.createElement(tag);
      for (const name of keep) if (el.hasAttribute(name)) next.setAttribute(name, el.getAttribute(name)!);
      next.append(...el.childNodes);
      el.replaceWith(next);
    } else for (const { name } of [...el.attributes]) if (!keep.includes(name)) el.removeAttribute(name);
  }
}

/** 표시만 있던 자리에 색칠한 코드를 넣는다. 표시는 부를 때마다 다른 글자라 쓴 사람이 흉내 낼 수 없다 */
function fillCode(root: HTMLElement, codes: readonly string[], mark: string) {
  for (const pre of root.querySelectorAll('pre[data-code]')) {
    const [m, index] = (pre.getAttribute('data-code') ?? '').split('-');
    pre.removeAttribute('data-code');
    const html = m === mark ? codes[Number(index)] : undefined;
    if (html === undefined) continue;
    const code = root.ownerDocument.createElement('code');
    code.append(...parse(`<pre>${html}</pre>`).firstChild!.childNodes);
    pre.replaceChildren(code);
  }
}

/** 어두운 화면용 그림은 뺀다 — 이 서비스에는 다크 모드가 없다 (화면정의서 3-6) */
function keepLightPictures(root: HTMLElement) {
  for (const picture of root.querySelectorAll('picture')) {
    const img = picture.querySelector('img');
    const light = [...picture.querySelectorAll('source')].find((x) => /prefers-color-scheme:\s*light/i.test(x.getAttribute('media') ?? ''));
    const src = light?.getAttribute('srcset')?.trim().split(/[\s,]+/)[0];
    if (img && src) img.setAttribute('src', src);
    if (img) picture.replaceWith(img);
    else picture.remove();
  }
}

/** 제목 글자 → GitHub의 앵커 이름: 소문자 · 글자와 숫자와 `-` `_`만 · 빈 칸은 `-` · 같은 이름은 뒤에 -1, -2 */
function slugger() {
  const used = new Map<string, number>();
  return (text: string) => {
    const base = text.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-');
    let slug = base;
    let n = used.get(base) ?? 0;
    while (used.has(slug)) {
      n += 1;
      slug = `${base}-${n}`;
    }
    used.set(base, n);
    used.set(slug, used.get(slug) ?? 0);
    return slug;
  };
}

/** h1은 화면 h2 아래라 두 단계 내린다. 보이는 크기는 원래 차례(data-h)로 정한다 (시각규격 28절 6항) */
function lowerHeadings(root: HTMLElement): Set<string> {
  const slugOf = slugger();
  const slugs = new Set<string>();
  for (const heading of root.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
    const level = Number(heading.localName[1]);
    const next = root.ownerDocument.createElement(`h${Math.min(level + 2, 6)}`);
    const slug = slugOf(heading.textContent ?? '');
    slugs.add(slug);
    next.id = `${HEADING_ID}${slug}`;
    next.setAttribute('data-h', String(level));
    const align = heading.getAttribute('align');
    if (align) next.setAttribute('align', align);
    next.append(...heading.childNodes);
    heading.replaceWith(next);
  }
  return slugs;
}

function unwrap(el: Element) {
  el.replaceWith(...el.childNodes);
}

const hasText = (el: Element) => (el.textContent ?? '').trim() !== '';

/** 새 탭으로 여는 링크로 만든다. 그림만 든 링크(배지)에는 `ext` 그림이 없고 숨김 글자만 둔다 */
function openOutside(a: Element, url: string) {
  a.setAttribute('href', url);
  a.setAttribute('target', '_blank');
  a.setAttribute('rel', 'noopener noreferrer nofollow');
  if (hasText(a)) a.setAttribute('data-ext', '');
  const note = a.ownerDocument.createElement('span');
  note.setAttribute('data-hidden', '');
  note.textContent = ', 새 탭에서 열려요';
  a.append(note);
}

function rewriteImages(root: HTMLElement, ctx: LinkContext) {
  for (const img of root.querySelectorAll('img')) {
    const target = resolveImage(img.getAttribute('src') ?? '', ctx);
    if (target.kind === 'show') {
      img.setAttribute('src', target.src);
      img.setAttribute('loading', 'lazy');
      img.setAttribute('decoding', 'async');
      img.setAttribute('referrerpolicy', 'no-referrer');
      continue;
    }
    if (target.kind === 'dark') {
      img.remove();
      continue;
    }
    // 막은 이미지: 자리에 링크. 이미 링크 안이면 링크를 겹칠 수 없어 글자만 둔다 — 누르면 그 링크가 열린다
    const text = blockedImageText((img.getAttribute('alt') ?? '').trim());
    if (target.url === null || img.closest('a')) {
      img.replaceWith(text);
      continue;
    }
    const a = root.ownerDocument.createElement('a');
    a.textContent = text;
    a.setAttribute('href', target.url);
    img.replaceWith(a);
  }
}

function rewriteLinks(root: HTMLElement, ctx: LinkContext, slugs: ReadonlySet<string>) {
  for (const a of root.querySelectorAll('a')) {
    const target = resolveLink(a.getAttribute('href') ?? '', ctx);
    const empty = !hasText(a) && !a.querySelector('img');
    if (!target || empty) unwrap(a);
    else if (target.kind === 'outside') openOutside(a, target.url);
    else if (target.kind === 'mail') a.setAttribute('href', target.url);
    else if (target.kind === 'inside') a.setAttribute('href', target.to);
    else {
      // 없는 제목으로 가는 링크는 눌러도 갈 곳이 없다
      const slug = [target.hash, target.hash.toLowerCase()].find((h) => slugs.has(h));
      if (slug === undefined) unwrap(a);
      else a.setAttribute('href', `#${encodeURIComponent(slug)}`);
    }
  }
}

function frameWide(root: HTMLElement) {
  for (const pre of root.querySelectorAll('pre')) pre.setAttribute('data-scroll', '');
  for (const table of root.querySelectorAll('table')) {
    const box = root.ownerDocument.createElement('div');
    box.setAttribute('data-scroll', '');
    table.replaceWith(box);
    box.append(table);
  }
}

export function safeMarkdown({ html, codes }: RenderResult, mark: string, ctx: LinkContext): SafeHtmlString {
  // 이 문서는 화면에 붙지 않는다 — 스크립트가 돌지 않고 그림도 받지 않는다
  const root = parse(html);
  keepLightPictures(root);
  stripAttributes(root);
  const slugs = lowerHeadings(root);
  rewriteImages(root, ctx);
  rewriteLinks(root, ctx, slugs);
  for (const input of root.querySelectorAll('input')) {
    input.setAttribute('disabled', '');
    input.setAttribute('aria-label', TASK_LABEL);
  }
  fillCode(root, codes, mark);
  frameWide(root);
  return purify.sanitize(root.innerHTML, MARKDOWN_CONFIG) as string as SafeHtmlString;
}
