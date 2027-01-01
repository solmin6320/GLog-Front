import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { buildTimeline, type ChatMessage, type ChatPerson, type TimelineItem } from '@/domain/chatMessages';
import { Button, FullState, IconButton, Skeleton } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import type { TeamChatView } from '../hooks';
import { whose } from '../names';
import { useFileDrop } from '../pickFiles';
import { createScrollKeeper } from '../scrollKeeper';
import type { ThreadView } from '../thread';
import { useAutoLoad } from '../useAutoLoad';
import { useFlash } from '../useFlash';
import type { MessageEditor } from '../useMessageEdit';
import { useRowNav } from '../useRowNav';
import { Composer } from './Composer';
import { DropHere } from './DropHere';
import { LinkLine } from './LinkLine';
import type { FileActions } from './MessageFiles';
import { MessageRow, type RowActions } from './MessageRow';
import { MoreButton } from './MoreButton';
import { ThreadGone } from './Notices';
import { useRowMenu } from './RowMenu';
import s from './chat.module.css';

type Shared = {
  view: TeamChatView;
  me: ChatPerson;
  touch: boolean;
  held: boolean;
  editor: MessageEditor;
  removingId: string | null;
  downloading: ReadonlySet<string>;
  files: FileActions;
  onEdit: (m: ChatMessage) => void;
  onRemove: (m: ChatMessage) => void;
  stop: () => boolean;
};

/**
 * 답글 칸 (CT-02, 흐름문구 49-15 · 시각규격 37절 14-2). 1280 이상은 셋째 칸이고, 그 밖은 대화를 덮는다(covers).
 * 스레드마다 새로 그린다(부르는 쪽이 key로 원래 메시지 id를 준다).
 */
export function ThreadPanel({
  thread,
  covers,
  titleRef,
  fieldRef,
  kept,
  replaced,
  onClose,
  ...shared
}: Shared & {
  thread: ThreadView;
  covers: boolean;
  titleRef: RefObject<HTMLHeadingElement | null>;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  /** 원래 메시지가 없어져 보낼 수 없는 글 */
  kept: readonly string[];
  /** 보던 중에 없어졌다 — 초점을 안내 제목으로 */
  replaced: boolean;
  onClose: () => void;
}) {
  const { view, me, held, editor } = shared;
  const { root, stage } = thread;
  const toWhom = root ? (root.deleted ? '삭제된 메시지에' : `${root.author ? `${root.author.nickname}님의` : whose(root, me.id)} 메시지에`) : '';
  // 덮인 대화에 쓰던 글 때문에 화면이 남았으면 그 상자는 보이지 않는다 — 여기서 보인다(49-11)
  const behind = covers ? { texts: [view.composer.draft.text, editor.edit?.at === 'room' ? editor.written : ''], saving: view.composer.pending.length > 0 } : undefined;
  const drop = useFileDrop(root && !held ? view.actions.reply.attach : null);
  return (
    <section className={cx(s.room, s.thread, covers && s.cover)} aria-label="답글" data-narrow={covers ? undefined : ''} {...drop.zone}>
      <header className={cx(s.roomHead, covers && s.threadHead)}>
        {covers ? (
          <Button variant="outline" size="sm" icon="chevL" onClick={onClose}>
            대화로 돌아가기
          </Button>
        ) : null}
        <h2 ref={titleRef} className={cx(s.roomName, s.threadTitle)} tabIndex={-1}>
          답글
        </h2>
        {covers ? null : <IconButton label="답글 닫기" icon="x" onClick={onClose} />}
      </header>
      {covers && stage === 'ready' && view.link !== 'ok' && !held ? (
        <LinkLine offline={view.link === 'offline'} busy={view.reconnecting} onReconnect={view.actions.reconnect} onGone={() => titleRef.current?.focus({ preventScroll: true })} />
      ) : null}
      {stage === 'gone' ? (
        <ThreadGone texts={kept} replaced={replaced} action={
            <Button variant="outline" onClick={onClose}>
              대화로 돌아가기
            </Button>
          }
        />
      ) : root ? (
        <Replies {...shared} thread={thread} root={root} focusField={() => fieldRef.current?.focus({ preventScroll: true })} />
      ) : (
        <div className={s.noticeScroll}>
          {stage === 'failed' ? <FullState kind={thread.error?.category === 'network' ? 'network' : 'server'} onRetry={view.actions.retryThread} /> : <RepliesSkeleton />}
        </div>
      )}
      {root ? (
        <Composer id={thread.id} label={`${toWhom} 달 답글`} placeholder="답글을 입력하세요" rank={1} behind={behind} me={me.id} composer={view.replyComposer} field={view.actions.reply} loadMembers={view.actions.loadMembers} fieldRef={fieldRef} />
      ) : null}
      {drop.over ? <DropHere /> : null}
    </section>
  );
}

