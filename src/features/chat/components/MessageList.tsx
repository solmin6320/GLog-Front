import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChatMessage, ChatPerson, TimelineItem } from '@/domain/chatMessages';
import { Button, EmptyState, LoadingDots } from '@/shared/ui';
import type { TeamChatApi } from '../hooks';
import { createScrollKeeper } from '../scrollKeeper';
import type { ChannelView } from '../teamChat';
import { useAutoLoad } from '../useAutoLoad';
import { useFlash } from '../useFlash';
import type { MessageEditor } from '../useMessageEdit';
import { rowsIn, useRowNav } from '../useRowNav';
import type { FileActions } from './MessageFiles';
import { MessageRow, type RowActions } from './MessageRow';
import { MoreButton } from './MoreButton';
import { useRowMenu } from './RowMenu';
import s from './chat.module.css';

/**
 * 메시지 목록 (흐름문구 49-5 · 49-7 · 49-19 · 시각규격 37절 7 · 8항 · 14-7). 채널마다 새로 그린다(부르는 쪽이 key로 채널 id를 준다).
 * 자리 지키기는 scrollKeeper가, 키보드 이동은 useRowNav가 한다.
 */
export const MessageList = memo(function MessageList({
  channel,
  timeline,
  me,
  touch,
  held,
  editor,
  removingId,
  threadId,
  downloading,
  files,
  actions,
  onReply,
  onEdit,
  onRemove,
  stop,
  focusField,
}: {
  channel: ChannelView;
  timeline: readonly TimelineItem[];
  me: ChatPerson;
  touch: boolean;
  /** 안내 상자가 떠 있다 — 옛 메시지를 저절로 부르지 않는다 */
  held: boolean;
  editor: MessageEditor | null;
  removingId: string | null;
  /** 답글이 열린 메시지 */
  threadId: string | null;
  downloading: ReadonlySet<string>;
  files: FileActions;
  actions: TeamChatApi;
  onReply: (m: ChatMessage) => void;
  onEdit: (m: ChatMessage) => void;
  onRemove: (m: ChatMessage) => void;
  /** 안내 상자가 있으면 까닭을 다시 알리고 true */
  stop: () => boolean;
  focusField: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const lineRef = useRef<HTMLLIElement>(null);
  const [keeper] = useState(createScrollKeeper);
  const { setAtBottom, loadOlder, loadNewer } = actions;
  const { opening, jump, go, older, newer, latest, newBelow } = channel;

  /* ---------- 자리 ---------- */

  useLayoutEffect(() => keeper.attach(boxRef.current!, contentRef.current!, setAtBottom), [keeper, setAtBottom]);
  // 줄이 바뀐 뒤 화면에 그려지기 전에 맞춘다. 눌러 온 메시지가 '여기부터 새 메시지'보다 먼저다(49-19)
  const placed = useRef(false);
  const went = useRef<typeof go>(null);
  useLayoutEffect(() => {
    keeper.setFree(newer !== 'end');
    if (!opening && go && went.current !== go) {
      const row = listRef.current?.querySelector<HTMLElement>(`[data-message="${CSS.escape(go.id)}"]`);
      went.current = go;
      if (row) {
        placed.current = true;
        keeper.center(row);
        return row.focus({ preventScroll: true });
      }
    }
    if (placed.current || opening) return keeper.hold();
    placed.current = true;
    keeper.place(lineRef.current);
  }, [keeper, opening, timeline, older, newer, go]);
  const lastJump = useRef(jump);
  const toNewest = useRef(false);
  useLayoutEffect(() => {
    if (lastJump.current === jump) return;
    lastJump.current = jump;
    keeper.toBottom();
    if (toNewest.current) rowsIn(listRef.current).at(-1)?.focus({ preventScroll: true });
    toNewest.current = false;
  }, [keeper, jump]);

  // 맨 위의 [이전 메시지 더 보기]와 끊어진 아래끝은 화면에 들어오면 저절로 부른다. 실패한 뒤에는 회원이 누를 때만
  const olderRef = useRef<HTMLDivElement>(null);
  const newerRef = useRef<HTMLDivElement>(null);
  useAutoLoad(older === 'more' && !opening && !held, olderRef, boxRef, loadOlder, timeline);
  useAutoLoad(newer === 'more' && !opening && !held && !latest, newerRef, boxRef, loadNewer, timeline);

  /* ---------- 초점 · 메뉴 ---------- */

  const keys = useMemo(() => timeline.flatMap((i) => (i.kind === 'message' || i.kind === 'pending' ? [i.key] : [])), [timeline]);
  const nav = useRowNav({ keys, boxRef, listRef, focusField });
  const flash = useFlash(opening ? null : go);

  const cut = newer !== 'end';
  const goToNewest = () => {
    if (cut) {
      if (stop()) return;
      toNewest.current = true;
      return void actions.toLatest();
    }
    keeper.toBottom();
    rowsIn(listRef.current).at(-1)?.focus({ preventScroll: true });
  };

  const menu = useRowMenu({ messages: channel.messages, me: me.id, stop, onReply, onEdit, onRemove });
  const { onMenu } = menu;
  const rowGone = useRef(nav.rowGone);
  useLayoutEffect(() => {
    rowGone.current = nav.rowGone;
  });
  const rowActions = useMemo<RowActions>(() => ({ onReply, onEdit, onRemove, onMenu, files, onFocusedRowGone: (key) => rowGone.current(key) }), [onReply, onEdit, onRemove, onMenu, files]);

  const empty = timeline.length === 0 && older === 'end' && !cut;
  return (
    <div className={s.scrollWrap}>
      <div ref={boxRef} className={s.scroll}>
        <div ref={contentRef} className={empty ? s.center : s.msgs}>
          {empty ? (
            <EmptyState inset title="아직 메시지가 없어요." body="첫 메시지를 보내 보세요." />
          ) : (
            <>
              <div ref={olderRef} className={s.more}>
                {older === 'end' ? (
                  <p>채널의 첫 메시지예요.</p>
                ) : (
                  <MoreButton
                    state={older}
                    label="이전 메시지 더 보기"
                    onLoad={() => {
                      if (!stop()) void loadOlder();
                    }}
                    onGone={nav.topButtonGone}
                  />
                )}
              </div>
              <ol ref={listRef} aria-label={`${channel.name} 메시지`} {...nav.handlers}>
                {timeline.map((item) => {
                  if (item.kind === 'date')
                    return (
                      <li key={item.key} className={s.day}>
                        <span>{item.label}</span>
                      </li>
                    );
                  if (item.kind === 'unread')
                    return (
                      <li key={item.key} ref={lineRef} className={s.fresh}>
                        <span>여기부터 새 메시지</span>
                      </li>
                    );
                  const id = item.kind === 'message' ? item.message.id : null;
                  return (
                    <MessageRow
                      key={item.key}
                      item={item}
                      me={me}
                      active={item.key === nav.tabKey}
                      touch={touch}
                      menuOpen={id !== null && menu.openId === id}
                      removing={id !== null && removingId === id}
                      editor={id !== null && editor?.edit?.message.id === id ? editor : null}
                      threadOpen={id !== null && threadId === id}
                      flash={id !== null && flash?.id === id ? flash.phase : null}
                      downloading={downloading}
                      actions={rowActions}
                    />
                  );
                })}
              </ol>
              {cut ? (
                <div ref={newerRef} className={s.moreBelow}>
                  {newer === 'failed' ? (
                    <MoreButton
                      state="failed"
                      label=""
                      onLoad={() => {
                        if (!stop()) void loadNewer();
                      }}
                      onGone={nav.bottomButtonGone}
                    />
                  ) : held ? null : (
                    <LoadingDots size="sm" />
                  )}
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
      {newBelow > 0 || cut ? (
        <span className={s.jump}>
          <Button
            variant="outline"
            size="sm"
            icon="chevD"
            className={s.jumpBtn}
            aria-label={newBelow > 0 ? `새 메시지 ${newBelow}개, 맨 아래로` : undefined}
            loading={latest}
            onClick={goToNewest}
          >
            {newBelow > 0 ? `새 메시지 ${newBelow}개` : '최근 메시지로'}
          </Button>
        </span>
      ) : null}
      {menu.node}
    </div>
  );
});
