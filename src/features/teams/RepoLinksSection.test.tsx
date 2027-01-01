/** TM-06 레포 연결 구역 (흐름문구 49-24 · 35-4 · 49-25의 CF22 ~ CF33) */
import { screen, waitFor, within } from '@testing-library/react';
import { apolloClient } from '@/shared/api/client';
import { backend, backendError } from '@/test/backend';
import { serveRepoLinks } from '@/test/fixtures/repoLinks';
import { findTeam, serveTeams, teamWorld } from '@/test/fixtures/teams';
import type { PersonaKey } from '@/test/personas';
import { renderRoute } from '@/test/render';
import { toasts } from '@/test/grassLive';

let repos: ReturnType<typeof serveRepoLinks>;
let world: ReturnType<typeof teamWorld>;

beforeEach(() => {
  world = teamWorld();
  serveTeams(world);
  repos = serveRepoLinks({ team: findTeam(world, '1')! });
});

const section = () => screen.getByRole('heading', { name: '레포 연결' }).closest('section') as HTMLElement;
const nameField = () => within(section()).getByRole('textbox', { name: '레포 이름' });
const channelField = () => within(section()).getByRole('combobox', { name: '채널' });
const rows = () => within(section()).queryAllByRole('list', { name: '연결한 레포' }).flatMap((l) => [...l.children] as HTMLElement[]);
const row = (repo: string) => rows().find((r) => r.querySelector('b')?.textContent === repo)!;
const names = () => rows().map((r) => r.querySelector('b')?.textContent);
const inRow = (repo: string, name: string) => within(row(repo)).getByRole('button', { name });
const rowChannel = (repo: string) => within(section()).getByRole('combobox', { name: `${repo} 소식을 올릴 채널` });

async function open(as?: PersonaKey) {
  const r = renderRoute('/teams/1/manage', { bridge: true, as });
  await waitFor(() => expect(section().querySelector('form, [data-tone]')).not.toBeNull());
  const press = async (name: string) => r.user.click(within(screen.getByRole('dialog')).getByRole('button', { name }));
  return { ...r, press };
}

it('CF22 팀장이 아닌 관리자에게는 구역이 없고 묻지도 않는다', async () => {
  renderRoute('/teams/3/manage', { bridge: true });
  expect(await screen.findByRole('heading', { name: '공개 설정' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: '레포 연결' })).toBeNull();
  expect(backend.calls('teamRepoLinks')).toHaveLength(0);
});

it('CF23 연결하면 그 줄만 펼쳐지고 위로 올라가며 초점은 할 일 제목이다. 이름은 비고 채널은 남는다', async () => {
  repos.add('dongari/web');
  const { user } = await open();
  expect(section()).toHaveTextContent('연결한 레포 1개, 최대 20개');
  await user.click(inRow('dongari/web', '연결 방법 보기'));
  const scrolled: Element[] = [];
  const spy = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
    scrolled.push(this);
  });
  await user.type(nameField(), ' dongari/app ');
  await user.selectOptions(channelField(), '자유');
  await user.click(within(section()).getByRole('button', { name: '연결' }));
  await waitFor(() => expect(names()).toEqual(['dongari/web', 'dongari/app']));
  await waitFor(() => expect(within(row('dongari/app')).getByRole('heading', { name: 'GitHub에서 할 일' })).toHaveFocus());
  expect(scrolled).toEqual([row('dongari/app')]);
  spy.mockRestore();
  expect(screen.getAllByRole('heading', { name: 'GitHub에서 할 일' })).toHaveLength(1);
  expect([inRow('dongari/web', '연결 방법 보기'), inRow('dongari/app', '연결 방법 보기')].map((b) => b.getAttribute('aria-expanded'))).toEqual(['false', 'true']);
  expect(nameField()).toHaveValue('');
  expect(channelField()).toHaveDisplayValue('자유');
  expect(rowChannel('dongari/app')).toHaveDisplayValue('자유');
  expect(toasts()).toEqual(['연결을 만들었어요. GitHub에서 마저 설정해 주세요.']);
  expect(section()).toHaveTextContent('연결한 레포 2개, 최대 20개');
});

