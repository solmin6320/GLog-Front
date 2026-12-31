import { createContext, type FocusEvent, type KeyboardEvent, type ReactNode, useContext, useEffect, useId, useLayoutEffect, useRef } from 'react';
import { CountBadge } from '../CountBadge';
import { cx } from '../cx';
import { Icon } from '../Icon';
import styles from './Menu.module.css';

/** 여는 버튼과 메뉴 사이 · 칸 끝에 남기는 사이 (시각규격 37절 11항) */
const GAP = 8;
/** 칸 크기가 바뀐 뒤 이 시간 안의 스크롤은 회원이 한 것이 아니다 — 키보드가 닫히며 목록이 맨 아래를 지키는 스크롤 */
const RESIZE_SCROLL_MS = 200;

/** 고르면 메뉴를 닫고 초점을 여는 버튼으로 돌려놓는다 */
const MenuContext = createContext<() => void>(() => undefined);

/** 메뉴를 놓는 칸 = 가장 가까운 position 있는 조상. jsdom에는 offsetParent가 없다 */
const boxOf = (menu: HTMLElement) => menu.offsetParent ?? menu.parentElement!;
/** 여는 버튼이 눌려 내려가 있는 만큼(press.module.css) — 메뉴는 누르는 사이에 놓이므로 빼지 않으면 1px 낮게 놓인다 */
const sunkBy = (button: HTMLElement) => Number(/, ([-\d.e]+)\)$/.exec(getComputedStyle(button).transform)?.[1] ?? 0);

/**
 * 버튼 하나가 여는 작은 메뉴 (시각규격 37절 11항) — 채널 ⋯ · 메시지 ⋯ · 팀 바꾸기가 같은 모양이다. anchor(여는 버튼)가 있는 동안 열린다.
 *
 *   const [anchor, setAnchor] = useState<HTMLElement | null>(null);
 *   <IconButton label="…" icon="more" aria-haspopup="menu" aria-expanded={anchor !== null} onClick={(e) => setAnchor(anchor ? null : e.currentTarget)} />
 *   <Menu anchor={anchor} onClose={() => setAnchor(null)} label="…" top={56}>
 *     <MenuItem onSelect={rename}>이름 바꾸기</MenuItem>
 *     <MenuItem onSelect={remove} danger>채널 삭제</MenuItem>
 *   </Menu>
 *
 * 놓는 자리는 메뉴를 그린 칸(position이 있는 가장 가까운 조상)에서 잰다. 스크롤되는 목록 안이 아니라 그 바깥 칸에 그린다.
 * - top을 주면 칸 위끝에서 그만큼 아래. 주지 않으면 anchor의 8 아래이고, 칸 아래끝까지 모자라면 8 위로 뒤집는다. 이때는 anchor가 든 목록을 스크롤하면 닫힌다
 * - width: 'narrow' = 오른쪽 12 · 폭 160, 'fill' = 칸의 좌우 8 안쪽 · 최대 높이 320(칸이 낮으면 칸 − 64)
 * 열리면 지금 항목(없으면 첫 항목)에 초점. ↑↓ · Home · End로 옮기고, Esc · Tab · 바깥 누름 · 고르기로 닫힌다. 닫히면 초점이 anchor로 돌아간다.
 */
export function Menu({
  anchor,
  onClose,
  label,
  top,
  width = 'narrow',
  children,
}: {
  anchor: HTMLElement | null;
  onClose: () => void;
  label: string;
  top?: number;
  width?: 'narrow' | 'fill';
  children: ReactNode;
}) {
  if (!anchor) return null;
  return (
    <OpenMenu anchor={anchor} onClose={onClose} label={label} top={top} width={width}>
      {children}
    </OpenMenu>
  );
}

