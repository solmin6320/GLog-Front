/**
 * 읽음 묶기 (흐름문구 49-7 · 49-18) — 채널과 스레드가 하나씩 쓴다. 3초에 한 번까지 보내고, 채널을 떠나거나 탭이 숨을 때 남은 것을 보낸다.
 * 실패하면 말하지 않고 다음 때 다시 보낸다. 앞선 메시지로 되돌아가지 않는다.
 */
import { CHAT } from '@/domain/chatRules';

/** again = 보내는 사이에 다시 보내야 하게 됐다 */
type Mark = { want: string; sent: string | null; sending: boolean; again: boolean };

export function createReadMarks(send: (channelId: string, messageId: string) => Promise<void>) {
  const marks = new Map<string, Mark>();
  let lastAt = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const waiting = () => [...marks].filter(([, m]) => m.want !== m.sent && !m.sending);

  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    for (const [channelId, mark] of waiting()) {
      const { want } = mark;
      lastAt = Date.now();
      mark.sending = true;
      send(channelId, want).then(
        () => {
          mark.sending = false;
          mark.sent = mark.again ? null : want;
          mark.again = false;
          // 보내는 사이에 더 읽었다
          schedule();
        },
        () => {
          mark.sending = false;
        },
      );
    }
  };
  const schedule = () => {
    if (timer !== undefined || !waiting().length) return;
    const left = lastAt + CHAT.readGapMs - Date.now();
    if (left <= 0) flush();
    else timer = setTimeout(flush, left);
  };

  return {
    /** 이 메시지까지 읽었다 */
    mark(channelId: string, messageId: string) {
      const known = marks.get(channelId);
      if (!known) marks.set(channelId, { want: messageId, sent: null, sending: false, again: false });
      else if (messageId > known.want) known.want = messageId;
      schedule();
    },
    /**
     * 이미 읽었다고 알린 메시지의 알림이 뒤늦게 왔다 — 한 번 더 알린다. 서버는 스레드에서 읽은 자리를 저장하지 않는다(49-18).
     * 아직 읽지 않은 것이면 읽을 때 mark가 알린다
     */
    again(channelId: string, messageId: string) {
      const m = marks.get(channelId);
      if (!m || messageId > m.want) return;
      if (m.sending) m.again = true;
      else m.sent = null;
      schedule();
    },
    /** 읽었지만 서버가 아직 모른다 — 다시 읽은 채널 목록의 숫자를 믿지 않는다 */
    isWaiting: (channelId: string) => {
      const m = marks.get(channelId);
      return m !== undefined && m.want !== m.sent;
    },
    /** 채널을 떠나거나 탭이 숨는다 — 남은 것을 바로 보낸다 */
    flush,
    forget: (channelId: string) => void marks.delete(channelId),
  };
}
