import { graphql } from '@/gql';

/**
 * PR-03 레포 보기 첫 화면 (흐름문구 41-5). 서버 캐시만 읽는다. 볼 수 있는 레포인지와 commitSha를 여기서 안다 —
 * 폴더 · 파일 주소로 바로 들어와도 이것을 먼저 부르고, 답이 오기 전에는 GitHub를 부르지 않는다(41-2).
 */
export const RepoViewQuery = graphql(`
  query RepoViewQuery($memberId: ID!, $name: String!) {
    repositoryView(memberId: $memberId, name: $name) {
      status
      name
      nameWithOwner
      url
      fetchedAt
      defaultBranch
      commitSha
      entries {
        name
        type
        size
      }
      entriesTruncated
      readme {
        path
        text
        truncated
      }
      licenseFileName
    }
  }
`);

/** 닉네임 · 설명 · 포크. 따로 부른다 — 실패해도 레포는 보인다 (41-16) */
export const RepoAboutQuery = graphql(`
  query RepoAboutQuery($memberId: ID!, $name: String!) {
    repositoryAbout(memberId: $memberId, name: $name) {
      nickname
      description
      isFork
    }
  }
`);

/** [저작권 공지 보기]가 갈 공지. null이면 버튼째 없다 (41-4) */
export const RepoCopyrightNoticeQuery = graphql(`
  query RepoCopyrightNoticeQuery {
    repositoryCopyrightNotice {
      id
    }
  }
`);
