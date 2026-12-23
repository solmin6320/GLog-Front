import { useNavigate } from 'react-router';
import { paths, type PostTypeParam } from '@/shared/lib/paths';
import { LinkButton, Skeleton, Tag } from '@/shared/ui';
import s from './TagFilter.module.css';

const sameTag = (a: string, b: string | undefined) => !!b && a.toLowerCase() === b.toLowerCase();

/** 받는 동안의 칩 폭 (시각규격 20-2) — 375 내용 폭 343에 한 줄로 든다 */
const SKELETON_CHIPS = [60, 52, 68, 56, 48];

/**
 * BD-01 ④ 많이 쓰인 태그 + ⑤ 필터 해제. 태그를 누르면 `?tag=`를 걸고, 걸린 태그는 ✕로 푼다(검색어 · 종류는 유지).
 * 목록에 없는 태그로 들어와도(?tag= 직접 입력) 걸린 태그를 앞에 보여 준다.
 * 지금 탭 태그를 처음 받는 중(loading)이면 줄 자리에 스켈레톤 칩 한 줄(시각규격 20절). 거르는 중이면 스켈레톤 없이 고른 태그 · [필터 해제]만.
 * '불러오는 중' 알림은 목록 스켈레톤의 role="status" 하나만 한다 — 이 줄은 aria-hidden
 */
export function TagFilter({
  tags,
  loading = false,
  type,
  q,
  tag,
}: {
  tags: string[];
  loading?: boolean;
  type: PostTypeParam;
  q?: string;
  tag?: string;
}) {
  const navigate = useNavigate();
  const filtered = !!q || !!tag;
  if (loading && tags.length === 0 && !filtered) {
    return (
      <div className={s.skRow} aria-hidden="true">
        {SKELETON_CHIPS.map((w) => (
          <Skeleton key={w} width={w} height="100%" radius={999} />
        ))}
      </div>
    );
  }
  if (tags.length === 0 && !filtered) return null;
  const list = tag && !tags.some((t) => sameTag(t, tag)) ? [tag, ...tags] : tags;
  const clear = () => void navigate(paths.posts({ type, q }));
  return (
    <div className={s.row} role="group" aria-label="태그로 거르기">
      {list.map((t) =>
        sameTag(t, tag) ? (
          <Tag key={t} label={t} active onRemove={clear} />
        ) : (
          <Tag key={t} label={t} to={paths.posts({ type, q, tag: t })} />
        ),
      )}
      {filtered ? (
        <LinkButton to={paths.posts({ type })} variant="outline" size="xs">
          필터 해제
        </LinkButton>
      ) : null}
    </div>
  );
}
