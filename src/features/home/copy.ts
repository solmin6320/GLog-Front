import { NO_WARNING_TEXT } from '@/domain/weekly';
/**
 * CM-01 문구 (화면설계서 5-1-3 · 5-4-9 · A2 7-4). 해요체 · 한 문장 40자 이내.
 * E-40 · 5-2-7 문구는 AC-01 · AC-02 · PR-01도 같은 글자를 쓴다 — 승격 후보(@/domain/messages).
 */
export const HOME_COPY = {
  greeting: (nickname: string) => `${nickname}님, 이번 주도 잔디 심어볼까요`,
  /** ① 팀 미소속 (제안) */
  greetingTeamless: (nickname: string) => `${nickname}님, 환영해요`,
  /** ④ 경고 0 */
  noWarning: NO_WARNING_TEXT, // C12 세 화면 같은 문장
  /** 판정 보류가 남아 경고 수를 아직 셀 수 없을 때 (서버 onHold). 문장마다 하나씩 — 문장 단위 줄바꿈 (시각규격 16-6) */
  onHold: ['판정을 확인하는 중이에요.', '확인이 끝나면 경고 수를 보여 드려요.'],
  /** E-40 — ④ 카드 하단. 문장마다 하나씩 (시각규격 16-6) */
  penalty: ['벌칙을 이행해야 경고가 사라져요.', '지금은 차감되지 않아요.'],
  /** ⑨ 5-2-7 문구는 TEAMLESS_COPY(@/features/teams/components/Teamless) — 주간 활동 ④와 같은 글자 */
  /** EX-CM01-01 */
  noNotices: '등록된 공지가 없어요.',
  noticesFailed: '공지를 불러오지 못했어요.',
} as const;
