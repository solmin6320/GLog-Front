/**
 * 라우트 트리 전체 (요구사항 3-2). 화면은 `lazy`로 나눠 받는다 — 화면 파일은 기본 export 컴포넌트.
 * 정적 경로(`/teams/new` · `/posts/new` · `/profile/me` · `/profile/edit`)는 랭킹상 동적 경로보다 먼저 맞는다.
 * `/profile/edit`는 화면을 없앴다(QA 2026-12-05 1-3, 사용자 결정) — 예전 링크 · 즐겨찾기를 위해 `/profile/me`로 넘긴다.
 */
import type { ComponentType } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import ErrorPage from '@/features/errors/pages/ErrorPage';
import {
  PendingOnly,
  PublicOnly,
  RequireActiveMember,
  RequireAdmin,
  RequireTeamLeader,
  RequireTeamManager,
  TeamScope,
} from '@/guards';
import { AdminLayout } from '@/layouts/AdminLayout';
import { AppLayout } from '@/layouts/AppLayout';
import { BareLayout } from '@/layouts/BareLayout';
import { BootShell } from '@/layouts/BootShell';
import { RootLayout } from '@/layouts/RootLayout';
import { paths } from '@/shared/lib/paths';
import { UnknownRouteLayout } from './UnknownRouteLayout';

type PageModule = { default: ComponentType };

/** 화면 파일의 기본 export를 라우트 Component로 */
const page = (load: () => Promise<PageModule>) => async () => ({ Component: (await load()).default });

/** RequireActiveMember ─ AppLayout 아래 본문 라우트 */
const memberRoutes: RouteObject[] = [
  { index: true, lazy: page(() => import('@/features/home/pages/HomePage')) },
  { path: 'weekly', lazy: page(() => import('@/features/activity/pages/WeeklyPage')) },
  { path: 'warnings', lazy: page(() => import('@/features/activity/pages/WarningsPage')) },

  { path: 'teams', lazy: page(() => import('@/features/teams/pages/TeamListPage')) },
  { path: 'teams/new', lazy: page(() => import('@/features/teams/pages/TeamCreatePage')) },
  { path: 'teams/join', lazy: page(() => import('@/features/teams/pages/TeamJoinPage')) },
  { path: 'teams/invitations', lazy: page(() => import('@/features/teams/pages/InvitationsPage')) },
  {
    path: 'teams/:teamId',
    Component: TeamScope,
    children: [
      { index: true, lazy: page(() => import('@/features/teams/pages/TeamBoardPage')) },
      // CT-01. 채널 목록과 대화가 한 라우트다 — 창 폭이 767을 넘나들거나 채널을 바꿔도 화면이 떠 있어 쓰던 글 · 읽던 자리가 남는다 (흐름문구 49-3)
      { path: 'chat/:channelId?', lazy: page(() => import('@/features/chat/pages/TeamChatPage')) },
      // TM-06은 팀장 또는 관리자, TM-08은 팀장만 (Q-18, 흐름문구 25-2 ⑤)
      {
        Component: RequireTeamManager,
        children: [{ path: 'manage', lazy: page(() => import('@/features/teams/pages/TeamManagePage')) }],
      },
      {
        Component: RequireTeamLeader,
        children: [{ path: 'exemption', lazy: page(() => import('@/features/teams/pages/TeamExemptionPage')) }],
      },
    ],
  },

  { path: 'posts', lazy: page(() => import('@/features/posts/pages/PostListPage')) },
  { path: 'posts/new', lazy: page(() => import('@/features/posts/pages/PostEditorPage')) },
  { path: 'posts/:postId', lazy: page(() => import('@/features/posts/pages/PostDetailPage')) },
  { path: 'posts/:postId/edit', lazy: page(() => import('@/features/posts/pages/PostEditorPage')) },

  { path: 'notifications', lazy: page(() => import('@/features/notifications/pages/NotificationsPage')) },

  { path: 'notices', lazy: page(() => import('@/features/notices/pages/NoticeListPage')) },
  { path: 'notices/:noticeId', lazy: page(() => import('@/features/notices/pages/NoticeDetailPage')) },

  { path: 'profile/me', lazy: page(() => import('@/features/profile/pages/ProfilePage')) },
  { path: 'profile/edit', element: <Navigate to={paths.profileMe()} replace /> },
  { path: 'profile/:userId', lazy: page(() => import('@/features/profile/pages/ProfilePage')) },
  // PR-03. 첫 화면 · tree · blob이 한 라우트다 — 레포 안에서 옮겨도 화면이 떠 있어 같은 커밋을 쓴다 (흐름문구 41-8)
  { path: 'profile/:userId/repos/:repoName/*', lazy: page(() => import('@/features/repoView/pages/RepoViewPage')) },
  // PR-04 · PR-05. 회원 id 아래에 둔다 — 그 프로필에 나온 조직 · 프로젝트만 연다 (기능명세서 8장)
  { path: 'profile/:userId/orgs/:login', lazy: page(() => import('@/features/orgView/pages/OrgPage')) },
  { path: 'profile/:userId/orgs/:login/repos/:repoName/*', lazy: page(() => import('@/features/orgView/pages/OrgRepoPage')) },
  { path: 'profile/:userId/orgs/:login/projects/:no', lazy: page(() => import('@/features/orgView/pages/ProjectPage')) },
  { path: 'profile/:userId/projects/:no', lazy: page(() => import('@/features/orgView/pages/ProjectPage')) },

  {
    path: 'admin',
    Component: RequireAdmin,
    children: [
      {
        Component: AdminLayout,
        children: [
          { index: true, lazy: page(() => import('@/features/admin/pages/AdminDashboardPage')) },
          { path: 'warnings', lazy: page(() => import('@/features/admin/pages/AdminWarningsPage')) },
          { path: 'exemptions', lazy: page(() => import('@/features/admin/pages/AdminExemptionsPage')) },
          { path: 'notices', lazy: page(() => import('@/features/admin/pages/AdminNoticesPage')) },
          { path: 'posts', lazy: page(() => import('@/features/admin/pages/AdminPostsPage')) },
          { path: 'members', lazy: page(() => import('@/features/admin/pages/AdminMembersPage')) },
          // 잘못된 탭 → 관리자 레이아웃 안 404
          {
            path: '*',
            lazy: async () => ({ Component: (await import('@/features/errors/pages/NotFoundPage')).NotFoundContent }),
          },
        ],
      },
    ],
  },
];

