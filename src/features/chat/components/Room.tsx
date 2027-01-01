import { useId, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router';
import type { ChatMessage, ChatPerson } from '@/domain/chatMessages';
import { CHAT_MSG, MSG } from '@/domain/messages';
import { Button, CountBadge, FullState, Icon, IconButton, Menu, MenuItem, Skeleton } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import type { TeamChatView } from '../hooks';
import { useHandOver } from '../useHandOver';
import type { MessageEditor } from '../useMessageEdit';
import { Composer } from './Composer';
import { MessageList } from './MessageList';
import s from './chat.module.css';

export type BackLink = { to: string; onClick: (e: MouseEvent) => void };

/** 대화 (흐름문구 49-5) — 머리 · 연결 안내 줄 · 메시지 목록 · 입력칸. 삭제됐거나 없는 채널은 ChannelNotice가 그린다 */
export function Room({
  view,
  me,
  leader,
  touch,
  held,
  back,
  editor,
  removingId,
  covered,
  threadId,
  titleRef,
  fieldRef,
  onReply,
  onEdit,
  onRemove,
  onRename,
  onDeleteChannel,
  onMute,
  stop,
  focusField,
}: {
  view: TeamChatView;
  me: ChatPerson;
  leader: boolean;
  touch: boolean;
  held: boolean;
  /** 휴대폰에만 */
  back: BackLink | null;
  editor: MessageEditor;
  removingId: string | null;
  /** 답글이 대화를 덮고 있다. 자리와 스크롤을 지키려고 숨기기만 한다 */
  covered: boolean;
  threadId: string | null;
  titleRef: RefObject<HTMLHeadingElement | null>;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  onReply: (m: ChatMessage) => void;
  onEdit: (m: ChatMessage) => void;
  onRemove: (m: ChatMessage) => void;
  onRename: () => void;
  onDeleteChannel: () => void;
  onMute: (muted: boolean) => void;
  stop: () => boolean;
  focusField: () => void;
}) {
  const { channel, actions } = view;
  const ready = view.stage === 'ready' && channel?.stage === 'ready';
  const failed = view.stage === 'ready' && channel?.stage === 'failed';
  const name = channel?.name ?? '';
  const muted = view.channels.some((c) => c.id === channel?.id && c.muted);
  const focusTitle = () => titleRef.current?.focus({ preventScroll: true });
  return (
    <section className={cx(s.room, covered && s.covered)}>
      <header className={s.roomHead}>
        {back ? <Back back={back} unread={view.unreadElsewhere} /> : null}
        <h2 ref={titleRef} className={s.roomName} tabIndex={-1}>
          {ready || failed ? name : <Skeleton width={80} height={18} />}
        </h2>
        {ready || failed ? <ChannelMenu name={name} muted={muted} leader={leader} onMute={onMute} onRename={onRename} onDelete={onDeleteChannel} stop={stop} /> : null}
      </header>
      {ready && view.link !== 'ok' && !held ? <LinkLine offline={view.link === 'offline'} busy={view.reconnecting} onReconnect={actions.reconnect} onGone={focusTitle} /> : null}
      {ready && channel.unreadAbove > 0 ? <p className={s.above}>안 읽은 메시지 {channel.unreadAbove}개</p> : null}
      {ready ? (
        <MessageList
          key={channel.id}
          channel={channel}
          timeline={view.timeline}
          me={me}
          touch={touch}
          held={held}
          editor={editor.edit?.at === 'room' ? editor : null}
          removingId={removingId}
          threadId={threadId}
          actions={actions}
          onReply={onReply}
          onEdit={onEdit}
          onRemove={onRemove}
          stop={stop}
          focusField={focusField}
        />
      ) : (
        <div className={s.noticeScroll}>
          {failed ? (
            <FullState kind={channel.error?.category === 'network' ? 'network' : 'server'} onRetry={actions.retryChannel} />
          ) : (
            <RoomSkeleton />
          )}
        </div>
      )}
      {/* 안내 상자가 떠 있으면 뒤로 가기로 못 연 채널에 와도 칸을 둔다. 없애면 쓰던 화면을 떠난 것이 된다(49-11) */}
      {channel && (ready || held) ? <Composer id={channel.id} label={`${name}에 보낼 메시지`} placeholder="메시지를 입력하세요" me={me.id} composer={view.composer} field={actions} loadMembers={actions.loadMembers} fieldRef={fieldRef} /> : null}
    </section>
  );
}

function Back({ back, unread }: { back: BackLink; unread: number }) {
  const id = useId();
  return (
    <>
      <Link to={back.to} replace className={s.back} aria-label="채널 목록으로" aria-describedby={unread > 0 ? id : undefined} onClick={back.onClick}>
        <Icon name="chevL" size={22} />
        <CountBadge count={unread} />
      </Link>
      {unread > 0 ? (
        <span id={id} hidden>
          다른 채널에 안 읽은 메시지 {unread}개
        </span>
      ) : null}
    </>
  );
}

/** 채널 ⋯ — 알림은 모두, 이름과 삭제는 팀장만 (49-12 · 49-17) */
function ChannelMenu({
  name,
  muted,
  leader,
  onMute,
  onRename,
  onDelete,
  stop,
}: {
  name: string;
  muted: boolean;
  leader: boolean;
  onMute: (muted: boolean) => void;
  onRename: () => void;
  onDelete: () => void;
  stop: () => boolean;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const label = `${name} 채널 메뉴`;
  return (
    <>
      <IconButton
        label={label}
        icon="more"
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        onClick={(e) => {
          if (anchor) return setAnchor(null);
          if (!stop()) setAnchor(e.currentTarget);
        }}
      />
      <Menu anchor={anchor} onClose={() => setAnchor(null)} label={label} top={56}>
        <MenuItem onSelect={() => onMute(!muted)}>{muted ? '알림 켜기' : '알림 끄기'}</MenuItem>
        {leader ? <MenuItem onSelect={onRename}>이름 바꾸기</MenuItem> : null}
        {leader ? (
          <MenuItem onSelect={onDelete} danger>
            채널 삭제
          </MenuItem>
        ) : null}
      </Menu>
    </>
  );
}

/** 연결 안내 줄 (49-10). 읽는 문장은 useAnnouncer가 맡는다. 줄이 사라질 때 [다시 연결]에 있던 초점은 채널 이름으로 간다 */
function LinkLine({ offline, busy, onReconnect, onGone }: { offline: boolean; busy: boolean; onReconnect: () => Promise<void>; onGone: () => void }) {
  return (
    <div className={s.conn}>
      <Icon name="alert" size={16} />
      <span className={s.connText}>{offline ? MSG.network : CHAT_MSG.lost}</span>
      {offline ? null : (
        <HandOver onGone={onGone}>
          <Button variant="outline" size="xs" icon="refresh" loading={busy} loadingStyle="spin" onClick={() => void onReconnect()}>
            다시 연결
          </Button>
        </HandOver>
      )}
    </div>
  );
}

function HandOver({ onGone, children }: { onGone: () => void; children: ReactNode }) {
  const ref = useHandOver<HTMLSpanElement>(onGone);
  return (
    <span ref={ref} className={s.connAct}>
      {children}
    </span>
  );
}

/** 폭은 시각규격 37절 10항. 둘째 · 넷째 줄은 60% 막대가 하나 더 있다 */
const BARS: [name: number, text: number][] = [
  [70, 320],
  [90, 460],
  [64, 240],
  [80, 520],
  [70, 180],
];
function RoomSkeleton() {
  return (
    <div className={s.skList} role="status" aria-busy="true">
      <span className="visually-hidden">불러오는 중이에요.</span>
      {BARS.map(([name, text], i) => (
        <div key={i} className={s.skRow} aria-hidden="true">
          <Skeleton width={32} height={32} radius={16} />
          <div className={s.skMain}>
            <Skeleton width={name} height={14} />
            <Skeleton width={text} height={16} />
            {i % 2 ? <Skeleton width={text * 0.6} height={16} /> : null}
          </div>
        </div>
      ))}
    </div>
  );
}
