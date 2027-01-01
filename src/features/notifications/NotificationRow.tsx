import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { notificationPath, type AppNotification } from '@/domain/notifications';
import { CHAT_FILE_MSG } from '@/domain/messages';
import { formatDateTime } from '@/shared/lib/format';
import { Avatar, Icon, VisuallyHidden } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import s from './notifications.module.css';

const UNKNOWN = '알 수 없는 회원';
const DID = { CHANNEL_MESSAGE: '메시지를 보냈어요.', MENTION: '나를 불렀어요.', THREAD_REPLY: '답글을 달았어요.' } as const;

/** 첫 줄 — 닉네임만 줄어들고 뒤 문장은 늘 다 보인다 */
function First({ n }: { n: AppNotification }): ReactNode {
  if (!n.accessible) return '볼 수 없는 알림이에요.';
  if (n.type === 'BOT') return '이슈 소식이 왔어요.';
  if (n.type === 'TEAM_LEADER_ASSIGNED') return <span className={s.wrap}>{n.teamName} 팀장이 됐어요.</span>;
  if (!n.actor) return `${UNKNOWN}이 ${DID[n.type]}`;
  return (
    <>
      <span className={s.name}>{n.actor.nickname}</span>
      <span className={s.did}>님이 {DID[n.type]}</span>
    </>
  );
}

function Mark({ n }: { n: AppNotification }) {
  if (!n.accessible)
    return (
      <span className={cx(s.mark, s.locked)}>
        <Icon name="lock" size={16} />
      </span>
    );
  if (n.type === 'BOT')
    return (
      <span className={s.mark}>
        <Icon name="github" size={18} />
      </span>
    );
  if (n.type === 'TEAM_LEADER_ASSIGNED') return <Avatar name={n.teamName ?? ''} size={32} shape="square" />;
  return <Avatar name={n.actor?.nickname ?? UNKNOWN} imageUrl={n.actor?.profileImageUrl} size={32} />;
}

/** 둘째 줄. 팀장이 된 알림에는 없다 */
function whereOf(n: AppNotification): string | null {
  if (!n.accessible) return '지금 그 팀의 팀원이 아니에요.';
  if (n.type === 'TEAM_LEADER_ASSIGNED') return null;
  return `${n.teamName} · ${n.channelName ?? '삭제된 채널'}`;
}

/**
 * 알림 한 줄 (흐름문구 49-17 · 시각규격 37절 14-6). 누르면 읽음으로 바꾸고 바로 간다. 볼 수 없는 알림은 누를 수 없다.
 * 안 읽음은 점 · 굵기와 화면 읽기의 '안 읽음'으로 함께 알린다. 시각의 자리는 폭마다 달라 두 곳에 두고 하나만 보인다.
 */
export function NotificationRow({ n, onOpen }: { n: AppNotification; onOpen(id: string): void }) {
  const to = notificationPath(n);
  const where = whereOf(n);
  // 팀장이 된 알림에는 서버가 첫 줄과 같은 말('팀장이 됐어요')을 미리보기로 준다 — 보이지 않는다(49-17)
  // 빈 글자면 사진이나 파일만 보낸 메시지다 — 어느 쪽인지는 알림에 없다(49-22)
  const preview = n.accessible && n.type !== 'TEAM_LEADER_ASSIGNED' ? (n.preview === '' ? CHAT_FILE_MSG.previewEmpty : n.preview) : null;
  const time = <time dateTime={n.createdAt}>{formatDateTime(n.createdAt)}</time>;
  const inner = (
    <>
      <span className={s.dot} aria-hidden="true" />
      <Mark n={n} />
      <span className={s.text}>
        <span className={s.first}>
          {n.read ? null : <VisuallyHidden>안 읽음, </VisuallyHidden>}
          <First n={n} />
        </span>
        <span className={s.second}>
          <span className={cx(s.where, !n.accessible && s.whole)}>{where}</span>
          <span className={s.timeBelow}>{time}</span>
        </span>
        {preview ? <span className={s.preview}>{preview}</span> : null}
      </span>
      <span className={s.timeSide}>{time}</span>
    </>
  );
  return (
    <li className={cx(s.item, !n.read && s.unread)}>
      {to ? (
        <Link
          to={to}
          className={cx(s.row, s.link)}
          onClick={() => {
            if (!n.read) onOpen(n.id);
          }}
        >
          {inner}
        </Link>
      ) : (
        <div className={s.row}>{inner}</div>
      )}
    </li>
  );
}
