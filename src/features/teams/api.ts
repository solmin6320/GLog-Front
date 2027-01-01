/**
 * 팀 영역 GraphQL 문서 (설계서 9장 TM-01 ~ TM-08). 연산 이름은 `Team…`으로 시작한다.
 * 팀 기본 정보(이름 · 공개 · 내 역할)는 TeamScope가 이미 받았으므로 TM-05 · 06 · 08은 useTeamScope()로 읽는다.
 */
import { graphql } from '@/gql';
import { SessionQuery } from '@/session/api';

/**
 * 소속 · 받은 초대 수가 바뀌는 뮤테이션 뒤에 세션(hasTeam · pendingInvitationCount)을 다시 받는다.
 * 세션은 캐시만 지켜보는(cache-only) 쿼리라 이름('SessionQuery')으로는 다시 불리지 않는다 → 문서로 넘긴다.
 */
export const REFRESH_SESSION = { query: SessionQuery } as const;

/* ------------------------------------------------------------------ */
/* TM-01 내 팀 목록                                                     */
/* ------------------------------------------------------------------ */

export const TeamListQuery = graphql(`
  query TeamListQuery {
    me {
      id
      pendingInvitationCount
    }
    myTeams {
      id
      name
      imageUrl
      isPublic
      viewerRole
      memberCount
      currentWeekSummary {
        passCount
        notYetCount
      }
    }
  }
`);

/* ------------------------------------------------------------------ */
/* TM-02 팀 생성 · TM-03 팀 참가                                         */
/* ------------------------------------------------------------------ */

export const TeamCreateMutation = graphql(`
  mutation TeamCreate($input: CreateTeamInput!) {
    createTeam(input: $input) {
      inviteCode
      team {
        id
        name
        isPublic
        viewerRole
        memberCount
      }
    }
  }
`);

export const TeamJoinMutation = graphql(`
  mutation TeamJoinByInviteCode($code: String!) {
    joinTeamByInviteCode(code: $code) {
      id
      name
      isPublic
      viewerRole
      memberCount
    }
  }
`);

/* ------------------------------------------------------------------ */
/* TM-04 받은 초대                                                      */
/* ------------------------------------------------------------------ */

export const TeamInvitationsQuery = graphql(`
  query TeamInvitationsQuery {
    me {
      id
      pendingInvitationCount
    }
    myInvitations {
      id
      createdAt
      team {
        id
        name
      }
      invitedBy {
        id
        nickname
      }
    }
  }
`);

export const TeamRespondInvitationMutation = graphql(`
  mutation TeamRespondInvitation($invitationId: ID!, $accept: Boolean!) {
    respondInvitation(invitationId: $invitationId, accept: $accept) {
      invitationId
      team {
        id
        name
        isPublic
        viewerRole
        memberCount
      }
    }
  }
`);

/* ------------------------------------------------------------------ */
/* TM-05 팀 현황판                                                      */
/* ------------------------------------------------------------------ */

export const TeamBoardQuery = graphql(`
  query TeamBoardQuery($id: ID!) {
    team(id: $id) {
      id
      # 머리(이름 · 공개 · 소개 · 이미지)를 현황판 응답(teamBoard.teamName · teamIsPublic · teamDescription · imageUrl)으로도 맞춘다 — 같은 Team 캐시 칸 (흐름문구 25-2 ⑥ · 47-6)
      name
      isPublic
      description
      imageUrl
      currentWeekBoard {
        weekStart
        weekEnd
        grassUpdatedAt
        rows {
          member {
            id
            nickname
            profileImageUrl
          }
          isViewer
          days {
            date
            grassCount
            grassLevel
            hasGrass
            recordCount
            hasRecord
            verified
            isFuture
            isToday
          }
          verifiedDays
          recordCount
          teamWarningCount
          status
          grassStatus
        }
      }
      recentPosts(first: 5) {
        id
        type
        title
        createdAt
        author {
          id
          nickname
        }
      }
    }
  }
`);

export const TeamLeaveMutation = graphql(`
  mutation TeamLeave($teamId: ID!) {
    leaveTeam(teamId: $teamId)
  }
`);

/* ------------------------------------------------------------------ */
/* TM-06 팀 관리                                                        */
/* ------------------------------------------------------------------ */

export const TeamManageQuery = graphql(`
  query TeamManageQuery($id: ID!) {
    team(id: $id) {
      id
      inviteCode
      memberCount
      members {
        role
        joinedAt
        member {
          id
          nickname
          githubLogin
          profileImageUrl
        }
      }
      pendingInvitations {
        id
        createdAt
        invitee {
          id
          nickname
          githubLogin
        }
        invitedBy {
          id
          nickname
        }
      }
    }
  }
`);

export const TeamManagedContentsQuery = graphql(`
  query TeamManagedContentsQuery($id: ID!, $first: Int, $after: String) {
    team(id: $id) {
      id
      managedContents(first: $first, after: $after) {
        nodes {
          postId
          postType
          title
          createdAt
          author {
            id
            nickname
          }
        }
        pageInfo {
          hasNextPage
          endCursor
        }
        totalCount
      }
    }
  }
`);

export const TeamInviteMemberMutation = graphql(`
  mutation TeamInviteMember($teamId: ID!, $githubLogin: String!) {
    inviteMember(teamId: $teamId, githubLogin: $githubLogin) {
      id
      createdAt
      invitee {
        id
        nickname
        githubLogin
      }
      invitedBy {
        id
        nickname
      }
    }
  }
`);

export const TeamCancelInvitationMutation = graphql(`
  mutation TeamCancelInvitation($invitationId: ID!) {
    cancelInvitation(invitationId: $invitationId)
  }
`);

