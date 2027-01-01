import { fireEvent, render } from '@testing-library/react';
import { Avatar } from './Avatar';

// vitest는 CSS를 처리하지 않아 파일을 직접 읽는다 (hover.test와 같은 방식)
const fsModule = 'node:fs';
const fs = (await import(/* @vite-ignore */ fsModule)) as { readFileSync: (path: string, encoding: 'utf8') => string };
const css = fs.readFileSync('src/shared/ui/Avatar/Avatar.module.css', 'utf8');

const mark = (ui: React.ReactElement) => render(ui).container.firstElementChild as HTMLElement;
/** 그 클래스 하나만 고르는 규칙의 내용 */
const rule = (name: string) => new RegExp(`\\.${name} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';

describe('Avatar', () => {
  it.each([20, 24, 28, 32, 40, 88] as const)('사람(동그라미) %i: 네모 모서리가 붙지 않고 첫 글자를 그대로 쓴다', (size) => {
    const el = mark(<Avatar name="kim" size={size} />);
    expect(el.className.split(' ')).toEqual(['av', `s${size}`]);
    expect(el).toHaveTextContent(/^k$/);
    expect(rule('av')).toContain('border-radius: 50%');
  });

  it('조직 칩의 20 네모는 모서리 4 그대로다', () => {
    const el = mark(<Avatar name="jandi" size={20} shape="square" />);
    expect(el.className.split(' ')).toEqual(['av', 's20', 'square']);
    expect(rule('square')).toContain('border-radius: var(--radius-sm)');
  });

  it.each([
    [44, '--fs-lg'],
    [56, '--fs-xl'],
    [72, '--fs-2xl'],
  ] as const)('팀 표시 %i: 모서리 8 · 글자 %s · 대문자 첫 글자, 읽기에서는 숨는다 (시각규격 32절 1항)', (size, font) => {
    const el = mark(<Avatar name="web 팀" size={size} shape="square" />);
    expect(el.className.split(' ')).toEqual(['av', `s${size}`, 'squareLg']);
    expect(rule('squareLg')).toContain('border-radius: var(--radius)');
    expect(rule(`s${size}`)).toContain(`width: ${size}px`);
    expect(rule(`s${size}`)).toContain(`var(${font})`);
    expect(el).toHaveTextContent(/^W$/);
    expect(el).toHaveAttribute('aria-hidden', 'true');
  });

  it('팀 이미지: 바탕과 안쪽 테두리가 있고, 못 불러오면 같은 크기의 첫 글자로 돌아간다. 새 주소는 다시 부른다', () => {
    const view = render(<Avatar name="web 팀" imageUrl="https://img.test/1" size={44} shape="square" />);
    const el = view.container.firstElementChild as HTMLElement;
    expect(el.className.split(' ')).toEqual(['av', 's44', 'squareLg', 'pic']);
    expect(rule('pic')).toContain('background: var(--mute-bg)');
    expect(rule('pic::after')).toContain('inset 0 0 0 1px var(--hover-veil)');
    expect(rule('img')).toContain('object-fit: cover');
    fireEvent.error(el.querySelector('img')!);
    expect(el.querySelector('img')).toBeNull();
    expect(el.className.split(' ')).toEqual(['av', 's44', 'squareLg']);
    expect(el).toHaveTextContent(/^W$/);
    view.rerender(<Avatar name="web 팀" imageUrl="https://img.test/2" size={44} shape="square" />);
    expect(el.querySelector('img')).toHaveAttribute('src', 'https://img.test/2');
  });

  it('회원 사진과 조직 칩의 이미지에는 바탕도 테두리도 붙지 않는다', () => {
    expect(mark(<Avatar name="kim" imageUrl="https://img.test/1" size={88} />).className.split(' ')).toEqual(['av', 's88']);
    expect(mark(<Avatar name="jandi" imageUrl="https://img.test/1" size={20} shape="square" />).className.split(' ')).toEqual(['av', 's20', 'square']);
  });

  it('같은 이름이면 크기와 모양이 달라도 색이 같다', () => {
    const color = (ui: React.ReactElement) => mark(ui).style.background;
    const want = color(<Avatar name="사이드 프로젝트 A팀" size={44} shape="square" />);
    expect(want).toMatch(/^var\(--av-[1-6]\)$/);
    expect(color(<Avatar name="사이드 프로젝트 A팀" size={72} shape="square" />)).toBe(want);
    expect(color(<Avatar name="사이드 프로젝트 A팀" size={32} />)).toBe(want);
  });
});
