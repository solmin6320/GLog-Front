import { useLayoutEffect, useSyncExternalStore } from 'react';

/**
 * 레포 보기(PR-03)가 경로 표시 · 드로어에 알리는 것 (흐름문구 41-2). 화면 코드는 lazy라 레이아웃이 직접 읽지 않고 여기를 거친다.
 * nickname: 레포 주인. 모르면 null(그 칸만 뺀다) · repo: 볼 수 있는 레포로 확인된 뒤에만. 없는 레포면 null(닉네임까지만 보인다)
 */
export type RepoCrumb = { nickname: string | null; repo: string | null };

let value: RepoCrumb = { nickname: null, repo: null };
const listeners = new Set<() => void>();

function set(patch: Partial<RepoCrumb>) {
  value = { ...value, ...patch };
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useMarkRepoOwner(nickname: string | null): void {
  useLayoutEffect(() => {
    set({ nickname });
    return () => set({ nickname: null });
  }, [nickname]);
}

export function useMarkRepoShown(repo: string | null): void {
  useLayoutEffect(() => {
    set({ repo });
    return () => set({ repo: null });
  }, [repo]);
}

export function useRepoCrumb(): RepoCrumb {
  return useSyncExternalStore(subscribe, () => value);
}
