import { act, renderHook } from '@testing-library/react';
import { useVisibleHeight } from './visibleHeight';

// 시각규격 37절 12항 — 채팅이 있는 동안만 보이는 높이를 적는다
describe('useVisibleHeight', () => {
  const viewport = Object.assign(new EventTarget(), { height: 667, scale: 1 });
  const set = (v: Partial<{ height: number; scale: number }>) => {
    Object.assign(viewport, v);
    act(() => void viewport.dispatchEvent(new Event('resize')));
  };
  const root = document.documentElement;
  const vvh = () => root.style.getPropertyValue('--vvh');
  const low = () => root.hasAttribute('data-view-low');
  const tiny = () => root.hasAttribute('data-view-tiny');

  beforeEach(() => {
    Object.assign(viewport, { height: 667, scale: 1 });
    vi.stubGlobal('visualViewport', viewport);
    vi.stubGlobal('innerHeight', 667);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('보이는 높이를 적고, 키보드로 줄면 따라 적고, 떠나면 모두 지운다', () => {
    const { unmount } = renderHook(() => useVisibleHeight());
    expect(vvh()).toBe('667px');
    expect([low(), tiny()]).toEqual([false, false]);
    set({ height: 308 });
    expect(vvh()).toBe('308px');
    expect([low(), tiny()]).toEqual([true, true]);
    unmount();
    expect(vvh()).toBe('');
    expect([low(), tiny()]).toEqual([false, false]);
    set({ height: 500 });
    expect(vvh()).toBe('');
  });

  it.each([
    [480, false, false],
    [479, true, false],
    [360, true, false],
    [359, true, true],
  ])('키보드가 열려 %i → 낮음 %s, 헤더 숨김 %s', (height, isLow, isTiny) => {
    renderHook(() => useVisibleHeight());
    set({ height });
    expect([low(), tiny()]).toEqual([isLow, isTiny]);
  });

  it('키보드 없이 낮은 창(눕힌 휴대폰)은 헤더를 숨기지 않는다', () => {
    vi.stubGlobal('innerHeight', 340);
    viewport.height = 340;
    renderHook(() => useVisibleHeight());
    expect([low(), tiny()]).toEqual([true, false]);
  });

  it('확대한 동안(배율 ≠ 1)은 바꾸지 않는다', () => {
    renderHook(() => useVisibleHeight());
    set({ height: 300, scale: 2 });
    expect(vvh()).toBe('667px');
    expect(low()).toBe(false);
  });

  it('visualViewport가 없으면 아무것도 적지 않는다', () => {
    vi.stubGlobal('visualViewport', undefined);
    renderHook(() => useVisibleHeight());
    expect(vvh()).toBe('');
  });
});
