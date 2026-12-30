import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { fakeAnimate } from '@/test/animate';
import { Segmented } from './Segmented';

function Harness() {
  const [v, setV] = useState<'ts' | 'dev'>('ts');
  return (
    <Segmented
      ariaLabel="글 종류"
      value={v}
      onChange={setV}
      items={[
        { value: 'ts', label: '트러블슈팅', count: 3 },
        { value: 'dev', label: '개발일지', count: 1 },
      ]}
    />
  );
}

describe('Segmented', () => {
  it('누르기와 화살표 키 모두 새 칸의 흰 칩이 미끄러져 온다 (시각규격 38절 2항)', async () => {
    const { calls, restore } = fakeAnimate();
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(80);
    render(<Harness />);
    const [ts, dev] = screen.getAllByRole('tab');
    await userEvent.click(dev!);
    await userEvent.keyboard('{ArrowLeft}');
    expect(calls.map((c) => [c.el, c.options.pseudoElement])).toEqual([
      [dev, '::before'],
      [ts, '::before'],
    ]);
    restore();
  });

  it('클릭 · 화살표로 바꾼다', async () => {
    render(<Harness />);
    expect(screen.getByRole('tablist', { name: '글 종류' })).toBeInTheDocument();
    const [ts, dev] = screen.getAllByRole('tab');
    expect(ts).toHaveAttribute('aria-selected', 'true');
    expect(ts).toHaveTextContent('트러블슈팅3');
    await userEvent.click(dev!);
    expect(dev).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowRight}');
    expect(ts).toHaveAttribute('aria-selected', 'true');
    expect(ts).toHaveFocus();
    expect(dev).toHaveAttribute('tabindex', '-1');
  });
});
