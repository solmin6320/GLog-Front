import { notExecutedText, rerunToast, warningChangeText } from './model';

describe('notExecutedText (5-4-9 판정 전 안내)', () => {
  const thisWeek = '2026-10-26';
  it('이번 주는 다음 월요일 오전에 실행', () => {
    expect(notExecutedText(thisWeek, thisWeek, '2026-10-29')).toBe('이번 주 판정은 다음 월요일 오전에 실행돼요.');
  });
  it('지난 주는 오늘이 그 판정 월요일일 때만 "월요일 오전에 실행", 화요일부터는 결과 없음', () => {
    expect(notExecutedText('2026-10-19', thisWeek, '2026-10-26')).toBe('지난 주 판정은 월요일 오전에 실행돼요.');
    expect(notExecutedText('2026-10-19', thisWeek, '2026-11-01')).toBe('이 주간의 판정 결과가 없어요.');
  });
  it('더 오래된 주는 결과 없음', () => {
    expect(notExecutedText('2026-10-12', thisWeek, '2026-10-26')).toBe('이 주간의 판정 결과가 없어요.');
  });
});

// 흐름문구 20-9 R9 · 시각규격 10-5 5항: p > 0이면 success, 아니면 info
describe('rerunToast (보류 재시도 결과, F-R6)', () => {
  it.each([
    [1, 0, 'one', 'success', '1명 처리했어요.'],
    [0, 1, 'one', 'info', '아직 보류예요. 보류 목록에서 사유를 확인해 주세요.'],
    [3, 0, 'all', 'success', '3명 처리했어요.'],
    [2, 1, 'all', 'success', '2명 처리했어요. 1명은 아직 보류예요.'],
    [0, 2, 'all', 'info', '2명은 아직 보류예요. 보류 목록에서 사유를 확인해 주세요.'],
    [0, 0, 'all', 'info', '다시 판정할 수 있는 보류가 없어요.'],
  ] as const)('(%i, %i, %s) → %s "%s"', (p, h, scope, tone, message) => {
    expect(rerunToast(p, h, scope)).toEqual({ tone, message });
  });
});

describe('warningChangeText (E-49 확인창, 20-4-2)', () => {
  it('보류(null)면 비교하지 않는다는 문장, 아니면 지금 문장', () => {
    expect(warningChangeText(null, null)).toBe('보류 중인 주가 있어 경고 수를 비교하지 않아요.');
    expect(warningChangeText(3, 2)).toBe('경고가 3개에서 2개로 바뀌어요.');
    expect(warningChangeText(0, 0)).toBe('경고 수는 0개 그대로예요.');
  });
});
