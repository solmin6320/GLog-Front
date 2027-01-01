/**
 * 레포 연결 (TM-06, 흐름문구 49-24 · 35-4). 지금 그 팀의 팀장만 부를 수 있다 — 관리자도 팀장이 아니면 구역을 보이지 않는다.
 * 비밀값이 들어 있어 Apollo 캐시에 남기지 않고(no-cache) 화면을 떠나면 잊는다. 로그에도 남기지 않는다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApolloClient } from '@apollo/client/react';
import { TEAM_REPO_COPY, TEAM_REPO_LIMIT_COPY } from '@/domain/messages';
import { useWriterContext } from '@/features/writing';
import type { TeamRepoLinkFieldsFragment } from '@/gql/graphql';
import { appError, normalizeError, type AppError } from '@/shared/api';
import { trimBlank } from '@/shared/lib/inputText';
import { TeamChangeRepoChannelMutation, TeamLinkRepoMutation, TeamRegenerateRepoSecretMutation, TeamRepoLinksQuery, TeamUnlinkRepoMutation } from './api';

export type RepoLink = Omit<TeamRepoLinkFieldsFragment, '__typename' | ' $fragmentName'>;
export type RepoLinks = { links: readonly RepoLink[]; /** Team.repoLinkLimit */ limit: number; /** 고를 수 있는 채널 */ channels: readonly { id: string; name: string }[] };

