import { useEffect, useLayoutEffect, useRef } from 'react';
import type { MentionOption } from '@/domain/chatMentions';
import { Avatar, Icon, Kbd } from '@/shared/ui';
import s from './chat.module.css';

/** 목록의 최대 높이 — 메시지 한 줄(44)은 남긴다. 낮은 화면에서도 두 줄 반은 보인다 (시각규격 37절 14-4) */
const maxHeight = (area: number) => Math.min(252, Math.max(116, area - 44));

/** 팀원 고르기의 줄들 (시각규격 37절 14-4). 초점은 입력칸에 있고 고른 줄만 표시한다. 여는 때와 고르기는 useMentionPicker가 정한다 */
export function MentionOptions({
  id,
  options,
  active,
  touch,
  onActive,
  onChoose,
}: {
  id: string;
  options: readonly MentionOption[];
  active: number;
  touch: boolean;
  onActive: (at: number) => void;
  onChoose: (option: MentionOption) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // 묶음(dock) 바로 앞이 메시지 자리다. 키보드가 열려 낮아지면 다시 잰다
  useLayoutEffect(() => {
    const el = ref.current!;
    const area = el.parentElement?.previousElementSibling;
    if (!area) return;
    const fit = () => el.style.setProperty('--picker-max', `${maxHeight(area.clientHeight)}px`);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(area);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const row = ref.current?.children[active];
    row?.scrollIntoView({ block: 'nearest' });
  }, [active, options.length]);

  return (
    <div
      ref={ref}
      role="listbox"
      id={`${id}-list`}
      aria-label="팀원 고르기"
      className={s.picker}
      // 누를 때 입력칸의 초점을 가져가지 않는다 — 손가락 기기에서 키보드가 닫히지 않는다
      onMouseDown={(e) => e.preventDefault()}
    >
      {options.map((o, i) => (
        <div
          key={o.kind === 'all' ? 'all' : o.person.id}
          id={`${id}-${i}`}
          role="option"
          aria-selected={i === active}
          className={s.person}
          // 목록이 마우스 아래에 열리거나 스크롤된 것은 고른 것이 아니다
          onMouseMove={(e) => (e.movementX || e.movementY) && i !== active && onActive(i)}
          onClick={() => onChoose(o)}
        >
          {o.kind === 'all' ? (
            <span className={s.everyone}>
              <Icon name="users" size={16} />
            </span>
          ) : (
            <Avatar name={o.person.nickname} imageUrl={o.person.profileImageUrl} size={28} />
          )}
          <span className={s.personName}>{o.kind === 'all' ? '전체' : o.person.nickname}</span>
          <span className={s.personSub}>{o.kind === 'all' ? '팀원 모두에게 알려요.' : `@${o.person.githubLogin}`}</span>
          {i === active && !touch ? (
            <span className={s.personKey} aria-hidden="true">
              <Kbd>
                <Icon name="enter" size={12} />
              </Kbd>
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}
