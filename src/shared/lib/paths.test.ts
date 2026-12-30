import {
  normalizeSearch,
  parseAdminDashboardSearch,
  parseAdminNoticesSearch,
  parseAdminMembersSearch,
  parseAdminPostsSearch,
  parsePostNewSearch,
  parsePostsSearch,
  isBareInside,
  parseInsideProfile,
  parseRepoLocation,
  parseWeekParam,
  paths,
  postTypeFromEnum,
  postTypeToEnum,
  SEARCH_MAX,
  SEARCH_MIN,
} from './paths';

/** '/posts?type=devlog' → URLSearchParams */
const searchOf = (url: string) => new URLSearchParams(url.includes('?') ? url.slice(url.indexOf('?') + 1) : '');
const sp = (qs: string) => new URLSearchParams(qs);

describe('고정 경로', () => {
  it('인증 · 홈 · 활동', () => {
    expect(paths.login()).toBe('/login');
    expect(paths.authCallback()).toBe('/auth/callback');
    expect(paths.pending()).toBe('/pending');
    expect(paths.home()).toBe('/');
    expect(paths.warnings()).toBe('/warnings');
  });

  it('팀 · 글 · 공지 · 프로필', () => {
    expect(paths.teams()).toBe('/teams');
    expect(paths.teamNew()).toBe('/teams/new');
    expect(paths.teamJoin()).toBe('/teams/join');
    expect(paths.invitations()).toBe('/teams/invitations');
    expect(paths.team(3)).toBe('/teams/3');
    expect(paths.team('12')).toBe('/teams/12');
    expect(paths.teamManage(3)).toBe('/teams/3/manage');
    expect(paths.teamExemption(3)).toBe('/teams/3/exemption');
    expect(paths.teamChat(3)).toBe('/teams/3/chat');
    expect(paths.teamChatChannel(3, '12')).toBe('/teams/3/chat/12');
    expect(paths.post('65f0a1b2c3d4e5f6a7b8c9d0')).toBe('/posts/65f0a1b2c3d4e5f6a7b8c9d0');
    expect(paths.postEdit('65f0a1b2c3d4e5f6a7b8c9d0')).toBe('/posts/65f0a1b2c3d4e5f6a7b8c9d0/edit');
    expect(paths.notices()).toBe('/notices');
    expect(paths.notice(7)).toBe('/notices/7');
    expect(paths.profileMe()).toBe('/profile/me');
    expect(paths.profileEdit()).toBe('/profile/edit');
    expect(paths.profile(5)).toBe('/profile/5');
  });

  it('관리자', () => {
    expect(paths.admin()).toBe('/admin');
    expect(paths.adminWarnings()).toBe('/admin/warnings');
    expect(paths.adminExemptions()).toBe('/admin/exemptions');
    expect(paths.adminNotices()).toBe('/admin/notices');
    expect(paths.adminPosts()).toBe('/admin/posts');
  });
});

describe('글 종류 변환 (URL 소문자 ↔ API 대문자)', () => {
  it('왕복', () => {
    expect(postTypeToEnum('troubleshooting')).toBe('TROUBLESHOOTING');
    expect(postTypeToEnum('devlog')).toBe('DEVLOG');
    expect(postTypeFromEnum('TROUBLESHOOTING')).toBe('troubleshooting');
    expect(postTypeFromEnum('DEVLOG')).toBe('devlog');
    expect(postTypeFromEnum(postTypeToEnum('devlog'))).toBe('devlog');
  });

  it('모르는 값은 트러블슈팅', () => {
    expect(postTypeFromEnum(null)).toBe('troubleshooting');
    expect(postTypeFromEnum(undefined)).toBe('troubleshooting');
    expect(postTypeFromEnum('NOTICE')).toBe('troubleshooting');
  });
});

