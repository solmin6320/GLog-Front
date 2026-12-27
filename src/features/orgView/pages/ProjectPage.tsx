import { useLocation } from 'react-router';
import { dateLabel } from '@/features/profile/github';
import { Failure } from '@/features/repoView/components/Failure';
import { NotFound } from '@/features/repoView/components/FullStates';
import { Busy } from '@/features/repoView/components/Skeletons';
import { originText } from '@/features/repoView/copy';
import { useGithub } from '@/features/repoView/lib/useGithub';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useClock } from '@/session';
import { type GithubProjectItem, type GithubProjectOwner, isOwnerName, isProjectNumber, project, projectFields, projectItems } from '@/shared/api/github';
import { parseInsideProfile } from '@/shared/lib/paths';
import { useMarkCrumbLeaf, useMarkCrumbOrg } from '@/shared/lib/profileCrumb';
import { type Column, DataTable, EmptyState, FullState, Icon, Pill, SectionHeader, Skeleton, VisuallyHidden } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import { Gate, OwnIdRedirect } from '../components/Gate';
import { Head, ItemsSkeleton, ProjectSkeleton } from '../components/Parts';
import { ORG_COPY } from '../copy';
import { type Access, organizationAccess, userProjectAccess } from '../lib/access';
import s from '../orgView.module.css';

/**
 * PR-05 프로젝트 보기 (기능명세서 8장 '사이트 안 조직 · 프로젝트 보기') —
 * `/profile/:userId/orgs/:login/projects/:no`(조직) · `/profile/:userId/projects/:no`(개인)
 */
export default function ProjectPage() {
  const at = parseInsideProfile(useLocation().pathname);
  if (at?.view !== 'project') return <FullState kind="notFound" />;
  if (at.userId === 'me') return <OwnIdRedirect />;
  const { org, name: no } = at;
  return (
    <Gate<GithubProjectOwner>
      key={`${at.userId}/${org}/${no}`}
      what="project"
      place={at}
      valid={isProjectNumber(no) && (org === null || isOwnerName(org))}
      crumb={{ org, leaf: null }}
      access={(github): Access<GithubProjectOwner> => {
        const access: Access<{ login: string }> = org === null ? userProjectAccess(github, no) : organizationAccess(github, org);
        return access.state === 'open' ? { state: 'open', value: { type: org === null ? 'user' : 'org', login: access.value.login } } : access;
      }}
      skeleton={<ProjectSkeleton />}
    >
      {(owner) => <ProjectContent key={owner.login} owner={owner} no={no} />}
    </Gate>
  );
}

function ProjectContent({ owner, no }: { owner: GithubProjectOwner; no: string }) {
  const clock = useClock();
  // 공개로 확인된 뒤에만 필드와 항목을 부른다
  const about = useGithub(project(owner, no));
  const fields = useGithub(about.status === 'ok' ? projectFields(owner, no) : null);
  const items = useGithub(fields.status === 'ok' ? projectItems(owner, no, fields.data) : null);
  const p = about.status === 'ok' ? about.data : null;
  useMarkCrumbOrg(owner.type === 'org' ? owner.login : null);
  useMarkCrumbLeaf(p?.title ?? null);
  useDocumentTitle(p?.title ?? ORG_COPY.project);
  if (about.status === 'error' && about.error.kind === 'notFound') return <NotFound what="project" />;

  const href = `https://github.com/${owner.type === 'org' ? 'orgs' : 'users'}/${owner.login}/projects/${no}`;
  const failure = [about, fields, items].find((x) => x.status === 'error');
  return (
    <>
      <Head
        title={
          p ? (
            p.title
          ) : failure ? (
            ORG_COPY.project
          ) : (
            <>
              <Skeleton width={240} height={30} />
              <VisuallyHidden>{ORG_COPY.project}</VisuallyHidden>
            </>
          )
        }
        meta={p?.closed ? <Pill tone="mute">{ORG_COPY.closed}</Pill> : null}
        desc={p?.shortDescription ?? null}
        origin={
          <>
            <span>{originText(owner.login)}</span>
            {p?.updatedAt ? <span>{`${dateLabel(p.updatedAt, clock.now)} 수정`}</span> : null}
          </>
        }
        href={href}
      />
      <SectionHeader title={ORG_COPY.items} />
      {failure ? (
        <Failure error={failure.error} href={href} onRetry={failure.retry} />
      ) : items.status !== 'ok' || fields.status !== 'ok' ? (
        <Busy>
          <ItemsSkeleton />
        </Busy>
      ) : items.data.items.length === 0 ? (
        // 앞부분만 받았어도 그 말을 하지 않는다 — 모두 숨긴 것이 드러난다
        <EmptyState size="sm" title={ORG_COPY.noItems} />
      ) : (
        <div className={s.items}>
          {items.data.truncated ? <p className={s.cut}>{ORG_COPY.itemsCut}</p> : null}
          <DataTable caption={ORG_COPY.items} columns={COLUMNS.filter((c) => c.key !== 'status' || fields.data.status !== null)} rows={items.data.items} rowKey={(i) => i.key} />
        </div>
      )}
    </>
  );
}

function None({ children }: { children: string }) {
  return (
    <>
      <span className={s.none} aria-hidden="true">
        —
      </span>
      <VisuallyHidden>{children}</VisuallyHidden>
    </>
  );
}

const COLUMNS: Column<GithubProjectItem>[] = [
  {
    key: 'title',
    header: ORG_COPY.title,
    render: ({ kind, title, url }) => (
      <span className={s.item}>
        <span className={s.kind}>{ORG_COPY.kind[kind]}</span>
        {url ? (
          <a className={cx(s.name, s.link)} href={url} target="_blank" rel="noopener noreferrer">
            {title}
            <Icon name="ext" size={12} />
            <VisuallyHidden>, 새 탭에서 열려요</VisuallyHidden>
          </a>
        ) : (
          <span className={kind === 'DRAFT' ? s.draft : s.name}>{title}</span>
        )}
      </span>
    ),
  },
  { key: 'status', header: ORG_COPY.status, width: '22%', render: ({ status }) => (status ? <span className={s.status}>{status}</span> : <None>{ORG_COPY.noStatus}</None>) },
  {
    key: 'assignees',
    header: ORG_COPY.assignees,
    width: '24%',
    render: ({ assignees }) =>
      assignees.length ? (
        <span className={s.who}>
          {assignees.map((login, i) => (
            <span key={login}>
              @{login}
              {i < assignees.length - 1 ? ', ' : ''}
            </span>
          ))}
        </span>
      ) : (
        <None>{ORG_COPY.noAssignees}</None>
      ),
  },
];
