import { Component, createRef, type ReactNode } from 'react';

type Props = {
  /** 보이는 첫 화면의 커밋 */
  commit: string;
  /** 서버가 준 레포 정보 */
  info: unknown;
  children: ReactNode;
};
/** anchor가 화면 안에서 있던 높이를 지킨다. swapped: 안내를 눌러 첫 화면이 바뀌었다 */
type Snapshot = { anchor: 'files' | 'readme' | null; top: number; swapped: boolean } | null;

/**
 * 새 값으로 바뀌어도 읽던 자리를 지킨다 (흐름문구 41-21 ② · ④).
 * 바뀌기 바로 전의 자리를 재야 해서 클래스다 — 훅에는 화면을 고치기 직전에 부르는 것이 없다.
 */
export class ReadingPlace extends Component<Props> {
  box = createRef<HTMLDivElement>();

  find(anchor: 'files' | 'readme') {
    // 첫째는 h2 '파일', 둘째는 README 제목
    return this.box.current?.querySelectorAll<HTMLElement>('[data-focus-target]')[anchor === 'files' ? 0 : 1] ?? null;
  }

  override getSnapshotBeforeUpdate(prev: Props): Snapshot {
    const topOf = (el: Element | null | undefined) => el?.getBoundingClientRect().top ?? 0;
    if (prev.commit !== this.props.commit) {
      const list = this.box.current?.querySelector('[data-files]');
      const title = this.find('readme');
      const reading = !!list && !!title && topOf(list) < 0 && topOf(title) < window.innerHeight;
      return { anchor: reading ? 'readme' : null, top: topOf(title), swapped: true };
    }
    if (prev.info !== this.props.info) {
      const info = this.box.current?.querySelector('[data-repo-info]');
      if (info && info.getBoundingClientRect().bottom < 0) return { anchor: 'files', top: topOf(this.find('files')), swapped: false };
    }
    return null;
  }

  override componentDidUpdate(_prev: Props, _state: unknown, snapshot: Snapshot) {
    if (!snapshot) return;
    const { anchor, top, swapped } = snapshot;
    const kept = anchor && this.find(anchor);
    if (kept) {
      const moved = kept.getBoundingClientRect().top - top;
      if (moved) window.scrollBy(0, moved);
    }
    // 누른 버튼이 사라졌다. 커서가 다른 곳에 있으면 옮기지 않는다
    if (swapped && document.activeElement === document.body) (kept ?? this.find('files'))?.focus({ preventScroll: true });
  }

  override render() {
    return <div ref={this.box}>{this.props.children}</div>;
  }
}
