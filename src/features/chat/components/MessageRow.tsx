import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router';
import { messageTime, type ChatMessage, type ChatPerson, type TimelineItem } from '@/domain/chatMessages';
import { splitBody, type BodyPart } from '@/domain/chatMentions';
import { spokenFiles } from '@/domain/chatFiles';
import { splitLinks } from '@/domain/chatText';
import { useProfilePath } from '@/features/posts/useProfilePath';
import { formatDateTime } from '@/shared/lib/format';
import { Avatar, Button, ExternalLinkButton, Icon, IconButton, LoadingDots, VisuallyHidden } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import { nameOf, whose } from '../names';
import type { Flash } from '../useFlash';
import type { MessageEditor } from '../useMessageEdit';
import { isFocusLost, useHandOver } from '../useHandOver';
import { EditForm } from './EditForm';
import { MessageFiles, PendingFiles, type FileActions } from './MessageFiles';
import s from './chat.module.css';

export type RowActions = {
  /** 답글을 연다. 답글 칸 안의 줄에는 없다 */
  onReply?(message: ChatMessage): void;
  onEdit(message: ChatMessage): void;
  onRemove(message: ChatMessage): void;
  onMenu(message: ChatMessage, anchor: HTMLElement): void;
  files: FileActions;
  /** 초점이 있던 줄이 목록에서 빠진다 */
  onFocusedRowGone(key: string): void;
};

