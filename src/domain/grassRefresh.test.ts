import { describe, expect, it } from 'vitest';
import { BANNER_TEXT } from './banner';
import { GRASS_REFRESH_COPY, reasonSentence, retryAfterText, tooSoonMessage } from './grassRefresh';
import source from './grassRefresh.ts?raw';

// 흐름문구 27-10 R1~R5 · 27-6. 시각은 KST로 적고 epoch ms로 넘긴다 — TZ=UTC · Asia/Seoul · America/Los_Angeles 모두 같은 결과여야 한다
const at = (kst: string) => Date.parse(`${kst}+09:00`);
const TUE_1403 = at('2026-10-06T14:03:00'); // 화
const MON_0100 = at('2026-10-05T01:00:00'); // 월

const INTERVAL = '잔디는 10분에 한 번 새로고침할 수 있어요.';
const JUDGMENT = '월요일 판정이 끝나기 전에는 잔디를 새로고침할 수 없어요.';
const QUOTA = '지금은 잔디를 불러오는 사람이 많아요.';

describe('남은 때 (27-4, R1~R3)', () => {
  it('R1: 한 시간 안은 "n분 뒤에" — 올림, 1보다 작으면 1', () => {
    expect(retryAfterText(17, TUE_1403)).toBe('1분 뒤에 다시 눌러 주세요.');
    expect(retryAfterText(530, TUE_1403)).toBe('9분 뒤에 다시 눌러 주세요.');
    expect(retryAfterText(600, TUE_1403)).toBe('10분 뒤에 다시 눌러 주세요.');
    expect(retryAfterText(2400, TUE_1403)).toBe('40분 뒤에 다시 눌러 주세요.');
    expect(retryAfterText(3600, TUE_1403)).toBe('60분 뒤에 다시 눌러 주세요.');
    expect(retryAfterText(0, TUE_1403)).toBe('1분 뒤에 다시 눌러 주세요.');
    expect(retryAfterText(61, TUE_1403)).toBe('2분 뒤에 다시 눌러 주세요.');
  });

  it('R2: 한 시간이 넘으면 KST 시각 + "부터" — 분 단위 올림, 0분이면 "N시", 날이 넘어가면 "내일"', () => {
    expect(retryAfterText(24000, MON_0100)).toBe('오전 7시 40분부터 다시 누를 수 있어요.');
    // 07:39:59 → 분 올림 07:40
    expect(retryAfterText(27569, at('2026-10-05T00:00:30'))).toBe('오전 7시 40분부터 다시 누를 수 있어요.');
    expect(retryAfterText(5400, at('2026-10-06T13:30:00'))).toBe('오후 3시부터 다시 누를 수 있어요.');
    expect(retryAfterText(3660, at('2026-10-04T23:30:00'))).toBe('내일 오전 0시 31분부터 다시 누를 수 있어요.');
    // 3600을 조금 넘으면 시각 줄 (27-4)
    expect(retryAfterText(3601, at('2026-10-07T14:00:00'))).toBe('오후 3시 1분부터 다시 누를 수 있어요.');
  });

  it('R3: 남은 초가 없거나 숫자가 아니면 "잠시 뒤에"', () => {
    for (const r of [undefined, null, 'abc', '530', Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(retryAfterText(r, TUE_1403)).toBe('잠시 뒤에 다시 눌러 주세요.');
    }
  });
});

describe('사유 문장 (27-4, R4)', () => {
  it('reason 셋만 문장이 있다 — 없음 · 모르는 값 · 숫자는 사유를 말하지 않는다', () => {
    expect(reasonSentence('INTERVAL')).toBe(INTERVAL);
    expect(reasonSentence('JUDGMENT_PROTECTION')).toBe(JUDGMENT);
    expect(reasonSentence('GLOBAL_QUOTA')).toBe(QUOTA);
    for (const r of [undefined, null, 'FOO', 3, 'toString', '']) expect(reasonSentence(r)).toBeNull();
  });
});

describe('TOO_SOON 토스트 (27-4 예 · R5: 사유는 시계 · r과 무관)', () => {
  it('27-4 예 표 그대로', () => {
    expect(tooSoonMessage('INTERVAL', 530, TUE_1403)).toBe(`${INTERVAL} 9분 뒤에 다시 눌러 주세요.`);
    expect(tooSoonMessage('JUDGMENT_PROTECTION', 24000, MON_0100)).toBe(`${JUDGMENT} 오전 7시 40분부터 다시 누를 수 있어요.`);
    expect(tooSoonMessage('JUDGMENT_PROTECTION', 1200, at('2026-10-05T07:20:00'))).toBe(`${JUDGMENT} 20분 뒤에 다시 눌러 주세요.`);
    expect(tooSoonMessage('GLOBAL_QUOTA', 1500, at('2026-10-07T20:35:00'))).toBe(`${QUOTA} 25분 뒤에 다시 눌러 주세요.`);
    expect(tooSoonMessage(undefined, 21600, MON_0100)).toBe('오전 7시부터 다시 누를 수 있어요.');
    expect(tooSoonMessage(undefined, 530, TUE_1403)).toBe('9분 뒤에 다시 눌러 주세요.');
    expect(tooSoonMessage(undefined, undefined, TUE_1403)).toBe('잠시 뒤에 다시 눌러 주세요.');
  });

  it('R5: reason 없음 · 월 01:00 · r=24000이어도 판정 문장을 붙이지 않는다. INTERVAL은 월 새벽에도 10분 문장', () => {
    expect(tooSoonMessage(undefined, 24000, MON_0100)).toBe('오전 7시 40분부터 다시 누를 수 있어요.');
    expect(tooSoonMessage('INTERVAL', 300, at('2026-10-05T06:55:00'))).toBe(`${INTERVAL} 5분 뒤에 다시 눌러 주세요.`);
    expect(tooSoonMessage('GLOBAL_QUOTA', 3000, TUE_1403)).toBe(`${QUOTA} 50분 뒤에 다시 눌러 주세요.`);
  });
});

describe('문구 (27-3 · 27-6)', () => {
  it('성공 · FETCH_FAILED · IDENTITY_MISMATCH(E-08과 같은 글자) · 버튼 이름', () => {
    expect(GRASS_REFRESH_COPY.success).toBe('잔디를 다시 불러왔어요.');
    expect(GRASS_REFRESH_COPY.fetchFailed).toBe('GitHub 잔디를 불러오지 못했어요. 10분 뒤에 다시 눌러 주세요.');
    expect(GRASS_REFRESH_COPY.identityMismatch).toBe('GitHub 아이디가 바뀌었어요. 다시 로그인하면 잔디가 연결돼요.');
    expect(GRASS_REFRESH_COPY.identityMismatch).toBe(BANNER_TEXT.grassIdentity);
    expect(`${GRASS_REFRESH_COPY.label}${GRASS_REFRESH_COPY.srSuffix}`).toBe('새로고침, 잔디를 다시 불러와요');
  });

  it('27-10: 시각(07:00 · 07:40 · 오전 7시)을 글자로 박아 두지 않는다 — 늘 남은 초에서 나온다', () => {
    expect(source).toContain('retryAfterText');
    expect(source).not.toMatch(/07:00|07:40|오전 7시/);
  });
});
