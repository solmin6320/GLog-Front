/**
 * 내 잔디를 보이는 화면(홈 · 내 프로필 · 이번 주 주간 활동)이 **화면마다 한 번** 부른다 (흐름문구 43-4 ~ 43-7).
 *
 *   const { announcement } = useGrassLive({ enabled: isOwn, asOf });
 *   …
 *   <VisuallyHidden aria-live 자리>{announcement}</VisuallyHidden>
 *
 * 화면이 할 일은 둘이다.
 * 1. 저절로 새로 받을 조회(HomeQuery · WeeklyQuery · ProfileQuery · ActivityLogQuery)에 `grassRefreshing`을 고른다.
 *    이 필드를 고른 조회만 묶음으로 다시 묻는다. 판정 이력 · 공지 · 팀 현황판 · 남의 활동 내역에는 넣지 않는다.
 *    오늘 날짜가 자정에 넘어가게 `clock { now currentWeekStart currentWeekEnd }`도 함께 고른다(43-15).
 * 2. enabled로 내 잔디를 보이는 때만 켠다(남의 프로필 · 지난 주는 false → 앱 전체의 가벼운 조회가 돈다).
 *
 * 그동안 가벼운 조회는 돌지 않고, 간격은 어느 쪽 답이든 마지막 답부터 이어서 센다.
 * asOf는 화면에 보이는 기준 시각 글자('오늘 오후 3시 12분 기준'). 들어온 뒤 첫 다시 조회로 바뀌면 한 번만 announcement가 찬다(43-7).
 */
import { useEffect, useRef, useState } from 'react';
import { useApolloClient } from '@apollo/client/react';
import { useAutoCheck } from '@/session';
import { createGrassLive, fetchLiveGrass, type GrassLive } from './grassLive';

export const grassAnnouncement = (asOf: string): string => `잔디를 새로 불러왔어요. ${asOf}이에요.`;

export function useGrassLive({ enabled, asOf = null }: { enabled: boolean; asOf?: string | null }): { announcement: string } {
  const client = useApolloClient();
  const autoCheck = useAutoCheck();
  const live = useRef<GrassLive | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const mine = createGrassLive({ fetchAll: () => fetchLiveGrass(client), answered: autoCheck.answered });
    live.current = mine;
    const giveBack = autoCheck.replace(mine.run);
    return () => {
      giveBack();
      mine.stop();
      live.current = null;
    };
  }, [enabled, client, autoCheck]);

  const [announcement, setAnnouncement] = useState('');
  const shown = useRef(asOf);
  useEffect(() => {
    if (asOf === shown.current) return;
    const before = shown.current;
    shown.current = asOf;
    // 기준 시각은 서버 답(바깥)이 바꾼다 — 첫 다시 조회의 답이면 한 번 읽힌다
    if (before && asOf && live.current?.takeEntryUpdate()) setAnnouncement(grassAnnouncement(asOf));
  }, [asOf]);

  return { announcement };
}