describe('normalizeSearch (E-61 · E-63)', () => {
  it('5-2-8 · 앞뒤 보이지 않는 글자(제로폭 · 소프트 하이픈)도 지운 뒤 2자 이상만', () => {
    expect(normalizeSearch('\u200BRedis\u00AD')).toBe('Redis');
    expect(normalizeSearch('\u200B\u2060')).toBeUndefined();
    expect(normalizeSearch('a\uFEFF')).toBeUndefined();
  });

  it('trim 후 2자 이상만', () => {
    expect(SEARCH_MIN).toBe(2);
    expect(normalizeSearch('  Redis  ')).toBe('Redis');
    expect(normalizeSearch('ab')).toBe('ab');
    expect(normalizeSearch('a')).toBeUndefined();
    expect(normalizeSearch('  a  ')).toBeUndefined();
    expect(normalizeSearch('   ')).toBeUndefined();
    expect(normalizeSearch('')).toBeUndefined();
    expect(normalizeSearch(null)).toBeUndefined();
    expect(normalizeSearch(undefined)).toBeUndefined();
  });

  it('50자에서 자른다', () => {
    expect(SEARCH_MAX).toBe(50);
    expect(normalizeSearch('가'.repeat(60))).toBe('가'.repeat(50));
  });

  it('서버처럼 이모지 하나를 1자로 센다 — 하나만 쓰면 묻지 않고, 50자에서 반쪽으로 자르지 않는다', () => {
    expect(normalizeSearch('🌱')).toBeUndefined();
    expect(normalizeSearch('🌱🌱')).toBe('🌱🌱');
    const cut = normalizeSearch(`${'a'.repeat(49)}🌱b`);
    expect(cut).toBe(`${'a'.repeat(49)}🌱`);
    expect(parseAdminMembersSearch(new URLSearchParams({ q: `${'a'.repeat(49)}🌱b` })).q).toBe(cut);
  });
});

describe('/posts (BD-01 · 헤더 검색)', () => {
  it('빌더: 빈 값은 쿼리에서 뺀다', () => {
    expect(paths.posts()).toBe('/posts');
    expect(paths.posts({})).toBe('/posts');
    expect(paths.posts({ type: 'devlog' })).toBe('/posts?type=devlog');
    expect(paths.posts({ type: 'troubleshooting', q: 'Redis' })).toBe('/posts?type=troubleshooting&q=Redis');
    expect(paths.posts({ tag: 'Redis' })).toBe('/posts?tag=Redis');
    expect(paths.posts({ q: '' })).toBe('/posts');
  });

  it('왕복: 빌더 → 파서', () => {
    const cases = [
      { type: 'troubleshooting', q: 'Redis', tag: undefined },
      { type: 'devlog', q: 'C++ 에러', tag: 'spring boot' },
      { type: 'devlog', q: '50% & a=b?#', tag: 'c#' },
      { type: 'troubleshooting', q: undefined, tag: '한글태그' },
    ] as const;
    for (const c of cases) {
      expect(parsePostsSearch(searchOf(paths.posts(c)))).toEqual(c);
    }
  });

  it('특수문자는 인코딩된다 (ACC-HS-13)', () => {
    const url = paths.posts({ type: 'troubleshooting', q: 'C++ 에러' });
    expect(url).not.toContain(' ');
    expect(url).not.toContain('C++');
    expect(searchOf(url).get('q')).toBe('C++ 에러');
  });

  it('파서: 잘못된 값은 기본값', () => {
    expect(parsePostsSearch(sp(''))).toEqual({ type: 'troubleshooting', q: undefined, tag: undefined });
    expect(parsePostsSearch(sp('type=DEVLOG'))).toMatchObject({ type: 'troubleshooting' });
    expect(parsePostsSearch(sp('type=notice'))).toMatchObject({ type: 'troubleshooting' });
    expect(parsePostsSearch(sp('q=a'))).toMatchObject({ q: undefined });
    expect(parsePostsSearch(sp('q=%20%20Redis%20'))).toMatchObject({ q: 'Redis' });
    expect(parsePostsSearch(sp(`q=${'a'.repeat(80)}`)).q).toHaveLength(50);
    expect(parsePostsSearch(sp('tag=%20%20'))).toMatchObject({ tag: undefined });
    expect(parsePostsSearch(sp('tag=Redis'))).toMatchObject({ tag: 'redis' });
  });

  it('흐름문구 21-8 T9 · tag는 글쓰기 태그와 같이 정리하고, 정리 뒤 비었거나 20자를 넘으면 필터 없음(자르지 않는다)', () => {
    expect(parsePostsSearch(sp(`tag=${encodeURIComponent('ＲＥＡＣＴ')}`)).tag).toBe('react');
    expect(parsePostsSearch(sp(`tag=${'t'.repeat(21)}`)).tag).toBeUndefined();
    expect(parsePostsSearch(sp(`tag=${'t'.repeat(30)}`)).tag).toBeUndefined();
    expect(parsePostsSearch(sp(`tag=${'t'.repeat(20)}`)).tag).toBe('t'.repeat(20));
    expect(parsePostsSearch(sp('tag=%E2%80%8B')).tag).toBeUndefined();
    expect(parsePostsSearch(sp('tag=%C2%AD%E2%81%A0')).tag).toBeUndefined();
    // 이모지가 섞인 20코드포인트 태그는 그대로(UTF-16으로는 20자를 넘지만 서버도 코드포인트로 센다)
    const emojiTag = `${'😀'.repeat(5)}${'a'.repeat(15)}`;
    expect(emojiTag.length).toBe(25);
    expect(parsePostsSearch(sp(`tag=${encodeURIComponent(emojiTag)}`)).tag).toBe(emojiTag);
    // NFKC로 늘어나 20자를 넘으면 필터 없음(㎏ 11개 → kg 22자)
    expect(parsePostsSearch(sp(`tag=${encodeURIComponent('㎏'.repeat(11))}`)).tag).toBeUndefined();
  });

  it('5-2-8 · q는 앞뒤 보이지 않는 글자를 지운 뒤 2자 이상만', () => {
    expect(parsePostsSearch(sp('q=%E2%80%8BRe%C2%AD')).q).toBe('Re');
    expect(parsePostsSearch(sp('q=R%E2%80%8B')).q).toBeUndefined();
  });
});

