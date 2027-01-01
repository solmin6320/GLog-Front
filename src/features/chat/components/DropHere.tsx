import { CHAT_FILE_MSG } from '@/domain/messages';
import { Icon } from '@/shared/ui';
import s from './files.module.css';

/** 파일을 이 칸 위로 끌고 있다 (흐름문구 49-20 · 시각규격 37절 15-4). 마우스로만 쓰므로 화면 읽기에는 알리지 않는다 — 버튼이 같은 일을 한다 */
export const DropHere = () => (
  <div className={s.drop} aria-hidden="true">
    <p>
      <Icon name="clip" size={20} />
      {CHAT_FILE_MSG.dropHere}
    </p>
  </div>
);
