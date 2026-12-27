import { useRef, type ChangeEvent } from 'react';
import { useMutation } from '@apollo/client/react';
import { useTeamScope } from '@/guards';
import { Sentences } from '@/features/Sentences';
import { useWriterContext } from '@/features/writing';
import { appError, useAction } from '@/shared/api';
import { putTeamImage } from '@/shared/api/teamImageStorage';
import { Avatar, Button, Card, SectionHeader, useConfirm, useToast } from '@/shared/ui';
import { TeamCreateImageUploadMutation, TeamRemoveImageMutation, TeamSetImageMutation } from '../api';
import { TEAM_COPY } from '../lib';
import { isPickableImage, TEAM_IMAGE_ACCEPT, toSquareImage } from '../squareImage';
import m from './Manage.module.css';
import s from './TeamImage.module.css';

/**
 * TM-06 ④-3 팀 이미지 (흐름문구 47-3 ~ 47-5, 시각규격 32절 4항). 팀장 · 관리자가 같다.
 * 고르면 바로 자르고 올린다: 주소 받기 → 저장소에 올리기 → 확정. 어느 걸음이 실패해도 스스로 다시 하지 않는다 —
 * 올린 파일 하나는 한 번만 확정되고, 주소 받기에는 횟수 제한이 있다.
 * 세 걸음 모두 고른 회원의 이름으로만 보낸다(writer). 그새 회원이 바뀌었으면 남은 걸음은 나가지 않는다.
 */
export function TeamImageSection() {
  const { team } = useTeamScope();
  const context = useWriterContext();
  const confirm = useConfirm();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  const [createUpload] = useMutation(TeamCreateImageUploadMutation);
  const [setImage] = useMutation(TeamSetImageMutation);
  const [removeImage] = useMutation(TeamRemoveImageMutation);
  // 보이는 그림이 아니라 주소로 정한다 — 그림을 못 불러와도 바꾸고 지울 수 있다 (흐름문구 47-5)
  const hasImage = team.imageUrl !== null;

  const upload = useAction(
    async (file: File) => {
      const image = await toSquareImage(file);
      const { data } = await createUpload({ variables: { teamId: team.id, contentType: image.type, size: image.size }, context });
      if (!data) throw appError('INTERNAL');
      const target = data.createTeamImageUpload;
      await putTeamImage(target, image);
      await setImage({ variables: { teamId: team.id, uploadId: target.uploadId }, context });
    },
    { success: hasImage ? TEAM_COPY.imageReplaced : TEAM_COPY.imageUploaded, rateLimit: 'createTeamImageUpload' },
  );
  const remove = useAction(() => removeImage({ variables: { teamId: team.id }, context }), { success: TEAM_COPY.imageRemoved });

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // 비워 두어야 같은 파일을 다시 골라도 change가 온다
    e.target.value = '';
    if (!file) return;
    if (!isPickableImage(file)) {
      toast.error(TEAM_COPY.imageTypeOnly);
      return;
    }
    void upload.run(file);
  };

  const onRemove = async () => {
    const ok = await confirm({
      title: TEAM_COPY.imageRemoveTitle,
      body: <Sentences items={TEAM_COPY.imageRemoveBody} />,
      describeBody: true,
      confirmLabel: '지우기',
      tone: 'danger',
    });
    if (!ok || (await remove.run()) === undefined) return;
    // [지우기]가 사라졌다. 그새 다른 곳으로 옮긴 커서는 건드리지 않는다
    const at = document.activeElement;
    if (!at || at === document.body || at === removeButton.current) uploadButton.current?.focus();
  };

  return (
    <section className={m.section} aria-labelledby="manage-image-heading">
      <SectionHeader id="manage-image-heading" title="팀 이미지" />
      <Card>
        <div className={s.image}>
          <Avatar name={team.name} imageUrl={team.imageUrl} size={72} shape="square" />
          <div className={s.hint}>
            {upload.pending ? null : (
              <p>
                <Sentences items={TEAM_COPY.imageHint} />
              </p>
            )}
            <p role="status">{upload.pending ? TEAM_COPY.imageUploading : null}</p>
          </div>
          <div className={s.buttons}>
            <input ref={input} type="file" accept={TEAM_IMAGE_ACCEPT} hidden aria-label="팀 이미지 파일" onChange={onPick} />
            <Button
              ref={uploadButton}
              variant="outline"
              size="sm"
              loading={upload.pending}
              // 지우고 나면 커서가 여기로 온다 — disabled면 받지 못한다
              aria-disabled={remove.pending}
              onClick={() => {
                if (!remove.pending) input.current?.click();
              }}
            >
              {hasImage ? '이미지 바꾸기' : '이미지 올리기'}
            </Button>
            {hasImage ? (
              <Button
                ref={removeButton}
                variant="danger"
                size="sm"
                aria-label="팀 이미지 지우기"
                loading={remove.pending}
                // 커서는 누른 [이미지 바꾸기]에 있어 꺼도 잃지 않는다 (시각규격 32절 4항 '꺼짐')
                disabled={upload.pending}
                onClick={() => void onRemove()}
              >
                지우기
              </Button>
            ) : null}
          </div>
        </div>
      </Card>
    </section>
  );
}
