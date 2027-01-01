import { useRef, useState, type ReactNode } from 'react';
import { MSG, TEAM_REPO_COPY } from '@/domain/messages';
import { Sentences } from '@/features/Sentences';
import { useAction } from '@/shared/api';
import { useCopyText } from '@/shared/lib/useCopyText';
import { Button, Card, SectionHeader, Select, useConfirm, useToast, VisuallyHidden } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import { repoLinkError, type RepoLink, type RepoLinks, type TeamRepoLinksApi } from '../repoLinks';
import s from './RepoLinks.module.css';

type RowIds = { row: string; todo: string; unlink: string };

/** 연결한 레포 한 줄 — 채널 고르기 · [연결 방법 보기] · [연결 해제] (흐름문구 49-24) */
export function RepoLinkRow({
  link,
  channels,
  repos,
  open,
  renewed,
  ids,
  onToggle,
  onRenewed,
  onRemoved,
}: {
  link: RepoLink;
  channels: RepoLinks['channels'];
  repos: TeamRepoLinksApi;
  open: boolean;
  renewed: boolean;
  ids: RowIds;
  onToggle(): void;
  onRenewed(): void;
  /** 이 줄이 목록에서 없어졌다. gone = 다른 탭에서 이미 해제했다 */
  onRemoved(gone: boolean): void;
}) {
  const confirm = useConfirm();
  const unlink = useAction(repos.unlink);
  const { repoFullName: repo } = link;
  const nameId = `${ids.row}-name`;

  const onUnlink = async () => {
    const ok = await confirm({
      title: TEAM_REPO_COPY.unlinkTitle(repo),
      body: <Sentences items={TEAM_REPO_COPY.unlinkBody} />,
      confirmLabel: '연결 해제',
      tone: 'danger',
    });
    if (!ok) return;
    const result = await unlink.run(link.id);
    if (result) onRemoved(result === 'gone');
  };

  return (
    <li id={ids.row} className={s.item}>
      <div className={s.row}>
        <b id={nameId} className={s.repo}>
          {repo}
        </b>
        <ChannelSelect link={link} channels={channels} change={repos.changeChannel} onGone={() => onRemoved(true)} />
        <span className={s.btns}>
          {/* 글자가 줄마다 같아 어느 레포인지 설명으로 읽힌다 */}
          <Button variant="outline" size="sm" className={cx(open && s.on)} aria-expanded={open} aria-describedby={nameId} onClick={onToggle}>
            연결 방법 보기
          </Button>
          <Button id={ids.unlink} variant="danger" size="sm" aria-describedby={nameId} loading={unlink.pending} onClick={() => void onUnlink()}>
            연결 해제
          </Button>
        </span>
      </div>
      {open ? <Todo link={link} titleId={ids.todo} renewed={renewed} regenerate={repos.regenerateSecret} onRenewed={onRenewed} onGone={() => onRemoved(true)} /> : null}
    </li>
  );
}

/** 고르면 바로 저장한다. 저장하는 동안 또 고르면(키보드의 ↑↓) 끝난 뒤 마지막에 고른 것을 저장한다 */
function ChannelSelect({ link, channels, change, onGone }: { link: RepoLink; channels: RepoLinks['channels']; change: TeamRepoLinksApi['changeChannel']; onGone(): void }) {
  const toast = useToast();
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const next = useRef<string | null>(null);
  const saving = useRef(false);
  const save = useAction(change, {
    onError: (e) => {
      if (e.code !== 'NOT_FOUND') return false;
      setError(repoLinkError(e, 0)?.text ?? null);
      return true;
    },
  });

  const onPick = async (channelId: string) => {
    setError(null);
    setPicked(channelId);
    next.current = channelId;
    if (saving.current) return;
    saving.current = true;
    let result;
    while (next.current !== null && result !== 'gone') {
      const to: string = next.current;
      next.current = null;
      setError(null);
      result = await save.run(link.id, to);
    }
    saving.current = false;
    // 저장된 채널로 — 실패했으면 전의 것이다
    setPicked(null);
    if (result === 'gone') onGone();
    else if (result) toast.success(MSG.saved);
  };

  const options = channels.some((c) => c.id === link.channel.id) ? channels : [link.channel, ...channels];
  return (
    <Select
      className={s.chan}
      aria-label={TEAM_REPO_COPY.rowChannel(link.repoFullName)}
      options={options.map((c) => ({ value: c.id, label: c.name }))}
      value={picked ?? link.channel.id}
      error={error}
      onChange={(e) => void onPick(e.target.value)}
    />
  );
}