export const routes: RouteObject[] = [
  {
    id: 'root',
    Component: RootLayout,
    // 첫 화면 코드를 받는 동안은 로고 바 — index.html 정적 뼈대 · 세션 LOADING과 같은 모양 (QA 2-3)
    HydrateFallback: BootShell,
    // 전역 CM-02 — 레이아웃까지 깨졌을 때. 로고 바만 남긴다
    errorElement: (
      <BareLayout>
        <ErrorPage />
      </BareLayout>
    ),
    children: [
      {
        Component: PublicOnly,
        children: [
          { Component: BareLayout, children: [{ path: 'login', lazy: page(() => import('@/features/auth/pages/LoginPage')) }] },
        ],
      },
      {
        Component: BareLayout,
        children: [{ path: 'auth/callback', lazy: page(() => import('@/features/auth/pages/AuthCallbackPage')) }],
      },
      {
        Component: PendingOnly,
        children: [
          { Component: BareLayout, children: [{ path: 'pending', lazy: page(() => import('@/features/auth/pages/PendingPage')) }] },
        ],
      },
      {
        Component: RequireActiveMember,
        children: [
          {
            Component: AppLayout,
            // 본문 오류 경계(E-51 · E-52): 경로 없는 라우트의 errorElement라서 헤더 · 드로어는 남고 본문만 바뀐다
            children: [{ errorElement: <ErrorPage inLayout />, children: memberRoutes }],
          },
        ],
      },
      {
        // 미지 경로: 로그인이면 헤더 유지 404 · 비로그인이면 Bare 404 · 이용 정지면 /pending
        Component: UnknownRouteLayout,
        children: [
          {
            errorElement: <ErrorPage inLayout />,
            children: [{ path: '*', lazy: page(() => import('@/features/errors/pages/NotFoundPage')) }],
          },
        ],
      },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}

export type AppRouter = ReturnType<typeof createAppRouter>;
