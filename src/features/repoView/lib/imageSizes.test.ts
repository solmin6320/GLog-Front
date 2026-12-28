import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { imagesToRead, readSizes, reservePlaces, resetImageSizesForTest, SIZE_MAX_IMAGES, SIZE_WAIT_MS, useImageSizes } from './imageSizes';
import type { LinkContext } from './links';
import { runRender } from './render';
import { type SafeHtmlString, safeMarkdown } from './safeHtml';

const RAW = `https://raw.githubusercontent.com/jiwoo/moim/${'c'.repeat(40)}`;
const ctx: LinkContext = { place: { userId: '9', org: null }, repo: 'moim', nameWithOwner: 'jiwoo/moim', sha: 'c'.repeat(40), defaultBranch: 'main', dir: [] };
/** 실제 정리를 거친 글 */
const draw = (text: string) => safeMarkdown(runRender({ kind: 'markdown', text, mark: 'm' }), 'm', ctx);

/** 크기를 읽으려고 만든 그림. jsdom은 그림을 받지 않으므로 온 것 · 실패한 것을 우리가 알린다 */
let made: HTMLImageElement[] = [];
const sizeIs = (img: HTMLImageElement, w: number, h: number) => {
  Object.defineProperty(img, 'naturalWidth', { configurable: true, value: w });
  Object.defineProperty(img, 'naturalHeight', { configurable: true, value: h });
};
const srcs = () => made.map((img) => img.getAttribute('src'));

beforeEach(() => {
  vi.useFakeTimers();
  resetImageSizesForTest();
  made = [];
  vi.stubGlobal('Image', function FakeImage() {
    const img = document.createElement('img');
    made.push(img);
    return img;
  });
});
afterEach(() => vi.unstubAllGlobals());

const page = (html: SafeHtmlString) => {
  const box = document.createElement('div');
  box.innerHTML = html;
  const off = reservePlaces(box);
  return { box, off, img: box.querySelector('img')! };
};

describe('무엇을 읽나', () => {
  it('배지와 폭 · 높이가 다 적힌 그림은 읽지 않는다. 같은 그림은 한 번', () => {
    const html = draw(
      [
        '![a](a.png) ![a](a.png)',
        '![배지](https://img.shields.io/badge/a-b-green) ![배지](https://raw.githubusercontent.com/a/b/main/badge.svg)',
        '<img src="both.png" width="600" height="300">',
        '<img src="width.png" width="400"> <img src="percent.png" width="50%" height="20%">',
      ].join('\n\n'),
    );
    expect(imagesToRead(html)).toEqual([`${RAW}/a.png`, `${RAW}/width.png`, `${RAW}/percent.png`]);
  });

  it('앞의 여덟 장까지만. 다시 열어도 다음 여덟 장을 받지 않는다', () => {
    const html = draw(Array.from({ length: 12 }, (_, i) => `![${i}](${i}.png)`).join('\n\n'));
    const first = imagesToRead(html);
    expect(first).toEqual(Array.from({ length: SIZE_MAX_IMAGES }, (_, i) => `${RAW}/${i}.png`));
    readSizes(first, vi.fn());
    vi.advanceTimersByTime(SIZE_WAIT_MS);
    expect(imagesToRead(html)).toEqual([]);
  });

  it('허용하지 않은 곳의 주소는 읽지 않는다 — 정리를 지나지 않은 글자가 들어와도', () => {
    expect(imagesToRead(draw('![x](https://evil.example/a.png) ![x](//evil.example/b.png) <img src="data:image/png;base64,AA"> ![x](javascript:alert(1))'))).toEqual([]);
    const raw = '<img src="https://evil.example/a.png"><img src="https://raw.githubusercontent.com.evil.example/a.png"><img src="/a.png"><img src="blob:x"><img>' as SafeHtmlString;
    expect(imagesToRead(raw)).toEqual([]);
    expect(made).toHaveLength(0);
  });
});

