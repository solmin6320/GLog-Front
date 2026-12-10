/**
 * KST 날짜 유틸 (설계서 5장).
 * - `Date` 스칼라는 'YYYY-MM-DD' 문자열 그대로 다룬다. 산술은 UTC 자정 기준이라 브라우저 시간대와 무관하다.
 * - `DateTime`은 ISO-8601(+09:00). 표시할 때만 Asia/Seoul로 포맷한다.
 * 화면은 `new Date()`로 "오늘"을 정하지 않는다. 오늘은 서버 clock에서 온다.
 */

export type DateString = string; // 'YYYY-MM-DD'
export type DateTimeString = string; // ISO-8601

const DAY_MS = 86_400_000;
export const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'] as const;

export function parseDate(d: DateString): number {
  const [y, m, day] = d.split('-').map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, day ?? 1);
}

export function toDateString(ms: number): DateString {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isDateString(v: unknown): v is DateString {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  return toDateString(parseDate(v)) === v;
}

/**
 * 서버가 받는 날짜 입력 범위 (화면설계서 5-2-8 날짜 입력 · 서버 `InputDateRange`). 주 시작일 · 커서가 밖이면 서버는 INVALID_INPUT이다.
 * 화면은 그런 `?week=`를 무시하고(이번 주), 주 이동은 이 범위 밖으로 나가지 않는다.
 */
export const INPUT_DATE_MIN: DateString = '2000-01-01';
export const INPUT_DATE_MAX: DateString = '2100-12-31';

/** 'YYYY-MM-DD'가 서버 날짜 입력 범위 안인가. 같은 길이의 날짜 문자열이라 글자 순서 비교가 곧 날짜 비교다 */
export function isInputDateInRange(d: DateString): boolean {
  return isDateString(d) && d >= INPUT_DATE_MIN && d <= INPUT_DATE_MAX;
}

export function addDays(d: DateString, n: number): DateString {
  return toDateString(parseDate(d) + n * DAY_MS);
}

export function diffDays(a: DateString, b: DateString): number {
  return Math.round((parseDate(a) - parseDate(b)) / DAY_MS);
}

/** 월=0 … 일=6 */
export function weekdayIndex(d: DateString): number {
  return (new Date(parseDate(d)).getUTCDay() + 6) % 7;
}

export function weekdayLabel(d: DateString): string {
  return WEEKDAYS[weekdayIndex(d)] ?? '';
}

export function mondayOf(d: DateString): DateString {
  return addDays(d, -weekdayIndex(d));
}

export function isMonday(d: DateString): boolean {
  return weekdayIndex(d) === 0;
}

export function weekDates(weekStart: DateString): DateString[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

const kstParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export type KstParts = { date: DateString; year: number; month: number; day: number; hour: number; minute: number };

/**
 * 서버 시각 문자열 → epoch ms. 백엔드는 KST 시각을 오프셋 없이 보낸다(`2026-09-29T14:20:00`).
 * 오프셋이 없으면 KST로 읽는다 — 브라우저 시간대와 무관하다. 오프셋 · Z가 있으면 그대로.
 */
export function parseServerDateTime(iso: DateTimeString): number {
  const hasZone = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(iso);
  return Date.parse(hasZone || !iso.includes('T') ? iso : `${iso}+09:00`);
}

export function kstPartsOf(iso: DateTimeString | number): KstParts {
  const ms = typeof iso === 'number' ? iso : parseServerDateTime(iso);
  const parts = Object.fromEntries(kstParts.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    year,
    month,
    day,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

/** DateTime → KST 날짜 */
export function kstDateOf(iso: DateTimeString | number): DateString {
  return kstPartsOf(iso).date;
}

/** KST 날짜 + 시:분 → ISO(+09:00) */
export function kstIso(date: DateString, hour = 0, minute = 0): DateTimeString {
  return `${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+09:00`;
}
