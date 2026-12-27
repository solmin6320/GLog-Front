import type { ReactNode } from 'react';
import { GithubButton } from '@/features/repoView/components/Failure';
import { Busy } from '@/features/repoView/components/Skeletons';
import r from '@/features/repoView/repoView.module.css';
import g from '@/features/profile/github.module.css';
import { PageTitle, SectionHeader, Skeleton } from '@/shared/ui';
import { ORG_COPY } from '../copy';
import s from '../orgView.module.css';

/** 머리 + 'GitHub에 공개된 내용만 보여요.' — 조직 · 프로젝트가 같다. desc가 없으면 그 줄만 빠진다 */
export function Head({
  title,
  mark,
  meta,
  desc,
  origin,
  href,
}: {
  title: ReactNode;
  mark?: ReactNode;
  meta?: ReactNode;
  desc: string | null;
  origin: ReactNode;
  href: string;
}) {
  return (
    <>
      <PageTitle
        title={title}
        mark={mark}
        meta={meta}
        sub={
          <>
            {desc ? <span className={r.desc}>{desc}</span> : null}
            <span className={r.origin}>{origin}</span>
          </>
        }
        actions={<GithubButton href={href} size="xs" />}
      />
      <p className={s.note}>{ORG_COPY.publicOnly}</p>
    </>
  );
}

const NAME = [140, 96, 180, 120, 160, 88];
const DESC = [62, 48, 70, 40, 56, 66];

/** 조직 화면의 줄 뼈대. 읽는 글자는 Busy가 한 번만 */
export function RowsSkeleton({ count, desc }: { count: number; desc: boolean }) {
  return (
    <div className={g.list} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={g.row}>
          <div className={g.nameLine}>
            <Skeleton width={NAME[i % NAME.length]} height={16} />
          </div>
          {desc ? (
            <div className={s.skDesc}>
              <Skeleton width={`${DESC[i % DESC.length]}%`} height={14} />
            </div>
          ) : null}
          <div className={g.meta}>
            <Skeleton width={150} height={14} />
          </div>
        </div>
      ))}
    </div>
  );
}

const LINES = [46, 34, 58, 40, 52, 30, 44, 38];

export function ItemsSkeleton() {
  return (
    <div className={s.skTable} aria-hidden="true">
      {LINES.map((width, i) => (
        <div key={i}>
          <Skeleton width={`${width}%`} height={16} />
        </div>
      ))}
    </div>
  );
}

/** 우리 서버의 답을 기다리는 동안 — 열어도 되는지 모르므로 주소에 적힌 이름도 [GitHub에서 보기]도 아직 두지 않는다 */
function HeadSkeleton() {
  return (
    <div className={r.skHead} aria-hidden="true">
      <Skeleton width={220} height={30} />
      <Skeleton width={300} />
      <Skeleton width={200} />
    </div>
  );
}

export const OrgSkeleton = () => (
  <Busy>
    <HeadSkeleton />
    <SectionHeader title={ORG_COPY.repositories} />
    <RowsSkeleton count={6} desc />
    <div className={s.section}>
      <SectionHeader title={ORG_COPY.projects} />
      <RowsSkeleton count={2} desc={false} />
    </div>
  </Busy>
);

export const ProjectSkeleton = () => (
  <Busy>
    <HeadSkeleton />
    <SectionHeader title={ORG_COPY.items} />
    <ItemsSkeleton />
  </Busy>
);