describe('크기 읽기', () => {
  const [A, B] = [`${RAW}/a.png`, `${RAW}/b.png`];

  it('화면의 그림과 같은 꼴로 묻는다', () => {
    readSizes([A], vi.fn());
    expect(srcs()).toEqual([A]);
    expect(made[0]).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(made[0]).not.toHaveAttribute('crossorigin');
  });

  it('시간 안: 다 받기 전이라도 크기를 알면 끝낸다', () => {
    const done = vi.fn();
    readSizes([A, B], done);
    sizeIs(made[0]!, 1280, 720);
    vi.advanceTimersByTime(60);
    expect(done).not.toHaveBeenCalled();
    sizeIs(made[1]!, 100, 50);
    vi.advanceTimersByTime(60);
    expect(done).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(SIZE_WAIT_MS);
    expect(done).toHaveBeenCalledTimes(1);
    const { img } = page(draw('![a](a.png)'));
    expect(img.style.aspectRatio).toBe('1280 / 720');
    expect(img.style.width).toBe('1280px');
    expect(img.dataset.wait).toBeUndefined();
  });

  it('시간 초과: 0.5초에 끝내고, 받던 것은 끊지 않는다(화면의 그림이 이어서 쓴다)', () => {
    const done = vi.fn();
    readSizes([A, B], done);
    sizeIs(made[0]!, 10, 10);
    vi.advanceTimersByTime(SIZE_WAIT_MS - 1);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
    expect(srcs()).toEqual([A, B]);
    expect(page(draw('![b](b.png)')).img.dataset.wait).toBe('line');
  });

  it('실패: 모두 실패하면 기다리지 않는다', () => {
    const done = vi.fn();
    readSizes([A], done);
    made[0]!.dispatchEvent(new Event('error'));
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('그만두면 받던 것을 끊고, 끝났다고 알리지 않는다. 다음에 다시 읽는다', () => {
    const done = vi.fn();
    const stop = readSizes([A], done);
    stop();
    expect(made[0]).not.toHaveAttribute('src');
    sizeIs(made[0]!, 10, 10);
    made[0]!.dispatchEvent(new Event('load'));
    vi.advanceTimersByTime(SIZE_WAIT_MS * 2);
    expect(done).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(imagesToRead(draw('![a](a.png)'))).toEqual([A]);
  });
});

describe('useImageSizes', () => {
  it('그림이 없으면 기다리지 않는다', () => {
    const { result } = renderHook(() => useImageSizes(draw('글')));
    expect(result.current).toBe(true);
  });

  it('다른 글로 바뀌면 앞의 읽기를 그만두고 새 글의 그림을 읽는다. 떠나면 모두 그만둔다', () => {
    const [one, two] = [draw('![a](a.png)'), draw('![b](b.png)')];
    const { result, rerender, unmount } = renderHook(({ html }) => useImageSizes(html), { initialProps: { html: one } });
    expect(result.current).toBe(false);
    rerender({ html: two });
    expect(srcs()).toEqual([null, `${RAW}/b.png`]);
    act(() => vi.advanceTimersByTime(SIZE_WAIT_MS));
    expect(result.current).toBe(true);
    unmount();
    expect(srcs()).toEqual([null, null]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('한 번 읽은 글은 다시 열 때 바로 보인다 — 시간을 넘긴 그림도 또 기다리지 않는다', () => {
    const html = draw('![a](a.png)');
    const first = renderHook(() => useImageSizes(html));
    act(() => vi.advanceTimersByTime(SIZE_WAIT_MS));
    first.unmount();
    expect(renderHook(() => useImageSizes(html)).result.current).toBe(true);
    expect(made).toHaveLength(1);
  });
});

describe('자리', () => {
  it.each([
    ['배지', '![b](https://img.shields.io/badge/a-b-green)', 'badge'],
    ['큰 배지', '![b](https://img.shields.io/badge/a-b-green?style=for-the-badge)', 'badge-lg'],
    ['폭만', '<img src="a.png" width="400">', 'ratio'],
    ['높이만', '<img src="a.png" height="40">', 'line'],
    ['크기 없음', '![a](a.png)', 'line'],
    ['둘 다 적힘', '<img src="a.png" width="40" height="40">', undefined],
  ])('모르는 그림: %s', (_name, text, wait) => {
    const { img } = page(draw(text));
    expect(img.dataset.wait).toBe(wait);
    expect(img.dataset.blank).toBe('');
    expect(img).not.toHaveAttribute('style');
  });

  it('크기를 알고 폭이 적혀 있으면 비율만 준다', () => {
    readSizes([`${RAW}/a.png`], vi.fn());
    sizeIs(made[0]!, 1600, 900);
    vi.advanceTimersByTime(60);
    const { img } = page(draw('<img src="a.png" width="400">'));
    expect(img.style.aspectRatio).toBe('1600 / 900');
    expect(img.style.width).toBe('');
  });

  it('그림이 오면 준 것을 모두 지우고 크기를 기억한다', () => {
    const { img } = page(draw('![a](a.png)'));
    sizeIs(img, 300, 200);
    img.dispatchEvent(new Event('load'));
    expect({ ...img.dataset }).toEqual({});
    expect(img.style).toHaveLength(0);
    expect(page(draw('![a](a.png)')).img.style.aspectRatio).toBe('300 / 200');
  });

  it('실패하면 자리는 두고 받는 중 표시만 바꾼다', () => {
    const { img } = page(draw('![그림 설명](a.png)'));
    img.dispatchEvent(new Event('error'));
    expect({ ...img.dataset }).toEqual({ wait: 'line', failed: '' });
    expect(img).toHaveAttribute('alt', '그림 설명');
  });

  it('쓴 사람이 자리 표시나 스타일을 흉내 낼 수 없다', () => {
    const { img } = page(draw('<img src="a.png" data-failed="" data-wait="badge" style="position:fixed;width:9999px" srcset="https://evil.example/a.png 2x">'));
    expect({ ...img.dataset }).toEqual({ wait: 'line', blank: '' });
    expect(img).not.toHaveAttribute('style');
    expect(img).not.toHaveAttribute('srcset');
  });

  it('치운 뒤에는 그림이 와도 건드리지 않는다', () => {
    const { img, off } = page(draw('![a](a.png)'));
    off();
    img.dispatchEvent(new Event('error'));
    expect(img.dataset.failed).toBeUndefined();
  });
});
