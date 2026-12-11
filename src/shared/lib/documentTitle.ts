import { useEffect } from 'react';

export const APP_NAME = '잔디로그';

/** "{화면 이름} · 잔디로그". 이름이 없으면 서비스 이름만. */
export function formatDocumentTitle(title: string | null | undefined): string {
  const t = title?.trim();
  return t ? `${t} · ${APP_NAME}` : APP_NAME;
}

/**
 * 탭 제목 = 예외 상태 제목(있으면, 나중에 나온 것) ?? 화면 제목.
 * 예외 상태(FullState)는 화면 안쪽(자식)에 그려져 effect 순서로는 화면 제목에 덮이고, 상태가 풀려도 화면 제목이 돌아오지 않는다.
 * 그래서 둘을 따로 들고 있다가 매번 합쳐 쓴다 (화면정의서 3-2 "탭 제목도 …", QA 12-09 M8-1 · M8-2).
 */
let screenTitle: string | null | undefined;
const stateTitles: { title: string }[] = [];

function apply() {
  const top = stateTitles[stateTitles.length - 1];
  document.title = formatDocumentTitle(top ? top.title : screenTitle);
}

/** 화면마다 한 번 부른다. 데이터가 오기 전엔 null을 넘겨도 된다. */
export function useDocumentTitle(title: string | null | undefined): void {
  useEffect(() => {
    screenTitle = title;
    apply();
  }, [title]);
}

/** 예외 상태가 떠 있는 동안 탭 제목을 상태 이름으로 바꾼다. 사라지면 화면 제목으로 돌아간다. 빈 값이면 건드리지 않는다. */
export function useStateDocumentTitle(title: string | null | undefined): void {
  useEffect(() => {
    if (!title) return;
    const entry = { title };
    stateTitles.push(entry);
    apply();
    return () => {
      stateTitles.splice(stateTitles.indexOf(entry), 1);
      apply();
    };
  }, [title]);
}