/** 본문 — 글자 그대로 그리고 주소는 링크로, 부른 글자는 강조로 바꾼다 (흐름문구 49-5 · 49-16). 목록에서는 고른 줄의 링크만 Tab으로 들어간다 */
function Body({ parts, tabIndex }: { parts: readonly BodyPart[]; tabIndex: number }) {
  return parts.map((part, i) =>
    part.kind === 'text' ? (
      part.text
    ) : part.kind !== 'link' ? (
      <span key={i} className={part.kind === 'me' ? s.atMe : s.at}>
        {part.text}
      </span>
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
 * active = 지금 Tab으로 들어오는 줄. editor는 고치는 줄에만 준다. flash = 알림을 눌러 온 메시지(49-19)
 */
export const MessageRow = memo(function MessageRow({
  item,
  me,
  active,
  touch,
  menuOpen,
  removing,
  editor,
  threadOpen = false,
  flash = null,
  downloading,
  actions,
}: {
  item: Extract<TimelineItem, { kind: 'message' | 'pending' }>;
  me: ChatPerson;
  active: boolean;
  touch: boolean;
  menuOpen: boolean;
  removing: boolean;
  editor: MessageEditor | null;
  /** 이 메시지의 답글이 열려 있다 */
  threadOpen?: boolean;
  flash?: Flash['phase'] | null;
  /** 내려받는 중인 첨부 */
  downloading: ReadonlySet<string>;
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

  const { onReply } = actions;
  const replies =
    message && onReply && message.replyCount > 0 ? (
      <span className={s.replies}>
        <Button
          variant="outline"
          size="xs"
          icon="chat"
          className={cx(s.repliesBtn, threadOpen && s.repliesOn)}
          tabIndex={tab}
          data-replies={message.id}
          aria-expanded={threadOpen}
          onClick={() => onReply(message)}
        >
          <span>
            <b>답글 {message.replyCount}개</b>
            {message.lastReplyAt ? ` · 마지막 ${formatDateTime(message.lastReplyAt)}` : null}
          </span>
        </Button>
      </span>
    ) : null;
  const lit = flash === 'on' ? s.flash : flash === 'out' ? s.flashOut : null;
  const content = message ? message.content : item.kind === 'pending' ? item.pending.content : '';
  const parts = useMemo(() => (message ? message.bot ? splitLinks(content) : splitBody(message, me.id) : splitLinks(content)), [message, content, me.id]);

  if (message?.deleted) {
    return (
      <li ref={rowRef} data-row={item.key} data-message={message.id} tabIndex={tab} className={cx(s.msg, lit)}>
        <span className={s.gutter} />
        <div className={s.main}>
          <p className={s.goneText}>삭제된 메시지예요.</p>
          {replies}
        </div>
      </li>
    );
  }

  const author = message ? message.author : me;
  const name = message ? nameOf(message) : me.nickname;
  const time = messageTime(message ? message.createdAt : item.kind === 'pending' ? item.pending.createdAt : '');
  const edited = Boolean(message?.editedAt);
  const bot = message?.bot ?? null;
  const spoken = spokenFiles(message ? message.attachments : item.kind === 'pending' ? item.pending.attachments : []);
  const label = [name, bot ? '이슈 소식' : mine ? '나' : null, time, parts.some((p) => p.kind === 'me') ? '나를 부름' : null, content, spoken, edited ? '수정됨' : null].filter(Boolean).join(', ');

  return (
    <li
      ref={rowRef}
      data-row={item.key}
      data-message={message?.id}
      tabIndex={tab}
      aria-label={label}
      className={cx(s.msg, mine && s.mine, continued && s.cont, item.kind === 'pending' && s.sending, lit)}
    >
      <span className={s.gutter}>
        {continued ? (
          <span className={s.sideTime} aria-hidden="true">
            {time}
          </span>
        ) : bot ? (
          <span className={s.botMark}>
            <Icon name="github" size={18} />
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
            {bot ? <span className={s.tag}>이슈 소식</span> : null}
            {mine ? <span className={s.meta}>나</span> : null}
            <span className={s.meta}>
              {time}
              {edited ? ' (수정됨)' : null}
            </span>
          </div>
        )}
        {editor ? (
          <EditForm editor={editor} onClosed={() => (giveBack.current = true)} />
        ) : content || (continued && edited) ? (
          <p className={s.text}>
            <Body parts={parts} tabIndex={tab} />
            {continued && edited ? <span className={s.meta}> (수정됨)</span> : null}
          </p>
        ) : null}
        {message?.attachments.length ? <MessageFiles message={message} tabIndex={tab} busy={downloading} actions={actions.files} /> : null}
        {item.kind === 'pending' && item.pending.attachments.length ? <PendingFiles attachments={item.pending.attachments} /> : null}
        {bot?.issueUrl ? (
          <ExternalLinkButton href={bot.issueUrl} size="xs" className={s.issue} tabIndex={tab}>
            이슈 보기
          </ExternalLinkButton>
        ) : null}
        {item.kind === 'pending' && item.pending.slow ? (
          <span className={s.sendingNote}>
            보내는 중 <LoadingDots size="sm" />
          </span>
        ) : null}
        {replies}
      </div>
      {message && (mine || onReply) && !editing ? (
        touch ? (
          <IconButton
            data-more=""
            className={s.moreMine}
            size="sm"
            icon="more"
            label={`${whose(message, me.id)} 메시지 메뉴, ${time}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            tabIndex={tab}
            onClick={(e) => actions.onMenu(message, e.currentTarget)}
          />
        ) : (
          <span className={s.acts}>
            {onReply ? (
              <Button variant="outline" size="xs" tabIndex={tab} aria-label={`${whose(message, me.id)} 메시지에 답글, ${time}`} onClick={() => onReply(message)}>
                답글
              </Button>
            ) : null}
            {mine ? (
              <>
                <Button ref={buttonRef} variant="outline" size="xs" tabIndex={tab} aria-label={`내 메시지 수정, ${time}`} onClick={() => actions.onEdit(message)}>
                  수정
                </Button>
                <Button variant="danger" size="xs" tabIndex={tab} loading={removing} aria-label={`내 메시지 삭제, ${time}`} onClick={() => actions.onRemove(message)}>
                  삭제
                </Button>
              </>
            ) : null}
          </span>
        )
      ) : null}
    </li>
  );
});
