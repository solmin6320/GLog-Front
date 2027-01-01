import { useId, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Link } from 'react-router';
import { CHAT } from '@/domain/chatRules';
import { messageFor } from '@/domain/messages';
import { paths } from '@/shared/lib/paths';
import { Avatar, Button, CountBadge, Icon, Menu, MenuItem, Skeleton } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import type { ChatChannel } from '../api';
import { unreadText } from '../names';
import { useChatTeams } from '../unread';
import s from './chat.module.css';

export type SideTeam = { id: string; name: string; imageUrl: string | null };

/** 팀 줄 — 내 팀이 둘 이상이면 [팀 바꾸기] 버튼이다 (흐름문구 49-5). 메뉴는 이 줄을 감싼 칸에 놓인다 */
export function TeamRow({ team, unread, onPick, stop }: { team: SideTeam; /** 지금 팀의 안 읽은 수 — 바로 아래 채널 줄과 같은 값 */ unread: number; onPick: (teamId: string) => void; stop: () => boolean }) {
  const { teams, refresh } = useChatTeams();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const face = (
    <>
      <Avatar name={team.name} imageUrl={team.imageUrl} size={44} shape="square" />
      <span className={s.teamName}>{team.name}</span>
    </>
  );
  if (teams.length < 2) return <div className={s.team}>{face}</div>;
  return (
    <>
      <button
        type="button"
        className={cx(s.team, s.teamBtn)}
        aria-label={`${team.name}, 팀 바꾸기`}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        onClick={(e) => {
          if (anchor) return setAnchor(null);
          if (stop()) return;
          refresh();
          setAnchor(e.currentTarget);
        }}
      >
        {face}
        <Icon name="chevD" size={18} />
      </button>
      <Menu anchor={anchor} onClose={() => setAnchor(null)} label="팀 바꾸기" top={56} width="fill">
        {teams.map((t) => {
          const current = t.id === team.id;
          const count = current ? unread : t.unread;
          return (
            <MenuItem
              key={t.id}
              current={current}
              lead={<Avatar name={t.name} imageUrl={t.imageUrl} size={28} shape="square" />}
              count={count}
              description={unreadText(count)}
              onSelect={() => !current && onPick(t.id)}
            >
              {t.name}
            </MenuItem>
          );
        })}
      </Menu>
    </>
  );
}

/** 채널 칸 (흐름문구 49-5 · 시각규격 37절 5항). phone이면 이 칸이 화면 하나다 */
export function Side({
  team,
  channels,
  loading,
  currentId,
  leader,
  phone,
  onPickTeam,
  onPick,
  onCreate,
  stop,
}: {
  team: SideTeam;
  channels: readonly ChatChannel[];
  loading: boolean;
  currentId: string | null;
  leader: boolean;
  phone: boolean;
  onPickTeam: (teamId: string) => void;
  /** 채널을 누름. 막으려면 preventDefault */
  onPick: (e: MouseEvent, channelId: string) => void;
  onCreate: () => void;
  stop: () => boolean;
}) {
  const full = channels.length >= CHAT.channelMax;
  return (
    <div className={s.side}>
      <TeamRow team={team} unread={channels.reduce((n, c) => n + c.unread, 0)} onPick={onPickTeam} stop={stop} />
      <div className={s.sideHead}>
        <h2 className={s.sideTitle}>채널</h2>
        {leader && !loading && !full ? (
          <Button variant="outline" size="xs" icon="plus" onClick={onCreate}>
            채널 만들기
          </Button>
        ) : null}
      </div>
      {leader && full ? <p className={s.sideNote}>{messageFor({ code: 'CHAT_CHANNEL_LIMIT_EXCEEDED' })}</p> : null}
      {loading ? (
        <div className={s.skSide} aria-hidden="true">
          {[90, 130, 110, 150].map((w) => (
            <Skeleton key={w} width={w} height={16} />
          ))}
        </div>
      ) : (
        <ChannelList channels={channels} teamId={team.id} currentId={currentId} phone={phone} onPick={onPick} />
      )}
    </div>
  );
}

/** Tab으로 한 번 들어가고(지금 채널, 없으면 첫 채널) ↑↓로 옮긴다. Enter로 연다 (49-14) */
function ChannelList({
  channels,
  teamId,
  currentId,
  phone,
  onPick,
}: {
  channels: readonly ChatChannel[];
  teamId: string;
  currentId: string | null;
  phone: boolean;
  onPick: (e: MouseEvent, channelId: string) => void;
}) {
  const id = useId();
  const [focused, setFocused] = useState<string | null>(null);
  const has = (c: string | null) => c !== null && channels.some((x) => x.id === c);
  const tabId = has(focused) ? focused : has(currentId) ? currentId : (channels[0]?.id ?? null);

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!step || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    const links = Array.from(e.currentTarget.querySelectorAll('a'));
    links[links.indexOf(e.target as HTMLAnchorElement) + step]?.focus();
  };

  return (
    <ul
      className={s.channels}
      aria-label="채널"
      onKeyDown={onKeyDown}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(null);
      }}
    >
      {channels.map((c) => {
        const current = c.id === currentId;
        const description = [unreadText(c.unread), c.muted ? '알림 꺼짐' : null].filter(Boolean).join(', ');
        return (
          <li key={c.id}>
            <Link
              to={paths.teamChatChannel(teamId, c.id)}
              // 휴대폰의 [뒤로]가 기록을 되돌려도 되는지 — 목록에서 들어갔을 때만 (49-3)
              state={phone ? { fromList: true } : undefined}
              className={cx(s.channel, c.unread > 0 && s.unread, current && s.on)}
              data-channel={c.id}
              tabIndex={c.id === tabId ? 0 : -1}
              aria-current={current ? 'page' : undefined}
              aria-describedby={description ? `${id}-${c.id}` : undefined}
              onFocus={() => setFocused(c.id)}
              onClick={(e) => onPick(e, c.id)}
            >
              <span className={s.chName}>{c.name}</span>
              {c.muted ? <Icon name="bellOff" size={16} className={s.muted} /> : null}
              <CountBadge count={c.unread} />
              {phone ? <Icon name="chevR" size={18} className={s.chChev} /> : null}
            </Link>
            {description ? (
              <span id={`${id}-${c.id}`} hidden>
                {description}
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
