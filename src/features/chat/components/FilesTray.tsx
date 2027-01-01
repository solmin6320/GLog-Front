import { useLayoutEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { formatFileSize, splitFileName } from '@/domain/chatFiles';
import { CHAT_FILE_MSG } from '@/domain/messages';
import { Button, Icon, VisuallyHidden } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import type { FieldApi } from '../hooks';
import type { AttachedFile } from '../uploads';
import { isFocusLost, useHandOver } from '../useHandOver';
import { FileTile } from './FileTile';
import s from './files.module.css';

const COPY = CHAT_FILE_MSG;

/** 붙인 사진과 파일이 모이는 자리 (흐름문구 49-21 · 시각규격 37절 15-2). 붙인 것이 없으면 그리지 않는다 */
export function FilesTray({ files, field, attachRef }: { files: readonly AttachedFile[]; field: FieldApi; /** [사진 · 파일 붙이기] */ attachRef: RefObject<HTMLButtonElement | null> }) {
  const listRef = useRef<HTMLUListElement>(null);

  // 초점이 있던 것을 뺐다 → 다음 것, 없으면 앞 것, 없으면 붙이는 버튼
  const before = useRef(files);
  const gone = useRef<string | null>(null);
  useLayoutEffect(() => {
    const old = before.current;
    const key = gone.current;
    before.current = files;
    gone.current = null;
    if (key === null || !isFocusLost()) return;
    const at = old.findIndex((f) => f.key === key);
    const left = (f: AttachedFile) => files.some((now) => now.key === f.key);
    const next = old.slice(at + 1).find(left) ?? old.slice(0, at).reverse().find(left);
    (next ? listRef.current?.querySelector<HTMLElement>(`[data-file="${next.key}"]`) : attachRef.current)?.focus();
  });

  if (!files.length) return null;
  return (
    <ul ref={listRef} className={s.tray}>
      {files.map((f) => (
        <Attached key={f.key} file={f} field={field} onFocusedGone={() => (gone.current = f.key)} />
      ))}
    </ul>
  );
}

function Attached({ file, field, onFocusedGone }: { file: AttachedFile; field: FieldApi; onFocusedGone: () => void }) {
  const { key, name, size, previewUrl, state, percent } = file;
  const rowRef = useHandOver<HTMLLIElement>(onFocusedGone);
  const xRef = useRef<HTMLButtonElement>(null);
  const failed = state === 'failed';
  const going = state === 'waiting' || state === 'uploading';
  const status = state === 'waiting' ? COPY.waiting : state === 'uploading' ? COPY.uploading(percent) : failed ? COPY.failed : null;
  const bar = state === 'uploading' ? <span className={s.bar} style={{ '--p': `${percent}%` } as CSSProperties} aria-hidden="true" /> : null;
  const x = (
    <button
      ref={xRef}
      type="button"
      className={s.x}
      data-file={key}
      aria-label={going ? COPY.cancelLabel(name) : COPY.removeLabel(name)}
      // 쓰던 칸의 초점을 가져가지 않는다([보내기]와 같다)
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => field.removeFile(key)}
    >
      <Icon name="x" size={12} />
    </button>
  );

  if (previewUrl !== null && !failed) {
    return (
      <li ref={rowRef} className={cx(s.up, s.upPhoto)}>
        <img src={previewUrl} alt={name} draggable={false} />
        {status ? (
          <span className={s.veil}>
            <b aria-hidden="true">{state === 'waiting' ? <Icon name="clock" size={14} /> : `${percent}%`}</b>
            <VisuallyHidden>{status}</VisuallyHidden>
          </span>
        ) : null}
        {bar}
        {x}
      </li>
    );
  }
  const { head, tail } = splitFileName(name);
  return (
    <li ref={rowRef} className={cx(s.up, s.upFile, failed && s.upBad)}>
      <FileTile name={name} failed={failed} />
      <span className={s.fileMain}>
        <span className={s.mid} aria-hidden="true">
          <span>{head}</span>
          <span>{tail}</span>
        </span>
        <VisuallyHidden>{name}</VisuallyHidden>
        <span className={cx(s.fileSize, failed && s.badText)}>{status ?? formatFileSize(size)}</span>
      </span>
      {failed ? (
        <Button
          variant="outline"
          size="xs"
          icon="refresh"
          aria-label={COPY.retryLabel(name)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            // 누르면 이 버튼은 사라진다
            if (document.activeElement === e.currentTarget) xRef.current?.focus();
            field.retryFile(key);
          }}
        >
          다시 시도
        </Button>
      ) : null}
      {bar}
      {x}
    </li>
  );
}
