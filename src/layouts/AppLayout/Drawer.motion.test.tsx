import { act, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { useSession } from '@/session';
import { Modal } from '@/shared/ui';
import { renderWithProviders } from '@/test/render';
import { AppLayout } from './AppLayout';

/** 전체 메뉴가 미끄러져 여닫히는 동안 (시각규격 38절 4항). 실제 자리와 길이는 브라우저에서 본다 */
function Shell() {
  const { viewer } = useSession();
  const [modal, setModal] = useState(false);
  if (!viewer) return null;
  return (
    <>
      <AppLayout />
      <button onClick={() => setModal((v) => !v)}>창 여닫기</button>
      <Modal open={modal} onClose={() => setModal(false)} title="시험 창">
        <button>확인</button>
      </Modal>
    </>
  );
}

/** jsdom에 없는 getAnimations — 닫는 움직임이 finish()를 부를 때까지 이어진다 */
let finish: () => Promise<void>;
beforeEach(() => {
  let ends: (() => void)[] = [];
  Element.prototype.getAnimations = () => [{ finished: new Promise<void>((resolve) => ends.push(resolve)) } as unknown as Animation];
  finish = () =>
    act(async () => {
      ends.forEach((end) => end());
      ends = [];
      await Promise.resolve();
    });
});
afterEach(() => {
  delete (Element.prototype as Partial<Element>).getAnimations;
});

const menu = () => document.getElementById('app-drawer');
const scrim = () => menu()!.previousElementSibling!;

async function openMenu() {
  const view = renderWithProviders(<Shell />);
  const trigger = await screen.findByRole('button', { name: '전체 메뉴 열기' });
  await view.user.click(trigger);
  expect(menu()).not.toHaveAttribute('inert');
  return { ...view, trigger };
}

it('닫기 시작하면 초점 · 뒤 화면 · aria-expanded가 바로 돌아오고, 판은 움직임이 끝나야 빠진다', async () => {
  const { user, trigger } = await openMenu();
  expect(screen.getByRole('button', { name: '메뉴 닫기' })).toHaveFocus();
  await user.keyboard('{Escape}');

  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(trigger.closest('header')).not.toHaveAttribute('inert');
  expect(document.querySelector('main')).not.toHaveAttribute('inert');
  expect(menu()).toHaveAttribute('inert');
  expect(document.body).toHaveClass('scroll-locked');

  await finish();
  expect(menu()).toBeNull();
  expect(document.body).not.toHaveClass('scroll-locked');
});

it('닫히는 도중에 다시 열면 그 판이 다시 나오고, 앞서 닫던 움직임이 끝나도 사라지지 않는다', async () => {
  const { user, trigger } = await openMenu();
  const panel = menu();
  await user.keyboard('{Escape}');
  await user.click(trigger);
  await finish();
  expect(menu()).toBe(panel);
  expect(panel).not.toHaveAttribute('inert');
  expect(screen.getByRole('button', { name: '메뉴 닫기' })).toHaveFocus();
  expect(document.body).toHaveClass('scroll-locked');

  await user.click(scrim());
  await finish();
  expect(menu()).toBeNull();
  expect(trigger).toHaveFocus();
});

it('☰를 두 번 이어 누른 둘째 누르기는 바탕과 판이 삼킨다', async () => {
  await openMenu();
  const logo = menu()!.querySelector('a')!;
  fireEvent.click(scrim(), { detail: 2 });
  // 기본 동작까지 막아야 로고 링크로 가지 않는다
  expect(fireEvent.click(logo, { detail: 2 })).toBe(false);
  expect(menu()).not.toHaveAttribute('inert');
  expect(fireEvent.mouseDown(scrim(), { detail: 2 })).toBe(false); // 초점이 [메뉴 닫기]에 남는다

  fireEvent.click(scrim(), { detail: 1 });
  expect(menu()).toHaveAttribute('inert');
});

it('닫히는 동안 창을 열어도 뒤 화면 스크롤이 잠겨 있다', async () => {
  const { user } = await openMenu();
  const toggle = screen.getByText('창 여닫기');
  await user.keyboard('{Escape}');
  fireEvent.click(toggle);
  await finish();
  expect(menu()).toBeNull();
  expect(document.body).toHaveClass('scroll-locked', 'modal-open');
  fireEvent.click(toggle);
  expect(document.body).not.toHaveClass('scroll-locked');
  expect(document.body).not.toHaveClass('modal-open');
});

it('움직임 줄이기(움직임이 없음)면 바로 빠진다', async () => {
  const { user, trigger } = await openMenu();
  Element.prototype.getAnimations = () => [];
  await user.keyboard('{Escape}');
  expect(menu()).toBeNull();
  expect(trigger).toHaveFocus();
  expect(document.body).not.toHaveClass('scroll-locked');
});
