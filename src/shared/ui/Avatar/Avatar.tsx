import { useState } from 'react';
import { cx } from '../cx';
import styles from './Avatar.module.css';

/** 이름 해시 → --av-1..6 */
function avatarColorIndex(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return (h % 6) + 1;
}

/**
 * 프로필 사진. 이미지가 없거나 못 불러오면 이름 첫 글자 + 이름 해시 색.
 * 사람은 동그라미, 조직 · 팀은 네모 · 대문자 첫 글자(shape="square", 시각규격 25절 V-G8 · 32절 1항).
 * 네모의 모서리는 40부터 8, 그보다 작으면 4다. 팀 표시는 44(카드) · 56(팀 화면 머리) · 72(팀 관리)만 쓴다.
 * 팀 이미지에는 안쪽 1px 테두리가 있다 — 흰 바탕 그림도 네모로 보인다. 글자 표시 · 동그라미 · 조직 칩에는 없다.
 * 장식으로 취급한다(aria-hidden) — 이름은 옆에 글자로 함께 쓴다.
 */
export function Avatar({
  name,
  imageUrl,
  size = 32,
  shape = 'circle',
}: {
  name: string;
  imageUrl?: string | null;
  size?: 20 | 24 | 28 | 32 | 40 | 44 | 56 | 72 | 88;
  shape?: 'circle' | 'square';
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = !!imageUrl && failedUrl !== imageUrl;
  const first = Array.from(name.trim())[0] ?? '?';
  const large = shape === 'square' && size >= 40;
  const initial = shape === 'square' ? first.toUpperCase() : first;
  return (
    <span
      className={cx(styles.av, styles[`s${size}`], shape === 'square' && (large ? styles.squareLg : styles.square), large && showImage && styles.pic)}
      style={showImage ? undefined : { background: `var(--av-${avatarColorIndex(name)})` }}
      aria-hidden="true"
    >
      {showImage ? (
        <img className={styles.img} src={imageUrl} alt="" referrerPolicy="no-referrer" onError={() => setFailedUrl(imageUrl)} />
      ) : (
        initial
      )}
    </span>
  );
}