/** 원래 메시지 · 구분 줄 · 답글. 위에서부터 쌓고 함께 스크롤한다 */
function Replies({ view, me, touch, held, editor, removingId, downloading, files, onEdit, onRemove, stop, thread, root, focusField }: Shared & { thread: ThreadView; root: ChatMessage; focusField: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [keeper] = useState(() => createScrollKeeper({ fromTop: true }));
  const { actions, replies } = view;
  const { setThreadAtBottom, loadOlderReplies, loadNewerReplies } = actions;
  const { stage, older, newer, jump, go, count } = thread;
  const ready = stage === 'ready';

  /* ---------- 자리 ---------- */

  useLayoutEffect(() => keeper.attach(boxRef.current!, contentRef.current!, setThreadAtBottom), [keeper, setThreadAtBottom]);
  const placed = useRef(false);
  const went = useRef<typeof go>(null);
  useLayoutEffect(() => {
    keeper.setFree(!ready || newer !== 'end');
    if (ready && go && went.current !== go) {
      const row = contentRef.current?.querySelector<HTMLElement>(`[data-message="${CSS.escape(go.id)}"]`);
      went.current = go;
      if (row) {
        placed.current = true;
        keeper.center(row);
        return row.focus({ preventScroll: true });
      }
    }
    if (placed.current || !ready) return keeper.hold();
    placed.current = true;
    keeper.toTop();
  }, [keeper, ready, replies, older, newer, go]);
  const lastJump = useRef(jump);
  useLayoutEffect(() => {
    if (lastJump.current === jump) return;
    lastJump.current = jump;
    keeper.toBottom();
  }, [keeper, jump]);

  const olderRef = useRef<HTMLDivElement>(null);
  const newerRef = useRef<HTMLDivElement>(null);
  useAutoLoad(ready && older === 'more' && !held, olderRef, boxRef, loadOlderReplies, replies);
  useAutoLoad(ready && newer === 'more' && !held, newerRef, boxRef, loadNewerReplies, replies);

  /* ---------- 초점 · 메뉴 ---------- */

  const rootItem = useMemo(() => buildTimeline({ messages: [root], pending: [], unreadLine: null, me: me.id }).find((i) => i.kind === 'message')!, [root, me.id]);
  const keys = useMemo(() => [rootItem.key, ...replies.flatMap((i) => (i.kind === 'message' || i.kind === 'pending' ? [i.key] : []))], [rootItem.key, replies]);
  const nav = useRowNav({ keys, boxRef, listRef: contentRef, focusField });
  const flash = useFlash(ready ? go : null);
  const messages = useMemo(() => [root, ...thread.messages], [root, thread.messages]);
  const menu = useRowMenu({ messages, me: me.id, stop, onEdit, onRemove });
  const { onMenu } = menu;
  const rowGone = useRef(nav.rowGone);
  useLayoutEffect(() => {
    rowGone.current = nav.rowGone;
  });
  const rowActions = useMemo<RowActions>(() => ({ onEdit, onRemove, onMenu, files, onFocusedRowGone: (key) => rowGone.current(key) }), [onEdit, onRemove, onMenu, files]);

  const row = (item: Extract<TimelineItem, { kind: 'message' | 'pending' }>) => {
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
        editor={id !== null && editor.edit?.at === 'thread' && editor.edit.message.id === id ? editor : null}
        flash={id !== null && flash?.id === id ? flash.phase : null}
        downloading={downloading}
        actions={rowActions}
      />
    );
  };
  const more = (load: () => Promise<void>) => () => {
    if (!stop()) void load();
  };
  return (
    <div className={s.scrollWrap}>
      <div ref={boxRef} className={s.scroll}>
        <div ref={contentRef} className={s.threadMsgs} {...nav.handlers}>
          <ol aria-label="원래 메시지">{row(rootItem as Extract<TimelineItem, { kind: 'message' }>)}</ol>
          {count > 0 ? <p className={s.count}>답글 {count}개</p> : <div className={cx(s.count, s.countNone)} aria-hidden="true" />}
          {stage === 'loading' ? <RepliesSkeleton /> : null}
          {stage === 'failed' ? (
            <div className={s.more}>
              <MoreButton state="failed" label="" onLoad={more(async () => actions.retryThread())} onGone={nav.bottomButtonGone} />
            </div>
          ) : null}
          {ready && older !== 'end' ? (
            <div ref={olderRef} className={s.more}>
              <MoreButton state={older} label="이전 답글 더 보기" onLoad={more(() => loadOlderReplies())} onGone={nav.topButtonGone} />
            </div>
          ) : null}
          {replies.length ? (
            <ol aria-label="답글">
              {replies.map((item) =>
                item.kind === 'date' ? (
                  <li key={item.key} className={s.day}>
                    <span>{item.label}</span>
                  </li>
                ) : item.kind === 'unread' ? null : (
                  row(item)
                ),
              )}
            </ol>
          ) : ready && count === 0 ? (
            <p className={s.none}>아직 답글이 없어요.</p>
          ) : null}
          {ready && newer !== 'end' ? (
            <div ref={newerRef} className={s.moreBelow}>
              <MoreButton state={newer} label="답글 더 보기" onLoad={more(() => loadNewerReplies())} onGone={nav.bottomButtonGone} />
            </div>
          ) : null}
        </div>
      </div>
      {menu.node}
    </div>
  );
}

function RepliesSkeleton() {
  return (
    <div className={s.skList} role="status" aria-busy="true">
      <span className="visually-hidden">불러오는 중이에요.</span>
      {[200, 140, 240].map((text, i) => (
        <div key={i} className={s.skRow} aria-hidden="true">
          <Skeleton width={32} height={32} radius={16} />
          <div className={s.skMain}>
            <Skeleton width={70} height={14} />
            <Skeleton width={text} height={16} />
          </div>
        </div>
      ))}
    </div>
  );
}
