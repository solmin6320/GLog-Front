import { memo, useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router';
import { messageTime, type ChatMessage, type ChatPerson, type TimelineItem } from '@/domain/chatMessages';
import { splitLinks } from '@/domain/chatText';
import { useProfilePath } from '@/features/posts/useProfilePath';
import { Avatar, Button, IconButton, LoadingDots, VisuallyHidden } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import { nameOf } from '../names';
import type { MessageEditor } from '../useMessageEdit';
import { isFocusLost, useHandOver } from '../useHandOver';
import { EditForm } from './EditForm';
import s from './chat.module.css';

export type RowActions = {
  onEdit(message: ChatMessage): void;
  onRemove(message: ChatMessage): void;
  onMenu(message: ChatMessage, anchor: HTMLElement): void;
  /** 초점이 있던 줄이 목록에서 빠진다 */
  onFocusedRowGone(key: string): void;
};

/** 본문 — 글자 그대로 그리고 주소만 링크로 바꾼다 (흐름문구 49-5). 목록에서는 고른 줄의 링크만 Tab으로 들어간다 */
function Body({ text, tabIndex }: { text: string; tabIndex: number }) {
  return splitLinks(text).map((part, i) =>
    part.kind === 'text' ? (
      part.text
    ) : (
      <a key={i} href={part.href} className={s.url} target="_blank" rel="noopener noreferrer" tabIndex={tabIndex}>
        {part.text}
        <VisuallyHidden>, 새 탭에서 열려요</VisuallyHidden>
      </a>
    ),
  );
}

/**
 * 메시지 한 줄 (흐름문구 49-5 · 시각규격 37절 7항). 보내는 중인 줄도 같은 부품이라 메시지로 바뀌어도 줄이 새로 생기지 않는다.
 * active = 지금 Tab으로 들어오는 줄. editor는 고치는 줄에만 준다.
 */
export const MessageRow = memo(function MessageRow({
  item,
  me,
  active,
  touch,
  menuOpen,
  removing,
  editor,
  actions,
}: {
  item: Extract<TimelineItem, { kind: 'message' | 'pending' }>;
  me: ChatPerson;
  active: boolean;
  touch: boolean;
  menuOpen: boolean;
  removing: boolean;
  editor: MessageEditor | null;
  actions: RowActions;
}) {
  const profilePath = useProfilePath();
  const rowRef = useHandOver<HTMLLIElement>(() => actions.onFocusedRowGone(item.key));

  // 고치던 칸이 닫히면 초점을 그 칸을 연 버튼으로
  const buttonRef = useRef<HTMLButtonElement>(null);
  const editing = editor !== null;
  const wasEditing = useRef(false);
  const giveBack = useRef(false);
  useLayoutEffect(() => {
    if (wasEditing.current && !editing && (giveBack.current || isFocusLost())) {
      (buttonRef.current ?? rowRef.current?.querySelector<HTMLElement>('[data-more]'))?.focus({ preventScroll: true });
    }
    wasEditing.current = editing;
    giveBack.current = false;
  }, [editing, rowRef]);

  const { continued } = item;
  const message = item.kind === 'message' ? item.message : null;
  const mine = item.kind === 'pending' || item.mine;
  const tab = active ? 0 : -1;

  if (message?.deleted) {
    return (
      <li ref={rowRef} data-row={item.key} tabIndex={tab} className={s.msg}>
        <span className={s.gutter} />
        <p className={cx(s.main, s.goneText)}>삭제된 메시지예요.</p>
      </li>
    );
  }

  const content = message ? message.content : item.kind === 'pending' ? item.pending.content : '';
  const author = message ? message.author : me;
  const name = message ? nameOf(message) : me.nickname;
  const time = messageTime(message ? message.createdAt : item.kind === 'pending' ? item.pending.createdAt : '');
  const edited = Boolean(message?.editedAt);
  const label = [name, mine ? '나' : null, time, content, edited ? '수정됨' : null].filter(Boolean).join(', ');

  return (
    <li
      ref={rowRef}
      data-row={item.key}
      tabIndex={tab}
      aria-label={label}
      className={cx(s.msg, mine && s.mine, continued && s.cont, item.kind === 'pending' && s.sending)}
    >
      <span className={s.gutter}>
        {continued ? (
          <span className={s.sideTime} aria-hidden="true">
            {time}
          </span>
        ) : (
          <Avatar name={name} imageUrl={author?.profileImageUrl} size={32} />
        )}
      </span>
      <div className={s.main}>
        {continued ? (
          <VisuallyHidden>
            {name}, {time}
          </VisuallyHidden>
        ) : (
          <div className={s.head}>
            {author ? (
              <Link to={profilePath(author.id)} className={s.name} tabIndex={tab}>
                {name}
              </Link>
            ) : (
              <span className={s.name}>{name}</span>
            )}
            {mine ? <span className={s.meta}>나</span> : null}
            <span className={s.meta}>
              {time}
              {edited ? ' (수정됨)' : null}
            </span>
          </div>
        )}
        {editor ? (
          <EditForm editor={editor} onClosed={() => (giveBack.current = true)} />
        ) : (
          <p className={s.text}>
            <Body text={content} tabIndex={tab} />
            {continued && edited ? <span className={s.meta}> (수정됨)</span> : null}
          </p>
        )}
        {item.kind === 'pending' && item.pending.slow ? (
          <span className={s.sendingNote}>
            보내는 중 <LoadingDots size="sm" />
          </span>
        ) : null}
      </div>
      {message && mine && !editing ? (
        touch ? (
          <IconButton
            data-more=""
            className={s.moreMine}
            size="sm"
            icon="more"
            label={`내 메시지 메뉴, ${time}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            tabIndex={tab}
            onClick={(e) => actions.onMenu(message, e.currentTarget)}
          />
        ) : (
          <span className={s.acts}>
            <Button ref={buttonRef} variant="outline" size="xs" tabIndex={tab} aria-label={`내 메시지 수정, ${time}`} onClick={() => actions.onEdit(message)}>
              수정
            </Button>
            <Button variant="danger" size="xs" tabIndex={tab} loading={removing} aria-label={`내 메시지 삭제, ${time}`} onClick={() => actions.onRemove(message)}>
              삭제
            </Button>
          </span>
        )
      ) : null}
    </li>
  );
});
