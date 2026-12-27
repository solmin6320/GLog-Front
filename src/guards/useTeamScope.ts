import { createContext, useContext } from 'react';

/** 팀장이 나가면 이어받을 사람 (흐름문구 30-2) */
export type NextLeader = { id: string; nickname: string; githubLogin: string; profileImageUrl?: string | null };

export type TeamScopeTeam = {
  id: string;
  name: string;
  isPublic: boolean;
  /** 팀 소개. 없으면 null (TM-05 h1 아래 줄, 흐름문구 25-2 ⑥) */
  description: string | null;
  /** 팀 이미지 주소. 없으면 null — 첫 글자로 보인다 (흐름문구 47-3) */
  imageUrl: string | null;
  /** null = 팀원이 아니다(관리자이거나, 공개 팀을 보는 회원) */
  viewerRole: 'LEADER' | 'MEMBER' | null;
  memberCount: number;
  /** 팀장 · 관리자에게만 값. 이어받을 사람이 없으면 null */
  nextLeader: NextLeader | null;
};

export type TeamScopeValue = { team: TeamScopeTeam; refetch(): void };

export const TeamScopeContext = createContext<TeamScopeValue | null>(null);

/** `/teams/:teamId/**` 아래에서만. TeamScope가 팀을 받은 뒤에만 그리므로 항상 값이 있다. */
export function useTeamScope(): TeamScopeValue {
  const v = useContext(TeamScopeContext);
  if (!v) throw new Error('useTeamScope는 TeamScope 라우트 아래에서만 쓸 수 있어요.');
  return v;
}
