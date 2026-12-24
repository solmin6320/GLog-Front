import { Fragment } from 'react';
import s from './Sentences.module.css';

/** 문장마다 `.sent`로 감싸 문장째 줄을 바꾼다 (시각규격 16-6 · 21절). 홈 · 주간 활동 배너가 같은 곳에서 꺾인다(동일성 ①) */
export function Sentences({ items }: { items: readonly string[] }) {
  return items.map((t, i) => (
    <Fragment key={t}>
      {i > 0 ? ' ' : null}
      <span className={s.sent}>{t}</span>
    </Fragment>
  ));
}
