import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IconButton } from '../IconButton';
import { Modal } from '../Modal';
import { Menu, MenuItem } from './Menu';

const rename = vi.fn();
const remove = vi.fn();

/** 스크롤되는 목록 안의 ⋯ 와, 목록 바깥 칸에 그린 메뉴 */
function Room({ top, current }: { top?: number; current?: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <div data-testid="box" onKeyDown={(e) => e.key === 'Escape' && outerEsc()}>
      <div data-testid="list">
        <IconButton label="메뉴" icon="more" aria-haspopup="menu" aria-expanded={anchor !== null} onClick={(e) => setAnchor(anchor ? null : e.currentTarget)} />
        <button type="button">다음 버튼</button>
      </div>
      <Menu anchor={anchor} onClose={() => setAnchor(null)} label="채널 메뉴" top={top}>
        <MenuItem onSelect={rename}>이름 바꾸기</MenuItem>
        <MenuItem onSelect={() => setOpen(true)} current={current} count={137} description="안 읽은 메시지 137개">
          창 열기
        </MenuItem>
        <MenuItem onSelect={remove} danger>
          채널 삭제
        </MenuItem>
      </Menu>
      <Modal open={open} onClose={() => setOpen(false)} title="창">
        내용
      </Modal>
    </div>
  );
}
const outerEsc = vi.fn();

const trigger = () => screen.getByRole('button', { name: '메뉴' });
const item = (name: string) => screen.getByRole('menuitem', { name });
const menu = () => screen.queryByRole('menu', { name: '채널 메뉴' });

async function open(ui = <Room />) {
  const user = userEvent.setup();
  render(ui);
  await user.click(trigger());
  return user;
}

describe('Menu', () => {
  afterEach(() => vi.clearAllMocks());

  it('열면 첫 항목에 초점, ↑↓ · Home · End로 옮기고 끝에서 이어진다', async () => {
    const user = await open();
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    expect(item('이름 바꾸기')).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(item('채널 삭제')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(item('이름 바꾸기')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(item('창 열기')).toHaveFocus();
    await user.keyboard('{End}');
    expect(item('채널 삭제')).toHaveFocus();
    await user.keyboard('{Home}');
    expect(item('이름 바꾸기')).toHaveFocus();
  });

  it('지금 항목이 있으면 거기서 시작한다. 숫자는 이름이 아니라 설명으로 읽는다', async () => {
    await open(<Room current />);
    expect(item('창 열기')).toHaveFocus();
    expect(item('창 열기')).toHaveAttribute('aria-current', 'true');
    expect(item('창 열기')).toHaveTextContent('99+');
    expect(item('창 열기')).toHaveAccessibleDescription('안 읽은 메시지 137개');
    expect(item('이름 바꾸기')).not.toHaveAttribute('aria-current');
  });

  it('Esc: 닫고 초점을 여는 버튼으로. 바깥의 Esc는 듣지 못한다', async () => {
    const user = await open();
    await user.keyboard('{Escape}');
    expect(menu()).toBeNull();
    expect(trigger()).toHaveFocus();
    expect(outerEsc).not.toHaveBeenCalled();
  });

  it('Tab: 닫고 여는 버튼의 다음 자리로', async () => {
    const user = await open();
    await user.tab();
    expect(menu()).toBeNull();
    expect(screen.getByRole('button', { name: '다음 버튼' })).toHaveFocus();
  });

  it('바깥을 누르면 닫힌다 — 누른 버튼에 초점이 간다. 여는 버튼을 다시 누르면 닫힌 채다', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: '다음 버튼' }));
    expect(menu()).toBeNull();
    expect(screen.getByRole('button', { name: '다음 버튼' })).toHaveFocus();
    await user.click(trigger());
    expect(menu()).not.toBeNull();
    await user.click(trigger());
    expect(menu()).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  it('Enter로 고르면 한 번 부르고 닫는다. 연 창을 닫으면 초점이 여는 버튼이다', async () => {
    const user = await open();
    await user.keyboard('{Enter}');
    expect(rename).toHaveBeenCalledTimes(1);
    expect(menu()).toBeNull();
    expect(trigger()).toHaveFocus();
    await user.click(trigger());
    await user.click(item('창 열기'));
    expect(screen.getByRole('dialog', { name: '창' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(trigger()).toHaveFocus();
  });

  describe('자리', () => {
    let anchorTop = 0;
    let resized: () => void = () => undefined;
    beforeEach(() => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(cb: () => void) {
            resized = cb;
          }
          observe() {
            resized();
          }
          disconnect() {}
        },
      );
      // 칸은 100 ~ 500, 메뉴 높이 120, ⋯ 높이 28
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(120);
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const [top, bottom] = this.getAttribute('aria-label') === '메뉴' ? [anchorTop, anchorTop + 28] : [100, 500];
        return { top, bottom } as DOMRect;
      });
    });
    afterEach(() => vi.unstubAllGlobals());

    it.each([
      ['위', 120, 56],
      ['꼭 맞음 — 아래에 128', 344, 280],
      ['모자람 — 위로 뒤집는다', 345, 117],
    ])('%s', async (_name, at, top) => {
      anchorTop = at;
      await open();
      expect(menu()!.style.top).toBe(`${top}px`);
    });

    it('뒤집어도 화면 위로 나가지 않는다', async () => {
      anchorTop = 110;
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(390);
      await open();
      expect(menu()!.style.top).toBe('-92px'); // 화면 위끝에서 8
    });

    it('여는 버튼이 눌려 1px 내려가 있어도 쉬는 자리를 기준으로 놓인다 (시각규격 38절 1항)', async () => {
      anchorTop = 121; // 쉬는 자리는 120
      const pressed = document.head.appendChild(document.createElement('style'));
      pressed.textContent = 'button { transform: matrix(1, 0, 0, 1, 0, 1); }';
      await open();
      expect(menu()!.style.top).toBe('56px');
      pressed.remove();
    });

    it('top을 주면 그 자리다. 스크롤해도 닫히지 않는다', async () => {
      anchorTop = 480;
      await open(<Room top={56} />);
      expect(menu()!.style.top).toBe('56px');
      fireEvent.scroll(screen.getByTestId('list'));
      expect(menu()).not.toBeNull();
    });

    it('목록을 스크롤하면 닫힌다. 다른 칸의 스크롤은 상관없다', async () => {
      anchorTop = 120;
      await open();
      fireEvent.scroll(menu()!);
      expect(menu()).not.toBeNull();
      fireEvent.scroll(screen.getByTestId('list'));
      expect(menu()).toBeNull();
      expect(trigger()).toHaveFocus();
    });

    it('키보드가 닫히며 칸이 커져 목록이 움직인 것이면 닫지 않고 따라간다', async () => {
      anchorTop = 120;
      await open();
      anchorTop = 200;
      act(() => resized());
      expect(menu()!.style.top).toBe('136px');
      anchorTop = 220;
      fireEvent.scroll(screen.getByTestId('list'));
      expect(menu()!.style.top).toBe('156px');
    });
  });
});
