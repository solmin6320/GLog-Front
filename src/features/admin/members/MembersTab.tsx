import { useEffect, useId, useRef, useState } from 'react';
import { useApolloClient } from '@apollo/client/react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { DEFAULT_PAGE_SIZE, usePagedList } from '@/shared/api';
import { formatDotDate, formatDotDateTime } from '@/shared/lib/format';
import { memberTermOf, parseAdminMembersSearch, paths, SEARCH_MAX, type AdminMemberStatusParam } from '@/shared/lib/paths';
import { isBlankText, trimBlank, VALIDATION_MSG } from '@/shared/lib/validators';
import {
  Avatar,
  Button,
  DataTable,
  EmptyState,
  Icon,
  LoadMore,
  Pill,
  QueryBoundary,
  SearchInput,
  Select,
  StatusBadge,
  TableSkeleton,
  VisuallyHidden,
  type Column,
} from '@/shared/ui';
import { AdminMembersQuery } from './api';
import { PromoteDialog, SuspendDialog, UnsuspendDialog } from './MemberDialogs';
import { COPY, STATUS_FILTER, STATUS_OPTIONS, type MemberRow } from './model';
import s from './Members.module.css';

const DIALOGS = { suspend: SuspendDialog, unsuspend: UnsuspendDialog, promote: PromoteDialog };
type DialogKind = keyof typeof DIALOGS;

/** 커서를 돌려놓을 자리의 차례: 그 줄 → 창을 열 때 그 아래에 있던 줄들 */
type FocusOrder = readonly string[];

const isStatusParam = (v: string): v is AdminMemberStatusParam => STATUS_OPTIONS.some((o) => o.value === v);

/**
 * AD-01 회원 관리 (`/admin/members?status=&q=`, 흐름문구 40-3 · 40-4, 시각규격 27절). 필터 상태는 URL 하나뿐이다.
 * 검색(닉네임 · GitHub 아이디) + 상태 / 가입 최신순 20개씩 / 일반 회원 [관리자로 지정] [정지], 정지 회원 [정지 해제], 관리자는 버튼 없음.
 * 회원 수는 보이지 않는다 — 서버가 전체 수를 주지 않는다.
 */
export function MembersTab() {
  useDocumentTitle(COPY.title);
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const client = useApolloClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { status, q } = parseAdminMembersSearch(searchParams);
  const go = (next: { status: AdminMemberStatusParam; q?: string }) => navigate(paths.adminMembers(next));

  const wanted = STATUS_FILTER[status];
  const list = usePagedList(AdminMembersQuery, {
    variables: { status: wanted, search: q ?? null },
    select: (d) => d.adminMembers,
  });
  // 정지 · 해제는 서버 답으로 줄만 바뀐다 — 걸러 보던 상태와 달라진 줄은 여기서 뺀다 (40-4 '성공 뒤 목록')
  const rows = wanted ? list.nodes.filter((r) => r.status === wanted) : list.nodes;

  const [dialog, setDialog] = useState<{ kind: DialogKind; row: MemberRow; order: FocusOrder } | null>(null);
  const [restore, setRestore] = useState<{ order: FocusOrder } | null>(null);
  const actionCells = useRef(new Map<string, HTMLElement>());

  // 누른 버튼이 사라져 커서가 body로 떨어졌으면: 같은 줄의 새 버튼 → 다음 줄의 첫 버튼 → h2 (40-4)
  useEffect(() => {
    if (!restore) return;
    const now = document.activeElement;
    if (now && now !== document.body) return;
    for (const id of restore.order) {
      const button = actionCells.current.get(id)?.querySelector('button');
      if (button) {
        button.focus();
        return;
      }
    }
    titleRef.current?.focus();
  }, [restore]);

  const open = (kind: DialogKind, row: MemberRow) =>
    setDialog({ kind, row, order: rows.slice(rows.findIndex((r) => r.id === row.id)).map((r) => r.id) });

  const done = (order: FocusOrder) => {
    setDialog(null);
    setRestore({ order });
  };
  const gone = (order: FocusOrder) => {
    setDialog(null);
    client
      .refetchQueries({ include: [AdminMembersQuery] })
      .catch(() => undefined)
      .then(() => setRestore({ order }));
  };

  const columns: Column<MemberRow>[] = [
    { key: 'member', header: '회원', render: (r) => <MemberCell row={r} /> },
    // 회원은 해를 넘겨 남으므로 연도까지 (전체 팀 '만든 날'과 같은 꼴)
    { key: 'joined', header: '가입', render: (r) => <span className={s.date}>{formatDotDate(r.createdAt)}</span> },
    { key: 'status', header: '상태', render: (r) => <StatusCell row={r} /> },
    {
      key: 'actions',
      header: '처리',
      align: 'right',
      // 관리자는 정지할 수 없고 해제(강등)도 없다 — 꺼진 버튼도 두지 않는다
      render: (r) =>
        r.role === 'ADMIN' && r.status !== 'SUSPENDED' ? null : (
          <div
            className={s.actions}
            ref={(el) => {
              if (el) actionCells.current.set(r.id, el);
              else actionCells.current.delete(r.id);
            }}
          >
            {(r.status === 'SUSPENDED' ? (['unsuspend'] as const) : (['promote', 'suspend'] as const)).map((kind) => (
              <Button
                key={kind}
                size="xs"
                variant={kind === 'suspend' ? 'danger' : 'outline'}
                aria-label={COPY[kind].label(r.member.nickname)}
                onClick={() => open(kind, r)}
              >
                {COPY[kind].action}
              </Button>
            ))}
          </div>
        ),
    },
  ];

  const Dialog = dialog ? DIALOGS[dialog.kind] : null;

  return (
    <section aria-labelledby={titleId}>
      <div className={s.head}>
        <h2 id={titleId} ref={titleRef} tabIndex={-1} className={s.title}>
          {COPY.title}
        </h2>
      </div>

      <div className={s.toolbar}>
        <div className={s.search}>
          <MemberSearch q={q} onSearch={(next) => go({ status, q: next })} />
        </div>
        <div className={s.filter}>
          <Select
            aria-label="상태"
            options={STATUS_OPTIONS}
            value={status}
            onChange={(e) => {
              if (isStatusParam(e.target.value)) go({ status: e.target.value, q });
            }}
          />
        </div>
      </div>

      <QueryBoundary
        loading={list.loading}
        error={list.error}
        data={list.data}
        skeleton={<TableSkeleton rows={5} cols={4} card={['tall', 'text', 'text', 'button']} />}
        onRetry={list.refetch}
      >
        {() =>
          rows.length === 0 && !list.hasMore ? (
            q ? (
              <EmptyState
                icon="search"
                title={COPY.emptySearch}
                action={
                  <Button variant="outline" size="sm" onClick={() => go({ status })}>
                    검색 지우기
                  </Button>
                }
              />
            ) : (
              // 전체 · 이용 중은 비지 않는다 — 보는 관리자가 있다
              <EmptyState icon="users" title={COPY.emptySuspended} />
            )
          ) : (
            <>
              <div className={s.table}>
                <DataTable columns={columns} rows={rows} rowKey={(r) => r.id} caption={COPY.tableCaption} />
              </div>
              <LoadMore
                hasMore={list.hasMore}
                loading={list.loadingMore}
                error={list.loadMoreError}
                onLoadMore={list.loadMore}
                endText={list.nodes.length > DEFAULT_PAGE_SIZE ? undefined : null}
              />
            </>
          )
        }
      </QueryBoundary>

      {dialog && Dialog ? (
        <Dialog row={dialog.row} onClose={() => setDialog(null)} onDone={() => done(dialog.order)} onGone={() => gone(dialog.order)} />
      ) : null}
    </section>
  );
}

