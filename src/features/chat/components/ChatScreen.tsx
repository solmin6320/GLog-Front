import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import type { ChatMessage } from '@/domain/chatMessages';
import { CHAT_MSG, MSG } from '@/domain/messages';
import { Sentences } from '@/features/Sentences';
import { TeamChatMembersOnly, useTeamScope } from '@/guards';
import { useHoldGate } from '@/features/writing';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useViewer } from '@/session';
import { useAction } from '@/shared/api';
import { useMarkPageHeading } from '@/shared/lib/pageHeading';
import { paths } from '@/shared/lib/paths';
import { useVisibleHeight } from '@/shared/lib/visibleHeight';
import { Button, FullState, PageContainer, useConfirm, useToast } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import type { ChatChannel } from '../api';
import { useTeamChat } from '../hooks';
import { useAnnouncer } from '../useAnnouncer';
import { isFocusLost } from '../useHandOver';
import { usePhone, useTouch } from '../useMedia';
import { useMessageEdit } from '../useMessageEdit';
import { ChannelNameDialog } from './ChannelNameDialog';
import { ChannelNotice, LeftTeam, NoChannels } from './Notices';
import { Room } from './Room';
import { Side } from './Side';
import s from './chat.module.css';

/** 화면 제목 — 휴대폰의 채널 목록에서만 보인다 (49-3) */
function Title({ shown }: { shown: boolean }) {
  useMarkPageHeading();
  return <h1 className={shown ? s.h1 : 'visually-hidden'}>팀 채팅</h1>;
}

