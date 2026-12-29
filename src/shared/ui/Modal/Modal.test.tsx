import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { Modal } from './Modal';

function Harness({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>열기</button>
      <Modal
        open={open}
        title="규칙 보기"
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
        footer={<button>확인</button>}
      >
        <input aria-label="이름" />
      </Modal>
    </>
  );
}

describe('Modal', () => {
  it('열리면 dialog · 첫 입력에 포커스 · 스크롤 잠금', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: '열기' }));
    const dialog = screen.getByRole('dialog', { name: '규칙 보기' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('textbox', { name: '이름' })).toHaveFocus();
    expect(document.body).toHaveClass('scroll-locked');
  });

  it('Esc로 닫고 연 버튼으로 포커스를 돌려준다', async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const opener = screen.getByRole('button', { name: '열기' });
    await userEvent.click(opener);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();
    expect(document.body).not.toHaveClass('scroll-locked');
  });

  it('열려 있는 동안만 body에 modal-open을 둔다 — 겹친 창은 마지막 것이 닫힐 때 뺀다', () => {
    const two = (a: boolean, b: boolean) => (
      <>
        <Modal open={a} title="하나" onClose={() => undefined}>
          본문
        </Modal>
        <Modal open={b} title="둘" onClose={() => undefined}>
          본문
        </Modal>
      </>
    );
    const { rerender } = render(two(true, true));
    expect(document.body).toHaveClass('modal-open');
    rerender(two(true, false));
    expect(document.body).toHaveClass('modal-open');
    rerender(two(false, false));
    expect(document.body).not.toHaveClass('modal-open');
  });

  // jsdom은 레이아웃을 계산하지 않는다. 창이 비우는 자리와 토스트가 뜨는 자리가 같은 값을 쓰는지만 본다(파일을 읽는 방법은 Toast.test.tsx와 같다).
  it('창이 아래에 비우는 자리와 창이 열린 때의 토스트 자리는 같은 토큰을 쓴다', async () => {
    const fsModule = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as { readFileSync: (path: string, encoding: 'utf8') => string };
    const modalCss = readFileSync('src/shared/ui/Modal/Modal.module.css', 'utf8');
    const toastCss = readFileSync('src/shared/ui/Toast/Toast.module.css', 'utf8');
    expect(modalCss).toMatch(/--room:\s*calc\(var\(--toast-over-modal\) \+ 42px \+ 8px\)/);
    expect(modalCss).toMatch(/max-height:\s*calc\(100dvh - 16px - var\(--room\)\)/);
    expect(toastCss).toMatch(/:global\(body\.modal-open\) \.region\s*\{\s*bottom:\s*var\(--toast-over-modal\);/);
  });

  describe('본문이 아래로 더 남았다는 선 (버튼 줄 위)', () => {
    /** jsdom은 레이아웃이 없어 스크롤 상자의 크기를 넣어 준다 */
    const size = { scrollHeight: 0, clientHeight: 300 };
    let notify: () => void;
    let observed: Element[];
    beforeEach(() => {
      observed = [];
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(cb: () => void) {
            notify = cb;
          }
          observe(el: Element) {
            observed.push(el);
          }
          disconnect() {}
        },
      );
      vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => size.scrollHeight);
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => size.clientHeight);
    });
    afterEach(() => vi.unstubAllGlobals());

    const show = (footer: boolean) => {
      render(
        <Modal open title="긴 창" onClose={() => undefined} footer={footer ? <button>확인</button> : undefined}>
          본문
        </Modal>,
      );
      const body = screen.getByRole('dialog').querySelector<HTMLElement>('.body')!;
      const scrollTo = (top: number) => {
        body.scrollTop = top;
        fireEvent.scroll(body);
      };
      return { body, scrollTo };
    };
    const line = () => document.querySelector('.footer.more');

    it('더 남아 있으면 보이고 끝까지 내리면 사라진다. 소수로 모자란 스크롤은 끝으로 본다', () => {
      size.scrollHeight = 344;
      const { scrollTo } = show(true);
      expect(line()).not.toBeNull();
      scrollTo(43.4);
      expect(line()).toBeNull();
      scrollTo(20);
      expect(line()).not.toBeNull();
    });

    it('넘치지 않으면 없다. 내용이나 창의 크기가 바뀌면 다시 잰다', () => {
      size.scrollHeight = 300;
      const { body } = show(true);
      expect(line()).toBeNull();
      expect(observed).toEqual([body, body.firstElementChild]);
      size.scrollHeight = 322; // 오류 문장이 생김
      act(() => notify());
      expect(line()).not.toBeNull();
      size.scrollHeight = 300;
      act(() => notify());
      expect(line()).toBeNull();
    });

    it('버튼 줄이 없는 창은 재지 않는다', () => {
      size.scrollHeight = 900;
      show(false);
      expect(observed).toEqual([]);
      expect(document.querySelector('.more')).toBeNull();
    });
  });

  it('Tab은 대화상자 안에서만 돈다', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: '열기' }));
    // 이름(첫 포커스) → 확인 → 닫기(처음으로)
    await userEvent.tab();
    expect(screen.getByRole('button', { name: '확인' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: '닫기' })).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole('button', { name: '확인' })).toHaveFocus();
  });

  it('locked(보내는 중): 닫기 버튼은 꺼지고 Esc · 바깥 누르기로 닫히지 않는다 (시각규격 22-6)', async () => {
    const onClose = vi.fn();
    render(
      <Modal open locked title="보내는 중" onClose={onClose}>
        본문
      </Modal>,
    );
    const dialog = screen.getByRole('dialog', { name: '보내는 중' });
    expect(screen.getByRole('button', { name: '닫기' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(dialog.parentElement!);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('닫기 버튼', async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: '열기' }));
    await userEvent.click(screen.getByRole('button', { name: '닫기' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
