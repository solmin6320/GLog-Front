import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { vi } from 'vitest';
import { useCalmInsert } from './useCalmInsert';

// 누르려던 것이 움직이지 않는 것이 먼저다 — 늦게 온 알림은 손이 쉴 때만 넣는다

function Page({ wanted, drawn }: { wanted: boolean; drawn: boolean }) {
  const area = useRef<HTMLDivElement>(null);
  const shown = useCalmInsert(wanted, drawn, area);
  return (
    <>
      <button>위</button>
      {shown ? <p>알림</p> : null}
      <div ref={area}>
        <button>아래</button>
      </div>
    </>
  );
}
const shown = () => screen.queryByText('알림') !== null;
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it.each([
  ['그려지기 전', false],
  ['그려질 때 함께', true],
])('답이 %s 오면 바로 나온다', (_name, drawn) => {
  render(<Page wanted drawn={drawn} />);
  expect(shown()).toBe(true);
});

describe('이미 그려진 뒤에 답이 오면', () => {
  const late = () => {
    const r = render(<Page wanted={false} drawn={false} />);
    r.rerender(<Page wanted={false} drawn />);
    r.rerender(<Page wanted drawn />);
    return r;
  };

  it('1초 동안 아무 조작이 없어야 나온다', () => {
    late();
    expect(shown()).toBe(false);
    pass(999);
    expect(shown()).toBe(false);
    pass(1);
    expect(shown()).toBe(true);
  });

  it.each(['pointerMove', 'pointerDown', 'touchStart', 'wheel', 'scroll', 'keyDown'] as const)('%s마다 1초를 다시 센다', (type) => {
    late();
    for (let i = 0; i < 3; i += 1) {
      pass(900);
      fireEvent[type](screen.getByText('아래'));
    }
    expect(shown()).toBe(false);
    pass(1000);
    expect(shown()).toBe(true);
  });

  it('커서가 아래에 있으면 벗어날 때까지 기다린다. 위에 있는 것은 상관없다', () => {
    late();
    act(() => screen.getByText('아래').focus());
    pass(5000);
    expect(shown()).toBe(false);
    act(() => screen.getByText('위').focus());
    pass(1000);
    expect(shown()).toBe(true);
  });

  it('마우스가 아래의 버튼 위에 멈춰 있으면 기다린다', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    const hovered = vi.spyOn(Element.prototype, 'querySelector').mockImplementation(() => screen.getByText('아래'));
    late();
    pass(3000);
    expect(shown()).toBe(false);
    hovered.mockReturnValue(null);
    pass(1000);
    expect(shown()).toBe(true);
  });

  it('기다리는 동안 알릴 것이 없어지면 나오지 않는다', () => {
    const r = late();
    r.rerender(<Page wanted={false} drawn />);
    pass(3000);
    expect(shown()).toBe(false);
  });
});

it('한 번 나온 것은 조작해도 그대로이고, 알릴 것이 없어지면 사라진다', () => {
  const r = render(<Page wanted drawn={false} />);
  r.rerender(<Page wanted drawn />);
  fireEvent.pointerMove(screen.getByText('아래'));
  expect(shown()).toBe(true);
  r.rerender(<Page wanted={false} drawn />);
  expect(shown()).toBe(false);
});
