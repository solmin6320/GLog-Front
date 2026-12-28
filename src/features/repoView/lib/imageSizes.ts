/**
 * README 이미지의 자리 (시각규격 28절). 그림이 온 뒤에 아래 글이 밀리지 않게, 글을 보이기 전에 크기를 읽는다.
 * - 읽는 것은 정리(safeHtml.ts)를 마친 글의 `src`뿐이다. 요청의 꼴도 화면의 `<img>`와 같다(허용한 출처 · no-referrer).
 * - 자리는 화면에 붙은 `<img>`에만 준다. 정리가 막는 속성을 글자에 다시 넣지 않는다.
 */
import { useEffect, useMemo, useState } from 'react';
import { isShownImage } from './links';
import type { SafeHtmlString } from './safeHtml';

/** 글을 늦추는 가장 긴 시간 */
export const SIZE_WAIT_MS = 500;
/** 앞의 몇 장까지 읽나 */
export const SIZE_MAX_IMAGES = 8;
const LOOK_EVERY_MS = 30;

type Size = { w: number; h: number };

/** 주소에 커밋이 들어 있어 거의 바뀌지 않는다. null: 읽어 봤지만 시간 안에 알지 못했다 — 돌아왔을 때 또 기다리지 않는다 */
const KEEP = 300;
const sizes = new Map<string, Size | null>();

function remember(src: string, size: Size | null) {
  sizes.delete(src);
  sizes.set(src, size);
  if (sizes.size > KEEP) sizes.delete(sizes.keys().next().value!);
}

const sizeOf = (img: HTMLImageElement): Size | null => (img.naturalWidth > 0 && img.naturalHeight > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : null);

/** 높이가 거의 다 20이라 크기를 읽지 않는다 */
const isBadge = (src: string) => /^https:\/\/img\.shields\.io\/|\/badge(?:\.svg|s?\/)/i.test(src);

/** 폭과 높이가 둘 다 숫자로 적힌 그림은 브라우저가 자리를 잡는다 */
const hasBoth = (img: Element) => ['width', 'height'].every((name) => /^\d+$/.test(img.getAttribute(name) ?? ''));

/** 크기를 읽을 그림의 주소. 앞에서부터 센 뒤에 아는 것을 뺀다 — 다시 열 때마다 다음 여덟 장을 받지 않게 */
export function imagesToRead(html: SafeHtmlString): string[] {
  if (!html.includes('<img')) return [];
  // 이 문서는 화면에 붙지 않아 그림을 받지 않는다
  const found = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('img')]
    .filter((img) => !hasBoth(img))
    .map((img) => img.getAttribute('src') ?? '')
    .filter((src) => isShownImage(src) && !isBadge(src));
  return [...new Set(found)].slice(0, SIZE_MAX_IMAGES).filter((src) => !sizes.has(src));
}

/**
 * 크기를 읽는다. 모두 알았거나 `SIZE_WAIT_MS`가 지나면 `onDone`을 한 번 부른다.
 * 다 받지 않아도 앞부분이 오면 크기를 안다. 시간이 지나도 받던 것은 끊지 않는다 — 화면의 `<img>`가 이어서 쓴다.
 * 돌려준 함수를 부르면 그만둔다: 받던 것을 끊고 `onDone`을 부르지 않는다.
 */
export function readSizes(srcs: readonly string[], onDone: () => void): () => void {
  // 그만둘 때까지 쥐고 있어야 브라우저가 받은 그림을 버리지 않아 화면의 <img>가 다시 받지 않는다
  const images = srcs.map((src) => {
    const img = new Image();
    img.setAttribute('referrerpolicy', 'no-referrer');
    img.setAttribute('decoding', 'async');
    return { src, img };
  });
  const left = new Set(images);
  let over = false;

  const settle = (item: (typeof images)[number], size: Size | null) => {
    if (over || !left.delete(item)) return;
    remember(item.src, size);
    if (left.size === 0) finish();
  };
  const look = () => {
    for (const item of [...left]) {
      const size = sizeOf(item.img);
      if (size) settle(item, size);
    }
  };
  const finish = () => {
    over = true;
    clearInterval(every);
    clearTimeout(limit);
    onDone();
  };
  const every = setInterval(look, LOOK_EVERY_MS);
  const limit = setTimeout(() => {
    look();
    if (over) return;
    for (const { src } of left) remember(src, null);
    finish();
  }, SIZE_WAIT_MS);

  for (const item of images) {
    item.img.onload = () => settle(item, sizeOf(item.img));
    item.img.onerror = () => settle(item, null);
    item.img.src = item.src;
  }

  return () => {
    over = true;
    clearInterval(every);
    clearTimeout(limit);
    for (const { img } of images) {
      img.onload = null;
      img.onerror = null;
      if (!img.complete) img.removeAttribute('src');
    }
  };
}

/** 글을 보여도 되나 — 읽을 그림이 없거나, 다 읽었거나, 시간이 지났다. 화면을 떠나거나 글이 바뀌면 읽기를 그만둔다 */
export function useImageSizes(html: SafeHtmlString | null): boolean {
  const srcs = useMemo(() => (html === null ? [] : imagesToRead(html)), [html]);
  const [read, setRead] = useState<readonly string[] | null>(null);
  useEffect(() => (srcs.length ? readSizes(srcs, () => setRead(srcs)) : undefined), [srcs]);
  return srcs.length === 0 || read === srcs;
}

/**
 * 화면에 붙은 그림에 자리를 준다. 크기를 알면 그 비율로, 모르면 어림으로(`data-wait`, 값은 repoView.module.css).
 * 그림이 오면 준 것을 모두 지운다 — 다 온 모습은 자리를 잡지 않은 때와 같다. 실패하면 자리를 두고 그림 설명을 보인다.
 */
export function reservePlaces(root: HTMLElement): () => void {
  const off = new AbortController();
  for (const img of root.querySelectorAll('img')) {
    if (img.complete) continue;
    const src = img.getAttribute('src') ?? '';
    const known = sizes.get(src);
    if (!hasBoth(img)) {
      if (known) {
        img.style.aspectRatio = `${known.w} / ${known.h}`;
        if (!img.hasAttribute('width')) img.style.width = `${known.w}px`;
      } else if (isBadge(src)) img.dataset.wait = /for-the-badge/.test(src) ? 'badge-lg' : 'badge';
      else img.dataset.wait = img.hasAttribute('width') ? 'ratio' : 'line';
    }
    img.dataset.blank = '';
    const came = () => {
      for (const name of ['wait', 'blank', 'failed']) delete img.dataset[name];
      img.style.removeProperty('aspect-ratio');
      img.style.removeProperty('width');
      const size = sizeOf(img);
      if (size) remember(src, size);
    };
    const failed = () => {
      delete img.dataset.blank;
      img.dataset.failed = '';
    };
    img.addEventListener('load', came, { signal: off.signal });
    img.addEventListener('error', failed, { signal: off.signal });
  }
  return () => off.abort();
}

/** 테스트 전용 */
export const resetImageSizesForTest = (): void => sizes.clear();