describe('/posts/new', () => {
  it('빌더', () => {
    expect(paths.postNew()).toBe('/posts/new');
    expect(paths.postNew({ type: 'devlog' })).toBe('/posts/new?type=devlog');
    expect(paths.postNew({ type: 'troubleshooting', team: 3 })).toBe('/posts/new?type=troubleshooting&team=3');
  });

  it('왕복', () => {
    expect(parsePostNewSearch(searchOf(paths.postNew({ type: 'devlog', team: '12' })))).toEqual({
      type: 'devlog',
      team: '12',
    });
  });

  it('team이 BIGINT 형식이 아니면 버린다', () => {
    expect(parsePostNewSearch(sp('team=0')).team).toBeUndefined();
    expect(parsePostNewSearch(sp('team=abc')).team).toBeUndefined();
    expect(parsePostNewSearch(sp('team=-1')).team).toBeUndefined();
    expect(parsePostNewSearch(sp('type=x')).type).toBe('troubleshooting');
  });
});

describe('/weekly?week= (AC-01)', () => {
  it('빌더', () => {
    expect(paths.weekly()).toBe('/weekly');
    expect(paths.weekly('2026-09-21')).toBe('/weekly?week=2026-09-21');
  });

  it('월요일 날짜만 인정한다', () => {
    expect(parseWeekParam(searchOf(paths.weekly('2026-09-21')))).toBe('2026-09-21');
    expect(parseWeekParam(sp('week=2026-12-28'))).toBe('2026-12-28');
    expect(parseWeekParam(sp('week=2026-09-22'))).toBeUndefined(); // 화요일
    expect(parseWeekParam(sp('week=2026-02-30'))).toBeUndefined();
    expect(parseWeekParam(sp('week=last'))).toBeUndefined();
    expect(parseWeekParam(sp(''))).toBeUndefined();
  });

  it('흐름문구 21-8 T10 · 서버 날짜 입력 범위(2000-01-01~2100-12-31) 밖이면 undefined(이번 주)', () => {
    expect(parseWeekParam(sp('week=1999-12-27'))).toBeUndefined();
    expect(parseWeekParam(sp('week=2000-01-03'))).toBe('2000-01-03');
    expect(parseWeekParam(sp('week=2100-12-27'))).toBe('2100-12-27');
    expect(parseWeekParam(sp('week=2101-01-03'))).toBeUndefined();
    expect(parseWeekParam(sp('week=0001-01-01'))).toBeUndefined();
  });

  it('관리자 대시보드 ?week=도 같은 범위 (AD-01 — 밖이면 최근 판정 주)', () => {
    expect(parseAdminDashboardSearch(sp('week=1999-12-27')).week).toBeUndefined();
    expect(parseAdminDashboardSearch(sp('week=2000-01-03')).week).toBe('2000-01-03');
  });
});

