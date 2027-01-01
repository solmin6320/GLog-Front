import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { TEAM_REPO_COPY, TEAM_REPO_LIMIT_COPY } from '@/domain/messages';
import { Sentences } from '@/features/Sentences';
import { useWriteField } from '@/session';
import { useAction } from '@/shared/api';
import { paths } from '@/shared/lib/paths';
import { isBlankText } from '@/shared/lib/validators';
import { Button, InfoBox, LinkButton, ListSkeleton, SectionHeader, Select, TextField, useToast, VisuallyHidden } from '@/shared/ui';
import { repoLinkError, repoNameError, useTeamRepoLinks, type RepoLink, type RepoLinks, type TeamRepoLinksApi } from '../repoLinks';
import { RepoLinkRow } from './RepoLinkRow';
import m from './Manage.module.css';
import s from './RepoLinks.module.css';

/** 초점을 옮길 자리. 앞의 것부터 찾아 화면에 있는 첫 요소로 간다 */
type FocusAt = {
  ids: readonly string[];
  /** 막 연결한 줄 — 화면 위로 올린다 */
  top?: string;
  /** 초점을 쥔 것이 없어졌을 때만. 그새 다른 곳을 눌렀으면 빼앗지 않는다 */
  onlyIfLost?: boolean;
};

/** TM-06 레포 연결 (흐름문구 49-24 · 35-4, 시각규격 37절 15-5). 지금 그 팀의 팀장에게만 그린다 — 관리자도 팀장이 아니면 부르지 않는다 */
export function RepoLinksSection({ teamId }: { teamId: string }) {
  const repos = useTeamRepoLinks(teamId);
  const { data } = repos;
  const toast = useToast();
  const uid = useId();
  const [openId, setOpenId] = useState<string | null>(null);
  /** 비밀값을 새로 만든 연결. 이 화면을 떠날 때까지 안내 한 줄이 남는다 */
  const [renewed, setRenewed] = useState<ReadonlySet<string>>(new Set());
  const [focusAt, setFocusAt] = useState<FocusAt | null>(null);

  const ids = { name: `${uid}-name`, channel: `${uid}-channel`, notice: `${uid}-notice` };
  const rowId = (id: string) => `${uid}-row-${id}`;
  const todoId = (id: string) => `${uid}-todo-${id}`;
  const unlinkId = (id: string) => `${uid}-unlink-${id}`;

  // 줄과 폼이 생기거나 없어진 뒤에 옮긴다
  useEffect(() => {
    if (!focusAt) return;
    if (focusAt.top) document.getElementById(focusAt.top)?.scrollIntoView({ block: 'start' });
    if (focusAt.onlyIfLost && document.activeElement && document.activeElement !== document.body) return;
    for (const id of focusAt.ids) {
      const el = document.getElementById(id);
      if (!el) continue;
      el.focus({ preventScroll: focusAt.top !== undefined });
      return;
    }
  }, [focusAt]);

  const onLinked = (link: RepoLink) => {
    toast.success(TEAM_REPO_COPY.linked);
    setOpenId(link.id);
    setFocusAt({ ids: [todoId(link.id)], top: rowId(link.id) });
  };
  /** 줄이 없어졌다 — 다음 줄, 없으면 앞 줄의 [연결 해제], 하나도 없으면 레포 이름 칸 */
  const onRemoved = (linkId: string, gone: boolean) => {
    if (gone) toast.info(TEAM_REPO_COPY.gone);
    else toast.success(TEAM_REPO_COPY.unlinked);
    const order = (data?.links ?? []).map((l) => l.id);
    const at = order.indexOf(linkId);
    const near = [...order.slice(at + 1), ...order.slice(0, Math.max(at, 0)).reverse()];
    setFocusAt({ ids: [...near.map(unlinkId), ids.name, ids.notice], onlyIfLost: true });
  };

  let body;
  if (!data && !repos.error) body = <ListSkeleton rows={3} />;
  else if (!data)
    body = (
      <InfoBox
        tone="red"
        icon="alert"
        role="alert"
        action={
          <Button variant="outline" size="sm" icon="refresh" onClick={repos.reload}>
            다시 시도
          </Button>
        }
      >
        불러오지 못했어요.
      </InfoBox>
    );
  else
    body = (
      <>
        {data.channels.length === 0 ? (
          <InfoBox
            tone="mute"
            icon="info"
            action={
              <LinkButton to={paths.teamChat(teamId)} variant="outline" size="sm">
                채팅으로 가기
              </LinkButton>
            }
          >
            <span id={ids.notice} tabIndex={-1} className={s.notice}>
              {TEAM_REPO_COPY.noChannel}
            </span>
          </InfoBox>
        ) : data.links.length >= data.limit ? (
          <InfoBox tone="mute" icon="info">
            <span id={ids.notice} tabIndex={-1} className={s.notice}>
              <Sentences items={[TEAM_REPO_LIMIT_COPY.reached(data.limit)]} />
            </span>{' '}
            <Sentences items={[TEAM_REPO_LIMIT_COPY.unlinkHint]} />
          </InfoBox>
        ) : (
          <LinkForm
            data={data}
            link={repos.link}
            ids={ids}
            onLinked={onLinked}
            // 폼이 안내로 바뀌었으면 안내로, 그대로면 채널 칸으로
            onFormGone={() => setFocusAt({ ids: [ids.notice], onlyIfLost: true })}
            focusChannel={() => setFocusAt({ ids: [ids.channel, ids.notice] })}
          />
        )}
        {data.links.length > 0 ? (
          <ul className={s.list} aria-label="연결한 레포">
            {data.links.map((link) => (
              <RepoLinkRow
                key={link.id}
                link={link}
                channels={data.channels}
                repos={repos}
                open={openId === link.id}
                renewed={renewed.has(link.id)}
                ids={{ row: rowId(link.id), todo: todoId(link.id), unlink: unlinkId(link.id) }}
                onToggle={() => setOpenId(openId === link.id ? null : link.id)}
                onRenewed={() => setRenewed((now) => new Set(now).add(link.id))}
                onRemoved={(gone) => onRemoved(link.id, gone)}
              />
            ))}
          </ul>
        ) : null}
      </>
    );

  return (
    <section className={m.section} aria-labelledby="manage-repos-heading">
      <SectionHeader
        id="manage-repos-heading"
        title={TEAM_REPO_COPY.title}
        right={
          data && data.channels.length > 0 ? (
            <>
              <span aria-hidden="true">{TEAM_REPO_LIMIT_COPY.count(data.links.length, data.limit)}</span>
              <VisuallyHidden>{TEAM_REPO_LIMIT_COPY.countLabel(data.links.length, data.limit)}</VisuallyHidden>
            </>
          ) : null
        }
      />
      <p className={s.lead}>{TEAM_REPO_COPY.help}</p>
      {body}
    </section>
  );
}

