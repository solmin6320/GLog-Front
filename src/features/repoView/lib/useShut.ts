import { useApolloClient } from '@apollo/client/react';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { forgetRepository } from '@/shared/api/github';

/**
 * 읽는 중에 볼 수 없게 됐다 (흐름문구 41-21 ⑤). 받아 둔 것을 버려 뒤로 가도 다시 보이지 않게 하고, 맨 위의 새 제목을 알린다.
 * 커서가 본문에 있었으면 제목으로 옮긴다. 아니면 옮기지 않고 돌려준 글을 읽는 자리에 넣는다
 */
export function useShut(box: RefObject<HTMLElement | null>, shut: { nameWithOwner: string | null; variables: { memberId: string; name: string } } | null) {
  const client = useApolloClient();
  const inside = useRef(false);
  const [announcement, setAnnouncement] = useState('');
  const latest = useRef(shut);
  useEffect(() => {
    latest.current = shut;
  });
  const isShut = shut !== null;
  useEffect(() => {
    const now = latest.current;
    if (!isShut || !now) return;
    if (now.nameWithOwner) forgetRepository(now.nameWithOwner);
    for (const fieldName of ['repositoryView', 'repositoryInfo']) client.cache.evict({ id: 'ROOT_QUERY', fieldName, args: now.variables });
    window.scrollTo(0, 0);
    const moves = inside.current && document.activeElement === document.body;
    // 상태 화면의 제목은 앞 화면의 제목이 없어진 것을 본 뒤 h2에서 h1로 바뀐다. 그 뒤에 옮긴다
    const timer = setTimeout(() => {
      const title = box.current?.querySelector<HTMLElement>('h1, h2');
      if (!title) return;
      if (!moves) return setAnnouncement(title.textContent);
      title.tabIndex = -1;
      title.style.outline = 'none';
      title.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(timer);
  }, [isShut, client, box]);
  return {
    announcement,
    /** 본문의 상자에 단다. React는 화면을 고치는 동안의 blur를 듣지 않아, 커서가 있던 것이 없어진 때는 inside가 남는다 */
    watchFocus: { onFocus: () => void (inside.current = true), onBlur: () => void (inside.current = false) },
  };
}
