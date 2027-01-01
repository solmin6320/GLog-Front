/** 레포 연결의 데이터 (흐름문구 49-24 · 35-4). 화면 없이 훅만 붙여 실제 브리지로 본다 */
import { act, waitFor } from '@testing-library/react';
import { useSession } from '@/session';
import { apolloClient } from '@/shared/api/client';
import { backend } from '@/test/backend';
import { serveRepoLinks } from '@/test/fixtures/repoLinks';
import type { PersonaKey } from '@/test/personas';
import { renderWithProviders } from '@/test/render';
import { repoLinkError, repoNameError, useTeamRepoLinks, type TeamRepoLinksApi } from './repoLinks';

async function open(as: PersonaKey = 'member') {
  let api: TeamRepoLinksApi | null = null;
  function Screen() {
    api = useTeamRepoLinks('1');
    return null;
  }
  const Place = () => (useSession().viewer ? <Screen /> : null);
  renderWithProviders(<Place />, { as });
  const now = () => api!;
  await waitFor(() => expect(api && (api.data ?? api.error)).toBeTruthy());
  /** 답을 돌려주거나 오류 코드를 돌려준다 */
  const run = async <T,>(fn: (a: TeamRepoLinksApi) => Promise<T>): Promise<T | string> => {
    let out: T | string = '';
    await act(async () => {
      out = await fn(now()).catch((e: { code: string }) => e.code);
    });
    return out;
  };
  return { now, run, names: () => now().data!.links.map((l) => `${l.repoFullName} → ${l.channel.name}`) };
}

it('연결한 레포 · 서버의 상한 · 채널을 한 요청으로 받는다', async () => {
  const repos = serveRepoLinks();
  repos.add('dongari/web');
  repos.limit = 30;
  const { now, names } = await open();
  expect(names()).toEqual(['dongari/web → 일반']);
  expect(now().data).toMatchObject({ limit: 30, channels: [{ id: '11', name: '일반' }, { id: '12', name: '자유' }] });
  expect(backend.calls('teamRepoLinks')).toHaveLength(1);
});

it('연결 · 채널 바꾸기 · 비밀값 새로 만들기 · 해제가 목록에 바로 옮겨진다', async () => {
  serveRepoLinks();
  const { now, run, names } = await open();
  expect(await run((a) => a.link(' dongari/web ', '11'))).toMatchObject({ repoFullName: 'dongari/web', webhookSecret: 'test-secret-1' });
  const { id } = now().data!.links[0]!;
  await run((a) => a.changeChannel(id, '12'));
  expect(names()).toEqual(['dongari/web → 자유']);
  await run((a) => a.regenerateSecret(id));
  expect(now().data!.links[0]!.webhookSecret).toBe('test-secret-1-new');
  await run((a) => a.unlink(id));
  expect(names()).toEqual([]);
});

it('비밀값은 캐시에 남지 않는다', async () => {
  serveRepoLinks().add('dongari/web');
  const { now, run } = await open();
  await run((a) => a.regenerateSecret(now().data!.links[0]!.id));
  expect(JSON.stringify(apolloClient.cache.extract())).not.toContain('test-secret');
});

it('서버가 거절하면 그 코드로 던진다. 없어진 채널과 상한은 목록을 다시 받는다', async () => {
  const repos = serveRepoLinks();
  const { now, run } = await open();
  await run((a) => a.link('dongari/web', '11'));
  expect(await run((a) => a.link('Dongari/WEB', '11'))).toBe('CONFLICT');
  expect(await run((a) => a.link('dongari', '11'))).toBe('VALIDATION_FAILED');
  expect(backend.calls('teamRepoLinks')).toHaveLength(1);
  repos.channels = repos.channels.slice(0, 1);
  expect(await run((a) => a.link('dongari/app', '12'))).toBe('NOT_FOUND');
  await waitFor(() => expect(now().data!.channels.map((c) => c.name)).toEqual(['일반']));
  repos.limit = 1;
  expect(await run((a) => a.link('dongari/app', '11'))).toBe('TEAM_REPO_LIMIT_EXCEEDED');
  await waitFor(() => expect(now().data!.limit).toBe(1));
});

it('이미 해제된 연결이면 gone이고 그 줄이 없어진다. 채널이 없어진 것과는 다시 받은 목록으로 가른다', async () => {
  const repos = serveRepoLinks();
  const first = repos.add('dongari/web');
  const [second, third, last] = ['dongari/app', 'dongari/api', 'dongari/docs'].map((n) => repos.add(n));
  const { now, run, names } = await open();
  repos.links = [last!];
  expect(await run((a) => a.unlink(first.id))).toBe('gone');
  expect(names()).toEqual(['dongari/docs → 일반']);
  expect(await run((a) => a.regenerateSecret(second!.id))).toBe('gone');
  expect(await run((a) => a.changeChannel(third!.id, '12'))).toBe('gone');
  repos.channels = repos.channels.slice(0, 1);
  expect(await run((a) => a.changeChannel(last!.id, '12'))).toBe('NOT_FOUND');
  expect(now().data!.channels).toHaveLength(1);
  expect(names()).toEqual(['dongari/docs → 일반']);
});

it('팀장이 아니면 FORBIDDEN이다', async () => {
  serveRepoLinks({ leaderId: '2' });
  const { now } = await open();
  expect(now()).toMatchObject({ data: null, error: { code: 'FORBIDDEN' } });
});

it('레포 이름의 꼴은 서버와 같다', () => {
  expect(repoNameError(' \u3000')).toBe('레포 이름을 입력해 주세요.');
  const bad = "'주인/레포' 꼴로 입력해 주세요.";
  for (const name of ['dongari', 'dongari/', '/web', 'a/b/c', 'https://github.com/dongari/web', '동아리/web', 'a/..', 'a/.', `${'a'.repeat(40)}/b`, `a/${'b'.repeat(101)}`]) expect(repoNameError(name), name).toBe(bad);
  for (const name of ['dongari/web', ' dongari/web ', 'a-b/c.d_e-f', 'a/.github', `a/${'b'.repeat(100)}`]) expect(repoNameError(name), name).toBeNull();
});

it('오류를 말하는 자리', () => {
  expect(repoLinkError({ code: 'CONFLICT' }, 20)).toEqual({ at: 'repo', text: '이미 연결한 레포예요.' });
  expect(repoLinkError({ code: 'VALIDATION_FAILED' }, 20)?.at).toBe('repo');
  expect(repoLinkError({ code: 'NOT_FOUND' }, 20)).toEqual({ at: 'channel', text: '없어진 채널이에요. 다른 채널을 골라 주세요.' });
  expect(repoLinkError({ code: 'TEAM_REPO_LIMIT_EXCEEDED' }, 30)).toEqual({ at: 'limit', text: '레포는 팀당 30개까지 연결할 수 있어요.' });
  expect(repoLinkError({ code: 'NETWORK' }, 20)).toBeNull();
});
