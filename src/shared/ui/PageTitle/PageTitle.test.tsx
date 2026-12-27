import { render } from '@testing-library/react';
import { PageTitle } from './PageTitle';

const html = (ui: React.ReactElement) => render(ui).container.innerHTML;

describe('PageTitle', () => {
  it('mark가 없으면 제목 묶음의 DOM이 예전 그대로다', () => {
    expect(html(<PageTitle title="내 팀" />)).toBe('<div class="head"><div class="main"><div class="row"><h1 class="pt">내 팀</h1></div></div></div>');
    expect(html(<PageTitle title="팀" sub="소개" meta={<i>공개</i>} actions={<b>버튼</b>} />)).toBe(
      '<div class="head"><div class="main"><div class="row"><h1 class="pt">팀</h1><i>공개</i></div><p class="sub">소개</p></div><div class="actions"><b>버튼</b></div></div>',
    );
  });

  it('mark는 제목 · 배지 · 설명의 왼쪽이고 버튼 줄은 묶음 밖이다 (시각규격 32절 3항)', () => {
    expect(html(<PageTitle mark={<u>표시</u>} title="팀" sub="소개" meta={<i>공개</i>} actions={<b>버튼</b>} />)).toBe(
      '<div class="head"><div class="marked"><u>표시</u><div class="text"><div class="row"><h1 class="pt">팀</h1><i>공개</i></div><p class="sub">소개</p></div></div><div class="actions"><b>버튼</b></div></div>',
    );
  });
});
