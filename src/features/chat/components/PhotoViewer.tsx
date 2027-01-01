import { useCallback, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';
import { formatFileSize } from '@/domain/chatFiles';
import type { ChatAttachment, ChatMessage } from '@/domain/chatMessages';
import { CHAT_FILE_MSG } from '@/domain/messages';
import { isHorizontal, isZoomed, neighborTab, resist, shouldGo, SWIPE, type Sample } from '@/layouts/AppLayout/tabSwipe';
import { Button, IconButton, LoadingDots, useDialog, VisuallyHidden } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import { useChatImage, type useFileDownload } from '../attachments';
import type { TeamChatApi } from '../hooks';
import { photoName, photosOf } from '../names';
import { isFocusLost } from '../useHandOver';
import s from './viewer.module.css';

type PhotoState = 'loading' | 'shown' | 'failed';
type Gesture = { x: number; y: number; swiping: boolean; still: boolean; samples: Sample[] };

/**
 * 사진을 크게 보는 창 (흐름문구 49-22 · 시각규격 37절 15-3). 그 메시지의 사진끼리만 넘긴다.
 * 메시지 줄 안이 아니라 화면 맨 위(ChatScreen)에 그린다 — 줄 안에 두면 키와 끌기가 메시지 목록과 놓는 자리로 올라간다.
 */
export function PhotoViewer({
  message,
  start,
  files: { busy, download },
  renew,
  onClose,
  onClosed,
}: {
  message: ChatMessage;
  /** 누른 사진의 id */
  start: string;
  files: ReturnType<typeof useFileDownload>;
  renew: TeamChatApi['renewFiles'];
  onClose: () => void;
  /** 닫힌 뒤 — 초점을 돌려놓는다 */
  onClosed: () => void;
}) {
  const photos = photosOf(message);
  const [at, setAt] = useState(() => photos.findIndex((p) => p.id === start));
  const many = photos.length > 1;
  const now = photos[at];
  const title = many ? `사진 ${at + 1}/${photos.length}` : '사진';

  const [states, setStates] = useState<Readonly<Record<string, PhotoState>>>({});
  const onState = useCallback((id: string, state: PhotoState) => setStates((all) => (all[id] === state ? all : { ...all, [id]: state })), []);
  const shown = now !== undefined && states[now.id] === 'shown';

  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const trapTab = useDialog({ dialogRef, onClose, onClosed, firstFocus: () => closeRef.current });
  // [내려받기]와 [다시 시도]는 사진의 상태에 따라 사라진다. 거기 있던 초점은 [닫기]로
  useLayoutEffect(() => {
    if (isFocusLost() || document.activeElement?.closest('[inert]')) closeRef.current?.focus();
  });

  /* ---------- 넘기기 — 첫 장과 마지막 장에서 멈춘다 ---------- */

  const go = (step: -1 | 1) => setAt((i) => Math.max(0, Math.min(photos.length - 1, i + step)));
  const onKeyDown = (e: KeyboardEvent) => {
    trapTab(e);
    // Alt + ←는 뒤로 가기다
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    go(e.key === 'ArrowLeft' ? -1 : 1);
  };

  const gesture = useRef<Gesture | null>(null);
  /** 미는 동안 움직인 거리. null = 밀고 있지 않다 */
  const [dx, setDx] = useState<number | null>(null);
  const drop = () => {
    gesture.current = null;
    setDx(null);
  };
  const swipe = {
    onTouchStart(e: TouchEvent) {
      const t = e.touches[0];
      // 키운 동안은 브라우저가 화면을 옮긴다. 양 끝은 휴대폰의 뒤로 가기 자리다
      if (!t || !many || e.touches.length > 1 || isZoomed() || t.clientX < SWIPE.edge || t.clientX > window.innerWidth - SWIPE.edge) return drop();
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      gesture.current = { x: t.clientX, y: t.clientY, swiping: false, still, samples: [{ t: e.timeStamp, x: t.clientX }] };
    },
    onTouchMove(e: TouchEvent) {
      const g = gesture.current;
      const t = e.touches[0];
      if (!g || !t) return;
      const x = t.clientX - g.x;
      const y = t.clientY - g.y;
      if (!g.swiping) {
        if (Math.hypot(x, y) < SWIPE.slop) return;
        if (!isHorizontal(x, y)) return drop();
        g.swiping = true;
      }
      g.samples = [...g.samples.filter((p) => e.timeStamp - p.t <= SWIPE.flickWindow), { t: e.timeStamp, x: t.clientX }];
      if (!g.still) setDx(neighborTab(at, x, photos.length) === null ? resist(x) : x);
    },
    onTouchEnd(e: TouchEvent) {
      const g = gesture.current;
      const t = e.changedTouches[0];
      drop();
      if (!g?.swiping || !t) return;
      const x = t.clientX - g.x;
      if (shouldGo(x, window.innerWidth, [...g.samples, { t: e.timeStamp, x: t.clientX }])) go(x < 0 ? 1 : -1);
    },
    onTouchCancel: drop,
  };

  if (!now) return null;
  return createPortal(
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={cx(s.viewer, many && s.many)} onKeyDown={onKeyDown}>
      <div className={s.head}>
        {/* 넘기면 바뀐 제목을 읽는다 */}
        <h2 id={titleId} className={s.title} aria-live="polite">
          {title}
        </h2>
        {shown ? (
          <Button
            key={now.id}
            variant="outline"
            size="sm"
            icon="download"
            aria-label={CHAT_FILE_MSG.downloadLabel(title, formatFileSize(now.size))}
            loading={busy.has(now.id)}
            onClick={() => void download(message, now)}
          >
            내려받기
          </Button>
        ) : null}
        <IconButton ref={closeRef} label="닫기" icon="x" className={s.close} onClick={onClose} />
      </div>
      <div className={s.stage} {...swipe}>
        <div className={cx(s.track, dx !== null && s.dragging)} style={{ transform: `translateX(calc(${-at} * (100% + 24px) + ${dx ?? 0}px))` }}>
          {photos.map((p, i) => (
            <div key={p.id} className={s.pane} aria-hidden={i !== at || undefined} inert={i !== at}>
              <Photo message={message} photo={p} label={photoName(message, i + 1, photos.length)} near={Math.abs(i - at) <= 1} renew={renew} onState={onState} />
            </div>
          ))}
        </div>
      </div>
      {many ? (
        <>
          <IconButton label="이전 사진" icon="chevL" className={cx(s.arrow, s.prev)} aria-disabled={at === 0 || undefined} onClick={() => go(-1)} />
          <IconButton label="다음 사진" icon="chevR" className={cx(s.arrow, s.next)} aria-disabled={at === photos.length - 1 || undefined} onClick={() => go(1)} />
        </>
      ) : null}
    </div>,
    document.body,
  );
}

/** 사진 한 장. near = 지금 장이거나 바로 옆이다 — 먼 장은 받지 않는다. 새 주소를 저절로 받은 적이 있는지는 먼 동안에도 기억한다 */
function Photo({
  message,
  photo,
  label,
  near,
  renew,
  onState,
}: {
  message: ChatMessage;
  photo: ChatAttachment;
  label: string;
  near: boolean;
  renew: TeamChatApi['renewFiles'];
  onState: (id: string, state: PhotoState) => void;
}) {
  const img = useChatImage(message, photo, renew);
  const [loaded, setLoaded] = useState<string | null>(null);
  const state: PhotoState = img.state === 'failed' ? 'failed' : img.state === 'shown' && loaded === img.src ? 'shown' : 'loading';
  useLayoutEffect(() => onState(photo.id, state), [onState, photo.id, state]);
  if (!near) return null;
  return (
    <>
      {img.state === 'shown' ? <img src={img.src} alt={label} draggable={false} className={state === 'shown' ? undefined : s.hidden} onLoad={() => setLoaded(img.src)} onError={img.onError} /> : null}
      {state === 'loading' ? (
        <span role="status" className={s.wait}>
          <VisuallyHidden>불러오는 중이에요.</VisuallyHidden>
          <LoadingDots size="md" />
        </span>
      ) : null}
      {state === 'failed' ? (
        <div className={s.bad}>
          <p>{CHAT_FILE_MSG.imageFailed}</p>
          <Button variant="outline" size="sm" icon="refresh" onClick={img.retry}>
            다시 시도
          </Button>
        </div>
      ) : null}
    </>
  );
}
