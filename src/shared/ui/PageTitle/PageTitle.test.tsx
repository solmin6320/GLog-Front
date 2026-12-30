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

  it('actionsBelow를 주면 버튼 줄이 제목 줄의 폭을 다 쓴다. 버튼이 없으면 줄도 없다 (시각규격 37절 2항)', () => {
    const { container, rerender } = render(<PageTitle title="팀" actionsBelow actions={<b>버튼</b>} />);
    expect(container.querySelector('.actions')).toHaveClass('actions below', { exact: true });
    rerender(<PageTitle title="팀" actionsBelow />);
    expect(container.querySelector('.actions')).toBeNull();
  });

  it('mark는 제목 · 배지 · 설명의 왼쪽이고 버튼 줄은 묶음 밖이다 (시각규격 32절 3항)', () => {
    expect(html(<PageTitle mark={<u>표시</u>} title="팀" sub="소개" meta={<i>공개</i>} actions={<b>버튼</b>} />)).toBe(
      '<div class="head"><div class="marked"><u>표시</u><div class="text"><div class="row"><h1 class="pt">팀</h1><i>공개</i></div><p class="sub">소개</p></div></div><div class="actions"><b>버튼</b></div></div>',
    );
  });
});
