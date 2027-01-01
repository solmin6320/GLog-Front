import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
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
import { useFileDownload } from '../attachments';
import type { ChatChannel } from '../api';
import { useTeamChat } from '../hooks';
import { useAnnouncer } from '../useAnnouncer';
import { isFocusLost } from '../useHandOver';
import { usePhone, useTouch, useWide } from '../useMedia';
import { useMessageEdit } from '../useMessageEdit';
import { usePhotoViewer, type PhotoPlace } from '../usePhotoViewer';
import { ChannelNameDialog } from './ChannelNameDialog';
import type { FileActions } from './MessageFiles';
import { ChannelNotice, LeftTeam, NoChannels } from './Notices';
import { PhotoViewer } from './PhotoViewer';
import { Room } from './Room';
import { Side } from './Side';
import { ThreadPanel } from './ThreadPanel';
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
  const [query] = useSearchParams();
  const threadId = channelId === null ? null : query.get('thread') || null;
  const message = query.get('message') || null;
  const viewer = useViewer();
  const phone = usePhone();
  const wide = useWide();
  const touch = useTouch();
  const navigate = useNavigate();
  // fromList = 휴대폰의 목록에서 왔다, opened = 대화에서 답글을 열었다 — 되돌릴 기록이 있다
  const { fromList = false, opened = false } = (useLocation().state as { fromList?: boolean; opened?: boolean } | null) ?? {};
  const toast = useToast();
  const confirm = useConfirm();
  const { held, stop } = useHoldGate();
  const view = useTeamChat(team.id, channelId, { thread: threadId, message });
  const { stage, channel, channels, actions, defaultChannelId } = view;
  // 주소가 막 바뀐 첫 그리기에는 앞 스레드가 남아 있다. 채널이 없어지면 스토어가 스레드를 닫는다
  const thread = threadId !== null && view.thread?.id === threadId ? view.thread : null;
  const covered = thread !== null && !wide;
  const { setCovered } = actions;
  useLayoutEffect(() => setCovered(covered), [setCovered, covered]);
  const spoken = useAnnouncer(view, viewer.id, held, covered);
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
  const threadTitleRef = useRef<HTMLHeadingElement>(null);
  const replyRef = useRef<HTMLTextAreaElement>(null);
  const focusFieldOf = useCallback((m: ChatMessage) => (m.parentId ? replyRef : fieldRef).current?.focus({ preventScroll: true }), []);

  /* ---------- 고치던 글 · 쓰던 글 ---------- */

  const editor = useMessageEdit(view, channelId, threadId, focusFieldOf);
  const draft = view.composer.draft.text.trim() ? view.composer.draft.text : '';
  const replyDraft = view.replyComposer.draft.text.trim() ? view.replyComposer.draft.text : '';
  const kept = [draft, replyDraft, editor.written].filter(Boolean);
  const keptReplies = [replyDraft, editor.edit?.at === 'thread' ? editor.written : ''].filter(Boolean);
  // 보내던 글은 거절된 뒤에 입력칸으로 돌아온다. 그때까지 안내를 바꾸지 않는다
  const keeping = kept.length > 0 || view.composer.pending.length > 0 || view.replyComposer.pending.length > 0;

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

  // 맨 아래로 간 뒤에 새로고침하면 옛 메시지로 돌아가지 않게 주소에서 뺀다(49-19)
  const jump = channel?.id === channelId ? channel?.jump : undefined;
  const lastJump = useRef(jump);
  useEffect(() => {
    const before = lastJump.current;
    lastJump.current = jump;
    if (before === undefined || jump === undefined || before === jump || channelId === null || threadId !== null || message === null) return;
    void navigate(paths.teamChatChannel(team.id, channelId), { replace: true, state: { fromList } });
  }, [jump, channelId, threadId, message, fromList, navigate, team.id]);

  // 목록에서 온 기록까지는 답글을 열었으면 두 칸이다
  const goToList = () => void (fromList ? navigate(opened && threadId !== null ? -2 : -1) : navigate(list, { replace: true }));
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

  /* ---------- 답글 (49-15) ---------- */

  /** 회원이 연 스레드. 열리면 마우스 기기는 답글 입력칸, 손가락 기기는 제목으로 초점을 옮긴다 */
  const pickedThread = useRef<string | null>(null);
  const hasField = thread?.root != null;
  useLayoutEffect(() => {
    if (pickedThread.current === null || pickedThread.current !== thread?.id) return;
    const el = touch ? threadTitleRef.current : replyRef.current;
    if (!el) return;
    pickedThread.current = null;
    el.focus({ preventScroll: true });
  }, [thread?.id, hasField, touch]);
  const openThread = useCallback(
    (m: ChatMessage) => {
      if (channelId === null || stop()) return;
      if (threadId === m.id) return touch ? undefined : replyRef.current?.focus({ preventScroll: true });
      pickedThread.current = m.id;
      // 답글을 연 채로 다른 답글을 열면 기록을 더 쌓지 않는다 — 닫으면 대화다
      void navigate(paths.teamChatChannel(team.id, channelId, { thread: m.id }), { replace: threadId !== null, state: { fromList, opened: threadId === null || opened } });
    },
    [channelId, threadId, touch, stop, navigate, team.id, fromList, opened],
  );
  const closeThread = () => {
    // 원래 메시지가 없으면 입력칸도 상자도 없다. 상자가 있는 대화로 돌아가게 둔다
    if (channelId === null || (thread?.root && stop())) return;
    if (opened) void navigate(-1);
    else void navigate(paths.teamChatChannel(team.id, channelId), { replace: true, state: { fromList } });
  };

  // 닫으면 그 메시지의 '답글 N개' → ⋯ → 메시지로. 메뉴와 마우스 버튼은 닫을 때 보이지 않는다
  const threadBefore = useRef({ channelId, threadId });
  const roomRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const before = threadBefore.current;
    threadBefore.current = { channelId, threadId };
    if (before.threadId === null || threadId !== null || before.channelId !== channelId || !isFocusLost()) return;
    const id = CSS.escape(before.threadId);
    const back = [`[data-replies="${id}"]`, `[data-message="${id}"] [data-more]`, `[data-message="${id}"]`].map((q) => roomRef.current?.querySelector<HTMLElement>(q)).find(Boolean);
    if (back) back.focus({ preventScroll: true });
    else if (touch) titleRef.current?.focus({ preventScroll: true });
    else focusField();
  }, [channelId, threadId, touch, focusField]);

  const onPick = (e: MouseEvent, id: string) => {
    // 새 탭으로 여는 것은 막지 않는다
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (stop()) return e.preventDefault();
    if (id !== channelId) picked.current = id;
    else {
      e.preventDefault();
      if (covered) closeThread();
      else if (!touch) focusField();
    }
  };
  const openChannel = (id: string, replace = false) => {
    picked.current = id;
    void navigate(paths.teamChatChannel(team.id, id), { replace, state: phone ? { fromList: channelId === null || fromList } : undefined });
  };

  /* ---------- 메시지 ---------- */

  const { open: openEdit } = editor;
  const onEdit = useCallback((m: ChatMessage) => !stop() && openEdit(m, 'room'), [stop, openEdit]);
  const onEditInThread = useCallback((m: ChatMessage) => !stop() && openEdit(m, 'thread'), [stop, openEdit]);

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

  /* ---------- 사진과 파일 (49-22) ---------- */

  const downloads = useFileDownload(actions.renewFiles);
  const { download } = downloads;
  const { openPhoto, viewer: photo } = usePhotoViewer(view, (at) => {
    const [title, input] = at === 'thread' ? [threadTitleRef, replyRef] : [titleRef, fieldRef];
    (touch ? title : input).current?.focus({ preventScroll: true });
  });
  const { renewFiles } = actions;
  const [roomFiles, threadFiles] = useMemo(() => {
    const at = (place: PhotoPlace): FileActions => ({
      onPhoto: (m, id, opener) => openPhoto(m, id, place, opener),
      onDownload: (m, file) => void download(m, file),
      renew: renewFiles,
    });
    return [at('room'), at('thread')];
  }, [openPhoto, download, renewFiles]);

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
      body: <Sentences items={['이 채널의 메시지가 모두 사라져요.', '이 채널에 연결한 레포도 함께 해제돼요.', '되돌릴 수 없어요.']} />,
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

  const mute = useAction((id: string, muted: boolean) => actions.setMuted(id, muted), {
    errorOverrides: { FORBIDDEN: MSG.server },
    onError: (e) => e.code === 'FORBIDDEN' && !actions.isStillMember(),
  });
  const onMute = async (muted: boolean) => {
    if (!channel || mute.pending) return;
    const result = await mute.run(channel.id, muted);
    if (result === 'gone') toast.info(CHAT_MSG.channelGone);
    if (result === 'saved') toast.success(muted ? CHAT_MSG.muted : CHAT_MSG.unmuted);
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
          <div ref={roomRef} className={s.stage} data-beside={thread && wide ? '' : undefined}>
            {stage === 'ready' && (channelStage === 'deleted' || channelStage === 'missing') ? (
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
                covered={covered}
                threadId={threadId}
                downloading={downloads.busy}
                files={roomFiles}
                titleRef={titleRef}
                fieldRef={fieldRef}
                onReply={openThread}
                onEdit={onEdit}
                onRemove={onRemove}
                onRename={onRename}
                onDeleteChannel={() => void onDeleteChannel()}
                onMute={(muted) => void onMute(muted)}
                stop={stop}
                focusField={focusField}
              />
            )}
            {thread ? (
              <ThreadPanel
                key={thread.id}
                view={view}
                thread={thread}
                covers={covered}
                me={me}
                touch={touch}
                held={held}
                editor={editor}
                removingId={removingId}
                downloading={downloads.busy}
                files={threadFiles}
                titleRef={threadTitleRef}
                fieldRef={replyRef}
                kept={keptReplies}
                replaced={opened}
                onEdit={onEditInThread}
                onRemove={onRemove}
                stop={stop}
                onClose={closeThread}
              />
            ) : null}
          </div>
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
      {photo ? <PhotoViewer message={photo.message} start={photo.photo} files={downloads} renew={renewFiles} onClose={photo.onClose} onClosed={photo.onClosed} /> : null}
      <div className="visually-hidden" aria-live="polite">
        <span key={spoken.id}>{spoken.text}</span>
      </div>
    </div>
  );
}

