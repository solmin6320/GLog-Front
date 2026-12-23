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
        if (el.tagName === 'g') continue; // 움직임 묶음은 아래 19절 테스트에서 본다
        expect(el).not.toHaveAttribute('fill');
        expect(el).not.toHaveAttribute('stroke');
        expect(el).not.toHaveAttribute('style');
        expect(el.getAttribute('class')).toBeTruthy();
      }
      unmount();
    }
  });

  it('잠긴 울타리는 울타리에 자물쇠(고리 · 몸 · 구멍)를 더한 것이다', () => {
    const shapes = (name: StateArtName) =>
      [...render(<StateArt name={name} />).container.querySelectorAll('svg :not(g)')].map((el) => el.outerHTML);
    const plain = shapes('fence');
    const locked = shapes('fenceLock');
    expect(locked.slice(0, plain.length)).toEqual(plain);
    expect(locked).toHaveLength(plain.length + 3);
  });

  it('className을 더한다', () => {
    const { container } = render(<StateArt name="seed" className="extra" />);
    expect(container.querySelector('svg')?.getAttribute('class')).toContain('extra');
  });
});

describe('StateArt 움직임 (시각규격 19절 — 그림마다 한 번)', () => {
  // M1: 움직이는 묶음과 그 안의 도형 수 (19절 3항)
  it.each<[StateArtName, [string, number][]]>([
    ['emptyPot', [['peek', 1]]],
    ['missing', [['splash', 1], ['pulled', 4]]],
    ['fence', [['tuft', 1], ['tuft', 1], ['tuft', 1], ['tuft', 1]]],
    ['fenceLock', [['lock', 3]]],
    ['wilted', [['droop', 3], ['fall', 1]]],
    ['cut', [['reach reachL', 1], ['reach reachR', 1], ['snap', 1]]],
    ['seed', [['rock', 1], ['future', 2]]],
  ])('%s — 움직이는 묶음', (name, groups) => {
    const { container } = render(<StateArt name={name} />);
    const found = [...container.querySelectorAll('svg g')].map((g) => [g.getAttribute('class'), g.childElementCount]);
    expect(found).toEqual(groups);
  });

  it('울타리 풀은 왼쪽부터 차례(--i)로, 각자 뿌리(--ox)에서 흔들린다', () => {
    const { container } = render(<StateArt name="fence" />);
    const vars = [...container.querySelectorAll<SVGGElement>('svg g')].map((g) => [
      g.style.getPropertyValue('--i'),
      g.style.getPropertyValue('--ox'),
    ]);
    expect(vars).toEqual([
      ['0', '28px'],
      ['1', '66px'],
      ['2', '104px'],
      ['3', '136px'],
    ]);
  });

  it('씨앗의 기울기(transform 속성)는 그대로 두고 바깥 묶음만 움직인다', () => {
    const { container } = render(<StateArt name="seed" />);
    expect(container.querySelector('g > ellipse')).toHaveAttribute('transform', 'rotate(-20 80 102)');
  });
});
