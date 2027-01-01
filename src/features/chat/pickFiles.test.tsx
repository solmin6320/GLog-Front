import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { pickedFile } from '@/test/chatStorage';
import { filesOfInput, filesOfPaste, useFileDrop } from './pickFiles';

const PDF = pickedFile('a.pdf');
type Entry = File | 'folder';
/** jsdom에는 DataTransfer가 없다 */
const transfer = (entries: Entry[], text = ''): DataTransfer =>
  ({
    types: [...(text ? ['text/plain'] : []), ...(entries.length ? ['Files'] : [])],
    getData: (type: string) => (type === 'text/plain' ? text : ''),
    dropEffect: 'none',
    items: [
      ...(text ? [{ kind: 'string', getAsFile: () => null }] : []),
      ...entries.map((e) => ({ kind: 'file', webkitGetAsEntry: () => ({ isDirectory: e === 'folder' }), getAsFile: () => (e === 'folder' ? pickedFile('폴더') : e) })),
    ],
  }) as unknown as DataTransfer;

it('CF3 글자와 그림이 함께 든 붙여넣기는 글자만이다. 그림만이면 붙는다', () => {
  expect(filesOfPaste(transfer([PDF], '표의 글자'))).toBeNull();
  expect(filesOfPaste(transfer([PDF]))).toEqual({ files: [PDF], folders: 0 });
  expect(filesOfPaste(transfer([]))).toBeNull();
});

it('고르기 창에서 고르면 칸을 비운다. 그냥 닫으면 아무 일도 없다', () => {
  const input = { files: [PDF], value: 'C:\\fakepath\\a.pdf' } as unknown as HTMLInputElement;
  expect(filesOfInput(input)).toEqual({ files: [PDF], folders: 0 });
  expect(input.value).toBe('');
  expect(filesOfInput({ files: [], value: '' } as unknown as HTMLInputElement)).toBeNull();
});

describe('끌어다 놓기', () => {
  const pick = vi.fn();
  function Zone({ can = true }: { can?: boolean }) {
    const { over, zone } = useFileDrop(can ? pick : null);
    return (
      <div>
        <div data-testid="zone" {...zone}>
          <span data-testid="inside">{over ? '여기에 놓으면 붙어요.' : ''}</span>
        </div>
        <div data-testid="outside" />
      </div>
    );
  }
  const send = (id: string, type: 'dragEnter' | 'dragOver' | 'dragLeave' | 'drop', dataTransfer: DataTransfer, relatedTarget: Element | null = null) => {
    const el = screen.getByTestId(id);
    const e = createEvent[type](el, { dataTransfer });
    Object.defineProperty(e, 'relatedTarget', { value: relatedTarget });
    fireEvent(el, e);
    return e.defaultPrevented;
  };
  const shown = () => screen.getByTestId('inside').textContent;
  beforeEach(() => pick.mockClear());

  it('대화 자리에 놓으면 폴더를 갈라 넘긴다. 안에서 움직이는 동안에는 안내가 그대로다', () => {
    render(<Zone />);
    const data = transfer([PDF, 'folder']);
    send('zone', 'dragEnter', data);
    expect(send('zone', 'dragOver', data)).toBe(true);
    expect(data.dropEffect).toBe('copy');
    send('zone', 'dragLeave', data, screen.getByTestId('inside'));
    expect(shown()).toBe('여기에 놓으면 붙어요.');
    expect(send('zone', 'drop', data)).toBe(true);
    expect(pick).toHaveBeenCalledExactlyOnceWith({ files: [PDF], folders: 1 });
    expect(shown()).toBe('');
  });

  it('CF4 다른 자리에 놓아도 브라우저가 파일을 열지 않는다. 글자를 끄는 것은 막지 않는다', () => {
    const { unmount } = render(<Zone />);
    const data = transfer([PDF]);
    send('zone', 'dragEnter', data);
    send('zone', 'dragLeave', data, screen.getByTestId('outside'));
    expect(shown()).toBe('');
    expect(send('outside', 'dragOver', data)).toBe(true);
    expect(data.dropEffect).toBe('none');
    expect(send('outside', 'drop', data)).toBe(true);
    expect(pick).not.toHaveBeenCalled();
    expect(send('outside', 'drop', transfer([], '글자'))).toBe(false);
    unmount();
  });

  it('쓸 수 없는 때에는 받지 않고 막기만 한다', () => {
    render(<Zone can={false} />);
    const data = transfer([PDF]);
    send('zone', 'dragEnter', data);
    expect(shown()).toBe('');
    expect(send('zone', 'drop', data)).toBe(true);
    expect(pick).not.toHaveBeenCalled();
  });
});
