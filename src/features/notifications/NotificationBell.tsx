import { useId } from 'react';
import { Link, useLocation } from 'react-router';
import { paths } from '@/shared/lib/paths';
import { CountBadge, Icon, VisuallyHidden } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import { useLiveUnreadCount } from './live';
import s from './NotificationBell.module.css';

/**
 * 헤더의 종 (흐름문구 49-17 · 시각규격 37절 14-5). 누르면 알림 화면으로 간다. 펼치는 목록은 없다.
 * 숫자는 칸 위에 겹쳐 그려, 늦게 오거나 자릿수가 바뀌어도 헤더가 밀리지 않는다. 읽기는 이름 '알림'과 설명 '안 읽은 알림 N개'다.
 */
export function NotificationBell() {
  const count = useLiveUnreadCount() ?? 0;
  const here = useLocation().pathname.replace(/\/$/, '') === paths.notifications();
  const descId = useId();
  return (
    <>
      <Link to={paths.notifications()} className={cx(s.bell, here && s.here)} aria-current={here ? 'page' : undefined} aria-describedby={count > 0 ? descId : undefined}>
        <Icon name="bell" size={20} />
        <VisuallyHidden>알림</VisuallyHidden>
        {count > 0 ? (
          <span className={cx(s.count, count > 9 && s.two, count > 99 && s.many)}>
            <CountBadge count={count} />
          </span>
        ) : null}
        {here ? <span className={s.bar} aria-hidden="true" /> : null}
      </Link>
      {count > 0 ? (
        <span id={descId} hidden>
          안 읽은 알림 {count}개
        </span>
      ) : null}
    </>
  );
}
