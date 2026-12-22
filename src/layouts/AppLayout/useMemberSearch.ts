import { useEffect, useState } from 'react';
import { skipToken, useQuery } from '@apollo/client/react';
import type { HeaderMemberSearchQueryQuery } from '@/gql/graphql';
import { codePointLength } from '@/shared/lib/inputText';
import { SEARCH_MIN } from '@/shared/lib/paths';
import { trimBlank } from '@/shared/lib/validators';
import { HeaderMemberSearchQuery } from './api';

export type FoundMember = HeaderMemberSearchQueryQuery['searchMembers'][number];

export type MemberSearch = {
  /** idle = 묻지 않음(회원 자리 없음) · loading = 300ms 쉼과 요청 중 */
  status: 'idle' | 'loading' | 'found' | 'none' | 'error';
  members: readonly FoundMember[];
  /** 입력이 멈춘 뒤인가 — 숨김 알림은 멈춘 뒤에만 읽는다(치는 동안 캐시 결과마다 떠들지 않게) */
  settled: boolean;
};

/** 입력이 이만큼 멈추면 묻는다 (흐름문구 29-2 ①) */
export const MEMBER_SEARCH_DELAY_MS = 300;

const NO_MEMBERS: readonly FoundMember[] = [];

/**
 * 회원 검색어 — 앞뒤 빈 칸과 맨 앞 '@' 하나를 뗀 값. 2자가 안 되면 빈 문자열(묻지 않는다).
 * 글자 수는 서버(MemberSearchService)처럼 코드포인트로 센다. 이모지 하나를 2자로 보내면 INVALID_INPUT이 된다
 */
export function memberTermOf(value: string): string {
  const trimmed = trimBlank(value);
  const term = trimmed.startsWith('@') ? trimBlank(trimmed.slice(1)) : trimmed;
  return codePointLength(term) >= SEARCH_MIN ? term : '';
}

/** 서버도 맨 앞 '@' 하나를 뗀다 — 떼고도 '@'로 시작하는 검색어(예: '@@ab')는 하나를 되붙여 같은 글자를 찾게 한다 */
const toQuery = (term: string) => (term.startsWith('@') ? `@${term}` : term);

/**
 * 헤더 회원 검색 (흐름문구 29-2 ① · ④). 보이는 회원은 언제나 지금 검색어의 결과다:
 * 검색어가 바뀌면 앞 결과를 바로 지우고, 늦게 온 앞 응답은 변수가 달라 쓰이지 않는다.
 * 같은 검색어를 다시 치면 캐시 결과를 쉬지 않고 바로 보이고, 쉰 뒤 뒤에서 새로 받는다(앱 기본 cache-and-network).
 */
export function useMemberSearch(value: string): MemberSearch {
  const term = memberTermOf(value);
  const [asked, setAsked] = useState('');
  // 검색어가 바뀌면 물었던 검색어를 버린다 — 곧바로 되돌려 쳐도 다시 쉬고 다시 묻는다(오류 뒤 '다시 치면 다시 묻는다')
  const [prevTerm, setPrevTerm] = useState(term);
  if (term !== prevTerm) {
    setPrevTerm(term);
    setAsked('');
  }
  useEffect(() => {
    if (!term) return;
    const timer = setTimeout(() => setAsked(term), MEMBER_SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [term]);

  const settled = term !== '' && asked === term;
  const variables = { query: toQuery(term) };
  const { data, error, client } = useQuery(HeaderMemberSearchQuery, settled ? { variables } : skipToken);

  if (!term) return { status: 'idle', members: NO_MEMBERS, settled: false };
  const members = (settled ? data : client.readQuery({ query: HeaderMemberSearchQuery, variables }))?.searchMembers;
  if (members) return { status: members.length > 0 ? 'found' : 'none', members, settled };
  return { status: settled && error ? 'error' : 'loading', members: NO_MEMBERS, settled };
}