/** GitHub 화면에서 찾을 낱말. 화면의 글자 그대로 쓴다 */
const Word = ({ children }: { children: ReactNode }) => <b className={s.word}>{children}</b>;

/** 가린 비밀값의 점. 실제 길이를 드러내지 않게 늘 16개다 */
const DOTS = '•'.repeat(16);

/** GitHub에서 할 일. 비밀값은 [보기]를 눌러야 DOM에 들어간다 */
function Todo({
  link,
  titleId,
  renewed,
  regenerate,
  onRenewed,
  onGone,
}: {
  link: RepoLink;
  titleId: string;
  renewed: boolean;
  regenerate: TeamRepoLinksApi['regenerateSecret'];
  onRenewed(): void;
  onGone(): void;
}) {
  const [shown, setShown] = useState(false);
  const copy = useCopyText();
  const confirm = useConfirm();
  const toast = useToast();
  const renew = useAction(regenerate);

  const onRenew = async () => {
    const ok = await confirm({ title: TEAM_REPO_COPY.secretTitle, body: <Sentences items={TEAM_REPO_COPY.secretBody} />, confirmLabel: '새로 만들기', tone: 'danger' });
    if (!ok) return;
    const result = await renew.run(link.id);
    if (!result) return;
    if (result === 'gone') return onGone();
    toast.success(TEAM_REPO_COPY.secretRenewed);
    onRenewed();
  };

  return (
    <Card className={s.todo}>
      <SectionHeader as="h3" id={titleId} title="GitHub에서 할 일" focusTarget />
      <ol className={s.steps}>
        <li>
          <p>
            레포의 <Word>Settings › Webhooks</Word>에서 <Word>Add webhook</Word>을 누르세요.
          </p>
        </li>
        <li>
          <p>
            <Word>Payload URL</Word>에 이 주소를 붙여 넣으세요.
          </p>
          <div className={s.val}>
            <code>{link.webhookUrl}</code>
            <span className={s.acts}>
              <Button variant="outline" size="sm" icon="copy" onClick={() => void copy(link.webhookUrl)}>
                주소 복사
              </Button>
            </span>
          </div>
        </li>
        <li>
          <p>
            <Word>Content type</Word>은 <Word>application/json</Word>을 고르세요.
          </p>
        </li>
        <li>
          <p>
            <Word>Secret</Word>에 이 비밀값을 붙여 넣으세요.
          </p>
          <div className={s.val}>
            <code>
              {shown ? (
                link.webhookSecret
              ) : (
                <>
                  <span aria-hidden="true">{DOTS}</span>
                  <VisuallyHidden>{TEAM_REPO_COPY.secretHidden}</VisuallyHidden>
                </>
              )}
            </code>
            <span className={s.acts}>
              <Button variant="outline" size="sm" onClick={() => setShown(!shown)}>
                {shown ? '가리기' : '보기'}
              </Button>
              <Button variant="outline" size="sm" icon="copy" aria-label="비밀값 복사" onClick={() => void copy(link.webhookSecret)}>
                복사
              </Button>
              <Button variant="outline" size="sm" icon="refresh" loading={renew.pending} onClick={() => void onRenew()}>
                새로 만들기
              </Button>
            </span>
          </div>
          {renewed ? (
            <p className={s.renewed}>
              이미 만든 웹훅이 있으면 <Word>Edit</Word>에서 <Word>Secret</Word>만 바꾸고 <Word>Update webhook</Word>을 누르세요.
            </p>
          ) : null}
        </li>
        <li>
          <p>
            <Word>Let me select individual events</Word>에서 <Word>Issues</Word>와 <Word>Issue comments</Word>만 고르세요.
          </p>
        </li>
        <li>
          <p>
            <Word>Add webhook</Word>을 누르면 끝나요.
          </p>
        </li>
      </ol>
    </Card>
  );
}
