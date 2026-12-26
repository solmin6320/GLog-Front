import { useEffect, useEffectEvent, useId, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { parsePostsSearch, paths, SEARCH_MAX } from '@/shared/lib/paths';
import { isComposingEvent, useHotkey } from '@/shared/lib/useHotkey';
import { trimBlank, VALIDATION_MSG, validateSearch } from '@/shared/lib/validators';
import { Avatar, Icon, IconButton, Kbd, Tag, VisuallyHidden } from '@/shared/ui';
import { boardOptions, memberOption, suggestOption, TYPE_NAME, type SearchOption, type SuggestOption } from './headerSearchOptions';
import { useMemberSearch } from './useMemberSearch';
import { useTagSuggestions } from './useTagSuggestions';
import s from './HeaderSearch.module.css';

/** 닫힘 단추 글자 · 입력칸 · 돋보기의 이름 — 모든 폭에서 같은 말이다 (흐름문구 29-2 ⑧, 사용자 결정 2026-12-14) */
const NAME = '글 · 회원 검색';
const NOTE = '글은 제목 · 내용 · 태그로, 회원은 닉네임 · 아이디로 찾아요. 팀은 찾지 않아요.';

/** 회원 자리에 줄 대신 보이는 글자 (흐름문구 29-2 ④) */
const MEMBER_STATE = {
  loading: '회원을 찾는 중이에요.',
  none: '맞는 회원이 없어요.',
  error: '회원을 불러오지 못했어요.',
};

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

/**
 * 헤더 검색 (설계서 7-2 · A1 3-1 · ACC-HS-*). W-02 닫힘 · W-04 입력 중.
 * - 열기: 검색창 클릭 · `/` 키(입력칸 · 모달 · 한글 조합 중 제외 — useHotkey)
 * - 빈 칸: 자주 쓰는 태그를 종류마다 3개씩 칩으로 추천한다. 처음에는 고른 것이 없어 Enter는 무동작이다(흐름문구 39절)
 * - 제안: 게시판 · 태그 줄(BD-01로 가는 링크, 서버 호출 없음) + 회원 최대 5명(입력이 300ms 멈추면 묻는다, 흐름문구 29절)
 * - 기본 선택은 늘 게시판 줄이라 화살표 없이 Enter는 글 검색이다. 회원 결과가 오고 가도 선택은 움직이지 않는다
 * - ↑↓ 이동 · Enter 선택 · Esc · 바깥 클릭 · Tab으로 나가면 닫고 입력을 비운다
 * - 연 채로 메뉴 · 로고 · [글쓰기] · 하단 탭을 눌러도 한 번에 넘어간다. 닫기는 누름이 끝난 뒤에 한다(사용자 요청 2026-12-26)
 * - 768px 미만: 돋보기 버튼으로 접히고, 열면 헤더 한 줄을 덮는다(CSS)
 * - 1024px 이상: 열면 칸이 넓어지며 메뉴를 왼쪽으로 민다. 768~1023: 메뉴를 감추고 칸이 400까지 겹쳐 펴진다(CSS, 시각규격 18절)
 */
export function HeaderSearch() {
  const navigate = useNavigate();
  const location = useLocation();
  const uid = useId();
  const ids = {
    listbox: `${uid}-listbox`,
    msg: `${uid}-msg`,
    note: `${uid}-note`,
    groupBoard: `${uid}-group-board`,
    groupTag: `${uid}-group-tag`,
    groupMember: `${uid}-group-member`,
    groupSuggest: (type: string) => `${uid}-group-suggest-${type}`,
    option: (index: number) => `${uid}-option-${index}`,
  };

  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const mobileTriggerRef = useRef<HTMLSpanElement>(null);
  const restoreFocusRef = useRef(false);
  /** 검색 밖을 누르는 중 — 그동안의 초점 이동으로는 닫지 않는다(click에서 닫는다) */
  const pressingOutsideRef = useRef(false);

  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [activeKey, setActiveKey] = useState<string | null>(null);

  // BD-01 개발일지 탭을 보던 중이면 ⓑ가 기본 선택
  const viewingDevlog =
    location.pathname === paths.posts() && parsePostsSearch(new URLSearchParams(location.search)).type === 'devlog';
  const defaultKey = viewingDevlog ? 'devlog' : 'troubleshooting';

  // 2자 판단 · 보내는 검색어 모두 앞뒤 빈 칸 글자(제로폭 · 소프트 하이픈 포함)를 지운 값으로 본다 (5-2-8, E-61)
  const q = trimBlank(value);
  const error = validateSearch(value);
  const search = useMemberSearch(value);
  const posts = q && !error ? boardOptions(q) : [];
  const members = search.members.map(memberOption);
  // 빈 칸일 때만 추천한다 — 입력 뒤 목록과 함께 보이는 때는 없다
  const tagSuggestions = useTagSuggestions(open, viewingDevlog);
  const suggestions = q ? [] : tagSuggestions.map(({ type, tags: names }) => ({ type, chips: names.map((tag) => suggestOption(type, tag)) }));
  // 보이는 순서 = ↑↓ 순서. 회원은 맨 아래라 결과가 와도 위 줄이 밀리지 않는다
  const options: SearchOption[] = [...suggestions.flatMap((g) => g.chips), ...posts, ...members];
  // 추천(빈 칸)에는 기본 선택이 없다 — `/` 뒤 Enter가 엉뚱한 태그로 가지 않는다
  const active = options.find((o) => o.key === activeKey) ?? options.find((o) => o.key === defaultKey);
  const expanded = options.length > 0;
  const message = error ?? (value.length >= SEARCH_MAX ? VALIDATION_MSG.searchTooLong : null);
  const boards = posts.filter((o) => o.kind === 'board');
  const tags = posts.filter((o) => o.kind === 'tag');
  const memberState = search.status === 'idle' || search.status === 'found' ? null : MEMBER_STATE[search.status];
  // 숨김 알림: 찾는 중은 읽지 않는다(글자마다 떠들지 않게)
  const announcement =
    !search.settled || search.status === 'loading'
      ? null
      : search.status === 'found'
        ? `회원 ${members.length}명을 찾았어요.`
        : memberState;

  const openSearch = () => {
    setActiveKey(null);
    setOpen(true);
  };

  const closeSearch = (restoreFocus: boolean) => {
    restoreFocusRef.current = restoreFocus;
    setOpen(false);
    setValue('');
    setActiveKey(null);
  };

  const go = (o: SearchOption) => {
    closeSearch(false);
    // 게시판이 "결과가 없으면 결과 있는 탭으로" 옮길 수 있게 헤더 검색에서 왔다고 알린다(주소는 그대로). 프로필에는 쓸 곳이 없다
    void navigate(o.to, o.kind === 'member' ? undefined : { state: { fromHeaderSearch: true } });
  };

  const changeValue = (next: string) => {
    // 검색어가 바뀌면 고른 회원 · 추천은 버린다 — 새 결과에 같은 회원이 있어도 선택은 기본(게시판 줄)이어야 Enter가 글 검색이고,
    // 다 지워 추천이 돌아왔을 때는 고른 것이 없어야 한다
    if (trimBlank(next) !== q && (active?.kind === 'member' || active?.kind === 'suggest')) setActiveKey(null);
    setValue(next);
  };

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    } else if (restoreFocusRef.current) {
      // Esc · 닫기 버튼 → 보이는 쪽 트리거(넓은 화면 검색창 · 좁은 화면 돋보기)로 포커스를 돌린다
      restoreFocusRef.current = false;
      const candidates = [triggerRef.current, mobileTriggerRef.current?.querySelector('button') ?? null];
      const visible = candidates.find((el) => el && el.getClientRects().length > 0);
      (visible ?? triggerRef.current)?.focus();
    }
  }, [open]);

  // 검색어가 바뀌면 목록을 맨 위로 — 아래로 스크롤한 채 남으면 기본 선택(게시판 줄)이 가려진다 (화면 키보드가 열린 좁은 화면)
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [q]);

  // 바깥 클릭 → 닫기 (설계서 7-2). 누르는 순간에 닫으면 왼쪽으로 밀려 있던 메뉴가 손을 떼기 전에 제자리로 움직여
  // 클릭이 빗나가고 이동하지 않는다 — 누름이 끝났을 때(click) 닫는다. 끌기 · 스크롤로 바뀌면 pointercancel, 가운데 · 오른쪽 단추는 auxclick이다
  const onOutsidePress = useEffectEvent((e: Event) => {
    const root = rootRef.current;
    const outside = root != null && e.target instanceof Node && !root.contains(e.target);
    if (e.type === 'pointerdown') {
      pressingOutsideRef.current = outside;
      return;
    }
    pressingOutsideRef.current = false;
    if (outside) closeSearch(false);
  });
  useEffect(() => {
    if (!open) return;
    const listener = (e: Event) => onOutsidePress(e);
    const types = ['pointerdown', 'click', 'auxclick', 'pointercancel'];
    // 잡는 단계에서 듣는다 — 누른 것이 이벤트를 멈춰도 닫힌다
    types.forEach((type) => document.addEventListener(type, listener, true));
    return () => {
      types.forEach((type) => document.removeEventListener(type, listener, true));
      pressingOutsideRef.current = false;
    };
  }, [open]);

  // 화면 키보드를 뺀 높이 — 목록이 키보드 위에서 끝나게 CSS 최대 높이가 쓴다. 값이 없으면 100dvh (시각규격 22-4)
  useEffect(() => {
    const viewport = window.visualViewport;
    const root = rootRef.current;
    if (!open || !viewport || !root) return;
    const sync = () => root.style.setProperty('--hs-vvh', `${viewport.height}px`);
    sync();
    viewport.addEventListener('resize', sync);
    return () => {
      viewport.removeEventListener('resize', sync);
      root.style.removeProperty('--hs-vvh');
    };
  }, [open]);

  useHotkey('/', (e) => {
    e.preventDefault(); // 입력칸에 '/'가 들어가지 않게
    if (open) inputRef.current?.focus();
    else openSearch();
  });

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    pressingOutsideRef.current = false; // 창 밖에서 손을 떼 click이 오지 않았어도 Tab으로 나가면 닫힌다
    if (isComposingEvent(e.nativeEvent)) return; // 한글 조합을 끝내는 Enter · 화살표는 무시
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        const n = options.length;
        if (n === 0) return;
        e.preventDefault();
        const down = e.key === 'ArrowDown';
        // 고른 것이 없으면(추천을 막 연 때) ↓는 처음, ↑는 마지막
        const from = active ? options.indexOf(active) : down ? -1 : n;
        const next = options[(from + (down ? 1 : -1) + n) % n];
        if (next) {
          setActiveKey(next.key);
          // 목록이 화면 키보드에 눌려 스크롤될 때 고른 줄이 보이게 (시각규격 22-4)
          document.getElementById(ids.option(options.indexOf(next)))?.scrollIntoView({ block: 'nearest' });
        }
        return;
      }
      case 'Enter': {
        e.preventDefault();
        // 빈 칸에서 고른 추천이 없거나 1자(E-61)면 무동작 — 1자 안내는 이미 떠 있다
        if (active) go(active);
        return;
      }
      case 'Escape': {
        e.preventDefault();
        closeSearch(true);
        return;
      }
    }
  };

  // Tab 등으로 포커스가 검색 영역 밖으로 나가면 닫는다 (창 전환처럼 relatedTarget이 없으면 그대로 둔다)
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (pressingOutsideRef.current) return; // 누르는 중이다 — click에서 닫는다
    const next = e.relatedTarget;
    if (open && next instanceof Node && !e.currentTarget.contains(next)) closeSearch(false);
  };

  // 마우스를 움직였을 때만 고른다 — 멈춘 마우스 아래로 목록이 열리거나 회원 줄이 들어온 것만으로는 선택이 바뀌지 않는다.
  // 브라우저는 그때도 mouseenter를 보내지만 움직인 거리는 0이다 (흐름문구 29-2 ⑤ · 39-4)
  const onPointAt = (e: MouseEvent, o: SearchOption) => {
    const { movementX, movementY } = e.nativeEvent;
    if (movementX === 0 && movementY === 0) return;
    setActiveKey(o.key);
  };

  const optionProps = (o: SearchOption) => ({
    id: ids.option(options.indexOf(o)),
    role: 'option',
    'aria-selected': o === active,
    'aria-label': o.name,
    onMouseMove: (e: MouseEvent) => onPointAt(e, o),
    onClick: () => go(o),
  });

  // 모양은 Tag 그대로 두고 감싼 요소가 고른 표시 · 누름 영역을 맡는다 (시각규격 26절)
  const renderChip = (o: SuggestOption) => (
    <div key={o.key} {...optionProps(o)} className={cx(s.chip, o === active && s.chipOn)}>
      <Tag label={o.tag} />
    </div>
  );

  const renderRow = (o: Exclude<SearchOption, SuggestOption>) => {
    const on = o === active;
    return (
      <div key={o.key} {...optionProps(o)} className={cx(s.option, o.kind === 'member' && s.member, on && s.on)}>
        {o.kind === 'member' ? (
          <>
            <Avatar name={o.member.nickname} imageUrl={o.member.profileImageUrl} size={28} />
            <b className={s.q}>{o.member.nickname}</b> <span className={s.sub}>@{o.member.githubLogin}</span>
          </>
        ) : (
          <>
            <Icon name={o.kind === 'tag' ? 'hash' : 'search'} size={16} />
            <b className={s.q}>{o.label}</b> <span className={s.sub}>{o.sub}</span>
          </>
        )}
        {on ? (
          <span className={s.enter} aria-hidden="true">
            <Kbd>
              <Icon name="enter" size={12} strokeWidth={2.2} />
            </Kbd>
          </span>
        ) : null}
      </div>
    );
  };

  const renderGroup = (id: string, label: string, rows: Exclude<SearchOption, SuggestOption>[], first = false) =>
    rows.length > 0 ? (
      <div role="group" aria-labelledby={id} className={cx(s.group, !first && s.groupNext)}>
        <div id={id} role="presentation" className={s.groupLabel}>
          {label}
        </div>
        {rows.map(renderRow)}
      </div>
    ) : null;

  return (
    // data-open: 768~1023에서 헤더 메뉴가 검색 열림을 알고 감춘다(HeaderNav.module.css — 모듈 클래스 .open은 다른 모듈에서 못 부른다)
    <div
      ref={rootRef}
      role="search"
      className={cx(s.root, open && s.open)}
      data-open={open || undefined}
      onBlur={onBlur}
    >
      {/* 입력 중에는 본문을 옅게 가린다 (A1 3-1 · 목업 W-04). 누르면 닫힌다 */}
      {open ? <div className={s.scrim} aria-hidden="true" onMouseDown={() => closeSearch(false)} /> : null}
      {open ? (
        <>
          {/* 칸 전체(767 이하 44)가 입력칸의 누름 영역 — 테두리 · 돋보기 · 빈 곳을 눌러도 입력칸 포커스를 잃지 않는다(팝업과 같은 방법).
              입력칸 자체(글자 위치 지정)와 닫기 버튼은 그대로 둔다 */}
          <div
            className={s.field}
            onMouseDown={(e) => {
              if (e.target === inputRef.current || (e.target as Element).closest('button')) return;
              e.preventDefault();
              inputRef.current?.focus();
            }}
          >
            <Icon name="search" size={16} className={s.fieldIcon} />
            <input
              ref={inputRef}
              className={s.input}
              type="text"
              role="combobox"
              aria-label={NAME}
              aria-expanded={expanded}
              aria-controls={expanded ? ids.listbox : undefined}
              aria-autocomplete="list"
              aria-activedescendant={expanded && active ? ids.option(options.indexOf(active)) : undefined}
              aria-describedby={`${ids.msg} ${ids.note}`}
              aria-invalid={error ? true : undefined}
              maxLength={SEARCH_MAX}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="search"
              value={value}
              onChange={(e) => changeValue(e.target.value)}
              onKeyDown={onKeyDown}
            />
            <span className={s.esc} aria-hidden="true">
              <Kbd>Esc</Kbd>
            </span>
            <span className={s.close}>
              <IconButton label="검색 닫기" icon="x" size="sm" onClick={() => closeSearch(true)} />
            </span>
          </div>

          {/* 팝업 안 빈 곳을 눌러도 입력칸 포커스를 잃지 않게 */}
          <div className={s.pop} onMouseDown={(e) => e.preventDefault()}>
            {/* 제안 부분만 스크롤한다 — 메시지 · 안내 줄은 늘 보인다 (시각규격 22-4).
                tabIndex -1: 스크롤 칸이 Tab 자리가 되면 Tab으로 검색을 나갈 수 없다 */}
            <div ref={scrollRef} className={s.scroll} tabIndex={-1}>
              {expanded ? (
                <div id={ids.listbox} role="listbox" aria-label="검색 제안">
                  {suggestions.map(({ type, chips }, i) => (
                    <div key={type} role="group" aria-labelledby={ids.groupSuggest(type)} className={cx(s.group, i > 0 && s.groupNext)}>
                      <div id={ids.groupSuggest(type)} role="presentation" className={s.groupLabel}>
                        {TYPE_NAME[type]}에서 자주 쓰는 태그
                      </div>
                      <div role="presentation" className={s.chips}>
                        {chips.map(renderChip)}
                      </div>
                    </div>
                  ))}
                  {renderGroup(ids.groupBoard, '게시판에서 찾기', boards, true)}
                  {renderGroup(ids.groupTag, '태그', tags)}
                  {renderGroup(ids.groupMember, '회원', members)}
                </div>
              ) : null}
              {/* 고를 수 없는 줄이라 listbox 밖이다. 아래 숨김 알림이 따로 읽는다 (흐름문구 29-2 ⑦) */}
              {memberState ? (
                <div className={s.state} aria-hidden="true">
                  <div className={s.groupLabel}>회원</div>
                  <p className={s.stateText}>{memberState}</p>
                </div>
              ) : null}
            </div>
            <p id={ids.msg} role="status" className={s.msg}>
              {message}
            </p>
            <VisuallyHidden as="div">
              <p role="status">{announcement}</p>
            </VisuallyHidden>
            <div className={s.footer}>
              <span className={s.keys}>
                <span>
                  <Kbd>↑</Kbd> <Kbd>↓</Kbd> 이동
                </span>
                <span>
                  <Kbd>Enter</Kbd> 선택
                </span>
              </span>
              <span id={ids.note} className={s.note}>
                {NOTE}
              </span>
            </div>
          </div>
        </>
      ) : (
        <>
          {/* 읽기 이름은 보이는 글자 "글 · 회원 검색" — 좁은 화면 돋보기 버튼과 같다. aria-label로 덮지 않는다(WCAG 2.5.3).
              오른쪽 끝 "/" 키 표시는 꾸밈이라 aria-hidden, 단축키는 aria-keyshortcuts가 알린다 (흐름문구 18절 M9-2 ③ · 시각규격 10-4) */}
          <button ref={triggerRef} type="button" className={s.trigger} aria-keyshortcuts="/" onClick={openSearch}>
            <Icon name="search" size={16} />
            <span>{NAME}</span>
            <span className={s.slash} aria-hidden="true">
              <Kbd>/</Kbd>
            </span>
          </button>
          <span ref={mobileTriggerRef} className={s.mobileTrigger}>
            <IconButton label={NAME} icon="search" aria-keyshortcuts="/" onClick={openSearch} />
          </span>
        </>
      )}
    </div>
  );
}
