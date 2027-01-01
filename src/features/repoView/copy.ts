/** PR-03 문구 — 흐름문구 41절 그대로. 연결 끊김 · 다시 시도 줄은 공용 글자(FullState network · server)와 같다 */
export const REPO_COPY = {
  fork: '포크',
  noLicense: '맨 위 폴더에 라이선스 파일이 없어요.',
  license: '라이선스 보기',
  github: 'GitHub에서 보기',
  copyright: '저작권 공지 보기',
  freshness: '새 푸시는 보통 다음 날 아침에 반영돼요.',
  files: '파일',
  symlink: '심볼릭 링크',
  submodule: '서브모듈',
  entriesCut: '파일이 많아 500개까지만 보여요. 나머지는 GitHub에서 볼 수 있어요.',
  readme: 'README',
  readmeCut: 'README가 길어 앞부분만 보여요.',
  readmeAll: 'README 전체 보기',
  readmeTooBig: 'README가 커서 여기에서 볼 수 없어요.',
  readmeNone: 'README가 없어요.',
  emptyRepo: '아직 파일이 없는 레포예요.',
  pathNav: '레포 안 위치',
  notLoaded: { repo: '레포를 아직 불러오지 못했어요.', org: '조직을 아직 불러오지 못했어요.', project: '프로젝트를 아직 불러오지 못했어요.' },
  notFound: {
    repo: '없는 레포이거나 지금은 볼 수 없는 레포예요.',
    org: '없는 조직이거나 지금은 볼 수 없는 조직이에요.',
    project: '없는 프로젝트이거나 지금은 볼 수 없는 프로젝트예요.',
  },
  identityOwn: 'GitHub 아이디가 바뀌었어요.',
  identityOwnBody: '다시 로그인하면 새로 불러와요.',
  identityOther: 'GitHub 정보를 불러오지 못했어요.',
  relogin: '다시 로그인',
  retry: '다시 시도',
  imageTooBig: '10MB가 넘는 이미지는 여기에서 볼 수 없어요.',
  imageFailed: '이미지를 불러오지 못했어요.',
  binary: '여기에서 볼 수 없는 종류의 파일이에요.',
  tooBig: '1MB가 넘는 파일은 여기에서 볼 수 없어요.',
  emptyFile: '빈 파일이에요.',
  gone: '찾는 파일이나 폴더가 없어요.',
  goneBody: '지워졌거나 비공개로 바뀌었을 수 있어요.',
  toRoot: '레포 첫 화면으로',
  goneTitle: '페이지를 찾을 수 없음',
  limit: '지금은 GitHub에서 더 불러올 수 없어요.',
  later: '조금 뒤에 다시 시도해 주세요.',
  offline: '인터넷 연결을 확인해 주세요.',
  offlineBody: '연결된 뒤 다시 시도해 주세요.',
  failed: 'GitHub에서 불러오지 못했어요.',
  /** GitHub가 로그인 없이 보는 것을 막은 때(401) */
  blocked: '지금은 GitHub에서만 볼 수 있어요.',
  blockedImage: '이미지 보기',
  info: '레포 정보',
  site: '웹사이트',
  topics: '토픽',
  languages: '언어',
  otherLanguages: '그 밖',
  contributors: '기여자',
  releases: '릴리스',
  deployments: '배포',
  deployed: '성공',
  deployFailed: '실패',
  deploying: '진행 중',
  moreInfo: '정보 더 보기',
  infoFailed: '레포 정보를 불러오지 못했어요.',
  infoFailedShort: '불러오지 못했어요',
  infoPartFailed: '일부 정보를 불러오지 못했어요.',
  infoRest: '나머지 정보',
} as const;

export const originText = (nameWithOwner: string) => `출처: GitHub ${nameWithOwner}`;
export const branchText = (branch: string | null, asOf: string) => (branch ? `${branch} 브랜치 · ${asOf}` : asOf);
/** 한도에 걸린 것의 이름 (41-20) + 시각. 이름이 모두 받침 없이 끝나 '는'이다 */
export const infoResumeText = (what: string, at: string) => `${what}는 ${at}부터 볼 수 있어요.`;
export const moreCount = (n: number, unit: '개' | '명', orMore = false) => `외 ${n.toLocaleString('ko-KR')}${unit}${orMore ? ' 이상' : ''}`;
export const pushedText = (date: string) => `${date} 푸시`;
export const resumeText = (at: string) => `${at}부터 다시 볼 수 있어요.`;
export const contentLabel = (fileName: string) => `${fileName} 내용`;
export const blockedImageText = (alt: string) => (alt ? `이미지: ${alt}` : REPO_COPY.blockedImage);
