/**
 * CM-01 ⑥ 상태 배너 — 동시에 여러 조건이 참이어도 1개만 (요구사항 5-3 · A2 2-4 · ACC-HOME-05).
 * 재료(서버 값): WeekActivity.privateContributionSuspected · grassStatus · live.skipReason/status.
 * 우선순위 이용 정지 주 → E-39 → E-32(· E-08) → E-36 → E-46 만 프론트가 적용한다 (이용 정지 주는 흐름문구 40-7, 2026-12-22).
 *
 * | 순위 | 예외 | 조건 | key |
 * | 1 | 이용 정지가 있던 주 (판정 제외) | skipReason SUSPENDED | suspendedWeek |
 * | 2 | E-39 비공개 기여 꺼짐 | privateContributionSuspected | privateContribution (+ [설정 방법] → 잔디 인정 규칙 공지) |
 * | 3 | E-32 잔디 미조회 / E-08 아이디 변경 | grassStatus FAILED / IDENTITY_MISMATCH | grassFailed / grassIdentity |
 * | 4 | E-36 생애 첫 참가 주 | skipReason FIRST_WEEK | firstWeek |
 * | 5 | E-46 면제 주간 | liveStatus EXEMPT 또는 skipReason EXEMPTION_PERIOD · PERSONAL_EXEMPTION | exempt |
 *
 * 벌칙 대상(E-40)은 배너가 아니라 ④ 경고 카드 하단 문구다(ACC-HOME-06). 그래서 'penalty'는 고르지 않는다.
 */

export type HomeBannerInput = {
  /** 계약서 호환용. 배너 선택에 쓰지 않는다 (E-40은 ④ 카드 몫) */
  isPenaltyTarget?: boolean;
  grassStatus: 'OK' | 'FAILED' | 'IDENTITY_MISMATCH' | string;
  skipReason?: string | null;
  liveStatus?: string | null;
  privateContributionSuspected: boolean;
  /**
   * 같은 화면에 잔디 [새로고침]이 있는가. 기본 true(홈 ②). false면 E-32를 '잠시 뒤에 다시 열어 보세요.'로 쓴다 —
   * 주간 활동처럼 버튼이 없는 화면에서 '새로고침을 누르면'이라고 하지 않는다
   */
  refreshButton?: boolean;
};

export type HomeBanner = {
  /** 'penalty'는 계약서 호환용 — pickHomeBanner는 돌려주지 않는다 */
  key: 'penalty' | 'suspendedWeek' | 'grassFailed' | 'grassIdentity' | 'firstWeek' | 'exempt' | 'privateContribution';
  tone: 'red' | 'warn' | 'blue' | 'mute';
  text: string;
};

/**
 * 잔디를 못 불러왔을 때, [새로고침]이 없는 화면(남의 프로필 · 팀 현황판 · 주간 활동)의 안내 (흐름문구 38-18 ②).
 * 열면 서버가 뒤에서 채우고 다음에 열 때 보인다 — 저절로 채워진다고 쓰지 않는다
 */
export const GRASS_REOPEN_HINT = '잠시 뒤에 다시 열어 보세요.';

/**
 * 본인 잔디를 못 불러왔을 때 — 기준 시각 자리의 [새로고침]을 가리킨다(D1 = A, 흐름문구 27-8).
 * 홈 E-32 배너 · 프로필 본인 빈 상태가 쓴다. 빈 상태 안 [다시 시도]는 없앴다
 */
export const GRASS_REFRESH_HINT = '새로고침을 누르면 다시 불러와요.';

/**
 * 오늘 기여의 반영 시점 안내 — **내 잔디**용 (H-01, 사용자 결정 2026-12-23, 흐름문구 43-8).
 * 홈 CM-01 ② · 팀 없는 홈 활동 내역 · 주간 활동 AC-01 표 아래가 이 상수 하나를 쓴다(동일성 ①).
 * 첫 문장만 따로 쓰지 않는다 — 이용이 몰리거나 GitHub이 늦으면 더 걸린다. 간격 · 시간을 숫자로 쓰지 않는다(M-15).
 */
export const GRASS_TODAY_NOTE_SENTENCES = [
  '오늘 GitHub 기여는 보통 몇 분이면 보여요.',
  'GitHub에서 늦을 때도 있어요.',
  '기록글은 바로 반영돼요.',
] as const;
export const GRASS_TODAY_NOTE = GRASS_TODAY_NOTE_SENTENCES.join(' ');

