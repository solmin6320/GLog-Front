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

// jsdom은 :hover · :active · 미디어 조건의 색을 계산하지 못한다. 그래서 규칙이 있는지만 본다(색은 캡처로 본다, 시각규격 15절).
// vitest는 CSS를 처리하지 않아 파일을 직접 읽는다(Toast.test와 같은 방식).
describe('Drawer 고를 때 색 (시각규격 15절)', () => {
  async function readCss(path: string) {
    const fsModule = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as {
      readFileSync: (path: string, encoding: 'utf8') => string;
    };
    return readFileSync(path, 'utf8'); // 저장소 뿌리 기준
  }
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const body = (css: string, selector: string) =>
    new RegExp(`${esc(selector)}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';

  it('토큰 두 개가 --ink 8% · 12%다', async () => {
    const tokens = await readCss('src/shared/styles/tokens.css');
    expect(tokens).toMatch(/--hover-veil:\s*rgba\(23, 32, 27, 0\.08\);/);
    expect(tokens).toMatch(/--press-veil:\s*rgba\(23, 32, 27, 0\.12\);/);
  });

  it('hover는 (hover: hover) 안에서만, 현재 항목은 빼고 --hover-veil + --ink', async () => {
    const css = await readCss('src/layouts/AppLayout/Drawer.module.css');
    const media = /@media \(hover: hover\)\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';
    const rule = body(media, 'a.top:not([aria-current]):hover,\n  .subLink:not([aria-current]):hover');
    expect(rule).toMatch(/background:\s*var\(--hover-veil\);/);
    expect(rule).toMatch(/color:\s*var\(--ink\);/);
    // 미디어 밖에 :hover 규칙이 남아 있으면 터치에서 색이 남는다
    const outside = css.replace(/@media \(hover: hover\)\s*\{[\s\S]*?\n\}/, '');
    expect(outside).not.toMatch(/:hover/);
  });

  it('누름은 모든 기기 · hover 뒤 같은 무게 · 바로 바뀐다. 현재 항목은 면만 바뀐다', async () => {
    const css = await readCss('src/layouts/AppLayout/Drawer.module.css');
    const pressSel = 'a.top:not([aria-current]):active,\n.subLink:not([aria-current]):active';
    const press = body(css, pressSel);
    expect(press).toMatch(/background:\s*var\(--press-veil\);/);
    expect(press).toMatch(/color:\s*var\(--ink\);/);
    expect(press).toMatch(/transition-duration:\s*0s;/);
    expect(css.indexOf(pressSel)).toBeGreaterThan(css.indexOf('@media (hover: hover)'));

    const current = body(css, 'a.top[aria-current]:active,\n.subLink[aria-current]:active');
    expect(current).toMatch(/background:\s*var\(--press-veil\);/);
    expect(current).not.toMatch(/color:/);
  });

  it('전환 150ms · 기본 탭 강조 끔', async () => {
    const css = await readCss('src/layouts/AppLayout/Drawer.module.css');
    const base = body(css, 'a.top,\n.subLink');
    expect(base).toMatch(/transition:\s*background-color 150ms, color 150ms;/);
    expect(base).toMatch(/-webkit-tap-highlight-color:\s*transparent;/);
  });
});
