import { Link } from 'react-router';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { useViewer } from '@/session';
import { paths } from '@/shared/lib/paths';
import { Avatar, IconButton, Logo, VisuallyHidden } from '@/shared/ui';
import { DRAWER_ID } from './Drawer';
import { HeaderNav, HeaderWrite } from './HeaderNav';
import { HeaderSearch } from './HeaderSearch';
import s from './AppLayout.module.css';

type Props = { drawerOpen: boolean; onOpenDrawer: () => void };

/** 공통 헤더 (W-02): [☰] 로고 ——— [검색창] [글쓰기] [종] | [아바타 닉네임] → /profile/me. 로그아웃은 프로필 화면. */
export function Header({ drawerOpen, onOpenDrawer }: Props) {
  const viewer = useViewer();
  return (
    <header className={s.header} inert={drawerOpen}>
      <IconButton
        label="전체 메뉴 열기"
        icon="menu"
        onClick={onOpenDrawer}
        aria-haspopup="dialog"
        aria-expanded={drawerOpen}
        aria-controls={drawerOpen ? DRAWER_ID : undefined}
      />
      <Logo to={paths.home()} compact />
      <div className={s.grow} />
      <HeaderNav />
      <HeaderSearch />
      <HeaderWrite />
      <NotificationBell />
      <span className={s.sep} aria-hidden="true" />
      {/* 읽기 이름 "{닉네임} 내 프로필"은 보이는 닉네임 + 숨김 글자로 만든다. aria-label로 덮지 않는다(WCAG 2.5.3, 흐름문구 18절 M9-2 ④) */}
      <Link to={paths.profileMe()} className={s.me}>
        <Avatar name={viewer.nickname} imageUrl={viewer.profileImageUrl} size={32} />
        <span className={s.nick}>{viewer.nickname}</span>
        <VisuallyHidden>{' 내 프로필'}</VisuallyHidden>
      </Link>
    </header>
  );
}
