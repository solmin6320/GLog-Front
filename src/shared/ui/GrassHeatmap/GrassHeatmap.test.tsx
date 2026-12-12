import { render } from '@testing-library/react';
import { addDays } from '@/shared/lib/kst';
import { GrassHeatmap } from './GrassHeatmap';

describe('GrassHeatmap', () => {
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

  it('왼쪽 요일 라벨은 7칸에 위에서부터 월~일, 화면 읽기에서는 숨긴다 (사용자 결정 2026-12-12, design-a 10-8절 §2)', () => {
    const days = Array.from({ length: 365 }, (_, i) => ({ date: addDays('2025-10-01', i), count: 0, level: 0 }));
    const { container } = render(<GrassHeatmap days={days} />);
    const rows = container.querySelector('.rows');
    expect(rows).toHaveAttribute('aria-hidden', 'true');
    expect([...(rows?.children ?? [])].map((el) => el.textContent)).toEqual(['월', '화', '수', '목', '금', '토', '일']);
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
});
