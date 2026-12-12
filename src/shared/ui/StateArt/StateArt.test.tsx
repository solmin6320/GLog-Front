import { render } from '@testing-library/react';
import { StateArt, type StateArtName } from './StateArt';

const NAMES: StateArtName[] = ['emptyPot', 'missing', 'fence', 'fenceLock', 'wilted', 'cut', 'seed'];

describe('StateArt (design-a visual 13절, B 선 그림)', () => {
  it.each(NAMES)('%s — 장식 svg 하나, 바닥선 y 108, 글자 없음', (name) => {
    const { container } = render(<StateArt name={name} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('data-art', name);
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
    expect(svg).toHaveAttribute('viewBox', '0 0 160 120');
    expect(svg?.querySelector('text, title, desc')).toBeNull();
    // 모든 그림의 바닥이 같은 높이 (13절 5항)
    expect(svg?.querySelector('path')).toHaveAttribute('d', 'M14 108 H146');
  });

  it('색은 클래스로만 칠한다 — fill · stroke 표시 속성 · 인라인 색 없음 (13절 7항)', () => {
    for (const name of NAMES) {
      const { container, unmount } = render(<StateArt name={name} />);
      for (const el of container.querySelectorAll('svg *')) {
        expect(el).not.toHaveAttribute('fill');
        expect(el).not.toHaveAttribute('stroke');
        expect(el).not.toHaveAttribute('style');
        expect(el.getAttribute('class')).toBeTruthy();
      }
      unmount();
    }
  });

  it('잠긴 울타리는 울타리에 자물쇠를 더한 것이다', () => {
    const plain = render(<StateArt name="fence" />).container.querySelectorAll('svg > *').length;
    const locked = render(<StateArt name="fenceLock" />).container.querySelectorAll('svg > *').length;
    expect(locked - plain).toBe(3);
  });

  it('className을 더한다', () => {
    const { container } = render(<StateArt name="seed" className="extra" />);
    expect(container.querySelector('svg')?.getAttribute('class')).toContain('extra');
  });
});
