import type { ReactNode } from 'react';
import { Card, SectionHeader, Skeleton, VisuallyHidden } from '@/shared/ui';
import { REPO_COPY } from '../copy';
import { InfoPlaceholder, WithInfo } from './Info';
import s from '../repoView.module.css';

/** 불러오는 중은 한 번만 읽는다 (흐름문구 41-11). 문장은 공용 뼈대와 같다 */
export function Busy({ children }: { children: ReactNode }) {
  return (
    <div role="status" aria-busy="true">
      <VisuallyHidden>불러오는 중이에요.</VisuallyHidden>
      {children}
    </div>
  );
}

const NAME_WIDTHS = [72, 48, 64, 40, 96, 120, 88, 104, 56, 136];
const CODE_WIDTHS = [46, 38, 0, 70, 22, 30, 0, 34, 18, 16, 28, 4, 0, 40, 62, 36];

function Rows({ count }: { count: number }) {
  return (
    <div className={s.list} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={s.row}>
          <span className={s.ico}>
            <Skeleton width={16} height={16} radius={4} />
          </span>
          <span className={s.nameBox}>
            <Skeleton width={NAME_WIDTHS[i % NAME_WIDTHS.length]} height={14} />
          </span>
        </div>
      ))}
    </div>
  );
}

function ArticleLines() {
  return (
    <div className={s.skLines} aria-hidden="true">
      <Skeleton width="34%" height={22} />
      <Skeleton width="72%" height={16} />
      <Skeleton width="68%" height={16} />
      <Skeleton width="40%" height={16} />
      <Skeleton height={120} />
    </div>
  );
}

export const FolderSkeleton = () => (
  <Busy>
    <Rows count={8} />
  </Busy>
);

export const ArticleSkeleton = () => (
  <Busy>
    <ArticleLines />
  </Busy>
);

export const CodeSkeleton = () => (
  <Busy>
    <div className={s.skCode} aria-hidden="true">
      {CODE_WIDTHS.map((width, i) => (
        <Skeleton key={i} width={`${width}%`} height={14} />
      ))}
    </div>
  </Busy>
);

export const ImageSkeleton = () => (
  <Busy>
    <Skeleton height={240} radius={12} />
  </Busy>
);

export function RootSkeleton() {
  return (
    <Busy>
      <div className={s.skHead} aria-hidden="true">
        <Skeleton width={220} height={30} />
        <Skeleton width={300} />
        <Skeleton width={200} />
      </div>
      <WithInfo info={<InfoPlaceholder />}>
        <SectionHeader title={REPO_COPY.files} />
        <Rows count={10} />
        <section className={s.readme}>
          <SectionHeader title={REPO_COPY.readme} />
          <Card>
            <ArticleLines />
          </Card>
        </section>
      </WithInfo>
    </Busy>
  );
}
