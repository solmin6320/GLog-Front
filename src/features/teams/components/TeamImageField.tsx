import { useEffect, useId, useRef, type ChangeEvent } from 'react';
import { messageFor } from '@/domain/messages';
import { Sentences } from '@/features/Sentences';
import { normalizeError } from '@/shared/api';
import { Avatar, Button, Icon, useToast } from '@/shared/ui';
import { KEEP_IMAGE, TEAM_COPY, type TeamImagePick } from '../lib';
import { isPickableImage, TEAM_IMAGE_ACCEPT, toPreviewUrl, toSquareImage } from '../squareImage';
import s from './TeamImageField.module.css';

/**
 * 팀 이미지 칸 — 팀 만들기(TM-02) · 팀 관리(TM-06)가 같다 (흐름문구 47-3). 고르면 잘라서 미리 보이기만 하고 서버는 부르지 않는다.
 * 올리는 것은 화면이 저장할 때 한다(useTeamImage). 미리 보기는 실제로 올릴 그림이라, 열지 못하는 파일은 고르는 때에 안다.
 */
export function TeamImageField({
  name,
  current,
  pick,
  onPick,
  opening,
  onOpening,
  locked,
  uploading = false,
  creating = false,
}: {
  /** 첫 글자를 보일 이름. 비면 점선 칸 */
  name: string;
  /** 지금 팀의 이미지. 만들기는 null */
  current: string | null;
  pick: TeamImagePick;
  onPick: (p: TeamImagePick) => void;
  /** 고른 파일을 여는 중 — 그동안 화면도 저장하지 않는다. 고른 것 없이 저장되지 않게 */
  opening: boolean;
  onOpening: (v: boolean) => void;
  /** 저장하는 중 */
  locked: boolean;
  /** 저장하는 중 가운데 이미지를 올리는 때 */
  uploading?: boolean;
  creating?: boolean;
}) {
  const id = useId();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const mainButton = useRef<HTMLButtonElement>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // 보이는 그림이 아니라 주소로 정한다 — 그림을 못 불러와도 바꾸고 지울 수 있다 (흐름문구 47-5)
  const url = pick.kind === 'set' ? pick.preview : pick.kind === 'remove' ? null : current;

  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // 비워 두어야 같은 파일을 다시 골라도 change가 온다
    e.target.value = '';
    // 기기의 고르기 창을 열어 둔 사이 저장이 시작됐을 수 있다
    if (!file || opening || locked) return;
    if (!isPickableImage(file)) {
      toast.error(TEAM_COPY.imageTypeOnly);
      return;
    }
    onOpening(true);
    try {
      const blob = await toSquareImage(file);
      const preview = await toPreviewUrl(blob);
      if (mounted.current) onPick({ kind: 'set', blob, preview });
    } catch (err) {
      if (mounted.current) toast.error(messageFor(normalizeError(err)));
    } finally {
      if (mounted.current) onOpening(false);
    }
  };

  /** 누른 버튼이 사라진다 — 커서는 첫 버튼으로 */
  const change = (p: TeamImagePick) => {
    onPick(p);
    mainButton.current?.focus();
  };

  const picked = creating ? TEAM_COPY.imageAfterCreate : current === null ? TEAM_COPY.imageAfterSave : TEAM_COPY.imageWillChange;
  const hint = opening
    ? TEAM_COPY.imageOpening
    : pick.kind === 'keep'
      ? TEAM_COPY.imageHint
      : pick.kind === 'remove'
        ? TEAM_COPY.imageWillRemove
        : uploading
          ? TEAM_COPY.imageUploading
          : picked;

  return (
    <div className={s.field} role="group" aria-labelledby={`${id}-label`}>
      <p id={`${id}-label`} className={s.label}>
        팀 이미지
        <span className={s.opt}>(선택)</span>
      </p>
      <div className={s.row}>
        <div className={s.mark}>
          {url === null && name === '' ? (
            <span className={s.slot} aria-hidden="true">
              <Icon name="users" size={24} />
            </span>
          ) : (
            <Avatar name={name} imageUrl={url} size={72} shape="square" />
          )}
        </div>
        <p className={s.hint} role="status">
          <Sentences items={hint} />
        </p>
        <div className={s.buttons}>
          <input ref={input} type="file" accept={TEAM_IMAGE_ACCEPT} hidden aria-label="팀 이미지 파일" onChange={(e) => void choose(e)} />
          <Button ref={mainButton} variant="outline" size="sm" loading={opening} disabled={locked} onClick={() => input.current?.click()}>
            {url === null ? '이미지 고르기' : '이미지 바꾸기'}
          </Button>
          {pick.kind !== 'keep' ? (
            <Button
              variant="outline"
              size="sm"
              aria-label={current === null ? '고른 이미지 빼기' : '팀 이미지 되돌리기'}
              disabled={locked || opening}
              onClick={() => change(KEEP_IMAGE)}
            >
              {current === null ? '빼기' : '되돌리기'}
            </Button>
          ) : current !== null ? (
            <Button variant="danger" size="sm" aria-label="팀 이미지 지우기" disabled={locked || opening} onClick={() => change({ kind: 'remove' })}>
              지우기
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
