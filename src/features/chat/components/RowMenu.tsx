import { useCallback, useState, type ReactNode } from 'react';
import { messageTime, type ChatMessage } from '@/domain/chatMessages';
import { Menu, MenuItem } from '@/shared/ui';
import { whose } from '../names';

/**
 * 손가락 기기의 메시지 ⋯ 메뉴 (흐름문구 49-5 · 49-15). 답글은 대화에만 있고, 수정과 삭제는 내 메시지에만 있다.
 * node는 스크롤되는 칸 밖(position이 있는 조상)에 그린다.
 */
export function useRowMenu({
  messages,
  me,
  stop,
  onReply,
  onEdit,
  onRemove,
}: {
  messages: readonly ChatMessage[];
  me: string;
  stop: () => boolean;
  onReply?: (m: ChatMessage) => void;
  onEdit: (m: ChatMessage) => void;
  onRemove: (m: ChatMessage) => void;
}): { openId: string | null; onMenu: (m: ChatMessage, anchor: HTMLElement) => void; node: ReactNode } {
  const [menu, setMenu] = useState<{ message: ChatMessage; anchor: HTMLElement } | null>(null);
  const close = useCallback(() => setMenu(null), []);
  // 열어 둔 메시지가 사라지면 닫는다
  const open = menu && messages.some((m) => m.id === menu.message.id && !m.deleted) ? menu : null;
  const onMenu = useCallback(
    (message: ChatMessage, anchor: HTMLElement) => {
      if (!stop()) setMenu((now) => (now?.anchor === anchor ? null : { message, anchor }));
    },
    [stop],
  );
  const mine = open?.message.author?.id === me;
  return {
    openId: open?.message.id ?? null,
    onMenu,
    node: (
      <Menu anchor={open?.anchor ?? null} onClose={close} label={open ? `${whose(open.message, me)} 메시지 메뉴, ${messageTime(open.message.createdAt)}` : ''}>
        {onReply ? <MenuItem onSelect={() => open && onReply(open.message)}>답글</MenuItem> : null}
        {mine ? <MenuItem onSelect={() => onEdit(open.message)}>수정</MenuItem> : null}
        {mine ? (
          <MenuItem danger onSelect={() => onRemove(open.message)}>
            삭제
          </MenuItem>
        ) : null}
      </Menu>
    ),
  };
}