function LinkForm({
  data,
  link,
  ids,
  onLinked,
  onFormGone,
  focusChannel,
}: {
  data: RepoLinks;
  link: TeamRepoLinksApi['link'];
  ids: { name: string; channel: string };
  onLinked(link: RepoLink): void;
  onFormGone(): void;
  focusChannel(): void;
}) {
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [channelError, setChannelError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  useWriteField('short', !isBlankText(name));
  // 고른 채널이 없어졌으면 맨 위 채널
  const channelId = data.channels.find((c) => c.id === picked)?.id ?? data.channels[0]?.id ?? '';

  const failName = useCallback((text: string) => {
    setNameError(text);
    nameRef.current?.focus();
  }, []);

  const connect = useAction(link, {
    errorOverrides: { TEAM_REPO_LIMIT_EXCEEDED: TEAM_REPO_LIMIT_COPY.reached(data.limit) },
    onError: (e) => {
      const where = repoLinkError(e, data.limit);
      if (where?.at === 'repo') failName(where.text);
      if (where?.at === 'channel') {
        setChannelError(where.text);
        focusChannel();
      }
      // 글자는 안내 토스트(35-4)
      if (where?.at === 'limit') onFormGone();
      return where?.at === 'repo' || where?.at === 'channel';
    },
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (connect.pending) return;
    setChannelError(null);
    const invalid = repoNameError(name);
    if (invalid) return failName(invalid);
    setNameError(null);
    const made = await connect.run(name, channelId);
    if (!made) return;
    setName('');
    onLinked(made);
  };

  return (
    <form className={s.form} onSubmit={(e) => void submit(e)} noValidate>
      <TextField
        ref={nameRef}
        id={ids.name}
        label="레포 이름"
        placeholder="주인/레포"
        value={name}
        error={nameError}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        onChange={(e) => {
          setName(e.target.value);
          setNameError(null);
        }}
      />
      <Select
        id={ids.channel}
        label="채널"
        options={data.channels.map((c) => ({ value: c.id, label: c.name }))}
        value={channelId}
        error={channelError}
        onChange={(e) => {
          setPicked(e.target.value);
          setChannelError(null);
        }}
      />
      <div className={s.go}>
        <Button type="submit" loading={connect.pending}>
          연결
        </Button>
      </div>
    </form>
  );
}
