/** AD-01 회원 관리의 타입 · 문구 (흐름문구 40-2 ~ 40-4) */
import type { AdminMembersQueryQuery, MemberStatus } from '@/gql/graphql';
import type { AdminMemberStatusParam } from '@/shared/lib/paths';

export type MemberRow = AdminMembersQueryQuery['adminMembers']['nodes'][number];

/** 정지 사유 — 앞뒤 빈 칸을 뺀 뒤 1~500자 (member-admin.graphqls suspendMember) */
export const SUSPEND_REASON_MAX = 500;

/** 주소의 status → 서버 값. 전체는 보내지 않는다 */
export const STATUS_FILTER: Record<AdminMemberStatusParam, MemberStatus | null> = { all: null, active: 'ACTIVE', suspended: 'SUSPENDED' };

export const STATUS_OPTIONS: { value: AdminMemberStatusParam; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'active', label: '이용 중' },
  { value: 'suspended', label: '이용 정지' },
];

export const COPY = {
  title: '회원 관리',
  searchLabel: '회원 검색',
  searchPlaceholder: '닉네임 또는 GitHub 아이디',
  tableCaption: '회원 목록',
  active: '이용 중',
  admin: '관리자',
  since: (at: string) => `${at}부터`,
  reason: (text: string) => `사유: ${text}`,
  emptySearch: '검색 결과가 없어요. 다른 말로 찾아보세요.',
  emptySuspended: '이용 정지한 회원이 없어요.',
  reasonLabel: '정지 사유',
  suspend: {
    action: '정지',
    label: (nickname: string) => `정지: ${nickname}`,
    title: (nickname: string) => `${nickname}님의 이용을 정지할까요?`,
    facts: [
      '바로 이용할 수 없게 되고, 관리자가 풀 때까지 이어져요.',
      '이번 주부터 정지를 푼 주까지는 판정하지 않아요.',
      // 명단에 팀장인지가 오지 않아 늘 보인다
      '팀장인 팀은 가장 먼저 들어온 팀원이 이어받아요.',
    ],
    reasonHint: '정지된 회원에게 이 사유가 그대로 보여요.',
    done: '이용을 정지했어요.',
  },
  unsuspend: {
    action: '정지 해제',
    label: (nickname: string) => `정지 해제: ${nickname}`,
    title: (nickname: string) => `${nickname}님의 정지를 풀까요?`,
    facts: ['바로 다시 이용할 수 있어요.', '이번 주는 판정하지 않고, 다음 주부터 판정해요.', '다른 팀원에게 넘어간 팀장은 되돌리지 않아요.'],
    done: '정지를 풀었어요.',
  },
  promote: {
    action: '관리자로 지정',
    label: (nickname: string) => `관리자로 지정: ${nickname}`,
    title: (nickname: string) => `${nickname}님을 관리자로 지정할까요?`,
    facts: ['회원 · 경고 · 면제 · 공지 · 게시물을 관리할 수 있어요.', '지정하면 이 화면에서 되돌릴 수 없어요.'],
    done: '관리자로 지정했어요.',
  },
} as const;
