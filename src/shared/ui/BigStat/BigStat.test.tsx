// 숫자 굴러가기 (시각규격 38절 3항 · 검수 MV-11 ~ MV-14 · MV-20)
import { StrictMode } from 'react';
import { render, screen } from '@testing-library/react';
import { rolling, stubAnimations } from '@/test/roll';
import { BigStat } from './BigStat';
import { createNumberMemory } from './rollNumber';

const stat = (value: number | string) => <BigStat label="인증일" value={value} unit="/ 3일" />;
const num = () => document.querySelector<HTMLElement>('.num')!;

describe('BigStat 숫자 굴러가기', () => {
  it('늘면 사이의 수를 지나 위로 굴러가고, 끝나면 굴러가는 줄이 DOM에서 빠진다', () => {
    const played = stubAnimations();
    const { rerender } = render(stat(2));
    expect(played).toHaveLength(0); // 처음 받을 때는 앞 값이 없다
    rerender(stat(5));
    expect(rolling(num())).toBe('2 3 4 5');
    expect(played[0]!.keyframes).toEqual([{ transform: 'translateY(0em)' }, { transform: 'translateY(-3em)' }]);
    expect(played[0]!.timing).toEqual({ duration: 540, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    played[0]!.finish();
    expect(rolling(num())).toBeNull();
    expect(num()).not.toHaveAttribute('data-rolling');
    expect(num()).toHaveTextContent(/^5$/);
  });

  it('줄면 아래로 굴러간다 (경고 차감)', () => {
    const played = stubAnimations();
    const { rerender } = render(stat(3));
    rerender(stat(1));
    expect(rolling(num())).toBe('1 2 3');
    expect(played[0]!.keyframes).toEqual([{ transform: 'translateY(-2em)' }, { transform: 'translateY(0em)' }]);
  });

  it('9를 넘게 차이 나면 마지막 아홉 칸만 지난다', () => {
    stubAnimations();
    const { rerender } = render(stat(0));
    rerender(stat(20));
    expect(rolling(num())).toBe('11 12 13 14 15 16 17 18 19 20');
  });

  it('굴러가는 도중에 값이 또 바뀌면 보이던 자리에서 이어서 간다', () => {
    const played = stubAnimations();
    const { rerender } = render(stat(2));
    rerender(stat(4));
    played[0]!.progress = 0.25; // 2.5가 보이는 때
    rerender(stat(1));
    expect(played[0]!.cancelled).toBe(true);
    expect(document.querySelectorAll('.reel')).toHaveLength(1);
    expect(rolling(num())).toBe('1 2 3');
    expect(played[1]!.keyframes).toEqual([{ transform: 'translateY(-1.5em)' }, { transform: 'translateY(0em)' }]);
  });

  it("'—'가 끼면 바로 바뀌고, 그 앞의 값은 잊는다", () => {
    const played = stubAnimations();
    const { rerender } = render(stat(4));
    rerender(stat('—'));
    expect(num()).toHaveTextContent(/^—$/);
    rerender(stat(2));
    expect(num()).toHaveTextContent(/^2$/);
    expect(played).toHaveLength(0);
  });

  it('값이 같으면 구르지 않는다', () => {
    const played = stubAnimations();
    const { rerender } = render(stat(4));
    rerender(stat(4));
    expect(played).toHaveLength(0);
  });

  it('MV-20 움직임 줄이기에서는 바로 바뀐다', () => {
    const played = stubAnimations();
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    const { rerender } = render(stat(2));
    rerender(stat(5));
    expect(num()).toHaveTextContent(/^5$/);
    expect(played).toHaveLength(0);
  });

  it('화면이 보이지 않는 동안 바뀐 값은 구르지 않는다', () => {
    const played = stubAnimations();
    const { rerender } = render(stat(2));
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    rerender(stat(5));
    hidden.mockReturnValue(false);
    rerender(stat(5));
    expect(num()).toHaveTextContent(/^5$/);
    expect(played).toHaveLength(0);
  });

  it('MV-14 굴러가는 동안에도 읽히는 숫자는 끝 값 하나다 — 굴러가는 줄은 읽기에서 빠진다', () => {
    stubAnimations();
    const { rerender } = render(stat(2));
    rerender(stat(5));
    expect(document.querySelector('.reel')).toHaveAttribute('aria-hidden', 'true');
    const read = num().cloneNode(true) as HTMLElement;
    read.querySelectorAll('[aria-hidden="true"]').forEach((e) => e.remove());
    expect(read).toHaveTextContent(/^5$/);
    expect(screen.getByText('5', { selector: '.val' })).toBeInTheDocument();
    expect(document.querySelector('[aria-live]')).toBeNull();
  });

  it('memory를 주면 부품이 사라졌다가 다시 나와도 앞 값에서 굴러간다. 굴러가던 중이면 그 자리에서', () => {
    const played = stubAnimations();
    const memory = createNumberMemory();
    const kept = (value: number) => <BigStat label="인증일" value={value} memory={memory} />;
    const { rerender } = render(kept(2));
    rerender(<p>뼈대</p>);
    rerender(kept(4));
    expect(rolling(num())).toBe('2 3 4');
    played[0]!.progress = 0.75; // 3.5가 보이는 때
    rerender(<p>뼈대</p>);
    rerender(kept(1));
    expect(rolling(num())).toBe('1 2 3 4');
    expect(played[1]!.keyframes[0]).toEqual({ transform: 'translateY(-2.5em)' });
  });

  it('StrictMode가 효과를 두 번 돌려도 앞 값을 잃지 않는다', () => {
    stubAnimations();
    const memory = createNumberMemory();
    memory.set({ value: 2 });
    render(<BigStat label="인증일" value={4} memory={memory} />, { wrapper: StrictMode });
    expect(document.querySelectorAll('.reel')).toHaveLength(1);
    expect(rolling(num())).toBe('2 3 4');
  });
});
