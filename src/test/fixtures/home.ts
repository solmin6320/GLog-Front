/**
 * 홈(CM-01) 픽스처 (F18). 공지는 백엔드 notice.graphqls NoticePage 모양 — 고정 공지가 위, 그 아래 최신순(서버 정렬).
 */
import { backend } from '../backend';
import { currentWeek, judgmentHistory, MEMBER_WARNINGS, NO_WARNINGS, warningHistory, weeklyActivity } from './activity';
import { installActivityLog } from './activityLog';

const notice = (id: string, title: string, createdAt: string, o: { isPinned?: boolean; systemKey?: 'GRASS_RULES' | 'REPO_COPYRIGHT' } = {}) => ({
  id,
  title,
  content: `${title} 본문`,
  isPinned: o.isPinned ?? false,
  isSystem: !!o.systemKey,
  systemKey: o.systemKey ?? null,
  createdAt,
  updatedAt: null,
});

/** 잔디 인정 규칙(시스템 · 고정) → 정기 모임 → 스터디 모집 → 오래된 공지 (홈은 앞 3건만) */
export const NOTICES = [
  notice('2', '잔디 인정 규칙 안내', '2026-09-01T09:00:00+09:00', { isPinned: true, systemKey: 'GRASS_RULES' }),
  notice('4', '10월 정기 모임은 10/8(목) 저녁 7시예요', '2026-09-29T18:00:00+09:00'),
  notice('3', '2학기 스터디 팀 모집', '2026-09-15T12:00:00+09:00'),
  notice('1', '잔디로그를 시작해요', '2026-08-20T10:00:00+09:00'),
];

/** 레포 보기와 저작권(시스템 · 고정). 잔디 인정 규칙보다 나중에 생겨 서버 목록에서 맨 위에 온다 */
export const COPYRIGHT_NOTICE = notice('5', '레포 보기와 저작권', '2026-09-20T09:00:00+09:00', { isPinned: true, systemKey: 'REPO_COPYRIGHT' });

/** systemNotice(key) — 고정 공지 하나. 없으면 null */
export const systemNotice = ({ key }: Record<string, unknown>) => [COPYRIGHT_NOTICE, ...NOTICES].find((n) => n.systemKey === key) ?? null;

export const noticePage = (items = NOTICES) => ({ items, nextCursor: null });

/** 팀 하나 (세션 hasTeam · 프로필 현황판 링크용) */
export const myTeam = (id = '1', isLeader = true) => ({
  id,
  name: '사이드 프로젝트 A팀',
  isPublic: true,
  isLeader,
  memberCount: 4,
});

export const invitations = (n: number) => ({ items: Array.from({ length: n }, (_, i) => ({ id: String(i + 1) })), nextCursor: null });

/** 한동관 홈 한 벌: 팀 1개 · 받은 초대 2건 · 이번 주 · 경고 1/3(연속 통과 1) · 공지 */
export function installHome() {
  backend
    .on('myTeams', [myTeam()])
    .on('receivedTeamInvitations', invitations(2))
    .on('myWeeklyActivity', weeklyActivity())
    .on('myJudgmentHistory', judgmentHistory())
    .on('myWarningSummary', MEMBER_WARNINGS)
    .on('myWarningHistory', warningHistory())
    .on('notices', noticePage())
    .on('systemNotice', systemNotice);
  // ⑥ 활동 내역 (흐름문구 28절) — 이번 주 값은 위 myWeeklyActivity와 같다
  installActivityLog();
}

/**
 * 서연 — 이번 주 수요일에 마지막 팀을 잃은 회원 (Q-04 조합 B, 디자인_흐름문구 19-2).
 * 이번 주 inTeam=true(그 주에 하루라도 소속, 백엔드 PM 2026-12-10 새 뜻) · myTeams 0개(지금 소속 없음).
 * 이번 주 판정 대상이라 홈 ②③④가 그대로 있고 경고도 1회 남아 있다(자진 탈퇴는 경고 유지). 페르소나는 noteam(서연)을 그대로 쓴다.
 */
export function installTeamLost(current = currentWeek()) {
  installHome();
  backend
    .on('myTeams', [])
    .on('receivedTeamInvitations', invitations(0))
    .on('myWeeklyActivity', weeklyActivity({ ...current, inTeam: true }));
}

/** 서연 — 이번 주 내내 팀이 없는 회원 (Q-04 조합 C). 이번 주 inTeam=false · myTeams 0개 */
export function installTeamless() {
  installHome();
  backend
    .on('myTeams', [])
    .on('receivedTeamInvitations', invitations(0))
    .on('myWeeklyActivity', weeklyActivity(currentWeek({ inTeam: false, passExpected: null })))
    .on('myWarningSummary', NO_WARNINGS);
}
