/**
 * 레포 연결의 가짜 백엔드 (team-repo-link.graphqls). 지금 그 팀의 팀장만 부를 수 있다 — 관리자도 팀장이 아니면 FORBIDDEN.
 *   const repos = serveRepoLinks({ channels: [{ id: '11', name: '일반' }] });
 *   repos.add('dongari/web');   repos.limit = 1;
 * 팀 화면과 함께 쓸 때는 serveTeams(world) 뒤에 serveRepoLinks({ team: findTeam(world, '1') }) — 팀의 나머지는 그쪽이 답한다.
 */
import { backend, backendError, type BackendCtx } from '@/test/backend';
import type { TeamFx } from '@/test/fixtures/teams';

export type RepoLinkFx = { id: string; repoFullName: string; channelId: string; webhookSecret: string };

export function serveRepoLinks(o: { team?: TeamFx; teamId?: string; leaderId?: string; channels?: { id: string; name: string }[] } = {}) {
  const team: Pick<TeamFx, 'id' | 'leaderId' | 'repoLinkLimit'> = o.team ?? { id: o.teamId ?? '1', leaderId: o.leaderId ?? '1' };
  const teamId = team.id;
  let serial = 0;
  const world = {
    get limit() {
      return team.repoLinkLimit ?? 20;
    },
    set limit(n: number) {
      team.repoLinkLimit = n;
    },
    channels: o.channels ?? [{ id: '11', name: '일반' }, { id: '12', name: '자유' }],
    links: [] as RepoLinkFx[],
    add(repoFullName: string, channelId = '11'): RepoLinkFx {
      serial += 1;
      const l = { id: String(100 + serial), repoFullName, channelId, webhookSecret: `test-secret-${serial}` };
      world.links.push(l);
      return l;
    },
  };
  const channelOf = (id: unknown) => {
    const c = world.channels.find((x) => x.id === id);
    if (!c) throw backendError('NOT_FOUND');
    return c;
  };
  const gql = (l: RepoLinkFx) => ({ id: l.id, repoFullName: l.repoFullName, channel: channelOf(l.channelId), webhookUrl: `https://backend.example/webhooks/github/${l.id}`, webhookSecret: l.webhookSecret, createdAt: '2026-10-01T09:00:00' });
  const leader = (ctx: BackendCtx) => {
    if (!ctx.viewer) throw backendError('UNAUTHENTICATED');
    if (ctx.viewer.id !== team.leaderId) throw backendError('FORBIDDEN');
  };
  const linkOf = (id: unknown) => {
    const l = world.links.find((x) => x.id === id);
    if (!l) throw backendError('NOT_FOUND');
    return l;
  };
  backend.on('teamRepoLinks', (args, ctx) => {
    leader(ctx);
    if (args.teamId !== teamId) throw backendError('NOT_FOUND');
    return world.links.map(gql);
  });
  if (!o.team) backend.on('team', () => ({ id: teamId, repoLinkLimit: world.limit }));
  backend.on('teamChannels', () => world.channels.map((c) => ({ ...c, unreadCount: 0, muted: false })));
  backend.on('linkTeamRepo', ({ repoFullName, channelId }, ctx) => {
    leader(ctx);
    const name = repoFullName as string;
    if (!/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(name)) throw backendError('INVALID_INPUT');
    channelOf(channelId);
    if (world.links.length >= world.limit) throw backendError('TEAM_REPO_LIMIT_EXCEEDED');
    if (world.links.some((l) => l.repoFullName.toLowerCase() === name.toLowerCase())) throw backendError('CONFLICT');
    return gql(world.add(name, channelId as string));
  });
  backend.on('changeTeamRepoChannel', ({ linkId, channelId }, ctx) => {
    leader(ctx);
    const l = linkOf(linkId);
    l.channelId = channelOf(channelId).id;
    return gql(l);
  });
  backend.on('regenerateTeamRepoSecret', ({ linkId }, ctx) => {
    leader(ctx);
    const l = linkOf(linkId);
    l.webhookSecret += '-new';
    return gql(l);
  });
  backend.on('unlinkTeamRepo', ({ linkId }, ctx) => {
    leader(ctx);
    const l = linkOf(linkId);
    world.links = world.links.filter((x) => x !== l);
    return true;
  });
  return world;
}
