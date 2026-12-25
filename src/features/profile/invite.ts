/**
 * 프로필 [팀에 초대] 문구 · 결과 나누기 (흐름문구 29-3 ④ · 29-12 ③ · 29-13). 해요체 · 한 문장 40자 이내.
 * 화면(InviteDialogs · ProfileInvite)이 함께 쓴다.
 */
import { INVITE_TEAMS_MAX, messageFor, rateLimitMessage } from '@/domain/messages';
import { TEAM_COPY } from '@/features/teams/lib';
import type { AppError } from '@/shared/api';

export const INVITE_COPY = {
  button: '팀에 초대',
  waiting: (teamName: string) => `초대 대기 중 · ${teamName}`,
  cancel: '초대 취소',
  /** 확인창 (초대 가능 팀 1개) */
  confirmTitle: (teamName: string) => `${teamName}에 초대할까요?`,
  accept: (nickname: string) => `${nickname} 님이 수락하면 팀원이 돼요.`,
  send: '초대',
  /** 팀 고르기 창 (2개 이상) */
  pickTitle: '어느 팀에 초대할까요?',
  pickMany: '여러 팀을 고를 수 있어요.',
  waitingRow: (teamName: string) => `${teamName} · 초대 대기 중`,
  sendMany: (n: number) => (n > 0 ? `${n}개 팀에 초대` : '초대'),
  pickNone: '초대할 팀을 골라 주세요.',
  pickTooMany: `한 번에 ${INVITE_TEAMS_MAX}개 팀까지 초대할 수 있어요.`,
  /** 모두 보냄 — 성공 토스트. 1개면 팀 관리와 같은 글자 */
  sentAll: (n: number) => (n === 1 ? TEAM_COPY.invited : `${n}개 팀에 초대를 보냈어요.`),
  /** 줄 결과 */
  rowSent: TEAM_COPY.invited,
  rowStopped: '보내지 못했어요.',
  /** 결과 줄 */
  someSent: (n: number) => `${n}개 팀에 초대를 보냈어요.`,
  someFailed: (n: number) => `${n}개 팀은 보내지 못했어요.`,
  noneSent: '고른 팀에 초대를 보내지 못했어요.',
  /** 회원 쪽 사정(INVITEE_NOT_FOUND) — 어느 팀이든 같다 */
  memberUnavailable: '지금은 초대할 수 없는 회원이에요.',
} as const;

type Refusal = { toast: string; row: string };
const same = (text: string): Refusal => ({ toast: text, row: text });
const teamGone = same(messageFor({ code: 'TEAM_GONE' }));

/**
 * 그 팀만 못 보낸 결과 — 다른 팀에는 보낼 수 있다(29-13 ④). toast = 확인창(팀 1개), row = 고르기 창 팀 줄.
 * '이미 초대함'만 줄 글자를 줄인다: 줄 아래 '…보냈어요.'만 남으면 이번에 보낸 것과 헷갈린다(29-13 ⑥)
 */
const REFUSALS: Partial<Record<AppError['code'], Refusal>> = {
  INVITATION_DUPLICATE: { toast: messageFor({ code: 'INVITATION_DUPLICATE' }), row: '이미 초대를 보낸 팀이에요.' },
  ALREADY_TEAM_MEMBER: same(TEAM_COPY.alreadyInTeam),
  // 추방 1년 안 · 그새 내가 나감 — 까닭은 밝히지 않는다
  FORBIDDEN: same('이 팀에 초대할 수 없어요.'),
  NOT_FOUND: teamGone,
  TEAM_GONE: teamGone,
};
export const refusalOf = (e: AppError): Refusal | undefined => REFUSALS[e.code];

/** 멈춘 까닭 — 빈도 제한 두 문장 또는 공용 문구(E-51 · E-52) */
export const stopReason = (e: AppError): string => (e.code === 'RATE_LIMITED' ? rateLimitMessage('inviteToTeam', e.retryAfterSeconds) : messageFor(e));

/** 결과 줄 (29-13 ⑥): counts = 몇 개 보냈는지(굵게), reason = 멈춘 까닭. 문장마다 나눠 준다 */
export type InviteSummary = { counts: readonly string[]; reason: readonly string[] };
export function inviteSummary(sent: number, failed: number, reason: string | null): InviteSummary {
  const counts = sent > 0 ? [INVITE_COPY.someSent(sent), INVITE_COPY.someFailed(failed)] : reason ? [] : [INVITE_COPY.noneSent];
  return { counts, reason: reason ? reason.split(/(?<=\.) /) : [] };
}
