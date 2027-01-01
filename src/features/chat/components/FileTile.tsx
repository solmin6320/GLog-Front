import { fileTypeLabel } from '@/domain/chatFiles';
import { Icon } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import s from './files.module.css';

/** 파일의 종류 칸 — 확장자, 없거나 길면 파일 아이콘 (시각규격 37절 15-2). failed = 올리지 못했다 */
export function FileTile({ name, failed = false }: { name: string; failed?: boolean }) {
  const label = fileTypeLabel(name);
  return (
    <span className={cx(s.tile, failed && s.tileBad)} aria-hidden="true">
      {failed ? <Icon name="alert" size={18} /> : label === null ? <Icon name="file" size={18} /> : label}
    </span>
  );
}
