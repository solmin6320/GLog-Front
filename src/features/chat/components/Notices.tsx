import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { CHAT_MSG } from '@/domain/messages';
import { WRITE_HOLD_BUTTON } from '@/domain/writeHold';
import { useCopyText } from '@/shared/lib/useCopyText';
import { usePageHeadingPresent } from '@/shared/lib/pageHeading';
import { paths } from '@/shared/lib/paths';
import { Button, EmptyState, FullState, InfoBox, LinkButton, PageContainer } from '@/shared/ui';
import type { SideTeam } from './Side';
import { TeamRow } from './Side';
import { isFocusLost } from '../useHandOver';
import s from './chat.module.css';

/** 보던 것이 없어져 초점을 잃었으면 안내 제목으로 (흐름문구 49-14). 처음부터 이 화면이면 옮기지 않는다 */
function useTitleFocus(replaced: boolean) {
  const ref = useRef<HTMLHeadingElement>(null);
  const wanted = useRef(replaced);
  useLayoutEffect(() => {
    if (wanted.current && isFocusLost()) ref.current?.focus({ preventScroll: true });
  }, []);
  return ref;
}

/** 보낼 곳이 없어진 글마다 하나 (49-10) */
export function KeptTexts({ texts }: { texts: readonly string[] }) {
  const copy = useCopyText();
  if (!texts.length) return null;
  return (
    <div className={s.keep}>
      {texts.map((text, i) => (
        <InfoBox
          key={i}
          tone="warn"
          icon="alert"
          action={
            <Button variant="outline" size="sm" icon="copy" onClick={() => void copy(text)}>
              {WRITE_HOLD_BUTTON.copy}
            </Button>
          }
        >
          {CHAT_MSG.keepCopy}
        </InfoBox>
      ))}
    </div>
  );
}

/** 대화 자리의 안내 — 보던 채널이 삭제됨 · 주소의 채널이 없음 */
export function ChannelNotice({ kind, texts, replaced, action }: { kind: 'deleted' | 'missing'; texts: readonly string[]; replaced: boolean; action?: ReactNode }) {
  const ref = useTitleFocus(replaced);
  const [title, body] = kind === 'deleted' ? ['채널이 삭제됐어요.', '다른 채널을 골라 주세요.'] : ['찾는 내용이 없어요.', '삭제됐을 수 있어요.'];
  return (
    <section className={s.room}>
      <div className={s.noticeScroll}>
        <div className={s.center}>
          <EmptyState inset title={title} body={body} action={action} titleRef={ref} />
          <KeptTexts texts={texts} />
        </div>
      </div>
    </section>
  );
}

/** 답글 칸의 안내 — 원래 메시지가 없다 (49-15) */
export function ThreadGone({ texts, replaced, action }: { texts: readonly string[]; replaced: boolean; action: ReactNode }) {
  const ref = useTitleFocus(replaced);
  return (
    <div className={s.noticeScroll}>
      <div className={s.center}>
        <EmptyState inset title="삭제된 메시지예요." action={action} titleRef={ref} />
        <KeptTexts texts={texts} />
      </div>
    </div>
  );
}

/** 채널 0개 — 목록과 대화를 나누지 않고 안내 하나만 (49-6) */
export function NoChannels({
  team,
  leader,
  replaced,
  onPickTeam,
  onCreate,
  stop,
}: {
  team: SideTeam;
  leader: boolean;
  replaced: boolean;
  onPickTeam: (teamId: string) => void;
  onCreate: () => void;
  stop: () => boolean;
}) {
  const ref = useTitleFocus(replaced);
  return (
    <div className={s.nonePanel}>
      <TeamRow team={team} unread={0} onPick={onPickTeam} stop={stop} />
      <div className={s.noticeScroll}>
        <div className={s.center}>
          <EmptyState
            inset
            icon="chat"
            title="채널이 없어요."
            body={leader ? '채널을 만들면 팀원 모두가 바로 쓸 수 있어요.' : '팀장이 채널을 만들면 여기에 보여요.'}
            action={
              leader ? (
                <Button icon="plus" onClick={onCreate}>
                  채널 만들기
                </Button>
              ) : undefined
            }
            titleRef={ref}
          />
        </div>
      </div>
    </div>
  );
}

/** 보던 중에 팀을 떠남 — 나감 · 내보내짐 · 팀 삭제를 나누어 말하지 않는다 (49-10) */
export function LeftTeam({ texts }: { texts: readonly string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  // 앞 화면의 h1이 사라진 것을 알면 FullState가 제목을 h2에서 h1로 갈아 끼운다. 그때 한 번 더
  const under = usePageHeadingPresent();
  useLayoutEffect(() => {
    const title = ref.current?.querySelector<HTMLElement>('h1, h2');
    if (!title || !isFocusLost()) return;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }, [under]);
  return (
    <PageContainer>
      <div ref={ref}>
        <FullState
          kind="forbidden"
          title="이 팀의 채팅을 더 볼 수 없어요."
          body="지금 팀원만 볼 수 있어요."
          action={
            <LinkButton to={paths.teams()} variant="outline">
              내 팀으로
            </LinkButton>
          }
        />
      </div>
      <KeptTexts texts={texts} />
    </PageContainer>
  );
}
