import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type RefObject } from 'react';
import { messageTime, type ChatMessage, type ChatPerson, type TimelineItem } from '@/domain/chatMessages';
import { Button, EmptyState, Menu, MenuItem } from '@/shared/ui';
import type { TeamChatApi } from '../hooks';
import { createScrollKeeper } from '../scrollKeeper';
import type { ChannelView } from '../teamChat';
import { isFocusLost, useHandOver } from '../useHandOver';
import type { MessageEditor } from '../useMessageEdit';
import { MessageRow, type RowActions } from './MessageRow';
import s from './chat.module.css';

const rowsIn = (el: HTMLElement | null) => Array.from(el?.querySelectorAll<HTMLElement>('[data-row]') ?? []);

/**
 * 메시지 목록 (흐름문구 49-5 · 49-7 · 시각규격 37절 7 · 8항). 채널마다 새로 그린다(부르는 쪽이 key로 채널 id를 준다).
 * 자리 지키기는 scrollKeeper가 한다. Tab으로 한 번 들어오면 가장 새 메시지이고 ↑↓ · Home · End로 옮긴다(49-14).
 */
export const MessageList = memo(function MessageList({
  channel,
  timeline,
  me,
  touch,
  held,
  editor,
  removingId,
  actions,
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
  actions: TeamChatApi;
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
  const { setAtBottom, loadOlder } = actions;
  const { opening, jump, older, newBelow } = channel;

  /* ---------- 자리 ---------- */

  useLayoutEffect(() => keeper.attach(boxRef.current!, contentRef.current!, setAtBottom), [keeper, setAtBottom]);
  // 줄이 바뀐 뒤 화면에 그려지기 전에 맞춘다
  const placed = useRef(false);
  useLayoutEffect(() => {
    if (placed.current || opening) return keeper.hold();
    placed.current = true;
    keeper.place(lineRef.current);
  }, [keeper, opening, timeline, older]);
  const lastJump = useRef(jump);
  useLayoutEffect(() => {
    if (lastJump.current === jump) return;
    lastJump.current = jump;
    keeper.toBottom();
  }, [keeper, jump]);

  // 맨 위의 [이전 메시지 더 보기]가 화면에 들어오면 저절로 부른다. 실패한 뒤에는 회원이 누를 때만
  const olderRef = useRef<HTMLDivElement>(null);
  const auto = older === 'more' && !opening && !held;
  useEffect(() => {
    if (!auto) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void loadOlder();
    }, { root: boxRef.current });
    io.observe(olderRef.current!);
    return () => io.disconnect();
  }, [auto, loadOlder, timeline]);

  /* ---------- 초점 ---------- */

  const [activeKey, setActiveKey] = useState<string | null>(null);
  const keys = useMemo(() => timeline.flatMap((i) => (i.kind === 'message' || i.kind === 'pending' ? [i.key] : [])), [timeline]);
  const tabKey = activeKey !== null && keys.includes(activeKey) ? activeKey : keys[keys.length - 1];

  const onFocus = (e: FocusEvent<HTMLElement>) => setActiveKey(e.target.closest<HTMLElement>('[data-row]')?.dataset.row ?? null);
  const onBlur = (e: FocusEvent<HTMLElement>) => {
    if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setActiveKey(null);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || target.closest('textarea')) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      return focusField();
    }
    const rows = rowsIn(listRef.current);
    const at = rows.indexOf(target.closest<HTMLElement>('[data-row]')!);
    const to = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: rows.length - 1 }[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    const next = rows[Math.max(0, Math.min(rows.length - 1, to))]!;
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest' });
    // 첫 줄에서는 그 위의 [이전 메시지 더 보기]까지 보인다
    if (next === rows[0]) boxRef.current!.scrollTop = 0;
  };

  // 초점이 있던 줄이 삭제됐다 → 다음 메시지, 없으면 앞 메시지, 없으면 입력칸
  const keysBefore = useRef(keys);
  const goneKey = useRef<string | null>(null);
  /** 초점이 있던 [이전 메시지 더 보기]가 사라졌다 — 새로 놓인 첫 메시지로 */
  const toFirst = useRef(false);
  useLayoutEffect(() => {
    const before = keysBefore.current;
    keysBefore.current = keys;
    const gone = goneKey.current;
    goneKey.current = null;
    if (toFirst.current) {
      toFirst.current = false;
      if (isFocusLost()) rowsIn(listRef.current)[0]?.focus({ preventScroll: true });
      return;
    }
    if (gone === null || !isFocusLost()) return;
    const at = before.indexOf(gone);
    const next = before.slice(at + 1).find((k) => keys.includes(k)) ?? before.slice(0, at).reverse().find((k) => keys.includes(k));
    const row = rowsIn(listRef.current).find((el) => el.dataset.row === next);
    if (row) row.focus({ preventScroll: true });
    else focusField();
  });

  const goToNewest = () => {
    keeper.toBottom();
    rowsIn(listRef.current).at(-1)?.focus({ preventScroll: true });
  };

  /* ---------- 손가락 기기의 내 메시지 메뉴 ---------- */

  const [menu, setMenu] = useState<{ message: ChatMessage; anchor: HTMLElement } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  // 열어 둔 메시지가 사라지면 닫는다
  const open = menu && channel.messages.some((m) => m.id === menu.message.id) ? menu : null;

  const rowActions = useMemo<RowActions>(
    () => ({
      onEdit,
      onRemove,
      onMenu: (message, anchor) => {
        if (!stop()) setMenu((now) => (now?.anchor === anchor ? null : { message, anchor }));
      },
      onFocusedRowGone: (key) => {
        goneKey.current = key;
      },
    }),
    [onEdit, onRemove, stop],
  );

  const empty = timeline.length === 0 && older === 'end';
  return (
    <div className={s.scrollWrap}>
      <div ref={boxRef} className={s.scroll}>
        <div ref={contentRef} className={empty ? s.center : s.msgs}>
          {empty ? (
            <EmptyState inset title="아직 메시지가 없어요." body="첫 메시지를 보내 보세요." />
          ) : (
            <>
              <Older
                state={older}
                wrapRef={olderRef}
                onLoad={() => {
                  if (!stop()) void loadOlder();
                }}
                onButtonGone={() => (toFirst.current = true)}
              />
              <ol ref={listRef} aria-label={`${channel.name} 메시지`} onFocus={onFocus} onBlur={onBlur} onKeyDown={onKeyDown}>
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
                      active={item.key === tabKey}
                      touch={touch}
                      menuOpen={id !== null && open?.message.id === id}
                      removing={id !== null && removingId === id}
                      editor={id !== null && editor?.edit?.message.id === id ? editor : null}
                      actions={rowActions}
                    />
                  );
                })}
              </ol>
            </>
          )}
        </div>
      </div>
      {newBelow > 0 ? (
        <span className={s.jump}>
          <Button variant="outline" size="sm" icon="chevD" className={s.jumpBtn} aria-label={`새 메시지 ${newBelow}개, 맨 아래로`} onClick={goToNewest}>
            새 메시지 {newBelow}개
          </Button>
        </span>
      ) : null}
      <Menu anchor={open?.anchor ?? null} onClose={closeMenu} label={open ? `내 메시지 메뉴, ${messageTime(open.message.createdAt)}` : ''}>
        <MenuItem onSelect={() => open && onEdit(open.message)}>수정</MenuItem>
        <MenuItem danger onSelect={() => open && onRemove(open.message)}>
          삭제
        </MenuItem>
      </Menu>
    </div>
  );
});

