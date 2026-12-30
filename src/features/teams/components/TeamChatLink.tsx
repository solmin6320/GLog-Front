import { useId } from 'react';
import { paths } from '@/shared/lib/paths';
import { CountBadge, Icon, LinkButton } from '@/shared/ui';

/**
 * 팀 채팅으로 들어가는 버튼 (흐름문구 49-4 · 시각규격 37절 2항) — 팀 현황판 [팀 채팅], 내 팀 카드 [채팅].
 * unread = useChatUnread()의 그 팀 값. 없으면(0 · 받지 못함) 숫자도 설명도 없다.
 * 숫자는 이름이 아니라 설명으로 읽고, 100부터도 센 수를 그대로 읽는다.
 */
export function TeamChatLink({
  teamId,
  unread,
  children,
  size,
  className,
  'aria-label': ariaLabel,
}: {
  teamId: string;
  unread: number | undefined;
  children: string;
  size?: 'sm' | 'md';
  className?: string;
  'aria-label'?: string;
}) {
  const descId = useId();
  return (
    <>
      <LinkButton
        to={paths.teamChat(teamId)}
        variant="outline"
        size={size}
        className={className}
        aria-label={ariaLabel}
        aria-describedby={unread ? descId : undefined}
      >
        <Icon name="chat" size={16} />
        {children}
        <CountBadge count={unread} />
      </LinkButton>
      {unread ? (
        <span id={descId} hidden>
          안 읽은 메시지 {unread}개
        </span>
      ) : null}
    </>
  );
}