/** 서버의 규칙과 같다(TeamRepoLinkService): 주인/레포, 앞뒤 빈 칸은 지운다 */
const REPO_RE = /^[A-Za-z0-9-]{1,39}\/(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/;

/** 레포 이름 칸 아래의 오류. 괜찮으면 null */
export function repoNameError(raw: string): string | null {
  const name = trimBlank(raw);
  if (!name) return TEAM_REPO_COPY.nameRequired;
  return REPO_RE.test(name) ? null : TEAM_REPO_COPY.nameInvalid;
}

/** 연결과 채널 바꾸기의 오류를 어디에 말하나 — 칸 아래(repo · channel), 안내 토스트(limit). null이면 공용 토스트 */
export function repoLinkError(e: Pick<AppError, 'code'>, limit: number): { at: 'repo' | 'channel' | 'limit'; text: string } | null {
  if (e.code === 'VALIDATION_FAILED') return { at: 'repo', text: TEAM_REPO_COPY.nameInvalid };
  if (e.code === 'CONFLICT') return { at: 'repo', text: TEAM_REPO_COPY.duplicate };
  if (e.code === 'NOT_FOUND') return { at: 'channel', text: TEAM_REPO_COPY.channelGone };
  if (e.code === 'TEAM_REPO_LIMIT_EXCEEDED') return { at: 'limit', text: TEAM_REPO_LIMIT_COPY.reached(limit) };
  return null;
}

export type TeamRepoLinksApi = {
  /** 처음 받는 중이거나 받지 못했으면 null */
  data: RepoLinks | null;
  error: AppError | null;
  /** [다시 시도] */
  reload(): void;
  /**
   * 쓰기는 모두 AppError로 던진다. 그때 목록에는 이미 옮겨져 있고, 그새 바뀐 것이면 다시 받은 뒤다.
   * gone = 다른 탭에서 이미 해제한 연결. 그 줄은 목록에 없다
   */
  link(repoFullName: string, channelId: string): Promise<RepoLink>;
  /** NOT_FOUND로 던지면 없어진 것은 연결이 아니라 채널이다 */
  changeChannel(linkId: string, channelId: string): Promise<RepoLink | 'gone'>;
  regenerateSecret(linkId: string): Promise<RepoLink | 'gone'>;
  unlink(linkId: string): Promise<'unlinked' | 'gone'>;
};

/** 그새 바뀐 것이라 목록과 채널을 다시 받는다 — 없어진 채널이나 연결, 상한 */
const STALE: ReadonlySet<string> = new Set(['NOT_FOUND', 'TEAM_REPO_LIMIT_EXCEEDED']);

export function useTeamRepoLinks(teamId: string): TeamRepoLinksApi {
  const client = useApolloClient();
  const context = useWriterContext();
  const { writer } = context;
  const [data, setData] = useState<RepoLinks | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  /** 기다린 뒤에 보는 지금의 목록 */
  const latest = useRef<RepoLinks | null>(null);
  const turn = useRef(0);
  const reading = useRef(false);

  const show = useCallback((next: RepoLinks | null) => {
    latest.current = next;
    setData(next);
  }, []);
  const setLinks = (change: (links: readonly RepoLink[]) => readonly RepoLink[]) => {
    if (latest.current) show({ ...latest.current, links: change(latest.current.links) });
  };

  /** 물은 답을 화면에 옮기는 함수를 돌려준다. 그새 다시 물었으면 아무것도 하지 않는 함수다 */
  const ask = useCallback(async (): Promise<() => void> => {
    const mine = (turn.current += 1);
    reading.current = true;
    try {
      const r = await client.query({ query: TeamRepoLinksQuery, variables: { teamId }, fetchPolicy: 'no-cache', context: { writer } });
      const { teamRepoLinks: links, team, teamChannels: channels } = r.data ?? {};
      if (!team || !links || !channels) throw appError('NOT_FOUND');
      return () => {
        if (mine !== turn.current) return;
        show({ links, limit: team.repoLinkLimit, channels });
        setError(null);
      };
    } catch (err) {
      return () => {
        if (mine === turn.current) setError(normalizeError(err));
      };
    } finally {
      if (mine === turn.current) reading.current = false;
    }
  }, [client, show, teamId, writer]);
  const refresh = async () => (await ask())();

  useEffect(() => {
    void ask().then((apply) => apply());
    return () => void (turn.current += 1);
  }, [ask]);

  /** 쓰는 동안 나가 있던 조회의 답은 옛것이라 버리고 다시 받는다 */
  const write = async <T>(work: () => Promise<{ data?: T | null }>, move: (links: readonly RepoLink[], answer: T) => readonly RepoLink[]): Promise<T> => {
    try {
      const { data: answer } = await work();
      if (!answer) throw appError('INTERNAL');
      if (reading.current) void refresh();
      setLinks((links) => move(links, answer));
      return answer;
    } catch (err) {
      const e = normalizeError(err);
      if (STALE.has(e.code)) await refresh();
      throw e;
    }
  };
  /** 연결이 없어졌으면 그 줄을 뺀다. 다시 받지 못했어도 없는 줄을 남기지 않는다 */
  const orGone = async <T>(linkId: string, work: Promise<T>): Promise<T | 'gone'> =>
    work.catch((e: AppError) => {
      if (e.code !== 'NOT_FOUND') throw e;
      setLinks((links) => links.filter((l) => l.id !== linkId));
      return 'gone';
    });
  const replace = (links: readonly RepoLink[], l: RepoLink) => links.map((x) => (x.id === l.id ? l : x));
  const options = { context, fetchPolicy: 'no-cache' } as const;

  return {
    data,
    error,
    reload: () => {
      setError(null);
      void refresh();
    },
    link: async (repoFullName, channelId) =>
      (
        await write(
          () => client.mutate({ mutation: TeamLinkRepoMutation, variables: { teamId, repoFullName: trimBlank(repoFullName), channelId }, ...options }),
          (links, a) => [...links, a.linkTeamRepo],
        )
      ).linkTeamRepo,
    changeChannel: async (linkId, channelId) => {
      try {
        const a = await write(
          () => client.mutate({ mutation: TeamChangeRepoChannelMutation, variables: { linkId, channelId }, ...options }),
          (links, answer) => replace(links, answer.changeTeamRepoChannel),
        );
        return a.changeTeamRepoChannel;
      } catch (err) {
        // 연결이 없어진 것과 채널이 없어진 것의 코드가 같다 — 다시 받은 목록으로 가른다
        if (normalizeError(err).code === 'NOT_FOUND' && !latest.current?.links.some((l) => l.id === linkId)) return 'gone';
        throw err;
      }
    },
    regenerateSecret: async (linkId) => {
      const a = await orGone(
        linkId,
        write(
          () => client.mutate({ mutation: TeamRegenerateRepoSecretMutation, variables: { linkId }, ...options }),
          (links, answer) => replace(links, answer.regenerateTeamRepoSecret),
        ),
      );
      return a === 'gone' ? a : a.regenerateTeamRepoSecret;
    },
    unlink: async (linkId) => {
      const a = await orGone(
        linkId,
        write(
          () => client.mutate({ mutation: TeamUnlinkRepoMutation, variables: { linkId }, ...options }),
          (links) => links.filter((l) => l.id !== linkId),
        ),
      );
      return a === 'gone' ? a : 'unlinked';
    },
  };
}
