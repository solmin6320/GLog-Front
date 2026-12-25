/**
 * 잔디 [새로고침] 처리 (흐름문구 27-3 · 27-7). 홈 · 내 프로필이 같은 훅을 쓴다(동일성 ①).
 *
 * | 결과 | 토스트 | 다시 조회 |
 * | 성공 | success '잔디를 다시 불러왔어요.' — 다시 조회가 끝난 뒤 | 27-7 목록 모두 (기다린다) |
 * | TOO_SOON | info {사유 문장} {남은 때} | 없음 |
 * | FETCH_FAILED | error '… 10분 뒤에 다시 눌러 주세요.' | 없음 (B3) |
 * | IDENTITY_MISMATCH | error E-08 문구 — 바로 | grassStatus를 담은 조회 (기다리지 않는다) |
 * | NETWORK · INTERNAL 등 | error 공통 문구(messageFor) | 없음 |
 * | UNAUTHENTICATED · ACCOUNT_SUSPENDED | 없음 — 링크 · 세션이 처리 (useAction과 같다) | 없음 |
 *
 * 다시 조회: 지금 열린 화면(활성 조회)만 바로 다시 부른다. 열려 있지 않은 화면은 기본 fetchPolicy
 * 'cache-and-network'(shared/api/client.ts)라 다음에 열 때 서버에서 새 값을 받는다.
 * 저절로 하는 다시 조회(grassLive)는 누른 동안 그치고, 성공하면 끝 · 실패하면 남은 횟수로 잇는다(43-6).
 */
import { useCallback, useRef, useState } from 'react';
import { useApolloClient, useMutation } from '@apollo/client/react';
import type { ApolloClient } from '@apollo/client';
import { GRASS_REFRESH_COPY, tooSoonMessage } from '@/domain/grassRefresh';
import { messageFor } from '@/domain/messages';
import { normalizeError } from '@/shared/api';
import { useToast } from '@/shared/ui';
import { GRASS_QUERY_NAMES, GrassRefreshMutation } from './api';
import { grassManualRefresh } from './grassLive';

/** 열린 화면 중 내 잔디 · grassStatus를 담은 조회만 다시 부른다 (27-7). 'active' 전부가 아니라 이름으로 거른다 */
export function refetchGrassQueries(client: ApolloClient): Promise<unknown> {
  return client.refetchQueries({
    include: 'active',
    onQueryUpdated: (oq) => (GRASS_QUERY_NAMES.has(oq.queryName ?? '') ? oq.refetch() : false),
  });
}

export function useGrassRefresh(): { run: () => Promise<void>; pending: boolean } {
  const client = useApolloClient();
  const toast = useToast();
  const [mutate] = useMutation(GrassRefreshMutation);
  const [pending, setPending] = useState(false);
  // 같은 틱에 두 번 눌려도 한 번만 보낸다 (disabled가 그려지기 전)
  const busy = useRef(false);

  const run = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    grassManualRefresh.begin();
    let done = false;
    try {
      await mutate();
      done = true;
      // 다시 조회가 실패해도 성공 토스트는 띄운다 — 서버는 새 값을 가졌다. 그 조회의 오류는 그 화면이 처리한다(27-3)
      await refetchGrassQueries(client).catch(() => undefined);
      toast.success(GRASS_REFRESH_COPY.success);
    } catch (err) {
      const e = normalizeError(err);
      switch (e.code) {
        case 'GRASS_REFRESH_TOO_SOON':
          // '{시각}부터'는 누른 때 + 남은 초 (27-4 · 1-7과 같은 추정). KST로 읽어 브라우저 시간대와 무관하다
          toast.info(tooSoonMessage(e.reason, e.retryAfterSeconds, Date.now()));
          break;
        case 'GRASS_FETCH_FAILED':
          toast.error(GRASS_REFRESH_COPY.fetchFailed);
          break;
        case 'GRASS_IDENTITY_MISMATCH':
          // 토스트는 다시 조회를 기다리지 않는다 — 글자가 그 결과와 상관없이 맞다(27-3)
          toast.error(GRASS_REFRESH_COPY.identityMismatch);
          void refetchGrassQueries(client).catch(() => undefined);
          break;
        case 'UNAUTHENTICATED':
        case 'ACCOUNT_SUSPENDED':
          break;
        default:
          toast.error(messageFor(e));
      }
    } finally {
      grassManualRefresh.end(done);
      busy.current = false;
      setPending(false);
    }
  }, [client, mutate, toast]);

  return { run, pending };
}
