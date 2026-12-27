import { useLayoutEffect, useSyncExternalStore } from 'react';

/**
 * 프로필 아래 화면(PR-03 레포 · PR-04 조직 · PR-05 프로젝트)이 경로 표시 · 드로어에 알리는 것 (흐름문구 41-2).
 * 화면 코드는 lazy라 레이아웃이 직접 읽지 않고 여기를 거친다. 모르는 칸은 null이고, 그 칸만 빠진다.
 * - nickname: 프로필 주인
 * - org: 마지막 칸 앞의 조직. 그 회원의 조직 목록에 있을 때만 — 조직 화면을 열 수 없으면 칸을 두지 않는다
 * - leaf: 마지막 칸(레포 이름 · 조직 아이디 · 프로젝트 제목). 볼 수 있는 것으로 확인된 뒤에만
 */
export type ProfileCrumb = { nickname: string | null; org: string | null; leaf: string | null };

let value: ProfileCrumb = { nickname: null, org: null, leaf: null };
const listeners = new Set<() => void>();

function set(patch: Partial<ProfileCrumb>) {
  value = { ...value, ...patch };
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

function useMark(key: keyof ProfileCrumb, name: string | null): void {
  useLayoutEffect(() => {
    set({ [key]: name });
    return () => set({ [key]: null });
  }, [key, name]);
}

export const useMarkCrumbOwner = (nickname: string | null): void => useMark('nickname', nickname);
export const useMarkCrumbOrg = (org: string | null): void => useMark('org', org);
export const useMarkCrumbLeaf = (leaf: string | null): void => useMark('leaf', leaf);

/** 그려져 있는 동안만 마지막 칸을 둔다 — 상태에 따라 갈리는 자리에서 쓴다 */
export function CrumbLeaf({ name }: { name: string }) {
  useMarkCrumbLeaf(name);
  return null;
}

export function useProfileCrumb(): ProfileCrumb {
  return useSyncExternalStore(subscribe, () => value);
}
