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
});