/** 팀원이 보는 채팅 화면 — 주소 · 초점 · 채널과 메시지의 동작을 잇는다. 데이터는 useTeamChat이 갖고 있다 */
export function ChatScreen() {
  const { team, refetch } = useTeamScope();
  const { channelId = null } = useParams();
  const viewer = useViewer();
  const phone = usePhone();
  const touch = useTouch();
  const navigate = useNavigate();
  const fromList = (useLocation().state as { fromList?: boolean } | null)?.fromList === true;
  const toast = useToast();
  const confirm = useConfirm();
  const { held, stop } = useHoldGate();
  const view = useTeamChat(team.id, channelId);
  const { stage, channel, channels, actions, defaultChannelId } = view;
  const spoken = useAnnouncer(view, viewer.id, held);
  const leader = team.viewerRole === 'LEADER';
  const me = useMemo(
    () => ({ id: viewer.id, nickname: viewer.nickname, githubLogin: viewer.githubLogin, profileImageUrl: viewer.profileImageUrl }),
    [viewer.id, viewer.nickname, viewer.githubLogin, viewer.profileImageUrl],
  );

  useVisibleHeight();
  useDocumentTitle(channelId && channel?.name ? `${channel.name} · ${team.name}` : '팀 채팅');

  const titleRef = useRef<HTMLHeadingElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const focusField = useCallback(() => fieldRef.current?.focus({ preventScroll: true }), []);

  /* ---------- 고치던 글 · 쓰던 글 ---------- */

  const editor = useMessageEdit(view, channelId, focusField);
  const draft = view.composer.draft.text.trim() ? view.composer.draft.text : '';
  const kept = [draft, editor.written].filter(Boolean);
  // 보내던 글은 거절된 뒤에 입력칸으로 돌아온다. 그때까지 안내를 바꾸지 않는다
  const keeping = kept.length > 0 || view.composer.pending.length > 0;

  /* ---------- 주소 (49-3) ---------- */

  const list = paths.teamChat(team.id);
  const none = stage === 'ready' && channels.length === 0 && (channelId === null || channel?.stage === 'missing' || (channel?.stage === 'deleted' && !keeping));
  // 767을 넘는 화면은 목록만 있는 때가 없다 — 마지막에 본 채널을 연다
  const opensDefault = stage === 'ready' && channelId === null && !phone ? defaultChannelId : null;
  useEffect(() => {
    if (opensDefault) void navigate(paths.teamChatChannel(team.id, opensDefault), { replace: true });
    // 없어진 채널의 주소에 머물지 않는다 — 채널이 만들어지면 그 채널이 열린다
    else if (none && channelId !== null) void navigate(list, { replace: true });
  }, [opensDefault, none, channelId, list, navigate, team.id]);

  const goToList = () => void (fromList ? navigate(-1) : navigate(list, { replace: true }));
  const back = phone
    ? {
        to: list,
        onClick: (e: MouseEvent) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          if (!stop()) goToList();
        },
      }
    : null;

  /* ---------- 초점 (49-14) ---------- */

  /** 회원이 고른 채널. 열리면 마우스 기기는 입력칸, 손가락 기기는 채널 이름으로 초점을 옮긴다 */
  const picked = useRef<string | null>(null);
  // 주소가 막 바뀐 첫 그리기에는 앞 채널이 남아 있다
  const pickedStage = channel?.id === channelId ? channel?.stage : 'loading';
  useLayoutEffect(() => {
    if (picked.current === null || picked.current !== channelId) return;
    const opened = pickedStage === 'ready';
    if (opened || touch || pickedStage !== 'loading') picked.current = null;
    if (opened && !touch) focusField();
    // 휴대폰 폭에서는 누른 줄이 사라졌다. 여는 동안 초점을 채널 이름에 둔다
    else if (touch || phone || pickedStage === 'failed') titleRef.current?.focus({ preventScroll: true });
  }, [channelId, pickedStage, touch, phone, focusField]);

  // 휴대폰에서 목록으로 돌아오면 보던 채널의 줄로
  const sideRef = useRef<HTMLDivElement>(null);
  const seen = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (channelId !== null) seen.current = channelId;
    else if (seen.current !== null && phone) {
      const row = sideRef.current?.querySelector<HTMLElement>(`[data-channel="${CSS.escape(seen.current)}"]`) ?? sideRef.current?.querySelector<HTMLElement>('[data-channel]');
      seen.current = null;
      if (isFocusLost()) row?.focus();
    }
  }, [channelId, phone]);

  const onPick = (e: MouseEvent, id: string) => {
    // 새 탭으로 여는 것은 막지 않는다
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (stop()) return e.preventDefault();
    if (id !== channelId) picked.current = id;
    else {
      e.preventDefault();
      if (!touch) focusField();
    }
  };
  const openChannel = (id: string, replace = false) => {
    picked.current = id;
    void navigate(paths.teamChatChannel(team.id, id), { replace, state: phone ? { fromList: channelId === null || fromList } : undefined });
  };

  /* ---------- 메시지 ---------- */

  const { open: openEdit } = editor;
  const onEdit = useCallback((m: ChatMessage) => !stop() && openEdit(m), [stop, openEdit]);

  const [removingId, setRemovingId] = useState<string | null>(null);
  const { run: runRemove } = useAction((m: ChatMessage) => actions.remove(m), {
    rateLimit: 'deleteChatMessage',
    errorOverrides: { FORBIDDEN: MSG.server },
    onError: (e) => e.code === 'FORBIDDEN' && !actions.isStillMember(),
  });
  const onRemove = useCallback(
    async (m: ChatMessage) => {
      if (stop()) return;
      const ok = await confirm({ title: '메시지를 삭제할까요?', body: '삭제한 메시지는 되돌릴 수 없어요.', confirmLabel: '삭제', tone: 'danger' });
      if (!ok || stop()) return;
      setRemovingId(m.id);
      const result = await runRemove(m);
      setRemovingId(null);
      if (result === 'deleted') toast.success(MSG.deleted);
      if (result === 'gone') toast.info(CHAT_MSG.messageGone);
    },
    [stop, confirm, runRemove, toast],
  );

  /* ---------- 채널 (49-12) ---------- */

  const [dialog, setDialog] = useState<{ channel: { id: string; name: string } | null } | null>(null);
  /** 그새 팀장이 아니게 됐다. 팀원도 아니면 화면이 '팀을 떠남'으로 바뀌어 있다 */
  const onNotLeader = () => {
    if (!actions.isStillMember()) return;
    toast.error(CHAT_MSG.channelLeaderOnly);
    refetch();
  };
  const removeChannel = useAction((id: string) => actions.deleteChannel(id), {
    onError: (e) => {
      if (e.code !== 'FORBIDDEN') return false;
      onNotLeader();
      return true;
    },
  });
  const onCreate = () => {
    if (!stop()) setDialog({ channel: null });
  };
  const onRename = () => {
    if (channel) setDialog({ channel: { id: channel.id, name: channel.name } });
  };
  const onDeleteChannel = async () => {
    if (!channel || removeChannel.pending) return;
    const { id, name } = channel;
    const ok = await confirm({
      title: `'${name}' 채널을 삭제할까요?`,
      body: <Sentences items={['이 채널의 메시지가 모두 사라져요.', '되돌릴 수 없어요.']} />,
      confirmLabel: '삭제',
      tone: 'danger',
    });
    if (!ok || stop()) return;
    const result = await removeChannel.run(id);
    if (result === 'gone') toast.info(CHAT_MSG.channelGone);
    if (result !== 'deleted') return;
    toast.success(CHAT_MSG.channelDeleted);
    const top = channels.find((c) => c.id !== id);
    if (phone) goToList();
    else if (top) openChannel(top.id, true);
    else void navigate(list, { replace: true });
  };

  const onPickTeam = (teamId: string) => {
    if (!stop()) void navigate(paths.teamChat(teamId));
  };

  /* ---------- 그리기 ---------- */

  const channelStage = channel?.stage;
  if (stage === 'forbidden') return <TeamChatMembersOnly />;
  if (stage === 'left') return <LeftTeam texts={kept} />;
  if (stage === 'notFound' || stage === 'failed') {
    return (
      <PageContainer>
        <FullState kind={stage === 'notFound' ? 'notFound' : view.error?.category === 'network' ? 'network' : 'server'} onRetry={actions.retry} />
      </PageContainer>
    );
  }

  const onlyList = phone && (channelId === null || none);
  const showSide = !none && (!phone || channelId === null);
  const showRoom = !none && (!phone || channelId !== null);
  return (
    <div className={cx(s.page, onlyList && s.list)} data-chat={onlyList ? 'list' : 'room'} data-page-width="xl">
      <Title shown={onlyList} />
      <div className={s.panel} data-split={showSide && showRoom ? '' : undefined} ref={sideRef}>
        {none ? <NoChannels team={team} leader={leader} replaced={channelId !== null} onPickTeam={onPickTeam} onCreate={onCreate} stop={stop} /> : null}
        {showSide ? (
          <Side
            team={team}
            channels={channels}
            loading={stage === 'loading'}
            currentId={channelStage === 'deleted' || channelStage === 'missing' ? null : channelId}
            leader={leader}
            phone={phone}
            onPickTeam={onPickTeam}
            onPick={onPick}
            onCreate={onCreate}
            stop={stop}
          />
        ) : null}
        {showRoom ? (
          stage === 'ready' && (channelStage === 'deleted' || channelStage === 'missing') ? (
            <ChannelNotice
              key={channelStage}
              kind={channelStage}
              texts={channelStage === 'deleted' ? kept : []}
              replaced={channelStage === 'deleted' || fromList}
              action={
                phone ? (
                  <Button variant="outline" onClick={goToList}>
                    채널 목록으로
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Room
              view={view}
              me={me}
              leader={leader}
              touch={touch}
              held={held}
              back={back}
              editor={editor}
              removingId={removingId}
              titleRef={titleRef}
              fieldRef={fieldRef}
              onEdit={onEdit}
              onRemove={onRemove}
              onRename={onRename}
              onDeleteChannel={() => void onDeleteChannel()}
              stop={stop}
              focusField={focusField}
            />
          )
        ) : null}
      </div>
      {dialog ? (
        <ChannelNameDialog
          channel={dialog.channel}
          actions={actions}
          onClose={() => setDialog(null)}
          onCreated={(c: ChatChannel) => openChannel(c.id)}
          onForbidden={onNotLeader}
        />
      ) : null}
      <div className="visually-hidden" aria-live="polite">
        <span key={spoken.id}>{spoken.text}</span>
      </div>
    </div>
  );
}

