import { fileKindOf, fileTypeLabel, formatFileSize, photoLabel, pickAttachable, splitFileName, spokenFiles } from './chatFiles';

const MB = 1024 * 1024;
const f = (type: string, size = 1) => ({ type, size });
const PDF = 'application/pdf';
const pick = (files: { type: string; size: number }[], have = 0, folders = 0) => {
  const { take, notice } = pickAttachable({ files, folders }, have);
  return { taken: take.length, notice };
};

describe('붙이지 않는 것 (49-20)', () => {
  it('CF1 사진 2 + 파일 3이면 앞의 4개만 붙이고 안내 하나', () => {
    const files = [f('image/png'), f('image/jpeg'), f(PDF), f(PDF, 2), f(PDF, 3)];
    expect(pickAttachable({ files, folders: 0 }, 0)).toEqual({ take: files.slice(0, 4), notice: { tone: 'info', text: '사진과 파일은 합쳐서 4개까지 보낼 수 있어요.' } });
    expect(pick([f(PDF), f(PDF)], 3).taken).toBe(1);
  });

  it('CF2 사진 10MB · 파일 25MB까지. 딱 그 크기는 된다', () => {
    expect(pick([f('image/png', 11 * MB)])).toEqual({ taken: 0, notice: { tone: 'error', text: '사진은 10MB까지 올릴 수 있어요.' } });
    expect(pick([f(PDF, 26 * MB)])).toEqual({ taken: 0, notice: { tone: 'error', text: '파일은 25MB까지 올릴 수 있어요.' } });
    expect(pick([f('image/png', 10 * MB), f(PDF, 25 * MB)])).toEqual({ taken: 2, notice: null });
    // heic · svg는 파일이라 25MB까지다
    expect(pick([f('image/heic', 11 * MB), f('image/svg+xml', 11 * MB), f('', 11 * MB)])).toEqual({ taken: 3, notice: null });
  });

  it('빈 파일과 폴더', () => {
    expect(pick([f(PDF, 0)]).notice).toEqual({ tone: 'error', text: '빈 파일은 올릴 수 없어요.' });
    expect(pick([f(PDF)], 0, 1)).toEqual({ taken: 1, notice: { tone: 'error', text: '폴더는 올릴 수 없어요. 파일을 골라 주세요.' } });
  });

  it('까닭이 둘 이상이면 붙이지 못한 수를 말한다. 같은 까닭이 여럿이면 그 까닭이다', () => {
    expect(pick([f(PDF, 0), f('image/png', 11 * MB), f(PDF)], 0, 2)).toEqual({ taken: 1, notice: { tone: 'error', text: '4개는 붙이지 못했어요. 크기와 종류를 확인해 주세요.' } });
    expect(pick([f(PDF, 0), f(PDF, 0)]).notice?.text).toBe('빈 파일은 올릴 수 없어요.');
  });

  it('크기가 안 되는 것은 4개에 세지 않는다', () => {
    expect(pick([f(PDF, 0), f(PDF), f(PDF), f(PDF), f(PDF)])).toEqual({ taken: 4, notice: { tone: 'error', text: '빈 파일은 올릴 수 없어요.' } });
  });
});

it('사진은 png · jpg · gif · webp뿐이다', () => {
  expect(['image/png', 'image/jpeg', 'image/gif', 'image/webp'].map(fileKindOf)).toEqual(['IMAGE', 'IMAGE', 'IMAGE', 'IMAGE']);
  expect(['image/heic', 'image/svg+xml', '', 'video/mp4'].map(fileKindOf)).toEqual(['FILE', 'FILE', 'FILE', 'FILE']);
});

it('크기 글자 — 1MB보다 작으면 KB, 소수점 아래는 한 자리', () => {
  expect([1, 820 * 1024, MB - 1, MB, 1.2 * MB, 25 * MB].map(formatFileSize)).toEqual(['1KB', '820KB', '1.0MB', '1.0MB', '1.2MB', '25.0MB']);
});

describe('파일 이름 (시각규격 37절 15항)', () => {
  it('CF11 끝 두 글자와 확장자는 늘 보인다', () => {
    expect(splitFileName('2026년 2학기 동아리 회의록 최종본.pdf')).toEqual({ head: '2026년 2학기 동아리 회의록 최', tail: '종본.pdf' });
    expect(splitFileName('이모지😀😀.zip')).toEqual({ head: '이모지', tail: '😀😀.zip' });
    expect(splitFileName('README')).toEqual({ head: 'READ', tail: 'ME' });
    expect(splitFileName('a.b')).toEqual({ head: '', tail: 'a.b' });
  });

  it('종류 칸은 확장자 대문자, 없거나 다섯 글자부터는 아이콘이다', () => {
    expect(['a.pdf', 'b.tar.gz', 'c.json', 'd.sketch', 'README', '.gitignore', 'e.'].map(fileTypeLabel)).toEqual(['PDF', 'GZ', 'JSON', null, null, null, null]);
  });
});

it('읽어 주는 말', () => {
  expect([photoLabel('둘', 1, 1), photoLabel('둘', 2, 3)]).toEqual(['둘님이 보낸 사진', '둘님이 보낸 사진 2']);
  expect([spokenFiles([]), spokenFiles([{ kind: 'IMAGE' }, { kind: 'FILE' }, { kind: 'IMAGE' }]), spokenFiles([{ kind: 'FILE' }])]).toEqual(['', '사진 2장 파일 1개', '파일 1개']);
});