/** 사진 + 닉네임(프로필) + '관리자' / @아이디(GitHub 새 탭). 정지 회원의 프로필은 '없음'으로 열려 닉네임은 글자만 둔다 */
function MemberCell({ row }: { row: MemberRow }) {
  const { nickname, githubLogin, profileImageUrl } = row.member;
  return (
    <div className={s.member}>
      <Avatar name={nickname} imageUrl={profileImageUrl} size={32} />
      <div className={s.who}>
        <span className={s.nameLine}>
          {row.status === 'SUSPENDED' ? (
            <span className={s.name}>{nickname}</span>
          ) : (
            <Link to={paths.profile(row.member.id)} className={s.nameLink}>
              {nickname}
            </Link>
          )}
          {row.role === 'ADMIN' ? <Pill tone="line">{COPY.admin}</Pill> : null}
        </span>
        <a className={s.login} href={`https://github.com/${encodeURIComponent(githubLogin)}`} target="_blank" rel="noopener noreferrer">
          <span>{`@${githubLogin}`}</span>
          <Icon name="ext" size={12} />
          <VisuallyHidden>GitHub 프로필, 새 탭에서 열려요</VisuallyHidden>
        </a>
      </div>
    </div>
  );
}

/** 이용 중은 글자, 이용 정지는 배지 + 시각 + 사유(두 줄 말줄임 — 전체는 [정지 해제] 창에서) */
function StatusCell({ row }: { row: MemberRow }) {
  if (row.status !== 'SUSPENDED') return <span className={s.active}>{COPY.active}</span>;
  return (
    <div className={s.susp}>
      <StatusBadge kind="memberStatus" status={row.status} />
      {row.suspendedAt ? <span className={s.since}>{COPY.since(formatDotDateTime(row.suspendedAt))}</span> : null}
      {row.suspendReason ? <span className={s.reason}>{COPY.reason(row.suspendReason)}</span> : null}
    </div>
  );
}

/** 검색창 — 입력 중인 값은 여기만 갖고, Enter로 URL(q)에 올린다. 지우면 바로 전체로 돌아간다 (게시물 관리와 같다) */
function MemberSearch({ q, onSearch }: { q: string | undefined; onSearch: (q: string | undefined) => void }) {
  const [draft, setDraft] = useState(q ?? '');
  const [error, setError] = useState<string | null>(null);
  // 뒤로 가기 등으로 URL의 q가 바뀌면 입력값도 따라간다 (렌더 중 상태 맞추기)
  const [syncedQ, setSyncedQ] = useState(q);
  if (syncedQ !== q) {
    setSyncedQ(q);
    setDraft(q ?? '');
    setError(null);
  }
  return (
    <SearchInput
      size="sm"
      value={draft}
      onChange={(v) => {
        setDraft(v);
        setError(null);
        if (isBlankText(v) && q) onSearch(undefined);
      }}
      onSubmit={(v) => {
        // 서버는 '@' 하나를 뗀 뒤 2자부터 받는다 — 한 글자는 묻지 않고 칸 아래에 알린다
        if (!isBlankText(v) && !memberTermOf(v)) setError(VALIDATION_MSG.searchTooShort);
        else onSearch(trimBlank(v) || undefined);
      }}
      placeholder={COPY.searchPlaceholder}
      maxLength={SEARCH_MAX}
      ariaLabel={COPY.searchLabel}
      error={error}
    />
  );
}
