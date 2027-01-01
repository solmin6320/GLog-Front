import { Button } from '../Button';
import { useToastAbove } from '../Toast';
import styles from './UpdateNotice.module.css';

/**
 * 새 내용 안내 (시각규격 28-2절, 흐름문구 41-21 ③ · 38-18 ①). 보던 글을 저절로 바꾸지 않고 화면 아래에 떠서 알린다.
 * 레포 보기와 프로필이 함께 쓴다.
 *   <UpdateNotice shown={fresh !== null} busy={painting} onUpdate={apply} />
 * - **늘 그려 두고 shown으로 켠다.** 읽는 자리(role="status")가 먼저 있어야 나타나는 순간 화면 읽기가 읽는다. 초점은 옮기지 않는다
 * - 화면 아래에 뜨지만 Tab · 읽는 차례는 두는 자리를 따른다. PageContainer 안에 둔다 — 그래야 화면 끝 여백이 늘어난다
 * - 누르면 무엇을 바꿀지와 그 뒤의 스크롤 · 초점 · 토스트(MSG.updated)는 화면이 정한다. 버튼이 없어지므로 초점을 옮겨 준다
 */
export function UpdateNotice({ shown, busy = false, onUpdate }: { shown: boolean; busy?: boolean; onUpdate: () => void }) {
  const toastRef = useToastAbove();
  return (
    <div ref={shown ? toastRef : undefined} className={shown ? styles.notice : styles.closed}>
      <span role="status">{shown ? '새 내용이 있어요.' : null}</span>
      {shown ? (
        <Button variant="outline" size="sm" icon="refresh" aria-label="새로고침, 새 내용으로 바꿔요" loading={busy} onClick={onUpdate}>
          새로고침
        </Button>
      ) : null}
    </div>
  );
}
