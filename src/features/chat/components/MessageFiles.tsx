import { useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { formatFileSize } from '@/domain/chatFiles';
import type { ChatAttachment, ChatMessage, PendingAttachment } from '@/domain/chatMessages';
import { CHAT_FILE_MSG } from '@/domain/messages';
import { Sentences } from '@/features/Sentences';
import { Button, Icon, LoadingDots } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import { useChatImage } from '../attachments';
import type { TeamChatApi } from '../hooks';
import { photoName, photosOf } from '../names';
import { isFocusLost, useHandOver } from '../useHandOver';
import { FileTile } from './FileTile';
import s from './files.module.css';

export type FileActions = {
  /** 사진을 눌렀다 — 크게 보는 창 */
  onPhoto(message: ChatMessage, photo: string, opener: HTMLElement): void;
  onDownload(message: ChatMessage, file: ChatAttachment): void;
  renew: TeamChatApi['renewFiles'];
};

const Grid = ({ one, children }: { one: boolean; children: ReactNode }) => <div className={cx(s.pics, one && s.one)}>{children}</div>;
const Note = ({ id }: { id?: string }) => (
  <p id={id} className={s.fileNote}>
    <Sentences items={CHAT_FILE_MSG.unchecked} />
  </p>
);

/** 메시지의 사진 · 파일 · 검사 안내 (흐름문구 49-22 · 시각규격 37절 15-1 · 15-2). 차례는 사진 → 파일 → 안내다. busy = 내려받는 중인 첨부 */
export function MessageFiles({ message, tabIndex, busy, actions }: { message: ChatMessage; tabIndex: number; busy: ReadonlySet<string>; actions: FileActions }) {
  const noteId = useId();
  const photos = photosOf(message);
  const files = message.attachments.filter((a) => a.kind === 'FILE');
  return (
    <>
      {photos.length ? (
        <Grid one={photos.length === 1}>
          {photos.map((p, i) => (
            <Photo key={p.id} message={message} photo={p} label={photoName(message, i + 1, photos.length)} tabIndex={tabIndex} actions={actions} />
          ))}
        </Grid>
      ) : null}
      {files.length ? (
        <div className={s.files}>
          <div className={s.fileList}>
            {files.map((f) => (
              <FileCard key={f.id} file={f} tabIndex={tabIndex} noteId={noteId} busy={busy.has(f.id)} onDownload={() => actions.onDownload(message, f)} />
            ))}
          </div>
          <Note id={noteId} />
        </div>
      ) : null}
    </>
  );
}

/** 보내는 중인 줄의 사진과 파일. 누를 수 없다 */
export function PendingFiles({ attachments }: { attachments: readonly PendingAttachment[] }) {
  const photos = attachments.filter((a) => a.previewUrl !== null);
  const files = attachments.filter((a) => a.previewUrl === null);
  return (
    <div className={s.sending}>
      {photos.length ? (
        <Grid one={photos.length === 1}>
          {photos.map((p) => (
            <span key={p.key} className={s.pic}>
              <img src={p.previewUrl!} alt={p.name} draggable={false} />
            </span>
          ))}
        </Grid>
      ) : null}
      {files.length ? (
        <div className={s.files}>
          <div className={s.fileList}>
            {files.map((f) => (
              <div key={f.key} className={s.file}>
                <FileText name={f.name} size={f.size} />
              </div>
            ))}
          </div>
          <Note />
        </div>
      ) : null}
    </div>
  );
}

const FileText = ({ name, size }: { name: string; size: number }) => (
  <>
    <FileTile name={name} />
    <span className={s.fileMain}>
      <span className={s.fileName}>{name}</span>
      <span className={s.fileSize}>{formatFileSize(size)}</span>
    </span>
  </>
);

/** 카드 전체가 링크 하나다. 누르면 주소를 확인한 뒤 내려받는다(useFileDownload) */
function FileCard({ file, tabIndex, noteId, busy, onDownload }: { file: ChatAttachment; tabIndex: number; noteId: string; busy: boolean; onDownload: () => void }) {
  const onClick = (e: MouseEvent) => {
    // 새 탭으로 여는 것은 막지 않는다
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (!busy) onDownload();
  };
  return (
    <a
      href={file.downloadUrl}
      rel="noreferrer"
      className={s.file}
      tabIndex={tabIndex}
      // 끌면 브라우저가 파일로 알려 놓는 자리가 나온다
      draggable={false}
      aria-label={CHAT_FILE_MSG.downloadLabel(file.name, formatFileSize(file.size))}
      aria-describedby={noteId}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      onClick={onClick}
    >
      <FileText name={file.name} size={file.size} />
      <span className={s.fileEnd}>
        <Icon name="download" size={18} />
        {busy ? (
          <span className={s.fileDots}>
            <LoadingDots size="sm" />
          </span>
        ) : null}
      </span>
    </a>
  );
}

/** 사진 한 장. 새 주소로도 깨지면 그 자리에 글자와 [다시 시도] */
function Photo({ message, photo, label, tabIndex, actions }: { message: ChatMessage; photo: ChatAttachment; label: string; tabIndex: number; actions: FileActions }) {
  const img = useChatImage(message, photo, actions.renew);
  // 회원이 [다시 시도]를 누른 동안에는 그 버튼이 처리 중으로 남는다
  const [asked, setAsked] = useState(false);
  if (asked && img.state === 'shown') setAsked(false);
  const bad = img.state === 'failed' || (asked && img.state === 'renewing');

  // 그림과 [다시 시도]가 자리를 바꿀 때 초점도 따라간다
  const cell = useRef<HTMLDivElement>(null);
  const give = useRef(false);
  useLayoutEffect(() => {
    if (give.current && isFocusLost()) cell.current?.querySelector('button')?.focus({ preventScroll: true });
    give.current = false;
  }, [bad]);
  const onLost = () => (give.current = true);
  return (
    <div ref={cell}>
      {bad ? (
        <Bad
          tabIndex={tabIndex}
          loading={img.state === 'renewing'}
          onRetry={() => {
            setAsked(true);
            img.retry();
          }}
          onLost={onLost}
        />
      ) : (
        <Shown src={img.src} label={label} tabIndex={tabIndex} onError={img.onError} onOpen={(el) => actions.onPhoto(message, photo.id, el)} onLost={onLost} />
      )}
    </div>
  );
}

function Shown({ src, label, tabIndex, onError, onOpen, onLost }: { src: string; label: string; tabIndex: number; onError: () => void; onOpen: (el: HTMLElement) => void; onLost: () => void }) {
  const ref = useHandOver<HTMLButtonElement>(onLost);
  return (
    <button ref={ref} type="button" className={s.pic} aria-label={label} tabIndex={tabIndex} onClick={(e) => onOpen(e.currentTarget)}>
      <img src={src} alt="" draggable={false} onError={onError} />
    </button>
  );
}

function Bad({ tabIndex, loading, onRetry, onLost }: { tabIndex: number; loading: boolean; onRetry: () => void; onLost: () => void }) {
  const ref = useHandOver<HTMLDivElement>(onLost);
  return (
    <div ref={ref} className={cx(s.pic, s.picBad)}>
      <p>{CHAT_FILE_MSG.imageFailed}</p>
      <Button variant="outline" size="xs" icon="refresh" tabIndex={tabIndex} loading={loading} onClick={onRetry}>
        다시 시도
      </Button>
    </div>
  );
}
