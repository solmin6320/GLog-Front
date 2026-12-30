import { render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { fakeAnimate, type FakeAnimation } from '@/test/animate';
import { useSlideMark } from './useSlideMark';

/** 칸마다 [왼쪽, 폭]. 표시는 칸 안쪽 10에서 시작해 10 전에 끝난다(헤더 메뉴 막대와 같다) */
let layout: Record<string, [left: number, width: number]>;
const INSET = 10;

function Row({ on, hidden = [] }: { on: string | null; hidden?: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useSlideMark(ref, '[aria-current="page"]', '::after');
  return (
    <div ref={ref}>
      {['가', '나', '다']
        .filter((t) => !hidden.includes(t))
        .map((t) => (
          <a key={t} href="#" aria-current={t === on ? 'page' : undefined}>
            {t}
          </a>
        ))}
    </div>
  );
}

let anims: FakeAnimation[];
let restore: () => void;

beforeEach(() => {
  layout = { 가: [0, 60], 나: [62, 100], 다: [164, 40] };
  ({ calls: anims, restore } = fakeAnimate(INSET));
  // 상자는 화면 왼쪽에서 300, 칸은 상자 안의 자리
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [left, width] = layout[this.textContent ?? ''] ?? [0, 0];
    return new DOMRect(300 + left, 0, width, 40);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return layout[this.textContent]?.[1] ?? 0;
  });
});
afterEach(() => {
  restore();
  vi.restoreAllMocks();
});

it('앞 칸의 양 끝에서 출발해 새 칸 자리로 200ms 동안 간다', () => {
  const { rerender } = render(<Row on="가" />);
  expect(anims).toHaveLength(0); // 처음 열 때는 바로 보인다
  rerender(<Row on="나" />);
  expect(anims).toHaveLength(1);
  expect(anims[0]!.el).toBe(screen.getByText('나'));
  // 가의 막대 10~50을 나(62~162)에서 잰 값: 왼쪽 10 − 62, 오른쪽 162 − 50
  expect(anims[0]!.frames).toEqual([
    { left: '-52px', right: '112px' },
    { left: '10px', right: '10px' },
  ]);
  expect(anims[0]!.options).toEqual({ duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', pseudoElement: '::after' });
});

it('같은 칸이면 자리가 바뀌거나 다시 그려도 움직이지 않는다 — 배지 · 글꼴 · 창 크기', () => {
  const { rerender } = render(<Row on="나" />);
  layout = { 가: [0, 90], 나: [92, 130], 다: [224, 40] };
  rerender(<Row on="나" />);
  expect(anims).toHaveLength(0);
});

it('고른 칸이 없는 화면에 갔다 오면 바로 보인다. 가던 움직임도 남지 않는다', () => {
  const { rerender } = render(<Row on="가" />);
  rerender(<Row on="나" />);
  rerender(<Row on={null} />);
  expect(anims[0]!.cancel).toHaveBeenCalled();
  rerender(<Row on="나" />);
  expect(anims).toHaveLength(1);
});

it('옮기는 도중에 다른 칸을 고르면 지금 보이는 자리에서 이어서 간다', () => {
  const { rerender } = render(<Row on="가" />);
  rerender(<Row on="나" />);
  anims[0]!.progress = 0.5; // 막대 10~50 → 72~152의 가운데 = 41~101
  rerender(<Row on="다" />);
  expect(anims[0]!.cancel).toHaveBeenCalled();
  expect(anims[1]!.frames[0]).toEqual({ left: `${41 - 164}px`, right: `${204 - 101}px` });
});

it('다 옮긴 뒤에는 앞 칸 자리에서 출발한다', () => {
  const { rerender } = render(<Row on="가" />);
  rerender(<Row on="나" />);
  anims[0]!.progress = null;
  rerender(<Row on="다" />);
  expect(anims[1]!.frames[0]).toEqual({ left: `${72 - 164}px`, right: `${204 - 152}px` });
});

it('숨어 있거나 앞 칸이 사라졌으면 움직이지 않는다', () => {
  const { rerender } = render(<Row on="가" />);
  rerender(<Row on="나" hidden={['가']} />);
  expect(anims).toHaveLength(0);
  layout = {};
  rerender(<Row on="다" />);
  expect(anims).toHaveLength(0);
});

it('움직임 줄이기면 바로 옮긴다', () => {
  vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: q === '(prefers-reduced-motion: reduce)' }) as MediaQueryList);
  const { rerender } = render(<Row on="가" />);
  rerender(<Row on="나" />);
  expect(anims).toHaveLength(0);
});
