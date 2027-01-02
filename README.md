<div align="center">

<img src="public/og-image.png" width="720" alt="잔디로그 — GitHub 잔디와 기록글로 팀의 꾸준함을 함께 확인해요" />

# 🌱 잔디로그 (GLog) — Web

GitHub 잔디와 기록글로 매주 개발 습관을 인증하는 팀 스터디 서비스, **잔디로그**의 웹 프론트엔드입니다.

[🌐 서비스 바로가기](https://glog-front.vercel.app) · [⚙️ 백엔드 저장소](https://github.com/solmin6320/GLog-Backend) · [📘 개발 가이드](docs/development.md)

<img src="https://img.shields.io/badge/React%2019-61DAFB?style=flat-square&logo=react&logoColor=black" />
<img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" />
<img src="https://img.shields.io/badge/Apollo%20Client%204-311C87?style=flat-square&logo=apollographql&logoColor=white" />
<img src="https://img.shields.io/badge/GraphQL-E10098?style=flat-square&logo=graphql&logoColor=white" />
<img src="https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white" />
<img src="https://img.shields.io/badge/Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white" />
<img src="https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white" />

</div>

<br>

## 소개

**"꾸준히 코딩하고, 배운 것을 기록하는" 습관을 팀 단위로 지켜 나가는 서비스**입니다.

GitHub(잔디로 매일의 개발을 확인)와 Slack(팀이 함께 보는 공간에 경험을 남김)을 참고했습니다. 여러 사이트를 돌아다니지 않고 **한 곳에서 꾸준함과 기록을 함께 관리**하는 것이 목표입니다.

- **GitHub 계정으로 로그인**하고 팀에 참가합니다.
- 매일의 **GitHub 잔디**와 **기록글(트러블슈팅 · 개발일지)** 이 그날의 인증이 됩니다.
- 매주 월요일, 서버가 지난주 활동을 **자동으로 판정**합니다. 인증일 3일 이상, 기록글 1개 이상이면 통과입니다.
- 미달하면 **경고**가 쌓이고, 2주 연속 통과하면 경고가 줄어듭니다. 경고가 3개가 되면 **벌칙 대상**이 됩니다.

## 화면

> 실제 서비스 캡처가 아니라 **디자인 목업(v2)** 입니다. 구현하면서 바뀐 부분이 있어 세부 문구와 버튼은 실제 화면과 다를 수 있어요.

<table>
  <tr>
    <td align="center"><img src="docs/design/mockup-v2/W-02_홈.png" alt="홈" /><br><sub>홈</sub></td>
    <td align="center"><img src="docs/design/mockup-v2/W-06_내_주간_활동.png" alt="내 주간 활동" /><br><sub>내 주간 활동</sub></td>
    <td align="center"><img src="docs/design/mockup-v2/W-09_팀_현황판.png" alt="팀 현황판" /><br><sub>팀 현황판</sub></td>
  </tr>
</table>

## 주요 기능

| 영역 | 기능 |
|---|---|
| 인증 | GitHub OAuth 로그인, 이용 정지 회원 안내 |
| 홈 · 주간 활동 | 이번 주 인증일 · 기록글 진행 상황과 통과까지 남은 조건, 날짜별 잔디 · 기록글, 잔디 자동 최신화 · 새로고침, 일주일 · 올해 활동 내역 그래프, 지난 판정, 경고 · 벌칙 이력 |
| 팀 | 팀 만들기 · 초대코드로 참가 · 초대 수락, 팀 현황판(팀원별 인증일 · 기록글 · 경고), 팀장 · 관리자의 팀 관리, 팀장의 개인 면제 요청 |
| 팀 채팅 | 팀마다 채널을 두고 실시간으로 대화, 메시지 수정 · 삭제, 답글, `@`로 팀원 부르기, 사진 · 파일 주고받기, 연결한 레포의 GitHub 이슈 소식, 안 읽은 메시지 수, 끊겼다 이어지면 빠진 메시지 채우기 |
| 알림 | 헤더의 종에 안 읽은 수, 알림 화면에서 메시지 · 부름 · 답글 · 이슈 소식 · 팀장이 됨을 모아 보고 누르면 그 자리로 이동 |
| 기록글 게시판 | 트러블슈팅(문제 · 원인 · 해결) / 개발일지(한 일 · 배운 점) 작성 · 수정, 태그 · 팀 연결, 검색, 댓글 |
| 공지 · 프로필 | 공지사항, 1년 잔디 히트맵 · 활동 내역 그래프 · 팀별 경고 · 판정 이력을 보여 주는 프로필, 닉네임 · 아이디로 회원 검색 |
| 관리자 | 대시보드(GitHub 호출 기록), 판정 정정, 경고 복구 · 벌칙 이행, 면제 관리, 공지 · 게시물 · 회원 관리 |

## 기술 스택

| 분류 | 사용 기술 |
|---|---|
| Core | React 19, TypeScript 5.9, React Router 7 (라우트 단위 lazy 로딩) |
| Data | Apollo Client 4, GraphQL, GraphQL Code Generator (타입 생성) |
| Realtime | STOMP over WebSocket (`@stomp/stompjs`, 팀 채팅 · 알림) |
| Style | CSS Modules, 디자인 토큰 CSS, Pretendard |
| Test | Vitest, Testing Library, MSW (msw/node 가짜 백엔드), jsdom |
| Quality | ESLint (계층 의존 규칙), `tsc` 타입 검사 |
| CI/CD | GitHub Actions → Vercel 자동 배포 |

## 아키텍처와 기술적 고민

### 1. 화면 계약과 브리지 계층 — 백엔드가 바뀌어도 화면은 그대로

```mermaid
flowchart LR
    UI["화면 (pages)<br/>codegen 타입"] -- "화면 계약 GraphQL<br/>docs/api/schema.graphql" --> BR["브리지 (BRIDGED)<br/>src/mocks/bridge"]
    BR -- "백엔드 GraphQL" --> BE["GLog-Backend<br/>Spring for GraphQL"]
    BE -- "백엔드 응답" --> BR
    BR -- "화면 계약 모양으로 변환" --> UI
```

- 화면은 프론트가 정의한 계약(`docs/api/schema.graphql`)으로만 데이터를 묻고, **브리지**가 이를 실제 백엔드 GraphQL 호출로 바꾼 뒤 화면 계약 모양으로 되돌립니다.
- 그래서 백엔드 스키마가 바뀌어도 **화면 코드는 그대로 두고 브리지(와 테스트용 백엔드 스키마 사본)만 맞추면** 됩니다.
- 아직 백엔드에 연결되지 않은 연산은 조용히 실패하지 않고, `NOT_AVAILABLE` 안내로 명확하게 막습니다.

### 2. 계층 규칙을 사람이 아니라 도구가 지키게

- **ESLint로 의존 방향을 강제**합니다. 화면 코드는 브리지 · `fetch` · Apollo 링크를 직접 쓸 수 없고, `domain/`은 React에 의존하지 않는 순수 TS로 유지합니다(나중에 앱에서도 재사용).
- **GraphQL Codegen**으로 연산 타입을 생성하고, CI의 `codegen:check`가 계약과 코드가 어긋나면 막습니다.

### 3. 날짜 경계 버그를 막는 테스트

- 주간 판정은 KST 월 00:00 ~ 일 23:59 기준이라 시간대 버그가 치명적입니다. 그래서 테스트를 **UTC · Asia/Seoul · America/Los_Angeles 세 시간대에서 모두** 돌립니다(`npm run test:tz`).
- 화면 테스트는 실제 라우트 트리와 브리지를 그대로 타고, 네트워크만 **msw/node 가짜 백엔드**가 받습니다. 가짜 응답은 백엔드 스키마(`src/test/backend-schema.graphqls`)로 검증해서, 브리지가 배포 백엔드에 없는 필드를 쓰면 테스트가 먼저 실패합니다.
- 테스트 파일은 **91개, 테스트 케이스는 1,500개 이상**입니다. 그중 핵심 시나리오 테스트 160여 개는 이름에 수용 기준 번호(`ACC-*`)를 적어 명세와 연결했습니다.

### 4. 운영 환경에서의 선택

- **브라우저가 백엔드 GraphQL을 직접 호출(CORS)** 합니다. Vercel 리라이트로 프록시하면 백엔드 앞단의 IP별 빈도 제한을 모든 사용자가 Vercel IP 하나로 나눠 쓰게 되기 때문입니다.
- `vercel.json`에서 **CSP**, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` 같은 보안 헤더를 설정했습니다.
- 라우트 가드(활성 회원 · 관리자 · 팀장 · 팀 관리자, 비로그인 전용 · 정지 회원 전용)로 권한별 화면 접근을 나눴습니다.

### 5. 공통 UI 컴포넌트

버튼 · 모달 · 잔디 히트맵(`GrassHeatmap`) · 데이터 테이블 · 스켈레톤 등 **공통 UI 컴포넌트 47개**를 `src/shared/ui`에 두고, 디자인 토큰 CSS로 화면 전체의 시각 규칙을 맞췄습니다.

## 폴더 구조

```
src/
  app/        진입점 · 프로바이더 · 라우터
  layouts/    공통 레이아웃 (헤더 · 드로어 · 관리자 레이아웃)
  guards/     활성 회원 · 관리자 · 팀장 등 라우트 가드
  features/   화면 영역별 코드 (auth · home · activity · activityLog · grass · teams · posts · writing · notices · profile · admin · errors)
  session/    세션(me · clock) 컨텍스트
  domain/     웹 · 앱이 같이 쓸 수 있는 순수 TS (배지 · 문구 · 배너 규칙)
  shared/     공통 UI · Apollo · 오류 정규화 · 유틸 · 디자인 토큰
  gql/        GraphQL Codegen 생성 결과
  mocks/      bridge/ — 화면 계약 → 백엔드 GraphQL 변환
  test/       테스트 하네스 · 가짜 백엔드 · 픽스처
```

## 시작하기

Node 24 · npm 11이 필요합니다(`.nvmrc`). 로컬 개발은 [GLog-Backend](https://github.com/solmin6320/GLog-Backend)를 함께 띄워서 붙습니다.

```bash
cp .env.example .env.local    # VITE_DEV_LOGIN=1 이면 GitHub 없이 시드 회원으로 로그인
npm ci
npm run dev -- --port 5180
```

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 개발 서버 |
| `npm run build` | 타입 검사 + 프로덕션 빌드 |
| `npm test` | 테스트 |
| `npm run test:tz` | 세 시간대에서 테스트 |
| `npm run codegen` | GraphQL 타입 생성 |
| `npm run check` | 타입 검사 + 린트 + 테스트 + codegen 검사 |

CI는 PR마다 타입 검사 → 린트 → 세 시간대 테스트 → GraphQL 계약 검사 → 빌드를 돌리고, `main`에 머지되면 Vercel 운영 환경에 자동 배포합니다.

백엔드 연결 방식, 환경 변수, 테스트 작성법, 명세 문서 관리 규칙은 **[개발 가이드](docs/development.md)** 에 있습니다.

## 관련 문서

| 문서 | 내용 |
|---|---|
| [개발 가이드](docs/development.md) | 로컬 환경 · 환경 변수 · 테스트 작성 · 문서 관리 |
| [설계서](docs/02-design.md) | 기술 스택 · 폴더 · 데이터 계층 · 테스트 · 배포 |
| [구현 계약서](docs/03-implementation-contracts.md) | 모듈별 export 이름과 시그니처 |
| [API 계약](docs/api/schema.graphql) | 화면 계약 GraphQL SDL |
