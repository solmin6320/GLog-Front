import { Link } from 'react-router';
import { paths } from '@/shared/lib/paths';
import { Icon } from '../Icon';
import { VisuallyHidden } from '../VisuallyHidden';
import styles from './TeamTag.module.css';

/**
 * 팀 이름 칩 — 누르면 팀 현황판. 글 목록 · 글 상세가 이것 하나를 쓴다 (시각규격 31절 3항, 흐름문구 45-5). 프로필의 소속 팀은 카드다(32절 2항).
 * 서버가 공개 팀만 주므로 team이 없으면(비공개 · 지워진 팀) 아무것도 그리지 않는다.
 * srPrefix는 읽기 이름 앞에만 붙는 숨은 글자다. 글에서는 '소속 팀'을 준다.
 */
export function TeamTag({ team, srPrefix }: { team: { id: string; name: string } | null | undefined; srPrefix?: string }) {
  if (!team) return null;
  return (
    <Link to={paths.team(team.id)} className={styles.teamTag}>
      <Icon name="users" size={13} />
      {srPrefix ? <VisuallyHidden>{`${srPrefix} `}</VisuallyHidden> : null}
      <span className={styles.name}>{team.name}</span>
    </Link>
  );
}
