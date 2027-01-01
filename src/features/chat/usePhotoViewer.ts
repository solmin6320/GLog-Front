import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { isGoneFrom, type ChatMessage } from '@/domain/chatMessages';
import { CHAT_MSG } from '@/domain/messages';
import { useToast } from '@/shared/ui';
import type { TeamChatView } from './hooks';
import { isFocusLost } from './useHandOver';

/** 사진을 누른 자리. 1280에서는 원래 메시지가 대화와 답글 칸에 함께 보인다 */
export type PhotoPlace = 'room' | 'thread';
type Shown = { token: string; message: ChatMessage; photo: string; at: PhotoPlace; opener: HTMLElement; /** 쌓은 기록에 도착했다 */ landed: boolean };

/** 그 메시지의 지금 모습. null = 지워졌다, undefined = 볼 자리가 없어졌다(채널이나 팀이 없어짐) */
function lookUp({ stage, channel, thread }: TeamChatView, { message, at }: Shown): ChatMessage | null | undefined {
  const alive = (m: ChatMessage | undefined) => (m ? (m.deleted ? null : m) : undefined);
  if (stage !== 'ready' || channel?.id !== message.channelId || channel.stage !== 'ready') return undefined;
  if (at === 'thread') {
    if (!thread) return undefined;
    if (thread.stage === 'gone') return null;
    if (message.id === thread.id) return alive(thread.root ?? undefined);
  }
  const from = at === 'thread' ? thread! : channel;
  const found = alive(from.messages.find((m) => m.id === message.id));
  // 다시 읽으며 목록이 바뀌어 그 자리를 갖고 있지 않은 것은 지워진 것이 아니다
  return found !== undefined ? found : isGoneFrom(from, message.id) ? null : message;
}

/**
 * 사진을 크게 보는 창을 열고 닫기 (흐름문구 49-22). 열 때 기록을 하나 쌓아 뒤로 가기가 창만 닫게 하고, 버튼이나 Esc로 닫으면 그 기록을 되돌린다.
 * 기록에는 표시(token)만 있고 무엇을 여는지는 이 화면이 안다 — 새로고침하거나 앞으로 가기로 그 기록에 오면 창 없이 한 칸 돌아간다.
 * focusInstead = 눌렀던 사진이 없어졌을 때 초점을 둘 곳
 */
export function usePhotoViewer(view: TeamChatView, focusInstead: (at: PhotoPlace) => void) {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const token = (location.state as { photo?: string } | null)?.photo ?? null;
  const [shown, setShown] = useState<Shown | null>(null);
  const [lost, setLost] = useState<Shown | null>(null);

  const open = shown !== null && shown.token === token;
  const message = open ? lookUp(view, shown) : undefined;
  if (shown && open !== shown.landed) setShown(open ? { ...shown, landed: true } : null);
  else if (open && !message) {
    setShown(null);
    if (message === null) setLost(shown);
  }

  const told = useRef<Shown | null>(null);
  useEffect(() => {
    if (!lost || told.current === lost) return;
    told.current = lost;
    toast.info(CHAT_MSG.messageGone);
  }, [lost, toast]);

  // 창이 없는데 창의 기록에 있다
  const left = useRef<string | null>(null);
  const astray = token !== null && shown?.token !== token;
  useEffect(() => {
    if (!astray || left.current === location.key) return;
    left.current = location.key;
    void navigate(-1);
  }, [astray, location.key, navigate]);

  const latest = useRef(location);
  useEffect(() => {
    latest.current = location;
  });
  const openPhoto = useCallback(
    (m: ChatMessage, photo: string, at: PhotoPlace, opener: HTMLElement) => {
      const here = latest.current;
      const next = crypto.randomUUID();
      setShown({ token: next, message: m, photo, at, opener, landed: false });
      void navigate({ pathname: here.pathname, search: here.search, hash: here.hash }, { state: { ...(here.state as object | null), photo: next } });
    },
    [navigate],
  );

  return {
    openPhoto,
    viewer:
      open && message
        ? {
            message,
            photo: shown.photo,
            onClose: () => setShown(null),
            onClosed: () => {
              if (!isFocusLost()) return;
              if (shown.opener.isConnected) shown.opener.focus({ preventScroll: true });
              else focusInstead(shown.at);
            },
          }
        : null,
  };
}