it('CF24 이름이 비거나 꼴이 틀리면 보내지 않는다. 이미 연결한 레포는 칸 아래에 말하고 쓴 이름은 그대로다', async () => {
  repos.add('dongari/web');
  const { user } = await open();
  const connect = () => user.click(within(section()).getByRole('button', { name: '연결' }));
  await connect();
  expect(nameField()).toHaveAccessibleDescription('레포 이름을 입력해 주세요.');
  expect(nameField()).toHaveFocus();
  await user.type(nameField(), 'dongari');
  expect(nameField()).not.toHaveAccessibleDescription();
  await connect();
  expect(nameField()).toHaveAccessibleDescription("'주인/레포' 꼴로 입력해 주세요.");
  expect(backend.calls('linkTeamRepo')).toHaveLength(0);
  await user.type(nameField(), '/WEB');
  await connect();
  await waitFor(() => expect(nameField()).toHaveAccessibleDescription('이미 연결한 레포예요.'));
  expect(nameField()).toHaveValue('dongari/WEB');
  expect(nameField()).toHaveFocus();
  expect(toasts()).toEqual([]);
});

it('CF24 고른 채널이 그새 없어지면 채널 칸 아래에 말하고 채널을 다시 받는다', async () => {
  const { user } = await open();
  await user.type(nameField(), 'dongari/web');
  await user.selectOptions(channelField(), '자유');
  repos.channels = repos.channels.slice(0, 1);
  await user.click(within(section()).getByRole('button', { name: '연결' }));
  await waitFor(() => expect(channelField()).toHaveAccessibleDescription('없어진 채널이에요. 다른 채널을 골라 주세요.'));
  await waitFor(() => expect(channelField()).toHaveFocus());
  expect(within(channelField()).getAllByRole('option').map((o) => o.textContent)).toEqual(['일반']);
  expect(nameField()).toHaveValue('dongari/web');
  expect(nameField()).not.toHaveAccessibleDescription();
  await user.click(within(section()).getByRole('button', { name: '연결' }));
  await waitFor(() => expect(names()).toEqual(['dongari/web']));
});

