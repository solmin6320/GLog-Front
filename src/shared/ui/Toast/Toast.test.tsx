import { act, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from './Toast';
import { useToast } from './toastContext';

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