/** 팀 현황판 TM-05용 — 남의 잔디는 1시간 기준이고 보는 동안 저절로 바뀌지 않아 '몇 분'이 맞지 않는다 (PM 판단 2026-12-23, 43-8) */
export const TEAM_GRASS_TODAY_NOTE_SENTENCES = ['팀원의 오늘 GitHub 기여는 조금 늦게 보일 수 있어요.', '기록글은 바로 반영돼요.'] as const;

/** E-32 첫 문장 — 다음 갱신 안내(GRASS_REFRESH_HINT · GRASS_REOPEN_HINT)가 뒤에 붙는다 */
const GRASS_FAILED_LEAD = '잔디를 불러오지 못했어요.';

export const BANNER_TEXT = {
  /** 이번 주에 하루라도 정지였고 지금은 풀린 회원 (흐름문구 40-7) — 첫 주 배너와 같은 꼴 · 같은 색. 홈 · 주간 활동이 함께 쓴다(동일성 ①) */
  suspendedWeek: '이번 주는 이용 정지가 있던 주라 인증하지 않아도 괜찮아요.',
  privateContribution: 'GitHub에서 비공개 기여 표시를 켜야 잔디가 반영돼요.', // E-39
  grassFailed: `${GRASS_FAILED_LEAD} ${GRASS_REFRESH_HINT}`, // E-32 홈 (D1 = A)
  /** E-32 — [새로고침]이 없는 화면(주간 활동 AC-01) */
  grassFailedReopen: `${GRASS_FAILED_LEAD} ${GRASS_REOPEN_HINT}`,
  grassIdentity: 'GitHub 아이디가 바뀌었어요. 다시 로그인하면 잔디가 연결돼요.', // E-08
  firstWeek: '처음 팀에 들어간 주라 이번 주는 인증하지 않아도 괜찮아요.', // E-36
  /** E-46 — 첫 주 배너와 같은 꼴(흐름문구 33 W9 = A, PM 판단 P-H1 2026-12-14). 홈 · 주간 활동이 함께 쓴다(동일성 ①) */
  exempt: '이번 주는 면제 주간이라 인증하지 않아도 괜찮아요.',
} as const;

const EXEMPT_REASONS = new Set(['EXEMPTION_PERIOD', 'PERSONAL_EXEMPTION']);

export function pickHomeBanner(i: HomeBannerInput): HomeBanner | null {
  // 판정하지 않는 주라 잔디 안내보다 먼저 알린다 (흐름문구 40-7)
  if (i.skipReason === 'SUSPENDED') return { key: 'suspendedWeek', tone: 'blue', text: BANNER_TEXT.suspendedWeek };
  if (i.privateContributionSuspected) {
    return { key: 'privateContribution', tone: 'warn', text: BANNER_TEXT.privateContribution };
  }
  if (i.grassStatus === 'FAILED') {
    return { key: 'grassFailed', tone: 'warn', text: i.refreshButton === false ? BANNER_TEXT.grassFailedReopen : BANNER_TEXT.grassFailed };
  }
  if (i.grassStatus === 'IDENTITY_MISMATCH') return { key: 'grassIdentity', tone: 'warn', text: BANNER_TEXT.grassIdentity };
  if (i.skipReason === 'FIRST_WEEK') return { key: 'firstWeek', tone: 'blue', text: BANNER_TEXT.firstWeek };
  if (i.liveStatus === 'EXEMPT' || (i.skipReason != null && EXEMPT_REASONS.has(i.skipReason))) {
    return { key: 'exempt', tone: 'blue', text: BANNER_TEXT.exempt };
  }
  return null;
}

/**
 * 배너 글자를 문장 단위로 (시각규격 16-6). 두 문장인 것은 E-32뿐이다 — 첫 문장과 다음 갱신 안내로 나눈다.
 * 글자는 BANNER_TEXT 그대로이고, 홈이 문장마다 `.sent`로 감싼다
 */
export function bannerSentences(banner: Pick<HomeBanner, 'text'>): readonly string[] {
  const lead = `${GRASS_FAILED_LEAD} `;
  return banner.text.startsWith(lead) ? [GRASS_FAILED_LEAD, banner.text.slice(lead.length)] : [banner.text];
}
