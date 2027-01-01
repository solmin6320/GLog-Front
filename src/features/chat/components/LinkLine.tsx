import { CHAT_MSG, MSG } from '@/domain/messages';
import { Button, Icon } from '@/shared/ui';
import { useHandOver } from '../useHandOver';
import s from './chat.module.css';

/**
 * 연결 안내 줄 (49-10). 대화의 머리 아래에 있고, 답글이 대화를 덮으면 답글의 머리 아래에도 있다.
 * 읽는 문장은 useAnnouncer가 맡는다. 줄이 사라질 때 [다시 연결]에 있던 초점은 onGone이 옮긴다
 */
export function LinkLine({ offline, busy, onReconnect, onGone }: { offline: boolean; busy: boolean; onReconnect: () => Promise<void>; onGone: () => void }) {
  return (
    <div className={s.conn}>
      <Icon name="alert" size={16} />
      <span className={s.connText}>{offline ? MSG.network : CHAT_MSG.lost}</span>
      {offline ? null : <Reconnect busy={busy} onReconnect={onReconnect} onGone={onGone} />}
    </div>
  );
}

function Reconnect({ busy, onReconnect, onGone }: { busy: boolean; onReconnect: () => Promise<void>; onGone: () => void }) {
  const ref = useHandOver<HTMLSpanElement>(onGone);
  return (
    <span ref={ref} className={s.connAct}>
      <Button variant="outline" size="xs" icon="refresh" loading={busy} loadingStyle="spin" onClick={() => void onReconnect()}>
        다시 연결
      </Button>
    </span>
  );
}