/** 목록 맨 위 — [이전 메시지 더 보기] · 불러오지 못함 · 채널의 첫 메시지 */
function Older({
  state,
  wrapRef,
  onLoad,
  onButtonGone,
}: {
  state: ChannelView['older'];
  wrapRef: RefObject<HTMLDivElement | null>;
  onLoad: () => void;
  onButtonGone: () => void;
}) {
  return (
    <div ref={wrapRef} className={s.more}>
      {state === 'end' ? (
        <p>채널의 첫 메시지예요.</p>
      ) : (
        <OlderButton state={state} onLoad={onLoad} onGone={onButtonGone} />
      )}
    </div>
  );
}

function OlderButton({ state, onLoad, onGone }: { state: 'more' | 'loading' | 'failed'; onLoad: () => void; onGone: () => void }) {
  const ref = useHandOver<HTMLDivElement>(onGone);
  // [다시 시도]를 누른 뒤에도 답이 올 때까지 그 버튼이 처리 중이다
  const [retrying, setRetrying] = useState(false);
  if (retrying && state === 'more') setRetrying(false);
  const failed = state === 'failed' || (retrying && state === 'loading');
  return (
    <div ref={ref} className={s.olderRow}>
      {failed ? <span role="alert">불러오지 못했어요.</span> : null}
      <Button
        variant="outline"
        size="sm"
        icon={failed ? 'refresh' : undefined}
        loading={state === 'loading'}
        onClick={() => {
          setRetrying(failed);
          onLoad();
        }}
      >
        {failed ? '다시 시도' : '이전 메시지 더 보기'}
      </Button>
    </div>
  );
}
