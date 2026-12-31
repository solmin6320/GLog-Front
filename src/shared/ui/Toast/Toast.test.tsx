import { act, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from './Toast';
import { useToast } from './toastContext';
import { useToastAbove } from './useToastAbove';

function Trigger() {
  const toast = useToast();
  return (
    <>
      <button onClick={() => toast.success('저장했어요.')}>ok</button>
      <button onClick={() => toast.error('저장하지 못했어요.')}>bad</button>
    </>
  );
}

describe('Toast', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('aria-live 영역에 띄우고 3초 뒤 사라진다', () => {
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    fireEvent.click(screen.getByRole('button', { name: 'ok' }));
    fireEvent.click(screen.getByRole('button', { name: 'bad' }));
    expect(region).toHaveTextContent('저장했어요.');
    expect(region).toHaveTextContent('저장하지 못했어요.');
    act(() => vi.advanceTimersByTime(2999));
    expect(region).toHaveTextContent('저장했어요.');
    act(() => vi.advanceTimersByTime(1));
    expect(region).toBeEmptyDOMElement();
  });

  it('같은 문구는 쌓지 않는다', () => {
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'ok' }));
    fireEvent.click(screen.getByRole('button', { name: 'ok' }));
    expect(screen.getAllByText('저장했어요.')).toHaveLength(1);
  });

  // jsdom에는 getAnimations가 없어 위 테스트는 바로 빠진다. 여기서는 닫히는 움직임이 도는 브라우저를 흉내 낸다
  describe('닫히는 움직임', () => {
    let finish: () => void = () => undefined;
    beforeEach(() => {
      const finished = new Promise<void>((resolve) => {
        finish = resolve;
      });
      Object.defineProperty(Element.prototype, 'getAnimations', { configurable: true, value: () => [{ finished }] });
    });
    afterEach(() => {
      delete (Element.prototype as Partial<Element>).getAnimations;
    });
    const show = () => {
      render(
        <ToastProvider>
          <Trigger />
        </ToastProvider>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'ok' }));
      return screen.getByRole('status');
    };
    const card = (text: string) => screen.getByText(text).closest('[data-tone]');

    it('3초 뒤 닫히기 시작하고, 움직임이 끝나면 빠진다', async () => {
      const region = show();
      act(() => vi.advanceTimersByTime(2999));
      expect(card('저장했어요.')).not.toHaveAttribute('data-closing');
      act(() => vi.advanceTimersByTime(1));
      expect(card('저장했어요.')).toHaveAttribute('data-closing');
      act(() => vi.advanceTimersByTime(5000)); // 시간이 아니라 움직임의 끝을 기다린다
      expect(region).toHaveTextContent('저장했어요.');
      await act(async () => finish());
      expect(region).toBeEmptyDOMElement();
    });

    it('닫히는 중에 새 알림이 오면 닫히던 것은 바로 빠지고, 새것은 3초를 다 산다', async () => {
      const region = show();
      act(() => vi.advanceTimersByTime(3000));
      fireEvent.click(screen.getByRole('button', { name: 'bad' }));
      expect(region.children).toHaveLength(1);
      expect(card('저장하지 못했어요.')).not.toHaveAttribute('data-closing');
      await act(async () => finish()); // 먼저 닫히던 것의 끝이 늦게 와도 새것은 그대로
      act(() => vi.advanceTimersByTime(2999));
      expect(region).toHaveTextContent('저장하지 못했어요.');
      expect(card('저장하지 못했어요.')).not.toHaveAttribute('data-closing');
    });
  });

  // 시각규격 29절 4항 — 767 이하에서 화면 키보드가 열려 있으면 보이는 곳의 위에서 12
  describe('화면 키보드', () => {
    const viewport = Object.assign(new EventTarget(), { height: 667, offsetTop: 0, scale: 1 });
    const set = (v: Partial<{ height: number; offsetTop: number; scale: number }>) => {
      Object.assign(viewport, v);
      act(() => void viewport.dispatchEvent(new Event('resize')));
    };
    const showToast = () => {
      render(
        <ToastProvider>
          <Trigger />
        </ToastProvider>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'ok' }));
      return screen.getByRole('status');
    };
    beforeEach(() => {
      Object.assign(viewport, { height: 667, offsetTop: 0, scale: 1 });
      vi.stubGlobal('visualViewport', viewport);
      vi.stubGlobal('innerHeight', 667);
      vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    });
    afterEach(() => vi.unstubAllGlobals());

    it('열리면 위로, 닫히면 원래 자리로', () => {
      const region = showToast();
      expect(region.style.top).toBe('');
      set({ height: 407, offsetTop: 40 });
      expect(region.style.top).toBe('52px');
      expect(region.style.bottom).toBe('auto');
      expect(region).toHaveAttribute('data-top'); // 새것이 위에 쌓이고 위쪽에서 드나든다
      set({ height: 667, offsetTop: 0 });
      expect(region.style.top).toBe('');
      expect(region).not.toHaveAttribute('data-top');
    });

    it('닫히는 동안에도 위쪽 자리를 지킨다', () => {
      const pending = new Promise<void>(() => undefined);
      Object.defineProperty(Element.prototype, 'getAnimations', { configurable: true, value: () => [{ finished: pending }] });
      try {
        const region = showToast();
        set({ height: 407, offsetTop: 40 });
        act(() => vi.advanceTimersByTime(3000));
        expect(region.querySelector('[data-closing]')).not.toBeNull();
        expect(region.style.top).toBe('52px');
      } finally {
        delete (Element.prototype as Partial<Element>).getAnimations;
      }
    });

    it('확대했거나(배율 ≠ 1), 150 이하로 줄었거나(주소창), 768 이상이면 그대로', () => {
      const region = showToast();
      set({ height: 407, scale: 1.5 });
      expect(region.style.top).toBe('');
      set({ height: 517, scale: 1 });
      expect(region.style.top).toBe('');
      vi.mocked(window.matchMedia).mockReturnValue({ matches: false } as MediaQueryList);
      set({ height: 300 });
      expect(region.style.top).toBe('');
    });
  });

  // 시각규격 37절 9항 — 채팅 입력칸 묶음의 윗선에서 12 위
  describe('useToastAbove', () => {
    const bottom = () => document.documentElement.style.getPropertyValue('--toast-bottom');
    let top = 731;
    let resized: () => void = () => undefined;
    beforeEach(() => {
      top = 731;
      vi.stubGlobal('innerHeight', 800);
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(cb: () => void) {
            resized = cb;
          }
          observe() {}
          disconnect() {}
        },
      );
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ top }) as DOMRect);
    });
    afterEach(() => vi.unstubAllGlobals());

    function Dock({ shown }: { shown: boolean }) {
      const ref = useToastAbove();
      return shown ? <div ref={ref}>입력칸</div> : <p>채널이 없어요.</p>;
    }

    it('묶음이 있는 동안 적고, 커지거나 창이 바뀌면 다시 적고, 사라지면 지운다', () => {
      const { rerender, unmount } = render(<Dock shown={false} />);
      expect(bottom()).toBe('');
      rerender(<Dock shown />);
      expect(bottom()).toBe('81px'); // 한 줄 69 + 12
      top = 621;
      resized();
      expect(bottom()).toBe('191px');
      vi.stubGlobal('innerHeight', 700);
      window.dispatchEvent(new Event('resize'));
      expect(bottom()).toBe('91px');
      rerender(<Dock shown={false} />);
      expect(bottom()).toBe('');
      rerender(<Dock shown />);
      unmount();
      expect(bottom()).toBe('');
    });
  });

  // 시각규격 37절 14-8의 1 — 1280에서는 대화와 답글의 입력칸이 함께 있다
  it('useToastAbove가 둘이면 순위가 큰 쪽만 쓰고, 그것이 사라지면 남은 쪽이 다시 적는다', () => {
    vi.stubGlobal('innerHeight', 800);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return { top: Number(this.getAttribute('data-top')) } as DOMRect;
    });
    const bottom = () => document.documentElement.style.getPropertyValue('--toast-bottom');
    function Dock({ top, rank }: { top: number; rank?: number }) {
      return <div ref={useToastAbove(rank)} data-top={top} />;
    }
    const thread = <Dock key="thread" top={600} rank={1} />;
    const { rerender, unmount } = render(<>{[thread]}</>);
    expect(bottom()).toBe('212px');
    // 답글보다 늦게 생긴 대화 입력칸이 덮어쓰지 않는다
    rerender(<>{[<Dock key="room" top={731} />, thread]}</>);
    expect(bottom()).toBe('212px');
    window.dispatchEvent(new Event('resize'));
    expect(bottom()).toBe('212px');
    rerender(<>{[<Dock key="room" top={731} />]}</>);
    expect(bottom()).toBe('81px');
    unmount();
    expect(bottom()).toBe('');
    vi.unstubAllGlobals();
  });

  // jsdom은 레이아웃을 계산하지 않아 아이콘 폭을 잴 수 없다. 그래서 아이콘이 줄어들지 않는 규칙이 있는지만 본다(시각규격 14절 5항).
  // vitest는 CSS를 처리하지 않아 '?raw'로 가져와도 CSS 모듈 대용 객체가 온다. 그래서 파일을 직접 읽는다.
  // 앱 tsconfig에는 node 타입이 없어(앱 코드에 node 전역이 새지 않게) 모듈 이름을 변수로 넘겨 불러온다.
  it('글이 감겨도 아이콘이 줄어들지 않는 규칙이 있다', async () => {
    const fsModule = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as {
      readFileSync: (path: string, encoding: 'utf8') => string;
    };
    const toastCss = readFileSync('src/shared/ui/Toast/Toast.module.css', 'utf8'); // 저장소 뿌리 기준
    const rule = /\.toast svg\s*\{([^}]*)\}/.exec(toastCss)?.[1] ?? '';
    expect(rule).toMatch(/flex-shrink:\s*0\s*;/);
  });
});
