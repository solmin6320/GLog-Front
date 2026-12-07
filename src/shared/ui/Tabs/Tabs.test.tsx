import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, vi } from 'vitest';
import { Tabs } from './Tabs';

// 관리자 탭 가로 스크롤 표시 (QA 2026-12-08 U5, design-a visual 10-2절)
const ITEMS = ['대시보드', '경고 복구 · 벌칙', '회원 · 관리자 권한', '면제 관리', '공지 관리', '게시물 관리'].map((label, i) => ({
  to: `/admin/${i}`,
  label,
}));
// 375 실측과 비슷한 배치: 탭 폭 90 · 간격 4, 보이는 폭 328
const LEFT = (i: number) => i * 94;
function layout() {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(328);
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(LEFT(6));
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(90);
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
    const i = ITEMS.findIndex((t) => t.label === this.textContent);
    return i < 0 ? 0 : LEFT(i);
  });
}
const nav = () => screen.getByRole('navigation', { name: '관리자 메뉴' });
const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Tabs items={ITEMS} ariaLabel="관리자 메뉴" />
    </MemoryRouter>,
  );

afterEach(() => vi.restoreAllMocks());

describe('Tabs 넘침', () => {
  it('지금 탭이 오른쪽 밖이면 보이게 스크롤(오른쪽 끝 + 32, 최댓값으로 자름)하고, 넘친 쪽을 표시한다', () => {
    layout();
    renderAt('/admin/4'); // 공지 관리: 376~466
    expect(nav().scrollLeft).toBe(466 - 328 + 32);
    expect(nav()).toHaveAttribute('data-more', 'both');
  });

  it('마지막 탭이면 끝까지 밀고 왼쪽만 표시', () => {
    layout();
    renderAt('/admin/5');
    expect(nav().scrollLeft).toBe(LEFT(6) - 328);
    expect(nav()).toHaveAttribute('data-more', 'left');
  });

  it('첫 탭이면 0, 오른쪽만 표시', () => {
    layout();
    renderAt('/admin/0');
    expect(nav().scrollLeft).toBe(0);
    expect(nav()).toHaveAttribute('data-more', 'right');
  });

  it('넘치지 않으면 표시가 없다', () => {
    renderAt('/admin/0');
    expect(nav()).not.toHaveAttribute('data-more');
  });
});
