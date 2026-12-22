import { type ReactNode, type Ref, useId } from 'react';
import { cx } from '../cx';
import { Icon } from '../Icon';
import styles from './RadioCard.module.css';

/** 줄 결과 (이름 아래 작은 글자). ok = 됨(체크 · 초록), no = 못 함(경고 · 주황) */
export type CheckCardResult = { tone: 'ok' | 'no'; text: ReactNode };

/**
 * 카드 모양 체크박스 (시각규격 22-7). RadioCard와 같은 카드에 표시만 네모다. 줄마다 Tab으로 멈추고 Space로 바꾼다.
 * 묶음(role="group" · 이름 · 오류 줄)과 목록 스크롤은 화면이 맡는다.
 * - disabled: 고를 수 없는 줄. 결과가 없으면 카드를 흐리게, 있으면 흐리게 하지 않고 바탕으로 끔을 알린다.
 * - busy: 보내는 동안 잠깐 잠근다. 모양은 그대로다.
 * - ref: 실제 input (검사에 걸렸을 때 커서를 옮길 곳).
 */
export function CheckCard({
  name,
  value,
  checked,
  onChange,
  title,
  result,
  disabled = false,
  busy = false,
  ref,
}: {
  name?: string;
  value?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  title: ReactNode;
  result?: CheckCardResult;
  disabled?: boolean;
  busy?: boolean;
  ref?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  const titleId = `${id}-title`;
  const resultId = `${id}-result`;
  const done = disabled && !!result;
  return (
    <label
      htmlFor={id}
      className={cx(
        styles.card,
        checked && !disabled && styles.on,
        disabled && !done && styles.disabled,
        done && styles.done,
        done && checked && styles.sent,
        busy && !disabled && styles.busy,
      )}
    >
      <input
        ref={ref}
        id={id}
        type="checkbox"
        className={styles.input}
        name={name}
        value={value}
        checked={checked}
        disabled={disabled || busy}
        onChange={(e) => onChange(e.target.checked)}
        aria-labelledby={titleId}
        aria-describedby={result ? resultId : undefined}
      />
      <span className={styles.chk} aria-hidden="true">
        {checked ? <Icon name="check" size={13} strokeWidth={3} /> : null}
      </span>
      <span className={styles.text}>
        <span id={titleId} className={styles.title}>
          {title}
        </span>
        {result ? (
          <span id={resultId} className={cx(styles.result, result.tone === 'ok' ? styles.ok : styles.no)}>
            <Icon name={result.tone === 'ok' ? 'check' : 'alert'} size={13} strokeWidth={result.tone === 'ok' ? 2.6 : 2} />
            <span>{result.text}</span>
          </span>
        ) : null}
      </span>
    </label>
  );
}
