import { TABS, tabScreenIndex } from './bottomTabs';
import { isHorizontal, neighborTab, resist, shouldGo } from './tabSwipe';

/** 흐름문구 36-2 ~ 36-4 · 시각규격 24절 2 · 3항 — 판정만 (화면은 useTabSwipe.test.tsx) */
describe('하단 탭 밀기 판정', () => {
  it.each([
    ['/', 0],
    ['/weekly', 1],
    ['/weekly/', 1],
    ['/teams', 2],
    ['/posts', 3],
    ['/notices', 4],
    ['/warnings', -1],
    ['/teams/1', -1],
    ['/teams/new', -1],
    ['/posts/new', -1],
    ['/posts/abc', -1],
    ['/notices/1', -1],
    ['/profile/me', -1],
    ['/admin', -1],
  ])('36-2 %s → 탭 화면 차례 %i', (path, index) => {
    expect(tabScreenIndex(path)).toBe(index);
  });

  it('36-3 왼쪽으로 밀면 다음, 오른쪽으로 밀면 이전. 끝에서 돌지 않는다', () => {
    expect(neighborTab(1, -100, TABS.length)).toBe(2);
    expect(neighborTab(1, 100, TABS.length)).toBe(0);
    expect(neighborTab(0, 100, TABS.length)).toBeNull();
    expect(neighborTab(4, -100, TABS.length)).toBeNull();
  });

  it('36-4 가로는 30° 안', () => {
    expect(isHorizontal(100, 57)).toBe(true);
    expect(isHorizontal(-100, -57)).toBe(true);
    expect(isHorizontal(100, 59)).toBe(false);
    expect(isHorizontal(0, 20)).toBe(false);
  });

  it('36-4 옮기는 거리는 폭의 25% (375 = 94 · 320 = 80)', () => {
    const slow = (dx: number) => [{ t: 0, x: 0 }, { t: 1000, x: dx }];
    expect(shouldGo(-93, 375, slow(-93))).toBe(false);
    expect(shouldGo(-94, 375, slow(-94))).toBe(true);
    expect(shouldGo(79, 320, slow(79))).toBe(false);
    expect(shouldGo(80, 320, slow(80))).toBe(true);
  });

  it('36-4 빠른 튕김: 직전 100ms 속도 0.5px/ms · 40px 이상, 민 쪽과 같은 방향', () => {
    expect(shouldGo(-50, 375, [{ t: 0, x: 200 }, { t: 100, x: 150 }])).toBe(true);
    expect(shouldGo(-49, 375, [{ t: 0, x: 200 }, { t: 100, x: 151 }])).toBe(false);
    expect(shouldGo(-39, 375, [{ t: 0, x: 200 }, { t: 40, x: 161 }])).toBe(false);
    // 되돌리는 중에 뗌
    expect(shouldGo(-45, 375, [{ t: 0, x: 90 }, { t: 50, x: 155 }])).toBe(false);
    // 빨리 민 뒤 멈췄다가 뗌
    expect(shouldGo(-60, 375, [{ t: 0, x: 200 }, { t: 60, x: 140 }, { t: 400, x: 140 }])).toBe(false);
  });

  it('24절 2항 끝 탭 저항: 0.25배, 최대 32', () => {
    expect(resist(80)).toBe(20);
    expect(resist(200)).toBe(32);
    expect(resist(-200)).toBe(-32);
  });
});
