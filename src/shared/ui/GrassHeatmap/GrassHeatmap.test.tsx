import { fireEvent, render, screen } from '@testing-library/react';
import { addDays } from '@/shared/lib/kst';
import { GrassHeatmap } from './GrassHeatmap';

describe('GrassHeatmap', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('서버가 2주치만 줘도 1년(365칸)을 그리고, 받지 못한 날은 "잔디 못 불러옴"(기여 없음과 다른 칸)', () => {
    const days = Array.from({ length: 14 }, (_, i) => ({ date: addDays('2026-10-18', i), count: i === 13 ? 3 : 0, level: i === 13 ? 2 : 0 }));
    const { container } = render(<GrassHeatmap days={days} />);
    const cells = container.querySelectorAll('li[data-tip]');
    expect(cells).toHaveLength(365);
    expect(cells[0]?.getAttribute('data-tip')).toContain('잔디 못 불러옴');
    expect(cells[0]).toHaveTextContent('잔디 못 불러옴');
    // 모르는 날은 단계(채움)가 없다 — 기여 없음(--h0)처럼 보이지 않게
    expect(cells[0]).not.toHaveAttribute('data-level');
    expect(cells[351]).toHaveAttribute('data-level', '0');
    expect(cells[351]).toHaveTextContent('기여 없음');
    // 툴팁과 화면 읽기가 같은 말 "기여 N회" (QA 3-3)
    expect(cells[364]?.getAttribute('data-tip')).toContain('기여 3회');
    expect(cells[364]).toHaveTextContent('기여 3회');
  });

  it('범례의 "잔디 못 불러옴" 견본은 그런 칸이 있을 때만 (design-a 6-1절)', () => {
    const full = Array.from({ length: 365 }, (_, i) => ({ date: addDays('2025-10-01', i), count: 0, level: 0 }));
    const { container, rerender } = render(<GrassHeatmap days={full} />);
    expect(container.querySelector('.legend')).not.toHaveTextContent('잔디 못 불러옴');
    rerender(<GrassHeatmap days={full.slice(-14)} />);
    expect(container.querySelector('.legend')).toHaveTextContent('잔디 못 불러옴');
  });

  describe('GitHub 가입 전 (사용자 결정 2026-12-27)', () => {
    const last = '2026-10-01';
    /** from ~ 10/1. counts에 적은 날만 기여가 있다 */
    const daysFrom = (from: string, counts: Record<string, number> = {}) => {
      const out = [];
      for (let date = from; date <= last; date = addDays(date, 1)) out.push({ date, count: counts[date] ?? 0, level: counts[date] ? 1 : 0 });
      return out;
    };
    const cellOf = (root: HTMLElement, label: string) => [...root.querySelectorAll('li[data-tip]')].find((c) => c.getAttribute('data-tip')?.startsWith(label))!;
    const legendItems = (root: HTMLElement) => [...root.querySelectorAll('.legend > *')].map((e) => e.textContent);

    it('가입일보다 앞이고 기여가 없으면 GitHub 가입 전 — 가입한 날부터는 기여 없음', () => {
      const { container } = render(<GrassHeatmap days={daysFrom('2026-03-12')} joinedOn="2026-03-12" />);
      const before = cellOf(container, '3월 11일');
      expect(before).toHaveAttribute('data-tip', '3월 11일 수요일 · GitHub 가입 전');
      expect(before).toHaveTextContent('3월 11일 수요일, GitHub 가입 전');
      expect(before).toHaveClass('beforeJoin');
      expect(before).not.toHaveClass('missing');
      expect(before).not.toHaveAttribute('data-level');
      const joined = cellOf(container, '3월 12일');
      expect(joined).toHaveAttribute('data-tip', '3월 12일 목요일 · 기여 없음');
      expect(joined).toHaveAttribute('data-level', '0');
      expect(legendItems(container)).toEqual(['적음많음', 'GitHub 가입 전']);
    });

    it('서버가 가입 전 날을 0으로 주어도 같다. 가입 전 날에 기여가 있으면 그 수를 그린다', () => {
      const { container } = render(<GrassHeatmap days={daysFrom('2025-10-02', { '2026-01-05': 4 })} joinedOn="2026-03-12" />);
      expect(cellOf(container, '1월 4일')).toHaveTextContent('GitHub 가입 전');
      expect(cellOf(container, '1월 5일')).toHaveTextContent('기여 4회');
      expect(cellOf(container, '1월 5일')).toHaveAttribute('data-level', '1');
    });

    it('가입한 뒤인데 받지 못한 날은 잔디 못 불러옴. 범례는 적음~많음 → GitHub 가입 전 → 잔디 못 불러옴', () => {
      const { container } = render(<GrassHeatmap days={daysFrom('2026-09-21')} joinedOn="2026-03-12" />);
      expect(cellOf(container, '3월 11일')).toHaveTextContent('GitHub 가입 전');
      expect(cellOf(container, '3월 12일')).toHaveTextContent('잔디 못 불러옴');
      expect(legendItems(container)).toEqual(['적음많음', 'GitHub 가입 전', '잔디 못 불러옴']);
    });

    it.each([
      ['모르면(null)', null],
      ['1년보다 오래전이면', '2019-05-01'],
    ])('가입일을 %s 지금과 똑같다 — 칸도 범례도', (_label, joinedOn) => {
      const days = daysFrom('2026-09-21', { '2026-09-22': 3 });
      const now = render(<GrassHeatmap days={days} />).container.innerHTML;
      const { container } = render(<GrassHeatmap days={days} joinedOn={joinedOn} />);
      expect(container.innerHTML).toBe(now);
      expect(container).not.toHaveTextContent('GitHub 가입 전');
      expect(container).toHaveTextContent('잔디 못 불러옴');
    });
  });

  it('왼쪽 요일 라벨은 7칸에 위에서부터 월~일, 화면 읽기에서는 숨긴다 (사용자 결정 2026-12-12, design-a 10-8절 §2)', () => {
    const days = Array.from({ length: 365 }, (_, i) => ({ date: addDays('2025-10-01', i), count: 0, level: 0 }));
    const { container } = render(<GrassHeatmap days={days} />);
    const rows = container.querySelector('.rows');
    expect(rows).toHaveAttribute('aria-hidden', 'true');
    expect([...(rows?.children ?? [])].map((el) => el.textContent)).toEqual(['월', '화', '수', '목', '금', '토', '일']);
  });

  // QA 2027-01-02 12-21: 태블릿을 돌리거나 창을 줄이면 최근 몇 주가 보이지 않았다
  it('오늘을 보고 있었으면 폭이 바뀌어도 오늘이 보인다. 왼쪽으로 밀어 둔 자리는 지킨다', () => {
    vi.stubGlobal('ResizeObserver', undefined); // 없으면 window resize로 대신한다
    const days = Array.from({ length: 365 }, (_, i) => ({ date: addDays('2025-10-02', i), count: 0, level: 0 }));
    render(<GrassHeatmap days={days} />);
    const box = screen.getByRole('region', { name: '잔디 기록' });
    let width = 600;
    Object.defineProperty(box, 'scrollWidth', { configurable: true, get: () => 800 });
    Object.defineProperty(box, 'clientWidth', { configurable: true, get: () => width });
    box.scrollLeft = 200;
    fireEvent.scroll(box);
    width = 320;
    fireEvent(window, new Event('resize'));
    expect(box.scrollLeft).toBe(800); // 브라우저는 끝(480)에서 멈춘다
    box.scrollLeft = 100;
    fireEvent.scroll(box);
    width = 600;
    fireEvent(window, new Event('resize'));
    expect(box.scrollLeft).toBe(100);
  });

  it('마지막 열에는 월 라벨을 달지 않는다 — 라벨이 히트맵 밖으로 넘쳐 가로 스크롤이 생기지 않게 (QA 2026-12-08 D1)', () => {
    // 2026-10-01(목)까지 1년: 마지막 열(9/28 주)에서 10월이 시작된다
    const days = Array.from({ length: 365 }, (_, i) => ({ date: addDays('2025-10-02', i), count: 0, level: 0 }));
    const { container } = render(<GrassHeatmap days={days} />);
    const labels = [...container.querySelectorAll('.months > span')].map((el) => el.textContent);
    expect(labels.at(-1)).toBe('');
    expect(labels.at(-2)).toBe('');
    // 끝에 오는 라벨은 9월 — 2026년 10월(마지막 열) 라벨은 없다
    expect(labels.filter(Boolean).at(-1)).toBe('9월');
  });

  // jsdom은 레이아웃을 계산하지 않아 잘리는지 잴 수 없다. 그래서 테두리가 나가는 만큼 자리를 두는 규칙이 있는지만 본다(파일을 읽는 방법은 Toast.test.tsx와 같다).
  it('가장자리 칸의 hover 테두리(두께 + 띄움)가 잘리지 않게 오른쪽 · 아래에 자리를 두고, 맨 왼쪽 열은 요일 라벨 앞에 둔다', async () => {
    const fsModule = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as { readFileSync: (path: string, encoding: 'utf8') => string };
    const css = readFileSync('src/shared/ui/GrassHeatmap/GrassHeatmap.module.css', 'utf8').replaceAll('\r\n', '\n');
    const ruleOf = (selector: string) => css.split(`\n${selector} {`)[1]?.split('}')[0] ?? '';
    const px = (text: string, re: RegExp) => Number(re.exec(text)?.[1]);
    const hover = ruleOf('.cell:hover');
    expect(px(ruleOf('.wrap'), /--ring:\s*(\d+)px/)).toBe(px(hover, /outline:\s*(\d+)px/) + px(hover, /outline-offset:\s*(\d+)px/));
    expect(ruleOf('.scroll')).toMatch(/[^-]padding:\s*0 var\(--ring\) var\(--ring\) 0;/);
    expect(px(ruleOf('.cell:nth-child(-n + 7):hover'), /z-index:\s*(\d+)/)).toBeGreaterThan(px(ruleOf('.rows'), /z-index:\s*(\d+)/));
  });
});
