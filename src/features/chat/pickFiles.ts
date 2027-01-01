/**
 * 붙여넣기와 끌어다 놓기에서 파일 고르기 (흐름문구 49-20). 입력칸 왼쪽 버튼은 filesOfInput을 쓴다.
 */
import { useEffect, useState, type DragEvent as ReactDragEvent } from 'react';
import type { Picked } from '@/domain/chatFiles';

/** 고르기 창에서 고른 것. 같은 파일을 다시 고를 수 있게 칸을 비운다. 고르지 않고 닫았으면 null */
export function filesOfInput(input: HTMLInputElement): Picked | null {
  const files = [...(input.files ?? [])];
  input.value = '';
  return files.length ? { files, folders: 0 } : null;
}

/** 붙여넣은 것. 글자가 함께 있으면 null — 글자만 넣는다(표 · 문서를 복사하면 그림이 따라온다). null이 아니면 preventDefault 한다 */
export function filesOfPaste(data: DataTransfer): Picked | null {
  if (data.getData('text/plain') !== '') return null;
  return filesOf(data);
}

/** 끌어온 것이 파일인가. 끄는 동안에는 무엇인지까지는 알 수 없다 */
export const isFileDrag = (data: DataTransfer | null): boolean => data?.types.includes('Files') === true;

/** 놓은 것. 폴더는 파일처럼 오므로 갈라 센다. 이벤트 안에서 바로 불러야 한다 — 나중에는 비어 있다 */
export function filesOf(data: DataTransfer): Picked | null {
  const files: File[] = [];
  let folders = 0;
  for (const item of data.items) {
    if (item.kind !== 'file') continue;
    if (item.webkitGetAsEntry?.()?.isDirectory) folders += 1;
    else {
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  }
  return files.length || folders ? { files, folders } : null;
}

/**
 * 대화 자리 전체를 놓는 곳으로 쓴다. zone을 그 자리에 펼치고, over인 동안 '여기에 놓으면 붙어요.'를 보인다.
 * 채팅 화면의 다른 자리에 놓아도 브라우저가 그 파일을 열지 않는다 — 열면 쓰던 글이 사라진다.
 * onPick이 null이면(쓸 수 없는 때) 받지 않고 막기만 한다
 */
export function useFileDrop(onPick: ((picked: Picked) => void) | null) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const keep = (e: DragEvent) => {
      if (!isFileDrag(e.dataTransfer) || e.defaultPrevented) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = 'none';
    };
    const end = () => setOver(false);
    window.addEventListener('dragover', keep);
    window.addEventListener('drop', keep);
    window.addEventListener('drop', end);
    return () => {
      window.removeEventListener('dragover', keep);
      window.removeEventListener('drop', keep);
      window.removeEventListener('drop', end);
    };
  }, []);

  const accepts = (e: ReactDragEvent) => onPick !== null && isFileDrag(e.dataTransfer);
  const zone = {
    onDragEnter: (e: ReactDragEvent) => {
      if (accepts(e)) setOver(true);
    },
    onDragOver: (e: ReactDragEvent) => {
      if (!accepts(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setOver(true);
    },
    onDragLeave: (e: ReactDragEvent) => {
      // 안의 다른 요소로 옮겨 간 것은 나간 것이 아니다
      if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setOver(false);
    },
    onDrop: (e: ReactDragEvent) => {
      setOver(false);
      if (!accepts(e)) return;
      e.preventDefault();
      const picked = filesOf(e.dataTransfer);
      if (picked) onPick?.(picked);
    },
  };
  return { over: over && onPick !== null, zone };
}
