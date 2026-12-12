/**
 * 잔디 [새로고침] 문구 · 남은 때 (흐름문구 27-3 · 27-4 · 27-6, 화면정의서 3-4 '다시 누를 수 있는 때' · 5절).
 * 순수 TS — 홈 CM-01 ② · 프로필 PR-01 ④가 같은 상수 · 같은 함수를 쓴다(동일성 ①).
 * - 사유 문장은 서버 extensions.reason 하나로만 고른다. 브라우저 시계 · 남은 초 크기로 사유를 추정하지 않는다(27-4).
 * - 남은 때는 서버가 준 남은 초(retryAfterSeconds)로만 만든다. 판정 보호가 끝나는 시각을 글자로 두지 않는다(M-15).
 */
import { hourLabel } from '@/shared/lib/format';
import { diffDays, kstPartsOf } from '@/shared/lib/kst';
import { BANNER_TEXT } from './banner';

/** 서버 규칙: 10분에 한 번. INTERVAL 사유 · FETCH_FAILED 두 문장이 같이 쓴다(27-6) */
export const GRASS_REFRESH_INTERVAL_MINUTES = 10;

const RETRY_LATER = '잠시 뒤에 다시 눌러 주세요.';

export const GRASS_REFRESH_COPY = {
  /** 버튼 글자 + 화면 읽기 덧말 → '새로고침, 잔디를 다시 불러와요' (27-3, aria-label 쓰지 않음) */
  label: '새로고침',
  srSuffix: ', 잔디를 다시 불러와요',
  success: '잔디를 다시 불러왔어요.',
  fetchFailed: `GitHub 잔디를 불러오지 못했어요. ${GRASS_REFRESH_INTERVAL_MINUTES}분 뒤에 다시 눌러 주세요.`,
  /** E-08 문구와 같은 글자 (27-6, 동일성 ①) */
  identityMismatch: BANNER_TEXT.grassIdentity,
  retryLater: RETRY_LATER,
} as const;

/** TOO_SOON 사유 문장 (27-4 표) */
const REASON_SENTENCE: Record<string, string> = {
  INTERVAL: `잔디는 ${GRASS_REFRESH_INTERVAL_MINUTES}분에 한 번 새로고침할 수 있어요.`,
  JUDGMENT_PROTECTION: '월요일 판정이 끝나기 전에는 잔디를 새로고침할 수 없어요.',
  GLOBAL_QUOTA: '지금은 잔디를 불러오는 사람이 많아요.',
};

/** extensions.reason → 사유 문장. 없음 · 문자열 아님 · 모르는 값이면 null (사유를 말하지 않는다) */
export function reasonSentence(reason: unknown): string | null {
  if (typeof reason !== 'string' || !Object.prototype.hasOwnProperty.call(REASON_SENTENCE, reason)) return null;
  return REASON_SENTENCE[reason] ?? null;
}

const HOUR_SECONDS = 3600;
const MINUTE_MS = 60_000;

/**
 * 남은 때 (27-4).
 * - r ≤ 3600: 'n분 뒤에 다시 눌러 주세요.' n = ⌈r ÷ 60⌉, 1보다 작으면 1
 * - r > 3600: '{시각}부터 다시 누를 수 있어요.' 시각 = 지금 + r초를 분 단위로 올림, KST. 날이 넘어가면 '내일 '
 * - r이 없거나 숫자가 아님: '잠시 뒤에 다시 눌러 주세요.'
 * nowMs는 누른 때(브라우저 시계, 27-4 · 1-7과 같은 추정). KST로 읽으므로 브라우저 시간대와 무관하다.
 */
export function retryAfterText(r: unknown, nowMs: number): string {
  if (typeof r !== 'number' || !Number.isFinite(r)) return RETRY_LATER;
  if (r <= HOUR_SECONDS) return `${Math.max(1, Math.ceil(r / 60))}분 뒤에 다시 눌러 주세요.`;
  const at = Math.ceil((nowMs + r * 1000) / MINUTE_MS) * MINUTE_MS;
  const t = kstPartsOf(at);
  const gap = diffDays(t.date, kstPartsOf(nowMs).date);
  const day = gap === 1 ? '내일 ' : gap > 1 ? `${t.month}/${t.day} ` : '';
  return `${day}${hourLabel(t.hour, t.minute)}부터 다시 누를 수 있어요.`;
}

/** TOO_SOON 토스트 = {사유 문장} + 공백 + {남은 때}. 사유가 없으면 남은 때만 */
export function tooSoonMessage(reason: unknown, retryAfterSeconds: unknown, nowMs: number): string {
  const why = reasonSentence(reason);
  const when = retryAfterText(retryAfterSeconds, nowMs);
  return why ? `${why} ${when}` : when;
}