export const TeamKickMemberMutation = graphql(`
  mutation TeamKickMember($teamId: ID!, $memberId: ID!) {
    kickMember(teamId: $teamId, memberId: $memberId) {
      id
      memberCount
      members {
        role
        joinedAt
        member {
          id
          nickname
          githubLogin
          profileImageUrl
        }
      }
      nextLeader {
        id
        nickname
        githubLogin
        profileImageUrl
      }
    }
  }
`);

export const TeamTransferLeadershipMutation = graphql(`
  mutation TeamTransferLeadership($teamId: ID!, $memberId: ID!) {
    transferLeadership(teamId: $teamId, memberId: $memberId) {
      id
      viewerRole
      inviteCode
      memberCount
      nextLeader {
        id
        nickname
        githubLogin
        profileImageUrl
      }
    }
  }
`);

export const TeamSetVisibilityMutation = graphql(`
  mutation TeamSetVisibility($teamId: ID!, $isPublic: Boolean!) {
    setTeamVisibility(teamId: $teamId, isPublic: $isPublic) {
      id
      isPublic
      # 비공개로 바꾸면 새 주소가 된다 (흐름문구 47-6)
      imageUrl
    }
  }
`);

/** 팀 이미지 올리기 (흐름문구 47-1): 주소 받기 → 저장소에 PUT(shared/api/teamImageStorage.ts) → 확정 */
export const TeamCreateImageUploadMutation = graphql(`
  mutation TeamCreateImageUpload($teamId: ID!, $contentType: String!, $size: Int!) {
    createTeamImageUpload(teamId: $teamId, contentType: $contentType, size: $size) {
      uploadId
      uploadUrl
      requiredHeaders {
        name
        value
      }
    }
  }
`);

/** 답의 imageUrl이 같은 Team 캐시 칸을 바꿔 TM-05 머리 · 내 팀 · 프로필 카드도 새 이미지가 된다 (흐름문구 47-6) */
export const TeamSetImageMutation = graphql(`
  mutation TeamSetImage($teamId: ID!, $uploadId: ID!) {
    setTeamImage(teamId: $teamId, uploadId: $uploadId) {
      id
      imageUrl
    }
  }
`);

export const TeamRemoveImageMutation = graphql(`
  mutation TeamRemoveImage($teamId: ID!) {
    removeTeamImage(teamId: $teamId) {
      id
      imageUrl
    }
  }
`);

/* 레포 연결 (흐름문구 49-24). 비밀값이 들어 있어 캐시에 남기지 않는다 — repoLinks.ts만 부른다 */

export const TeamRepoLinkFields = graphql(`
  fragment TeamRepoLinkFields on TeamRepoLink {
    id
    repoFullName
    channel {
      id
      name
    }
    webhookUrl
    webhookSecret
  }
`);

export const TeamRepoLinksQuery = graphql(`
  query TeamRepoLinksQuery($teamId: ID!) {
    teamRepoLinks(teamId: $teamId) {
      ...TeamRepoLinkFields
    }
    team(id: $teamId) {
      id
      repoLinkLimit
    }
    teamChannels(teamId: $teamId) {
      id
      name
    }
  }
`);

export const TeamLinkRepoMutation = graphql(`
  mutation TeamLinkRepo($teamId: ID!, $repoFullName: String!, $channelId: ID!) {
    linkTeamRepo(teamId: $teamId, repoFullName: $repoFullName, channelId: $channelId) {
      ...TeamRepoLinkFields
    }
  }
`);

export const TeamChangeRepoChannelMutation = graphql(`
  mutation TeamChangeRepoChannel($linkId: ID!, $channelId: ID!) {
    changeTeamRepoChannel(linkId: $linkId, channelId: $channelId) {
      ...TeamRepoLinkFields
    }
  }
`);

export const TeamRegenerateRepoSecretMutation = graphql(`
  mutation TeamRegenerateRepoSecret($linkId: ID!) {
    regenerateTeamRepoSecret(linkId: $linkId) {
      ...TeamRepoLinkFields
    }
  }
`);

export const TeamUnlinkRepoMutation = graphql(`
  mutation TeamUnlinkRepo($linkId: ID!) {
    unlinkTeamRepo(linkId: $linkId)
  }
`);

/** 이름 · 설명만 보낸다. 공개 값은 싣지 않는다 (흐름문구 44-7) */
export const TeamUpdateInfoMutation = graphql(`
  mutation TeamUpdateInfo($teamId: ID!, $name: String!, $description: String!) {
    updateTeamInfo(teamId: $teamId, name: $name, description: $description) {
      id
      name
      description
    }
  }
`);

export const TeamDeleteMutation = graphql(`
  mutation TeamDelete($teamId: ID!) {
    deleteTeam(teamId: $teamId)
  }
`);

/* ------------------------------------------------------------------ */
/* TM-08 개인 면제 요청                                                 */
/* ------------------------------------------------------------------ */

export const TeamExemptionQuery = graphql(`
  query TeamExemptionQuery($id: ID!) {
    team(id: $id) {
      id
      members {
        role
        member {
          id
          nickname
        }
      }
      exemptionRequests {
        id
        weekStart
        weekEnd
        status
        rejectReason
        overlapsExemptionPeriod
        canCancel
        createdAt
        member {
          id
          nickname
        }
      }
    }
  }
`);

export const TeamRequestExemptionMutation = graphql(`
  mutation TeamRequestExemption($input: RequestPersonalExemptionInput!) {
    requestPersonalExemption(input: $input) {
      id
      weekStart
      weekEnd
      status
      rejectReason
      overlapsExemptionPeriod
      canCancel
      createdAt
      member {
        id
        nickname
      }
    }
  }
`);

export const TeamCancelExemptionMutation = graphql(`
  mutation TeamCancelExemption($id: ID!) {
    cancelPersonalExemption(id: $id)
  }
`);
