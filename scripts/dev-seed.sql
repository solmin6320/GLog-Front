-- 로컬 브리지 모드용 시드(PostgreSQL). 회원 1명(관리자) + 팀 1개. 여러 번 돌려도 같은 결과.
-- 실행: docker exec -i jandilog-postgres psql -U jandilog -d jandilog -v ON_ERROR_STOP=1 < scripts/dev-seed.sql
BEGIN;

INSERT INTO member (id, github_id, github_login, nickname, status, role, first_team_joined_at, created_at, approved_at)
VALUES (1, 100001, 'handonggwan', '한동관', 'ACTIVE', 'ADMIN', '2026-09-01 10:00:00', '2026-09-01 09:00:00', '2026-09-01 09:30:00')
ON CONFLICT (id) DO UPDATE SET nickname = EXCLUDED.nickname;

INSERT INTO team (id, name, description, leader_id, invite_code, is_public, created_at)
VALUES (1, '사이드 프로젝트 A팀', '매주 잔디를 같이 심어요', 1, 'GLOGDEV1', TRUE, '2026-09-01 10:00:00')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;

INSERT INTO team_member (id, team_id, member_id, joined_at, joined_by)
VALUES (1, 1, 1, '2026-09-01 10:00:00', 'INVITE_CODE')
ON CONFLICT (id) DO UPDATE SET joined_at = EXCLUDED.joined_at;

-- id를 직접 넣었으므로 IDENTITY 시퀀스를 최댓값 뒤로 옮긴다(다음 가입 · 팀 생성의 id 충돌 방지)
SELECT setval(pg_get_serial_sequence('member', 'id'), (SELECT MAX(id) FROM member));
SELECT setval(pg_get_serial_sequence('team', 'id'), (SELECT MAX(id) FROM team));
SELECT setval(pg_get_serial_sequence('team_member', 'id'), (SELECT MAX(id) FROM team_member));

COMMIT;