describe('/admin (대시보드)', () => {
  it('빌더: result=all은 뺀다', () => {
    expect(paths.admin({ result: 'all' })).toBe('/admin');
    expect(paths.admin({ week: '2026-09-21', q: '박지훈', result: 'fail', fix: '42' })).toBe(
      `/admin?week=2026-09-21&q=${encodeURIComponent('박지훈')}&result=fail&fix=42`,
    );
  });

  it('왕복', () => {
    const v = { week: '2026-09-21', q: '박지훈', result: 'hold', fix: '42' } as const;
    expect(parseAdminDashboardSearch(searchOf(paths.admin(v)))).toEqual(v);
    expect(parseAdminDashboardSearch(searchOf(paths.admin()))).toEqual({
      week: undefined,
      q: undefined,
      result: 'all',
      fix: undefined,
    });
  });

  it('잘못된 값은 기본값', () => {
    expect(parseAdminDashboardSearch(sp('week=2026-09-23&result=pass&fix=x&q=%20'))).toEqual({
      week: undefined,
      q: undefined,
      result: 'all',
      fix: undefined,
    });
  });
});

describe('/admin/posts · /admin/notices · /admin/members', () => {
  it('members: 전체는 뺀다, 왕복, 모르는 status는 전체 (흐름문구 40-3)', () => {
    expect(paths.adminMembers()).toBe('/admin/members');
    expect(paths.adminMembers({ status: 'all' })).toBe('/admin/members');
    expect(parseAdminMembersSearch(searchOf(paths.adminMembers({ status: 'suspended', q: '@kim' })))).toEqual({ status: 'suspended', q: '@kim' });
    expect(parseAdminMembersSearch(sp('status=SUSPENDED'))).toEqual({ status: 'all', q: undefined });
  });

  it.each(['김', '@김', '@', '%20', '😀'])('members: 서버가 거절할 짧은 검색어 %s는 없는 것으로 본다', (q) => {
    expect(parseAdminMembersSearch(sp(`q=${q}`)).q).toBeUndefined();
  });

  it('posts: 기본 all은 뺀다, 왕복', () => {
    expect(paths.adminPosts({ kind: 'all' })).toBe('/admin/posts');
    expect(parseAdminPostsSearch(searchOf(paths.adminPosts({ kind: 'comment', q: 'Redis' })))).toEqual({
      kind: 'comment',
      q: 'Redis',
    });
    expect(parseAdminPostsSearch(sp('kind=notice'))).toEqual({ kind: 'all', q: undefined });
  });

  it('notices: editor는 new 또는 BIGINT id', () => {
    expect(paths.adminNotices()).toBe('/admin/notices');
    expect(paths.adminNotices({ editor: 'new' })).toBe('/admin/notices?editor=new');
    expect(parseAdminNoticesSearch(searchOf(paths.adminNotices({ editor: 'new' })))).toEqual({ editor: 'new' });
    expect(parseAdminNoticesSearch(searchOf(paths.adminNotices({ editor: '5' })))).toEqual({ editor: '5' });
    expect(parseAdminNoticesSearch(sp('editor=edit'))).toEqual({ editor: undefined });
    expect(parseAdminNoticesSearch(sp('editor=0'))).toEqual({ editor: undefined });
  });
});