function OpenMenu({
  anchor,
  onClose,
  label,
  top,
  width,
  children,
}: {
  anchor: HTMLElement;
  onClose: () => void;
  label: string;
  top: number | undefined;
  width: 'narrow' | 'fill';
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  // 자리. 첫 초점보다 먼저 정한다
  useLayoutEffect(() => {
    const menu = ref.current!;
    const place = () => {
      if (top !== undefined) {
        menu.style.top = `${top}px`;
        return;
      }
      const box = boxOf(menu).getBoundingClientRect();
      const at = anchor.getBoundingClientRect();
      const sunk = sunkBy(anchor);
      const height = menu.offsetHeight;
      const y = (box.bottom - at.bottom + sunk < height + GAP ? at.top - GAP - height : at.bottom + GAP) - sunk;
      // 칸이 메뉴보다 낮으면 뒤집어도 화면 위로 나갈 수 있다
      menu.style.top = `${Math.max(GAP, y) - box.top}px`;
    };
    place();
    if (top !== undefined) return;
    let resizedAt = -Infinity;
    let first = true;
    const ro = new ResizeObserver(() => {
      // 지켜보기 시작할 때 한 번 오는 것은 바뀐 것이 아니다
      if (!first) resizedAt = performance.now();
      first = false;
      place();
    });
    ro.observe(boxOf(menu));
    const onScroll = (e: Event) => {
      if (!(e.target instanceof Node) || !e.target.contains(anchor)) return;
      if (performance.now() - resizedAt < RESIZE_SCROLL_MS) place();
      else close.current();
    };
    document.addEventListener('scroll', onScroll, true);
    return () => {
      ro.disconnect();
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [anchor, top]);

  // 첫 초점 + 닫힐 때 돌려주기. DOM에서 빠지기 직전에 초점이 메뉴 안에 있을 때만 — 이미 다른 곳으로 간 초점은 끌어오지 않는다
  useLayoutEffect(() => {
    const menu = ref.current!;
    const items = itemsOf(menu);
    (items.find((el) => el.hasAttribute('aria-current')) ?? items[0])?.focus({ preventScroll: true });
    return () => {
      if (menu.contains(document.activeElement)) anchor.focus({ preventScroll: true });
    };
  }, [anchor]);

  // 바깥 누름. 여는 버튼은 뺀다 — 그 버튼의 onClick이 닫는다
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.contains(t)) close.current();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [anchor]);

  const dismiss = () => {
    anchor.focus({ preventScroll: true });
    onClose();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = itemsOf(ref.current!);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const go = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: -1 }[e.key];
    if (go !== undefined) {
      e.preventDefault();
      e.stopPropagation();
      items.at(go % items.length)?.focus();
    } else if (e.key === 'Escape') {
      // 바깥의 Esc(메시지 목록 · 수정 칸 · 창)까지 가지 않게
      e.preventDefault();
      e.stopPropagation();
      dismiss();
    } else if (e.key === 'Tab') {
      // 막지 않는다 — 여는 버튼의 다음 자리로 간다
      dismiss();
    }
  };
  // 초점이 다른 곳으로 옮겨졌다
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    const to = e.relatedTarget;
    if (to && !e.currentTarget.contains(to) && !anchor.contains(to)) onClose();
  };

  return (
    <MenuContext.Provider value={dismiss}>
      <div ref={ref} role="menu" aria-label={label} className={cx(styles.menu, styles[width])} onKeyDown={onKeyDown} onBlur={onBlur}>
        {children}
      </div>
    </MenuContext.Provider>
  );
}

const itemsOf = (menu: HTMLElement) => Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));

/**
 * 메뉴의 한 줄: lead(아바타) · 글자(한 줄 말줄임) · 숫자 · 지금 고른 것의 체크.
 * 고르면 메뉴를 닫고 초점을 여는 버튼에 둔 뒤 onSelect를 부른다 — onSelect가 연 창은 닫힐 때 그 버튼으로 돌아간다.
 * description은 읽기만 하는 설명이다. 숫자는 읽지 않으므로 count를 주면 함께 준다('안 읽은 메시지 137개').
 */
export function MenuItem({
  onSelect,
  danger = false,
  current = false,
  lead,
  count,
  description,
  children,
}: {
  onSelect: () => void;
  danger?: boolean;
  current?: boolean;
  lead?: ReactNode;
  count?: number | null;
  description?: string;
  children: ReactNode;
}) {
  const dismiss = useContext(MenuContext);
  const descId = useId();
  return (
    <>
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        className={cx(styles.item, danger && styles.danger, current && styles.current)}
        aria-current={current || undefined}
        aria-describedby={description ? descId : undefined}
        onClick={() => {
          dismiss();
          onSelect();
        }}
      >
        {lead}
        <span className={styles.label}>{children}</span>
        <CountBadge count={count} />
        {current ? <Icon name="check" size={16} /> : null}
      </button>
      {description ? (
        <span id={descId} hidden>
          {description}
        </span>
      ) : null}
    </>
  );
}
