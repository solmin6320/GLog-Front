import { StrictMode } from 'react';
import { screen, waitFor } from '@testing-library/react';
import { useSession } from '@/session';
import { renderWithProviders } from '@/test/render';
import { AppLayout } from './AppLayout';

/** 세션(viewer)이 오면 실제 앱처럼 StrictMode 안에 AppLayout을 그린다 (main.tsx와 같은 개발 모드 조건) */
function Shell() {
  const { viewer } = useSession();
  if (!viewer) return null;
  return (
    <StrictMode>
      <AppLayout />
    </StrictMode>
  );
}

/**
 * jsdom은 inert 안 요소에도 focus()가 된다. 브라우저처럼 inert 안 요소의 focus()는 무시하게 한다 —
 * 그래야 StrictMode effect 재실행 때 ☰(헤더 inert)로 포커스가 못 가는 실제 상황이 재현된다 (QA 12-09 M9-1).
 */
function emulateInertFocus() {
  const original = HTMLElement.prototype.focus;
  vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement, options?: FocusOptions) {
    if (this.closest('[inert]')) return;
    original.call(this, options);
  });
}

describe('Drawer 포커스 (QA 12-09 M9-1)', () => {
  it.each([
    ['Esc', 'esc'],
    ['[메뉴 닫기]', 'button'],
  ] as const)('%s로 닫으면 포커스가 ☰(전체 메뉴 열기)로 돌아온다 — StrictMode에서도', async (_, how) => {
    emulateInertFocus();
    const { user } = renderWithProviders(<Shell />);
    const trigger = await screen.findByRole('button', { name: '전체 메뉴 열기' });
    trigger.focus();
    await user.keyboard('{Enter}');
    const close = await screen.findByRole('button', { name: '메뉴 닫기' });
    expect(close).toHaveFocus();

    if (how === 'esc') await user.keyboard('{Escape}');
    else await user.keyboard('{Enter}');

    await waitFor(() => expect(screen.queryByRole('dialog', { name: '전체 메뉴' })).toBeNull());
    expect(trigger).toHaveFocus();
    expect(trigger.closest('header')).not.toHaveAttribute('inert');
  });
});