describe('레포 보기 주소 (PR-03, 흐름문구 41-2)', () => {
  it('칸마다 인코딩하고 다시 읽으면 같다', () => {
    const path = ['문서', 'a #?%25.md', "it's (1).txt"];
    expect(paths.profileRepoFile('9', 'moim', path)).toBe("/profile/9/repos/moim/blob/%EB%AC%B8%EC%84%9C/a%20%23%3F%2525.md/it's%20(1).txt");
    expect(parseRepoLocation(paths.profileRepoFile('9', 'moim', path))).toEqual({ userId: '9', org: null, repo: 'moim', view: 'file', path });
    expect(parseRepoLocation(paths.profileRepoFolder('9', 'moim', ['src', 'a']))).toEqual({ userId: '9', org: null, repo: 'moim', view: 'folder', path: ['src', 'a'] });
    expect(parseRepoLocation(paths.profileRepo('9', 'moim'))).toEqual({ userId: '9', org: null, repo: 'moim', view: 'root', path: [] });
  });

  it.each([
    ['/profile/9/repos/moim/', 'root'],
    ['/profile/9/repos/moim/tree', 'root'],
    ['/profile/9/repos/moim/blob/', 'root'],
    ['/profile/9/repos/moim/tree/src/', 'folder'],
    ['/profile/9/repos/moim/tree///', 'root'],
    ['/profile/9/repos/moim/tree/src///', 'folder'],
    ['/profile/9/repos/moim/wiki', 'unknown'],
    ['/profile/9/repos/%E0%A4%A', 'unknown'],
    ['/profile/9/repos/moim/blob/a%2Fb', 'unknown'],
    ['/profile/9/repos/moim/blob/%2E%2E/x', 'unknown'],
    ['/profile/9/repos/moim/blob/a//b', 'unknown'],
  ])('%s → %s', (pathname, view) => {
    expect(parseRepoLocation(pathname)?.view).toBe(view);
  });

  it('긴 `/`가 가운데 있어도 느려지지 않는다', () => {
    const at = performance.now();
    expect(parseRepoLocation(`/profile/9/repos/moim/blob/a${'/'.repeat(1_000_000)}b`)?.view).toBe('unknown');
    expect(performance.now() - at).toBeLessThan(2000);
  });

  it('다른 화면이면 null', () => {
    expect(['/profile/9', '/profile/9/repos', '/profile/9/repos/', '/posts/1'].map(parseRepoLocation)).toEqual([null, null, null, null]);
  });
});

describe('조직 · 프로젝트 보기 주소 (PR-04 · PR-05)', () => {
  const acme = { userId: '9', org: 'acme' };

  it('만든 주소를 다시 읽으면 같다', () => {
    expect(paths.profileOrg('9', 'acme')).toBe('/profile/9/orgs/acme');
    expect(paths.profileProject(acme, 7)).toBe('/profile/9/orgs/acme/projects/7');
    expect(paths.profileProject({ userId: '9', org: null }, '7')).toBe('/profile/9/projects/7');
    expect(paths.profileRepo(acme, 'kit')).toBe('/profile/9/orgs/acme/repos/kit');
    expect(parseInsideProfile('/profile/9/orgs/acme')).toEqual({ ...acme, view: 'org', name: 'acme' });
    expect(parseInsideProfile('/profile/9/orgs/acme/projects/7/')).toEqual({ ...acme, view: 'project', name: '7' });
    expect(parseInsideProfile('/profile/9/projects/7')).toEqual({ userId: '9', org: null, view: 'project', name: '7' });
    expect(parseInsideProfile(paths.profileRepoFile(acme, 'kit', ['a b']))).toEqual({ ...acme, view: 'repo', name: 'kit' });
    expect(parseRepoLocation(paths.profileRepoFile(acme, 'kit', ['a b']))).toEqual({ ...acme, repo: 'kit', view: 'file', path: ['a b'] });
    expect(parseInsideProfile('/profile/9/repos/moim')).toEqual({ userId: '9', org: null, view: 'repo', name: 'moim' });
  });

  it('읽을 수 없는 칸은 빈 이름, 다른 화면이면 null', () => {
    expect(parseInsideProfile('/profile/9/orgs/a%2Fb')).toMatchObject({ org: '', name: '' });
    expect(parseRepoLocation('/profile/9/orgs/%E0%A4%A/repos/kit')?.view).toBe('unknown');
    expect(['/profile/9', '/profile/9/orgs', '/profile/9/projects', '/profile/9/orgs/a/b', '/profile/9/orgs/a/projects', '/profile/9/orgs/a/repos', '/posts/1'].map(parseInsideProfile)).toEqual(Array(7).fill(null));
  });

  it.each([
    ['/profile/9/repos/moim', false],
    ['/profile/9/repos/tree/', false],
    ['/profile/9/repos/repos/blob', true],
    ['/profile/9/orgs/acme/repos/tree', false],
    ['/profile/9/orgs/acme/repos/kit/tree/', true],
    ['/profile/9/orgs/acme/repos/kit/tree/src', false],
  ])('isBareInside %s → %s', (pathname, bare) => {
    expect(isBareInside(parseRepoLocation(pathname)!, pathname)).toBe(bare);
  });
});
