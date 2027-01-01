import { type MouseEvent, type ReactNode, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../cx';
import { IconButton } from '../IconButton';
import { focusables } from './focusable';
import styles from './Modal.module.css';
import { useDialog } from './useDialog';
import { useMoreBelow } from './useMoreBelow';

/**
 * 공통 대화상자. body로 포털, role=dialog · aria-modal.
 * 열리면 본문 · 바닥의 첫 포커스 가능한 요소(없으면 닫기 버튼)에 포커스, Tab은 안에서만 돈다,
 * Esc · 바깥 클릭 · 닫기 버튼 → onClose, 닫히면 연 요소로 포커스 복귀, 뒤 화면 스크롤 잠금.
 * describeBody: 켜면 열릴 때 본문 전체를 설명(aria-describedby)으로 읽는다 (시각규격 17절 4항). 켜지 않은 창은 제목만 이름으로 읽는다.
 * locked: 보내는 동안 닫지 못하게 한다 — 닫기 버튼 disabled, Esc · 바깥 클릭 무시 (시각규격 22-6).
 */
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
  locked = false,
  describeBody = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  locked?: boolean;
  describeBody?: boolean;
}) {
  if (!open) return null;
  return (
    <ModalDialog onClose={onClose} title={title} footer={footer} size={size} locked={locked} describeBody={describeBody}>
      {children}
    </ModalDialog>
  );
}

function ModalDialog({
  onClose,
  title,
  children,
  footer,
  size,
  locked,
  describeBody,
}: {
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size: 'sm' | 'md' | 'lg';
  locked: boolean;
  describeBody: boolean;
}) {
  const titleId = useId();
  const bodyId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // 본문이 아래로 더 남은 동안 버튼 줄 위에 선을 보인다. 버튼 줄이 없는 창은 재지 않는다
  const { scrollRef, innerRef, more } = useMoreBelow(Boolean(footer));
  const downOnOverlay = useRef(false);
  const requestClose = () => {
    if (!locked) onClose();
  };
  const trapTab = useDialog({
    dialogRef,
    onClose: requestClose,
    firstFocus: () => focusables(contentRef.current)[0] ?? focusables(dialogRef.current)[0] ?? dialogRef.current,
  });

  const onOverlayDown = (e: MouseEvent<HTMLDivElement>) => {
    downOnOverlay.current = e.target === e.currentTarget;
  };
  const onOverlayClick = (e: MouseEvent<HTMLDivElement>) => {
    if (downOnOverlay.current && e.target === e.currentTarget) requestClose();
    downOnOverlay.current = false;
  };

  return createPortal(
    <div className={styles.overlay} onMouseDown={onOverlayDown} onClick={onOverlayClick}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describeBody ? bodyId : undefined}
        tabIndex={-1}
        className={cx(styles.dialog, styles[size])}
        onKeyDown={trapTab}
      >
        <div className={styles.head}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          <IconButton label="닫기" icon="x" disabled={locked} onClick={requestClose} />
        </div>
        <div ref={contentRef} className={styles.content}>
          <div ref={scrollRef} id={describeBody ? bodyId : undefined} className={cx(styles.body, !footer && styles.noFooter)}>
            <div ref={innerRef}>{children}</div>
          </div>
          {footer ? <div className={cx(styles.footer, more && styles.more)}>{footer}</div> : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