it('CF25 비밀값은 [보기]를 눌러야 DOM에 있다. 가려 둔 채로도 복사되고 캐시에는 남지 않는다', async () => {
  repos.add('dongari/web');
  const { user } = await open();
  await user.click(inRow('dongari/web', '연결 방법 보기'));
  expect(document.documentElement.outerHTML).not.toContain('test-secret-1');
  expect(row('dongari/web')).toHaveTextContent('가려 둔 비밀값');
  expect(row('dongari/web').textContent).toContain('•'.repeat(16));
  await user.click(inRow('dongari/web', '비밀값 복사'));
  await waitFor(() => expect(toasts()).toEqual(['복사했어요.']));
  expect(await navigator.clipboard.readText()).toBe('test-secret-1');
  expect(document.documentElement.outerHTML).not.toContain('test-secret-1');
  await user.click(inRow('dongari/web', '주소 복사'));
  expect(await navigator.clipboard.readText()).toMatch(/^https:\/\/backend\.example\/webhooks\/github\//);
  await user.click(inRow('dongari/web', '보기'));
  expect(row('dongari/web')).toHaveTextContent('test-secret-1');
  expect(row('dongari/web')).not.toHaveTextContent('가려 둔 비밀값');
  // 접었다 펴면 다시 가려져 있다
  await user.click(inRow('dongari/web', '연결 방법 보기'));
  await user.click(inRow('dongari/web', '연결 방법 보기'));
  expect(inRow('dongari/web', '보기')).toBeInTheDocument();
  expect(JSON.stringify([apolloClient.cache.extract(), { ...localStorage }, { ...sessionStorage }])).not.toContain('test-secret');
});

it('CF26 비밀값을 새로 만들면 그 줄에만 안내가 생긴다. 접었다 펴도 있고 화면을 떠났다 오면 없다', async () => {
  repos.add('dongari/web');
  repos.add('dongari/app');
  const NOTE = '이미 만든 웹훅이 있으면 Edit에서 Secret만 바꾸고 Update webhook을 누르세요.';
  const { user, press, router } = await open();
  await user.click(inRow('dongari/web', '연결 방법 보기'));
  await user.click(inRow('dongari/web', '새로 만들기'));
  expect(screen.getByRole('dialog', { name: '비밀값을 새로 만들까요?' })).toHaveTextContent('옛 값은 바로 쓸 수 없게 돼요. GitHub에도 새 값을 넣어 주세요.');
  await press('취소');
  expect(backend.calls('regenerateTeamRepoSecret')).toHaveLength(0);
  await user.click(inRow('dongari/web', '새로 만들기'));
  await press('새로 만들기');
  await waitFor(() => expect(row('dongari/web')).toHaveTextContent(NOTE));
  expect(toasts()).toEqual(['비밀값을 새로 만들었어요. GitHub에도 넣어 주세요.']);
  await user.click(inRow('dongari/web', '비밀값 복사'));
  expect(await navigator.clipboard.readText()).toBe('test-secret-1-new');
  await user.click(inRow('dongari/app', '연결 방법 보기'));
  expect(section()).not.toHaveTextContent(NOTE);
  await user.click(inRow('dongari/web', '연결 방법 보기'));
  expect(row('dongari/web')).toHaveTextContent(NOTE);
  await router.navigate('/teams');
  await screen.findByRole('heading', { level: 1, name: '내 팀' });
  await router.navigate('/teams/1/manage');
  await waitFor(() => expect(names()).toHaveLength(2));
  await user.click(inRow('dongari/web', '연결 방법 보기'));
  expect(section()).not.toHaveTextContent(NOTE);
});

it('CF27 줄의 채널을 바꾸면 바로 저장한다. 실패하면 저장된 채널로 돌아간다', async () => {
  repos.add('dongari/web');
  const { user } = await open();
  await user.selectOptions(rowChannel('dongari/web'), '자유');
  await waitFor(() => expect(toasts()).toEqual(['저장했어요.']));
  expect([repos.links[0]!.channelId, (rowChannel('dongari/web') as HTMLSelectElement).value]).toEqual(['12', '12']);
  backend.on('changeTeamRepoChannel', () => {
    throw backendError('INTERNAL_ERROR');
  });
  await user.selectOptions(rowChannel('dongari/web'), '일반');
  await waitFor(() => expect(toasts()).toHaveLength(2));
  expect(rowChannel('dongari/web')).toHaveDisplayValue('자유');
});

it('줄에서 고른 채널이 그새 없어졌으면 그 고르기 아래에 말한다', async () => {
  repos.add('dongari/web');
  const { user } = await open();
  repos.channels = repos.channels.slice(0, 1);
  await user.selectOptions(rowChannel('dongari/web'), '자유');
  await waitFor(() => expect(rowChannel('dongari/web')).toHaveAccessibleDescription('없어진 채널이에요. 다른 채널을 골라 주세요.'));
  expect(rowChannel('dongari/web')).toHaveDisplayValue('일반');
  expect(toasts()).toEqual([]);
});

it('저장하는 동안 또 고르면 마지막에 고른 것이 저장된다', async () => {
  repos.channels = [...repos.channels, { id: '13', name: '배포' }];
  const link = repos.add('dongari/web');
  const { user } = await open();
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  const sent: unknown[] = [];
  backend.on('changeTeamRepoChannel', async ({ channelId }) => {
    sent.push(channelId);
    await gate;
    link.channelId = channelId as string;
    return { id: link.id, repoFullName: link.repoFullName, channel: repos.channels.find((c) => c.id === channelId), webhookUrl: 'https://backend.example/w', webhookSecret: 's' };
  });
  await user.selectOptions(rowChannel('dongari/web'), '자유');
  await user.selectOptions(rowChannel('dongari/web'), '배포');
  expect(rowChannel('dongari/web')).toHaveDisplayValue('배포');
  release();
  await waitFor(() => expect(toasts()).toEqual(['저장했어요.']));
  expect(sent).toEqual(['12', '13']);
  expect(rowChannel('dongari/web')).toHaveDisplayValue('배포');
});

it('CF28 · CF33 상한이면 폼 대신 안내다. 해제하면 폼이 돌아오고 초점은 다음 줄, 마지막 줄이면 레포 이름 칸이다', async () => {
  repos.limit = 3;
  for (const n of ['a/one', 'a/two', 'a/three']) repos.add(n);
  const { user, press } = await open();
  expect(section()).toHaveTextContent('레포는 팀당 3개까지 연결할 수 있어요. 연결을 해제하면 새 레포를 연결할 수 있어요.');
  expect(within(section()).queryByRole('textbox')).toBeNull();
  const unlink = async (repo: string) => {
    await user.click(inRow(repo, '연결 해제'));
    expect(screen.getByRole('dialog', { name: `'${repo}' 연결을 해제할까요?` })).toHaveTextContent('이슈 소식이 더 올라오지 않아요. 올라온 소식은 남아요.');
    await press('연결 해제');
    await waitFor(() => expect(names()).not.toContain(repo));
  };
  await unlink('a/two');
  await waitFor(() => expect(inRow('a/three', '연결 해제')).toHaveFocus());
  expect(nameField()).toBeInTheDocument();
  await unlink('a/three');
  await waitFor(() => expect(inRow('a/one', '연결 해제')).toHaveFocus());
  await unlink('a/one');
  await waitFor(() => expect(nameField()).toHaveFocus());
  expect(toasts().at(-1)).toBe('연결을 해제했어요.');
});

it('다른 탭에서 그새 상한을 채웠으면 안내로 바뀌고 초점은 첫 문장이다 (35-4)', async () => {
  repos.limit = 1;
  const { user } = await open();
  await user.type(nameField(), 'dongari/web');
  repos.add('dongari/other');
  await user.click(within(section()).getByRole('button', { name: '연결' }));
  await waitFor(() => expect(names()).toEqual(['dongari/other']));
  await waitFor(() => expect(document.activeElement).toHaveTextContent(/^레포는 팀당 1개까지 연결할 수 있어요\.$/));
  expect(toasts()).toEqual(['레포는 팀당 1개까지 연결할 수 있어요.']);
});

it('CF29 채널이 0개면 폼과 숫자 대신 채팅으로 가는 길이다', async () => {
  repos.channels = [];
  await open();
  expect(section()).toHaveTextContent('채널이 있어야 레포를 연결할 수 있어요.');
  expect(within(section()).getByRole('link', { name: '채팅으로 가기' })).toHaveAttribute('href', '/teams/1/chat');
  expect(within(section()).queryByRole('textbox')).toBeNull();
  expect(section()).not.toHaveTextContent('/20');
});

it.each(['연결 해제', '새로 만들기', '채널 바꾸기'])('CF32 다른 탭에서 이미 해제한 연결: %s', async (how) => {
  const gone = repos.add('a/one');
  repos.add('a/two');
  const { user, press } = await open();
  await user.click(inRow('a/one', '연결 방법 보기'));
  repos.links = repos.links.filter((l) => l !== gone);
  if (how === '채널 바꾸기') await user.selectOptions(rowChannel('a/one'), '자유');
  else {
    await user.click(inRow('a/one', how));
    await press(how);
  }
  await waitFor(() => expect(names()).toEqual(['a/two']));
  await waitFor(() => expect(inRow('a/two', '연결 해제')).toHaveFocus());
  expect(toasts()).toEqual(['이미 해제된 연결이에요.']);
});

it('받지 못하면 그 자리에 말하고 [다시 시도]로 다시 받는다. 다른 구역은 그대로다', async () => {
  repos.add('dongari/web');
  const answer = repos.links;
  backend.on('teamRepoLinks', () => {
    throw backendError('INTERNAL_ERROR');
  });
  const { user } = await open();
  expect(within(section()).getByRole('alert')).toHaveTextContent('불러오지 못했어요.');
  expect(section()).not.toHaveTextContent('/20');
  expect(screen.getByRole('heading', { name: '팀 글 관리' })).toBeInTheDocument();
  repos = serveRepoLinks({ team: findTeam(world, '1')! });
  repos.links = answer;
  await user.click(within(section()).getByRole('button', { name: '다시 시도' }));
  await waitFor(() => expect(names()).toEqual(['dongari/web']));
});
